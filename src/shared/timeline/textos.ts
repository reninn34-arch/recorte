import { pinza } from './base'
import { LIMITE_PISTAS } from './limites'
import { LETRAS_LIBRES } from './fuentesLibres'
import { DURACIONES_ANIMACION } from './capas'
import { normalizarClavesTexto, PARAMETROS_CLAVE_TEXTO, type ClavesTexto } from './claves'
import type { Timeline } from './documento'
import { cambiarTexto } from './editar'

export type PosicionTexto = 'arriba' | 'centro' | 'abajo'

/** La pista de texto más alta que se admite (sin límite práctico; para encimar rótulos que se pisan en el tiempo). */
export const PISTAS_TEXTO = LIMITE_PISTAS

export interface TextoTL {
  id: string
  /** En qué pista de texto va (1 en adelante), solo para ordenarlos en la línea de tiempo; sin ella, la 1. */
  pista?: number
  /** Segundo de la timeline donde aparece. */
  inicio: number
  duracion: number
  texto: string
  posicion: PosicionTexto
  /** Tamaño relativo al normal: 0.5 (la mitad) a 2.5; sin él, 1. */
  tamano?: number
  /** Color de la letra (`#rrggbb`); sin él, blanco. */
  color?: string
  /** Sin la caja oscura de detrás: solo la letra con su borde. */
  sinCaja?: boolean
  /** El color de la caja (`#rrggbb`); sin él, negra semitransparente. */
  caja?: string
  /** Fondo del título. Las longitudes en em acompañan a la letra al escalarla. */
  placa?: { color2?: string; angulo?: number; opacidad?: number; radio?: number; margenX?: number; margenY?: number; borde?: number; colorBorde?: string; peso?: number; halo?: number }
  /**
   * Posición libre: el centro del rótulo en fracción del cuadro (0 izquierda/arriba, 1 derecha/abajo).
   * Con ella manda sobre `posicion`; sin ella, va arriba, al centro o abajo.
   */
  x?: number
  y?: number
  /** La letra (una clave de FUENTES_TEXTO o el id de una letra propia del proyecto, `letras`); sin ella, la normal. */
  fuente?: string
  /** Cómo aparece: palabra a palabra, letra a letra (máquina), con rebote (pop), subiendo o pintando cada palabra. Sin ella, de golpe. */
  animacion?: AnimacionTexto
  /** Duración personalizada del rebote o la ola, en segundos. */
  durEntrada?: number
  relojEfectos?: { pasado: number; duracion: number }
  confeti?: number
  durConfeti?: number
  barrido?: number
  inicioBarrido?: number
  durBarrido?: number
  /** Cómo se mueve mientras está (late, se balancea…), una y otra vez. Sin él, quieto. */
  bucle?: BucleTexto
  /** Sin caja: un brillo alrededor de la letra (lo lejos que llega, en fracción del tamaño de la letra) y su color. */
  brillo?: number
  colorBrillo?: string
  /** El color con que se pintan las palabras en «pintar», o el de la píldora en «pildora» (`#rrggbb`); sin él, amarillo. */
  pintado?: string
  /** El color de las palabras resaltadas (las que van entre asteriscos: «No es *timidez*»); sin él, amarillo. */
  colorClave?: string
  /** Segunda familia integrada para las palabras entre asteriscos. */
  fuenteClave?: string
  alturaOla?: number
  densidadPuntos?: number
  desenfoqueOla?: number
  /**
   * Cuándo se dice cada palabra: segundos desde que empieza el rótulo (uno por palabra). Con ellos, «palabra a
   * palabra» y «pintar» van al ritmo de la voz; sin ellos (o si se cambió el texto), las palabras se reparten.
   */
  tiempos?: number[]
  /** Un subtítulo hecho desde la voz (se rehacen todos juntos con otro estilo). */
  subtitulo?: boolean
  /** Va DETRÁS de lo que hay encima del video (de la persona recortada, sobre todo): el título por detrás de la cabeza. */
  detras?: boolean
  /** El color propio de una frase de subtítulo mientras lleva el color de todas (lo recupera con «cada frase con su color»). */
  colorPropio?: string
  /**
   * Sin caja: el grosor del contorno de la letra, en fracción de su tamaño (0 a LIMITE_TRAZO). Con él o con `sombra`, la
   * letra deja el halo negro de siempre y lleva solo esto (0 = sin contorno).
   */
  contorno?: number
  /** El color del contorno (`#rrggbb`); sin él, negro. */
  colorContorno?: string
  /** Sin caja: lo que se separa la sombra de la letra (abajo a la derecha), en fracción de su tamaño (0 a LIMITE_TRAZO). */
  sombra?: number
  /** El color de la sombra (`#rrggbb`); sin él, negro. */
  colorSombra?: string
  /**
   * Las líneas a la izquierda o a la derecha (sin ella, centradas). Solo con posición libre: `x` es entonces el borde
   * izquierdo (o derecho) del texto, como el punto de anclaje de Premiere.
   */
  alineacion?: AlineacionTexto
  /** El espacio de más entre letras, en fracción del tamaño (−0,1 a 0,5); sin él, 0. */
  espaciado?: number
  /** La altura de cada línea, en veces el tamaño de la letra (0,7 a 2,5); sin ella, INTERLINEADO_TEXTO. */
  interlineado?: number
  /** Todo en mayúsculas (el texto se guarda como se escribió). */
  mayusculas?: boolean
  /** 0 (invisible) a 1; sin ella, 1. */
  opacidad?: number
  /** Giro en grados, a favor del reloj (−180 a 180). Solo con posición libre: gira sobre su punto de anclaje. */
  giro?: number
  /** Cómo se va al terminar; sin ella, de golpe. */
  salida?: SalidaTexto
  /** Lo que dura su salida (0,1 a 2 s); sin ella, SALIDA_TEXTO_S. */
  durSalida?: number
  /** No se ve (ni en el monitor ni en el MP4), sin borrarlo. */
  oculto?: boolean
  /** No se mueve ni se cambia en la línea de tiempo ni en el monitor (se puede elegir y desbloquear). */
  bloqueado?: boolean
  /**
   * Fotogramas clave: el sitio (x, y), el tamaño, el giro o la opacidad en ciertos segundos desde que aparece. Mandan
   * sobre los fijos. Con claves de sitio o de giro, el texto tiene sitio propio.
   */
  claves?: ClavesTexto
  /**
   * Interno (no se guarda): los segundos que se le cortaron al final al sacar un trozo de la timeline (un cuadro, la
   * vista previa, exportar entre la entrada y la salida). Su salida sigue donde iba: después de lo que se ve.
   */
  cola?: number
}

export type AlineacionTexto = 'izquierda' | 'derecha'
/** Lo más grueso que puede ser el contorno o lo más lejos la sombra (en fracción del tamaño de la letra). */
export const LIMITE_TRAZO = 0.25
/** Lo más lejos que llega el brillo de un rótulo (en fracción del tamaño de la letra). */
export const LIMITE_BRILLO = 0.5
/** El color del brillo si no se elige (un amarillo cálido). */
export const COLOR_BRILLO = '#ffd23f'
/** La eme de la letra en el monitor es el 93 % del tamaño del rótulo del MP4 (ver `letra` en el monitor): el contorno, la sombra y el espaciado se miden con ella. */
export const EME_ROTULO = 0.93
/** El interlineado de siempre (el line-height del rótulo en el monitor). */
export const INTERLINEADO_TEXTO = 1.2

/**
 * El contorno y la sombra de un rótulo sin caja, si se eligieron (si no, null: lleva el halo de siempre). Con caja no
 * hay: en el MP4 el borde de una letra con caja es la caja.
 */
export function trazoTexto(t: Pick<TextoTL, 'sinCaja' | 'contorno' | 'sombra' | 'colorContorno' | 'colorSombra'>): { contorno: number; sombra: number; colorContorno: string; colorSombra: string } | null {
  if (!t.sinCaja || (t.contorno === undefined && t.sombra === undefined)) return null
  return { contorno: t.contorno ?? 0, sombra: t.sombra ?? 0, colorContorno: t.colorContorno ?? '#000000', colorSombra: t.colorSombra ?? '#000000' }
}

/** El texto como se ve (en mayúsculas si lo pide), lo mismo en el monitor y en el MP4. */
export const textoVisible = (t: Pick<TextoTL, 'texto' | 'mayusculas'>): string => {
  const texto = sinMarcasSubtitulo(t.texto)
  return t.mayusculas ? texto.toLocaleUpperCase('es') : texto
}

/**
 * Las marcas de los subtítulos «Explicativo» (como en los explicativos de Sloth): `[palabra]` lleva la caja de
 * selección y `{Icono}palabra` un ícono delante. Fuera de ese estilo no se ven: se quitan y queda la palabra.
 */
export const sinMarcasSubtitulo = (texto: string): string => texto.replace(/\{[A-Za-z][\w-]*\}/g, '').replace(/\[([^\]]*)\]/g, '$1')

/**
 * Las palabras de un subtítulo con sus marcas: `*negrita*` (una o varias palabras), `[caja]` y `{Icono}palabra`.
 * `marcada` dice si la frase trae alguna marca (así el estilo sabe si decide solo qué resaltar).
 */
export function palabrasMarcadas(texto: string): { w: string; k: boolean; c: boolean; i?: string }[] {
  const res: { w: string; k: boolean; c: boolean; i?: string }[] = []
  let negrita = false, caja = false
  for (const crudo of texto.split(/\s+/).filter(Boolean)) {
    let x = crudo, icono: string | undefined
    const m = /\{([A-Za-z][\w-]*)\}/.exec(x)
    if (m) { icono = m[1]; x = x.replace(m[0], '') }
    let k = negrita, c = caja
    // las marcas pueden abrir y cerrar en la misma palabra (*así*, [así]) o abarcar varias
    for (const ch of x) {
      if (ch === '*') { negrita = !negrita; k = k || negrita }
      else if (ch === '[') { caja = true; c = true }
      else if (ch === ']') caja = false
    }
    if (/\*/.test(x) && !k) k = true
    const w = x.replace(/[*[\]]/g, '')
    if (w) res.push({ w, k, c, ...(icono ? { i: icono } : {}) })
  }
  return res
}

export type AnimacionTexto =
  | 'palabras'
  | 'maquina'
  | 'cascada'
  | 'ola'
  | 'trama'
  | 'pop'
  | 'subir'
  | 'pintar'
  | 'pildora'
  | 'rotulo'
  | 'desenfoque'
  | 'palabras-desenfoque'
  | 'zoom'
  | 'izquierda'
  | 'derecha'
  | 'juntar'
export const ANIMACIONES_TEXTO: { id: AnimacionTexto; nombre: string }[] = [
  { id: 'rotulo', nombre: 'Rótulo (aparece y crece un poco)' },
  { id: 'palabras', nombre: 'Palabra a palabra' },
  { id: 'palabras-desenfoque', nombre: 'Palabra a palabra, de borrosa a nítida' },
  { id: 'desenfoque', nombre: 'De borroso a nítido' },
  { id: 'pintar', nombre: 'Pintar palabras' },
  { id: 'pildora', nombre: 'Palabra a palabra, la que suena sobre una píldora' },
  { id: 'maquina', nombre: 'Letra a letra' },
  { id: 'cascada', nombre: 'Letras con rebote' },
  { id: 'ola', nombre: 'Ola de letras' },
  { id: 'trama', nombre: 'Trama de puntos' },
  { id: 'pop', nombre: 'Con rebote' },
  { id: 'subir', nombre: 'Subiendo' },
  { id: 'zoom', nombre: 'Desde grande' },
  { id: 'izquierda', nombre: 'Desde la izquierda' },
  { id: 'derecha', nombre: 'Desde la derecha' },
  { id: 'juntar', nombre: 'Letras que se juntan' }
]

/**
 * «Letras que se juntan»: el rótulo aparece con las letras muy separadas (JUNTAR_EM de más entre letra y letra) y se
 * juntan hasta su espaciado en JUNTAR_S, rápido al principio y suave al final (el \t de libass con aceleración 0,5).
 */
export const JUNTAR_EM = 0.8
export const JUNTAR_S = 0.5
/** El espacio de más entre letras (en em) `dt` segundos después de aparecer: lo mismo en el monitor y en el MP4. */
export const juntarExtra = (dt: number): number => JUNTAR_EM * (1 - Math.sqrt(Math.min(1, Math.max(0, dt) / JUNTAR_S)))

/** Lo que dura la entrada de un rótulo que se anima entero (pop, subir…), en segundos; 0 si no se anima entero. */
export function durEntradaTexto(a: AnimacionTexto | undefined): number {
  switch (a) {
    case 'pop':
      return 0.24
    case 'rotulo':
      return 0.2
    case 'zoom':
      return 0.3
    case 'trama':
      return 0.9
    case 'ola':
      return 1.2
    case 'juntar':
      return JUNTAR_S
    case 'subir':
    case 'desenfoque':
    case 'izquierda':
    case 'derecha':
      return 0.35
    default:
      return 0
  }
}

/** Cómo se mueve un rótulo mientras está (después de entrar y antes de irse), una y otra vez. Sin ella, quieto. */
export type BucleTexto = 'latido' | 'respirar' | 'balanceo' | 'temblor'
/**
 * Los bucles: cada uno va y vuelve entre dos estados (`a` y `b`), medio `periodo` cada tramo, y al final vuelve a su
 * tamaño y giro de siempre. `escala` multiplica el tamaño; `giro`, en grados, se suma al del rótulo. Lo mismo dibujan el
 * monitor (bucleTexto) y el MP4 (\t de libass, tramo a tramo).
 */
export const BUCLES_TEXTO: { id: BucleTexto; nombre: string; periodo: number; a: { escala: number; giro: number }; b: { escala: number; giro: number } }[] = [
  { id: 'latido', nombre: 'Latido', periodo: 0.8, a: { escala: 1.08, giro: 0 }, b: { escala: 1, giro: 0 } },
  { id: 'respirar', nombre: 'Respira', periodo: 2, a: { escala: 1.04, giro: 0 }, b: { escala: 1, giro: 0 } },
  { id: 'balanceo', nombre: 'Balanceo', periodo: 1.4, a: { escala: 1, giro: 4 }, b: { escala: 1, giro: -4 } },
  { id: 'temblor', nombre: 'Temblor', periodo: 0.16, a: { escala: 1, giro: 1.5 }, b: { escala: 1, giro: -1.5 } }
]

/**
 * Los tramos del bucle de un rótulo, en segundos desde que aparece: de `desde` a `hasta` va al estado `a` o `b`
 * (alternando) y el último vuelve al de siempre. Empieza al terminar de entrar y termina antes de irse.
 */
export function tramosBucle(t: Pick<TextoTL, 'bucle' | 'animacion' | 'durEntrada' | 'salida' | 'durSalida' | 'duracion' | 'cola'>): { desde: number; hasta: number; escala: number; giro: number }[] {
  const b = BUCLES_TEXTO.find((x) => x.id === t.bucle)
  if (!b) return []
  const ini = t.durEntrada ?? durEntradaTexto(t.animacion)
  const fin = t.duracion + (t.cola ?? 0) - durSalidaTexto(t)
  const medio = b.periodo / 2
  const n = Math.floor((fin - ini) / medio) - 1
  if (n < 1) return []
  const tramos: { desde: number; hasta: number; escala: number; giro: number }[] = []
  for (let i = 0; i < Math.min(n, 400); i++) {
    const e = i % 2 === 0 ? b.a : b.b
    tramos.push({ desde: ini + i * medio, hasta: ini + (i + 1) * medio, escala: e.escala, giro: e.giro })
  }
  const ultimo = tramos[tramos.length - 1].hasta
  tramos.push({ desde: ultimo, hasta: ultimo + medio, escala: 1, giro: 0 })
  return tramos
}

/** Cómo está el bucle de un rótulo `dt` segundos después de aparecer: su escala y lo que se gira de más. */
export function bucleTexto(t: Pick<TextoTL, 'bucle' | 'animacion' | 'durEntrada' | 'salida' | 'durSalida' | 'duracion' | 'cola'>, dt: number): { escala: number; giro: number } {
  const tramos = tramosBucle(t)
  let previo = { escala: 1, giro: 0 }
  for (const x of tramos) {
    if (dt < x.desde) break
    if (dt < x.hasta) {
      const p = (dt - x.desde) / (x.hasta - x.desde)
      return { escala: previo.escala + (x.escala - previo.escala) * p, giro: previo.giro + (x.giro - previo.giro) * p }
    }
    previo = { escala: x.escala, giro: x.giro }
  }
  return { escala: 1, giro: 0 }
}

/**
 * Si la letra de un rótulo es oscura (tinta sobre un papel, un cartel claro). Sin caja, la letra clara lleva un halo
 * negro para leerse sobre cualquier video; a la oscura ese halo la emborrona: va limpia, en el monitor y en el MP4.
 */
export function letraOscura(t: Pick<TextoTL, 'color'>): boolean {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(t.color ?? '')
  if (!m) return false
  const [r, g, b] = [m[1], m[2], m[3]].map((x) => parseInt(x, 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.35
}

/**
 * Las que siguen la voz palabra a palabra mientras el rótulo está (pintar, píldora): la palabra que suena cambia, así
 * que van al ritmo de sus `tiempos` o repartidas en lo que dura (no con el paso corto de «palabra a palabra»).
 */
export const conPalabraQueSuena = (a: AnimacionTexto | undefined): boolean => a === 'pintar' || a === 'pildora'

/** Las animaciones que sacan las palabras una a una, al ritmo de la voz si se sabe (con sus `tiempos`). */
export const porPalabras = (a: AnimacionTexto | undefined): boolean => a === 'palabras' || a === 'palabras-desenfoque'

/** Cómo se va un rótulo al terminar: fundiéndose, encogiéndose o desenfocándose. Sin ella, de golpe. */
export type SalidaTexto = 'fundido' | 'encoger' | 'desenfoque' | 'agrandar'
export const SALIDAS_TEXTO: { id: SalidaTexto; nombre: string }[] = [
  { id: 'fundido', nombre: 'Se funde' },
  { id: 'encoger', nombre: 'Se encoge' },
  { id: 'desenfoque', nombre: 'Se desenfoca' },
  { id: 'agrandar', nombre: 'Se agranda' }
]
/** Lo que dura la salida de un rótulo si no se dice (segundos). */
export const SALIDA_TEXTO_S = 0.3
/** Lo más borroso que llega a estar un rótulo al entrar o salir desenfocado, en fracción del tamaño de su letra. */
export const DESENFOQUE_TEXTO = 0.3
/** Lo que dura la salida de un rótulo: la suya, sin pasar de la mitad de lo que dura el rótulo. */
export function durSalidaTexto(t: Pick<TextoTL, 'salida' | 'durSalida'>): number {
  return t.salida ? (t.durSalida ?? SALIDA_TEXTO_S) : 0
}
/**
 * Cómo está un rótulo al irse, `dt` segundos desde que empezó: su opacidad, su escala y su desenfoque (en fracción
 * del tamaño de la letra). Lo mismo dibuja el MP4 (\fad, \fscx y \blur al final).
 */
export function salidaTexto(t: Pick<TextoTL, 'salida' | 'durSalida' | 'duracion' | 'cola'>, dt: number): { opacidad: number; escala: number; desenfoque: number } {
  const d = durSalidaTexto(t)
  if (!d) return { opacidad: 1, escala: 1, desenfoque: 0 }
  // De 0 (empieza a irse) a 1 (se fue).
  const p = Math.min(1, Math.max(0, 1 - (t.duracion + (t.cola ?? 0) - dt) / d))
  return {
    opacidad: 1 - p,
    escala: t.salida === 'encoger' ? 1 - 0.6 * p : t.salida === 'agrandar' ? 1 + 0.4 * p : 1,
    desenfoque: t.salida === 'desenfoque' ? DESENFOQUE_TEXTO * p : 0
  }
}

/** Segundos entre palabra y palabra (o letra y letra) de un rótulo animado: lo mismo en el monitor y en el MP4. */
export function pasoAnimacion(t: Pick<TextoTL, 'texto' | 'animacion'>): number {
  if (porPalabras(t.animacion)) return Math.min(0.22, 1.4 / Math.max(1, t.texto.split(/\s+/).filter(Boolean).length))
  if (t.animacion === 'maquina') return Math.min(0.045, 1.6 / Math.max(1, t.texto.replace(/\s/g, '').length))
  return 0
}

/** Lo que dura una palabra (o una letra) en aparecer. */
export const APARECER_S = 0.15

export const COLOR_PINTADO = '#ffe14d'

/** El texto sin las marcas de resaltado (los asteriscos de «No es *timidez*»). */
export const sinMarcas = (texto: string): string => sinMarcasSubtitulo(texto).replace(/\*/g, '')

/** Los trozos de un texto: los que van entre asteriscos son palabras resaltadas (en su color). */
export function partesClave(texto: string): { texto: string; clave: boolean }[] {
  const partes: { texto: string; clave: boolean }[] = []
  let clave = false
  for (const trozo of sinMarcasSubtitulo(texto).split('*')) {
    if (trozo) partes.push({ texto: trozo, clave })
    clave = !clave
  }
  return partes
}

/** Las palabras de un rótulo (como se trocean para animarlo). */
export const palabrasDe = (texto: string): string[] => sinMarcas(texto).split(/\s+/).filter(Boolean)

/**
 * Cuándo empieza cada palabra (segundos desde el inicio del rótulo) y cuánto dura. Con `tiempos` (de la voz), los de
 * verdad; sin ellos, «palabra a palabra» con su paso de siempre y «pintar» repartiendo las palabras en lo que dura.
 */
export function tiemposPalabras(t: Pick<TextoTL, 'texto' | 'animacion' | 'tiempos' | 'duracion'>): { inicio: number; dura: number }[] {
  const n = palabrasDe(t.texto).length
  if (!n) return []
  let inicios: number[]
  // Negativos: palabras que ya se dijeron antes de que empiece este trozo (un cuadro suelto a mitad de la frase).
  if (t.tiempos && t.tiempos.length === n) inicios = t.tiempos.map((x) => Math.min(x, t.duracion))
  else if (porPalabras(t.animacion)) {
    const paso = pasoAnimacion(t)
    inicios = Array.from({ length: n }, (_, k) => k * paso)
  } else {
    // Repartidas en el 85 % de lo que dura (la última se queda pintada un momento), a lo más 0,5 s cada una.
    const paso = Math.min(0.5, (t.duracion * 0.85) / n)
    inicios = Array.from({ length: n }, (_, k) => k * paso)
  }
  return inicios.map((a, k) => {
    const siguiente = k + 1 < n ? inicios[k + 1] : Math.min(t.duracion, a + Math.max(0.25, t.duracion * 0.85 - a))
    return { inicio: a, dura: Math.max(0.05, Math.min(siguiente, t.duracion) - a) }
  })
}

/** Normaliza los tiempos de las palabras: uno por palabra, en orden y dentro del rótulo. Si no cuadran, ninguno. */
export function normalizarTiempos(tiempos: unknown, texto: string, duracion: number): number[] | undefined {
  if (!Array.isArray(tiempos)) return undefined
  const n = palabrasDe(texto).length
  if (!n || tiempos.length !== n || !tiempos.every((x) => typeof x === 'number' && Number.isFinite(x))) return undefined
  let previo = -600
  return (tiempos as number[]).map((x) => (previo = Math.round(Math.max(previo, Math.min(duracion, Math.max(-600, x))) * 1000) / 1000))
}

/**
 * Las letras de los rótulos. Las de siempre son fuentes que trae Windows (y Playfair y Anton, incluidas): el monitor (CSS) y el render
 * (libass) usan la misma, así lo que se ve es lo que se exporta.
 */
export const FUENTES_TEXTO: Record<string, { nombre: string; familia: string; negrita: boolean; cursiva?: boolean; linea: number; categoria?: string }> = {
  normal: { nombre: 'Normal', familia: 'Arial', negrita: true, linea: 1.117 },
  fina: { nombre: 'Fina', familia: 'Segoe UI', negrita: false, linea: 1.33 },
  ligera: { nombre: 'Ligera', familia: 'Segoe UI Light', negrita: false, linea: 1.33 },
  gruesa: { nombre: 'Gruesa', familia: 'Arial Black', negrita: false, linea: 1.41 },
  negra: { nombre: 'Negra', familia: 'Segoe UI Black', negrita: false, linea: 1.33 },
  impacto: { nombre: 'Impacto', familia: 'Impact', negrita: false, linea: 1.22 },
  elegante: { nombre: 'Elegante', familia: 'Playfair Display', negrita: true, linea: 1.41 },
  cursiva: { nombre: 'Cursiva', familia: 'Playfair Display', negrita: true, cursiva: true, linea: 1.41 },
  titular: { nombre: 'Titular', familia: 'Anton', negrita: false, linea: 1.733 },
  maquina: { nombre: 'Máquina', familia: 'Courier New', negrita: true, linea: 1.133 },
  // Las letras libres que trae Obsicut (Google Fonts, OFL), a la altura de las de CapCut: titulares, manuscritas, divertidas, elegantes.
  ...Object.fromEntries(LETRAS_LIBRES.map((l) => [l.id, { nombre: l.nombre, familia: l.familia, negrita: l.negrita, linea: l.linea, categoria: l.categoria }]))
}

/**
 * Cuánto más grande va el tamaño del MP4 con esta letra para que se vea igual que en el monitor. El MP4 (libass) toma
 * el tamaño como la altura de línea de la letra (de su parte más alta a la más baja, «linea» en ems) y el monitor como
 * su eme; el tamaño de los rótulos está medido con Arial (1,117). Con Anton (1,733) el MP4 la dejaba a un 65 %.
 */
export function escalaLetraAss(fuente: string | undefined, letras?: LetraTL[]): number {
  const f = letraDe(fuente, letras)
  return f ? f.linea / FUENTES_TEXTO.normal.linea : 1
}

/**
 * Una letra propia del proyecto: un .ttf u .otf (la de una marca, la que trae el agente) copiado a `fuentes/` del
 * proyecto. El monitor la carga con @font-face y el MP4 (libass) la busca por su nombre en esa carpeta.
 */
export interface LetraTL {
  /** `letra-` y la huella del archivo. */
  id: string
  /** Cómo se ve en la lista de letras. */
  nombre: string
  /** Su nombre completo dentro del archivo (con él la encuentra libass). */
  familia: string
  /** Dentro de la carpeta del proyecto (`fuentes/…`). */
  archivo: string
  /** Su alto de línea en emes (como lo mide libass): para que salga del mismo tamaño que en el monitor. */
  linea: number
  cursiva?: boolean
}
export const esIdLetra = (v: unknown): v is string => typeof v === 'string' && /^letra-[a-f0-9]{8}$/.test(v)

/** Las letras propias válidas (con su archivo dentro de `fuentes/`). */
export function normalizarLetras(entrada: unknown): LetraTL[] {
  const salida: LetraTL[] = []
  for (const x of Array.isArray(entrada) ? (entrada as Partial<LetraTL>[]) : []) {
    if (!x || !esIdLetra(x.id) || typeof x.archivo !== 'string' || !/^fuentes\/[\w.-]+\.(ttf|otf)$/i.test(x.archivo) || typeof x.familia !== 'string' || !x.familia.trim()) continue
    if (salida.some((l) => l.id === x.id)) continue
    const linea = typeof x.linea === 'number' && x.linea > 0.5 && x.linea < 4 ? x.linea : 1.2
    salida.push({ id: x.id, nombre: (typeof x.nombre === 'string' && x.nombre.trim() ? x.nombre : x.familia).slice(0, 60), familia: x.familia.slice(0, 80), archivo: x.archivo, linea, ...(x.cursiva ? { cursiva: true } : {}) })
  }
  return salida.slice(0, 20)
}

/**
 * La letra de un texto: una de la lista (FUENTES_TEXTO) o una propia del proyecto. Para el monitor, `css` es la familia
 * con que la registra @font-face; para el MP4, `familia` es su nombre real.
 */
export function letraDe(
  fuente: string | undefined,
  letras: LetraTL[] | undefined
): { nombre: string; familia: string; css: string; negrita: boolean; cursiva: boolean; linea: number; archivo?: string } | undefined {
  if (!fuente) return undefined
  const fija = FUENTES_TEXTO[fuente]
  if (fija) return { nombre: fija.nombre, familia: fija.familia, css: fija.familia, negrita: fija.negrita, cursiva: Boolean(fija.cursiva), linea: fija.linea }
  const propia = letras?.find((l) => l.id === fuente)
  return propia ? { nombre: propia.nombre, familia: propia.familia, css: `Recorte ${propia.id}`, negrita: false, cursiva: Boolean(propia.cursiva), linea: propia.linea, archivo: propia.archivo } : undefined
}

export const LIMITES_TAMANO = [0.5, 6] as const
const COLOR_HEX = /^#[0-9a-f]{6}$/i

/** El estilo de un rótulo, limpio: lo neutro no se guarda. */
/** Los campos de estilo de un rótulo (los que `estiloTexto` limpia). */
export const CAMPOS_ESTILO_TEXTO = ['tamano', 'color', 'sinCaja', 'fuente', 'caja', 'placa', 'animacion', 'durEntrada', 'fuenteClave', 'densidadPuntos', 'alturaOla', 'desenfoqueOla', 'confeti', 'durConfeti', 'barrido', 'inicioBarrido', 'durBarrido', 'pintado', 'colorClave', 'contorno', 'colorContorno', 'sombra', 'colorSombra', 'alineacion', 'espaciado', 'interlineado', 'mayusculas', 'opacidad', 'giro', 'salida', 'durSalida', 'bucle', 'brillo', 'colorBrillo'] as const
type EstiloTexto = Pick<TextoTL, (typeof CAMPOS_ESTILO_TEXTO)[number]>

/** El estilo de un rótulo para copiarlo en otro (Copiar estilo / Pegar estilo). */
export function estiloDeTexto(t: TextoTL): EstiloTexto {
  return estiloTexto(t)
}

/** Lo que es la «pinta» de un texto (lo que aplica un estilo listo o uno guardado): no su tamaño, sitio ni animación. */
export const CAMPOS_PINTA_TEXTO = ['fuente', 'fuenteClave', 'color', 'sinCaja', 'caja', 'placa', 'contorno', 'colorContorno', 'sombra', 'colorSombra', 'brillo', 'colorBrillo', 'mayusculas', 'espaciado', 'interlineado'] as const
export type PintaTexto = Pick<TextoTL, (typeof CAMPOS_PINTA_TEXTO)[number]>

/** La pinta de un texto (o de algo que llega de fuera, ya limpio): solo sus campos de pinta. */
export function pintaDeTexto(t: Partial<TextoTL>): PintaTexto {
  const e = estiloTexto(t) as Partial<TextoTL>
  return Object.fromEntries(CAMPOS_PINTA_TEXTO.filter((k) => e[k] !== undefined).map((k) => [k, e[k]])) as PintaTexto
}

/** Le pone a un texto una pinta: los campos de pinta que no trae se quitan (vuelven a los de siempre). */
export function ponerPintaTexto(tl: Timeline, id: string, pinta: PintaTexto): Timeline {
  const vacio = Object.fromEntries(CAMPOS_PINTA_TEXTO.map((k) => [k, undefined])) as Partial<TextoTL>
  return cambiarTexto(tl, id, { ...vacio, ...pinta })
}

/** Cómo se mueve un texto (lo que, con la pinta, forma una plantilla completa): su entrada, su salida y su bucle. */
export const CAMPOS_MOVIMIENTO_TEXTO = ['animacion', 'durEntrada', 'densidadPuntos', 'alturaOla', 'desenfoqueOla', 'confeti', 'durConfeti', 'barrido', 'inicioBarrido', 'durBarrido', 'pintado', 'colorClave', 'salida', 'durSalida', 'bucle'] as const
export type MovimientoTexto = Pick<TextoTL, (typeof CAMPOS_MOVIMIENTO_TEXTO)[number] | 'detras' | 'claves'> & {
  duracionClaves?: number
}

/** El movimiento de un texto (o de algo que llega de fuera, ya limpio): solo sus campos de movimiento. */
export function movimientoDeTexto(t: Partial<TextoTL> & { duracionClaves?: number }): MovimientoTexto {
  const e = estiloTexto(t) as Partial<TextoTL>
  const movimiento = Object.fromEntries(CAMPOS_MOVIMIENTO_TEXTO.filter((k) => e[k] !== undefined).map((k) => [k, e[k]])) as MovimientoTexto
  if (t.detras === true) movimiento.detras = true
  const duracion = t.duracion ?? t.duracionClaves
  if (duracion && Number.isFinite(duracion) && duracion > 0) {
    const claves = normalizarClavesTexto(t.claves, duracion)
    if (claves) return { ...movimiento, claves, duracionClaves: duracion }
  }
  return movimiento
}

/** Cada curva ocupa la misma fracción del nuevo título. Conserva los demás canales del destino. */
export function adaptarMovimiento(t: TextoTL, movimiento: MovimientoTexto): Partial<TextoTL> {
  const { claves, duracionClaves, ...efectos } = movimiento
  if (!claves || !duracionClaves) return efectos
  const adaptadas = { ...t.claves }
  for (const p of PARAMETROS_CLAVE_TEXTO) {
    const puntos = claves[p]
    if (puntos?.length) adaptadas[p] = puntos.map(k => ({ ...k, f: k.f * t.duracion / duracionClaves }))
  }
  return { ...efectos, claves: adaptadas }
}

/** Le pone a un texto una plantilla completa: su pinta y su movimiento (lo que la plantilla no trae vuelve a lo de siempre). */
export function ponerPlantillaTexto(tl: Timeline, id: string, pinta: PintaTexto, movimiento?: MovimientoTexto): Timeline {
  const texto = tl.textos.find(x => x.id === id)
  if (!texto || texto.bloqueado || tl.pistas?.texto?.bloqueada) return tl
  const vacio = Object.fromEntries([...CAMPOS_PINTA_TEXTO, ...(movimiento ? CAMPOS_MOVIMIENTO_TEXTO : [])].map((k) => [k, undefined])) as Partial<TextoTL>
  return cambiarTexto(tl, id, { ...vacio, ...pinta, ...(movimiento ? adaptarMovimiento(texto, movimiento) : {}) })
}

export const EFECTOS_TEXTO: { id: string; nombre: string; pinta: PintaTexto; movimiento: MovimientoTexto }[] = [
  {
    id: 'trama-azul', nombre: 'Puntos a tinta',
    pinta: { fuente: 'coiny', fuenteClave: 'normal', sinCaja: true, color: '#ffffff', contorno: 0, sombra: 0 },
    movimiento: { animacion: 'trama', durEntrada: 0.9, densidadPuntos: 15, colorClave: '#32b5ff', salida: 'fundido', durSalida: 0.4 }
  },
  {
    id: 'panel-azul', nombre: 'Tarjeta luminosa',
    pinta: { fuente: 'fina', fuenteClave: 'gruesa', color: '#ffffff', caja: '#080d1b',
      placa: { color2: '#142553', angulo: 165, radio: 0.48, borde: 0.025, colorBorde: '#437aff', halo: 0.55, margenX: 0.85, margenY: 0.7 } },
    movimiento: { animacion: 'subir', colorClave: '#71ccff', barrido: 0.25, inicioBarrido: 0.35, durBarrido: 0.65, salida: 'fundido' }
  },
  {
    id: 'ola-azul', nombre: 'Ola azul',
    pinta: { fuente: 'fina', fuenteClave: 'gruesa', sinCaja: true, color: '#eff8ff', contorno: 0, sombra: 0 },
    movimiento: { animacion: 'ola', colorClave: '#46bcff', durEntrada: 1.2, alturaOla: 0.65, desenfoqueOla: 0.16, salida: 'fundido' }
  },
  {
    id: 'cine-apertura', nombre: 'Apertura de cine',
    pinta: { fuente: 'elegante', sinCaja: true, color: '#fffbe9', espaciado: 0.1, sombra: 0, contorno: 0 },
    movimiento: { animacion: 'juntar', salida: 'fundido', duracionClaves: 2,
      claves: { tamano: [{ f: 0, v: 0.88 }, { f: 2, v: 1.08 }] } }
  },
  {
    id: 'cine-fondo', nombre: 'Tras la persona',
    pinta: { fuente: 'negra', sinCaja: true, color: '#c7f465', sombra: 0, contorno: 0 },
    movimiento: { detras: true, animacion: 'subir', salida: 'fundido', duracionClaves: 2,
      claves: { tamano: [{ f: 0, v: 1.4 }, { f: 2, v: 1.65 }] } }
  },
  {
    id: 'cine-escritura', nombre: 'Escritura',
    pinta: { fuente: 'maquina', caja: '#101a11', placa: { color2: '#243817', radio: 0.35, borde: 0.03, colorBorde: '#97b973' } },
    movimiento: { animacion: 'maquina', salida: 'fundido' }
  },
  {
    id: 'cine-ritmo', nombre: 'Al ritmo de voz',
    pinta: { fuente: 'gruesa', sinCaja: true, color: '#ffffff', contorno: 0, sombra: 0 },
    movimiento: { animacion: 'pintar', pintado: '#c7f465', salida: 'fundido' }
  },
  {
    id: 'cine-llamada', nombre: 'Llamada final',
    pinta: { fuente: 'negra', color: '#152108', caja: '#c7f465', placa: { radio: 0.45, color2: '#e7ffa1' } },
    movimiento: { animacion: 'pop', barrido: 0.6, inicioBarrido: 0.35, durBarrido: 0.5, salida: 'encoger' }
  },
  {
    id: 'promo-cascada', nombre: 'Cascada rosa',
    pinta: { fuente: 'gruesa', caja: '#db1678', placa: { color2: '#ff89bd', opacidad: 0.68, radio: 0.36, borde: 0.03, colorBorde: '#ffe4f3' } },
    movimiento: { animacion: 'cascada', confeti: 18, durConfeti: 0.9, barrido: 0.42, inicioBarrido: 0.58, durBarrido: 0.45, salida: 'fundido' }
  }
]

/** Los estilos listos de los textos (como los «Aa» de CapCut): un toque y el texto toma esa pinta. */
export const ESTILOS_TEXTO_LISTOS: { id: string; nombre: string; pinta: PintaTexto }[] = [
  { id: 'caja', nombre: 'Caja oscura', pinta: {} },
  { id: 'blanco-borde', nombre: 'Blanco con borde', pinta: { sinCaja: true, fuente: 'gruesa', contorno: 0.07 } },
  { id: 'amarillo-borde', nombre: 'Amarillo con borde', pinta: { sinCaja: true, fuente: 'gruesa', color: '#ffe11a', contorno: 0.07 } },
  { id: 'sombra', nombre: 'Con sombra', pinta: { sinCaja: true, fuente: 'negra', sombra: 0.06 } },
  { id: 'rojo-borde', nombre: 'Rojo con borde blanco', pinta: { sinCaja: true, fuente: 'gruesa', color: '#ff3b30', contorno: 0.07, colorContorno: '#ffffff' } },
  { id: 'caja-blanca', nombre: 'Caja blanca', pinta: { fuente: 'negra', color: '#111111', caja: '#ffffff' } },
  { id: 'caja-roja', nombre: 'Caja roja', pinta: { fuente: 'gruesa', caja: '#e3262e' } },
  { id: 'caja-amarilla', nombre: 'Caja amarilla', pinta: { fuente: 'gruesa', color: '#111111', caja: '#ffe11a' } },
  { id: 'azul', nombre: 'Azul con sombra', pinta: { sinCaja: true, fuente: 'negra', color: '#5fd7ff', sombra: 0.06, colorSombra: '#0b2a66' } },
  { id: 'titular', nombre: 'Titular', pinta: { sinCaja: true, fuente: 'titular', mayusculas: true, sombra: 0.05 } },
  { id: 'elegante', nombre: 'Elegante', pinta: { sinCaja: true, fuente: 'elegante' } },
  { id: 'maquina', nombre: 'Máquina', pinta: { sinCaja: true, fuente: 'maquina', contorno: 0.05 } },
  { id: 'neon', nombre: 'Neón', pinta: { sinCaja: true, fuente: 'gruesa', color: '#ffffff', brillo: 0.18, colorBrillo: '#28c8ff' } },
  { id: 'dorado', nombre: 'Brillo cálido', pinta: { sinCaja: true, fuente: 'negra', color: '#fff6d8', brillo: 0.15, colorBrillo: '#ffb020' } },
  // Con las letras libres de Obsicut (como las plantillas de texto de CapCut).
  { id: 'bebas-sombra', nombre: 'Bebas con sombra', pinta: { sinCaja: true, fuente: 'bebas-neue', mayusculas: true, espaciado: 0.04, sombra: 0.05 } },
  { id: 'comic', nombre: 'Cómic', pinta: { sinCaja: true, fuente: 'bangers', color: '#ffe11a', contorno: 0.08, colorContorno: '#000000', sombra: 0.05 } },
  { id: 'pacifico-rosa', nombre: 'Rosa manuscrito', pinta: { sinCaja: true, fuente: 'pacifico', color: '#ff8fd1', sombra: 0.04, colorSombra: '#7a1d5c' } },
  { id: 'lobster-borde', nombre: 'Lobster con borde', pinta: { sinCaja: true, fuente: 'lobster', color: '#ffffff', contorno: 0.05, colorContorno: '#c2185b' } },
  { id: 'pixel', nombre: 'Pixel verde', pinta: { sinCaja: true, fuente: 'press-start-2p', color: '#7cfc00', sombra: 0.06, colorSombra: '#0b3d0b' } },
  { id: 'revista', nombre: 'Revista', pinta: { sinCaja: true, fuente: 'abril-fatface', color: '#fff6e0', sombra: 0.04 } },
  { id: 'firma', nombre: 'Firma con brillo', pinta: { sinCaja: true, fuente: 'great-vibes', color: '#ffffff', brillo: 0.12, colorBrillo: '#ff9ecf' } },
  { id: 'bungee-amarillo', nombre: 'Bungee amarillo', pinta: { fuente: 'bungee', color: '#111111', caja: '#ffe11a' } },
  { id: 'paytone-azul', nombre: 'Azul gordito', pinta: { sinCaja: true, fuente: 'paytone-one', color: '#ffffff', contorno: 0.07, colorContorno: '#1f5fd3', sombra: 0.05, colorSombra: '#0b2a66' } },
  { id: 'cristal-rosa', nombre: 'Cristal rosa', pinta: { fuente: 'archivo-black', caja: '#f06aae', placa: { color2: '#c8307f', angulo: 0, opacidad: 0.62, radio: 0.28, margenX: 0.46, margenY: 0.09, borde: 0.033, colorBorde: '#ffd0e6' }, mayusculas: true } },
  { id: 'archivo-rojo', nombre: 'Archivo en rojo', pinta: { fuente: 'archivo-black', color: '#ffffff', caja: '#e3262e', mayusculas: true } },
  { id: 'sigmar-naranja', nombre: 'Naranja con borde', pinta: { sinCaja: true, fuente: 'sigmar-one', color: '#ff7a1a', contorno: 0.07, colorContorno: '#ffffff' } },
  { id: 'militar', nombre: 'Militar', pinta: { sinCaja: true, fuente: 'black-ops-one', color: '#c9f26a', sombra: 0.05, mayusculas: true } },
  { id: 'courgette-suave', nombre: 'Suave', pinta: { sinCaja: true, fuente: 'courgette', color: '#fff3a3', sombra: 0.04 } },
  { id: 'monoton', nombre: 'Retro lineal', pinta: { sinCaja: true, fuente: 'monoton', color: '#ff6fc2', brillo: 0.14, colorBrillo: '#b98aff' } }
]

export function estiloTexto(t: Partial<TextoTL>): EstiloTexto {
  const tamano = typeof t.tamano === 'number' && Number.isFinite(t.tamano) ? Math.round(pinza(t.tamano, LIMITES_TAMANO[0], LIMITES_TAMANO[1]) * 100) / 100 : 1
  const color = typeof t.color === 'string' && COLOR_HEX.test(t.color) ? t.color.toLowerCase() : '#ffffff'
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
  const r = (v: number, d = 1000) => Math.round(v * d) / d
  return {
    ...(t.placa && typeof t.placa === 'object' && !Array.isArray(t.placa) ? { placa: {
      ...Object.fromEntries((['color2', 'colorBorde'] as const).flatMap(k => {
        const v = t.placa?.[k]
        return typeof v === 'string' && COLOR_HEX.test(v) ? [[k, v]] : []
      })),
      ...Object.fromEntries((['angulo', 'opacidad', 'radio', 'margenX', 'margenY', 'borde', 'peso', 'halo'] as const).flatMap(k => {
        const v = t.placa?.[k]
        const max = k === 'angulo' ? 360 : k === 'peso' ? 900 : k === 'halo' || k === 'opacidad' || k === 'borde' ? 1 : 5
        return num(v) ? [[k, r(pinza(v, k === 'angulo' ? -360 : k === 'peso' ? 100 : 0, max))]] : []
      }))
    } } : {}),
    ...(num(t.contorno) ? { contorno: r(pinza(t.contorno, 0, LIMITE_TRAZO)) } : {}),
    ...(typeof t.colorContorno === 'string' && COLOR_HEX.test(t.colorContorno) && t.colorContorno.toLowerCase() !== '#000000' ? { colorContorno: t.colorContorno.toLowerCase() } : {}),
    ...(num(t.sombra) ? { sombra: r(pinza(t.sombra, 0, LIMITE_TRAZO)) } : {}),
    ...(typeof t.colorSombra === 'string' && COLOR_HEX.test(t.colorSombra) && t.colorSombra.toLowerCase() !== '#000000' ? { colorSombra: t.colorSombra.toLowerCase() } : {}),
    ...(t.alineacion === 'izquierda' || t.alineacion === 'derecha' ? { alineacion: t.alineacion } : {}),
    ...(num(t.espaciado) && Math.abs(t.espaciado) > 0.002 ? { espaciado: r(pinza(t.espaciado, -0.1, 0.5)) } : {}),
    ...(num(t.interlineado) && Math.abs(t.interlineado - INTERLINEADO_TEXTO) > 0.005 ? { interlineado: r(pinza(t.interlineado, 0.7, 2.5), 100) } : {}),
    ...(t.mayusculas === true ? { mayusculas: true } : {}),
    ...(num(t.opacidad) && t.opacidad < 0.995 ? { opacidad: r(pinza(t.opacidad, 0, 1), 100) } : {}),
    ...(num(t.giro) && Math.abs(t.giro) > 0.05 ? { giro: r(pinza(t.giro, -180, 180), 10) } : {}),
    ...(t.salida && SALIDAS_TEXTO.some((s) => s.id === t.salida) ? { salida: t.salida } : {}),
    ...(num(t.confeti) && t.confeti > 0 ? { confeti: Math.round(pinza(t.confeti, 1, 64)),
      ...(num(t.durConfeti) ? { durConfeti: r(pinza(t.durConfeti, 0.1, 5)) } : {}) } : {}),
    ...(num(t.barrido) && t.barrido > 0 ? { barrido: r(pinza(t.barrido, 0.01, 1)),
      ...(num(t.inicioBarrido) ? { inicioBarrido: r(pinza(t.inicioBarrido, 0, 3600)) } : {}),
      ...(num(t.durBarrido) ? { durBarrido: r(pinza(t.durBarrido, 0.1, 5)) } : {}) } : {}),
    ...((t.animacion === 'pop' || t.animacion === 'ola' || t.animacion === 'trama') && num(t.durEntrada) ? { durEntrada: r(pinza(t.durEntrada, DURACIONES_ANIMACION[0], DURACIONES_ANIMACION[1]), 100) } : {}),
    ...(num(t.densidadPuntos) ? { densidadPuntos: Math.round(pinza(t.densidadPuntos, 7, 26)) } : {}),
    ...(typeof t.fuenteClave === 'string' && Object.hasOwn(FUENTES_TEXTO, t.fuenteClave) ? { fuenteClave: t.fuenteClave } : {}),
    ...(num(t.alturaOla) ? { alturaOla: r(pinza(t.alturaOla, -2, 2)) } : {}),
    ...(num(t.desenfoqueOla) ? { desenfoqueOla: r(pinza(t.desenfoqueOla, 0, 0.5)) } : {}),
    ...(t.salida && num(t.durSalida) && Math.abs(t.durSalida - SALIDA_TEXTO_S) > 0.005 ? { durSalida: r(pinza(t.durSalida, DURACIONES_ANIMACION[0], DURACIONES_ANIMACION[1]), 100) } : {}),
    ...(Math.abs(tamano - 1) > 0.005 ? { tamano } : {}),
    ...(color !== '#ffffff' ? { color } : {}),
    ...(t.sinCaja === true ? { sinCaja: true } : {}),
    ...(typeof t.caja === 'string' && COLOR_HEX.test(t.caja) ? { caja: t.caja.toLowerCase() } : {}),
    ...(typeof t.fuente === 'string' && t.fuente !== 'normal' && (t.fuente in FUENTES_TEXTO || esIdLetra(t.fuente)) ? { fuente: t.fuente } : {}),
    ...(t.animacion && ANIMACIONES_TEXTO.some((a) => a.id === t.animacion) ? { animacion: t.animacion } : {}),
    ...(t.bucle && BUCLES_TEXTO.some((b) => b.id === t.bucle) ? { bucle: t.bucle } : {}),
    ...(num(t.brillo) && t.brillo > 0.002 ? { brillo: r(pinza(t.brillo, 0, LIMITE_BRILLO)) } : {}),
    ...(typeof t.colorBrillo === 'string' && COLOR_HEX.test(t.colorBrillo) ? { colorBrillo: t.colorBrillo.toLowerCase() } : {}),
    ...(typeof t.pintado === 'string' && COLOR_HEX.test(t.pintado) && t.pintado.toLowerCase() !== COLOR_PINTADO ? { pintado: t.pintado.toLowerCase() } : {}),
    ...(typeof t.colorClave === 'string' && COLOR_HEX.test(t.colorClave) ? { colorClave: t.colorClave.toLowerCase() } : {})
  }
}
