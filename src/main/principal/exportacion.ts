import { dialog, ipcMain, shell } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, extname, isAbsolute, join, resolve, sep } from 'node:path'
import type { Project } from '../../shared/types'
import type { OpcionesExport, RenderResultado } from '../../shared/api'
import { duracionesDeMedios, duracionTimeline, FUENTE_PRINCIPAL, normalizarTimeline, timelineActiva, ubicar } from '../../shared/timeline'
import { resolverBinario } from '../binarios'
import { carpetaDelProyecto, nombreArchivo, rutaLibre } from '../carpetas'
import { ejecutar } from '../crear'
import { dejarDePreparar, enColaDeRender, exportarTimeline, prepararTimeline } from '../exportar'
import { exportarEditable } from '../exportarEditable'
import { carpetaVideos } from './ajustesapp'
import { enviarProgreso, proyectos } from './estado'
import { subtitulosListos } from './piezasgraficos'

/** Exportar: el video, un cuadro como imagen y la portada. */

function faltaOriginal(proyecto: Project, timeline: NonNullable<Project['timeline']>) {
  return !existsSync(proyecto.source.path) && (timeline.clips.some(c => c.fuente === FUENTE_PRINCIPAL) ||
    timeline.capas?.some(c => c.fuente === FUENTE_PRINCIPAL))
}

/** El nombre que escribió el usuario, sin lo que Windows no deja en un archivo ni puntos o espacios al final. */
export function nombreDeArchivo(texto: string): string {
  return texto
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 120)
}

/** La última carpeta editable (Premiere y DaVinci) que se exportó de cada proyecto, para abrirla. */
const ultimaEditable = new Map<string, string>()
/** Los proyectos que están exportando ahora: uno a la vez por proyecto. */
export const enRender = new Set<string>()
/** `avisar`: quien la pidió desde fuera de la ventana (un agente) también quiere saber cómo va. */
export async function exportarProyecto(id: unknown, timeline: unknown, opciones: unknown, avisar?: (pct: number, texto?: string) => void): Promise<RenderResultado> {
    if (typeof id !== 'string') return { ok: false, error: 'Proyecto inválido.' }
    if (enRender.has(id)) {
      return { ok: false, error: 'Ya hay un render en marcha en este proyecto.' }
    }
    const proyecto = proyectos.abrir(id)
    if (!proyecto) return { ok: false, error: 'El proyecto ya no existe.' }

    const crudas = (opciones ?? {}) as Partial<OpcionesExport>
    const elegidas: OpcionesExport = {
      formato: crudas.formato === 'vertical' ? 'vertical' : 'original',
      subtitulos: crudas.subtitulos === true,
      ...(typeof crudas.desde === 'number' && typeof crudas.hasta === 'number' && Number.isFinite(crudas.desde) && Number.isFinite(crudas.hasta) && crudas.hasta > crudas.desde
        ? { desde: Math.max(0, crudas.desde), hasta: crudas.hasta }
        : {}),
      ...(crudas.resolucion && ['480', '720', '1080', '1440', '2160'].includes(crudas.resolucion) ? { resolucion: crudas.resolucion } : {}),
      ...(typeof crudas.fps === 'number' && [24, 25, 30, 50, 60].includes(crudas.fps) ? { fps: crudas.fps as OpcionesExport['fps'] } : {}),
      ...(typeof crudas.nombre === 'string' && nombreDeArchivo(crudas.nombre) ? { nombre: nombreDeArchivo(crudas.nombre) } : {}),
      ...(crudas.codec === 'h265' ? { codec: 'h265' as const } : {}),
      ...(crudas.calidad === 'alta' || crudas.calidad === 'ligera' ? { calidad: crudas.calidad } : {}),
      ...(crudas.normalizar === true ? { normalizar: true } : {}),
      // El motor solo si se pide: hoy exporta más lento que FFmpeg solo (lo mide npm run medir:exportar).
      ...(crudas.motor === true ? { motor: true } : {}),
      ...(crudas.rapida === true ? { rapida: true } : {}),
      ...(crudas.soloAudio === 'wav' || crudas.soloAudio === 'mp3' ? { soloAudio: crudas.soloAudio } : {})
    }
    // La carpeta que eligió el usuario (cualquiera); si no existe, se intenta crear.
    let destinoElegido: string | undefined
    if (typeof crudas.carpeta === 'string' && isAbsolute(crudas.carpeta)) {
      try {
        mkdirSync(crudas.carpeta, { recursive: true })
        destinoElegido = crudas.carpeta
      } catch {
        return { ok: false, error: 'No pude usar esa carpeta para guardar el video. Elige otra.' }
      }
    }
    // Se exporta la timeline que ve el usuario, validada contra el material.
    let valida = normalizarTimeline(timeline, proyecto.source.duration, duracionesDeMedios(proyecto.medios))

    if (faltaOriginal(proyecto, valida)) {
      return { ok: false, error: 'Falta el vídeo original que usa la edición. Restáuralo en su carpeta antes de exportar.' }
    }
    const progreso = (pct: number, texto?: string) => {
      enviarProgreso({ id, fase: 'exportar', pct, texto })
      avisar?.(pct, texto)
    }
    enRender.add(id)
    try {
      let resultado: RenderResultado
      try {
        // Los subtítulos animados, al día con lo corregido a mano (HyperFrames los vuelve a dibujar).
        valida = await subtitulosListos(id, valida, (pct, texto) => progreso(pct * 0.3, texto ?? 'Animando los subtítulos'))
        resultado = await exportarTimeline(
          proyectos.abrir(id) ?? proyecto,
          valida,
          proyectos.carpeta(id),
          elegidas,
          progreso,
          destinoElegido ?? carpetaDelProyecto(await carpetaVideos(), proyecto.name)
        )
      } catch (error) {
        resultado = { ok: false, error: `No pude exportar: ${error instanceof Error ? error.message : String(error)}` }
      }
      const actual = proyectos.abrir(id)
      if (!actual) return { ...resultado, ok: false, error: 'El proyecto ya no existe.' }
      // Solo el sonido no es «el último video» (ese sigue siendo el MP4 anterior).
      if (resultado.ok && resultado.output && !elegidas.soloAudio) {
        actual.timelineSalida = resultado.output
        proyectos.save(actual)
      }
      return { ...resultado, project: actual }
    } finally {
      enRender.delete(id)
    }
}

/** Sus canales de la interfaz (y lo que arranca con ellos): una vez, al abrir la app. */
export function registrarExportacion(): void {
  // Mientras se edita, la exportación se va dejando hecha; con `opciones` null, se detiene.
  ipcMain.handle('proyecto:preparar-exportacion', async (_evento, id: unknown, timeline: unknown, opciones: unknown) => {
    const o = opciones as Partial<OpcionesExport> | null
    if (!o || typeof id !== 'string' || enRender.has(id)) return dejarDePreparar(typeof id === 'string' ? id : undefined)
    const proyecto = proyectos.abrir(id)
    if (!proyecto || o.codec === 'h265') return dejarDePreparar(id)
    const valida = normalizarTimeline(timeline, proyecto.source.duration, duracionesDeMedios(proyecto.medios))
    if (faltaOriginal(proyecto, valida)) return dejarDePreparar(id)
    await prepararTimeline(proyecto, valida, proyectos.carpeta(id), {
      formato: o.formato === 'vertical' ? 'vertical' : 'original',
      subtitulos: o.subtitulos === true,
      ...(o.resolucion && ['480', '720', '1080', '1440', '2160'].includes(o.resolucion) ? { resolucion: o.resolucion } : {}),
      ...(o.fps && [24, 25, 30, 50, 60].includes(o.fps) ? { fps: o.fps } : {}),
      ...(o.calidad === 'alta' || o.calidad === 'ligera' ? { calidad: o.calidad } : {}),
      ...(o.normalizar === true ? { normalizar: true } : {})
    }).catch(() => {})
  })
  ipcMain.handle('proyecto:exportar-elegir-carpeta', async (_evento, inicial: unknown) => {
    const r = await dialog.showOpenDialog({
      title: 'Elige dónde guardar el video',
      defaultPath: typeof inicial === 'string' && inicial && existsSync(inicial) ? inicial : await carpetaVideos(),
      properties: ['openDirectory', 'createDirectory', 'promptToCreate']
    })
    return r.canceled || !r.filePaths[0] ? null : r.filePaths[0]
  })
  ipcMain.handle('proyecto:exportar-timeline', (_evento, id: unknown, timeline: unknown, opciones: unknown) => exportarProyecto(id, timeline, opciones))
  // El proyecto editable para Premiere y DaVinci: el XML de la timeline, los textos con transparencia y un .srt.
  ipcMain.handle('proyecto:exportar-editable', async (_evento, id: unknown, timeline: unknown, opciones: unknown) => {
    if (typeof id !== 'string') return { ok: false, error: 'Proyecto inválido.' }
    if (enRender.has(id)) return { ok: false, error: 'Ya hay un render en marcha en este proyecto.' }
    const proyecto = proyectos.abrir(id)
    if (!proyecto) return { ok: false, error: 'El proyecto ya no existe.' }
    const o = (opciones ?? {}) as { formato?: unknown; subtitulos?: unknown; carpeta?: unknown; nombre?: unknown }
    const valida = normalizarTimeline(timeline, proyecto.source.duration, duracionesDeMedios(proyecto.medios))
    if (faltaOriginal(proyecto, valida)) {
      return { ok: false, error: 'Falta el vídeo original que usa la edición. Restáuralo en su carpeta antes de exportar.' }
    }
    enRender.add(id)
    try {
      const destino =
        typeof o.carpeta === 'string' && isAbsolute(o.carpeta) ? o.carpeta : carpetaDelProyecto(await carpetaVideos(), proyecto.name)
      // En la fila de los renders: escribe los mismos .ass que una exportación o la preparación de fondo.
      const r = await enColaDeRender(() => exportarEditable(
        proyecto,
        valida,
        proyectos.carpeta(id),
        {
          formato: o.formato === 'vertical' ? 'vertical' : 'original',
          subtitulos: o.subtitulos === true,
          destino,
          ...(typeof o.nombre === 'string' && nombreDeArchivo(o.nombre) ? { nombre: `${nombreDeArchivo(o.nombre)} editable` } : {})
        },
        (pct, texto) => enviarProgreso({ id, fase: 'exportar', pct, texto })
      ))
      if (r.ok && r.carpeta) ultimaEditable.set(id, r.carpeta)
      return r
    } catch (error) {
      return { ok: false, error: `No pude exportar el proyecto editable: ${error instanceof Error ? error.message : String(error)}` }
    } finally {
      enRender.delete(id)
    }
  })
  // Abre la última carpeta editable de ese proyecto (la que se acaba de hacer aquí, no una ruta cualquiera).
  ipcMain.handle('proyecto:abrir-carpeta-editable', async (_evento, id: unknown) => {
    const ruta = typeof id === 'string' ? ultimaEditable.get(id) : undefined
    if (!ruta || !existsSync(ruta)) return false
    return (await shell.openPath(ruta)) === ''
  })
  // Exportar el cuadro del cabezal como imagen (la cámara de Premiere): con todo lo de encima, a la medida del video.
  ipcMain.handle('proyecto:exportar-cuadro', async (_evento, id: unknown, timeline: unknown, segundo: unknown) => {
    if (typeof id !== 'string' || typeof segundo !== 'number' || !Number.isFinite(segundo)) return { ok: false, error: 'Datos inválidos.' }
    const proyecto = proyectos.abrir(id)
    if (!proyecto) return { ok: false, error: 'El proyecto ya no existe.' }
    const valida = normalizarTimeline(timeline, proyecto.source.duration, duracionesDeMedios(proyecto.medios))
    const tmp = join(proyectos.carpeta(id), `cuadro-tmp-${randomUUID()}`)
    try {
      const fps = proyecto.source.fps > 0 ? proyecto.source.fps : 30
      const r = await exportarTimeline(proyecto, valida, proyectos.carpeta(id), { formato: 'original', subtitulos: false, desde: Math.max(0, segundo), hasta: segundo + Math.max(0.12, 3 / fps), vista: 'png' }, () => {}, tmp)
      if (!r.ok || !r.output) return { ok: false, error: r.error ?? 'No pude sacar el cuadro.' }
      const destino = carpetaDelProyecto(await carpetaVideos(), proyecto.name)
      mkdirSync(destino, { recursive: true })
      const t = Math.max(0, segundo)
      const nombre = `cuadro-${String(Math.floor(t / 60)).padStart(2, '0')}m${(t % 60).toFixed(2).padStart(5, '0').replace('.', 's')}.png`
      const salida = rutaLibre(destino, nombreArchivo(nombre))
      copyFileSync(r.output, salida)
      return { ok: true, archivo: salida }
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })
  // La portada (como la de CapCut): el cuadro de un momento con todo lo de encima, y la imagen ya compuesta.
  ipcMain.handle('portada:cuadro', async (_evento, id: unknown, timeline: unknown, segundo: unknown) => {
    if (typeof id !== 'string' || typeof segundo !== 'number' || !Number.isFinite(segundo)) return { ok: false, error: 'Datos inválidos.' }
    const proyecto = proyectos.abrir(id)
    if (!proyecto) return { ok: false, error: 'El proyecto ya no existe.' }
    const valida = normalizarTimeline(timeline, proyecto.source.duration, duracionesDeMedios(proyecto.medios))
    const carpeta = proyectos.carpeta(id)
    // Cada pedido en su carpeta: al mover el momento, el anterior aún puede estar trabajando.
    const tmp = join(carpeta, `portada-tmp-${randomUUID().slice(0, 8)}`)
    try {
      const fps = proyecto.source.fps > 0 ? proyecto.source.fps : 30
      const t = Math.max(0, Math.min(segundo, duracionTimeline(valida) - 1 / fps))
      const r = await exportarTimeline(proyecto, valida, carpeta, { formato: 'original', subtitulos: false, desde: t, hasta: t + Math.max(0.12, 3 / fps), vista: 'png' }, () => {}, tmp)
      if (!r.ok || !r.output) return { ok: false, error: r.error ?? 'No pude sacar ese cuadro.' }
      const dir = join(carpeta, 'portada')
      mkdirSync(dir, { recursive: true })
      const nombre = `fondo-${randomUUID()}.png`
      const archivo = `portada/${nombre}`
      copyFileSync(r.output, join(carpeta, archivo))
      for (const viejo of readdirSync(dir)) if (viejo.startsWith('fondo-') && viejo !== nombre) rmSync(join(dir, viejo), { force: true })
      return { ok: true, archivo }
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })
  // Una imagen de una carpeta del usuario (como «Subir» de CapCut): se copia a `portada/` del proyecto, sin pasar por
  // la biblioteca.
  ipcMain.handle('portada:importar', async (_evento, id: unknown) => {
    if (typeof id !== 'string') return { ok: false, error: 'Datos inválidos.' }
    const proyecto = proyectos.abrir(id)
    if (!proyecto) return { ok: false, error: 'El proyecto ya no existe.' }
    // En las pruebas (RECORTE_PRUEBA_IMAGEN_PORTADA) no hay quien elija en el diálogo.
    const prueba = process.env.RECORTE_PRUEBA_IMAGEN_PORTADA
    const r = prueba
      ? { canceled: false, filePaths: [prueba] }
      : await dialog.showOpenDialog({
          title: 'La imagen para la portada',
          properties: ['openFile'],
          filters: [{ name: 'Imágenes', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
        })
    const origen = r.filePaths[0]
    if (r.canceled || !origen) return { ok: false }
    const ext = extname(origen).toLowerCase().replace('.jpeg', '.jpg')
    if (!['.png', '.jpg', '.webp'].includes(ext)) return { ok: false, error: 'Elige una imagen PNG, JPG o WebP.' }
    const dir = join(proyectos.carpeta(id), 'portada')
    mkdirSync(dir, { recursive: true })
    const archivo = `portada/foto-${createHash('sha1').update(readFileSync(origen)).digest('hex').slice(0, 12)}${ext}`
    copyFileSync(origen, join(proyectos.carpeta(id), archivo))
    return { ok: true, archivo, nombre: basename(origen) }
  })
  // La tira de cuadros para elegir el momento (como la de CapCut): cuadros pequeños del material, rápidos, a lo largo
  // del video. El cuadro final (con todo lo de encima) lo hace «portada:cuadro» al soltar.
  ipcMain.handle('portada:tira', async (_evento, id: unknown, timeline: unknown, cuantos: unknown) => {
    if (typeof id !== 'string') return { ok: false, cuadros: [] }
    const proyecto = proyectos.abrir(id)
    if (!proyecto) return { ok: false, cuadros: [] }
    const valida = timelineActiva(normalizarTimeline(timeline, proyecto.source.duration, duracionesDeMedios(proyecto.medios)))
    const total = duracionTimeline(valida)
    const n = Math.max(4, Math.min(24, typeof cuantos === 'number' ? Math.round(cuantos) : 12))
    const carpeta = proyectos.carpeta(id)
    const dir = join(carpeta, 'portada', 'tira')
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    const sello = Date.now().toString(36)
    const cuadros: { t: number; archivo: string }[] = []
    for (let i = 0; i < n; i++) {
      const t = ((i + 0.5) / n) * total
      const u = ubicar(valida, t)
      if (!u) continue
      const ruta = u.clip.fuente === FUENTE_PRINCIPAL ? proyecto.source.path : proyecto.medios?.find((m) => m.id === u.clip.fuente)?.ruta
      if (!ruta || !existsSync(ruta)) continue
      const esImagen = proyecto.medios?.find((m) => m.id === u.clip.fuente)?.tipo === 'imagen'
      const archivo = `portada/tira/${sello}-${i}.jpg`
      const e = await ejecutar(
        [`"${resolverBinario('ffmpeg') ?? 'ffmpeg'}"`, '-y', '-v', 'error', ...(esImagen ? [] : ['-ss', u.tFuente.toFixed(3)]), '-i', `"${ruta}"`, '-frames:v', '1', '-vf', 'scale=-2:200', '-q:v', '4', `"${join(carpeta, archivo)}"`],
        carpeta,
        30_000
      )
      if (e.codigo === 0 && existsSync(join(carpeta, archivo))) cuadros.push({ t, archivo })
    }
    return { ok: true, cuadros }
  })
  ipcMain.handle('portada:guardar', (_evento, id: unknown, datos: unknown) => {
    const prefijo = 'data:image/png;base64,'
    if (typeof id !== 'string' || typeof datos !== 'string' || !datos.startsWith(prefijo) || datos.length > 60_000_000) return { ok: false, error: 'Datos inválidos.' }
    const proyecto = proyectos.abrir(id)
    if (!proyecto) return { ok: false, error: 'El proyecto ya no existe.' }
    const png = Buffer.from(datos.slice(prefijo.length), 'base64')
    const dir = join(proyectos.carpeta(id), 'portada')
    mkdirSync(dir, { recursive: true })
    const archivo = `portada/portada-${createHash('sha1').update(png).digest('hex').slice(0, 12)}.png`
    writeFileSync(join(proyectos.carpeta(id), archivo), png)
    return { ok: true, archivo }
  })

  ipcMain.handle('proyecto:abrir-exportacion', async (_evento, id: unknown) => {
    if (typeof id !== 'string') return false
    const proyecto = proyectos.get(id)
    if (!proyecto?.timelineSalida || !existsSync(proyecto.timelineSalida)) return false
    const carpeta = resolve(proyectos.carpeta(id))
    const salida = resolve(proyecto.timelineSalida)
    const deVideos = resolve(await carpetaVideos())
    // Una carpeta elegida por el usuario al exportar también vale: solo se muestra el archivo, que debe ser un medio.
    const esMedio = /\.(mp4|mov|m4a|mp3|wav|aac)$/i.test(salida)
    if (!salida.startsWith(carpeta + sep) && !salida.startsWith(deVideos + sep) && !esMedio) return false
    shell.showItemInFolder(salida)
    return true
  })
}
