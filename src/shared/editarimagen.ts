/**
 * «Editar con IA»: las herramientas del estudio de imagen. Todas acaban en una orden en palabras para Nano Banana;
 * aquí se arma esa orden y se lee qué imagen salió.
 */

export type HerramientaImagen = 'zonas' | 'recortar' | 'capas' | 'tomas' | 'editar' | 'quitar' | 'color' | 'texto' | 'estilo'

export const HERRAMIENTAS_IMAGEN = [
  { id: 'editar', nombre: 'Editar', icono: 'sparkles', ayuda: 'Describe el cambio: «pon luz cálida de atardecer»' },
  { id: 'zonas', nombre: 'Seleccionar', icono: 'seleccion', ayuda: 'Arrastra sobre la imagen para marcar hasta 5 zonas' },
  { id: 'recortar', nombre: 'Recortar', icono: 'recortar', ayuda: 'Arrastra sobre la imagen o elige una proporción' },
  { id: 'capas', nombre: 'Capas', icono: 'layers', ayuda: 'Todo (personas, objetos, textos) o di cuáles: «la taza, el título»' },
  { id: 'tomas', nombre: 'Tomas', icono: 'film', ayuda: 'Planos de cámara de la misma escena: déjalo vacío o di cuáles («cenital, primer plano»)' },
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

/** Una parte de la imagen marcada con un recuadro (en fracciones de 0 a 1) y lo que se le hace. */
export interface Zona {
  x: number
  y: number
  w: number
  h: number
  accion: 'editar' | 'color' | 'quitar'
  texto: string
  color: string
}

/** Los recuadros de la guía que se le manda a Nano Banana, en orden: así cada cambio nombra el suyo. */
export const COLORES_ZONA = [
  { nombre: 'rojo', hex: '#ff2d2d' },
  { nombre: 'azul', hex: '#2d7bff' },
  { nombre: 'verde', hex: '#22c55e' },
  { nombre: 'amarillo', hex: '#ffd21f' },
  { nombre: 'morado', hex: '#b04dff' }
]

const dentro = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0)

export function limpiarZonas(v: unknown, minimo = 0.005): Zona[] {
  if (!Array.isArray(v)) return []
  return v
    .slice(0, COLORES_ZONA.length)
    .map((z): Zona => {
      const a = (z ?? {}) as Record<string, unknown>
      const x = dentro(a.x)
      const y = dentro(a.y)
      return {
        x,
        y,
        w: Math.min(dentro(a.w), 1 - x),
        h: Math.min(dentro(a.h), 1 - y),
        accion: a.accion === 'color' || a.accion === 'quitar' ? a.accion : 'editar',
        texto: typeof a.texto === 'string' ? a.texto.trim().slice(0, 300) : '',
        color: typeof a.color === 'string' && /^#[0-9a-f]{6}$/i.test(a.color) ? a.color : '#c9f26a'
      }
    })
    .filter((z) => z.w > minimo && z.h > minimo)
}

const donde = (z: Zona, i: number): string => {
  const pc = (n: number): number => Math.round(n * 100)
  return `recuadro ${COLORES_ZONA[i].nombre} (del ${pc(z.x)} % al ${pc(z.x + z.w)} % del ancho y del ${pc(z.y)} % al ${pc(z.y + z.h)} % del alto)`
}

/** Todos los cambios marcados, en una sola orden. '' si a alguna zona de «Cambiar» le falta decir qué. */
export function pedidoDeZonas(zonas: Zona[]): string {
  if (!zonas.length || zonas.some((z) => z.accion === 'editar' && !z.texto.trim())) return ''
  return zonas
    .map((z, i) => {
      const cosa = z.texto.trim()
      if (z.accion === 'quitar') return `borra ${cosa || 'lo que hay'} dentro del ${donde(z, i)} y rellena con el fondo que habría detrás`
      if (z.accion === 'color') return `cambia el color de ${cosa || 'el elemento principal'} dentro del ${donde(z, i)} al color ${z.color}, con su textura, sombras y luz`
      return `dentro del ${donde(z, i)}: ${cosa}`
    })
    .join('; ')
}

/** «Extraer»: solo lo marcado, sin fondo y en su sitio. */
export function pedidoDeExtraer(zonas: Zona[]): string {
  const cosas = zonas.map((z, i) => `${z.texto.trim() || 'el elemento'} del ${donde(z, i)}`).join(' y ')
  return `deja solo ${cosas}, sin cambiar su forma, color, tamaño ni posición en el lienzo; todo lo demás queda transparente`
}
