import type { MarcaGlobal } from './api'

export const LETRAS_MARCA = ['Inter', 'Manrope', 'DM Sans', 'Space Grotesk']
const HEX = /^#[0-9a-f]{6}$/i

/** Tu marca limpia (colores #rrggbb, una de las letras de la lista, un logo como ruta), o null si no vale. */
export function limpiarMarca(entrada: unknown): MarcaGlobal | null {
  if (!entrada || typeof entrada !== 'object') return null
  const m = entrada as Record<string, unknown>
  if (typeof m.primary !== 'string' || !HEX.test(m.primary) || typeof m.secondary !== 'string' || !HEX.test(m.secondary)) return null
  const font = typeof m.font === 'string' && LETRAS_MARCA.includes(m.font) ? m.font : 'Inter'
  const name = typeof m.name === 'string' ? m.name.trim().slice(0, 80) : ''
  const logo = typeof m.logo === 'string' && m.logo && m.logo.length < 600 && !m.logo.includes('\0') ? m.logo : undefined
  return { name, primary: m.primary.toLowerCase(), secondary: m.secondary.toLowerCase(), font, ...(logo ? { logo } : {}) }
}
