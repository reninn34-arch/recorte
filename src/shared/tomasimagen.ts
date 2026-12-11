/**
 * «Tomas»: de una sola imagen, Nano Banana 3 saca varios planos de cámara de la misma escena, con las mismas personas,
 * la misma ropa, la misma luz y el mismo lugar. Cada plano es una imagen nueva en la biblioteca.
 */

export interface PlanoToma {
  id: string
  nombre: string
  /** Cómo se pide el plano; va dentro de la orden completa. */
  pedido: string
}

export const PLANOS_TOMA: PlanoToma[] = [
  { id: 'general', nombre: 'Plano general', pedido: 'un plano general abierto, que muestre todo el lugar y a los sujetos pequeños dentro de él' },
  { id: 'primer', nombre: 'Primer plano', pedido: 'un primer plano del rostro o del sujeto principal, con fondo desenfocado' },
  { id: 'detalle', nombre: 'Plano detalle', pedido: 'un plano detalle muy cerrado de un objeto o una parte importante de la escena' },
  { id: 'contrapicado', nombre: 'Contrapicado', pedido: 'un contrapicado marcado: la cámara pegada al suelo, muy por debajo de los sujetos, mirando hacia arriba en un ángulo pronunciado, de modo que se ve el cielo o el techo detrás y los sujetos se ven altos y de abajo hacia arriba' },
  { id: 'picado', nombre: 'Picado', pedido: 'un picado: cámara alta mirando hacia abajo' },
  { id: 'cenital', nombre: 'Cenital', pedido: 'una toma cenital verdadera: la cámara en lo alto, exactamente encima de la escena y mirando recto hacia abajo a 90 grados, como un dron; los sujetos se ven desde arriba de sus cabezas y hombros, con el suelo ocupando todo el fondo' },
  { id: 'gran-angular', nombre: 'Gran angular', pedido: 'una toma con lente gran angular muy cerca del sujeto, con perspectiva exagerada' },
  { id: 'sobre-hombro', nombre: 'Sobre el hombro', pedido: 'una toma por encima del hombro de uno de los sujetos, mirando lo que él mira' },
  { id: 'lateral', nombre: 'Perfil', pedido: 'una toma de perfil, con la cámara al costado del sujeto' }
]

/** Lo que sale si no se dice qué planos. */
export const PLANOS_PREDETERMINADOS = ['general', 'primer', 'contrapicado', 'detalle']
export const MAX_TOMAS = 6

/**
 * Los planos pedidos, en palabras del usuario o del agente: se aceptan los nombres de la lista («cenital, primer plano»)
 * y también descripciones libres («desde la canasta mirando hacia abajo»).
 */
export function planosDe(v: unknown): { nombre: string; pedido: string }[] {
  const lista = (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,;\n]/) : []).map((x) => String(x).trim().slice(0, 400)).filter(Boolean)
  const clave = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  const hechos = lista.slice(0, MAX_TOMAS).map((t) => {
    const conocido = PLANOS_TOMA.find((p) => clave(p.id) === clave(t) || clave(p.nombre) === clave(t))
    return conocido ? { nombre: conocido.nombre, pedido: conocido.pedido } : { nombre: t, pedido: `una toma con este encuadre: ${t}` }
  })
  if (hechos.length) return hechos
  return PLANOS_PREDETERMINADOS.map((id) => PLANOS_TOMA.find((p) => p.id === id)!).map((p) => ({ nombre: p.nombre, pedido: p.pedido }))
}

/** La orden para un plano: la misma escena, solo cambia la cámara. */
export const pedidoDeToma = (pedido: string, extra = ''): string =>
  `A partir de la primera imagen, haz ${pedido}. Es exactamente la misma escena y el mismo momento: las mismas personas con el mismo rostro, ` +
  'la misma ropa, los mismos objetos, el mismo lugar, la misma hora del día y la misma luz y color. Solo cambia la posición y la lente de la cámara, ' +
  `como en una toma real de cine, con calidad fotográfica y sin texto ni marcas.${extra.trim() ? ` ${extra.trim().slice(0, 300)}` : ''}`

/** Los ids de las tomas, del texto que responde la herramienta. */
export const idsDeTomas = (respuesta: string): string[] => respuesta.match(/^Tomas: (.+)\.$/m)?.[1].split(', ') ?? []
