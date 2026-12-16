import { type CapaTL, pistaDeCapa } from './capas'
import type { Timeline } from './documento'
import { palabrasMarcadas, sinMarcas, tiemposPalabras } from './textos'

// ===== Subtítulos animados (HyperFrames) =====

/** Una frase de subtítulo para la pieza de estilo: el texto (con *resaltadas*), cuándo está y cuándo se dice cada palabra. */
export interface FraseSubtitulo {
  /** El texto tal cual (las palabras entre asteriscos van resaltadas). */
  t: string
  /** Desde y hasta, en segundos desde que empieza la capa. */
  a: number
  b: number
  /**
   * Las palabras (sin marcas), si va resaltada (k), si lleva la caja de selección (c), su ícono (i) y cuándo empieza
   * cada una (segundos desde que empieza la capa).
   */
  p: { w: string; k: boolean; c?: boolean; i?: string; a: number }[]
  /** El color de la letra de esta frase (solo con el valor `colorFrases` de la pieza: la de un capítulo claro). */
  col?: string
}

/** Los subtítulos de la timeline en orden, y el tramo que cubre la capa que los dibuja. */
export function frasesSubtitulos(tl: Timeline): { inicio: number; duracion: number; frases: FraseSubtitulo[] } {
  const subs = tl.textos.filter((t) => t.subtitulo && sinMarcas(t.texto).trim()).sort((a, b) => a.inicio - b.inicio)
  if (!subs.length) return { inicio: 0, duracion: 0, frases: [] }
  const inicio = Math.max(0, subs[0].inicio - 0.3)
  const fin = Math.max(...subs.map((t) => t.inicio + t.duracion))
  const r = (n: number) => Math.round(n * 1000) / 1000
  // Cada frase con su color, si la pieza lo pide (los motores 3D: letra oscura en los capítulos claros).
  const porFrase = tl.subtitulosHF?.valores?.colorFrases === true
  const frases = subs.map((t) => {
    const tiempos = tiemposPalabras(t)
    const palabras = palabrasMarcadas(t.texto).map((x) => ({ w: x.w, k: x.k, ...(x.c ? { c: true } : {}), ...(x.i ? { i: x.i } : {}) }))
    return {
      t: t.texto,
      a: r(t.inicio - inicio),
      b: r(t.inicio + t.duracion - inicio),
      p: palabras.map((x, k) => ({ ...x, a: r(t.inicio - inicio + (tiempos[k]?.inicio ?? 0)) })),
      ...(porFrase && t.color ? { col: t.color } : {})
    }
  })
  return { inicio: r(inicio), duracion: r(fin - inicio + 0.4), frases }
}

/** Un resumen corto de un texto (para saber si algo cambió). */
export function huellaTexto(texto: string): string {
  let a = 0x811c9dc5
  let b = 0x01000193
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193) >>> 0
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0')
}

/** Con qué se animan los subtítulos (la pieza, sus valores y las frases): si cambia, el render ya no vale. */
export function huellaSubtitulos(tl: Timeline): string {
  const s = tl.subtitulosHF
  if (!s) return ''
  const { inicio, duracion, frases } = frasesSubtitulos(tl)
  return huellaTexto(JSON.stringify({ pieza: s.pieza, valores: s.valores, inicio, duracion, frases }))
}

/** Los colores de una marca, resumidos: con qué marca se animaron los subtítulos (sus colores «marca»). */
export function huellaMarca(marca: { primary: string; secondary: string; logo?: string }): string {
  return huellaTexto(JSON.stringify([marca.primary, marca.secondary, marca.logo ?? '']))
}

/**
 * Si los subtítulos animados están puestos y al día con lo que dice el editor. Con `marca` (la del proyecto), un render
 * hecho con otra marca tampoco está al día: sus colores «marca» serían los de antes. Los renders de antes, sin marca
 * guardada, se dan por buenos.
 */
export function subtitulosAlDia(tl: Timeline, marca?: { primary: string; secondary: string; logo?: string }): boolean {
  const s = tl.subtitulosHF
  return !!(s && s.medio && s.huella && s.huella === huellaSubtitulos(tl) && (!marca || !s.marca || s.marca === huellaMarca(marca)))
}

/** El id de la capa que dibuja los subtítulos animados (no se edita: se rehace). */
export const CAPA_SUBTITULOS = 'subtitulos-animados'

/**
 * Con los subtítulos animados al día, los textos de subtítulo dejan su sitio a la capa del render (encima de todo).
 * Si no están al día, se ven como texto normal hasta que se vuelvan a animar.
 */
export function conSubtitulosAnimados(tl: Timeline, marca?: { primary: string; secondary: string; logo?: string }): Timeline {
  const s = tl.subtitulosHF
  if (!s || !s.medio || !subtitulosAlDia(tl, marca)) return tl
  const capa: CapaTL = {
    id: CAPA_SUBTITULOS,
    fuente: s.medio,
    inicio: s.inicio ?? 0,
    duracion: s.duracion ?? 1,
    x: 0.5,
    y: 0.5,
    ancho: 1,
    desde: 0,
    // Encima de todo: una pista más arriba que la más alta que use el usuario (como mínimo, la 3).
    pista: (tl.capas ?? []).reduce((m, c) => Math.max(m, pistaDeCapa(c)), 3) + 1
  }
  // Con la pista de textos oculta, tampoco se ven.
  const oculta = tl.pistas?.texto?.oculta
  return { ...tl, textos: tl.textos.filter((t) => !t.subtitulo), capas: oculta ? tl.capas : [...(tl.capas ?? []), capa] }
}
