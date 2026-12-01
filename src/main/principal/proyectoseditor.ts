import { BrowserWindow, ipcMain, shell } from 'electron'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import type { TranscripcionResultado } from '../../shared/api'
import { duracionesDeMedios, normalizarTimeline, quitarFuente, type Timeline } from '../../shared/timeline'
import type { Project } from '../../shared/types'
import { transcribir } from '../transcribir'
import { VistaPrevia } from '../vistaprevia'
import { avisarProxysDeMedios } from './bibliotecaproyecto'
import { dondeEnEditor } from './chateditor'
import { enviarProgreso, proyectos } from './estado'
import { enRender } from './exportacion'

/** Los proyectos del editor: listarlos, abrirlos, guardarlos, borrarlos, transcribirlos y su vista previa. */

export async function transcribirProyecto(id: unknown): Promise<TranscripcionResultado> {
  if (typeof id !== 'string') return { ok: false, error: 'Proyecto inválido.' }

  const proyecto = proyectos.get(id)
  if (!proyecto) return { ok: false, error: 'No existe el proyecto.' }

  proyecto.transcription = 'transcribiendo'
  proyecto.transcriptionError = undefined
  proyectos.save(proyecto)

  const resultado = await transcribir(proyecto, proyectos.carpeta(id), enviarProgreso)

  // Se relee el proyecto: el proxy pudo terminar y guardarse mientras transcribíamos.
  const actual = proyectos.get(id)
  if (!actual) return { ok: false, error: 'El proyecto ya no existe.' }

  if (resultado.ok) {
    const transcript = resultado.transcript ?? []
    proyectos.guardarTranscripcion(id, transcript)
    actual.transcript = transcript
    actual.transcription = 'lista'
    actual.language = resultado.language
    delete actual.transcriptionError
  } else {
    actual.transcription = 'error'
    actual.transcriptionError = resultado.error
  }
  proyectos.save(actual)

  return {
    ok: resultado.ok,
    error: resultado.error,
    project: actual,
    transcript: resultado.transcript
  }
}

/** Sus canales de la interfaz (y lo que arranca con ellos): una vez, al abrir la app. */
export function registrarProyectosEditor(): void {
  ipcMain.handle('proyecto:listar', () => proyectos.list())

  // ===== Medios: más videos e imágenes en un proyecto =====
  // Dónde está el usuario en el editor de cada proyecto (lo manda el editor al moverse): para el chat y el MCP.
  ipcMain.handle('editor:donde', (_evento, id: unknown, texto: unknown) => {
    if (typeof id === 'string' && typeof texto === 'string') dondeEnEditor.set(id, { texto: texto.slice(0, 500), fecha: Date.now() })
  })
  ipcMain.handle('proyecto:quitar-medio', (_evento, id: unknown, medio: unknown) => {
    if (typeof id !== 'string' || typeof medio !== 'string') throw new Error('Datos inválidos.')
    const actual = proyectos.abrir(id)
    if (!actual) throw new Error('El proyecto ya no existe.')
    // Quitarlo del proyecto quita también sus clips de la timeline (el archivo no se toca).
    actual.medios = (actual.medios ?? []).filter((m) => m.id !== medio)
    if (actual.timeline) actual.timeline = quitarFuente(actual.timeline, medio)
    rmSync(join(proyectos.carpeta(id), 'medios', `${medio}.jpg`), { force: true })
    proyectos.save(actual)
    return actual
  })
  // Borrar es mandar la carpeta a la Papelera: se puede recuperar y el video original no se toca.
  ipcMain.handle('proyecto:borrar', async (_evento, id: unknown) => {
    if (typeof id !== 'string' || !proyectos.get(id)) return false
    if (enRender.has(id)) throw new Error('Ese proyecto está exportando: espera a que acabe.')
    await shell.trashItem(proyectos.carpeta(id))
    return true
  })

  ipcMain.handle('proyecto:abrir', (_evento, id: unknown) => {
    if (typeof id !== 'string') return null
    const abierto = proyectos.abrir(id)
    // Los videos de la biblioteca que aún no tienen su copia liviana (proyectos de antes) la reciben ahora, en segundo plano.
    if (abierto?.medios?.length) avisarProxysDeMedios(id)
    return abierto
  })

  ipcMain.handle('proyecto:guardar', (_evento, proyecto: Project) => {
    if (!proyecto || typeof proyecto.id !== 'string') return
    const actual = proyectos.get(proyecto.id)
    if (!actual) return

    // El proceso principal es dueño de estos campos: la interfaz puede guardar
    // una copia anterior mientras el proxy o la transcripción avanzan.
    proyectos.save({
      ...proyecto,
      proxy: actual.proxy ?? proyecto.proxy,
      thumbnail: actual.thumbnail ?? proyecto.thumbnail,
      transcription: actual.transcription,
      transcriptionError: actual.transcriptionError,
      language: actual.language,
      // La timeline llega de la interfaz: se valida contra el material antes de tocar el disco.
      // Los medios los lleva el proceso principal (sus rutas no vienen de la interfaz).
      medios: actual.medios,
      timeline: proyecto.timeline
        ? normalizarTimeline(proyecto.timeline, actual.source.duration, duracionesDeMedios(actual.medios))
        : actual.timeline
    })
  })

  ipcMain.handle('proyecto:transcribir', (_evento, id: unknown) => transcribirProyecto(id))
  // La vista previa renderizada del monitor (ver main/vistaprevia.ts).
  const vistaPrevia = new VistaPrevia(proyectos, (id, clave) => {
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('vista:lista', { id, clave })
  })
  ipcMain.handle('vista:existentes', (_e, id: string, claves: string[]) => vistaPrevia.existentes(id, Array.isArray(claves) ? claves : []))
  ipcMain.handle('vista:preparar', (_e, id: string, timeline: Timeline, desde: number) => timeline && Array.isArray(timeline.clips) ? vistaPrevia.preparar(id, timeline, Number(desde) || 0) : undefined)
  ipcMain.handle('vista:pausar', (_e, id: string) => vistaPrevia.pausar(id))
  ipcMain.handle('vista:cuadro', (_e, id: string, timeline: Timeline, t: number) =>
    timeline && Array.isArray(timeline.clips) && Number.isFinite(t) ? vistaPrevia.cuadro(id, timeline, Math.max(0, t)) : null
  )
  ipcMain.handle('vista:salida', (_e, id: string, timeline: Timeline, indice: number) =>
    typeof id === 'string' && timeline && Array.isArray(timeline.clips) && Number.isInteger(indice) && indice > 0 ? vistaPrevia.cuadroSalida(id, timeline, indice) : null
  )
}
