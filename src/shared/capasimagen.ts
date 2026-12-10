/**
 * «Separar en capas»: Nano Banana 3 entrega cada elemento solo, sobre transparente y sin moverlo, y aparte el fondo
 * reconstruido. Todas salen en el mismo lienzo, así que apiladas a cuadro completo calzan donde estaban.
 */

/** Lo que se separa si no se dice qué. */
export const ELEMENTOS_CAPAS = ['las personas', 'los objetos (sin las personas ni los textos)', 'los textos y logos']
export const MAX_ELEMENTOS_CAPAS = 6

export const elementosDe = (v: unknown): string[] => {
  const lista = (Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : []).map((x) => String(x).trim().slice(0, 120)).filter(Boolean)
  return lista.length ? lista.slice(0, MAX_ELEMENTOS_CAPAS) : ELEMENTOS_CAPAS
}

export const pedidoDeElemento = (elemento: string): string =>
  `Edita la primera imagen: deja únicamente ${elemento}, exactamente en la misma posición, con el mismo tamaño y el mismo aspecto; ` +
  'no muevas, no amplíes ni recortes nada. Todo lo demás debe quedar transparente: entrega un PNG con canal alfa del mismo lienzo. ' +
  'Si en la imagen no hay nada así, entrega el lienzo completamente transparente.'

export const pedidoDeFondo = (elementos: string[]): string =>
  `Edita la primera imagen: quita ${elementos.join(', ')} y reconstruye de forma natural lo que había detrás. ` +
  'Conserva todo lo demás exactamente igual, con el mismo encuadre y el mismo lienzo.'

/** La proporción de Flow más parecida a la de la imagen. */
export function formatoParecido(ancho: number, alto: number): string {
  if (!ancho || !alto) return '1:1'
  const r = Math.log(ancho / alto)
  return ['9:16', '3:4', '1:1', '4:3', '16:9']
    .map((f) => {
      const [a, b] = f.split(':').map(Number)
      return { f, d: Math.abs(Math.log(a / b) - r) }
    })
    .sort((x, y) => x.d - y.d)[0].f
}

/** El ancho de capa (fracción del cuadro) para que la imagen quepa entera. */
export const anchoQueCabe = (imagen: number, cuadro: number): number => (imagen > 0 && cuadro > 0 ? Math.min(1, imagen / cuadro) : 1)

/** Los ids de las capas, del texto que responde la herramienta. */
export const idsDeCapas = (respuesta: string): string[] => respuesta.match(/^Capas: (.+)\.$/m)?.[1].split(', ') ?? []
