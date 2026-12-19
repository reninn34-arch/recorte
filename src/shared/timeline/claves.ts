import { pinza } from './base'
import { cambiarCapa, type CapaTL, estadoCapa } from './capas'
import { type AjustesClip, type ClipTL, LIMITES_AJUSTES } from './clips'
import { normalizarAjustes } from './crear'
import type { Timeline } from './documento'
import { cambiarTexto } from './editar'
import { ajustesDe } from './leer'
import type { TextoTL } from './textos'

// ===== Fotogramas clave: un ajuste del clip que cambia a lo largo del tiempo =====

/** Los ajustes que se pueden animar con fotogramas clave (los que el MP4 puede cambiar cuadro a cuadro). */
export const PARAMETROS_CLAVE = [
  'zoom',
  'cx',
  'cy',
  'brillo',
  'contraste',
  'saturacion',
  'escala',
  'posx',
  'posy',
  'giro',
  'exposicion',
  'altas',
  'sombras',
  'blancos',
  'negros',
  'temperatura',
  'tinte',
  'desenfoque',
  'sepia',
  'tono',
  'rgb',
  'resplandor'
] as const
/** Los efectos que, con claves, el MP4 cambia cuadro a cuadro con órdenes (sendcmd), no con expresiones. */
export const CLAVES_EFECTO = ['desenfoque', 'sepia', 'tono', 'rgb', 'resplandor'] as const
/** Los ajustes de color que van en la curva (lut1d): con claves, el MP4 cambia de curva por tramos. */
export const CLAVES_CURVA_COLOR = ['exposicion', 'altas', 'sombras', 'blancos', 'negros', 'temperatura', 'tinte'] as const
export type ParametroClave = (typeof PARAMETROS_CLAVE)[number]
/** Un fotograma clave: en el segundo `f` de la fuente, el ajuste vale `v`. Van pegados al material: al recortar o dividir no se mueven. */
export interface ClaveTL {
  f: number
  v: number
  /** Cómo va de esta clave a la siguiente (sin ella, suave: arranca y llega despacio). */
  curva?: CurvaClave
  /** Una curva libre (cubic-bezier como en CSS: x1, y1, x2, y2): manda sobre `curva`. */
  bezier?: Bezier
}

/** Una curva cubic-bezier de suavizado: los dos puntos de control (x entre 0 y 1; y puede pasarse, de -1 a 2). */
export type Bezier = [number, number, number, number]
/** La curva libre limpia, o undefined si no es válida. */
export function normalizarBezier(b: unknown): Bezier | undefined {
  if (!Array.isArray(b) || b.length !== 4 || b.some((v) => typeof v !== 'number' || !Number.isFinite(v))) return undefined
  const r = (v: number) => Math.round(v * 1000) / 1000
  return [r(pinza(b[0], 0, 1)), r(pinza(b[1], -1, 2)), r(pinza(b[2], 0, 1)), r(pinza(b[3], -1, 2))]
}
/** Cuánto ha avanzado (0 a 1, o más si se pasa) a la fracción `k` del tramo con una curva libre. */
export function avanceBezier(b: Bezier, k: number): number {
  if (k <= 0) return 0
  if (k >= 1) return 1
  const eje = (t: number, a: number, c: number) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * c + t ** 3
  let lo = 0
  let hi = 1
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2
    if (eje(m, b[0], b[2]) < k) lo = m
    else hi = m
  }
  return eje((lo + hi) / 2, b[1], b[3])
}
/** El avance de una clave a la siguiente: su curva libre si la tiene; si no, la de siempre. */
export function avanceClave(c: Pick<ClaveTL, 'curva' | 'bezier'>, k: number): number {
  return c.bezier ? avanceBezier(c.bezier, k) : avanceCurva(c.curva, k)
}

/** Las curvas de suavizado de un fotograma clave a otro (como en After Effects o HyperFrames). */
export type CurvaClave = 'lineal' | 'suave' | 'acelera' | 'frena' | 'rebote'
export const CURVAS_CLAVE: { id: CurvaClave; nombre: string; para: string }[] = [
  { id: 'suave', nombre: 'Suave', para: 'arranca y llega despacio (la de siempre)' },
  { id: 'lineal', nombre: 'Lineal', para: 'a la misma velocidad todo el tiempo' },
  { id: 'acelera', nombre: 'Acelera', para: 'arranca despacio y llega rápido (para salir)' },
  { id: 'frena', nombre: 'Frena', para: 'arranca rápido y llega despacio (para entrar)' },
  { id: 'rebote', nombre: 'Se pasa y vuelve', para: 'llega, se pasa un poco y vuelve (con energía)' }
]
/** Cuánto ha avanzado (0 a 1, o un poco más en «rebote») a la fracción `k` del tramo, según su curva. */
export function avanceCurva(curva: CurvaClave | undefined, k: number): number {
  if (curva === 'lineal') return k
  if (curva === 'acelera') return k * k * k
  if (curva === 'frena') return 1 - (1 - k) ** 3
  if (curva === 'rebote') return 1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2
  return k * k * (3 - 2 * k)
}
/** La misma curva como expresión de FFmpeg (`k` es la expresión de la fracción del tramo). */
function exprCurva(curva: CurvaClave | undefined, k: string): string {
  if (curva === 'lineal') return k
  if (curva === 'acelera') return `${k}*${k}*${k}`
  if (curva === 'frena') return `(1-pow(1-${k},3))`
  if (curva === 'rebote') return `(1+2.70158*pow(${k}-1,3)+1.70158*pow(${k}-1,2))`
  return `${k}*${k}*(3-2*${k})`
}
/**
 * La curva libre como expresión de FFmpeg, exacta: `root` busca el punto de la curva que cae en la fracción `k` (como
 * `avanceBezier`) y de ahí sale el avance. Con tramos rectos, las curvas muy empinadas se apartaban hasta un 20 %.
 */
function exprBezier(b: Bezier, k: string): string {
  const eje = (s: string, a: number, c: number) => `3*pow(1-${s},2)*${s}*(${a})+3*(1-${s})*pow(${s},2)*(${c})+pow(${s},3)`
  return `(0*st(9,root(${eje('ld(0)', b[0], b[2])}-${k},1))+${eje('ld(9)', b[1], b[3])})`
}
const esCurva = (c: unknown): c is CurvaClave => typeof c === 'string' && c !== 'suave' && CURVAS_CLAVE.some((x) => x.id === c)
export type ClavesClip = Partial<Record<ParametroClave, ClaveTL[]>>
export const MAX_CLAVES = 12
/** Dos claves más cerca que esto son la misma (un cuadro a 30 fps). */
export const MISMA_CLAVE = 0.034

export function normalizarClaves(entrada: unknown): ClavesClip | undefined {
  if (!entrada || typeof entrada !== 'object') return undefined
  const salida: ClavesClip = {}
  for (const p of PARAMETROS_CLAVE) {
    const lista = (entrada as Record<string, unknown>)[p]
    if (!Array.isArray(lista)) continue
    const [min, max] = LIMITES_AJUSTES[p]
    const puntos: ClaveTL[] = []
    for (const x of [...lista].sort((a, b) => (a?.f ?? 0) - (b?.f ?? 0))) {
      if (!x || typeof x.f !== 'number' || typeof x.v !== 'number' || !Number.isFinite(x.f) || !Number.isFinite(x.v)) continue
      const punto: ClaveTL = { f: Math.round(Math.max(0, x.f) * 1000) / 1000, v: Math.round(pinza(x.v, min, max) * 1000) / 1000, ...(normalizarBezier(x.bezier) ? { bezier: normalizarBezier(x.bezier)! } : esCurva(x.curva) ? { curva: x.curva } : {}) }
      // Dos en el mismo cuadro: vale la última.
      if (puntos.length && punto.f - puntos[puntos.length - 1].f < MISMA_CLAVE) puntos[puntos.length - 1] = punto
      else puntos.push(punto)
    }
    if (puntos.length) salida[p] = puntos.slice(0, MAX_CLAVES)
  }
  return Object.keys(salida).length ? salida : undefined
}

/** El valor de una lista de claves en el segundo `f` de la fuente: quieto antes y después, suave entre dos. */
export function valorClave(lista: ClaveTL[], f: number): number {
  if (f <= lista[0].f) return lista[0].v
  for (let i = 0; i < lista.length - 1; i++) {
    const a = lista[i]
    const b = lista[i + 1]
    if (f < b.f) {
      const k = (f - a.f) / (b.f - a.f)
      return a.v + (b.v - a.v) * avanceClave(a, k)
    }
  }
  return lista[lista.length - 1].v
}

/** Los ajustes de un clip en un segundo de su fuente: los fijos, con lo que digan sus fotogramas clave. */
export function ajustesEn(clip: ClipTL | undefined, f: number): Required<AjustesClip> {
  const a = ajustesDe(clip)
  if (clip?.claves) for (const p of PARAMETROS_CLAVE) if (clip.claves[p]?.length) a[p] = valorClave(clip.claves[p]!, f)
  return a
}

/**
 * La misma curva como expresión de FFmpeg, con `F` = la expresión del segundo de la fuente (p. ej. `(2.5+on/30)`).
 * Sale igual que `valorClave`: el MP4 se mueve como el monitor.
 */
export function exprClave(lista: ClaveTL[], F: string): string {
  const n = (x: number) => (Math.round(x * 10000) / 10000).toString()
  let e = n(lista[lista.length - 1].v)
  for (let i = lista.length - 2; i >= 0; i--) {
    const a = lista[i]
    const b = lista[i + 1]
    const k = `((${F}-${n(a.f)})/${n(b.f - a.f)})`
    e = `if(lt(${F},${n(b.f)}),${n(a.v)}+(${n(b.v - a.v)})*${a.bezier ? exprBezier(a.bezier, k) : exprCurva(a.curva, k)},${e})`
  }
  return `if(lt(${F},${n(lista[0].f)}),${n(lista[0].v)},${e})`
}

function conClaves(c: ClipTL, claves: ClavesClip | undefined): ClipTL {
  const { claves: _antes, ...resto } = c
  const limpias = normalizarClaves(claves)
  return limpias ? { ...resto, claves: limpias } : resto
}

/** La clave que cae en el segundo `f` (dentro de un cuadro); si hay dos a esa distancia, la más cercana. */
export function claveCercana(lista: ClaveTL[] | undefined, f: number): ClaveTL | undefined {
  let cerca: ClaveTL | undefined
  for (const x of lista ?? []) if (Math.abs(x.f - f) < MISMA_CLAVE && (!cerca || Math.abs(x.f - f) < Math.abs(cerca.f - f))) cerca = x
  return cerca
}

/**
 * La lista con el valor `v` en `f`. Si ya hay una clave en ese cuadro, solo cambia su valor: ni se mueve, ni pierde su
 * curva, ni se lleva por delante a la de al lado. `null`: ya no caben más.
 */
function conValor(lista: ClaveTL[], f: number, v: number): ClaveTL[] | null {
  const aqui = claveCercana(lista, f)
  if (aqui) return lista.map((x) => (x === aqui ? { ...x, v } : x))
  return lista.length >= MAX_CLAVES ? null : [...lista, { f, v }]
}

/** Pone (o cambia) el fotograma clave de un ajuste en el segundo `f` de la fuente del clip. */
export function ponerClave(tl: Timeline, id: string, parametro: ParametroClave, f: number, v: number): Timeline {
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      if (c.id !== id) return c
      const lista = conValor(c.claves?.[parametro] ?? [], pinza(f, c.entrada, c.salida), v)
      return lista ? conClaves(c, { ...(c.claves ?? {}), [parametro]: lista }) : c
    })
  }
}

/** Cambia cómo va un ajuste del clip de su clave en `f` a la siguiente: una curva de siempre o una libre. */
export function formaClave(tl: Timeline, id: string, parametro: ParametroClave, f: number, forma: CurvaClave | Bezier): Timeline {
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      const aqui = c.id === id ? claveCercana(c.claves?.[parametro], f) : undefined
      if (!aqui) return c
      const nueva: ClaveTL = { f: aqui.f, v: aqui.v, ...(typeof forma === 'string' ? (forma !== 'suave' ? { curva: forma } : {}) : { bezier: forma }) }
      return conClaves(c, { ...c.claves, [parametro]: c.claves![parametro]!.map((x) => (x === aqui ? nueva : x)) })
    })
  }
}

/** Quita el fotograma clave de un ajuste en el segundo `f` (o todos los de ese ajuste, sin `f`). */
export function quitarClave(tl: Timeline, id: string, parametro: ParametroClave, f?: number): Timeline {
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      if (c.id !== id || !c.claves?.[parametro]) return c
      const quedan = f === undefined ? [] : c.claves[parametro]!.filter((x) => Math.abs(x.f - f) >= MISMA_CLAVE)
      // Al quitar la última, el ajuste se queda con el valor que tenía ahí.
      const fijo = quedan.length ? c : { ...c, ajustes: normalizarAjustes({ ...ajustesDe(c), [parametro]: c.claves[parametro]![0].v }) }
      const { ajustes, ...sinAjustes } = fijo
      return conClaves(ajustes ? fijo : (sinAjustes as ClipTL), { ...c.claves, [parametro]: quedan })
    })
  }
}

/** La clave de un ajuste que cae en el segundo `f` (dentro de un cuadro), si la hay. */
export function claveEn(clip: ClipTL, parametro: ParametroClave, f: number): ClaveTL | undefined {
  return claveCercana(clip.claves?.[parametro], f)
}

// ===== Fotogramas clave de las capas =====

export const PARAMETROS_CLAVE_CAPA = ['x', 'y', 'ancho', 'giro', 'opacidad', 'desenfoque'] as const
export type ParametroClaveCapa = (typeof PARAMETROS_CLAVE_CAPA)[number]
export type ClavesCapa = Partial<Record<ParametroClaveCapa, ClaveTL[]>>
/** Lo que puede valer cada uno (x e y pueden salir del cuadro, para entrar o salir volando). */
const LIMITES_CLAVE_CAPA: Record<ParametroClaveCapa, [number, number]> = { x: [-0.5, 1.5], y: [-0.5, 1.5], ancho: [0.005, 2], giro: [-720, 720], opacidad: [0, 1], desenfoque: [0, 1] }

export function normalizarClavesCapa(entrada: unknown, duracion: number): ClavesCapa | undefined {
  if (!entrada || typeof entrada !== 'object') return undefined
  const salida: ClavesCapa = {}
  for (const p of PARAMETROS_CLAVE_CAPA) {
    const lista = (entrada as Record<string, unknown>)[p]
    if (!Array.isArray(lista)) continue
    const [min, max] = LIMITES_CLAVE_CAPA[p]
    const puntos: ClaveTL[] = []
    for (const x of [...lista].sort((a, b) => (a?.f ?? 0) - (b?.f ?? 0))) {
      if (!x || typeof x.f !== 'number' || typeof x.v !== 'number' || !Number.isFinite(x.f) || !Number.isFinite(x.v)) continue
      const punto: ClaveTL = { f: Math.round(pinza(x.f, 0, duracion) * 1000) / 1000, v: Math.round(pinza(x.v, min, max) * 1000) / 1000, ...(normalizarBezier(x.bezier) ? { bezier: normalizarBezier(x.bezier)! } : esCurva(x.curva) ? { curva: x.curva } : {}) }
      if (puntos.length && punto.f - puntos[puntos.length - 1].f < MISMA_CLAVE) puntos[puntos.length - 1] = punto
      else puntos.push(punto)
    }
    if (puntos.length) salida[p] = puntos.slice(0, MAX_CLAVES)
  }
  return Object.keys(salida).length ? salida : undefined
}

/** El valor que tiene ahora (sin claves) un ajuste de una capa en el segundo `dt` desde que aparece. */
function valorCapaSinClave(c: CapaTL, p: ParametroClaveCapa, dt: number): number {
  if (p === 'opacidad') return 1
  const e = estadoCapa({ ...c, claves: undefined }, dt, false)
  return e[p]
}

/** Pone (o cambia) el fotograma clave de un ajuste de una capa en el segundo `dt` desde que aparece. */
export function ponerClaveCapa(tl: Timeline, id: string, parametro: ParametroClaveCapa, dt: number, v: number, medios: Record<string, number>): Timeline {
  const c = tl.capas?.find((x) => x.id === id)
  if (!c) return tl
  const donde = pinza(dt, 0, c.duracion)
  const antes = c.claves?.[parametro] ?? []
  const lista = conValor(antes, donde, v)
  if (!lista) return tl
  // La primera clave de un ajuste que se movía con `fin`: se deja una clave al empezar y otra al acabar, para no perder el recorrido.
  const recorrido =
    !antes.length && c.fin && parametro !== 'opacidad' && parametro !== 'desenfoque'
      ? [{ f: 0, v: valorCapaSinClave(c, parametro, 0) }, { f: c.duracion, v: valorCapaSinClave(c, parametro, c.duracion) }].filter((x) => Math.abs(x.f - donde) >= MISMA_CLAVE)
      : []
  return cambiarCapa(tl, id, { claves: { ...(c.claves ?? {}), [parametro]: [...recorrido, ...lista] } }, medios)
}

/** Cambia la curva con que una capa va de su clave en `dt` a la siguiente (de ese ajuste o, con `todas`, de todos). */
export function curvaClaveCapa(tl: Timeline, id: string, parametro: ParametroClaveCapa | 'todas', dt: number, curva: CurvaClave, medios: Record<string, number>): Timeline {
  const c = tl.capas?.find((x) => x.id === id)
  if (!c?.claves) return tl
  const claves = Object.fromEntries(
    Object.entries(c.claves).map(([p, lista]) => [
      p,
      parametro !== 'todas' && p !== parametro
        ? lista
        : (lista ?? []).map((x) => (parametro === 'todas' || Math.abs(x.f - dt) < MISMA_CLAVE ? { f: x.f, v: x.v, ...(curva !== 'suave' ? { curva } : {}) } : x))
    ])
  ) as ClavesCapa
  return cambiarCapa(tl, id, { claves }, medios)
}

/** Pone (o, con null, quita) la curva libre con que una capa va de su clave en `dt` a la siguiente. */
export function bezierClaveCapa(tl: Timeline, id: string, parametro: ParametroClaveCapa, dt: number, bezier: Bezier | null, medios: Record<string, number>): Timeline {
  const c = tl.capas?.find((x) => x.id === id)
  if (!c?.claves?.[parametro]) return tl
  const lista = c.claves[parametro]!.map((x) => (Math.abs(x.f - dt) < MISMA_CLAVE ? { f: x.f, v: x.v, ...(bezier ? { bezier } : {}) } : x))
  return cambiarCapa(tl, id, { claves: { ...c.claves, [parametro]: lista } }, medios)
}

/** Quita la clave de un ajuste de una capa en el segundo `dt` (o todas las de ese ajuste, sin `dt`). */
export function quitarClaveCapa(tl: Timeline, id: string, parametro: ParametroClaveCapa, dt: number | undefined, medios: Record<string, number>): Timeline {
  const c = tl.capas?.find((x) => x.id === id)
  if (!c?.claves?.[parametro]) return tl
  const quedan = dt === undefined ? [] : c.claves[parametro]!.filter((x) => Math.abs(x.f - dt) >= MISMA_CLAVE)
  // Sin claves, el ajuste se queda fijo en el valor de la última que tenía (la opacidad vuelve a 1).
  const fijo = !quedan.length && parametro !== 'opacidad' && parametro !== 'giro' ? { [parametro]: c.claves[parametro]![0].v } : !quedan.length && parametro === 'giro' ? { giro: c.claves.giro![0].v } : {}
  return cambiarCapa(tl, id, { ...fijo, claves: { ...c.claves, [parametro]: quedan } }, medios)
}

/** La clave de un ajuste de una capa que cae en el segundo `dt` (dentro de un cuadro), si la hay. */
export function claveCapaEn(c: CapaTL, parametro: ParametroClaveCapa, dt: number): ClaveTL | undefined {
  return claveCercana(c.claves?.[parametro], dt)
}

/** Lleva la clave que está en `de` hasta `a` dentro de su lista: conserva su valor y su curva; si cae encima de otra, la sustituye. */
export function moverClaveEnLista(lista: ClaveTL[], de: number, a: number): ClaveTL[] {
  const k = lista.find((x) => Math.abs(x.f - de) < MISMA_CLAVE)
  if (!k) return lista
  const resto = lista.filter((x) => x !== k && Math.abs(x.f - a) >= MISMA_CLAVE)
  return [...resto, { ...k, f: a }].sort((x, y) => x.f - y.f)
}

/** Mueve en el tiempo un fotograma clave de un ajuste del clip (dentro del trozo de fuente que usa). */
export function moverClave(tl: Timeline, id: string, parametro: ParametroClave, de: number, a: number): Timeline {
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      const lista = c.claves?.[parametro]
      if (c.id !== id || !lista) return c
      return conClaves(c, { ...c.claves, [parametro]: moverClaveEnLista(lista, de, pinza(a, c.entrada, c.salida)) })
    })
  }
}

/** Mueve en el tiempo un fotograma clave de un ajuste de una capa (dentro de lo que dura). */
export function moverClaveCapa(tl: Timeline, id: string, parametro: ParametroClaveCapa, de: number, a: number, medios: Record<string, number>): Timeline {
  const c = tl.capas?.find((x) => x.id === id)
  const lista = c?.claves?.[parametro]
  if (!c || !lista) return tl
  return cambiarCapa(tl, id, { claves: { ...c.claves, [parametro]: moverClaveEnLista(lista, de, pinza(a, 0, c.duracion)) } }, medios)
}

// ===== Fotogramas clave de los textos =====

export const PARAMETROS_CLAVE_TEXTO = ['x', 'y', 'tamano', 'giro', 'opacidad'] as const
export type ParametroClaveTexto = (typeof PARAMETROS_CLAVE_TEXTO)[number]
export type ClavesTexto = Partial<Record<ParametroClaveTexto, ClaveTL[]>>
const LIMITES_CLAVE_TEXTO: Record<ParametroClaveTexto, [number, number]> = { x: [-0.5, 1.5], y: [-0.5, 1.5], tamano: [0.5, 6], giro: [-720, 720], opacidad: [0, 1] }

export function normalizarClavesTexto(entrada: unknown, duracion: number): ClavesTexto | undefined {
  if (!entrada || typeof entrada !== 'object') return undefined
  const salida: ClavesTexto = {}
  for (const p of PARAMETROS_CLAVE_TEXTO) {
    const lista = (entrada as Record<string, unknown>)[p]
    if (!Array.isArray(lista)) continue
    const [min, max] = LIMITES_CLAVE_TEXTO[p]
    const puntos: ClaveTL[] = []
    for (const x of [...lista].sort((a, b) => (a?.f ?? 0) - (b?.f ?? 0))) {
      if (!x || typeof x.f !== 'number' || typeof x.v !== 'number' || !Number.isFinite(x.f) || !Number.isFinite(x.v)) continue
      // Antes del principio (un texto cortado) se conserva: es de donde viene.
      const punto: ClaveTL = { f: Math.round(Math.min(x.f, duracion) * 1000) / 1000, v: Math.round(pinza(x.v, min, max) * 1000) / 1000, ...(normalizarBezier(x.bezier) ? { bezier: normalizarBezier(x.bezier)! } : esCurva(x.curva) ? { curva: x.curva } : {}) }
      if (puntos.length && punto.f - puntos[puntos.length - 1].f < MISMA_CLAVE) puntos[puntos.length - 1] = punto
      else puntos.push(punto)
    }
    if (puntos.length) salida[p] = puntos.slice(0, MAX_CLAVES)
  }
  return Object.keys(salida).length ? salida : undefined
}

/** El sitio propio que toma un texto sin él (el centro de arriba, del centro o de abajo, como lo pone el monitor). */
export function sitioDeTexto(t: Pick<TextoTL, 'x' | 'y' | 'posicion'>): { x: number; y: number } {
  return typeof t.x === 'number' && typeof t.y === 'number' ? { x: t.x, y: t.y } : { x: 0.5, y: t.posicion === 'arriba' ? 0.12 : t.posicion === 'centro' ? 0.5 : 0.86 }
}

/**
 * Cómo está un texto `dt` segundos después de aparecer, con sus fotogramas clave: su sitio (si tiene sitio propio), su
 * tamaño, su giro y su opacidad. Lo mismo dibujan el monitor y el MP4 (un tramo por cuadro).
 */
export function estadoTexto(t: TextoTL, dt: number): { x?: number; y?: number; tamano: number; giro: number; opacidad: number } {
  const k = t.claves
  const v = (p: ParametroClaveTexto, fijo: number | undefined) => (k?.[p]?.length ? valorClave(k[p]!, dt) : fijo)
  return {
    x: v('x', t.x),
    y: v('y', t.y),
    tamano: v('tamano', t.tamano ?? 1) ?? 1,
    giro: v('giro', t.giro ?? 0) ?? 0,
    opacidad: v('opacidad', t.opacidad ?? 1) ?? 1
  }
}

/** El texto tal como está en `dt` (con los valores de sus claves puestos como fijos, sin las claves). */
export function textoEn(t: TextoTL, dt: number): TextoTL {
  if (!t.claves) return t
  const e = estadoTexto(t, dt)
  const { claves: _c, ...resto } = t
  return {
    ...resto,
    ...(typeof e.x === 'number' && typeof e.y === 'number' ? { x: e.x, y: e.y } : {}),
    ...(Math.abs(e.tamano - 1) > 0.005 ? { tamano: e.tamano } : { tamano: undefined }),
    ...(Math.abs(e.giro) > 0.05 ? { giro: e.giro } : { giro: undefined }),
    ...(e.opacidad < 0.995 ? { opacidad: Math.max(0, e.opacidad) } : { opacidad: undefined })
  }
}

/** Pone (o cambia) la clave de un parámetro de un texto en `dt`. Sitio y giro le dan sitio propio si no lo tenía. */
export function ponerClaveTexto(tl: Timeline, id: string, p: ParametroClaveTexto, dt: number, v: number): Timeline {
  const t = tl.textos.find((x) => x.id === id)
  if (!t) return tl
  const donde = pinza(dt, 0, t.duracion)
  const lista = conValor(t.claves?.[p] ?? [], donde, v)
  if (!lista) return tl
  const sitio = (p === 'x' || p === 'y' || p === 'giro') && typeof t.x !== 'number' ? sitioDeTexto(t) : {}
  return cambiarTexto(tl, id, { ...sitio, claves: { ...(t.claves ?? {}), [p]: lista } })
}

/** Quita la clave de un parámetro de un texto en `dt` (o todas, sin `dt`); sin ninguna, se queda fijo en lo que valía. */
export function quitarClaveTexto(tl: Timeline, id: string, p: ParametroClaveTexto, dt?: number): Timeline {
  const t = tl.textos.find((x) => x.id === id)
  const lista = t?.claves?.[p]
  if (!t || !lista) return tl
  const quedan = dt === undefined ? [] : lista.filter((x) => Math.abs(x.f - dt) >= MISMA_CLAVE)
  const fijo = quedan.length ? {} : { [p]: valorClave(lista, dt ?? 0) }
  return cambiarTexto(tl, id, { ...fijo, claves: { ...t.claves, [p]: quedan } })
}

/** Pone (o, con null, quita) la curva libre con que un texto va de su clave en `dt` a la siguiente. */
export function bezierClaveTexto(tl: Timeline, id: string, p: ParametroClaveTexto, dt: number, bezier: Bezier | null): Timeline {
  const t = tl.textos.find((x) => x.id === id)
  if (!t?.claves?.[p]) return tl
  return cambiarTexto(tl, id, { claves: { ...t.claves, [p]: t.claves[p]!.map((x) => (Math.abs(x.f - dt) < MISMA_CLAVE ? { f: x.f, v: x.v, ...(bezier ? { bezier } : {}) } : x)) } })
}

/** La curva con que un texto va de su clave en `dt` a la siguiente. */
export function curvaClaveTexto(tl: Timeline, id: string, p: ParametroClaveTexto, dt: number, curva: CurvaClave): Timeline {
  const t = tl.textos.find((x) => x.id === id)
  if (!t?.claves?.[p]) return tl
  return cambiarTexto(tl, id, { claves: { ...t.claves, [p]: t.claves[p]!.map((x) => (Math.abs(x.f - dt) < MISMA_CLAVE ? { f: x.f, v: x.v, ...(curva !== 'suave' ? { curva } : {}) } : x)) } })
}

/**
 * Cambia un texto en el segundo `dt` desde que aparece: lo que tiene fotogramas clave (sitio, tamaño, giro, opacidad)
 * se cambia en su clave de ahí; lo demás, fijo. Es lo que hacen el monitor y el panel al moverlo o ajustarlo.
 */
export function cambiarTextoEn(tl: Timeline, id: string, cambio: Partial<Omit<TextoTL, 'id'>>, dt: number): Timeline {
  const t = tl.textos.find((x) => x.id === id)
  if (!t?.claves) return cambiarTexto(tl, id, cambio)
  let nueva = tl
  const resto: Partial<Omit<TextoTL, 'id'>> = { ...cambio }
  for (const p of PARAMETROS_CLAVE_TEXTO) {
    const v = cambio[p]
    if (t.claves[p]?.length && typeof v === 'number') {
      nueva = ponerClaveTexto(nueva, id, p, dt, v)
      delete resto[p]
    }
  }
  return Object.keys(resto).length ? cambiarTexto(nueva, id, resto) : nueva
}
