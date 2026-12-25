import { BrowserWindow, dialog, ipcMain } from 'electron'
import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { leerCube as leerCubeLut } from '../../shared/lut'
import { musicaNueva } from '../../shared/timeline'
import type { Project } from '../../shared/types'
import { crearMiniatura, duracionMedio, probeVideo } from '../ffmpeg'
import { prepararProxysDeMedios } from '../proxysmedios'
import { musicaIncluida, rutaMusicaIncluida } from '../musicaincluida'
import { categoriasPaquete, buscarPaquete } from '../paquetesonidos'
import { listarSonidosPropios, rutaSonidoPorId } from '../sonidosia'
import { ajustes, enviarProgreso, proyectos } from './estado'

/** La biblioteca de un proyecto: agregar videos, imágenes y audios, y los LUT, la música y los sonidos. */

/** Agrega archivos a la biblioteca del proyecto (los copia no: se usan desde su ruta). */
/** La copia liviana de los videos de la biblioteca (para el monitor): se hace en segundo plano y el editor la usa al estar lista. */
export async function avisarProxysDeMedios(id: string) {
  const ligero = Boolean((await ajustes.preferencias()).equipoLento)
  prepararProxysDeMedios(
    proyectos,
    id,
    (p) => {
      const { transcript: _t, ...ligero } = p
      for (const w of BrowserWindow.getAllWindows()) w.webContents.send('proyecto:externo', { proyecto: ligero, quien: 'recorte', conTimeline: false })
    },
    (pct, texto) => enviarProgreso({ id, fase: 'ingesta', pct, texto }),
    ligero
  )
}
export async function agregarRutas(id: string, rutas: string[]): Promise<{ project: Project; agregados: string[]; fallos: string[] }> {
  const carpeta = join(proyectos.carpeta(id), 'medios')
  mkdirSync(carpeta, { recursive: true })
  const nuevos: NonNullable<Project['medios']> = []
  const fallos: string[] = []
  for (const ruta of rutas.slice(0, 50)) {
    const ext = extname(ruta).toLowerCase()
    const imagen = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext)
    try {
      const info = await probeVideo(ruta)
      const mid = `m-${randomUUID().slice(0, 8)}`
      let miniatura: string | undefined
      if (!imagen) {
        await crearMiniatura(ruta, join(carpeta, `${mid}.jpg`), Math.min(1, Math.max(0, info.duration / 2))).then(
          () => (miniatura = `medios/${mid}.jpg`),
          () => {}
        )
      }
      nuevos.push({
        id: mid,
        ruta,
        nombre: basename(ruta),
        tipo: imagen ? 'imagen' : 'video',
        duracion: imagen ? 0 : info.duration,
        ancho: info.width,
        alto: info.height,
        conAudio: !imagen && info.hasAudio,
        ...(miniatura ? { miniatura } : {})
      })
    } catch {
      fallos.push(basename(ruta))
    }
  }
  const actual = proyectos.abrir(id)!
  actual.medios = [...(actual.medios ?? []), ...nuevos]
  proyectos.save(actual)
  avisarProxysDeMedios(id)
  return { project: actual, agregados: nuevos.map((m) => m.id), fallos }
}
/** Copia un audio a `media/` del proyecto (para ponerlo como sonido o música). */
async function copiarAudio(id: string, origen: string): Promise<{ archivo: string; nombre: string; duracion: number }> {
  const duracion = await duracionMedio(origen)
  if (!(duracion > 0)) throw new Error(`No pude leer el audio «${basename(origen)}».`)
  const base =
    basename(origen, extname(origen))
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\w-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'sonido'
  const archivo = `sonido-${base}-${Date.now().toString(36)}${extname(origen).toLowerCase()}`
  const carpetaMedia = join(proyectos.carpeta(id), 'media')
  mkdirSync(carpetaMedia, { recursive: true })
  copyFileSync(origen, join(carpetaMedia, archivo))
  return { archivo: `media/${archivo}`, nombre: basename(origen, extname(origen)).slice(0, 60), duracion }
}

/** Copia un efecto de sonido incluido a `media/` del proyecto. Sin audio, devuelve null. */
export async function copiarSonidoIncluido(id: string, sonido: string): Promise<{ archivo: string; duracion: number; nombre: string } | null> {
  // Uno de los que trae Obsicut o uno de los que se crearon con IA (la biblioteca propia).
  const s = rutaSonidoPorId(sonido)
  if (!s) return null
  try {
    const media = join(proyectos.carpeta(id), 'media')
    mkdirSync(media, { recursive: true })
    const nombre = `sonido-${sonido}-${randomUUID().slice(0, 8)}${extname(s.ruta).toLowerCase() || '.wav'}`
    copyFileSync(s.ruta, join(media, nombre))
    return { archivo: `media/${nombre}`, duracion: Math.round((await duracionMedio(join(media, nombre))) * 100) / 100 || 0.5, nombre: s.nombre }
  } catch {
    return null
  }
}

/** Un LUT 3D (.cube): se comprueba que se puede leer y se copia a media/luts/ del proyecto. */
export function copiarLut(id: string, origen: string): { ok: true; lut: { archivo: string; nombre: string; intensidad: number } } | { ok: false; error: string } {
  try {
    leerCubeLut(readFileSync(origen, 'utf8'))
  } catch (error) {
    return { ok: false, error: `Ese archivo no es un LUT que pueda usar: ${error instanceof Error ? error.message : String(error)}` }
  }
  const base = basename(origen, extname(origen)).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'lut'
  const nombreArchivo = `${base}-${Date.now().toString(36)}.cube`
  const carpetaLuts = join(proyectos.carpeta(id), 'media', 'luts')
  mkdirSync(carpetaLuts, { recursive: true })
  copyFileSync(origen, join(carpetaLuts, nombreArchivo))
  return { ok: true, lut: { archivo: `media/luts/${nombreArchivo}`, nombre: basename(origen, extname(origen)), intensidad: 1 } }
}

/** Sus canales de la interfaz (y lo que arranca con ellos): una vez, al abrir la app. */
export function registrarBibliotecaProyecto(): void {
  // El «+» de la caja del chat del editor: archivos sueltos o carpetas (de una carpeta, sus videos e imágenes).
  ipcMain.handle('proyecto:agregar-rutas', async (_evento, id: unknown, rutas: unknown) => {
    if (typeof id !== 'string' || !proyectos.get(id) || !Array.isArray(rutas)) return null
    const MEDIO = /\.(mp4|mov|mkv|webm|m4v|jpe?g|png|webp)$/i
    const archivos: string[] = []
    for (const r of rutas.filter((x): x is string => typeof x === 'string' && existsSync(x))) {
      if (statSync(r).isDirectory()) {
        for (const n of readdirSync(r)) if (MEDIO.test(n)) archivos.push(join(r, n))
      } else if (MEDIO.test(r)) archivos.push(r)
    }
    if (!archivos.length) return { agregados: [], fallos: ['Ahí no hay videos ni imágenes que pueda usar.'] }
    const hecho = await agregarRutas(id, archivos)
    const { transcript: _t, ...ligero } = hecho.project
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('proyecto:externo', { proyecto: ligero, quien: 'chat', conTimeline: false })
    return { agregados: hecho.agregados, fallos: hecho.fallos }
  })
  ipcMain.handle('proyecto:agregar-medios', async (_evento, id: unknown) => {
    if (typeof id !== 'string' || !proyectos.get(id)) throw new Error('Proyecto inválido.')
    const r = await dialog.showOpenDialog({
      title: 'Videos o imágenes para tu proyecto',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Videos e imágenes', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v', 'jpg', 'jpeg', 'png', 'webp'] }]
    })
    if (r.canceled || !r.filePaths.length) return null
    return agregarRutas(id, r.filePaths)
  })
  // Archivos soltados o pegados en el editor: los videos y las fotos van a la biblioteca; los audios, a `media/`.
  ipcMain.handle('proyecto:importar-rutas', async (_evento, id: unknown, rutas: unknown) => {
    if (typeof id !== 'string' || !Array.isArray(rutas)) throw new Error('Datos inválidos.')
    if (!proyectos.get(id)) throw new Error('El proyecto ya no existe.')
    const lista = rutas.filter((r): r is string => typeof r === 'string' && existsSync(r) && statSync(r).isFile()).slice(0, 50)
    const esAudio = (r: string) => ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.opus', '.flac'].includes(extname(r).toLowerCase())
    const audios: { archivo: string; nombre: string; duracion: number }[] = []
    const fallos: string[] = []
    for (const r of lista.filter(esAudio)) {
      try {
        audios.push(await copiarAudio(id, r))
      } catch {
        fallos.push(basename(r))
      }
    }
    const otros = lista.filter((r) => !esAudio(r))
    const r = otros.length ? await agregarRutas(id, otros) : { project: proyectos.abrir(id)!, agregados: [], fallos: [] }
    return { project: r.project, agregados: r.agregados, audios, fallos: [...fallos, ...r.fallos] }
  })

  // Un LUT 3D (.cube) para el color de un clip: se comprueba que se puede leer y se copia a media/luts/ del proyecto.
  ipcMain.handle('proyecto:importar-lut', async (_evento, id: unknown) => {
    if (typeof id !== 'string') return { ok: false, error: 'Proyecto inválido.' }
    if (!proyectos.get(id)) return { ok: false, error: 'El proyecto ya no existe.' }
    const eleccion = await dialog.showOpenDialog({ title: 'Elige el LUT', properties: ['openFile'], filters: [{ name: 'LUT 3D', extensions: ['cube'] }] })
    const origen = eleccion.filePaths[0]
    if (eleccion.canceled || !origen) return null
    return copiarLut(id, origen)
  })
  ipcMain.handle('musica:incluida', () => musicaIncluida())
  ipcMain.handle('proyecto:importar-musica', async (_evento, id: unknown, pista: unknown) => {
    if (typeof id !== 'string') return { ok: false, error: 'Proyecto inválido.' }
    if (!proyectos.get(id)) return { ok: false, error: 'El proyecto ya no existe.' }
    const incluida = typeof pista === 'string' ? rutaMusicaIncluida(pista) : null
    if (typeof pista === 'string' && !incluida) return { ok: false, error: 'No encuentro esa música en la biblioteca de Obsicut.' }
    let origen = incluida?.ruta
    if (!origen) {
      const eleccion = await dialog.showOpenDialog({
        title: 'Elige la música',
        properties: ['openFile'],
        filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'opus', 'flac'] }]
      })
      origen = eleccion.filePaths[0]
      if (eleccion.canceled || !origen) return null
    }
    try {
      const ext = extname(origen).toLowerCase()
      const base = basename(origen, extname(origen))
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\w-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'musica'
      const nombreArchivo = `${base}-${Date.now().toString(36)}${ext}`
      const carpetaMedia = join(proyectos.carpeta(id), 'media')
      mkdirSync(carpetaMedia, { recursive: true })
      copyFileSync(origen, join(carpetaMedia, nombreArchivo))
      return {
        ok: true,
        musica: musicaNueva(`media/${nombreArchivo}`, incluida?.titulo ?? basename(origen))
      }
    } catch (error) {
      return { ok: false, error: `No pude copiar la música: ${error instanceof Error ? error.message : String(error)}` }
    }
  })

  // Los sonidos que el agente creó con IA (la biblioteca propia), para el menú «Sonido».
  ipcMain.handle('sonidos:propios', () => listarSonidosPropios().map(({ id, nombre, tipo, para, duracion }) => ({ id, nombre, tipo, para, duracion })))

  // El paquete de sonidos (miles): sus categorías y, buscando por palabras y/o categoría, los primeros que coinciden.
  ipcMain.handle('sonidos:paquete-categorias', () => categoriasPaquete())
  ipcMain.handle('sonidos:paquete-buscar', (_evento, texto: unknown, categoria: unknown) => {
    const r = buscarPaquete(typeof texto === 'string' ? texto.slice(0, 80) : '', typeof categoria === 'string' ? categoria.slice(0, 80) : '', 60)
    return { total: r.total, sonidos: r.sonidos.map(({ id, nombre, categoria, sub, duracion }) => ({ id, nombre, categoria, sub, duracion })) }
  })

  // Un efecto de sonido para la pista de sonidos: uno de los incluidos o uno del equipo.
  ipcMain.handle('proyecto:poner-sonido', async (_evento, id: unknown, incluido: unknown) => {
    if (typeof id !== 'string') return { ok: false, error: 'Proyecto inválido.' }
    if (!proyectos.get(id)) return { ok: false, error: 'El proyecto ya no existe.' }
    let origen: string
    let nombre: string
    if (typeof incluido === 'string') {
      const s = rutaSonidoPorId(incluido)
      if (!s) return { ok: false, error: 'Ese sonido no existe.' }
      origen = s.ruta
      nombre = s.nombre
    } else {
      const eleccion = await dialog.showOpenDialog({
        title: 'Elige el efecto de sonido',
        properties: ['openFile'],
        filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'opus', 'flac'] }]
      })
      if (eleccion.canceled || !eleccion.filePaths[0]) return null
      origen = eleccion.filePaths[0]
      nombre = basename(origen, extname(origen)).slice(0, 60)
    }
    try {
      const duracion = await duracionMedio(origen)
      if (!(duracion > 0)) return { ok: false, error: 'No pude leer ese audio.' }
      const base = basename(origen, extname(origen))
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\w-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'sonido'
      const nombreArchivo = `sonido-${base}-${Date.now().toString(36)}${extname(origen).toLowerCase()}`
      const carpetaMedia = join(proyectos.carpeta(id), 'media')
      mkdirSync(carpetaMedia, { recursive: true })
      copyFileSync(origen, join(carpetaMedia, nombreArchivo))
      return { ok: true, sonido: { archivo: `media/${nombreArchivo}`, nombre, duracion } }
    } catch (error) {
      return { ok: false, error: `No pude poner el sonido: ${error instanceof Error ? error.message : String(error)}` }
    }
  })
}
