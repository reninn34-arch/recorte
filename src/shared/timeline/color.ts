import { pinza } from './base'
import type { AjustesClip, ClipTL } from './clips'
import type { Timeline } from './documento'

// ===== Color por zonas: una LUT 3D que cambia solo los colores cercanos al elegido =====

/** Tiene color por zonas: algo que cambiar en la zona elegida. */
export function zonaColorActiva(a: Pick<Required<AjustesClip>, 'zonaGiro' | 'zonaSat' | 'zonaLuz'>): boolean {
  return Math.abs(a.zonaGiro) > 0.5 || Math.abs(a.zonaSat) > 0.005 || Math.abs(a.zonaLuz) > 0.005
}

const suaveZona = (p: number) => (p <= 0 ? 0 : p >= 1 ? 1 : p * p * (3 - 2 * p))

/**
 * Cuánto entra un color (r, g, b de 0 a 1) en la zona: 1 de lleno, 0 fuera. Por tono (cerca del elegido, con su borde
 * suave) y por saturación: los grises no tienen tono y no entran.
 */
export function pesoZona(r: number, g: number, b: number, a: Pick<Required<AjustesClip>, 'zonaMatiz' | 'zonaAncho' | 'zonaSuave'>): number {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const croma = max - min
  if (croma < 1e-6) return 0
  let h = max === r ? ((g - b) / croma) % 6 : max === g ? (b - r) / croma + 2 : (r - g) / croma + 4
  h = (h * 60 + 360) % 360
  const d = Math.abs(((h - a.zonaMatiz + 540) % 360) - 180)
  const borde = Math.max(1, a.zonaAncho * (0.2 + 1.8 * a.zonaSuave))
  const porTono = d <= a.zonaAncho ? 1 : 1 - suaveZona((d - a.zonaAncho) / borde)
  const sat = max > 0 ? croma / max : 0
  return porTono * suaveZona((sat - 0.04) / 0.16)
}

/** Aplica el color por zonas a un color (r, g, b de 0 a 1). */
export function colorZona(r: number, g: number, b: number, a: Required<AjustesClip>): [number, number, number] {
  const w = pesoZona(r, g, b, a)
  if (w <= 0) return [r, g, b]
  // A HSL: se gira el tono, se cambia la saturación y la luz, y se mezcla con el original según el peso.
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  let l = (max + min) / 2
  const c = max - min
  let s = c === 0 ? 0 : c / (1 - Math.abs(2 * l - 1))
  let h = c === 0 ? 0 : max === r ? ((g - b) / c) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4
  h = (h * 60 + 360) % 360
  h = (h + a.zonaGiro * w + 360) % 360
  s = Math.max(0, Math.min(1, s * (1 + a.zonaSat * w)))
  l = Math.max(0, Math.min(1, l + a.zonaLuz * w * (a.zonaLuz > 0 ? 1 - l : l) * 0.8))
  const C = (1 - Math.abs(2 * l - 1)) * s
  const X = C * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - C / 2
  const [r1, g1, b1] = h < 60 ? [C, X, 0] : h < 120 ? [X, C, 0] : h < 180 ? [0, C, X] : h < 240 ? [0, X, C] : h < 300 ? [X, 0, C] : [C, 0, X]
  return [r1 + m, g1 + m, b1 + m]
}

/** El color por zonas como archivo .cube 3D (lo lee el filtro lut3d de FFmpeg; el rojo varía más rápido). */
export function cuboDeZona(a: Required<AjustesClip>, lado = 33): string {
  const lineas = ['TITLE "Recorte color por zonas"', `LUT_3D_SIZE ${lado}`]
  for (let bi = 0; bi < lado; bi++)
    for (let gi = 0; gi < lado; gi++)
      for (let ri = 0; ri < lado; ri++) {
        const [r, g, b] = colorZona(ri / (lado - 1), gi / (lado - 1), bi / (lado - 1), a)
        lineas.push(`${r.toFixed(5)} ${g.toFixed(5)} ${b.toFixed(5)}`)
      }
  return lineas.join('\n') + '\n'
}

// ===== Color tipo Lumetri: una curva por canal, la misma en el monitor (filtro SVG) y en el MP4 (lut1d) =====

export const PUNTOS_CURVA = 33
const CLAVES_CURVA = ['exposicion', 'altas', 'sombras', 'blancos', 'negros', 'temperatura', 'tinte'] as const

/**
 * Las curvas de color del clip (rojo, verde y azul, de 0 a 1, con PUNTOS_CURVA puntos), o null si no hay ninguna.
 * La exposición y el balance de blancos se hacen en luz lineal; las luces, sombras, blancos y negros, sobre la imagen.
 */
export function curvasColor(a: Required<AjustesClip>): { r: number[]; g: number[]; b: number[] } | null {
  if (CLAVES_CURVA.every((k) => Math.abs(a[k]) < 1e-3)) return null
  const ganancia = Math.pow(2, a.exposicion)
  const canal = [1 + 0.22 * a.temperatura + 0.04 * a.tinte, 1 - 0.16 * a.tinte, 1 - 0.22 * a.temperatura + 0.04 * a.tinte]
  const curvas = canal.map((k) =>
    Array.from({ length: PUNTOS_CURVA }, (_, i) => {
      let v = i / (PUNTOS_CURVA - 1)
      v = Math.pow(Math.min(1, Math.pow(v, 2.2) * ganancia * k), 1 / 2.2)
      // Cada control pesa en su zona: sombras hacia 1/3, altas luces hacia 2/3, negros y blancos en los extremos.
      v += a.sombras * 0.22 * 6.75 * v * (1 - v) * (1 - v)
      v += a.altas * 0.22 * 6.75 * v * v * (1 - v)
      v += a.negros * 0.18 * Math.pow(1 - v, 3)
      v += a.blancos * 0.2 * Math.pow(v, 3)
      return Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000
    })
  )
  return { r: curvas[0], g: curvas[1], b: curvas[2] }
}

// ----- Curvas dibujadas a mano (como las curvas RGB de Lumetri) -----

export type CanalCurva = 'rgb' | 'r' | 'g' | 'b'
/** Un punto de una curva: [entrada, salida], de 0 a 1. Los extremos (0,0) y (1,1) van siempre. */
export type PuntoCurva = [number, number]
export type CurvasTL = Partial<Record<CanalCurva, PuntoCurva[]>>
export const CANALES_CURVA: { id: CanalCurva; nombre: string; para: string }[] = [
  { id: 'rgb', nombre: 'Luz', para: 'la luz de toda la imagen: una S da más contraste, subir el centro aclara' },
  { id: 'r', nombre: 'Rojo', para: 'cuánto rojo: subirlo calienta, bajarlo lo lleva al cian' },
  { id: 'g', nombre: 'Verde', para: 'cuánto verde: bajarlo lo lleva al magenta' },
  { id: 'b', nombre: 'Azul', para: 'cuánto azul: subirlo enfría, bajarlo lo lleva al amarillo' }
]
export const MAX_PUNTOS_CURVA = 8

export function normalizarCurvas(entrada: unknown): CurvasTL | undefined {
  if (!entrada || typeof entrada !== 'object') return undefined
  const salida: CurvasTL = {}
  for (const { id } of CANALES_CURVA) {
    const lista = (entrada as Record<string, unknown>)[id]
    if (!Array.isArray(lista)) continue
    const puntos = lista
      .filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number' && Number.isFinite(v)))
      .map(([x, y]) => [Math.round(pinza(x, 0.01, 0.99) * 1000) / 1000, Math.round(pinza(y, 0, 1) * 1000) / 1000] as PuntoCurva)
      .sort((p, q) => p[0] - q[0])
      .filter((p, i, a) => i === 0 || p[0] - a[i - 1][0] >= 0.01)
      .slice(0, MAX_PUNTOS_CURVA)
    if (puntos.length) salida[id] = puntos
  }
  return Object.keys(salida).length ? salida : undefined
}

/**
 * La curva por esos puntos en `n` valores de 0 a 1 (más los extremos 0,0 y 1,1): suave y sin pasarse, como en
 * Premiere (interpolación cúbica monótona de Fritsch–Carlson).
 */
export function curvaPuntos(puntos: PuntoCurva[], n = PUNTOS_CURVA): number[] {
  const p: PuntoCurva[] = [[0, 0], ...puntos, [1, 1]]
  const m = p.length
  const d = p.slice(0, -1).map((a, i) => (p[i + 1][1] - a[1]) / Math.max(1e-6, p[i + 1][0] - a[0]))
  const t = p.map((_, i) => (i === 0 ? d[0] : i === m - 1 ? d[m - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2))
  for (let i = 0; i < m - 1; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      t[i] = 0
      t[i + 1] = 0
      continue
    }
    const a = t[i] / d[i]
    const b = t[i + 1] / d[i]
    const h = Math.hypot(a, b)
    if (h > 3) {
      t[i] = (3 * a * d[i]) / h
      t[i + 1] = (3 * b * d[i]) / h
    }
  }
  return Array.from({ length: n }, (_, k) => {
    const x = k / (n - 1)
    let i = 0
    while (i < m - 2 && x > p[i + 1][0]) i++
    const h = p[i + 1][0] - p[i][0]
    const s = h > 0 ? (x - p[i][0]) / h : 0
    const s2 = s * s
    const s3 = s2 * s
    const v = (2 * s3 - 3 * s2 + 1) * p[i][1] + (s3 - 2 * s2 + s) * h * t[i] + (-2 * s3 + 3 * s2) * p[i + 1][1] + (s3 - s2) * h * t[i + 1]
    return Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000
  })
}

/** Una curva (valores de 0 a 1 en puntos iguales) en un valor cualquiera, recta entre sus puntos (como lut1d). */
function enCurva(tabla: number[], v: number): number {
  const x = Math.min(1, Math.max(0, v)) * (tabla.length - 1)
  const i = Math.min(tabla.length - 2, Math.floor(x))
  return tabla[i] + (tabla[i + 1] - tabla[i]) * (x - i)
}

/** Las curvas finales de un clip: las del color tipo Lumetri y, encima, las dibujadas a mano. Null si no hay nada. */
export function curvasDeClip(clip: Pick<ClipTL, 'curvas'> | undefined, a: Required<AjustesClip>): { r: number[]; g: number[]; b: number[] } | null {
  const base = curvasColor(a)
  const c = clip?.curvas
  if (!c) return base
  const rgb = c.rgb ? curvaPuntos(c.rgb) : null
  const canal = (id: 'r' | 'g' | 'b', previa: number[] | null) => {
    const propia = c[id] ? curvaPuntos(c[id]!) : null
    return Array.from({ length: PUNTOS_CURVA }, (_, k) => {
      let v = previa ? previa[k] : k / (PUNTOS_CURVA - 1)
      if (rgb) v = enCurva(rgb, v)
      if (propia) v = enCurva(propia, v)
      return Math.round(v * 10000) / 10000
    })
  }
  return { r: canal('r', base?.r ?? null), g: canal('g', base?.g ?? null), b: canal('b', base?.b ?? null) }
}

// ----- LUT 3D (.cube) -----

export interface LutClip {
  /** Dentro del proyecto: `media/luts/<nombre>.cube`. */
  archivo: string
  nombre: string
  /** 0 (nada) a 1 (el LUT tal cual). */
  intensidad: number
}

export function normalizarLut(entrada: unknown): LutClip | undefined {
  if (!entrada || typeof entrada !== 'object') return undefined
  const l = entrada as Partial<LutClip>
  if (typeof l.archivo !== 'string' || !/^media\/luts\/[\w.-]+\.cube$/i.test(l.archivo) || l.archivo.includes('..')) return undefined
  return {
    archivo: l.archivo,
    nombre: typeof l.nombre === 'string' && l.nombre ? l.nombre.slice(0, 80) : l.archivo.slice(11),
    intensidad: typeof l.intensidad === 'number' && Number.isFinite(l.intensidad) ? Math.round(pinza(l.intensidad, 0, 1) * 100) / 100 : 1
  }
}

/** Pone, cambia o quita (con `lut` undefined) el LUT de un clip (o de todos, con `id` null). */
export function ponerLut(tl: Timeline, id: string | null, lut: LutClip | undefined): Timeline {
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      if (id !== null && c.id !== id) return c
      const { lut: _antes, ...resto } = c
      const valido = normalizarLut(lut)
      return valido ? { ...resto, lut: valido } : resto
    })
  }
}

/** Cambia (o quita, con `puntos` vacío) la curva de un canal de un clip. */
export function cambiarCurva(tl: Timeline, id: string, canal: CanalCurva, puntos: PuntoCurva[] | undefined): Timeline {
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      if (c.id !== id) return c
      const curvas = normalizarCurvas({ ...(c.curvas ?? {}), [canal]: puntos ?? [] })
      const { curvas: _antes, ...resto } = c
      return curvas ? { ...resto, curvas } : resto
    })
  }
}

/** Las curvas como archivo .cube de 1D (lo lee el filtro lut1d de FFmpeg). */
export function cuboDeCurvas(c: { r: number[]; g: number[]; b: number[] }): string {
  const filas = c.r.map((_, i) => `${c.r[i].toFixed(5)} ${c.g[i].toFixed(5)} ${c.b[i].toFixed(5)}`)
  return ['TITLE "Recorte"', `LUT_1D_SIZE ${c.r.length}`, 'DOMAIN_MIN 0 0 0', 'DOMAIN_MAX 1 1 1', ...filas, ''].join(String.fromCharCode(10))
}

/** Si el clip se escala por debajo del 100 %, se corre, se gira o se recorta. */
export function hayMovimiento(a: Required<AjustesClip>): boolean {
  return a.escala < 0.999 || Math.abs(a.posx) > 1e-3 || Math.abs(a.posy) > 1e-3 || Math.abs(a.giro) > 0.05 || hayRecorte(a)
}
export function hayRecorte(a: Required<AjustesClip>): boolean {
  return a.recorteIzq > 1e-3 || a.recorteDer > 1e-3 || a.recorteArr > 1e-3 || a.recorteAba > 1e-3
}
