import type { Punto2 } from '../perspectiva'
import { esquinasEn, type CapaTL } from './capas'
import type { ClipTL } from './clips'
import type { Timeline } from './documento'
import { ubicar } from './leer'
import { fuenteEnClip } from './rampas'

/** Lo que hace falta para seguir la superficie de una capa pegada: el clip de debajo, el tramo y las esquinas de partida. */
export interface PedidoSuperficie {
  clip: ClipTL
  /** Dónde empieza ese clip en la timeline. */
  inicio: number
  /** El tramo a seguir, en segundos de la fuente del clip (lo que la capa tiene encima de él). */
  desde: number
  hasta: number
  /** El segundo de la fuente en que valen las esquinas, y ellas. */
  en: number
  esquinas: Punto2[]
}

/**
 * Qué seguir para que la capa vaya pegada a su superficie: el clip que tiene debajo en el segundo `t` de la timeline (con
 * las esquinas que tiene la capa ahí) y el tramo de ese clip que pisa la capa. null si no tiene esquinas o debajo no hay
 * un clip (el seguidor lo lee de su fuente: tiene que ser un video).
 */
export function pedidoSuperficie(tl: Timeline, c: CapaTL, t: number): PedidoSuperficie | null {
  const fin = c.inicio + c.duracion
  const tt = Math.min(fin - 1e-3, Math.max(c.inicio, t))
  const esquinas = esquinasEn(c, tt - c.inicio)
  const bajo = ubicar(tl, tt)
  if (!esquinas || !bajo || tt < bajo.inicio - 1e-3 || tt > bajo.fin + 1e-3) return null
  const largo = bajo.fin - bajo.inicio
  const a = Math.max(0, c.inicio - bajo.inicio)
  const b = Math.min(largo, fin - bajo.inicio)
  if (!(b > a)) return null
  return { clip: bajo.clip, inicio: bajo.inicio, desde: fuenteEnClip(bajo.clip, a), hasta: fuenteEnClip(bajo.clip, b), en: bajo.tFuente, esquinas }
}
