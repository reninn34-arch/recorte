import { DURACION_MINIMA, LIMITES_VELOCIDAD, pinza, velocidadDe } from './base'
import { type ClaveTL, moverClaveEnLista, valorClave } from './claves'
import type { ClipTL } from './clips'
import type { Timeline } from './documento'
import { conClips } from './editar'

// ===== Rampas de velocidad =====

export const LIMITES_RAMPA = [0.1, 4] as const
/** Un tramo de la rampa: de f0 a f1 (segundos de la fuente) a velocidad v; empieza en t0 del clip. */
export interface TramoVelocidad {
  f0: number
  f1: number
  v: number
  t0: number
}
const cacheRampa = new WeakMap<object, TramoVelocidad[]>()

/**
 * La rampa en tramos cortos de velocidad constante (hasta 80): con ellos salen la duración, el cuadro de la fuente de
 * cada momento y las expresiones de FFmpeg, siempre iguales. null si el clip no tiene rampa.
 */
export function tramosVelocidad(c: Pick<ClipTL, 'entrada' | 'salida' | 'rampa'>): TramoVelocidad[] | null {
  if (!c.rampa?.length) return null
  const hecho = cacheRampa.get(c)
  if (hecho) return hecho
  const span = Math.max(DURACION_MINIMA, c.salida - c.entrada)
  const paso = Math.max(0.04, span / 80)
  const tramos: TramoVelocidad[] = []
  let t = 0
  for (let f = c.entrada; f < c.salida - 1e-6; f += paso) {
    const f1 = Math.min(c.salida, f + paso)
    const v = pinza(valorClave(c.rampa, (f + f1) / 2), LIMITES_RAMPA[0], LIMITES_RAMPA[1])
    tramos.push({ f0: f, f1, v, t0: t })
    t += (f1 - f) / v
  }
  cacheRampa.set(c, tramos)
  return tramos
}

/** Lo que dura un clip en la timeline (con su velocidad o su rampa). */
export function largoClip(c: Pick<ClipTL, 'entrada' | 'salida' | 'rampa' | 'velocidad'>): number {
  const r = tramosVelocidad(c)
  if (!r) return (c.salida - c.entrada) / velocidadDe(c)
  const u = r[r.length - 1]
  return u.t0 + (u.f1 - u.f0) / u.v
}

/** El segundo de la fuente que se ve `dt` segundos después de que empieza el clip. */
export function fuenteEnClip(c: Pick<ClipTL, 'entrada' | 'salida' | 'rampa' | 'velocidad'>, dt: number): number {
  const r = tramosVelocidad(c)
  if (!r) return c.entrada + dt * velocidadDe(c)
  let k = r.length - 1
  while (k > 0 && r[k].t0 > dt) k--
  return Math.min(c.salida, r[k].f0 + Math.max(0, dt - r[k].t0) * r[k].v)
}

/** Cuántos segundos después de empezar el clip se ve el segundo `f` de su fuente. */
export function clipEnFuente(c: Pick<ClipTL, 'entrada' | 'salida' | 'rampa' | 'velocidad'>, f: number): number {
  const r = tramosVelocidad(c)
  if (!r) return (f - c.entrada) / velocidadDe(c)
  let k = r.length - 1
  while (k > 0 && r[k].f0 > f) k--
  return r[k].t0 + Math.max(0, f - r[k].f0) / r[k].v
}

/** La velocidad del clip en el segundo `f` de su fuente. */
export function velocidadEnFuente(c: Pick<ClipTL, 'entrada' | 'salida' | 'rampa' | 'velocidad'>, f: number): number {
  return c.rampa?.length ? pinza(valorClave(c.rampa, f), LIMITES_RAMPA[0], LIMITES_RAMPA[1]) : velocidadDe(c)
}

/**
 * Para FFmpeg: el segundo de la fuente según el segundo del clip (`T`, una expresión), o al revés con `inversa`
 * (el segundo del clip según el segundo de la fuente contado desde la entrada, para setpts).
 */
export function exprRampa(c: Pick<ClipTL, 'entrada' | 'salida' | 'rampa'>, T: string, inversa = false): string {
  const r = tramosVelocidad(c)!
  const n = (x: number) => (Math.round(x * 100000) / 100000).toString()
  let e = ''
  for (let k = r.length - 1; k >= 0; k--) {
    const x = r[k]
    const valor = inversa ? `(${n(x.t0)}+(${T}-${n(x.f0 - c.entrada)})/${n(x.v)})` : `(${n(x.f0)}+(${T}-${n(x.t0)})*${n(x.v)})`
    e = k === r.length - 1 ? valor : `if(lt(${T},${n(inversa ? r[k + 1].f0 - c.entrada : r[k + 1].t0)}),${valor},${e})`
  }
  return e
}

/** Las claves de una rampa válidas (velocidad de 0.1 a 4, una por cuadro). */
export function normalizarRampa(entrada: unknown): ClaveTL[] | undefined {
  if (!Array.isArray(entrada)) return undefined
  const puntos: ClaveTL[] = []
  for (const x of [...entrada].sort((a, b) => (a?.f ?? 0) - (b?.f ?? 0))) {
    if (!x || typeof x.f !== 'number' || typeof x.v !== 'number' || !Number.isFinite(x.f) || !Number.isFinite(x.v)) continue
    const p = { f: Math.round(Math.max(0, x.f) * 1000) / 1000, v: Math.round(pinza(x.v, LIMITES_RAMPA[0], LIMITES_RAMPA[1]) * 100) / 100 }
    if (puntos.length && p.f - puntos[puntos.length - 1].f < 0.034) puntos[puntos.length - 1] = p
    else puntos.push(p)
  }
  return puntos.length ? puntos.slice(0, 12) : undefined
}

/** Pone (o cambia) una clave de la rampa en el segundo `f` de la fuente. */
export function ponerClaveRampa(tl: Timeline, id: string, f: number, v: number): Timeline {
  const clips = tl.clips.map((c) => {
    if (c.id !== id) return c
    const lista = normalizarRampa([...(c.rampa ?? []).filter((x) => Math.abs(x.f - f) >= 0.034), { f, v }])
    return lista ? { ...c, rampa: lista } : c
  })
  return conClips(tl, clips)
}

/** Mueve en el tiempo una clave de la rampa de velocidad. */
export function moverClaveRampa(tl: Timeline, id: string, de: number, a: number): Timeline {
  const clips = tl.clips.map((c) => {
    if (c.id !== id || !c.rampa) return c
    const lista = normalizarRampa(moverClaveEnLista(c.rampa, de, pinza(a, c.entrada, c.salida)))
    return lista ? { ...c, rampa: lista } : c
  })
  return conClips(tl, clips)
}

/** Quita una clave de la rampa (o toda la rampa, sin `f`): el clip vuelve a su velocidad fija. */
export function quitarClaveRampa(tl: Timeline, id: string, f?: number): Timeline {
  const clips = tl.clips.map((c) => {
    if (c.id !== id || !c.rampa) return c
    const quedan = f === undefined ? [] : c.rampa.filter((x) => Math.abs(x.f - f) >= 0.034)
    const { rampa: _r, ...resto } = c
    return quedan.length ? { ...resto, rampa: quedan } : resto
  })
  return conClips(tl, clips)
}

/** Cambia la velocidad de un clip de video (1 = normal). Lo que viene después se corre. */
export function cambiarVelocidad(tl: Timeline, id: string, velocidad: number): Timeline {
  const v = Math.round(pinza(velocidad, LIMITES_VELOCIDAD[0], LIMITES_VELOCIDAD[1]) * 100) / 100
  const clips = tl.clips.map((c) => {
    if (c.id !== id) return c
    // Que no quede más corto que el mínimo en la timeline.
    const tope = Math.max(LIMITES_VELOCIDAD[0], (c.salida - c.entrada) / DURACION_MINIMA)
    const { velocidad: _antes, ...resto } = c
    const final = Math.min(v, tope)
    return Math.abs(final - 1) < 0.005 ? resto : { ...resto, velocidad: final }
  })
  return conClips(tl, clips)
}
