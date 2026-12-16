import { ipcMain } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { ANIMAR_CAPA, duracionesDeMedios, duracionTimeline, fuenteEnClip, normalizarTimeline, type Timeline, tramos, zonaEn } from '../../shared/timeline'
import type { Project } from '../../shared/types'
import { resolverBinario } from '../binarios'
import { ejecutar, ejecutarSinShell } from '../crear'
import { estabilizarTramo } from '../estabilizar'
import { exportarTimeline } from '../exportar'
import { duracionMedio } from '../ffmpeg'
import { desfasePorSonido } from '../multicam'
import { picosDeArchivo } from '../onda'
import { borrarObjetoDeClip, cambiarCieloDeClip, recortarObjetoDeClip, recortarPersonaDeClip, type ZonaObjeto } from '../persona'
import { buscarPython, rutaScriptPython } from '../transcribir'
import { carasEnTimeline } from '../caras'
import { agregarRutas } from './bibliotecaproyecto'
import { enviarProgreso, proyectos } from './estado'

/**
 * Las herramientas de un clip: quitar el fondo, congelar, estabilizar, seguir una zona, anidar, sincronizar,
 * separar el audio, animar una imagen, recortar una persona o un objeto, borrar un objeto y cambiar el cielo.
 */

/**
 * Quita el fondo de una imagen de la biblioteca con el kit (un fondo liso al momento; cualquier otra foto,
 * con el modelo ISNet) y la agrega como un medio nuevo (un PNG con transparencia), para usarla como capa.
 * El original no se toca.
 */
export async function quitarFondo(id: string, medio: string): Promise<{ project: Project; medio: string }> {
  const p = proyectos.abrir(id)
  if (!p) throw new Error('El proyecto ya no existe.')
  const m = p.medios?.find((x) => x.id === medio)
  if (!m) throw new Error('Ese medio ya no está en la biblioteca.')
  const py = await buscarPython()
  const kit = rutaScriptPython(join('kit', 'kit.py'))
  if (!py || !existsSync(kit)) throw new Error('Hace falta Python para quitar fondos (Ajustes › Sistema).')
  const carpeta = join(proyectos.carpeta(id), 'recortes')
  mkdirSync(carpeta, { recursive: true })
  const esVideo = m.tipo === 'video'
  // Un video sobre verde (llave de color): sale un WebM con transparencia; una imagen, un PNG.
  const salida = join(carpeta, `${basename(m.nombre, extname(m.nombre)).slice(0, 40)}-sin-fondo-${randomUUID().slice(0, 6)}.${esVideo ? 'webm' : 'png'}`)
  const cita = (x: string) => (/[\s"]/.test(x) ? `"${x}"` : x)
  // La primera vez con una foto de fondo variado se baja el modelo (178 MB): hasta 15 minutos.
  const r = await ejecutar(
    [[py.cmd, ...py.args].map(cita).join(' '), cita(kit), esVideo ? 'recortar-video' : 'recortar', cita(m.ruta), '--salida', cita(salida)],
    carpeta,
    900_000
  )
  if (r.codigo !== 0 || !existsSync(salida)) {
    const motivo = r.salida.trim().split('\n').filter(Boolean).pop() ?? ''
    throw new Error(motivo.length < 300 && motivo ? motivo : 'No pude quitarle el fondo.')
  }
  const agregado = await agregarRutas(id, [salida])
  const nuevo = agregado.agregados[0]
  if (!nuevo) throw new Error(`No pude agregar el recorte: ${agregado.fallos.join(', ')}`)
  return { project: agregado.project, medio: nuevo }
}
/**
 * Congelar cuadro (como «Insertar segmento congelado» de Premiere): el cuadro de un video en el segundo `segundo` de
 * su fuente sale como imagen a la biblioteca, para ponerlo como un clip quieto.
 */
export async function congelarCuadro(id: string, fuente: string, segundo: number): Promise<{ project: Project; medio: string }> {
  const p = proyectos.abrir(id)
  if (!p) throw new Error('El proyecto ya no existe.')
  const ruta = fuente === 'principal' ? p.source.path : p.medios?.find((m) => m.id === fuente && m.tipo === 'video')?.ruta
  if (!ruta) throw new Error('Solo se congela un cuadro de un video.')
  const carpeta = join(proyectos.carpeta(id), 'congelados')
  mkdirSync(carpeta, { recursive: true })
  const salida = join(carpeta, `cuadro-${Math.round(Math.max(0, segundo) * 1000)}-${randomUUID().slice(0, 6)}.png`)
  const r = await ejecutarSinShell(resolverBinario('ffmpeg') ?? 'ffmpeg', ['-y', '-v', 'error', '-ss', Math.max(0, segundo).toFixed(3), '-i', ruta, '-frames:v', '1', salida], carpeta, 60_000)
  if (r.codigo !== 0 || !existsSync(salida)) throw new Error('No pude sacar ese cuadro del video.')
  const agregado = await agregarRutas(id, [salida])
  const nuevo = agregado.agregados[0]
  if (!nuevo) throw new Error(`No pude agregar el cuadro: ${agregado.fallos.join(', ')}`)
  return { project: agregado.project, medio: nuevo }
}
/**
 * Anima una imagen recortada de la biblioteca (respira, se balancea, ondea, flota, humo) con el kit: un
 * WebM con transparencia en bucle que entra a la biblioteca. Como el «Puppet» de After Effects: sin créditos.
 */
export async function animarImagen(id: string, medio: string, tipo: string): Promise<{ project: Project; medio: string; escala: number; avisos?: string[] }> {
  const p = proyectos.abrir(id)
  if (!p) throw new Error('El proyecto ya no existe.')
  const m = p.medios?.find((x) => x.id === medio)
  if (!m || m.tipo !== 'imagen') throw new Error('Solo se anima una imagen (mejor recortada, sin fondo).')
  if (!ANIMAR_CAPA.some((a) => a.id === tipo)) throw new Error('Ese movimiento no existe.')
  const py = await buscarPython()
  const kit = rutaScriptPython(join('kit', 'kit.py'))
  if (!py || !existsSync(kit)) throw new Error('Hace falta Python para animar (Ajustes › Sistema).')
  const carpeta = join(proyectos.carpeta(id), 'animadas')
  mkdirSync(carpeta, { recursive: true })
  const salida = join(carpeta, `${basename(m.nombre, extname(m.nombre)).slice(0, 40)}-${tipo}-${randomUUID().slice(0, 6)}.webm`)
  const cita = (x: string) => (/[\s"]/.test(x) ? `"${x}"` : x)
  const r = await ejecutar([[py.cmd, ...py.args].map(cita).join(' '), cita(kit), 'animar', cita(m.ruta), '--tipo', tipo, '--salida', cita(salida)], carpeta, 600_000)
  if (r.codigo !== 0 || !existsSync(salida)) {
    const motivo = r.salida.trim().split('\n').filter(Boolean).pop() ?? ''
    throw new Error(motivo.length < 300 && motivo ? motivo : 'No pude animarla.')
  }
  const agregado = await agregarRutas(id, [salida])
  const nuevo = agregado.agregados[0]
  if (!nuevo) throw new Error(`No pude agregar la animación: ${agregado.fallos.join(', ')}`)
  // Lo que contesta el kit: cuánto más ancha es la animación que la imagen y, en la marioneta, sus avisos.
  let info: { escala?: number; avisos?: string[] } = {}
  try {
    info = JSON.parse(r.salida.trim().split(/\r?\n/).filter((l) => l.startsWith('{')).pop() ?? '{}')
  } catch {
    info = {}
  }
  return {
    project: agregado.project,
    medio: nuevo,
    escala: typeof info.escala === 'number' && info.escala >= 1 ? info.escala : 1.16,
    ...(Array.isArray(info.avisos) && info.avisos.length ? { avisos: info.avisos.map(String) } : {})
  }
}
/**
 * Separa del fondo a la persona de un clip (tal como se ve) y deja el recorte en la biblioteca: se pone encima del
 * mismo clip, en la pista más alta, y lo que quede entre los dos se ve detrás de ella.
 */
export async function recortarPersona(id: string, tl: Timeline, clipId: string) {
  const p = proyectos.abrir(id)
  if (!p) throw new Error('El proyecto ya no existe.')
  const r = await recortarPersonaDeClip(p, proyectos.carpeta(id), tl, clipId, (pct, texto) => enviarProgreso({ id, fase: 'persona', pct, texto: texto ?? 'Separando a la persona' }))
  let project = p
  let medio = p.medios?.find((m) => m.ruta === r.archivo)?.id
  if (!medio) {
    const hecho = await agregarRutas(id, [r.archivo])
    if (!hecho.agregados.length) throw new Error(hecho.fallos[0] ?? 'No pude agregar el recorte a la biblioteca.')
    project = hecho.project
    medio = hecho.agregados[0]
  }
  return { project, medio, inicio: r.inicio, duracion: r.duracion, clip: clipId }
}
/** Borra un objeto de un clip (tal como se ve) y deja el clip sin él en la biblioteca: va encima del mismo clip. */
export async function borrarObjeto(id: string, tl: Timeline, clipId: string, zona: ZonaObjeto, hasta?: ZonaObjeto) {
  const p = proyectos.abrir(id)
  if (!p) throw new Error('El proyecto ya no existe.')
  const r = await borrarObjetoDeClip(p, proyectos.carpeta(id), tl, clipId, zona, hasta, (pct, texto) => enviarProgreso({ id, fase: 'persona', pct, texto: texto ?? 'Borrando el objeto' }))
  let project = p
  let medio = p.medios?.find((m) => m.ruta === r.archivo)?.id
  if (!medio) {
    const hecho = await agregarRutas(id, [r.archivo])
    if (!hecho.agregados.length) throw new Error(hecho.fallos[0] ?? 'No pude agregar el clip a la biblioteca.')
    project = hecho.project
    medio = hecho.agregados[0]
  }
  return { project, medio, inicio: r.inicio, duracion: r.duracion, clip: clipId }
}
/** Recorta un objeto de un clip (rotoscopia por clic): el WebM con transparencia queda en la biblioteca y va encima del clip. */
export async function recortarObjeto(id: string, tl: Timeline, clipId: string, zona: ZonaObjeto) {
  const p = proyectos.abrir(id)
  if (!p) throw new Error('El proyecto ya no existe.')
  const r = await recortarObjetoDeClip(p, proyectos.carpeta(id), tl, clipId, zona, (pct, texto) => enviarProgreso({ id, fase: 'persona', pct, texto: texto ?? 'Recortando el objeto' }))
  let project = p
  let medio = p.medios?.find((m) => m.ruta === r.archivo)?.id
  if (!medio) {
    const hecho = await agregarRutas(id, [r.archivo])
    if (!hecho.agregados.length) throw new Error(hecho.fallos[0] ?? 'No pude agregar el recorte a la biblioteca.')
    project = hecho.project
    medio = hecho.agregados[0]
  }
  return { project, medio, inicio: r.inicio, duracion: r.duracion, clip: clipId }
}
/** Cambia el cielo de un clip (tal como se ve) y deja el clip con el cielo nuevo en la biblioteca: va encima del mismo clip. */
export async function cambiarCielo(id: string, tl: Timeline, clipId: string, cielo: string) {
  const p = proyectos.abrir(id)
  if (!p) throw new Error('El proyecto ya no existe.')
  const r = await cambiarCieloDeClip(p, proyectos.carpeta(id), tl, clipId, cielo, (pct, texto) => enviarProgreso({ id, fase: 'persona', pct, texto: texto ?? 'Cambiando el cielo' }))
  let project = p
  let medio = p.medios?.find((m) => m.ruta === r.archivo)?.id
  if (!medio) {
    const hecho = await agregarRutas(id, [r.archivo])
    if (!hecho.agregados.length) throw new Error(hecho.fallos[0] ?? 'No pude agregar el clip a la biblioteca.')
    project = hecho.project
    medio = hecho.agregados[0]
  }
  return { project, medio, inicio: r.inicio, duracion: r.duracion, clip: clipId }
}

/** Estabiliza el tramo que usa un clip: sale a la biblioteca un MP4 nuevo (el original no se toca). */
export async function estabilizarClip(id: string, fuente: string, desde: number, hasta: number): Promise<{ project: Project; medio: string; desde: number }> {
  const p = proyectos.abrir(id)
  if (!p) throw new Error('El proyecto ya no existe.')
  const ruta = fuente === 'principal' ? p.source.path : p.medios?.find((m) => m.id === fuente && m.tipo === 'video')?.ruta
  if (!ruta) throw new Error('Solo se estabiliza un video.')
  // Un poco de margen a cada lado: así el clip se puede alargar un poco después sin volver a estabilizar.
  const a = Math.max(0, desde - 1)
  const b = hasta + 1
  const salida = await estabilizarTramo(ruta, a, b, join(proyectos.carpeta(id), 'estabilizados'), (f) =>
    enviarProgreso({ id, fase: 'render', pct: f, texto: `Estabilizando ${Math.round(f * 100)} %` })
  )
  const agregado = await agregarRutas(id, [salida])
  const nuevo = agregado.agregados[0]
  if (!nuevo) throw new Error(`No pude agregar la toma estabilizada: ${agregado.fallos.join(', ')}`)
  return { project: agregado.project, medio: nuevo, desde: a }
}

/** Lo que se pide para seguir una zona: el tramo del video (en su fuente), el segundo del que sale la caja y la caja. */
export interface PedidoSeguir {
  desde: number
  hasta: number
  en: number
  x: number
  y: number
  ancho: number
  alto: number
}

/** Sigue una zona (una cara que se mueve): su centro en cada momento del tramo, con OpenCV. */
export async function seguirZona(id: string, fuente: string, q: PedidoSeguir): Promise<{ recorrido: { f: number; x: number; y: number }[]; perdido: number }> {
  const p = proyectos.abrir(id)
  if (!p) throw new Error('El proyecto ya no existe.')
  const ruta = fuente === 'principal' ? p.source.path : p.medios?.find((m) => m.id === fuente && m.tipo === 'video')?.ruta
  if (!ruta) throw new Error('Solo se sigue algo dentro de un video.')
  const py = await buscarPython()
  const script = rutaScriptPython('seguir.py')
  if (!py || !existsSync(script)) throw new Error('Hace falta Python para seguir una zona (Ajustes › Sistema).')
  const carpeta = join(proyectos.carpeta(id), 'seguimiento')
  mkdirSync(carpeta, { recursive: true })
  const salida = join(carpeta, `zona-${randomUUID().slice(0, 8)}.json`)
  const arg = (n: string, v: unknown) => [`--${n}`, String(v)]
  const r = await ejecutarSinShell(
    py.cmd,
    [...py.args, script, ruta, salida, ...arg('desde', q.desde), ...arg('hasta', q.hasta), ...arg('en', q.en), ...arg('x', q.x), ...arg('y', q.y), ...arg('ancho', q.ancho), ...arg('alto', q.alto)],
    carpeta,
    600_000
  )
  if (r.codigo !== 0 || !existsSync(salida)) {
    const motivo = r.salida.trim().split('\n').filter(Boolean).pop() ?? ''
    throw new Error(motivo && motivo.length < 300 ? motivo : 'No pude seguir esa zona.')
  }
  const datos = JSON.parse(readFileSync(salida, 'utf8')) as { recorrido: { f: number; x: number; y: number }[]; perdido: number }
  rmSync(salida, { force: true })
  return datos
}

/** Lo que se pide para pegar algo a una superficie: el tramo del video (en su fuente), el segundo de las esquinas y ellas. */
export interface PedidoPegar {
  desde: number
  hasta: number
  en: number
  /** Las cuatro esquinas de la superficie en ese segundo, en fracciones del cuadro, de arriba-izq en sentido del reloj. */
  esquinas: [number, number][]
}

export interface RecorridoEsquinas {
  recorrido: { f: number; c: [number, number][] }[]
  perdido: number
}

/** Si un pedido de pegar viene bien formado (lo usan la interfaz y el agente). */
export function pedidoPegarValido(q: unknown): q is PedidoPegar {
  const p = (q ?? {}) as { desde?: unknown; hasta?: unknown; en?: unknown; esquinas?: unknown }
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
  return (
    num(p.desde) &&
    num(p.hasta) &&
    num(p.en) &&
    p.hasta > p.desde &&
    Array.isArray(p.esquinas) &&
    p.esquinas.length === 4 &&
    p.esquinas.every((x) => Array.isArray(x) && x.length === 2 && num(x[0]) && num(x[1]))
  )
}

/** Sigue una superficie plana (una pared, un cartel): sus cuatro esquinas en cada momento del tramo, con OpenCV. */
export async function pegarSuperficie(id: string, fuente: string, q: PedidoPegar): Promise<RecorridoEsquinas> {
  const p = proyectos.abrir(id)
  if (!p) throw new Error('El proyecto ya no existe.')
  const ruta = fuente === 'principal' ? p.source.path : p.medios?.find((m) => m.id === fuente && m.tipo === 'video')?.ruta
  if (!ruta) throw new Error('Solo se sigue una superficie dentro de un video.')
  const py = await buscarPython()
  const script = rutaScriptPython('pegar.py')
  if (!py || !existsSync(script)) throw new Error('Hace falta Python para seguir una superficie (Ajustes › Sistema).')
  const carpeta = join(proyectos.carpeta(id), 'seguimiento')
  mkdirSync(carpeta, { recursive: true })
  const salida = join(carpeta, `superficie-${randomUUID().slice(0, 8)}.json`)
  const arg = (n: string, v: unknown) => [`--${n}`, String(v)]
  const r = await ejecutarSinShell(
    py.cmd,
    [...py.args, script, ruta, salida, ...arg('desde', q.desde), ...arg('hasta', q.hasta), ...arg('en', q.en), ...arg('esquinas', JSON.stringify(q.esquinas))],
    carpeta,
    900_000
  )
  if (r.codigo !== 0 || !existsSync(salida)) {
    const motivo = r.salida.trim().split('\n').filter(Boolean).pop() ?? ''
    throw new Error(motivo && motivo.length < 300 ? motivo : 'No pude seguir esa superficie.')
  }
  const datos = JSON.parse(readFileSync(salida, 'utf8')) as RecorridoEsquinas
  rmSync(salida, { force: true })
  return datos
}

/** Sus canales de la interfaz (y lo que arranca con ellos): una vez, al abrir la app. */
export function registrarHerramientasClip(): void {
  // Estabilizar: el tramo que usa el clip sale estabilizado a la biblioteca (el original no se toca).
  ipcMain.handle('proyecto:estabilizar', async (_evento, id: unknown, fuente: unknown, desde: unknown, hasta: unknown) => {
    if (typeof id !== 'string' || typeof fuente !== 'string' || typeof desde !== 'number' || typeof hasta !== 'number' || !(hasta > desde)) throw new Error('Datos inválidos.')
    return estabilizarClip(id, fuente, desde, hasta)
  })
  // Seguir una zona tapada (una cara que se mueve): su centro en cada momento del tramo, con OpenCV.
  ipcMain.handle('proyecto:seguir-zona', async (_evento, id: unknown, fuente: unknown, pedido: unknown) => {
    const q = (pedido ?? {}) as { desde?: unknown; hasta?: unknown; en?: unknown; x?: unknown; y?: unknown; ancho?: unknown; alto?: unknown }
    const nums = [q.desde, q.hasta, q.en, q.x, q.y, q.ancho, q.alto]
    if (typeof id !== 'string' || typeof fuente !== 'string' || !nums.every((v) => typeof v === 'number' && Number.isFinite(v))) throw new Error('Datos inválidos.')
    return seguirZona(id, fuente, q as PedidoSeguir)
  })
  // Pegar una capa a una superficie (una pared, un cartel): sus cuatro esquinas en cada momento del tramo, con OpenCV.
  ipcMain.handle('proyecto:pegar-superficie', async (_evento, id: unknown, fuente: unknown, pedido: unknown) => {
    if (typeof id !== 'string' || typeof fuente !== 'string' || !pedidoPegarValido(pedido)) throw new Error('Datos inválidos.')
    return pegarSuperficie(id, fuente, pedido)
  })
  // Dónde están las caras en un tramo de la timeline (para que un texto o una capa no las tape), con OpenCV.
  ipcMain.handle('proyecto:caras-en-tramo', async (_evento, id: unknown, timeline: unknown, desde: unknown, hasta: unknown) => {
    if (typeof id !== 'string' || typeof desde !== 'number' || typeof hasta !== 'number' || !Number.isFinite(desde) || !Number.isFinite(hasta) || !(hasta > desde))
      throw new Error('Datos inválidos.')
    const p = proyectos.abrir(id)
    if (!p) throw new Error('El proyecto ya no existe.')
    const valida = normalizarTimeline(timeline, p.source.duration, duracionesDeMedios(p.medios))
    return carasEnTimeline(p, valida, proyectos.carpeta(id), Math.max(0, desde), hasta)
  })
  // Anidar: los clips elegidos se renderizan en un solo video (con su color, sus efectos y su sonido) que entra a la
  // biblioteca; el editor pone ese clip en su lugar y guarda los de dentro para desanidar.
  ipcMain.handle('proyecto:anidar', async (_evento, id: unknown, clips: unknown) => {
    if (typeof id !== 'string' || !Array.isArray(clips) || clips.length < 2) throw new Error('Elige al menos dos clips seguidos.')
    const p = proyectos.abrir(id)
    if (!p) throw new Error('El proyecto ya no existe.')
    const dentro = normalizarTimeline({ version: 1, clips, textos: [] }, p.source.duration, duracionesDeMedios(p.medios))
    if (dentro.clips.length < 2) throw new Error('Esos clips ya no están en el proyecto.')
    const carpeta = join(proyectos.carpeta(id), 'anidados', randomUUID().slice(0, 8))
    const r = await exportarTimeline(p, dentro, proyectos.carpeta(id), { formato: 'original', subtitulos: false, calidad: 'alta' }, (pct) =>
      enviarProgreso({ id, fase: 'render', pct, texto: `Anidando ${Math.round(pct * 100)} %` })
    , carpeta)
    if (!r.ok || !r.output) throw new Error(r.error ?? 'No pude anidar esos clips.')
    const final = join(carpeta, `anidado-${dentro.clips.length}-clips.mp4`)
    renameSync(r.output, final)
    const agregado = await agregarRutas(id, [final])
    const nuevo = agregado.agregados[0]
    if (!nuevo) throw new Error(`No pude agregar el anidado: ${agregado.fallos.join(', ')}`)
    const m = agregado.project.medios?.find((x) => x.id === nuevo)
    return { project: agregado.project, medio: nuevo, duracion: m?.duracion ?? duracionTimeline(dentro) }
  })
  // Multicámara: el desfase de cada toma respecto de la primera, comparando la forma de su sonido.
  ipcMain.handle('proyecto:sincronizar', async (_evento, id: unknown, fuentes: unknown) => {
    if (typeof id !== 'string' || !Array.isArray(fuentes) || fuentes.length < 2) throw new Error('Elige al menos dos tomas.')
    const p = proyectos.abrir(id)
    if (!p) throw new Error('El proyecto ya no existe.')
    const rutas = fuentes.map((f) => (f === 'principal' ? p.source.path : p.medios?.find((m) => m.id === f && m.tipo === 'video')?.ruta))
    if (rutas.some((r) => !r)) throw new Error('Una de las tomas ya no está en la biblioteca.')
    const picos = await Promise.all(rutas.map((r) => picosDeArchivo(r!, proyectos.carpeta(id))))
    if (!picos[0]?.length) throw new Error('La primera toma no tiene sonido: no hay con qué sincronizar.')
    return fuentes.map((f, i) => {
      if (i === 0) return { fuente: String(f), desfase: 0, confianza: 1 }
      if (!picos[i]?.length) return { fuente: String(f), desfase: 0, confianza: 0 }
      return { fuente: String(f), ...desfasePorSonido(picos[0]!, picos[i]!) }
    })
  })
  // Separar el audio: el sonido de un tramo de un video sale a `media/` como WAV, para ponerlo en una pista de sonidos.
  ipcMain.handle('proyecto:extraer-audio', async (_evento, id: unknown, fuente: unknown, desde: unknown, hasta: unknown, velocidad: unknown) => {
    if (typeof id !== 'string' || typeof fuente !== 'string' || typeof desde !== 'number' || typeof hasta !== 'number' || !(hasta > desde)) throw new Error('Datos inválidos.')
    const p = proyectos.abrir(id)
    if (!p) throw new Error('El proyecto ya no existe.')
    const m = fuente === 'principal' ? null : p.medios?.find((x) => x.id === fuente && x.tipo === 'video')
    const ruta = fuente === 'principal' ? p.source.path : m?.ruta
    if (!ruta) throw new Error('Solo se separa el sonido de un video.')
    const media = join(proyectos.carpeta(id), 'media')
    mkdirSync(media, { recursive: true })
    const nombre = `audio-${randomUUID().slice(0, 8)}.wav`
    // Con la velocidad del clip (0.25× a 4×): atempo la cambia sin cambiar el tono, en pasos de 0.5 a 2.
    const v = typeof velocidad === 'number' && Number.isFinite(velocidad) ? Math.min(4, Math.max(0.25, velocidad)) : 1
    const pasos: number[] = []
    for (let resto = v; Math.abs(resto - 1) > 0.001; ) {
      const paso = Math.min(2, Math.max(0.5, resto))
      pasos.push(paso)
      resto /= paso
    }
    const tempo = pasos.length ? ['-af', pasos.map((x) => `atempo=${x.toFixed(4)}`).join(',')] : []
    const r = await ejecutar(
      [`"${resolverBinario('ffmpeg') ?? 'ffmpeg'}"`, '-y', '-v', 'error', '-ss', Math.max(0, desde).toFixed(3), '-t', (hasta - desde).toFixed(3), '-i', `"${ruta}"`, '-vn', ...tempo, '-ac', '2', '-ar', '48000', `"${join(media, nombre)}"`],
      media,
      300_000
    )
    if (r.codigo !== 0 || !existsSync(join(media, nombre))) throw new Error('Ese video no tiene sonido que separar.')
    const duracion = Math.round((await duracionMedio(join(media, nombre))) * 1000) / 1000
    return { archivo: `media/${nombre}`, duracion: duracion || hasta - desde, nombre: `Sonido de ${fuente === 'principal' ? p.name : m!.nombre}`.slice(0, 60) }
  })
  ipcMain.handle('proyecto:congelar', (_evento, id: unknown, fuente: unknown, segundo: unknown) => {
    if (typeof id !== 'string' || typeof fuente !== 'string' || typeof segundo !== 'number' || !Number.isFinite(segundo)) throw new Error('Datos inválidos.')
    return congelarCuadro(id, fuente, segundo)
  })
  ipcMain.handle('proyecto:animar-imagen', (_evento, id: unknown, medio: unknown, tipo: unknown) => {
    if (typeof id !== 'string' || typeof medio !== 'string' || typeof tipo !== 'string') throw new Error('Datos inválidos.')
    return animarImagen(id, medio, tipo)
  })
  // La onda de un video o audio del proyecto (para la línea de tiempo): sus picos, calculados una vez y guardados.
  ipcMain.handle('proyecto:onda', (_evento, id: unknown, fuente: unknown) => {
    if (typeof id !== 'string' || typeof fuente !== 'string') return null
    const proyecto = proyectos.get(id)
    if (!proyecto) return null
    const ruta = fuente === 'principal' ? proyecto.source.path : proyecto.medios?.find((m) => m.id === fuente && m.tipo === 'video')?.ruta
    return ruta ? picosDeArchivo(ruta, proyectos.carpeta(id)) : null
  })
  ipcMain.handle('proyecto:quitar-fondo', (_evento, id: unknown, medio: unknown) => {
    if (typeof id !== 'string' || typeof medio !== 'string') throw new Error('Datos inválidos.')
    return quitarFondo(id, medio)
  })

  // Recorta el objeto de la primera zona «Recortar» del clip (su caja al empezar el clip).
  ipcMain.handle('objeto:recortar', async (_evento, id: unknown, timeline: unknown, clip: unknown) => {
    const p = typeof id === 'string' ? proyectos.abrir(id) : null
    if (!p || !timeline || typeof timeline !== 'object' || typeof clip !== 'string') throw new Error('Datos inválidos.')
    const tl = normalizarTimeline(timeline, p.source.duration, duracionesDeMedios(p.medios))
    const tr = tramos(tl).find((t) => t.clip.id === clip)
    const z = tr?.clip.zonas?.find((x) => x.modo === 'recortar')
    if (!tr || !z) throw new Error('Marca primero una zona en modo «Recortar» sobre el objeto.')
    const e = zonaEn(z, tr.clip.entrada)
    return recortarObjeto(p.id, tl, clip, { x: e.x, y: e.y, ancho: z.ancho, alto: z.alto })
  })
  ipcMain.handle('cielo:cambiar', async (_evento, id: unknown, timeline: unknown, clip: unknown, cielo: unknown) => {
    const p = typeof id === 'string' ? proyectos.abrir(id) : null
    if (!p || !timeline || typeof timeline !== 'object' || typeof clip !== 'string' || typeof cielo !== 'string' || !cielo.trim() || cielo.length > 400) throw new Error('Datos inválidos.')
    return cambiarCielo(p.id, normalizarTimeline(timeline, p.source.duration, duracionesDeMedios(p.medios)), clip, cielo.trim())
  })
  // Borra el objeto de la primera zona «Borrar» del clip (sigue su recorrido si la zona sigue algo que se mueve).
  ipcMain.handle('objeto:borrar', async (_evento, id: unknown, timeline: unknown, clip: unknown) => {
    const p = typeof id === 'string' ? proyectos.abrir(id) : null
    if (!p || !timeline || typeof timeline !== 'object' || typeof clip !== 'string') throw new Error('Datos inválidos.')
    const tl = normalizarTimeline(timeline, p.source.duration, duracionesDeMedios(p.medios))
    const tr = tramos(tl).find((t) => t.clip.id === clip)
    const z = tr?.clip.zonas?.find((x) => x.modo === 'borrar')
    if (!tr || !z) throw new Error('Marca primero una zona en modo «Borrar» sobre el objeto.')
    const largo = tr.fin - tr.inicio
    const pasos: number[][] = []
    for (let s = 0; s <= largo + 1e-6; s += z.recorrido?.length ? 0.1 : largo || 1) {
      const e = zonaEn(z, fuenteEnClip(tr.clip, Math.min(s, largo)))
      pasos.push([Math.round(s * 1000) / 1000, e.x, e.y, z.ancho, z.alto])
    }
    return borrarObjeto(p.id, tl, clip, { x: z.x, y: z.y, ancho: z.ancho, alto: z.alto, recorrido: pasos })
  })
  ipcMain.handle('persona:recortar', async (_evento, id: unknown, timeline: unknown, clip: unknown) => {
    const p = typeof id === 'string' ? proyectos.abrir(id) : null
    if (!p || !timeline || typeof timeline !== 'object' || typeof clip !== 'string') throw new Error('Datos inválidos.')
    return recortarPersona(p.id, normalizarTimeline(timeline, p.source.duration, duracionesDeMedios(p.medios)), clip)
  })
}
