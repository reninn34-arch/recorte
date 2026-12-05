// ===== Chroma key de una capa: quitar un color (pantalla verde) con el gotero, igual en el monitor y en el MP4 =====
//
// El MP4 usa `chromakey` de FFmpeg para la transparencia y una LUT 3D (lut3d) para quitar el derrame del color;
// el monitor (WebGL) repite estas mismas cuentas, así que se ve igual. La distancia se mide en U/V (color sin luz),
// por eso las sombras de la pantalla verde también se quitan.

/** El chroma key de una capa. */
export interface CromaCapa {
  /** El color que se quita, «#rrggbb» (lo que se elige con el gotero). */
  color: string
  /** Cuánto color parecido se quita, 0 a 1. */
  tolerancia: number
  /** Suavizado del borde (transparencia gradual), 0 a 1. */
  suavizado: number
  /** Cuánto se quita el tinte del color en los bordes (derrame), 0 a 1. */
  derrame: number
}

export const CROMA_INICIAL: Omit<CromaCapa, 'color'> = { tolerancia: 0.35, suavizado: 0.25, derrame: 0.5 }
export const CROMA_VERDE = '#00ff00'

const pinza = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const redondea = (v: number) => Math.round(v * 100) / 100

/** El chroma key válido (sin él, undefined). */
export function normalizarCroma(entrada: unknown): CromaCapa | undefined {
  if (!entrada || typeof entrada !== 'object') return undefined
  const e = entrada as Partial<Record<keyof CromaCapa, unknown>>
  if (typeof e.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(e.color)) return undefined
  const n = (v: unknown, def: number) => redondea(pinza(typeof v === 'number' && Number.isFinite(v) ? v : def, 0, 1))
  return {
    color: e.color.toLowerCase(),
    tolerancia: n(e.tolerancia, CROMA_INICIAL.tolerancia),
    suavizado: n(e.suavizado, CROMA_INICIAL.suavizado),
    derrame: n(e.derrame, CROMA_INICIAL.derrame)
  }
}

export function rgbDeHex(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1, 7), 16)
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
}
export function hexDeRgb(r: number, g: number, b: number): string {
  const h = (x: number) => Math.round(pinza(x, 0, 255)).toString(16).padStart(2, '0')
  return `#${h(r)}${h(g)}${h(b)}`
}

/** `similarity` y `blend` de chromakey de FFmpeg. Con suavizado 0 el corte es seco (blend 0). */
export function parametrosCroma(c: CromaCapa): { similitud: number; mezcla: number } {
  return { similitud: Math.max(0.0001, redondea4(c.tolerancia * 0.4)), mezcla: c.suavizado < 0.01 ? 0 : redondea4(c.suavizado * 0.3) }
}
const redondea4 = (v: number) => Math.round(v * 10000) / 10000

/** U y V (0 a 255) de un color, como los saca el filtro del color elegido: BT.601 de rango completo. */
export function uvClave(r: number, g: number, b: number): [number, number] {
  return [128 - 0.168736 * r - 0.331264 * g + 0.5 * b, 128 + 0.5 * r - 0.418688 * g - 0.081312 * b]
}
/** U y V (0 a 255) de un píxel del video, como los pasa FFmpeg a YUV: BT.601 de rango limitado. */
export function uvPixel(r: number, g: number, b: number): [number, number] {
  return [128 - 0.148223 * r - 0.290993 * g + 0.439216 * b, 128 + 0.439216 * r - 0.367788 * g - 0.071427 * b]
}

/** Qué tan lejos está un píxel (r, g, b de 0 a 255) del color quitado, de 0 a ~0,43: la cuenta de `chromakey`. */
export function distanciaCroma(r: number, g: number, b: number, c: CromaCapa): number {
  const [kr, kg, kb] = rgbDeHex(c.color)
  const [ku, kv] = uvClave(kr, kg, kb)
  const [u, v] = uvPixel(r, g, b)
  return Math.sqrt(((u - ku) ** 2 + (v - kv) ** 2) / (255 * 255 * 2))
}

/** De la distancia (ya promediada con los vecinos) a cuánto se ve: 0 transparente, 1 opaco. */
export function alfaDeDistancia(diff: number, c: CromaCapa): number {
  const { similitud, mezcla } = parametrosCroma(c)
  return mezcla > 0 ? pinza((diff - similitud) / mezcla, 0, 1) : diff > similitud ? 1 : 0
}

/**
 * Cuánto se ve un píxel con el chroma key. `chromakey` promedia la distancia del píxel y de sus 8 vecinos (3×3, los
 * bordes de la imagen se repiten) antes de aplicar los umbrales: `vecinos` son esos píxeles (r, g, b de 0 a 255); sin
 * ellos, solo cuenta el propio píxel (un color liso).
 */
export function alfaCroma(r: number, g: number, b: number, c: CromaCapa, vecinos?: ArrayLike<number>[]): number {
  if (!vecinos?.length) return alfaDeDistancia(distanciaCroma(r, g, b, c), c)
  let suma = 0
  for (const q of vecinos) suma += distanciaCroma(q[0], q[1], q[2], c)
  return alfaDeDistancia(suma / vecinos.length, c)
}

/** El canal que domina en el color quitado (0 rojo, 1 verde, 2 azul); -1 si no domina ninguno (amarillo, gris…). */
export function canalDominante(c: CromaCapa): number {
  const rgb = rgbDeHex(c.color)
  const orden = [0, 1, 2].sort((a, b) => rgb[b] - rgb[a])
  return rgb[orden[0]] - rgb[orden[1]] >= 24 ? orden[0] : -1
}

/** Quita el derrame: el canal del color quitado no puede pasar del promedio de los otros dos (en la medida de `derrame`). */
export function quitarDerrame(r: number, g: number, b: number, c: CromaCapa): [number, number, number] {
  const k = canalDominante(c)
  if (k < 0 || c.derrame <= 0) return [r, g, b]
  const px = [r, g, b]
  const limite = (px[(k + 1) % 3] + px[(k + 2) % 3]) / 2
  if (px[k] > limite) px[k] -= (px[k] - limite) * c.derrame
  return [px[0], px[1], px[2]]
}

/** Hay derrame que quitar. */
export function hayDerrame(c: CromaCapa): boolean {
  return c.derrame > 0.004 && canalDominante(c) >= 0
}

/** El quitar derrame como archivo .cube 3D (lo lee el filtro lut3d de FFmpeg; el rojo varía más rápido). */
export function cuboDeDerrame(c: CromaCapa, lado = 33): string {
  const lineas = ['TITLE "Recorte chroma key"', `LUT_3D_SIZE ${lado}`]
  for (let bi = 0; bi < lado; bi++)
    for (let gi = 0; gi < lado; gi++)
      for (let ri = 0; ri < lado; ri++) {
        const [r, g, b] = quitarDerrame((ri / (lado - 1)) * 255, (gi / (lado - 1)) * 255, (bi / (lado - 1)) * 255, c)
        lineas.push(`${(r / 255).toFixed(5)} ${(g / 255).toFixed(5)} ${(b / 255).toFixed(5)}`)
      }
  return lineas.join('\n') + '\n'
}

/** La cadena de FFmpeg del chroma key sobre una entrada rgba (la transparencia y el derrame; a 4:4:4 para que la vecindad 3×3 sea de píxeles). `archivoCubo` es el .cube del derrame. */
export function filtrosCroma(c: CromaCapa, archivoCubo: string | null): string {
  const { similitud, mezcla } = parametrosCroma(c)
  // Solo un #rrggbb llega al filtro (viene de fuera en la vista previa y en los proyectos): si no, se usa verde.
  const hex = (/^#[0-9a-f]{6}$/i.test(c.color) ? c.color : CROMA_VERDE).replace('#', '0x')
  return `,format=yuva444p,chromakey=color=${hex}:similarity=${similitud}:blend=${mezcla},format=rgba${archivoCubo ? `,lut3d=file=${archivoCubo}:interp=tetrahedral` : ''}`
}
