/**
 * El medio de la biblioteca que se está arrastrando. Durante un arrastre el navegador no deja leer los datos del
 * arrastre hasta que se suelta, así que la timeline consulta esto para dibujar su vista fantasma (cuánto dura y
 * dónde caería).
 */
let actual: { fuente: string; tipo: 'video' | 'imagen' } | null = null

export const medioArrastrado = () => actual
export const empezarArrastreMedio = (m: { fuente: string; tipo: 'video' | 'imagen' }) => {
  actual = m
}
export const terminarArrastreMedio = () => {
  actual = null
}
