/**
 * Dónde están las caras en un tramo de la timeline, en fracciones del cuadro: para que un texto o una capa no las tape.
 * Mira unos cuantos momentos del tramo (con caras.py, OpenCV) en el material de cada clip y los lleva al cuadro con el
 * encuadre de ese clip. Lo ya mirado se guarda en `caras/` del proyecto: volver a pedirlo no vuelve a leer el video.
 */
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { caraEnCuadro, type CajaEspacio, type CaraFuente } from '../shared/espacio'
import { pinturaDeClip } from '../shared/motor/escena'
import { FUENTE_PRINCIPAL, timelineActiva, ubicar, type Timeline } from '../shared/timeline'
import type { Project } from '../shared/types'
import { ejecutarSinShell } from './crear'
import { buscarPython, rutaScriptPython } from './transcribir'

/** Cuántos momentos se miran como mucho en un tramo (uno cada medio segundo hasta ahí). */
const MAX_MUESTRAS = 24

export interface CarasEnTramo {
  /** Las caras vistas en el tramo (todas las de cada momento), en fracciones del cuadro. */
  caras: CajaEspacio[]
  /** Cuántos momentos se pudieron leer y mirar. */
  muestras: number
  /** Cuántos había que mirar (los que caen sobre un video del proyecto, esté o no su archivo). */
  pedidas: number
}

interface Lectura {
  ancho: number
  alto: number
  muestras: { t: number; caras: CaraFuente[] }[]
}

/** Las caras de una fuente en esos segundos (de la fuente), con lo ya guardado si está. */
async function carasDeFuente(ruta: string, tiempos: number[], carpeta: string): Promise<Lectura> {
  const info = statSync(ruta)
  const clave = createHash('sha1').update(JSON.stringify([ruta, info.size, info.mtimeMs, tiempos])).digest('hex').slice(0, 16)
  const dir = join(carpeta, 'caras')
  mkdirSync(dir, { recursive: true })
  const guardado = join(dir, `${clave}.json`)
  if (existsSync(guardado)) {
    try {
      const previa = JSON.parse(readFileSync(guardado, 'utf8')) as Lectura
      // Solo vale si tiene todos los segundos pedidos: una lectura a medias (de antes) se descarta y se vuelve a leer.
      if (Array.isArray(previa.muestras) && tiempos.every((t) => previa.muestras.some((m) => Math.abs(m.t - t) < 0.0005))) return previa
      rmSync(guardado, { force: true })
    } catch {
      rmSync(guardado, { force: true })
    }
  }
  const py = await buscarPython()
  const script = rutaScriptPython('caras.py')
  if (!py || !existsSync(script)) throw new Error('Hace falta Python para buscar las caras (Ajustes › Sistema).')
  // Un temporal por lectura: dos búsquedas del mismo tramo a la vez no se pisan.
  const salida = join(dir, `${clave}.${process.pid}.${randomBytes(4).toString('hex')}.tmp.json`)
  const r = await ejecutarSinShell(py.cmd, [...py.args, script, ruta, salida, '--tiempos', tiempos.map((t) => t.toFixed(3)).join(',')], dir, 300_000)
  if (r.codigo !== 0 || !existsSync(salida)) {
    const motivo = r.salida.trim().split('\n').filter(Boolean).pop() ?? ''
    throw new Error(motivo && motivo.length < 300 ? motivo : 'No pude buscar las caras en ese tramo.')
  }
  const datos = JSON.parse(readFileSync(salida, 'utf8')) as Lectura
  rmSync(salida, { force: true })
  // Solo se guarda una lectura completa: si algún cuadro falló, volver a pedirlo lo vuelve a intentar.
  if (tiempos.every((t) => datos.muestras.some((m) => Math.abs(m.t - t) < 0.0005))) writeFileSync(guardado, JSON.stringify(datos), 'utf8')
  return datos
}

/** Las caras que se ven entre `desde` y `hasta` (segundos de la timeline). */
export async function carasEnTimeline(proyecto: Project, entrada: Timeline, carpeta: string, desde: number, hasta: number): Promise<CarasEnTramo> {
  const tl = timelineActiva(entrada)
  const ancho = proyecto.source.width || 1920
  const alto = proyecto.source.height || 1080
  const medidas: Record<string, { w: number; h: number }> = { [FUENTE_PRINCIPAL]: { w: ancho, h: alto } }
  const rutas: Record<string, string> = { [FUENTE_PRINCIPAL]: proyecto.source.path }
  for (const m of proyecto.medios ?? []) {
    if (m.ancho && m.alto) medidas[m.id] = { w: m.ancho, h: m.alto }
    rutas[m.id] = m.ruta
  }

  // Los momentos a mirar: repartidos por el tramo, y qué clip (y qué segundo de su fuente) se ve en cada uno.
  const largo = Math.max(0.1, hasta - desde)
  const n = Math.max(1, Math.min(MAX_MUESTRAS, Math.round(largo * 2)))
  // Cuentan como pedidos todos los que caen sobre un video del proyecto, también si ese archivo ya no está: así el
  // aviso de «solo pude mirar parte» incluye los momentos de un video que falta.
  const pedidos = Array.from({ length: n }, (_, i) => desde + (largo * (i + 0.5)) / n)
    .map((t) => ({ t, donde: ubicar(tl, t) }))
    .filter((m): m is { t: number; donde: NonNullable<ReturnType<typeof ubicar>> } => Boolean(m.donde && rutas[m.donde.clip.fuente]))
  const momentos = pedidos.filter((m) => existsSync(rutas[m.donde.clip.fuente]))

  // Una lectura por fuente, con todos sus segundos.
  const porFuente = new Map<string, number[]>()
  for (const m of momentos) porFuente.set(m.donde.clip.fuente, [...(porFuente.get(m.donde.clip.fuente) ?? []), Math.round(m.donde.tFuente * 1000) / 1000])
  const lecturas = new Map<string, Lectura>()
  for (const [fuente, tiempos] of porFuente) lecturas.set(fuente, await carasDeFuente(rutas[fuente], [...new Set(tiempos)].sort((a, b) => a - b), carpeta))

  const caras: CajaEspacio[] = []
  // Solo cuentan los momentos que se pudieron leer: un video dañado no es «sin caras».
  let leidos = 0
  for (const m of momentos) {
    const lectura = lecturas.get(m.donde.clip.fuente)
    if (!lectura) continue
    const tF = Math.round(m.donde.tFuente * 1000) / 1000
    // La muestra de ese segundo y no la de al lado: si ese cuadro no se pudo leer, el momento cuenta como no leído.
    const muestra = lectura.muestras.find((x) => Math.abs(x.t - tF) < 0.0005)
    if (!muestra) continue
    leidos++
    if (!muestra.caras.length) continue
    const fuente = m.donde.clip.fuente
    if (!medidas[fuente] && lectura.ancho && lectura.alto) medidas[fuente] = { w: lectura.ancho, h: lectura.alto }
    const pintura = pinturaDeClip(m.donde.clip, m.t - m.donde.inicio, m.donde.fin - m.donde.inicio, { ancho, alto, formato: 'original', medidas })
    for (const c of muestra.caras) {
      const caja = caraEnCuadro(c, pintura, ancho, alto)
      if (caja) caras.push(caja)
    }
  }
  return { caras, muestras: leidos, pedidas: pedidos.length }
}
