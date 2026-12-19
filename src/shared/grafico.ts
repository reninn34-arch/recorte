/**
 * Gráficos editables (como los «Gráficos esenciales» de Premiere o los textos con diseño de CapCut): una tarjeta, un
 * rótulo con su caja, un botón de llamada a la acción… hecho de textos, una caja de fondo y alguna imagen (un ícono),
 * todo editable. La idea de un gráfico como capas de texto y forma con relleno, borde, fondo con margen y radio, y
 * sombra viene de FilmCraft (storytold/filmcraft, MIT/Apache-2.0); aquí no hay código suyo.
 *
 * Un gráfico va en una capa de «Encima» (`CapaTL.grafico`): Obsicut lo dibuja con Chromium a un PNG con transparencia y
 * esa imagen es la que se ve en el monitor y la que va al MP4, así que los dos son idénticos. Al editarlo se vuelve a
 * dibujar. Las medidas van en píxeles de un cuadro de 1080 de ancho (en un video de otro ancho se escala igual).
 */

import type { OperacionTL } from './chat'
import type { LetraTL, Timeline } from './timeline'

export const ANCHO_DISENO = 1080

export type AlineacionGrafico = 'izquierda' | 'centro' | 'derecha'

/** Una línea de texto del gráfico, con su estilo. */
export interface TextoGrafico {
  tipo: 'texto'
  texto: string
  /** Píxeles (de un cuadro de 1080 de ancho). */
  tamano: number
  /** 400 normal, 700 negrita, 900 negra. */
  peso: number
  color: string
  /** Una clave de FUENTES_TEXTO o el id de una letra propia del proyecto; sin ella, la normal (Arial). */
  fuente?: string
  cursiva?: boolean
  mayusculas?: boolean
  /** Entre letras, en ems (-0,1 a 0,5). */
  espaciado?: number
  /** La altura de cada línea, en veces el tamaño (0,8 a 2). Sin ella, 1,15. */
  interlinea?: number
  /** Un contorno de la letra, en píxeles, y su color. */
  contorno?: number
  colorContorno?: string
  /** Una caja propia detrás de esta línea (una palabra resaltada, una píldora): su color, radio y margen en píxeles. */
  caja?: { color: string; radio: number; margenX: number; margenY: number }
  /** Hasta qué ancho llega antes de partirse en otra línea (píxeles); sin él, no se parte. */
  anchoMax?: number
}

/** Una imagen del gráfico: un medio de la biblioteca (un ícono, el logo). */
export interface ImagenGrafico {
  tipo: 'imagen'
  /** El id de un medio de imagen del proyecto, o `logo` (el de la marca). */
  medio: string
  /** Su alto en píxeles (el ancho, el que le toque). */
  alto: number
  /** Esquinas redondeadas (píxeles). */
  radio?: number
}

export type ElementoGrafico = TextoGrafico | ImagenGrafico

// ===== Gráficos por capas (como un gráfico esencial de Premiere) =====
//
// Un gráfico puede ser, en vez de una caja con elementos en fila o columna, un lienzo con capas sueltas apiladas de abajo
// arriba: formas, textos, imágenes y grupos, cada una con su sitio y su aspecto (relleno con degradado, borde, sombra,
// brillo por fuera y por dentro, desenfoque, modo de fusión y cristal). Así un look como un cristal rosado con un texto
// brillante encima queda editable parte por parte, sin convertirlo en video.

/** Cómo se mezcla una capa con las de debajo (dentro del gráfico). */
export type FusionCapa = 'normal' | 'multiplicar' | 'pantalla' | 'superponer' | 'aclarar' | 'oscurecer' | 'luz-suave'

/** Un cristal: la capa como un vidrio tintado, con su reflejo arriba y un filo de luz. */
export interface CristalCapa {
  /** El color del vidrio. */
  tinte: string
  /** Cuánto se ve el tinte: 0 a 1 (sin ella, 0,35). */
  opacidad?: number
  /** El reflejo de luz de arriba: 0 a 1 (sin él, 0,5). */
  reflejo?: number
  /** Cuánto desenfoca lo que hay detrás (píxeles de diseño; sin él, 24). */
  desenfoque?: number
}

/** El aspecto que comparten todas las capas de un gráfico. Los colores, #rrggbb. Las medidas, en píxeles de diseño. */
export interface AspectoCapa {
  /** Un nombre para encontrarla en la lista de capas. */
  nombre?: string
  /** El centro de la capa en el lienzo (píxeles de diseño, desde arriba a la izquierda). */
  x: number
  y: number
  /** Giro en grados (a favor del reloj), alrededor de su centro. */
  giro?: number
  /** 0 a 1. */
  opacidad?: number
  /** No se dibuja, sin borrarla. */
  oculta?: boolean
  /** No se cambia a mano (ni sus controles ni arrastrarla en el monitor), para no moverla sin querer. */
  bloqueada?: boolean
  /** Un borde (de una forma o una imagen) y su color. */
  borde?: number
  colorBorde?: string
  /** Una sombra debajo: 0 a 1, su color, y hacia dónde cae (píxeles; sin ellos, hacia abajo). */
  sombra?: number
  colorSombra?: string
  sombraX?: number
  sombraY?: number
  /** Un brillo alrededor (resplandor): 0 a 1, y su color. */
  brillo?: number
  colorBrillo?: string
  /** Un brillo por dentro, desde los bordes hacia el centro (en formas e imágenes): 0 a 1, y su color. */
  brilloDentro?: number
  colorBrilloDentro?: string
  /** La capa desenfocada (píxeles de diseño). */
  desenfoque?: number
  fusion?: FusionCapa
  cristal?: CristalCapa
  /**
   * Para animar el gráfico por partes (solo en las capas de arriba del todo): cómo entra esta capa y cuántos segundos
   * después de que empiece el gráfico. Con alguna de ellas, el gráfico se pone como una capa del video por cada una.
   */
  entrada?: EntradaParte
  retraso?: number
}

/** Cómo entra una parte de un gráfico (las mismas entradas que una capa del video). */
export type EntradaParte = 'pop' | 'fundido' | 'izquierda' | 'derecha' | 'arriba' | 'abajo' | 'despliegue'
const ENTRADAS_PARTE: EntradaParte[] = ['pop', 'fundido', 'izquierda', 'derecha', 'arriba', 'abajo', 'despliegue']

/** Una forma: un rectángulo (con sus esquinas), una píldora, un círculo o una línea. */
export interface FormaCapa extends AspectoCapa {
  tipo: 'forma'
  forma: 'rectangulo' | 'pildora' | 'circulo' | 'linea'
  ancho: number
  alto: number
  /** Las esquinas del rectángulo (píxeles). */
  radio?: number
  /** Su color, y un segundo para un degradado con su ángulo (grados; 90 = de izquierda a derecha). Sin relleno: solo el borde. */
  relleno?: string
  relleno2?: string
  angulo?: number
}

/** Un texto suelto: lo mismo que un texto de gráfico, con su sitio y su aspecto. `color2` lo rellena con un degradado. */
export type TextoCapa = Omit<TextoGrafico, 'tipo'> &
  AspectoCapa & {
    tipo: 'texto'
    color2?: string
    angulo?: number
    alineacion?: AlineacionGrafico
  }

/** Una imagen suelta (un medio de la biblioteca o el logo). */
export type ImagenCapa = Omit<ImagenGrafico, 'tipo'> & AspectoCapa & { tipo: 'imagen' }

/** Varias capas que van juntas: su aspecto (opacidad, sombra, giro alrededor de x, y…) vale para todas. */
export interface GrupoCapa extends AspectoCapa {
  tipo: 'grupo'
  capas: CapaGrafico[]
}

export type CapaGrafico = FormaCapa | TextoCapa | ImagenCapa | GrupoCapa

export interface FondoGrafico {
  color: string
  /** Un segundo color: degradado del primero a este, con su ángulo (grados; 90 = de izquierda a derecha). */
  color2?: string
  angulo?: number
  /** 0 (transparente) a 1. */
  opacidad?: number
  radio: number
  borde?: number
  colorBorde?: string
}

export interface Grafico {
  /** Los elementos uno tras otro: en columna (uno debajo del otro) o en fila. */
  disposicion: 'columna' | 'fila'
  /** Cómo se alinean (en columna: a la izquierda, al centro o a la derecha; en fila: arriba, al medio o abajo). */
  alinear: AlineacionGrafico
  /** Entre elemento y elemento (píxeles). */
  separacion: number
  /** Del borde de la caja a lo de dentro (píxeles). */
  margenX: number
  margenY: number
  /** La caja de fondo; sin ella, solo los elementos. */
  fondo?: FondoGrafico
  /** Una barra de color a un lado de la caja (como un rótulo de nombre). */
  acento?: { lado: 'izquierda' | 'arriba' | 'abajo'; color: string; grosor: number }
  /** Una sombra debajo de todo: 0 a 1, y su color. */
  sombra?: number
  colorSombra?: string
  /** Un ancho fijo (píxeles); sin él, el de lo que lleva dentro. */
  ancho?: number
  /** Los elementos de la caja. En un gráfico por capas, vacío. */
  elementos: ElementoGrafico[]
  /**
   * Un gráfico por capas: el lienzo (su tamaño en píxeles de diseño) y sus capas, de abajo arriba. Con ellas no se usan la
   * caja ni los elementos (disposición, márgenes, fondo, acento y sombra de la caja).
   */
  lienzo?: { ancho: number; alto: number }
  capas?: CapaGrafico[]
  /**
   * Una parte de un gráfico animado por partes: esta capa del video dibuja solo la capa `capa` (de las de arriba del
   * todo) del diseño, con el mismo tamaño de dibujo que el gráfico entero (así todas las partes caen en su sitio). Las
   * partes de un mismo gráfico llevan el mismo `grupo`, y al cambiar el diseño se vuelven a dibujar todas.
   */
  parte?: { grupo: string; capa: number }
  /**
   * El margen con que se dibujó (píxeles de diseño), si al dibujar creció sobre el de margenCapas (una imagen más
   * ancha, un texto más largo, un grupo girado). Lo pone Obsicut al dibujar; sirve para poner los cristales en su sitio.
   */
  margen?: number
}

const HEX = /^#[0-9a-f]{6}$/i
const num = (v: unknown, d: number, a: number, b: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d)
const color = (v: unknown, d: string): string => (typeof v === 'string' && HEX.test(v.trim()) ? v.trim().toLowerCase() : d)
const redondo = (v: number, d = 100): number => Math.round(v * d) / d

/** Los colores con nombre que acepta el agente además de #rrggbb. */
const NOMBRES: Record<string, string> = { blanco: '#ffffff', negro: '#000000', amarillo: '#ffd60a', rojo: '#e63946', azul: '#1d4ed8', verde: '#16a34a' }
const colorLibre = (v: unknown, d: string): string => (typeof v === 'string' && NOMBRES[v.trim().toLowerCase()] ? NOMBRES[v.trim().toLowerCase()] : color(v, d))

function normalizarElemento(e: unknown): ElementoGrafico | null {
  if (!e || typeof e !== 'object') return null
  const x = e as Record<string, unknown>
  if (x.tipo === 'imagen') {
    if (typeof x.medio !== 'string' || !x.medio.trim()) return null
    return { tipo: 'imagen', medio: x.medio.trim(), alto: redondo(num(x.alto, 120, 8, 1600), 1), ...(num(x.radio, 0, 0, 800) > 0 ? { radio: redondo(num(x.radio, 0, 0, 800), 1) } : {}) }
  }
  const texto = typeof x.texto === 'string' ? x.texto.slice(0, 400) : ''
  if (!texto.trim()) return null
  const t: TextoGrafico = {
    tipo: 'texto',
    texto,
    tamano: redondo(num(x.tamano, 64, 8, 600), 1),
    peso: Math.round(num(x.peso, 700, 100, 900) / 100) * 100,
    color: colorLibre(x.color, '#ffffff')
  }
  if (typeof x.fuente === 'string' && x.fuente.trim()) t.fuente = x.fuente.trim()
  if (x.cursiva === true) t.cursiva = true
  if (x.mayusculas === true) t.mayusculas = true
  if (typeof x.espaciado === 'number' && Math.abs(x.espaciado) > 0.002) t.espaciado = redondo(num(x.espaciado, 0, -0.1, 0.5), 1000)
  if (typeof x.interlinea === 'number') t.interlinea = redondo(num(x.interlinea, 1.15, 0.8, 2))
  if (typeof x.contorno === 'number' && x.contorno > 0) {
    t.contorno = redondo(num(x.contorno, 0, 0, 40), 10)
    t.colorContorno = colorLibre(x.colorContorno, '#000000')
  }
  if (x.caja && typeof x.caja === 'object') {
    const c = x.caja as Record<string, unknown>
    t.caja = { color: colorLibre(c.color, '#ffd60a'), radio: redondo(num(c.radio, 12, 0, 400), 1), margenX: redondo(num(c.margenX, 16, 0, 300), 1), margenY: redondo(num(c.margenY, 6, 0, 300), 1) }
  }
  if (typeof x.anchoMax === 'number' && x.anchoMax > 0) t.anchoMax = redondo(num(x.anchoMax, 900, 40, 4000), 1)
  return t
}

/**
 * Un grano casi invisible (±2 niveles de 255) sobre los degradados: un degradado de 8 bits suave sale en bandas, y el MP4
 * (H.264) las marca más. Con este tramado el codificador reparte los niveles y la banda se pierde. Es una baldosa fija de 64×64.
 */
const GRANO_DEGRADADO = `url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAFl0lEQVR42qVbW3LkIAwExve/MvsTZ7HcL02mKrXJjo1BCKm7Jc8xxmf8fPbeY4wx5pxj7z3mnI//Pz/3d/VTx0DjoTHP69H96Dl1vDoGe/Z5z9p7j/un3lAnMOf8/bkHOB9431cfVq9BRjyfdc6hLqrOCS3YLf6c91VvRLuNdqEaqd7HrH5eyxZTvU8Z5NwctAHIK87vlrqI7eQ5QbVDaudOb0LfIfevC7+vu3/q38l6Fjtz50DIzU9XOieOHogmg847Ox4q5rhjhI7FwwPqhS74qGCF/q1uWY3JjIPGYl7HjI6uq5u8mKtUV2XXIQ9gHoF2AAUqFzuQx1YDo2AOY4BaoApKKEChXVRGqDudHAUWcNki3WfuvT/OeuhYKOsid3f5mO2QwwvqvgSLXCrYJEHJGQSlODWOA15uk5Sh0TUPD0AurhaZ7AYLTm4xCG+wZ3fS+Gsjxxgf5+YOwalrEsir7k2PY3Ik0N/LuT8DKYkX1BRY0RoydLJrafxAsLyOeTGr1sWqLJAeAUWIXMpK8n5Kyh6bw9ggs1oCUZN4wWC2iz/p0XTx48EGlQWTqM4wPCMwCtvTYAUMixAs4wII5o8x/kNhdE5TssPADFrENziAGdtxEoY6H0jQ7aTaUQV5lWu7uOFcXR09FqzZ51JWRIFJ4XalJDlqnKBGNicXYOXRuoMgi5osfaTylVJsuvDbeZWbN/KGhdzELSJhjY6LK1VHxQHHUBX4Qsdk7r0/Xdyd8nCF2rpxQ+F55ZGOVT5wgHP1jkaoaHKiAjsVuTsP9pwrZVLJxyE7pgylwqxil05PZF6wmLSVxAaWPRKMj2ICcn0kq7m5qOP0+r1mgQ6uT/N7Ip4kR0/R5ZTOv8aqQbBDOzt4XgWpVNzoaAFu0x50GFFH5UqMNqOJpmUtJ6Elx6Cm5SSuLIa31UBo0Wn1B+FztQGKe6TiC8Iq9++Xk6KRUdw5dItgKY/BbKdBJPcxyH51dL4ExKTKcaL+suORZCerBf4882Jkp6vNK3KUVG8TEUYZ7RuS9MIBKOCwc6c4vhNZlBG/rVSl1eHX9wgKu1JUp4bgUqFjfwlCTaV8iAdYXSAVP1mpLK3uJAtXJK3LX+p1Kzk3qsrqYoLL007ecuCJqdZMIXqNc3vAt3QyodIuVaa1vFQudx523rOSsrRLiapBogInFvg6ZMmpymrOFRus2l6SVlacwVgVyOX8BHG6vgBnkHO917fkJnE7JW46QOOM67JUIsW9jgBqmas6f9I4lfJ/5J7suChDdhBk/X4lZ70agkFTNXnG+BjTcylSFWgVWIKiaAI3UxEzFUM7EV5B2q5ga7lAgrpUd0eSjhTfd2iT9RV2ydj93aqROlGDXEla9QekHRyuHVdVm1BmY1nhIYklnWBJBUjVFRKa/FcQpDhEffZy5S9VcVVZw9ULaaUG0FyWHRLw44x7OZjbbXNHpfLkPpfzXUBLyBniBSvJuYp7qxSWSuCO7LBUitJzAo3PZ69Oo0LiLSgQdc65KqchL0hEFcY0X7XBRAZTmn0agNIA5mp+icfaXmHmOq65AXWEq9SoVBvUpe5a9ROG6JjmrwcksnNSrnbMy5Ekl2rVuKki/OoR+lZkcI0NCIwwoNMteKbEihVUznuXKm8nrqREh6Qt1i20Ywz3FgoyyNWhk85QSXem0/Tdq3uO97uSfPWCy2n5sL20IZEn8NTFmU4qZoyRekDCmFJW5gqZaf9AJwgqj0xabFZKONDraclLDihtJRWnTlxIWCY7Pgtxe0ZSXA9BUllOCp7qTc/OM1HbTR17KSDBVFpHVJj3UFmq6BHqWsZHXBElSoNpmnPEyLm1Y5Kuvu94BjIaQ5FLoatOsQJlCnWsmGrj4lAS6dNmrN8OEddakvQCuP58xRXcy5NpgZUFV2Wkfx0tDkVDi/6GAAAAAElFTkSuQmCC)`

const FUSIONES: FusionCapa[] = ['normal', 'multiplicar', 'pantalla', 'superponer', 'aclarar', 'oscurecer', 'luz-suave']
/** Hasta cuántas capas lleva un gráfico (contando las de dentro de los grupos) y cuántos grupos dentro de grupos. */
const MAX_CAPAS = 40
const MAX_HONDURA = 3

/** El aspecto común de una capa, limpio. */
function normalizarAspecto(x: Record<string, unknown>, lienzo: { ancho: number; alto: number }): AspectoCapa {
  const a: AspectoCapa = {
    x: redondo(num(x.x, lienzo.ancho / 2, -4000, 8000), 1),
    y: redondo(num(x.y, lienzo.alto / 2, -4000, 8000), 1)
  }
  if (typeof x.nombre === 'string' && x.nombre.trim()) a.nombre = x.nombre.trim().slice(0, 40)
  if (typeof x.giro === 'number' && Math.abs(x.giro) > 0.05) a.giro = redondo(num(x.giro, 0, -360, 360), 10)
  if (typeof x.opacidad === 'number' && x.opacidad < 0.995) a.opacidad = redondo(num(x.opacidad, 1, 0, 1))
  if (x.oculta === true) a.oculta = true
  if (x.bloqueada === true) a.bloqueada = true
  if (typeof x.borde === 'number' && x.borde > 0) {
    a.borde = redondo(num(x.borde, 0, 0, 60), 10)
    a.colorBorde = colorLibre(x.colorBorde, '#ffffff')
  }
  if (typeof x.sombra === 'number' && x.sombra > 0.005) {
    a.sombra = redondo(num(x.sombra, 0, 0, 1))
    a.colorSombra = colorLibre(x.colorSombra, '#000000')
    if (typeof x.sombraX === 'number') a.sombraX = redondo(num(x.sombraX, 0, -200, 200), 1)
    if (typeof x.sombraY === 'number') a.sombraY = redondo(num(x.sombraY, 0, -200, 200), 1)
  }
  if (typeof x.brillo === 'number' && x.brillo > 0.005) {
    a.brillo = redondo(num(x.brillo, 0, 0, 1))
    a.colorBrillo = colorLibre(x.colorBrillo, '#ffffff')
  }
  if (typeof x.brilloDentro === 'number' && x.brilloDentro > 0.005) {
    a.brilloDentro = redondo(num(x.brilloDentro, 0, 0, 1))
    a.colorBrilloDentro = colorLibre(x.colorBrilloDentro, '#ffffff')
  }
  if (typeof x.entrada === 'string' && ENTRADAS_PARTE.includes(x.entrada as EntradaParte)) a.entrada = x.entrada as EntradaParte
  if (typeof x.retraso === 'number' && x.retraso > 0.005) a.retraso = redondo(num(x.retraso, 0, 0, 10))
  if (typeof x.desenfoque === 'number' && x.desenfoque > 0.05) a.desenfoque = redondo(num(x.desenfoque, 0, 0, 200), 10)
  if (typeof x.fusion === 'string' && FUSIONES.includes(x.fusion as FusionCapa) && x.fusion !== 'normal') a.fusion = x.fusion as FusionCapa
  if (x.cristal && typeof x.cristal === 'object') {
    const c = x.cristal as Record<string, unknown>
    a.cristal = { tinte: colorLibre(c.tinte, '#ffffff') }
    if (typeof c.opacidad === 'number') a.cristal.opacidad = redondo(num(c.opacidad, 0.35, 0, 1))
    if (typeof c.reflejo === 'number') a.cristal.reflejo = redondo(num(c.reflejo, 0.5, 0, 1))
    if (typeof c.desenfoque === 'number') a.cristal.desenfoque = redondo(num(c.desenfoque, 24, 0, 200), 1)
  }
  return a
}

/** Una capa limpia, o null si no se entiende o no lleva nada. `cuenta` lleva las capas que van (para el máximo). */
function normalizarCapa(c: unknown, lienzo: { ancho: number; alto: number }, hondura: number, cuenta: { n: number }): CapaGrafico | null {
  if (!c || typeof c !== 'object' || cuenta.n >= MAX_CAPAS) return null
  const x = c as Record<string, unknown>
  const aspecto = normalizarAspecto(x, lienzo)
  if (x.tipo === 'forma') {
    const forma = x.forma === 'pildora' || x.forma === 'circulo' || x.forma === 'linea' ? x.forma : 'rectangulo'
    const ancho = redondo(num(x.ancho, 200, 1, 8000), 1)
    const alto = redondo(num(x.alto, forma === 'linea' ? 6 : forma === 'circulo' ? ancho : 120, 1, 8000), 1)
    const f: FormaCapa = { tipo: 'forma', forma, ancho, alto: forma === 'circulo' && x.alto === undefined ? ancho : alto, ...aspecto }
    if (forma === 'rectangulo' && typeof x.radio === 'number' && x.radio > 0) f.radio = redondo(num(x.radio, 0, 0, 4000), 1)
    if (x.relleno !== undefined && x.relleno !== null && x.relleno !== '') f.relleno = colorLibre(x.relleno, '#ffffff')
    else if (!f.borde && !f.cristal && x.relleno === undefined) f.relleno = '#ffffff'
    if (f.relleno && x.relleno2 !== undefined && x.relleno2 !== null && x.relleno2 !== '') {
      f.relleno2 = colorLibre(x.relleno2, f.relleno)
      f.angulo = Math.round(num(x.angulo, 90, -360, 360))
    }
    if (!f.relleno && !f.borde && !f.cristal) return null
    cuenta.n++
    return f
  }
  if (x.tipo === 'grupo') {
    if (hondura >= MAX_HONDURA || !Array.isArray(x.capas)) return null
    // El grupo cuenta para el máximo: su sitio se aparta antes que el de sus capas, y se devuelve si queda vacío.
    cuenta.n++
    const dentro = x.capas.map((y) => normalizarCapa(y, lienzo, hondura + 1, cuenta)).filter((y): y is CapaGrafico => y !== null)
    if (!dentro.length) {
      cuenta.n--
      return null
    }
    const { cristal: _c, brilloDentro: _b, colorBrilloDentro: _cb, borde: _bo, colorBorde: _cbo, ...resto } = aspecto
    return { tipo: 'grupo', ...resto, capas: dentro }
  }
  const e = normalizarElemento(x)
  if (!e) return null
  const { cristal: _c, ...sinCristal } = aspecto
  cuenta.n++
  if (e.tipo === 'imagen') return { ...e, ...sinCristal, tipo: 'imagen' }
  const { brilloDentro: _b, colorBrilloDentro: _cb, borde: _bo, colorBorde: _cbo, ...deTexto } = sinCristal
  const t: TextoCapa = { ...e, ...deTexto, tipo: 'texto' }
  if (x.color2 !== undefined && x.color2 !== null && x.color2 !== '') {
    t.color2 = colorLibre(x.color2, t.color)
    t.angulo = Math.round(num(x.angulo, 90, -360, 360))
  }
  if (x.alineacion === 'izquierda' || x.alineacion === 'derecha') t.alineacion = x.alineacion
  return t
}

/** Lo que ocupa una capa girada (su giro propio) desde su centro: la caja que abarca el rectángulo girado. */
function mitadesGiradas(c: CapaGrafico): { w: number; h: number } {
  const m = mitades(c)
  if (!c.giro) return m
  const r = (c.giro * Math.PI) / 180
  const cos = Math.abs(Math.cos(r))
  const sen = Math.abs(Math.sin(r))
  return { w: m.w * cos + m.h * sen, h: m.w * sen + m.h * cos }
}

/** Lo que ocupa una capa desde su centro (mitad del ancho y del alto), aproximado para los textos. */
function mitades(c: CapaGrafico): { w: number; h: number } {
  if (c.tipo === 'forma') return { w: c.ancho / 2, h: c.alto / 2 }
  if (c.tipo === 'imagen') return { w: c.alto / 2, h: c.alto / 2 }
  if (c.tipo === 'texto') {
    const lineas = c.texto.split('\n')
    const largo = Math.max(...lineas.map((l) => l.length))
    const w = Math.min(c.anchoMax ?? Infinity, largo * c.tamano * 0.62) + (c.caja ? 2 * c.caja.margenX : 0)
    return { w: w / 2, h: (lineas.length * c.tamano * (c.interlinea ?? 1.15) + (c.caja ? 2 * c.caja.margenY : 0)) / 2 }
  }
  return { w: 0, h: 0 }
}

/** El lienzo que abarca todas las capas, si el gráfico no dice el suyo. */
function lienzoDe(capas: CapaGrafico[]): { ancho: number; alto: number } {
  let ancho = 40
  let alto = 40
  const ver = (l: CapaGrafico[]) => {
    for (const c of l) {
      if (c.tipo === 'grupo') ver(c.capas)
      else {
        const m = mitades(c)
        ancho = Math.max(ancho, c.x + m.w)
        alto = Math.max(alto, c.y + m.h)
      }
    }
  }
  ver(capas)
  return { ancho: Math.ceil(Math.min(4000, ancho)), alto: Math.ceil(Math.min(4000, alto)) }
}

/** Los textos que se ven de un gráfico: sin los ocultos ni los de un grupo oculto. */
export function textosVisibles(g: Grafico): (TextoGrafico | TextoCapa)[] {
  if (!g.capas?.length) return g.elementos.filter((e): e is TextoGrafico => e.tipo === 'texto')
  const r: TextoCapa[] = []
  const ver = (l: CapaGrafico[]) => {
    for (const c of l) {
      if (c.oculta) continue
      if (c.tipo === 'grupo') ver(c.capas)
      else if (c.tipo === 'texto') r.push(c)
    }
  }
  ver(g.capas)
  return r
}

/** Si queda alguna capa que se ve (que no sea un grupo): ni oculta ni dentro de un grupo oculto. */
export function hayCapaVisible(capas: CapaGrafico[]): boolean {
  return capas.some((c) => !c.oculta && (c.tipo === 'grupo' ? hayCapaVisible(c.capas) : true))
}

/** Si un texto de la lista de capas (por su orden en elementosDeGrafico) no se ve: oculto o dentro de un grupo oculto. */
export function textosOcultos(g: Grafico): boolean[] {
  if (!g.capas?.length) return g.elementos.filter((e) => e.tipo === 'texto').map(() => false)
  const r: boolean[] = []
  const ver = (l: CapaGrafico[], oculto: boolean) => {
    for (const c of l) {
      const o = oculto || c.oculta === true
      if (c.tipo === 'texto') r.push(o)
      if (c.tipo === 'grupo') ver(c.capas, o)
    }
  }
  ver(g.capas, false)
  return r
}

/** Todas las capas de un gráfico, con las de dentro de los grupos (en orden, de abajo arriba). */
export function capasPlanas(capas: CapaGrafico[] | undefined): CapaGrafico[] {
  const r: CapaGrafico[] = []
  for (const c of capas ?? []) {
    r.push(c)
    if (c.tipo === 'grupo') r.push(...capasPlanas(c.capas))
  }
  return r
}

/** Los textos y las imágenes de un gráfico, de la caja o de sus capas (los mismos objetos: cambiarlos cambia el gráfico). */
export function elementosDeGrafico(g: Grafico): (TextoGrafico | ImagenGrafico | TextoCapa | ImagenCapa)[] {
  if (g.capas?.length) return capasPlanas(g.capas).filter((c): c is TextoCapa | ImagenCapa => c.tipo === 'texto' || c.tipo === 'imagen')
  return g.elementos
}

/** Un gráfico limpio (lo que no se entiende se queda en lo de siempre). Null si no lleva nada que se vea. */
export function normalizarGrafico(g: unknown): Grafico | null {
  if (!g || typeof g !== 'object') return null
  const x = g as Record<string, unknown>
  // Por capas: el lienzo (el que dice, o el que abarca sus capas) y las capas que se entienden.
  if (Array.isArray(x.capas) && x.capas.length) {
    const l = x.lienzo && typeof x.lienzo === 'object' ? (x.lienzo as Record<string, unknown>) : null
    const provisional = { ancho: num(l?.ancho, 1080, 40, 4000), alto: num(l?.alto, 1080, 40, 4000) }
    const cuenta = { n: 0 }
    const capas = x.capas.map((c) => normalizarCapa(c, provisional, 0, cuenta)).filter((c): c is CapaGrafico => c !== null)
    if (!capas.length) return null
    const lienzo = l ? { ancho: redondo(provisional.ancho, 1), alto: redondo(provisional.alto, 1) } : lienzoDe(capas)
    const g: Grafico = { disposicion: 'columna', alinear: 'centro', separacion: 0, margenX: 0, margenY: 0, elementos: [], lienzo, capas }
    const p = x.parte && typeof x.parte === 'object' ? (x.parte as Record<string, unknown>) : null
    if (p && typeof p.grupo === 'string' && /^[\w-]{1,40}$/.test(p.grupo) && typeof p.capa === 'number' && Number.isInteger(p.capa) && p.capa >= 0 && p.capa < capas.length) {
      g.parte = { grupo: p.grupo, capa: p.capa }
    }
    if (typeof x.margen === 'number' && Number.isFinite(x.margen) && x.margen > 0) g.margen = redondo(Math.min(4000, x.margen), 100)
    return g
  }
  const elementos = (Array.isArray(x.elementos) ? x.elementos : []).map(normalizarElemento).filter((e): e is ElementoGrafico => e !== null).slice(0, 12)
  if (!elementos.length) return null
  const r: Grafico = {
    disposicion: x.disposicion === 'fila' ? 'fila' : 'columna',
    alinear: x.alinear === 'izquierda' || x.alinear === 'derecha' ? x.alinear : 'centro',
    separacion: redondo(num(x.separacion, 12, 0, 400), 1),
    margenX: redondo(num(x.margenX, 40, 0, 600), 1),
    margenY: redondo(num(x.margenY, 28, 0, 600), 1),
    elementos
  }
  if (x.fondo && typeof x.fondo === 'object') {
    const f = x.fondo as Record<string, unknown>
    r.fondo = { color: colorLibre(f.color, '#111111'), radio: redondo(num(f.radio, 24, 0, 800), 1) }
    if (f.color2 !== undefined && f.color2 !== null && f.color2 !== '') {
      r.fondo.color2 = colorLibre(f.color2, r.fondo.color)
      r.fondo.angulo = Math.round(num(f.angulo, 90, -360, 360))
    }
    if (typeof f.opacidad === 'number' && f.opacidad < 0.995) r.fondo.opacidad = redondo(num(f.opacidad, 1, 0, 1))
    if (typeof f.borde === 'number' && f.borde > 0) {
      r.fondo.borde = redondo(num(f.borde, 0, 0, 60), 10)
      r.fondo.colorBorde = colorLibre(f.colorBorde, '#ffffff')
    }
  }
  if (x.acento && typeof x.acento === 'object') {
    const a = x.acento as Record<string, unknown>
    const grosor = redondo(num(a.grosor, 10, 0, 200), 1)
    if (grosor > 0) r.acento = { lado: a.lado === 'arriba' || a.lado === 'abajo' ? a.lado : 'izquierda', color: colorLibre(a.color, '#ffd60a'), grosor }
  }
  if (typeof x.sombra === 'number' && x.sombra > 0.005) {
    r.sombra = redondo(num(x.sombra, 0, 0, 1))
    r.colorSombra = colorLibre(x.colorSombra, '#000000')
  }
  if (typeof x.ancho === 'number' && x.ancho > 0) r.ancho = redondo(num(x.ancho, 600, 40, 4000), 1)
  return r
}

/** El margen transparente alrededor que deja la sombra (píxeles de diseño), para que no se corte. */
export function margenSombra(g: Grafico): number {
  // Lo que baja la sombra más lo que se difumina (unas tres veces su radio): así no queda una franja cortada.
  return g.sombra ? Math.ceil(3 + 10 * g.sombra + 3 * (6 + 20 * g.sombra)) : 0
}

const escaparHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const conAlfa = (hex: string, a: number): string => {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${redondo(a, 1000)})`
}

export interface RecursosGrafico {
  /** La familia CSS de una letra (FUENTES_TEXTO o propia), o undefined si no se conoce. */
  familia: (fuente: string | undefined) => string | undefined
  /** Las @font-face que hacen falta (letras de la app y del proyecto, como URLs que ve el render). */
  fuentesCss: string
  /** La URL de una imagen del gráfico (un medio o el logo), o undefined si ya no está. */
  imagen: (medio: string) => string | undefined
}

/**
 * El HTML del gráfico, listo para dibujarse: una sola caja (#grafico) del tamaño justo, con fondo transparente. La
 * escala (`escala`) agranda todo para un video de más de 1080 de ancho, así sale nítido.
 */
export function htmlDeGrafico(g: Grafico, recursos: RecursosGrafico, escala = 1): string {
  if (g.capas?.length && g.lienzo) return htmlDeCapas(g.capas, g.lienzo, recursos, escala, g.parte?.capa)
  const px = (v: number) => `${redondo(v * escala, 100)}px`
  const pad = margenSombra(g)
  const alineado = g.alinear === 'izquierda' ? 'flex-start' : g.alinear === 'derecha' ? 'flex-end' : 'center'
  const caja: string[] = [
    'display:flex',
    `flex-direction:${g.disposicion === 'fila' ? 'row' : 'column'}`,
    `align-items:${alineado}`,
    `gap:${px(g.separacion)}`,
    `padding:${px(g.margenY)} ${px(g.margenX)}`,
    'box-sizing:border-box',
    'position:relative',
    'overflow:hidden'
  ]
  if (g.disposicion === 'columna') caja.push(`text-align:${g.alinear === 'izquierda' ? 'left' : g.alinear === 'derecha' ? 'right' : 'center'}`)
  else caja.push('justify-content:center')
  if (g.ancho) caja.push(`width:${px(g.ancho)}`)
  if (g.fondo) {
    const f = g.fondo
    const op = f.opacidad ?? 1
    caja.push(
      f.color2
        ? `background:${GRANO_DEGRADADO}, linear-gradient(${f.angulo ?? 90}deg, ${conAlfa(f.color, op)}, ${conAlfa(f.color2, op)})`
        : `background:${conAlfa(f.color, op)}`
    )
    caja.push(`border-radius:${px(f.radio)}`)
    if (f.borde) caja.push(`border:${px(f.borde)} solid ${f.colorBorde ?? '#ffffff'}`)
  }
  if (g.acento) {
    const a = g.acento
    caja.push(a.lado === 'izquierda' ? `border-left:${px(a.grosor)} solid ${a.color}` : a.lado === 'arriba' ? `border-top:${px(a.grosor)} solid ${a.color}` : `border-bottom:${px(a.grosor)} solid ${a.color}`)
  }
  const sombra = g.sombra ? `filter:drop-shadow(0 ${px(3 + 10 * g.sombra)} ${px(6 + 20 * g.sombra)} ${conAlfa(g.colorSombra ?? '#000000', 0.25 + 0.5 * g.sombra)})` : ''

  const elementos = g.elementos
    .map((e) => {
      if (e.tipo === 'imagen') {
        const url = recursos.imagen(e.medio)
        if (!url) return ''
        return `<img src="${escaparHtml(url)}" style="display:block;height:${px(e.alto)};width:auto;${e.radio ? `border-radius:${px(e.radio)};` : ''}" />`
      }
      const familia = recursos.familia(e.fuente) ?? 'Arial'
      const estilo: string[] = [
        `font-family:'${familia.replace(/'/g, '')}', Arial, sans-serif`,
        `font-size:${px(e.tamano)}`,
        `font-weight:${e.peso}`,
        `color:${e.color}`,
        `line-height:${e.interlinea ?? 1.15}`,
        e.anchoMax ? `max-width:${px(e.anchoMax)}` : 'white-space:pre',
        'display:block',
        // Una letra de un solo grosor (Anton, la de una marca) no se engorda a la fuerza: se ve como es.
        'font-synthesis-weight:none'
      ]
      if (e.anchoMax) estilo.push('white-space:pre-wrap', 'overflow-wrap:break-word')
      if (e.cursiva) estilo.push('font-style:italic')
      if (e.mayusculas) estilo.push('text-transform:uppercase')
      if (e.espaciado) estilo.push(`letter-spacing:${e.espaciado}em`)
      if (e.contorno) estilo.push(`-webkit-text-stroke:${px(e.contorno)} ${e.colorContorno ?? '#000000'}`, 'paint-order:stroke fill')
      if (e.caja) estilo.push(`background:${e.caja.color}`, `border-radius:${px(e.caja.radio)}`, `padding:${px(e.caja.margenY)} ${px(e.caja.margenX)}`)
      return `<div style="${estilo.join(';')}">${escaparHtml(e.texto)}</div>`
    })
    .join('')

  return `<!doctype html><html><head><meta charset="utf-8"><style>
${recursos.fuentesCss}
html,body{margin:0;padding:0;background:transparent;}
body{display:inline-block;}
#marco{display:inline-block;padding:${px(pad)};}
#grafico{${caja.join(';')}}
#sombra{display:inline-block;${sombra}}
</style></head><body><div id="marco"><div id="sombra"><div id="grafico">${elementos}</div></div></div></body></html>`
}

const MEZCLA: Record<FusionCapa, string> = {
  normal: 'normal',
  multiplicar: 'multiply',
  pantalla: 'screen',
  superponer: 'overlay',
  aclarar: 'lighten',
  oscurecer: 'darken',
  'luz-suave': 'soft-light'
}

/** Cuánto se difumina la sombra, el brillo y el desenfoque de una capa (píxeles de diseño). */
const radioSombra = (s: number) => 6 + 20 * s
const radioBrillo = (b: number) => 4 + 26 * b

/** Hasta dónde llega lo que se ve de una capa más allá de su caja (sombra, brillo, desenfoque), en píxeles de diseño. */
function alcance(c: CapaGrafico): number {
  return alcancePropio(c) + (c.tipo === 'grupo' ? Math.max(0, ...c.capas.map(alcance)) : 0)
}

/**
 * Lo que llegan los efectos de la propia capa (sin los de dentro de un grupo). Los filtros van encadenados (desenfoque,
 * brillo y sombra, en ese orden): cada uno parte de la imagen que dejó el anterior, así que sus alcances se suman.
 */
function alcancePropio(c: AspectoCapa): number {
  let r = 0
  if (c.desenfoque) r += 3 * c.desenfoque
  if (c.brillo) r += 3 * radioBrillo(c.brillo)
  if (c.sombra) r += Math.hypot(c.sombraX ?? 0, c.sombraY ?? 3 + 10 * c.sombra) + 3 * radioSombra(c.sombra)
  // El contorno de un texto se pinta a los dos lados del borde de la letra: sale la mitad de su grosor (y su sombra con él).
  const contorno = (c as { contorno?: unknown }).contorno
  if (typeof contorno === 'number' && contorno > 0) r += contorno / 2
  return r
}

/**
 * El margen transparente alrededor de un lienzo de capas (píxeles de diseño): lo que se sale cada capa del lienzo (con su
 * giro) más su sombra y su brillo, igual por los cuatro lados para que el centro del dibujo sea el centro del lienzo. Es
 * un primer cálculo: al dibujar se mide lo que de verdad ocupa cada capa (el ancho real de una imagen, el giro de un
 * grupo) y el margen crece si hace falta.
 */
export function margenCapas(capas: CapaGrafico[], lienzo: { ancho: number; alto: number }): number {
  let m = 0
  for (const c of capasPlanas(capas)) {
    if (c.oculta) continue
    const h = mitadesGiradas(c)
    const fuera = Math.max(0, h.w - c.x, c.x + h.w - lienzo.ancho, h.h - c.y, c.y + h.h - lienzo.alto)
    m = Math.max(m, fuera + alcance(c))
  }
  return Math.ceil(Math.min(800, m))
}

/** El margen con que quedó dibujado: el calculado, o el que se midió al dibujar si creció. */
function margenDibujado(capas: CapaGrafico[], lienzo: { ancho: number; alto: number }, margen?: number): number {
  return Math.max(margenCapas(capas, lienzo), margen ?? 0)
}

/** El HTML de un gráfico por capas: el lienzo (#grafico) con cada capa en su sitio, dentro de un marco con margen. */
function htmlDeCapas(capas: CapaGrafico[], lienzo: { ancho: number; alto: number }, recursos: RecursosGrafico, escala: number, solo?: number): string {
  const px = (v: number) => `${redondo(v * escala, 100)}px`
  const pad = margenCapas(capas, lienzo)

  const filtros = (c: AspectoCapa): string[] => {
    const f: string[] = []
    if (c.desenfoque) f.push(`blur(${px(c.desenfoque)})`)
    if (c.brillo) {
      const col = conAlfa(c.colorBrillo ?? '#ffffff', 0.35 + 0.6 * c.brillo)
      f.push(`drop-shadow(0 0 ${px(radioBrillo(c.brillo))} ${col})`, `drop-shadow(0 0 ${px(radioBrillo(c.brillo) / 3)} ${col})`)
    }
    if (c.sombra) {
      f.push(`drop-shadow(${px(c.sombraX ?? 0)} ${px(c.sombraY ?? 3 + 10 * c.sombra)} ${px(radioSombra(c.sombra))} ${conAlfa(c.colorSombra ?? '#000000', 0.25 + 0.5 * c.sombra)})`)
    }
    return f
  }
  /** Lo que comparten todas: la opacidad, la mezcla y los filtros. */
  const comun = (c: AspectoCapa): string[] => {
    const e: string[] = []
    if (c.opacidad !== undefined && c.opacidad < 1) e.push(`opacity:${c.opacidad}`)
    if (c.fusion && c.fusion !== 'normal') e.push(`mix-blend-mode:${MEZCLA[c.fusion]}`)
    const f = filtros(c)
    if (f.length) e.push(`filter:${f.join(' ')}`)
    return e
  }
  /** Una capa centrada en (x, y), girada alrededor de su centro. */
  const enSitio = (c: AspectoCapa): string[] => [
    'position:absolute',
    `left:${px(c.x)}`,
    `top:${px(c.y)}`,
    `transform:translate(-50%,-50%)${c.giro ? ` rotate(${c.giro}deg)` : ''}`
  ]

  // Cada capa dice hasta dónde llegan sus efectos y los de sus grupos (data-a, en px): al dibujar se mide lo que ocupa
  // de verdad y el margen crece si algo se sale (una imagen más ancha que alta, un grupo girado).
  const llega = (c: AspectoCapa, fuera: number): string => ` data-a="${redondo((alcancePropio(c) + fuera) * escala, 10)}"`
  const capa = (c: CapaGrafico, fuera = 0): string => {
    if (c.oculta) return ''
    if (c.tipo === 'grupo') {
      const e = ['position:absolute', 'left:0', 'top:0', `width:${px(lienzo.ancho)}`, `height:${px(lienzo.alto)}`, `transform-origin:${px(c.x)} ${px(c.y)}`, ...comun(c)]
      if (c.giro) e.push(`transform:rotate(${c.giro}deg)`)
      return `<div style="${e.join(';')}">${c.capas.map((h) => capa(h, fuera + alcancePropio(c))).join('')}</div>`
    }
    if (c.tipo === 'forma') {
      const e = [...enSitio(c), `width:${px(c.ancho)}`, `height:${px(c.alto)}`, 'box-sizing:border-box', ...comun(c)]
      const radio = c.forma === 'circulo' ? '50%' : c.forma === 'pildora' || c.forma === 'linea' ? px(Math.min(c.ancho, c.alto) / 2) : c.radio ? px(c.radio) : ''
      if (radio) e.push(`border-radius:${radio}`)
      const fondos: string[] = []
      if (c.cristal) {
        const k = c.cristal
        // El vidrio: el reflejo de arriba, el tinte y, si lleva, su relleno debajo.
        fondos.push(`linear-gradient(180deg, ${conAlfa('#ffffff', 0.55 * (k.reflejo ?? 0.5))} 0%, ${conAlfa('#ffffff', 0.12 * (k.reflejo ?? 0.5))} 42%, rgba(255,255,255,0) 60%)`)
        fondos.push(`linear-gradient(${conAlfa(k.tinte, k.opacidad ?? 0.35)}, ${conAlfa(k.tinte, k.opacidad ?? 0.35)})`)
      }
      if (c.relleno) {
        if (c.relleno2) fondos.push(GRANO_DEGRADADO, `linear-gradient(${c.angulo ?? 90}deg, ${c.relleno}, ${c.relleno2})`)
        else fondos.push(`linear-gradient(${c.relleno}, ${c.relleno})`)
      }
      if (fondos.length) e.push(`background:${fondos.join(', ')}`)
      if (c.borde) e.push(`border:${px(c.borde)} solid ${c.colorBorde ?? '#ffffff'}`)
      else if (c.cristal) e.push(`border:${px(1.5)} solid ${conAlfa('#ffffff', 0.55)}`)
      const dentro: string[] = []
      if (c.cristal) dentro.push(`inset 0 ${px(1.5)} 0 ${conAlfa('#ffffff', 0.6)}`)
      if (c.brilloDentro) dentro.push(`inset 0 0 ${px(radioBrillo(c.brilloDentro))} ${conAlfa(c.colorBrilloDentro ?? '#ffffff', 0.4 + 0.6 * c.brilloDentro)}`)
      if (dentro.length) e.push(`box-shadow:${dentro.join(', ')}`)
      return `<div${llega(c, fuera)} style="${e.join(';')}"></div>`
    }
    if (c.tipo === 'imagen') {
      const url = recursos.imagen(c.medio)
      if (!url) return ''
      const e = [...enSitio(c), 'display:block', `height:${px(c.alto)}`, 'width:auto', 'box-sizing:border-box', ...comun(c)]
      if (c.radio) e.push(`border-radius:${px(c.radio)}`)
      if (c.borde) e.push(`border:${px(c.borde)} solid ${c.colorBorde ?? '#ffffff'}`)
      if (c.brilloDentro) e.push(`box-shadow:inset 0 0 ${px(radioBrillo(c.brilloDentro))} ${conAlfa(c.colorBrilloDentro ?? '#ffffff', 0.4 + 0.6 * c.brilloDentro)}`)
      return `<img${llega(c, fuera)} src="${escaparHtml(url)}" style="${e.join(';')}" />`
    }
    // Un texto: la caja (su sitio, su caja de color y los filtros) y la letra dentro (con su degradado y su contorno).
    const familia = recursos.familia(c.fuente) ?? 'Arial'
    const deGrupos = fuera
    const caja = [...enSitio(c), ...comun(c), `text-align:${c.alineacion === 'izquierda' ? 'left' : c.alineacion === 'derecha' ? 'right' : 'center'}`]
    if (c.anchoMax) caja.push(`width:max-content`, `max-width:${px(c.anchoMax)}`)
    if (c.caja) caja.push(`background:${c.caja.color}`, `border-radius:${px(c.caja.radio)}`, `padding:${px(c.caja.margenY)} ${px(c.caja.margenX)}`)
    const letra: string[] = [
      `font-family:'${familia.replace(/'/g, '')}', Arial, sans-serif`,
      `font-size:${px(c.tamano)}`,
      `font-weight:${c.peso}`,
      `line-height:${c.interlinea ?? 1.15}`,
      'display:block',
      'font-synthesis-weight:none',
      c.anchoMax ? 'white-space:pre-wrap;overflow-wrap:break-word' : 'white-space:pre'
    ]
    if (c.color2) letra.push(`background:linear-gradient(${c.angulo ?? 90}deg, ${c.color}, ${c.color2})`, '-webkit-background-clip:text', 'background-clip:text', 'color:transparent')
    else letra.push(`color:${c.color}`)
    if (c.cursiva) letra.push('font-style:italic')
    if (c.mayusculas) letra.push('text-transform:uppercase')
    if (c.espaciado) letra.push(`letter-spacing:${c.espaciado}em`)
    if (c.contorno) letra.push(`-webkit-text-stroke:${px(c.contorno)} ${c.colorContorno ?? '#000000'}`, 'paint-order:stroke fill')
    return `<div${llega(c, deGrupos)} style="${caja.join(';')}"><span style="${letra.join(';')}">${escaparHtml(c.texto)}</span></div>`
  }

  // Una parte dibuja solo su capa, pero las demás siguen ahí sin verse: así se miden igual y todas las partes salen con
  // el mismo margen que el gráfico entero (y caen en su sitio).
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${recursos.fuentesCss}
html,body{margin:0;padding:0;background:transparent;}
body{display:inline-block;}
#marco{display:inline-block;padding:${px(pad)};}
#grafico{position:relative;width:${px(lienzo.ancho)};height:${px(lienzo.alto)};overflow:visible;isolation:isolate;}
</style></head><body><div id="marco"><div id="grafico">${capas.map((c, i) => (solo === undefined || i === solo ? capa(c) : `<div style="visibility:hidden">${capa(c)}</div>`)).join('')}</div></div></body></html>`
}

/**
 * Las capas (de arriba del todo, sin las ocultas) que se ponen cada una como su capa del video, si el gráfico se anima
 * por partes: un gráfico por capas con dos o más, alguna con su entrada o su retraso. Si no, null.
 */
export function partesDeGrafico(g: Grafico): number[] | null {
  if (g.parte || !g.capas || g.capas.length < 2) return null
  if (!g.capas.some((c) => c.entrada || c.retraso)) return null
  const visibles = g.capas.map((c, i) => (c.oculta ? -1 : i)).filter((i) => i >= 0)
  return visibles.length >= 2 ? visibles : null
}

/** La parte `capa` de un gráfico (para dibujarla sola, con el tamaño del entero). */
export function parteDeGrafico(g: Grafico, grupo: string, capa: number): Grafico {
  return { ...g, parte: { grupo, capa } }
}

/** Una parte de un gráfico ya dibujada: qué capa del diseño es, su medio y el ancho que le toca. */
export interface ParteDibujada {
  capa: number
  medio: string
  ancho: number
  grafico: Grafico
}

/** Las capas del video que son partes del mismo gráfico que `grupo` (en el orden de sus capas del diseño). */
export function capasDeGrupo<T extends { grafico?: Grafico }>(capas: T[] | undefined, grupo: string): T[] {
  return (capas ?? []).filter((c) => c.grafico?.parte?.grupo === grupo).sort((a, b) => a.grafico!.parte!.capa - b.grafico!.parte!.capa)
}

/**
 * Un trozo de cristal de un gráfico, para desenfocar lo que tiene detrás (el video): todo en fracciones del dibujo del
 * gráfico (su PNG, con el margen), así vale a cualquier tamaño. `x`, `y`: su centro; `w`, `h`: su caja sin girar;
 * `rx`, `ry`: el radio de sus esquinas (en fracciones del ancho y del alto del dibujo); `elipse`: un círculo (estirado);
 * `giro`: grados; `desenfoque`: cuánto desenfoca (sigma, en fracciones del ancho del dibujo).
 */
export interface ZonaCristal {
  x: number
  y: number
  w: number
  h: number
  rx: number
  ry: number
  elipse: boolean
  giro: number
  desenfoque: number
}

/** Sin "desenfoque" en su cristal, lo que desenfoca (píxeles de diseño). */
export const DESENFOQUE_CRISTAL = 24

/**
 * Los cristales de un gráfico por capas que desenfocan lo de detrás (los de una parte, si es una parte). Vacío si no
 * hay (o si todos llevan "desenfoque": 0). El dibujo del gráfico no puede desenfocar el video (es una imagen aparte):
 * lo hacen el monitor y el MP4 con estas zonas.
 */
export function zonasCristal(g: Grafico): ZonaCristal[] {
  if (!g.capas?.length || !g.lienzo) return []
  const pad = margenDibujado(g.capas, g.lienzo, g.margen)
  const W = g.lienzo.ancho + 2 * pad
  const H = g.lienzo.alto + 2 * pad
  const zonas: ZonaCristal[] = []
  // Un grupo gira (con sus capas) alrededor de su punto: el centro de cada capa de dentro se mueve con él.
  const girar = (x: number, y: number, px: number, py: number, grados: number) => {
    const a = (grados * Math.PI) / 180
    const dx = x - px
    const dy = y - py
    return { x: px + dx * Math.cos(a) - dy * Math.sin(a), y: py + dx * Math.sin(a) + dy * Math.cos(a) }
  }
  const recorrer = (capas: CapaGrafico[], giros: { x: number; y: number; giro: number }[]) => {
    for (const c of capas) {
      if (c.oculta || (c.opacidad !== undefined && c.opacidad <= 0.02)) continue
      if (c.tipo === 'grupo') {
        recorrer(c.capas, c.giro ? [...giros, { x: c.x, y: c.y, giro: c.giro }] : giros)
        continue
      }
      if (c.tipo !== 'forma' || !c.cristal) continue
      const d = c.cristal.desenfoque ?? DESENFOQUE_CRISTAL
      if (d <= 0.05) continue
      let p = { x: c.x, y: c.y }
      let giro = c.giro ?? 0
      for (let k = giros.length - 1; k >= 0; k--) {
        p = girar(p.x, p.y, giros[k].x, giros[k].y, giros[k].giro)
        giro += giros[k].giro
      }
      const r = c.forma === 'pildora' || c.forma === 'linea' ? Math.min(c.ancho, c.alto) / 2 : c.forma === 'rectangulo' ? Math.min(c.radio ?? 0, Math.min(c.ancho, c.alto) / 2) : 0
      zonas.push({
        x: redondo((pad + p.x) / W, 10000),
        y: redondo((pad + p.y) / H, 10000),
        w: redondo(c.ancho / W, 10000),
        h: redondo(c.alto / H, 10000),
        rx: redondo(r / W, 10000),
        ry: redondo(r / H, 10000),
        elipse: c.forma === 'circulo',
        giro: redondo(giro, 100),
        desenfoque: redondo(d / W, 100000)
      })
    }
  }
  const capas = g.parte ? g.capas.slice(g.parte.capa, g.parte.capa + 1) : g.capas
  recorrer(capas, [])
  return zonas
}

/** Una capa dentro de las de un gráfico (con las de los grupos): su camino de índices, desde las de arriba del todo. */
export type RutaCapa = number[]

/** La capa de `ruta`, o undefined si ya no está (se quitó o se movió). */
export function capaEnRuta(capas: CapaGrafico[] | undefined, ruta: RutaCapa | null | undefined): CapaGrafico | undefined {
  if (!capas || !ruta?.length) return undefined
  let l: CapaGrafico[] = capas
  let c: CapaGrafico | undefined
  for (const [k, i] of ruta.entries()) {
    c = l[i]
    if (!c) return undefined
    if (k < ruta.length - 1) {
      if (c.tipo !== 'grupo') return undefined
      l = c.capas
    }
  }
  return c
}

/** Las capas con la de `ruta` cambiada (o quitada, si `cambio` da null), sin tocar las demás. */
export function conCapaCambiada(capas: CapaGrafico[], ruta: RutaCapa, cambio: (c: CapaGrafico) => CapaGrafico | null): CapaGrafico[] {
  const [i, ...resto] = ruta
  const r: CapaGrafico[] = []
  capas.forEach((c, j) => {
    if (j !== i) r.push(c)
    else if (!resto.length) {
      const nueva = cambio(c)
      if (nueva) r.push(nueva)
    } else if (c.tipo === 'grupo') r.push({ ...c, capas: conCapaCambiada(c.capas, resto, cambio) })
    else r.push(c)
  })
  return r
}

/**
 * Las capas con la de `ruta` llevada al puesto `hasta` dentro de su grupo (o de las de arriba del todo): 0 es la de
 * debajo de todo. Las demás se corren. Si `hasta` se sale, se queda en la punta.
 */
export function conCapaLlevada(capas: CapaGrafico[], ruta: RutaCapa, hasta: number): CapaGrafico[] {
  if (ruta.length > 1) {
    const [i, ...resto] = ruta
    return capas.map((c, j) => (j === i && c.tipo === 'grupo' ? { ...c, capas: conCapaLlevada(c.capas, resto, hasta) } : c))
  }
  const i = ruta[0]
  if (i < 0 || i >= capas.length) return capas
  const destino = Math.max(0, Math.min(capas.length - 1, Math.round(hasta)))
  if (destino === i) return capas
  const l = [...capas]
  const [c] = l.splice(i, 1)
  l.splice(destino, 0, c)
  return l
}

/** Dónde se ve una capa de un gráfico dentro de su dibujo, para elegirla y moverla en el monitor. */
export interface CajaCapa {
  ruta: RutaCapa
  /** El centro y el tamaño, en fracciones del dibujo (el PNG, con su margen). Aproximado en los textos. */
  x: number
  y: number
  w: number
  h: number
  /** Cómo se ve girada (la suya más la de sus grupos), en grados. */
  giro: number
  /** El giro de sus grupos: un arrastre en el dibujo se lleva a sus ejes girándolo al revés. */
  giroGrupos: number
  bloqueada: boolean
}

/**
 * Las cajas de las capas de un gráfico por capas que se ven (las de una parte, si es una parte), de abajo arriba: la
 * última es la de encima. Un grupo no tiene caja: se eligen las capas de dentro. Vacío si no es por capas.
 */
export function cajasDeCapas(g: Grafico): CajaCapa[] {
  if (!g.capas?.length || !g.lienzo) return []
  const pad = margenDibujado(g.capas, g.lienzo, g.margen)
  const W = g.lienzo.ancho + 2 * pad
  const H = g.lienzo.alto + 2 * pad
  const cajas: CajaCapa[] = []
  const girar = (x: number, y: number, px: number, py: number, grados: number) => {
    const a = (grados * Math.PI) / 180
    const dx = x - px
    const dy = y - py
    return { x: px + dx * Math.cos(a) - dy * Math.sin(a), y: py + dx * Math.sin(a) + dy * Math.cos(a) }
  }
  const recorrer = (capas: CapaGrafico[], base: RutaCapa, giros: { x: number; y: number; giro: number }[], bloqueada: boolean) => {
    capas.forEach((c, i) => {
      if (c.oculta) return
      const ruta = [...base, i]
      if (c.tipo === 'grupo') {
        recorrer(c.capas, ruta, c.giro ? [...giros, { x: c.x, y: c.y, giro: c.giro }] : giros, bloqueada || Boolean(c.bloqueada))
        return
      }
      let p = { x: c.x, y: c.y }
      let giroGrupos = 0
      for (let k = giros.length - 1; k >= 0; k--) {
        p = girar(p.x, p.y, giros[k].x, giros[k].y, giros[k].giro)
        giroGrupos += giros[k].giro
      }
      const m = mitades(c)
      cajas.push({
        ruta,
        x: redondo((pad + p.x) / W, 10000),
        y: redondo((pad + p.y) / H, 10000),
        w: redondo(Math.max(8, 2 * m.w) / W, 10000),
        h: redondo(Math.max(8, 2 * m.h) / H, 10000),
        giro: redondo((c.giro ?? 0) + giroGrupos, 100),
        giroGrupos: redondo(giroGrupos, 100),
        bloqueada: bloqueada || Boolean(c.bloqueada)
      })
    })
  }
  if (g.parte) {
    const c = g.capas[g.parte.capa]
    if (c) recorrer([c], [], [], false)
    for (const k of cajas) k.ruta[0] = g.parte.capa
  } else recorrer(g.capas, [], [], false)
  return cajas
}

/** El tamaño del dibujo de un gráfico por capas (el lienzo con su margen), en píxeles de diseño. Null si no es por capas. */
export function tamanoDibujo(g: Grafico): { ancho: number; alto: number } | null {
  if (!g.capas?.length || !g.lienzo) return null
  const pad = margenDibujado(g.capas, g.lienzo, g.margen)
  return { ancho: g.lienzo.ancho + 2 * pad, alto: g.lienzo.alto + 2 * pad }
}

/**
 * La capa que se ve en el punto (u, v) del dibujo (fracciones, desde arriba a la izquierda): la de más encima cuya caja
 * lo tiene. Null si no hay ninguna ahí.
 */
export function capaEnPunto(g: Grafico, u: number, v: number): CajaCapa | null {
  const t = tamanoDibujo(g)
  if (!t) return null
  const cajas = cajasDeCapas(g)
  for (let k = cajas.length - 1; k >= 0; k--) {
    const c = cajas[k]
    const a = (-c.giro * Math.PI) / 180
    const dx = (u - c.x) * t.ancho
    const dy = (v - c.y) * t.alto
    const lx = dx * Math.cos(a) - dy * Math.sin(a)
    const ly = dx * Math.sin(a) + dy * Math.cos(a)
    if (Math.abs(lx) <= (c.w * t.ancho) / 2 && Math.abs(ly) <= (c.h * t.alto) / 2) return c
  }
  return null
}

/**
 * Un arrastre en el dibujo (píxeles de diseño, en sus ejes) llevado a los ejes de una capa que está en grupos girados
 * `giroGrupos` grados: lo que hay que sumarle a su x, y.
 */
export function arrastreEnCapa(dx: number, dy: number, giroGrupos: number): { dx: number; dy: number } {
  if (!giroGrupos) return { dx, dy }
  const a = (-giroGrupos * Math.PI) / 180
  return { dx: dx * Math.cos(a) - dy * Math.sin(a), dy: dx * Math.sin(a) + dy * Math.cos(a) }
}

/**
 * El gráfico con el margen con que de verdad se dibujó: `anchoPx` es el ancho del dibujo y `escala` los píxeles por
 * píxel de diseño. Si el margen creció al dibujar, queda en "margen"; si no, sin él.
 */
export function conMargen(g: Grafico, anchoPx: number, escala: number): Grafico {
  const { margen: _m, ...sin } = g
  if (!g.capas?.length || !g.lienzo || !(escala > 0)) return sin
  const m = redondo((anchoPx / escala - g.lienzo.ancho) / 2, 100)
  // El ancho del dibujo va en píxeles enteros: menos de un píxel de diseño de más es el redondeo.
  return m > margenCapas(g.capas, g.lienzo) + 1 ? { ...sin, margen: m } : sin
}

/** Un nombre de grupo nuevo para las partes de un gráfico. */
export function grupoNuevo(): string {
  return `partes-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

/** Si un medio es el dibujo de un gráfico (no se muestra en la biblioteca: se cambia desde su capa). */
export function esDibujoGrafico(ruta: string): boolean {
  return /[\\/]graficos[\\/]grafico-[0-9a-f]+\.png$/i.test(ruta)
}

/** Un resumen corto de un gráfico (para la lista de capas y para el agente). */
export function resumenGrafico(g: Grafico): string {
  const textos = textosVisibles(g).map((e) => e.texto.replace(/\s+/g, ' ').trim())
  return textos.join(' · ').slice(0, 80) || 'Gráfico'
}

/** Las plantillas para empezar (se cambia todo después). `marca` y `marca2` se cambian por los colores de la marca. */
export const PLANTILLAS_GRAFICO: { id: string; nombre: string; ancho: number; y: number; grafico: Grafico }[] = [
  {
    id: 'tarjeta',
    nombre: 'Tarjeta con palabra clave',
    ancho: 0.62,
    y: 0.5,
    grafico: {
      disposicion: 'columna',
      alinear: 'centro',
      separacion: 8,
      margenX: 56,
      margenY: 36,
      fondo: { color: 'marca' as unknown as string, radio: 36 },
      sombra: 0.5,
      elementos: [
        { tipo: 'texto', texto: 'Palabra clave', tamano: 84, peso: 900, color: '#ffffff', mayusculas: true },
        { tipo: 'texto', texto: 'Una frase que la explica', tamano: 40, peso: 400, color: '#ffffff' }
      ]
    }
  },
  {
    id: 'nombre',
    nombre: 'Rótulo de nombre',
    ancho: 0.6,
    y: 0.78,
    grafico: {
      disposicion: 'columna',
      alinear: 'izquierda',
      separacion: 4,
      margenX: 36,
      margenY: 22,
      fondo: { color: '#ffffff', radio: 12 },
      acento: { lado: 'izquierda', color: 'marca' as unknown as string, grosor: 14 },
      sombra: 0.35,
      elementos: [
        { tipo: 'texto', texto: 'Nombre Apellido', tamano: 56, peso: 800, color: '#111111' },
        { tipo: 'texto', texto: 'Cargo o empresa', tamano: 36, peso: 400, color: '#555555' }
      ]
    }
  },
  {
    id: 'boton',
    nombre: 'Botón de acción',
    ancho: 0.56,
    y: 0.82,
    grafico: {
      disposicion: 'fila',
      alinear: 'centro',
      separacion: 18,
      margenX: 52,
      margenY: 26,
      fondo: { color: 'marca' as unknown as string, color2: 'marca2' as unknown as string, angulo: 90, radio: 200 },
      sombra: 0.55,
      elementos: [{ tipo: 'texto', texto: 'Escríbenos hoy', tamano: 60, peso: 800, color: '#ffffff' }]
    }
  },
  {
    id: 'resaltado',
    nombre: 'Frase con palabra resaltada',
    ancho: 0.8,
    y: 0.3,
    grafico: {
      disposicion: 'columna',
      alinear: 'centro',
      separacion: 10,
      margenX: 0,
      margenY: 0,
      elementos: [
        { tipo: 'texto', texto: 'Lo que más importa', tamano: 64, peso: 800, color: '#ffffff', contorno: 3, colorContorno: '#000000' },
        { tipo: 'texto', texto: 'ES ESTO', tamano: 92, peso: 900, color: '#111111', caja: { color: '#ffd60a', radio: 14, margenX: 24, margenY: 4 } }
      ]
    }
  },
  {
    id: 'cristal',
    nombre: 'Cristal con texto brillante',
    ancho: 0.72,
    y: 0.4,
    grafico: {
      disposicion: 'columna',
      alinear: 'centro',
      separacion: 0,
      margenX: 0,
      margenY: 0,
      elementos: [],
      lienzo: { ancho: 760, alto: 220 },
      capas: [
        {
          tipo: 'forma',
          nombre: 'Cristal',
          forma: 'pildora',
          x: 380,
          y: 110,
          ancho: 720,
          alto: 180,
          cristal: { tinte: 'marca', opacidad: 0.4, reflejo: 0.5 },
          brilloDentro: 0.5,
          sombra: 0.4
        },
        {
          tipo: 'texto',
          nombre: 'Texto',
          texto: 'PALABRA',
          x: 380,
          y: 110,
          tamano: 110,
          peso: 900,
          color: '#ffffff',
          color2: 'marca2',
          angulo: 180,
          brillo: 0.6,
          colorBrillo: 'marca'
        }
      ]
    }
  }
]

/** Una plantilla con los colores de la marca puestos. */
export function plantillaConMarca(g: Grafico, marca: { primary?: string; secondary?: string }): Grafico {
  const p = color(marca.primary, '#1d4ed8')
  const s = color(marca.secondary, p)
  const cambiar = (v: string) => (v === 'marca' ? p : v === 'marca2' ? s : v)
  const copia = JSON.parse(JSON.stringify(g)) as Grafico
  if (copia.fondo) {
    copia.fondo.color = cambiar(copia.fondo.color)
    if (copia.fondo.color2) copia.fondo.color2 = cambiar(copia.fondo.color2)
  }
  if (copia.acento) copia.acento.color = cambiar(copia.acento.color)
  for (const e of copia.elementos) if (e.tipo === 'texto') e.color = cambiar(e.color)
  for (const c of capasPlanas(copia.capas)) {
    if (c.tipo === 'texto') {
      c.color = cambiar(c.color)
      if (c.color2) c.color2 = cambiar(c.color2)
    }
    if (c.tipo === 'forma') {
      if (c.relleno) c.relleno = cambiar(c.relleno)
      if (c.relleno2) c.relleno2 = cambiar(c.relleno2)
    }
    if (c.cristal) c.cristal.tinte = cambiar(c.cristal.tinte)
    if (c.colorBrillo) c.colorBrillo = cambiar(c.colorBrillo)
    if (c.colorBorde) c.colorBorde = cambiar(c.colorBorde)
    if (c.colorBrilloDentro) c.colorBrilloDentro = cambiar(c.colorBrilloDentro)
  }
  return normalizarGrafico(copia) ?? g
}

/**
 * Un gráfico con un cambio encima (lo que pide el agente con cambiar_grafico): los campos de `cambio` mandan (`fondo`,
 * `acento` se mezclan con los de antes; `null` los quita; `elementos` va entero) y `textos` cambia los textos en orden.
 */
export function graficoCambiado(actual: Grafico, cambio?: Record<string, unknown>, textos?: string[]): Grafico | null {
  const base = JSON.parse(JSON.stringify(actual)) as Record<string, unknown>
  for (const [k, v] of Object.entries(cambio ?? {})) {
    if (v === null) delete base[k]
    else if ((k === 'fondo' || k === 'acento') && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object') base[k] = { ...(base[k] as object), ...(v as object) }
    else base[k] = v
  }
  if (textos?.length) {
    let i = 0
    if (Array.isArray(base.capas) && base.capas.length) {
      // Por capas: los textos en el orden de la lista (de abajo arriba, con los de los grupos donde van).
      for (const c of capasPlanas(base.capas as CapaGrafico[])) if (c.tipo === 'texto' && i < textos.length) c.texto = textos[i++]
    } else base.elementos = (base.elementos as ElementoGrafico[]).map((e) => (e.tipo === 'texto' && i < textos.length ? { ...e, texto: textos[i++] } : e))
  }
  return normalizarGrafico(base)
}

/**
 * Antes de aplicar lo que pidió el agente: dibuja los gráficos que pone (anadir_grafico) o cambia (cambiar_grafico) y
 * deja en cada operación su medio (y, al cambiar, el diseño final y cuánto cambió el ancho del dibujo). Devuelve los
 * que no se pudieron dibujar.
 */
export async function prepararGraficos(
  ops: OperacionTL[],
  tl: Timeline,
  /** `letras`: las que trae un estilo y el proyecto aún no tiene (van además de las del proyecto). */
  dibujar: (g: Grafico, letras?: LetraTL[]) => Promise<{ medio: string; ancho: number; grafico: Grafico }>,
  anchoDeMedio: (medio: string) => number | undefined,
  /** Un estilo de la biblioteca por su nombre o id, con sus textos y la marca del proyecto (ver shared/estilografico.ts). */
  estiloDe?: (
    clave: string,
    textos?: string[]
  ) => Promise<{ grafico: Grafico; letras?: LetraTL[]; capa?: { y: number; escala: number; duracion: number; entrada?: string } } | null>
): Promise<string[]> {
  const fallos: string[] = []
  for (const o of ops) {
    try {
      // Con "estilo": el diseño es el del estilo (con sus textos), y su altura, entrada y duración las del estilo si el
      // agente no dijo otras. Sin ese estilo, la operación no se aplica (no se pone un rótulo cualquiera).
      let escalaEstilo = 1
      if (o.op === 'anadir_grafico' && o.estilo) {
        const e = await estiloDe?.(o.estilo, o.textos)
        if (!e) {
          fallos.push(`No hay un estilo «${o.estilo}» en la biblioteca.`)
          continue
        }
        o.grafico = e.grafico
        if (e.letras?.length) o.letras = e.letras
        if (e.capa) {
          if (o.y === undefined) o.y = e.capa.y
          if (o.duracion === undefined) o.duracion = e.capa.duracion
          if (e.capa.entrada) o.entrada ??= e.capa.entrada as NonNullable<typeof o.entrada>
          if (o.ancho === undefined) escalaEstilo = e.capa.escala
        }
      }
      if (o.op === 'anadir_grafico') {
        // Animado por partes: cada capa del diseño se dibuja sola (con el tamaño del entero) y va a su capa del video.
        const partes = partesDeGrafico(o.grafico)
        if (partes) {
          const grupo = grupoNuevo()
          const hechas: ParteDibujada[] = []
          for (const i of partes) {
            const r = await dibujar(parteDeGrafico(o.grafico, grupo, i), o.letras)
            hechas.push({ capa: i, medio: r.medio, ancho: r.ancho, grafico: r.grafico })
          }
          o.partes = hechas
          o.medio = hechas[0].medio
          o.anchoReal = Math.min(1, hechas[0].ancho * escalaEstilo)
          continue
        }
        const r = await dibujar(o.grafico, o.letras)
        o.medio = r.medio
        o.anchoReal = Math.min(1, r.ancho * escalaEstilo)
        o.grafico = r.grafico
      } else if (o.op === 'cambiar_grafico') {
        const c = tl.capas?.[Math.round(o.capa_n) - 1]
        if (!c?.grafico) continue
        const { parte, ...entero } = c.grafico
        // `parte` no la cambia el agente: es de cada capa del video.
        const { parte: _p, ...cambio } = o.grafico ?? {}
        const cambiado = graficoCambiado(entero, o.grafico ? cambio : undefined, o.textos)
        if (!cambiado) throw new Error('el gráfico quedaría vacío')
        // Una parte: el diseño nuevo vale para todas, y cada una vuelve a dibujar su capa (si sigue existiendo).
        const final = parte && cambiado.capas && parte.capa < cambiado.capas.length ? parteDeGrafico(cambiado, parte.grupo, parte.capa) : cambiado
        const r = await dibujar(final)
        o.medio = r.medio
        o.final = r.grafico
        const antes = anchoDeMedio(c.fuente)
        const ahora = anchoDeMedio(r.medio)
        if (antes && ahora) o.escalaAncho = ahora / antes
        if (final.parte) {
          const hermanas: { id: string; medio: string; grafico: Grafico }[] = []
          for (const h of capasDeGrupo(tl.capas, final.parte.grupo)) {
            if (h.id === c.id || h.grafico!.parte!.capa >= cambiado.capas!.length) continue
            const rh = await dibujar(parteDeGrafico(cambiado, final.parte.grupo, h.grafico!.parte!.capa))
            hermanas.push({ id: h.id, medio: rh.medio, grafico: rh.grafico })
          }
          if (hermanas.length) o.hermanas = hermanas
        }
      }
    } catch (e) {
      fallos.push(e instanceof Error ? e.message : String(e))
    }
  }
  return fallos
}
