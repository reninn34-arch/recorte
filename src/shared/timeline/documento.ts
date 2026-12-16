import { DURACION_MINIMA, nuevoId, pinza } from './base'
import type { CapaTL } from './capas'
import type { AjustesClip, ClipTL, FuenteId } from './clips'
import { normalizarAjustes } from './crear'
import { conClips, dividir } from './editar'
import { ajustesDe, duracionTimeline, ubicar } from './leer'
import type { MusicaTL } from './musica'
import type { VozTL } from './narracion'
import type { PistaId, PistaTL } from './pistas'
import type { SonidoTL } from './sonidos'
import { FUENTES_TEXTO, type LetraTL, type TextoTL } from './textos'

/**
 * Los filtros de todo el video, de 0 (nada) a 1 (fuerte): el aspecto de película o de imprenta
 * de los documentales. Se ven en el monitor y salen igual en el MP4.
 */
export interface FiltrosTL {
  /** Grano de película que se mueve. */
  grano?: number
  /** Motas de polvo y rayas que aparecen y desaparecen. */
  polvo?: number
  /** Trama de puntos de imprenta, como una revista. */
  trama?: number
  /** Bordes oscuros. */
  vineta?: number
  /** La luz que tiembla un poco, como un proyector. */
  parpadeo?: number
}

export const FILTROS: { id: keyof FiltrosTL; nombre: string; para: string }[] = [
  { id: 'grano', nombre: 'Grano', para: 'el grano de película' },
  { id: 'polvo', nombre: 'Polvo', para: 'motas y rayas de película vieja' },
  { id: 'trama', nombre: 'Puntos de revista', para: 'los puntos de imprenta de una revista' },
  { id: 'vineta', nombre: 'Viñeta', para: 'los bordes oscuros' },
  { id: 'parpadeo', nombre: 'Parpadeo', para: 'la luz que tiembla, como un proyector' }
]

export interface Timeline {
  version: 1
  clips: ClipTL[]
  textos: TextoTL[]
  musica?: MusicaTL
  /** La narración, frase a frase. */
  voces?: VozTL[]
  /** Lo que va encima del video (imágenes, logos, íconos, tomas de apoyo). */
  capas?: CapaTL[]
  /** Las letras propias del proyecto (las de una marca, las que trae el agente). */
  letras?: LetraTL[]
  /** Efectos de sonido sueltos. */
  sonidos?: SonidoTL[]
  /** Las pistas ocultas, silenciadas o bloqueadas. */
  pistas?: Partial<Record<PistaId, PistaTL>>
  /** Grano, polvo, trama, viñeta y parpadeo de todo el video. */
  filtros?: FiltrosTL
  /** Marcas en la regla para ubicarse (no salen en el video). */
  marcadores?: MarcadorTL[]
  /** Multicámara: las tomas de la misma escena, sincronizadas, para cortar entre ellas. */
  multicam?: MulticamTL
  /** Capas de ajuste: tramos que cambian el color o desenfocan todo lo de abajo (el video y las capas, no los textos). */
  ajustesCapa?: CapaAjusteTL[]
  /**
   * Los subtítulos animados con HyperFrames: los textos con `subtitulo` siguen siendo el guion (se corrigen a mano en
   * el editor) y una pieza de estilo «Subtítulos» los dibuja encima. `medio` es el último render y `huella` con qué
   * frases y valores se hizo: si cambian, hay que volver a animarlos (mientras, se ven como texto normal).
   */
  subtitulosHF?: SubtitulosHF
  /** La portada del video (como la de CapCut): la miniatura que se ve antes de darle a reproducir. */
  portada?: PortadaTL
}

/**
 * La portada: un momento del video o una foto de la biblioteca, con un título encima si se quiere. `archivo` es la
 * imagen ya compuesta (en la carpeta del proyecto), la que se pega al MP4 como miniatura.
 */
export interface PortadaTL {
  /** Un momento del video, una foto de la biblioteca o una imagen subida desde una carpeta del usuario. */
  origen: 'cuadro' | 'imagen' | 'archivo'
  /** El segundo de la timeline (con `origen: 'cuadro'`). */
  t?: number
  /** La foto de la biblioteca (con `origen: 'imagen'`). */
  fuente?: FuenteId
  /** La imagen subida (con `origen: 'archivo'`): una copia en `portada/` del proyecto. */
  foto?: string
  /** Cómo se encuadra la foto: 0 a 1, de qué lado se recorta si no tiene la forma del video. */
  cx?: number
  cy?: number
  /** El título de la portada (vacío: sin título). */
  texto?: string
  /** Su letra (de FUENTES_TEXTO), su tamaño (fracción del alto) y sus colores. */
  letra?: string
  tamano?: number
  color?: string
  contorno?: string
  /** Dónde va el centro del título (0 a 1 de izquierda a derecha y de arriba abajo). */
  x?: number
  y?: number
  /** Una caja de color detrás del título (como los estilos de CapCut), o nada. */
  caja?: string
  /** Su giro, en grados (positivo: como las agujas del reloj). */
  giro?: number
  /** Hasta dónde llega una línea antes de partirse: fracción del ancho del video (sin él, el 88 %). */
  ancho?: number
  /** Cambian lo que trae la letra: negrita y cursiva; y todo en mayúsculas. */
  negrita?: boolean
  cursiva?: boolean
  mayusculas?: boolean
  /** Cómo se alinean las líneas dentro de su caja (sin él, al centro). */
  alinear?: 'izquierda' | 'centro' | 'derecha'
  /** La imagen ya compuesta, dentro de la carpeta del proyecto. */
  archivo?: string
  /**
   * También como primer cuadro del video: Instagram, TikTok y WhatsApp toman ese de miniatura. Dura un solo cuadro y
   * no cambia lo que dura el video.
   */
  alInicio?: boolean
}

export function normalizarPortada(entrada: unknown, esFuente: (f: string) => boolean): PortadaTL | undefined {
  if (!entrada || typeof entrada !== 'object') return undefined
  const x = entrada as Partial<PortadaTL>
  const num = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined)
  const color = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined)
  const foto = typeof x.foto === 'string' && /^portada\/foto-[\w.-]+\.(png|jpe?g|webp)$/i.test(x.foto) ? x.foto : undefined
  const origen = x.origen === 'imagen' && typeof x.fuente === 'string' && esFuente(x.fuente) ? 'imagen' : x.origen === 'archivo' && foto ? 'archivo' : 'cuadro'
  const archivo = typeof x.archivo === 'string' && /^portada\/[\w.-]+\.png$/.test(x.archivo) ? x.archivo : undefined
  const texto = typeof x.texto === 'string' ? x.texto.slice(0, 200) : ''
  const salida: PortadaTL = { origen }
  if (origen === 'imagen') salida.fuente = x.fuente
  else if (origen === 'archivo') salida.foto = foto
  else salida.t = num(x.t, 0, 1e6) ?? 0
  for (const k of ['cx', 'cy', 'x', 'y'] as const) {
    const v = num(x[k], 0, 1)
    if (v !== undefined) salida[k] = v
  }
  if (texto.trim()) salida.texto = texto
  if (typeof x.letra === 'string' && FUENTES_TEXTO[x.letra]) salida.letra = x.letra
  const tam = num(x.tamano, 0.02, 0.4)
  if (tam !== undefined) salida.tamano = tam
  if (color(x.color)) salida.color = color(x.color)
  if (color(x.contorno)) salida.contorno = color(x.contorno)
  if (color(x.caja)) salida.caja = color(x.caja)
  const giro = num(x.giro, -180, 180)
  if (giro) salida.giro = giro
  const ancho = num(x.ancho, 0.1, 1)
  if (ancho !== undefined) salida.ancho = ancho
  for (const k of ['negrita', 'cursiva', 'mayusculas'] as const) if (typeof x[k] === 'boolean') salida[k] = x[k]
  if (x.alinear === 'izquierda' || x.alinear === 'derecha') salida.alinear = x.alinear
  if (archivo) salida.archivo = archivo
  if (x.alInicio === true) salida.alInicio = true
  return salida
}

export function ponerPortada(tl: Timeline, portada: PortadaTL | null): Timeline {
  const { portada: _antes, ...resto } = tl
  return portada ? { ...resto, portada } : resto
}

export interface SubtitulosHF {
  /** La pieza de estilo (una de la categoría «Subtítulos»). */
  pieza: string
  valores: Record<string, string | number | boolean>
  medio?: FuenteId
  huella?: string
  /** Con qué marca se animó el render (`huellaMarca`): con otra marca en el proyecto, hay que volver a animarlo. */
  marca?: string
  /** Dónde empieza la capa del render (segundo de la timeline). */
  inicio?: number
  duracion?: number
}

/** Lo que puede hacer una capa de ajuste (los ajustes de color del clip, y desenfocar). */
export const AJUSTES_DE_CAPA = ['exposicion', 'contraste', 'altas', 'sombras', 'blancos', 'negros', 'saturacion', 'temperatura', 'tinte', 'brillo', 'desenfoque'] as const
export type AjusteDeCapa = (typeof AJUSTES_DE_CAPA)[number]

/** Una capa de ajuste (como la de Premiere): de `inicio` a `inicio + duracion`, sus ajustes valen para todo lo de abajo. */
export interface CapaAjusteTL {
  id: string
  inicio: number
  duracion: number
  ajustes: Partial<Record<AjusteDeCapa, number>>
}

export function normalizarAjustesCapa(entrada: unknown, total: number): CapaAjusteTL[] {
  const salida: CapaAjusteTL[] = []
  for (const x of Array.isArray(entrada) ? (entrada as Partial<CapaAjusteTL>[]) : []) {
    if (!x || typeof x.inicio !== 'number' || typeof x.duracion !== 'number') continue
    const inicio = pinza(x.inicio, 0, Math.max(0, total - DURACION_MINIMA))
    const duracion = pinza(x.duracion, DURACION_MINIMA, Math.max(DURACION_MINIMA, total - inicio))
    const todos = normalizarAjustes(x.ajustes) ?? {}
    const ajustes = Object.fromEntries(AJUSTES_DE_CAPA.filter((k) => todos[k] !== undefined).map((k) => [k, todos[k]!])) as CapaAjusteTL['ajustes']
    salida.push({ id: typeof x.id === 'string' && x.id ? x.id : nuevoId('ajuste'), inicio, duracion, ajustes })
  }
  return salida.sort((a, b) => a.inicio - b.inicio).slice(0, 50)
}

/** Añade una capa de ajuste en `inicio` (5 s, o lo que quede). */
export function anadirAjusteCapa(tl: Timeline, inicio: number, ajustes: CapaAjusteTL['ajustes'] = { saturacion: 0.6 }): { timeline: Timeline; id: string } {
  const total = duracionTimeline(tl)
  const id = nuevoId('ajuste')
  const lista = normalizarAjustesCapa([...(tl.ajustesCapa ?? []), { id, inicio, duracion: Math.min(5, Math.max(DURACION_MINIMA, total - inicio)), ajustes }], total)
  return { timeline: { ...tl, ajustesCapa: lista }, id }
}

export function cambiarAjusteCapa(tl: Timeline, id: string, cambio: Partial<Omit<CapaAjusteTL, 'id'>>): Timeline {
  if (!tl.ajustesCapa?.some((x) => x.id === id)) return tl
  return { ...tl, ajustesCapa: normalizarAjustesCapa(tl.ajustesCapa.map((x) => (x.id === id ? { ...x, ...cambio } : x)), duracionTimeline(tl)) }
}

export function borrarAjusteCapa(tl: Timeline, id: string): Timeline {
  const quedan = (tl.ajustesCapa ?? []).filter((x) => x.id !== id)
  const { ajustesCapa: _a, ...resto } = tl
  return quedan.length ? { ...resto, ajustesCapa: quedan } : resto
}

/** Los ajustes de una capa de ajuste como ajustes completos de clip (lo que no tiene, neutro). */
export function ajustesDeCapa(x: CapaAjusteTL): Required<AjustesClip> {
  return { ...ajustesDe(undefined), ...x.ajustes }
}

/**
 * Las tomas de una multicámara (hasta 9). `desfase`: dónde está en esa toma lo que en la primera pasa en el segundo 0
 * (el sonido que en la primera está en t, en esta está en t + desfase).
 */
export interface MulticamTL {
  angulos: { fuente: FuenteId; desfase: number; nombre?: string }[]
}
export const MAX_ANGULOS = 9

export function normalizarMulticam(entrada: unknown, existen: (fuente: string) => boolean): MulticamTL | undefined {
  const x = entrada as Partial<MulticamTL> | undefined
  if (!x || !Array.isArray(x.angulos)) return undefined
  const angulos = x.angulos
    .filter((a) => a && typeof a.fuente === 'string' && existen(a.fuente) && typeof a.desfase === 'number' && Number.isFinite(a.desfase))
    .map((a) => ({ fuente: a.fuente, desfase: Math.round(a.desfase * 1000) / 1000, ...(typeof a.nombre === 'string' && a.nombre ? { nombre: a.nombre.slice(0, 40) } : {}) }))
    .filter((a, i, todos) => todos.findIndex((b) => b.fuente === a.fuente) === i)
    .slice(0, MAX_ANGULOS)
  return angulos.length >= 2 ? { angulos } : undefined
}

/**
 * Cortar a otra toma en el segundo `t` (como apretar 1, 2, 3… en el monitor multicámara de Premiere): desde ahí, el
 * clip muestra la toma `n` en el mismo momento de la escena, hasta su final. Si `t` está en el principio del clip,
 * cambia el clip entero.
 */
export function cambiarAngulo(tl: Timeline, t: number, n: number, duracionDe: (fuente: FuenteId) => number): Timeline {
  const mc = tl.multicam
  const destino = mc?.angulos[n]
  const u = ubicar(tl, t)
  if (!mc || !destino || !u || u.clip.rampa) return tl
  const origen = mc.angulos.find((a) => a.fuente === u.clip.fuente)
  if (!origen || origen.fuente === destino.fuente) return tl
  const enEscena = u.tFuente - origen.desfase
  const alInicio = t - u.inicio < 1 / 30
  const base = alInicio ? tl : dividir(tl, t)
  const indice = alInicio ? u.indice : u.indice + 1
  const pieza = base.clips[indice]
  if (!pieza || (!alInicio && base === tl)) return tl
  const largoFuente = pieza.salida - pieza.entrada
  // El mismo momento de la escena en la otra toma: desde el principio del clip, o desde el cabezal.
  const desde = (alInicio ? u.clip.entrada : enEscena + origen.desfase) - origen.desfase + destino.desfase
  const tope = duracionDe(destino.fuente)
  const e = pinza(desde, 0, Math.max(0, tope - DURACION_MINIMA))
  const s = Math.min(tope, e + largoFuente)
  if (s - e < DURACION_MINIMA) return tl
  const clips = [...base.clips]
  clips[indice] = { ...pieza, fuente: destino.fuente, entrada: e, salida: s }
  return conClips(base, clips)
}

/** El número de toma (0, 1, 2…) que se ve en el segundo `t`, o -1. */
export function anguloEn(tl: Timeline, t: number): number {
  const u = ubicar(tl, t)
  return u && tl.multicam ? tl.multicam.angulos.findIndex((a) => a.fuente === u.clip.fuente) : -1
}

export const COLORES_MARCADOR = {
  verde: '#5fd38a',
  rojo: '#ff6b6b',
  azul: '#5aa9ff',
  amarillo: '#f2c14e',
  morado: '#b48cff'
} as const
export type ColorMarcador = keyof typeof COLORES_MARCADOR

/** Una marca en la regla, como en Premiere (M): un segundo de la timeline con su nombre y color. */
export interface MarcadorTL {
  id: string
  t: number
  nombre?: string
  color?: ColorMarcador
}

export function normalizarMarcadores(entrada: unknown, total: number): MarcadorTL[] {
  const salida: MarcadorTL[] = []
  for (const m of Array.isArray(entrada) ? entrada : []) {
    if (!m || typeof m.t !== 'number' || !Number.isFinite(m.t)) continue
    const t = Math.round(pinza(m.t, 0, Math.max(0, total)) * 1000) / 1000
    salida.push({
      id: typeof m.id === 'string' && m.id ? m.id : nuevoId('marca'),
      t,
      ...(typeof m.nombre === 'string' && m.nombre.trim() ? { nombre: m.nombre.trim().slice(0, 80) } : {}),
      ...(typeof m.color === 'string' && m.color in COLORES_MARCADOR && m.color !== 'verde' ? { color: m.color as ColorMarcador } : {})
    })
  }
  return salida.sort((a, b) => a.t - b.t).slice(0, 500)
}

/** Pone una marca en `t` (si ya hay una a menos de un cuadro, la devuelve sin poner otra). */
export function ponerMarcador(tl: Timeline, t: number): { timeline: Timeline; id: string } {
  const cerca = tl.marcadores?.find((m) => Math.abs(m.t - t) < 1 / 60)
  if (cerca) return { timeline: tl, id: cerca.id }
  const id = nuevoId('marca')
  const marcadores = normalizarMarcadores([...(tl.marcadores ?? []), { id, t }], duracionTimeline(tl))
  return { timeline: { ...tl, marcadores }, id }
}

export function cambiarMarcador(tl: Timeline, id: string, cambio: Partial<Omit<MarcadorTL, 'id'>>): Timeline {
  if (!tl.marcadores?.some((m) => m.id === id)) return tl
  const marcadores = normalizarMarcadores(
    tl.marcadores.map((m) => (m.id === id ? { ...m, ...cambio } : m)),
    duracionTimeline(tl)
  )
  return { ...tl, marcadores }
}

export function borrarMarcador(tl: Timeline, id: string): Timeline {
  if (!tl.marcadores?.some((m) => m.id === id)) return tl
  const { marcadores: _m, ...resto } = tl
  const quedan = tl.marcadores.filter((m) => m.id !== id)
  return quedan.length ? { ...resto, marcadores: quedan } : resto
}
