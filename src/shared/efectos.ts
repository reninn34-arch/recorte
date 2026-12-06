/**
 * Movimientos de cámara y efectos listos para Google Flow. Todo es texto: un movimiento o un efecto es el
 * pedido que se le manda a Veo (clip nuevo desde una imagen) u Omni (cambiar un clip que ya existe).
 * Agregar uno nuevo es agregar una línea aquí; los que crea el usuario se guardan aparte (main/efectospropios.ts).
 */

export interface MovimientoCamara {
  id: string
  nombre: string
  detalle: string
  /** Lo que se le dice al modelo, en inglés (así lo entienden mejor). */
  prompt: string
}

export const MOVIMIENTOS_CAMARA: MovimientoCamara[] = [
  { id: 'acercar', nombre: 'Acercar', detalle: 'Zoom hacia el sujeto', prompt: 'The camera slowly pushes in toward the subject' },
  { id: 'alejar', nombre: 'Alejar', detalle: 'Revela el entorno', prompt: 'The camera slowly pulls back to reveal the surroundings' },
  { id: 'paneo-izquierda', nombre: 'Paneo izquierda', detalle: 'Gira hacia la izquierda', prompt: 'The camera pans smoothly to the left' },
  { id: 'paneo-derecha', nombre: 'Paneo derecha', detalle: 'Gira hacia la derecha', prompt: 'The camera pans smoothly to the right' },
  { id: 'subir', nombre: 'Subir', detalle: 'Cámara hacia arriba', prompt: 'The camera tilts and rises upward' },
  { id: 'bajar', nombre: 'Bajar', detalle: 'Cámara hacia abajo', prompt: 'The camera tilts and moves downward' },
  { id: 'orbita', nombre: 'Órbita', detalle: 'Gira alrededor', prompt: 'The camera orbits around the subject in a smooth arc' },
  { id: 'dron', nombre: 'Dron', detalle: 'Vuelo aéreo, se eleva', prompt: 'An aerial drone shot: the camera rises and flies forward over the scene' },
  { id: 'fija', nombre: 'Fija', detalle: 'Sin movimiento', prompt: 'The camera stays completely still on a tripod' }
]

export const VELOCIDADES_CAMARA = [
  { id: 'lenta', nombre: 'Lenta', prompt: 'very slow and gentle' },
  { id: 'normal', nombre: 'Normal', prompt: 'at a natural, steady pace' },
  { id: 'rapida', nombre: 'Rápida', prompt: 'fast and dynamic' }
] as const

/** El pedido para animar una imagen con un movimiento de cámara (la imagen va como referencia). */
export function promptCamara(movimiento: string, velocidad: string, escena = ''): string {
  const m = MOVIMIENTOS_CAMARA.find((x) => x.id === movimiento) ?? MOVIMIENTOS_CAMARA[0]
  const v = VELOCIDADES_CAMARA.find((x) => x.id === velocidad) ?? VELOCIDADES_CAMARA[1]
  const quedaFija = m.id === 'fija'
  const accion = escena.trim().slice(0, 600)
  return (
    `Animate the reference image into a realistic video, keeping the same subject, composition, colors and lighting. ` +
    `${m.prompt}${quedaFija ? '' : `, ${v.prompt}`}.` +
    (accion ? ` In the scene: ${accion}.` : ' The scene comes alive with subtle natural motion.') +
    ' No text, no watermarks, no cuts.'
  )
}

export const CATEGORIAS_EFECTO = ['Drama', 'Clima', 'Fantasía', 'Estilo', 'Cámara'] as const

export interface Efecto {
  id: string
  nombre: string
  categoria: string
  descripcion: string
  /** Qué cambiar en el clip (el «Change:» del pedido a Omni), en inglés. */
  cambio: string
  /** Qué conservar; si falta, todo lo demás. */
  conservar?: string
}

export const EFECTOS_LISTOS: Efecto[] = [
  { id: 'explosion', nombre: 'Explosión', categoria: 'Drama', descripcion: 'Algo explota detrás del sujeto, con onda de luz y chispas.', cambio: 'a big cinematic explosion erupts in the background behind the subject, with a bright shockwave, sparks and flying debris' },
  { id: 'humo', nombre: 'Humo', categoria: 'Drama', descripcion: 'Humo denso cruza la escena y se disipa.', cambio: 'thick smoke rolls through the scene and slowly dissipates' },
  { id: 'fuego', nombre: 'Fuego', categoria: 'Drama', descripcion: 'Llamas rodean el sujeto sin quemarlo.', cambio: 'flames surround the subject and the area around them, glowing and flickering, without harming the subject' },
  { id: 'lluvia', nombre: 'Lluvia', categoria: 'Clima', descripcion: 'Lluvia fuerte con luz gris y charcos.', cambio: 'heavy rain falls with overcast grey light, wet surfaces and puddles' },
  { id: 'nieve', nombre: 'Nieve', categoria: 'Clima', descripcion: 'Nieva suave con tonos fríos.', cambio: 'soft snow falls gently with cool blue tones and a light frost on surfaces' },
  { id: 'brillos', nombre: 'Brillos mágicos', categoria: 'Fantasía', descripcion: 'Partículas brillantes flotan alrededor.', cambio: 'glowing magical sparkles and light particles float around the subject' },
  { id: 'transformacion', nombre: 'Transformación', categoria: 'Fantasía', descripcion: 'El sujeto se transforma en otro personaje.', cambio: 'the main subject magically transforms into a different character through a swirl of light' },
  { id: 'estrellas', nombre: 'Cielo estrellado', categoria: 'Fantasía', descripcion: 'Noche profunda con galaxia visible.', cambio: 'the sky becomes a deep night sky full of stars with the Milky Way visible' },
  { id: 'pelicula-antigua', nombre: 'Película antigua', categoria: 'Estilo', descripcion: 'Grano, rayas y blanco y negro.', cambio: 'the whole video looks like old black and white film stock, with grain, scratches, dust and slight flicker' },
  { id: 'dibujo-animado', nombre: 'Dibujo animado', categoria: 'Estilo', descripcion: 'Todo se ve como animación en colores planos.', cambio: 'the whole video is restyled as a colorful 3D cartoon animation with flat bold colors and clean outlines' },
  { id: 'neon', nombre: 'Neón nocturno', categoria: 'Estilo', descripcion: 'Ciudad nocturna con luces de neón.', cambio: 'the scene becomes a night city with vivid pink and cyan neon lights and reflections' },
  { id: 'tiempo-detenido', nombre: 'Tiempo detenido', categoria: 'Cámara', descripcion: 'Todo se congela y la cámara gira.', cambio: 'time freezes: everything stops in mid-motion while the camera slowly circles around the frozen moment', conservar: 'the look, clothing and faces of the people and the setting' }
]

/** Un efecto que el usuario crea o copia de uno listo: se guarda en su equipo y vale para todos sus proyectos. */
export interface EfectoPropio {
  id: string
  nombre: string
  categoria: string
  descripcion: string
  cambio: string
  conservar?: string
  /** De cuál listo es copia (solo informa). */
  copiaDe?: string
  creado: number
}

export const ID_EFECTO = /^[a-z0-9][a-z0-9-]{0,48}$/

/** Un id corto y seguro a partir de un nombre («Sonrisa brillante» → «sonrisa-brillante»). */
export function idDeNombre(nombre: string, usados: Iterable<string> = []): string {
  const base =
    nombre
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || 'efecto'
  const ocupados = new Set(usados)
  if (!ocupados.has(base)) return base
  for (let n = 2; n < 1000; n++) if (!ocupados.has(`${base}-${n}`)) return `${base}-${n}`
  return `${base}-${Date.now().toString(36)}`
}

/** Valida lo que llega de la interfaz o de un agente: nunca confía en el texto de fuera. */
export function limpiarEfectoPropio(x: unknown, usados: Iterable<string> = [], ahora = Date.now()): EfectoPropio | null {
  if (!x || typeof x !== 'object') return null
  const o = x as Record<string, unknown>
  const t = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
  const nombre = t(o.nombre, 60)
  const cambio = t(o.cambio, 1500)
  if (!nombre || !cambio) return null
  const id = typeof o.id === 'string' && ID_EFECTO.test(o.id) ? o.id : idDeNombre(nombre, usados)
  const categoria = (CATEGORIAS_EFECTO as readonly string[]).includes(t(o.categoria, 30)) ? t(o.categoria, 30) : 'Estilo'
  const conservar = t(o.conservar, 600)
  const copiaDe = typeof o.copiaDe === 'string' && ID_EFECTO.test(o.copiaDe) ? o.copiaDe : undefined
  return { id, nombre, categoria, descripcion: t(o.descripcion, 200) || cambio.slice(0, 120), cambio, ...(conservar ? { conservar } : {}), ...(copiaDe ? { copiaDe } : {}), creado: ahora }
}

/** El «Change:/Keep:» que se le manda a Omni para un efecto (lo mismo que arma editar_video_con_flow). */
export function pedidoDeEfecto(cambio: string, conservar?: string): string {
  return (
    `Edit this video. Change: ${cambio}. ` +
    `Keep: ${conservar?.trim() || 'everything else exactly as it is: the camera movement, the framing, the timing and the motion of the people'}. ` +
    'Do not change anything that was not asked for.'
  )
}

/** Lo que se le pide a Veo para la vista previa de un efecto listo (una escena genérica, sin personas reales). */
export function promptVistaEfecto(e: Pick<Efecto, 'cambio'>): string {
  return `A short cinematic shot of a person standing in a street, filmed from the front. Then: ${e.cambio}. Realistic, natural motion, no text, no watermarks.`
}
