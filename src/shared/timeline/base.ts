import type { ClipTL } from './clips'
import { largoClip } from './rampas'

/** Un clip con su lugar en la timeline ya calculado. */
export interface Tramo {
  clip: ClipTL
  indice: number
  inicio: number
  fin: number
}

/** Duración mínima de un clip o un texto, en segundos. */
export const DURACION_MINIMA = 0.1
export const EPSILON = 1e-4

export function nuevoId(prefijo: string): string {
  return `${prefijo}-${globalThis.crypto.randomUUID().slice(0, 8)}`
}

export function pinza(valor: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, valor))
}

/** Lo que dura un clip en la timeline: su tramo de la fuente, a su velocidad. */
export const largo = (c: ClipTL): number => largoClip(c)

/** Los límites de la velocidad de un clip (cámara lenta a cámara rápida). */
export const LIMITES_VELOCIDAD = [0.25, 4] as const
export const velocidadDe = (c: Pick<ClipTL, 'velocidad'>): number => c.velocidad ?? 1
