import type { TranscriptSegment } from '../types'
import { largo, pinza } from './base'
import { type AjustesClip, FUENTE_PRINCIPAL, MAX_FUNDIDO, type TransicionClip } from './clips'
import type { FiltrosTL, Timeline } from './documento'
import { ajustarClip } from './editar'
import { tramos } from './leer'
import { tramosMusica } from './musica'
import type { TextoTL } from './textos'

// ===== Efectos de clip: color, sepia, tono, negativo y desenfoque (iguales en el monitor y en el MP4) =====

/** Con desenfoque 1, cuánto se desenfoca el clip (fracción del ancho del cuadro). */
export const DESENFOQUE_CLIP = 0.03

/** Con separación RGB 1, cuánto se corren el rojo y el azul (fracción del ancho del cuadro, a cada lado). */
export const RGB_CLIP = 0.012
/** El resplandor: desde qué luz brilla (0 a 1), y lo que se abre su halo (sigma, fracción del ancho del cuadro). */
export const RESPLANDOR_UMBRAL = 0.55
export const RESPLANDOR_RADIO = 0.012

/**
 * Cuántos píxeles enteros se corren el rojo (a la izquierda) y el azul (a la derecha) con esa separación RGB, en un
 * cuadro de `ancho` píxeles. Enteros, como rgbashift de FFmpeg: el monitor y el motor corren lo mismo.
 */
export function pixelesRgb(rgb: number, ancho: number): number {
  return Math.round(Math.min(1, Math.max(0, rgb)) * RGB_CLIP * ancho)
}

/** El color y los efectos de un clip en neutro: lo que pone un look antes de aplicar lo suyo. */
export const COLOR_NEUTRO: AjustesClip = {
  brillo: 0,
  contraste: 1,
  saturacion: 1,
  desenfoque: 0,
  sepia: 0,
  tono: 0,
  invertir: 0,
  rgb: 0,
  resplandor: 0,
  exposicion: 0,
  altas: 0,
  sombras: 0,
  blancos: 0,
  negros: 0,
  temperatura: 0,
  tinte: 0
}

/**
 * La matriz de color (3×3, por filas) de la sepia y el giro de tono de un clip, en ese orden; null si no hay ninguno.
 * Son las mismas matrices de `sepia()` y `hue-rotate()` de CSS: el MP4 (colorchannelmixer) sale igual que el monitor.
 */
export function matrizColor(a: Pick<Required<AjustesClip>, 'sepia' | 'tono'>): number[] | null {
  if (a.sepia < 0.005 && Math.abs(a.tono) < 0.5) return null
  const k = 1 - Math.min(1, Math.max(0, a.sepia))
  const S = [0.393 + 0.607 * k, 0.769 - 0.769 * k, 0.189 - 0.189 * k, 0.349 - 0.349 * k, 0.686 + 0.314 * k, 0.168 - 0.168 * k, 0.272 - 0.272 * k, 0.534 - 0.534 * k, 0.131 + 0.869 * k]
  const r = (a.tono * Math.PI) / 180
  const c = Math.cos(r)
  const n = Math.sin(r)
  const H = [
    0.213 + c * 0.787 - n * 0.213, 0.715 - c * 0.715 - n * 0.715, 0.072 - c * 0.072 + n * 0.928,
    0.213 - c * 0.213 + n * 0.143, 0.715 + c * 0.285 + n * 0.14, 0.072 - c * 0.072 - n * 0.283,
    0.213 - c * 0.213 - n * 0.787, 0.715 - c * 0.715 + n * 0.715, 0.072 + c * 0.928 + n * 0.072
  ]
  // Primero la sepia, luego el tono: H · S.
  const M: number[] = []
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M.push(H[i * 3] * S[j] + H[i * 3 + 1] * S[3 + j] + H[i * 3 + 2] * S[6 + j])
  return M
}

/** El color y los efectos de un clip como filtro de CSS (sin el desenfoque, que depende del ancho). */
export function filtroColorCss(a: Required<AjustesClip>): string {
  const partes: string[] = []
  if (a.brillo !== 0 || a.contraste !== 1 || a.saturacion !== 1) partes.push(`brightness(${(1 + a.brillo * 1.5).toFixed(3)}) contrast(${a.contraste}) saturate(${a.saturacion})`)
  if (a.sepia >= 0.005) partes.push(`sepia(${a.sepia})`)
  if (Math.abs(a.tono) >= 0.5) partes.push(`hue-rotate(${a.tono}deg)`)
  if (a.invertir >= 0.5) partes.push('invert(1)')
  return partes.join(' ')
}

/** Un efecto listo para aplicar a un clip: un look de color o un efecto de video. */
export interface EfectoClip {
  id: string
  nombre: string
  para: string
  ajustes: AjustesClip
}

/** Looks de color: cambian el color del clip entero (sustituyen al look anterior). */
export const LOOKS: EfectoClip[] = [
  { id: 'natural', nombre: 'Natural', para: 'quitar el look: el color tal como viene', ajustes: {} },
  { id: 'cine', nombre: 'Cine', para: 'más contraste y menos color, como una película', ajustes: { contraste: 1.22, saturacion: 0.82, brillo: -0.03 } },
  { id: 'cine-verde', nombre: 'Cine verde', para: 'sombras profundas y un tinte verde en todo el plano', ajustes: { contraste: 1.14, sombras: -0.22, tinte: -0.24, saturacion: 1.08, altas: -0.12 } },
  { id: 'vivo', nombre: 'Vivo', para: 'colores fuertes para redes', ajustes: { saturacion: 1.5, contraste: 1.1 } },
  { id: 'apagado', nombre: 'Apagado', para: 'colores suaves, tono sobrio', ajustes: { saturacion: 0.55, contraste: 0.92, brillo: 0.02 } },
  { id: 'bn', nombre: 'Blanco y negro', para: 'archivo, recuerdo, dramatismo', ajustes: { saturacion: 0, contraste: 1.15 } },
  { id: 'bn-duro', nombre: 'B/N duro', para: 'blanco y negro de mucho contraste', ajustes: { saturacion: 0, contraste: 1.6, brillo: -0.04 } },
  { id: 'calido', nombre: 'Cálido', para: 'luz de atardecer, cercanía', ajustes: { sepia: 0.28, saturacion: 1.2 } },
  { id: 'frio', nombre: 'Frío', para: 'tecnología, noche, distancia', ajustes: { sepia: 0.3, tono: 170, saturacion: 0.9, contraste: 1.08 } },
  { id: 'vintage', nombre: 'Vintage', para: 'foto vieja desteñida', ajustes: { sepia: 0.55, contraste: 0.9, brillo: 0.04, saturacion: 0.9 } },
  { id: 'sepia', nombre: 'Sepia', para: 'documento antiguo', ajustes: { sepia: 1 } },
  { id: 'noche', nombre: 'Noche', para: 'oscuro y azulado', ajustes: { brillo: -0.16, contraste: 1.2, saturacion: 0.7, sepia: 0.35, tono: 175 } },
  { id: 'sueno', nombre: 'Sueño', para: 'un recuerdo, algo imaginado', ajustes: { desenfoque: 0.12, brillo: 0.08, saturacion: 1.25, contraste: 0.92 } }
]

/** Efectos de video: se suman a lo que el clip ya tiene. */
export const EFECTOS_VIDEO: EfectoClip[] = [
  { id: 'desenfoque', nombre: 'Desenfoque', para: 'un fondo para un texto, algo que no se debe ver nítido', ajustes: { desenfoque: 0.35 } },
  { id: 'desenfoque-fuerte', nombre: 'Desenfoque fuerte', para: 'tapar del todo lo que hay detrás', ajustes: { desenfoque: 0.9 } },
  { id: 'negativo', nombre: 'Negativo', para: 'un golpe visual, un flash en negativo', ajustes: { invertir: 1 } },
  { id: 'tono-90', nombre: 'Tono girado', para: 'colores cambiados, aire irreal', ajustes: { tono: 90 } },
  { id: 'tono-180', nombre: 'Tono opuesto', para: 'los colores contrarios', ajustes: { tono: 180 } },
  { id: 'oscurecer', nombre: 'Oscurecer', para: 'que un texto encima se lea mejor', ajustes: { brillo: -0.2 } },
  { id: 'aclarar', nombre: 'Aclarar', para: 'una imagen muy oscura', ajustes: { brillo: 0.15 } },
  { id: 'contraste', nombre: 'Más contraste', para: 'una imagen plana', ajustes: { contraste: 1.4 } }
]

/** Aplica un look a un clip (o a todos con `id` null): su color vuelve a neutro y toma el del look. */
export function aplicarLook(tl: Timeline, id: string | null, look: AjustesClip): Timeline {
  return ajustarClip(tl, id, { ...COLOR_NEUTRO, ...look })
}

/** Aspectos de película para todo el video: combinaciones de los filtros (grano, polvo, trama, viñeta, parpadeo). */
export const PELICULAS: { id: string; nombre: string; para: string; filtros: Required<FiltrosTL> }[] = [
  { id: 'limpio', nombre: 'Limpio', para: 'sin filtros', filtros: { grano: 0, polvo: 0, trama: 0, vineta: 0, parpadeo: 0 } },
  { id: 'documental', nombre: 'Documental', para: 'grano fino y bordes oscuros', filtros: { grano: 0.3, polvo: 0.15, trama: 0, vineta: 0.5, parpadeo: 0 } },
  { id: 'archivo', nombre: 'Archivo', para: 'película vieja con polvo y parpadeo', filtros: { grano: 0.5, polvo: 0.5, trama: 0, vineta: 0.6, parpadeo: 0.3 } },
  { id: 'revista', nombre: 'Revista', para: 'trama de puntos de imprenta', filtros: { grano: 0.1, polvo: 0, trama: 0.45, vineta: 0.2, parpadeo: 0 } },
  { id: 'proyector', nombre: 'Proyector', para: 'la luz que tiembla de un proyector', filtros: { grano: 0.35, polvo: 0.25, trama: 0, vineta: 0.45, parpadeo: 0.45 } },
  { id: 'vineta', nombre: 'Viñeta', para: 'solo los bordes oscuros', filtros: { grano: 0, polvo: 0, trama: 0, vineta: 0.6, parpadeo: 0 } }
]

/** Cámara en mano: cuánto se mueve (fracción del cuadro con temblor 1) y cuánto zoom de más le deja sitio. */
export const TEMBLOR_AMPLITUD = 0.007
export const TEMBLOR_ZOOM = 0.04
/**
 * El vaivén de la cámara en mano en el segundo `s` del clip, de -1 a 1 en cada eje: tres ondas lentas que no
 * se repiten a la vista. Igual en el monitor, el MP4 (las mismas ondas en FFmpeg) y el kit.
 */
export function vaiven(s: number): { x: number; y: number } {
  const P = 2 * Math.PI
  return {
    x: 0.6 * Math.sin(P * 0.53 * s) + 0.3 * Math.sin(P * 1.37 * s + 1.3) + 0.1 * Math.sin(P * 3.1 * s + 2.1),
    y: 0.6 * Math.sin(P * 0.41 * s + 0.7) + 0.3 * Math.sin(P * 1.13 * s + 2.4) + 0.1 * Math.sin(P * 2.7 * s + 0.4)
  }
}

/** Cuánto se desenfoca algo a la profundidad `p` con la profundidad de campo del clip (0 a 1). */
export function desenfoqueDeCampo(a: Required<AjustesClip>, p: number): number {
  return a.campo > 0 ? Math.min(1, a.campo * Math.abs(p - a.foco) * 1.5) : 0
}

/**
 * La cámara de un clip en un punto de su recorrido (0 al empezar, 1 al acabar): el zoom y el punto
 * hacia el que se acerca (cx, cy), con el paneo suave (empieza y acaba despacio). Igual en el MP4.
 */
export function camaraEn(a: Required<AjustesClip>, avance: number, segundos = 0): { z: number; cx: number; cy: number } {
  const q = Math.min(1, Math.max(0, avance))
  const e = 3 * q * q - 2 * q * q * q
  const z = zoomEn(a, q)
  // La cámara en mano mueve el encuadre una fracción fija del cuadro: en el punto de zoom, eso es más cuanto menos zoom.
  const v = a.temblor ? vaiven(segundos) : { x: 0, y: 0 }
  const k = a.temblor ? (TEMBLOR_AMPLITUD * a.temblor) / Math.max(1e-3, z - 1) : 0
  return { z, cx: Math.min(1, Math.max(0, a.cx + a.panx * e + k * v.x)), cy: Math.min(1, Math.max(0, a.cy + a.pany * e + k * v.y)) }
}

/** Cuánto zoom lleva el clip en un punto de su recorrido (0 al empezar, 1 al acabar). */
export function zoomEn(a: Required<AjustesClip>, avance: number): number {
  return Math.max(1, a.zoom * (1 + a.acercar * Math.min(1, Math.max(0, avance)))) * (1 + TEMBLOR_ZOOM * a.temblor)
}

/**
 * Pone o quita la transición de entrada de un clip (0 segundos la quita: corte seco). `tipo` cambia
 * cómo entra (barrido, zoom…); sin él, se queda el que tenía. Con `id` null, a todos menos el primero.
 */
export function fundirClip(tl: Timeline, id: string | null, segundos: number, tipo?: TransicionClip): Timeline {
  return {
    ...tl,
    clips: tl.clips.map((c, i) => {
      if ((id !== null && c.id !== id) || (id === null && i === 0)) return c
      const { fundido: _antes, transicion: tipoAntes, ...resto } = c
      const d = Math.round(pinza(segundos, 0, Math.min(MAX_FUNDIDO, largo(c) / 2)) * 100) / 100
      const t = tipo ?? tipoAntes
      return d >= 0.1 ? { ...resto, fundido: d, ...(t && t !== 'fundido' ? { transicion: t } : {}) } : resto
    })
  }
}

export function textosEn(tl: Timeline, t: number): TextoTL[] {
  return tl.textos.filter((x) => t >= x.inicio && t < x.inicio + x.duracion)
}

/** Bordes de todas las pistas, sin los del elemento que se está moviendo. */
export function puntosIman(tl: Timeline, excluirId?: string): number[] {
  const puntos = new Set<number>([0])
  for (const tr of tramos(tl)) {
    puntos.add(tr.inicio)
    puntos.add(tr.fin)
  }
  for (const lista of [tl.textos, tl.capas, tl.voces, tl.sonidos, tl.ajustesCapa, tramosMusica(tl)]) {
    for (const x of lista ?? []) {
      if (x.id === excluirId) continue
      puntos.add(x.inicio)
      puntos.add(x.inicio + x.duracion)
    }
  }
  return [...puntos]
}

/** Al desplazar una pieza se compara la distancia de ambos extremos sin alterar su duración. */
export function encajarBordes(inicio: number, duracion: number, puntos: readonly number[], tolerancia: number) {
  let distancia = tolerancia
  let destino = inicio
  let guia: number | null = null
  for (const p of puntos) {
    const principio = Math.abs(p - inicio)
    if (principio < distancia) {
      distancia = principio
      destino = guia = p
    }
    const fin = Math.abs(p - (inicio + duracion))
    if (duracion > 0 && p >= duracion && fin < distancia) {
      distancia = fin
      destino = p - duracion
      guia = p
    }
  }
  return { inicio: destino, guia }
}

/**
 * La transcripción vista desde la timeline: cada segmento que cae dentro de un clip,
 * recortado al clip y llevado a tiempo de timeline.
 */
export function vozEnTimeline(
  tl: Timeline,
  transcript: TranscriptSegment[] | undefined
): { id: string; inicio: number; fin: number; texto: string }[] {
  if (!transcript?.length) return []
  const salida: { id: string; inicio: number; fin: number; texto: string }[] = []
  for (const tr of tramos(tl)) {
    if (tr.clip.fuente !== FUENTE_PRINCIPAL) continue
    for (const seg of transcript) {
      if (seg.end <= tr.clip.entrada || seg.start >= tr.clip.salida) continue
      const palabras = seg.words.filter((w) => w.end > tr.clip.entrada && w.start < tr.clip.salida)
      const texto = (palabras.length ? palabras.map((w) => w.text).join(' ') : seg.text).trim()
      if (!texto) continue
      const inicio = tr.inicio + Math.max(seg.start, tr.clip.entrada) - tr.clip.entrada
      const fin = tr.inicio + Math.min(seg.end, tr.clip.salida) - tr.clip.entrada
      salida.push({ id: `${tr.clip.id}-${seg.id}`, inicio, fin, texto })
    }
  }
  return salida
}
