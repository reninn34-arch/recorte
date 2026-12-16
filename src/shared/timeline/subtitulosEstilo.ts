import type { Timeline } from './documento'
import { COLOR_PINTADO, LIMITES_TAMANO, type PosicionTexto, type TextoTL } from './textos'

// ===== El estilo de los subtítulos animados, en los propios textos =====
//
// Los subtítulos animados se dibujan con una pieza de estilo (HyperFrames) que se renderiza aparte. Mientras ese
// render no está al día (se corrigió una frase, se cambió un color, o aún no se animó), el editor muestra los textos de
// subtítulo tal cual. Antes esos textos llevaban el estilo de siempre (blancos, abajo, con caja) y no el de la pieza:
// al editar, los subtítulos rosas y altos pasaban a verse blancos y bajos. Aquí el estilo elegido se copia a cada texto
// de subtítulo (su letra, colores, altura, tamaño y animación), para que el monitor y el MP4 los dibujen igual que la
// pieza aunque no haya render.

/** Los colores de la marca, para resolver «marca» y «marca2» de los valores de una pieza. */
export interface ColoresMarca {
  primary: string
  secondary: string
}

/** La marca de un proyecto nuevo sin marca guardada (la misma en el editor y en el video que arma el agente). */
export const MARCA_POR_DEFECTO: ColoresMarca = { primary: '#c9f26a', secondary: '#ff8a5c' }

type Valor = string | number | boolean
type Valores = Record<string, Valor>

/** Lo que trae cada estilo de subtítulos de Obsicut si no se cambia (los «defecto» de sus pieza.json). */
const DEFECTOS: Record<string, Valores> = {
  'subtitulos-pildora': { colorPildora: 'marca', colorTexto: '#ffffff', colorClave: '#ffe14d', mayusculas: true, y: 72, tamano: 100 },
  'subtitulos-palabra': { colorTexto: '#ffffff', colorClave: 'marca', porGrupo: 2, y: 62, tamano: 100 },
  'subtitulos-rotulo': { colorCaja: '#0a2540', colorTexto: '#ffffff', colorClave: 'marca', mayusculas: false, y: 76, tamano: 100 },
  'subtitulos-explicativo': { colorTexto: '#ffffff', colorCaja: '#2f80ed', conCaja: true, sombra: false, y: 0, tamano: 100 }
}

/** Si es uno de los estilos de subtítulos que trae Obsicut (su estilo se conoce entero). */
export const estiloDeObsicut = (pieza: string): boolean => Object.prototype.hasOwnProperty.call(DEFECTOS, pieza)

/**
 * El tamaño de la letra de cada pieza, en centésimas del lado corto del cuadro (horizontal, vertical), a tamaño 100.
 * El del editor es relativo a su rótulo (tamLetraRotulo: el 6,5 % o el 6 % del lado corto, al 93 %).
 */
const LETRA_PIEZA: Record<string, [number, number]> = {
  'subtitulos-pildora': [5.6, 6.4],
  'subtitulos-palabra': [9, 11],
  'subtitulos-rotulo': [5.2, 5.6],
  'subtitulos-explicativo': [6.85, 6.85]
}

/** Las claves del estilo de un texto que pone (o quita) el estilo de subtítulos. */
const CLAVES_ESTILO: (keyof TextoTL)[] = [
  'color',
  'caja',
  'sinCaja',
  'fuente',
  'tamano',
  'animacion',
  'pintado',
  'colorClave',
  'mayusculas',
  'contorno',
  'colorContorno',
  'sombra',
  'colorSombra',
  'brillo',
  'colorBrillo'
]

const esHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)

/** Un color de la pieza resuelto: «marca»/«marca2» toman los de la marca; si no es un color, ninguno. */
function color(v: Valor | undefined, marca: ColoresMarca): string | undefined {
  if (v === 'marca') return marca.primary.toLowerCase()
  if (v === 'marca2') return marca.secondary.toLowerCase()
  return esHex(v) ? v.toLowerCase() : undefined
}

const numero = (v: Valor | undefined, defecto: number): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  return Number.isFinite(n) ? n : defecto
}
const si = (v: Valor | undefined): boolean => v === true || v === 'true'
const redondo = (n: number): number => Math.round(n * 1000) / 1000
const posicionDe = (y: number): PosicionTexto => (y < 0.35 ? 'arriba' : y < 0.65 ? 'centro' : 'abajo')

/** El tamaño del editor (relativo a su rótulo) de una letra de `vmin` centésimas del lado corto. */
function tamanoEditor(vmin: number, vertical: boolean): number {
  const rotulo = (vertical ? 6 : 6.5) * 0.93
  return redondo(Math.max(0.5, Math.min(2.5, vmin / rotulo)))
}

/**
 * El estilo de los textos de subtítulo que dibuja la pieza `pieza` con sus `valores`: lo mismo que se ve en su render
 * (letra, colores, caja, altura, tamaño y cómo entran las palabras). Las piezas que no son de Obsicut (las que crea el
 * agente) pasan lo que se entiende de sus valores de siempre (colorTexto, colorClave, colorCaja, mayusculas, y, tamano).
 * Devuelve null si no hay nada que pasar.
 */
export function estiloDeSubtitulosHF(pieza: string, valores: Valores, marca: ColoresMarca, vertical: boolean): Partial<TextoTL> | null {
  const nuestra = estiloDeObsicut(pieza)
  const v: Valores = { ...(nuestra ? DEFECTOS[pieza] : {}), ...valores }
  const letra = nuestra ? LETRA_PIEZA[pieza] : undefined
  const escala = Math.max(0.3, Math.min(2.5, numero(v.tamano, 100) / 100))
  // En las piezas de otros, un tamaño que se pide (aunque sea el de siempre) se pasa: así deshace uno de antes.
  const tamano = letra ? tamanoEditor((vertical ? letra[1] : letra[0]) * escala, vertical) : Math.abs(escala - 1) > 0.01 || 'tamano' in valores ? redondo(escala) : undefined
  // La altura: el centro de la frase en % desde arriba. El explicativo, sin ella (0), va arriba en vertical y en el
  // tercio de abajo en horizontal (como su pieza).
  const yCruda = numero(v.y, 0)
  const y = redondo(Math.max(0.05, Math.min(0.95, yCruda > 0 ? yCruda / 100 : pieza === 'subtitulos-explicativo' ? (vertical ? 330 / 1920 : 862 / 1080) : 0.78)))
  const sitio: Partial<TextoTL> = 'y' in v ? { posicion: posicionDe(y), x: 0.5, y } : {}
  const base: Partial<TextoTL> = {
    ...sitio,
    ...(color(v.colorTexto, marca) ? { color: color(v.colorTexto, marca) } : {}),
    ...(color(v.colorClave, marca) ? { colorClave: color(v.colorClave, marca) } : {}),
    ...(tamano !== undefined ? { tamano } : {})
  }
  switch (pieza) {
    case 'subtitulos-pildora':
      // Palabra a palabra con un salto; la que suena, sobre una píldora de su color.
      return { ...base, fuente: 'archivo-black', sinCaja: true, animacion: 'pildora', pintado: color(v.colorPildora, marca) ?? marca.primary.toLowerCase(), ...(si(v.mayusculas) ? { mayusculas: true } : {}) }
    case 'subtitulos-palabra':
      // Enormes, en mayúsculas, entrando de golpe.
      return { ...base, fuente: 'archivo-black', sinCaja: true, animacion: 'pop', mayusculas: true }
    case 'subtitulos-rotulo':
      // En un bloque de color, creciendo un poco al entrar.
      return { ...base, fuente: 'archivo-black', caja: color(v.colorCaja, marca) ?? '#0a2540', animacion: 'rotulo', ...(si(v.mayusculas) ? { mayusculas: true } : {}) }
    case 'subtitulos-explicativo':
      // Palabra a palabra, de borrosa a nítida; sin caja y, si se pide, con sombra para leerse sobre el video.
      return { ...base, sinCaja: true, animacion: 'palabras-desenfoque', ...(si(v.sombra) ? { sombra: 0.06 } : { contorno: 0 }) }
    default: {
      const caja = color(v.colorCaja, marca)
      // Lo que la pieza pide va aunque sea «no» (sin mayúsculas; con su caja, aunque antes fuera sin caja).
      const otro: Partial<TextoTL> = { ...base, ...(caja ? { caja, sinCaja: false } : {}), ...('mayusculas' in v ? { mayusculas: si(v.mayusculas) } : {}) }
      return Object.keys(otro).length ? otro : null
    }
  }
}

/** El texto de subtítulo con el estilo puesto (lo de antes del estilo se quita: el estilo nuevo manda entero). */
export function conEstiloDeSubtitulo(t: TextoTL, estilo: Partial<TextoTL>, cuales: (keyof TextoTL)[] = CLAVES_ESTILO, propioColor = false): TextoTL {
  const limpio = { ...t } as Record<string, unknown>
  for (const k of cuales) delete limpio[k]
  const r: TextoTL = { ...(limpio as unknown as TextoTL), ...estilo }
  // Con «cada frase con su color», la frase recupera el suyo; con el color de todas, el suyo se guarda para entonces.
  if (propioColor) {
    if (t.colorPropio) r.color = t.colorPropio
    delete r.colorPropio
  } else if (estilo.color !== undefined && !t.colorPropio) {
    // Sin color, la frase se ve blanca: ese blanco también es el suyo.
    const suyo = t.color ?? '#ffffff'
    if (suyo !== estilo.color) r.colorPropio = suyo
  }
  return r
}

/**
 * La timeline con el estilo de sus subtítulos animados copiado a todos los textos de subtítulo: así se ven como la
 * pieza en el monitor y en el MP4 aunque su render no esté al día. Sin subtítulos animados (o con una pieza de la que no
 * se entiende nada), la misma timeline.
 */
export function conEstiloDeSubtitulos(tl: Timeline, marca: ColoresMarca, vertical: boolean): Timeline {
  if (!tl.textos.some((t) => t.subtitulo)) return tl
  const e = estiloActivoDeSubtitulos(tl, marca, vertical)
  if (!e) return tl
  return { ...tl, textos: tl.textos.map((t) => (t.subtitulo ? conEstiloDeSubtitulo(t, e.estilo, e.cuales, e.propioColor) : t)) }
}

/**
 * El estilo que llevan ahora los subtítulos de la timeline (el de su pieza animada) y qué campos pisa, o null si no hay
 * pieza o no se entiende nada de ella. Sirve para dárselo también a una frase de subtítulo nueva.
 */
export function estiloActivoDeSubtitulos(tl: Timeline, marca: ColoresMarca, vertical: boolean): { estilo: Partial<TextoTL>; cuales: (keyof TextoTL)[]; propioColor: boolean } | null {
  const s = tl.subtitulosHF
  if (!s) return null
  const calculado = estiloDeSubtitulosHF(s.pieza, s.valores, marca, vertical)
  // Con «colorFrases» cada frase trae su propio color (el motor 3D los elige según el fondo): ese no se toca.
  const propioColor = si(s.valores.colorFrases)
  // Sin nada más que pasar, con colorFrases solo vuelve el color propio de cada frase.
  if (!calculado) return propioColor ? { estilo: {}, cuales: [], propioColor } : null
  const estilo: Partial<TextoTL> = { ...calculado }
  if (propioColor) delete estilo.color
  // El tamaño, dentro de lo que admite un texto (como lo deja cambiarTexto): así no salta al cambiarle otra cosa.
  if (typeof estilo.tamano === 'number') estilo.tamano = Math.round(Math.min(LIMITES_TAMANO[1], Math.max(LIMITES_TAMANO[0], estilo.tamano)) * 100) / 100
  // En las piezas de otros, solo lo que se entendió (lo demás del texto se queda como estaba).
  const cuales = (estiloDeObsicut(s.pieza) ? CLAVES_ESTILO : (Object.keys(estilo) as (keyof TextoTL)[])).filter(
    (k) => !(propioColor && k === 'color')
  )
  if (!Object.keys(estilo).length) return propioColor ? { estilo: {}, cuales: [], propioColor } : null
  return { estilo, cuales, propioColor }
}

/**
 * Lo que vale un campo de color de un texto tal como se dibuja: al guardar una frase se quitan los valores por defecto
 * (el blanco de la letra, el amarillo de la píldora, el negro del contorno y de la sombra), así que una frase sin el campo
 * se ve con ese color.
 */
const POR_DEFECTO: Partial<Record<keyof TextoTL, string>> = { color: '#ffffff', pintado: COLOR_PINTADO, colorContorno: '#000000', colorSombra: '#000000' }
function efectivo(t: Partial<TextoTL>, k: keyof TextoTL): unknown {
  const v = t[k] ?? POR_DEFECTO[k]
  return typeof v === 'string' ? v.toLowerCase() : v
}

/**
 * Al cambiar la marca del proyecto: lo del estilo de los subtítulos que sale de la marca (una píldora «marca», por
 * ejemplo) pasa a sus colores nuevos en las frases que aún lo tenían; lo que se cambió a mano en una frase se queda.
 */
export function conMarcaEnSubtitulos(tl: Timeline, antes: ColoresMarca, despues: ColoresMarca, vertical: boolean): Timeline {
  if (!tl.subtitulosHF || !tl.textos.some((t) => t.subtitulo)) return tl
  const a = estiloActivoDeSubtitulos(tl, antes, vertical)?.estilo ?? {}
  const b = estiloActivoDeSubtitulos(tl, despues, vertical)?.estilo ?? {}
  const cambian = (Object.keys(b) as (keyof TextoTL)[]).filter((k) => efectivo(a, k) !== efectivo(b, k))
  if (!cambian.length) return tl
  return {
    ...tl,
    textos: tl.textos.map((t) => {
      if (!t.subtitulo) return t
      const r = { ...t } as Record<string, unknown>
      for (const k of cambian) if (efectivo(t, k) === efectivo(a, k)) r[k] = b[k]
      return r as unknown as TextoTL
    })
  }
}

/** Lo que necesitan las operaciones del editor para copiar el estilo de los subtítulos: la marca y si es vertical. */
export function estiloDelProyecto(p: {
  brand?: { primary?: string; secondary?: string }
  source: { width: number; height: number }
}): { marca: ColoresMarca; vertical: boolean } {
  const primary = p.brand?.primary
  const secondary = p.brand?.secondary
  const marca = {
    primary: esHex(primary) ? primary : MARCA_POR_DEFECTO.primary,
    secondary: esHex(secondary) ? secondary : MARCA_POR_DEFECTO.secondary
  }
  return { marca, vertical: (p.source.height || 1920) > (p.source.width || 1080) }
}
