/**
 * «Editar con IA»: las herramientas del estudio de imagen. Todas acaban en una orden en palabras para Nano Banana;
 * aquí se arma esa orden y se lee qué imagen salió.
 */

export type HerramientaImagen = 'capas' | 'editar' | 'quitar' | 'color' | 'texto' | 'estilo'

export const HERRAMIENTAS_IMAGEN = [
  { id: 'editar', nombre: 'Editar', icono: 'sparkles', ayuda: 'Describe el cambio: «pon luz cálida de atardecer»' },
  { id: 'capas', nombre: 'Capas', icono: 'layers', ayuda: 'Todo (personas, objetos, textos) o di cuáles: «la taza, el título»' },
  { id: 'quitar', nombre: 'Borrar', icono: 'trash', ayuda: '¿Qué quito? «la silla del fondo»' },
  { id: 'color', nombre: 'Color', icono: 'palette', ayuda: '¿Qué cambia de color? «el vestido»' },
  { id: 'texto', nombre: 'Texto', icono: 'type', ayuda: 'Texto que dice ahora' },
  { id: 'estilo', nombre: 'Estilo', icono: 'image', ayuda: 'Elige un estilo y añade un detalle si quieres' }
] as const

export const ESTILOS_IMAGEN = [
  { id: 'cine', nombre: 'Cine', pedido: 'fotograma de cine, luz dramática y color de película', muestra: 'linear-gradient(135deg, #0f3d4c, #e08a3c)' },
  { id: 'estudio', nombre: 'Estudio', pedido: 'fotografía de estudio, luz suave y fondo limpio', muestra: 'linear-gradient(135deg, #f4f4f2, #b9bcc2)' },
  { id: 'anime', nombre: 'Anime', pedido: 'ilustración de anime con línea limpia', muestra: 'linear-gradient(135deg, #ff9ad5, #7cc7ff)' },
  { id: '3d', nombre: '3D', pedido: 'render 3D tipo película de animación', muestra: 'linear-gradient(135deg, #7b5cff, #4fe0c0)' },
  { id: 'acuarela', nombre: 'Acuarela', pedido: 'pintura de acuarela sobre papel', muestra: 'linear-gradient(135deg, #a8d8c9, #f3c6a5)' },
  { id: 'neon', nombre: 'Neón', pedido: 'escena nocturna con luces de neón', muestra: 'linear-gradient(135deg, #1b0b3a, #ff2bd1)' },
  { id: 'retro', nombre: 'Retro', pedido: 'foto analógica de los años 70, con grano', muestra: 'linear-gradient(135deg, #7a4a24, #e9c46a)' }
]

export interface CamposImagen {
  cambio: string
  objeto: string
  nuevo: string
  color: string
  estilo: string
}

/** La orden para el modelo; vacía mientras falte algo. */
export function pedidoDeImagen(h: HerramientaImagen, c: CamposImagen): string {
  const cambio = c.cambio.trim()
  const objeto = c.objeto.trim()
  const nuevo = c.nuevo.trim()
  if (h === 'quitar') return objeto ? `Quita ${objeto} y reconstruye de forma natural lo que había detrás` : ''
  if (h === 'color') return objeto ? `Cambia el color de ${objeto} a ${c.color}, conservando su textura, sus sombras y sus brillos` : ''
  if (h === 'texto') return objeto && nuevo ? `Cambia el texto «${objeto}» por «${nuevo}», con la misma letra, tamaño, color y posición` : ''
  if (h === 'estilo') {
    const e = ESTILOS_IMAGEN.find((x) => x.id === c.estilo)
    if (!e) return cambio
    return `Vuelve toda la imagen una ${e.pedido}, con la misma composición y los mismos sujetos${cambio ? `. ${cambio}` : ''}`
  }
  return cambio
}

/** El id de la imagen que quedó, del texto que responde la herramienta (la versión sin fondo manda). */
export function idEditada(respuesta: string): string {
  return respuesta.match(/Sin fondo: ([\w-]+)\./)?.[1] ?? respuesta.match(/Listo: ([\w-]+) = /)?.[1] ?? ''
}
