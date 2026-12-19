import { DURACION_MINIMA, nuevoId, pinza } from './base'
import type { Timeline } from './documento'
import { ponerMusica } from './editar'
import { duracionTimeline } from './leer'

/** Una pista de música bajo toda la edición (se repite si es corta y se funde al final). */
export interface MusicaTL {
  /** Ruta relativa dentro de la carpeta del proyecto (p. ej. `media/musica.mp3`). */
  archivo: string
  nombre: string
  /** 0 a 1. */
  volumen: number
  /** Si baja sola mientras hay voz. */
  ducking: boolean
  /** Lo que tarda en subir al empezar el video (segundos); sin él, entra de golpe. */
  entra?: number
  /** Lo que tarda en bajar al terminar el video (segundos); sin él, FUNDIDO_SALIDA_MUSICA. 0: sin fundido. */
  sale?: number
  /**
   * Los trozos donde suena, si se dividió o recortó (como clips de audio). Sin ellos suena en todo el video.
   * `desde` es el segundo de la música (que se repite) con el que empieza el trozo.
   */
  tramos?: TramoMusica[]
}

/** El volumen con el que entra la música que añade el usuario: de fondo, pero que se oiga. */
export const VOLUMEN_MUSICA = 0.6
/** Cuánto baja la música mientras hay voz, en el monitor y en el MP4: a la mitad (unos 6 dB). */
export const DUCKING_FACTOR = 0.5

/**
 * La música que el usuario añade. Si cambia una canción por otra se conservan su volumen y su bajada, salvo que con voz
 * quedara casi inaudible (pasa con la que deja el agente, al 12 %): entonces entra como una nueva.
 */
export function musicaNueva(archivo: string, nombre: string, previa?: MusicaTL): MusicaTL {
  const seOye = previa && previa.volumen * (previa.ducking ? DUCKING_FACTOR : 1) >= VOLUMEN_MUSICA * DUCKING_FACTOR - 1e-6
  return { archivo, nombre, volumen: seOye ? previa.volumen : VOLUMEN_MUSICA, ducking: seOye ? previa.ducking : true }
}

/** Lo que tarda la música en bajar al final del video si no se elige. */
export const FUNDIDO_SALIDA_MUSICA = 1.5

export interface TramoMusica {
  id: string
  inicio: number
  duracion: number
  desde?: number
}

/** La música solo puede apuntar a un archivo dentro de la carpeta del proyecto. */
export function normalizarMusica(entrada: unknown): MusicaTL | undefined {
  if (!entrada || typeof entrada !== 'object') return undefined
  const m = entrada as Record<string, unknown>
  if (typeof m.archivo !== 'string' || !/^media\/[\w.-]+$/.test(m.archivo) || m.archivo.includes('..')) return undefined
  return {
    archivo: m.archivo,
    nombre: typeof m.nombre === 'string' && m.nombre ? m.nombre.slice(0, 120) : m.archivo.slice(6),
    volumen: typeof m.volumen === 'number' && Number.isFinite(m.volumen) ? pinza(m.volumen, 0, 1) : 0.35,
    ducking: m.ducking !== false,
    ...(typeof m.entra === 'number' && Number.isFinite(m.entra) && m.entra > 0.01 ? { entra: Math.round(pinza(m.entra, 0, 10) * 100) / 100 } : {}),
    ...(typeof m.sale === 'number' && Number.isFinite(m.sale) ? { sale: Math.round(pinza(m.sale, 0, 10) * 100) / 100 } : {}),
    ...(Array.isArray(m.tramos) ? { tramos: normalizarTramosMusica(m.tramos) } : {})
  }
}

function normalizarTramosMusica(entrada: unknown[]): TramoMusica[] {
  const vistos = new Set<string>()
  const tramos: TramoMusica[] = []
  for (const t of entrada as Partial<TramoMusica>[]) {
    if (!t || typeof t.inicio !== 'number' || typeof t.duracion !== 'number' || !Number.isFinite(t.inicio) || !(t.duracion >= DURACION_MINIMA / 2)) continue
    let id = typeof t.id === 'string' && t.id ? t.id.slice(0, 60) : nuevoId('musica')
    if (vistos.has(id)) id = nuevoId('musica')
    vistos.add(id)
    tramos.push({
      id,
      inicio: Math.round(Math.max(0, t.inicio) * 1000) / 1000,
      duracion: Math.round(t.duracion * 1000) / 1000,
      ...(typeof t.desde === 'number' && t.desde > 0.001 ? { desde: Math.round(t.desde * 1000) / 1000 } : {})
    })
  }
  return tramos.sort((a, b) => a.inicio - b.inicio)
}

/** Dónde suena la música: sus trozos, o uno solo de todo el video (id «musica») si nunca se cortó. */
export function tramosMusica(tl: Timeline): TramoMusica[] {
  if (!tl.musica) return []
  if (tl.musica.tramos) return tramosQueCaben(tl.musica.tramos, duracionTimeline(tl))
  return [{ id: 'musica', inicio: 0, duracion: duracionTimeline(tl) }]
}

/** Los trozos de música que caben en la timeline (los que empiezan después del final se van; el último se acorta). */
function tramosQueCaben(tramos: TramoMusica[], total: number): TramoMusica[] {
  return tramos
    .filter((t) => t.inicio < total - DURACION_MINIMA / 2)
    .map((t) => (t.inicio + t.duracion > total ? { ...t, duracion: total - t.inicio } : t))
}

function conTramosMusica(tl: Timeline, tramos: TramoMusica[]): Timeline {
  if (!tl.musica) return tl
  const lista = tramosQueCaben(normalizarTramosMusica(tramos), duracionTimeline(tl))
  // Sin trozos no queda música.
  if (!lista.length) return ponerMusica(tl, undefined)
  return { ...tl, musica: { ...tl.musica, tramos: lista } }
}

/** Divide la música en el segundo `t` (en el trozo que suena ahí): quedan dos que siguen sonando igual. */
export function dividirMusica(tl: Timeline, t: number): { timeline: Timeline; id?: string } {
  const tramos = tramosMusica(tl)
  const x = tramos.find((m) => t > m.inicio && t < m.inicio + m.duracion)
  if (!x) return { timeline: tl }
  const primero = t - x.inicio
  if (primero < DURACION_MINIMA || x.duracion - primero < DURACION_MINIMA) return { timeline: tl }
  const nuevo: TramoMusica = { id: nuevoId('musica'), inicio: t, duracion: x.duracion - primero, desde: (x.desde ?? 0) + primero }
  return { timeline: conTramosMusica(tl, tramos.flatMap((m) => (m.id === x.id ? [{ ...m, duracion: primero }, nuevo] : [m]))), id: nuevo.id }
}

/** Mueve un trozo de música o le recorta un borde. La música se repite: se puede alargar hasta el final del video. */
export function cambiarTramoMusica(tl: Timeline, id: string, cambio: Partial<Omit<TramoMusica, 'id'>>): Timeline {
  const tramos = tramosMusica(tl)
  if (!tramos.some((m) => m.id === id)) return tl
  const total = duracionTimeline(tl)
  return conTramosMusica(
    tl,
    tramos.map((m) => {
      if (m.id !== id) return m
      const n = { ...m, ...cambio }
      n.inicio = pinza(n.inicio, 0, Math.max(0, total - DURACION_MINIMA))
      n.duracion = pinza(n.duracion, DURACION_MINIMA, Math.max(DURACION_MINIMA, total - n.inicio))
      if ((n.desde ?? 0) < 0) n.desde = 0
      return n
    })
  )
}

/** Quita un trozo de música; si era el último, la música entera. */
export function borrarTramoMusica(tl: Timeline, id: string): Timeline {
  const tramos = tramosMusica(tl)
  if (!tramos.some((m) => m.id === id)) return tl
  return conTramosMusica(tl, tramos.filter((m) => m.id !== id))
}
