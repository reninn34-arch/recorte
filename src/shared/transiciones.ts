import type { TransicionClip } from './timeline'

/**
 * Cómo se ve en el monitor una transición, cuadro a cuadro, con las mismas fórmulas que `xfade` de FFmpeg (el MP4):
 * el clip que entra y el que sale (su último cuadro, quieto, como en el MP4) como dos capas con su desplazamiento,
 * escala, opacidad, máscara y recorte, y el color del fondo. Así el monitor y el video exportado coinciden.
 *
 * `q` va de 0 (empieza) a 1 (ya entró). FFmpeg usa `progress` = 1 − q.
 */

export interface CapaTransicion {
  /** Desplazamiento en fracciones del cuadro. */
  x: number
  y: number
  escalaX: number
  escalaY: number
  opacidad: number
  /** Una `mask-image` de CSS (alfa = cuánto se ve), o nada. */
  mascara?: string
  /** Un `clip-path` de CSS, o nada. */
  recorte?: string
  /** Cuánto pasa a blanco y negro (0 a 1). */
  gris: number
  /** Desenfoque horizontal (fracción del ancho del cuadro) y su corrimiento a la izquierda. */
  desenfoqueX: number
  visible: boolean
  /** Desde dónde escala (fracciones del cuadro); sin él, el centro. */
  origen?: [number, number]
  /** La nube: cuánto entró (q). La máscara la pinta el monitor con nubeAlfa (en un lienzo), la misma fórmula del MP4. */
  nube?: number
  mosaico?: { columnas: number; filas: number; q: number; entrada: boolean }
  /** Giro en grados (en el sentido del reloj), desde el centro. */
  giro?: number
  /** Desenfoque parejo, en fracciones del ancho del cuadro (la estela de «empujar rápido», aproximada). */
  borroso?: number
}

export interface VistaTransicion {
  entra: CapaTransicion
  sale: CapaTransicion
  /** El color de debajo de las dos (negro, o blanco al pasar por blanco). */
  fondo: string
  /** La que sale va encima (destapar, cerrar, aplastar). */
  saleEncima: boolean
}

const quieta = (): CapaTransicion => ({ x: 0, y: 0, escalaX: 1, escalaY: 1, opacidad: 1, gris: 0, desenfoqueX: 0, visible: true })

const pinza = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
/** El `smoothstep` de FFmpeg. */
export function smoothstep(e0: number, e1: number, x: number): number {
  const t = pinza((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Paradas de un degradado de máscara: alfa en cada posición (0 a 1) de su recorrido. */
function paradas(alfa: (u: number) => number, n = 40, unidad = '%', escala = 100): string {
  const xs: string[] = []
  for (let i = 0; i <= n; i++) {
    const u = i / n
    xs.push(`rgba(0,0,0,${pinza(alfa(u), 0, 1).toFixed(4)}) ${(u * escala).toFixed(3)}${unidad}`)
  }
  return xs.join(', ')
}

/**
 * Pasar por negro o por blanco: cuánto se ve del que sale y del que entra a lo largo de la transición (49 puntos, de
 * q = 0 a 1), medido en el `fadeblack` de FFmpeg cuadro a cuadro (su código no da exactamente esto).
 */
const PASO_COLOR_SALE = [1.000, 0.941, 0.835, 0.697, 0.531, 0.370, 0.217, 0.083, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
const PASO_COLOR_ENTRA = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.008, 0.028, 0.055, 0.071, 0.098, 0.126, 0.154, 0.189, 0.217, 0.256, 0.283, 0.323, 0.362, 0.394, 0.433, 0.472, 0.504, 0.543, 0.583, 0.618, 0.657, 0.685, 0.717, 0.744, 0.772, 0.791, 0.819, 0.839, 0.858, 0.886, 0.906, 0.925, 0.953, 0.972, 1]
function enTabla(tabla: number[], q: number): number {
  const x = pinza(q, 0, 1) * (tabla.length - 1)
  const i = Math.min(tabla.length - 2, Math.floor(x))
  return tabla[i] + (tabla[i + 1] - tabla[i]) * (x - i)
}

export function vistaTransicion(tipo: TransicionClip | undefined, q0: number, ancho = 1920, alto = 1080): VistaTransicion {
  const q = pinza(q0, 0, 1)
  const P = 1 - q
  const entra = quieta()
  const sale = quieta()
  const v: VistaTransicion = { entra, sale, fondo: '#000', saleEncima: false }
  // Una máscara con borde suave en una dirección: alfa(u) del que entra, u de 0 a 1 por el cuadro.
  const lineal = (hacia: string, alfa: (u: number) => number) => (entra.mascara = `linear-gradient(${hacia}, ${paradas(alfa)})`)
  switch (tipo) {
    case 'a-negro':
    case 'destello': {
      // El que entra, encima con su peso; el que sale, debajo, con el suyo (sobre el fondo).
      entra.opacidad = enTabla(PASO_COLOR_ENTRA, q)
      sale.opacidad = entra.opacidad < 1 ? pinza(enTabla(PASO_COLOR_SALE, q) / (1 - entra.opacidad), 0, 1) : 0
      v.fondo = tipo === 'destello' ? '#fff' : '#000'
      return v
    }
    case 'gris': {
      const s1 = smoothstep(0.8, 1, P)
      const s2 = smoothstep(0.2, 1, P)
      sale.gris = 1 - s1
      entra.gris = s2
      entra.opacidad = 1 - P
      return v
    }
    case 'desenfoque': {
      // Desenfoque horizontal que crece hasta la mitad y baja, mientras se funden.
      const prog = P <= 0.5 ? P * 2 : (1 - P) * 2
      entra.desenfoqueX = sale.desenfoqueX = 0.5 * prog
      entra.opacidad = 1 - P
      return v
    }
    // Empujar: el que entra llega desde un lado y empuja al anterior.
    case 'barrido-izquierda':
      entra.x = P
      sale.x = -q
      return v
    case 'barrido-derecha':
      entra.x = -P
      sale.x = q
      return v
    case 'barrido-arriba':
      entra.y = P
      sale.y = -q
      return v
    case 'barrido-abajo':
      entra.y = -P
      sale.y = q
      return v
    // Tapar: el que entra pasa por encima del anterior, que no se mueve.
    case 'tapar-izquierda':
      entra.x = P
      return v
    case 'tapar-derecha':
      entra.x = -P
      return v
    case 'tapar-arriba':
      entra.y = P
      return v
    case 'tapar-abajo':
      entra.y = -P
      return v
    // Destapar: el anterior se va y deja ver el que entra, quieto debajo.
    case 'destapar-izquierda':
      sale.x = -q
      v.saleEncima = true
      return v
    case 'destapar-derecha':
      sale.x = q
      v.saleEncima = true
      return v
    case 'destapar-arriba':
      sale.y = -q
      v.saleEncima = true
      return v
    case 'destapar-abajo':
      sale.y = q
      v.saleEncima = true
      return v
    // Cortinas: un borde recto.
    case 'cortina-izquierda':
      entra.recorte = `inset(0 0 0 ${(P * 100).toFixed(3)}%)`
      return v
    case 'cortina-derecha':
      entra.recorte = `inset(0 ${(P * 100).toFixed(3)}% 0 0)`
      return v
    case 'cortina-arriba':
      entra.recorte = `inset(${(P * 100).toFixed(3)}% 0 0 0)`
      return v
    case 'cortina-abajo':
      entra.recorte = `inset(0 0 ${(P * 100).toFixed(3)}% 0)`
      return v
    // Barridos suaves: el borde difuminado de FFmpeg (smoothstep de una franja del ancho del cuadro).
    case 'suave-izquierda':
      lineal('to right', (u) => smoothstep(0, 1, 1 + u - 2 * P))
      return v
    case 'suave-derecha':
      lineal('to right', (u) => smoothstep(0, 1, 2 - u - 2 * P))
      return v
    case 'suave-arriba':
      lineal('to bottom', (u) => smoothstep(0, 1, 1 + u - 2 * P))
      return v
    case 'suave-abajo':
      lineal('to bottom', (u) => smoothstep(0, 1, 2 - u - 2 * P))
      return v
    case 'abrir-vertical':
      lineal('to right', (u) => smoothstep(0, 1, 2 - Math.abs(2 * u - 1) - 2 * P))
      return v
    case 'cerrar-vertical':
      lineal('to right', (u) => smoothstep(0, 1, 1 + Math.abs(2 * u - 1) - 2 * P))
      return v
    case 'abrir-horizontal':
      lineal('to bottom', (u) => smoothstep(0, 1, 2 - Math.abs(2 * u - 1) - 2 * P))
      return v
    case 'cerrar-horizontal':
      lineal('to bottom', (u) => smoothstep(0, 1, 1 + Math.abs(2 * u - 1) - 2 * P))
      return v
    case 'reloj': {
      // El ángulo de FFmpeg es atan2(x, y) desde abajo; el de CSS, desde arriba en el sentido del reloj: θ = 180° − α.
      const alfa = (u: number) => {
        const theta = Math.PI - u * 2 * Math.PI
        return smoothstep(0, 1, theta - (P - 0.5) * Math.PI * 2.5)
      }
      entra.mascara = `conic-gradient(from 0deg at 50% 50%, ${paradas(alfa, 120, 'deg', 360)})`
      return v
    }
    case 'circulo-cierra':
      entra.mascara = `radial-gradient(circle farthest-corner at 50% 50%, ${paradas((r) => smoothstep(0, 1, r + 1.5 - 3 * P))})`
      return v
    case 'iris-negro': {
      // Se cierra en un círculo sobre negro hasta la mitad y luego abre el siguiente.
      const r = (2 * Math.abs(P - 0.5)) ** 3
      const quien = P < 0.5 ? entra : sale
      if (P < 0.5) sale.visible = false
      else {
        entra.visible = false
        v.saleEncima = true
      }
      quien.recorte = `circle(${((r * 100) / Math.SQRT2).toFixed(3)}% at 50% 50%)`
      return v
    }
    case 'cuadro-negro': {
      const m = (0.5 - Math.abs(P - 0.5)) * 100
      const quien = P < 0.5 ? entra : sale
      if (P < 0.5) sale.visible = false
      else {
        entra.visible = false
        v.saleEncima = true
      }
      quien.recorte = `inset(${m.toFixed(3)}%)`
      return v
    }
    case 'zoom': {
      // El anterior se mete en el centro (zoom ×1/zf) y el siguiente aparece fundiéndose.
      const zf = smoothstep(0.5, 1, P)
      sale.escalaX = sale.escalaY = 1 / Math.max(zf, 0.0005)
      // FFmpeg toma el píxel de ceil(u·(w−1)): el que queda justo a la derecha y abajo del centro.
      sale.origen = [(Math.ceil(0.5 * (ancho - 1)) + 0.5) / ancho, (Math.ceil(0.5 * (alto - 1)) + 0.5) / alto]
      entra.opacidad = 1 - smoothstep(0, 0.5, P)
      return v
    }
    case 'aplastar-vertical':
      sale.escalaY = P
      sale.visible = P > 0
      v.saleEncima = true
      return v
    case 'aplastar-horizontal':
      sale.escalaX = P
      sale.visible = P > 0
      v.saleEncima = true
      return v
    case 'circulo':
      entra.mascara = `radial-gradient(circle farthest-corner at 50% 50%, ${paradas((r) => 1 - smoothstep(0, 1, r + 3 * P - 1.5))})`
      return v
    case 'mosaico-azul': {
      const grid = { ...dimensionesMosaico(ancho, alto), q }
      entra.mosaico = { ...grid, entrada: true }
      sale.mosaico = { ...grid, entrada: false }
      v.fondo = '#008fe8'
      return v
    }
    case 'nube':
      entra.nube = q
      return v
    // Las propias (ver más abajo). En el monitor con CSS se aproximan; el motor y el MP4 hacen la cuenta exacta.
    case 'giro-derecha':
    case 'giro-izquierda': {
      const d = tipo === 'giro-derecha' ? 1 : -1
      const e = smoothstep(0, 1, q)
      entra.giro = sale.giro = (d * 360 * GIRO.vueltas * e) % 360
      entra.escalaX = entra.escalaY = sale.escalaX = sale.escalaY = 1 - GIRO.encoge * Math.sin(Math.PI * q)
      entra.opacidad = pinza((q - GIRO.mezcla[0]) / (GIRO.mezcla[1] - GIRO.mezcla[0]), 0, 1)
      return v
    }
    case 'onda':
      // Sin forma de ondular en CSS: se funden.
      entra.opacidad = smoothstep(ONDA.mezcla[0], ONDA.mezcla[1], q)
      return v
    case 'borroso-izquierda':
    case 'borroso-derecha':
    case 'borroso-arriba':
    case 'borroso-abajo': {
      const o = smoothstep(0, 1, q)
      const signo = tipo === 'borroso-izquierda' || tipo === 'borroso-arriba' ? -1 : 1
      const eje = tipo === 'borroso-izquierda' || tipo === 'borroso-derecha' ? 'x' : 'y'
      sale[eje] = signo * o
      entra[eje] = signo * (o - 1)
      entra.borroso = sale.borroso = estelaBorroso(q) / 2
      return v
    }
    default:
      // Fundido: B encima con opacidad q.
      entra.opacidad = q
      return v
  }
}

// La distancia al centro ordena las celdas. El resto entero dispersa los bordes sin azar por fotograma.
export function faseMosaico(x: number, y: number, columnas: number, filas: number, q: number) {
  const radio = Math.hypot(x + 0.5 - columnas / 2, y + 0.5 - filas / 2) / Math.hypot(columnas, filas)
  const ruido = ((13 * x * y + 7 * x + 11 * y + 5 * x * x + 3 * y * y) % 47) / 46
  // Hay celdas que se adelantan al frente principal y se ven como chispas sueltas.
  const frente = q <= 0.224 ? -0.3 : 1.22 * Math.sqrt((q - 0.224) / 0.776)
  return frente - 2 * radio - 0.134 + 0.28 * (1 - ruido) ** 4
}
export function dimensionesMosaico(ancho: number, alto: number) {
  const escala = 27 / Math.max(ancho, alto, 1)
  return { columnas: Math.max(1, Math.round(ancho * escala)), filas: Math.max(1, Math.round(alto * escala)) }
}

const tonosMosaico = ['#1077b1', '#1391d4', '#20bef0', '#0087ca']
export function tonoMosaico(x: number, y: number) {
  return tonosMosaico[((x * 17 + y * 31 + x * y * 7) % 43) % 4]
}

// Coordenadas por plano. No usar registros st/ld compartidos por los hilos de xfade.
export function exprMosaico(ancho: number, alto: number) {
  const { columnas: w, filas: h } = dimensionesMosaico(ancho, alto)
  const x = `floor(X*${w}/W)`, y = `floor(Y*${h}/H)`
  const hash = `mod(13*${x}*${y}+7*${x}+11*${y}+5*${x}*${x}+3*${y}*${y},47)`
  const fase = `if(gte(P,0.776),-0.3,1.22*sqrt((0.776-P)/0.776))-2*hypot(${x}+0.5-${w/2},${y}+0.5-${h/2})/${Math.hypot(w,h)}-0.134+0.28*pow(1-${hash}/46,4)`
  // Cuatro muestras evitan que un solo borde tiña una celda completa.
  const muestra = (i: number, j: number) => {
    const u = `floor((${x}+${i})*W/${w})`, v = `floor((${y}+${j})*H/${h})`
    return `if(PLANE,if(eq(PLANE,1),a1(${u},${v}),a2(${u},${v})),a0(${u},${v}))`
  }
  const pixel = `((${muestra(0.25,0.25)}+${muestra(0.75,0.25)}+${muestra(0.25,0.75)}+${muestra(0.75,0.75)})/4)`
  const tono = `mod(mod(${x}*17+${y}*31+${x}*${y}*7,43),4)`
  const azules = tonosMosaico.map(hex => {
    const [r,g,b] = hex.slice(1).match(/../g)!.map(n => parseInt(n,16))
    const l = 0.2126*r + 0.7152*g + 0.0722*b
    return `if(PLANE,if(eq(PLANE,1),${Math.round(128+(b-l)*224/255/1.8556)},${Math.round(128+(r-l)*224/255/1.5748)}),${Math.round(16+l*219/255)})`
  })
  const azul = `if(lt(${tono},2),if(eq(${tono},0),${azules[0]},${azules[1]}),if(eq(${tono},2),${azules[2]},${azules[3]}))`
  return `if(lt(${fase},-0.11),A+(${pixel}-A)*clip((1-P)*6,0,1),if(lt(${fase},0.11),${azul},B))`
}


// ===== La nube: el siguiente entra a manchas suaves =====
// Una textura de nubes hecha con senos (la misma en el monitor y en FFmpeg, sin archivos): donde es más baja, el que
// entra aparece antes. El borde de cada mancha es suave (BORDE_NUBE) y a q = 1 ya se ve entero.

const BORDE_NUBE = 0.15

/** La textura de nubes en (u, v), fracciones del cuadro: de 0 a 1. */
export function texturaNube(u: number, v: number): number {
  return (
    0.5 +
    0.18 *
      (Math.sin(7.1 * u + 2 * Math.sin(5.3 * v)) +
        Math.sin(6.7 * v + 2 * Math.sin(4.9 * u + 1.3)) +
        0.5 * Math.sin(11.3 * (u + v) + 0.7) +
        0.25 * Math.sin(23.7 * u - 17.9 * v + 2.1))
  )
}

/** Cuánto se ve del que entra en (u, v) cuando la nube va por q (0 empieza, 1 ya entró): una rampa del ancho del borde. */
export function nubeAlfa(u: number, v: number, q: number): number {
  return pinza((q * (1 + BORDE_NUBE) - texturaNube(u, v)) / BORDE_NUBE, 0, 1)
}

/**
 * La nube para `xfade=transition=custom`: la misma fórmula, con X/W e Y/H (cada plano con su tamaño) y q = 1 − P. Sin
 * st()/ld(): xfade reparte el cuadro en hilos que comparten esas variables y el borde salía con puntos. Va entre
 * comillas simples en el grafo de filtros (lleva comas).
 */
export const EXPR_NUBE =
  `A+(B-A)*clip(((1-P)*${1 + BORDE_NUBE}-(0.5+0.18*(sin(7.1*X/W+2*sin(5.3*Y/H))+sin(6.7*Y/H+2*sin(4.9*X/W+1.3))+0.5*sin(11.3*(X/W+Y/H)+0.7)+0.25*sin(23.7*X/W-17.9*Y/H+2.1))))/${BORDE_NUBE},0,1)`

// ===== Las transiciones propias: giro, onda y empujar rápido =====
// No son una transición de xfade: el MP4 las hace con filtros de FFmpeg (exportar.ts: filtrosPropia) y el motor con la
// misma cuenta en su sombreador (pintor.ts). muestraPropia es esa cuenta en JS, para las pruebas. Las coordenadas son
// píxeles del plano (X, Y de 0 a W−1, H−1, y hacia abajo).
//   · Giro: el cuadro se encoge (scale con el vecino más cercano), se centra sobre negro (pad) y gira (rotate,
//     bilineal); los dos clips igual, y se funden en línea recta en el medio.
//   · Empujar rápido: los dos clips uno al lado del otro (hstack o vstack), siete recortes que avanzan con
//     aceleración suave, corridos a lo largo del recorrido según la velocidad (crop), y su media (mix): la estela.
//   · Onda: una expresión de xfade (exprPropia), como la nube.

/** Giro: una vuelta entera (con aceleración suave) que encoge el cuadro en la mitad del camino; se funden en el medio. */
export const GIRO = { vueltas: 1, encoge: 0.85, mezcla: [0.4, 0.6] as const }
/** Onda: su altura (fracción del ancho), cuántas ondas caben de arriba abajo y cuánto avanzan. */
export const ONDA = { amplitud: 0.04, ondas: 3, avance: 2, mezcla: [0.35, 0.65] as const }
/** Empujar rápido: la estela (fracción del recorrido) a cada lado, en la mitad del camino; y cuántos recortes. */
export const BORROSO = { estela: 0.12, muestras: 7 }

export type TransicionPropia =
  | 'giro-derecha'
  | 'giro-izquierda'
  | 'onda'
  | 'borroso-izquierda'
  | 'borroso-derecha'
  | 'borroso-arriba'
  | 'borroso-abajo'

export const TRANSICIONES_PROPIAS: TransicionPropia[] = [
  'giro-derecha', 'giro-izquierda', 'onda', 'borroso-izquierda', 'borroso-derecha', 'borroso-arriba', 'borroso-abajo'
]

/** La estela de «empujar rápido» en q, en fracciones del recorrido: proporcional a la velocidad (máxima en el medio). */
export function estelaBorroso(q: number): number {
  return BORROSO.estela * 4 * q * (1 - q)
}

/** Lo que mide el cuadro encogido del giro en q (pares, como los deja scale en 4:2:0) y dónde queda (pad, en pares). */
export function encogidoGiro(q: number, W: number, H: number): { w: number; h: number; x: number; y: number; angulo: number } {
  const s = 1 - GIRO.encoge * Math.sin(Math.PI * q)
  const w = Math.max(2, Math.trunc((W * s) / 2) * 2)
  const h = Math.max(2, Math.trunc((H * s) / 2) * 2)
  const par = (n: number) => Math.floor(n / 2) * 2
  return { w, h, x: par((W - w) / 2), y: par((H - h) / 2), angulo: 2 * Math.PI * GIRO.vueltas * smoothstep(0, 1, q) }
}

/** Dónde empieza cada recorte de «empujar rápido» (en píxeles del recorrido de n, pares, entre 0 y n), como crop. */
export function recortesBorroso(q: number, n: number, adelante: boolean): number[] {
  const o = smoothstep(0, 1, q) * n
  const paso = (estelaBorroso(q) * n) / ((BORROSO.muestras - 1) / 2)
  const xs: number[] = []
  for (let k = 0; k < BORROSO.muestras; k++) {
    const corre = o + (k - (BORROSO.muestras - 1) / 2) * paso
    const x = pinza(redondeoPar(adelante ? corre : n - corre), 0, n)
    xs.push(Math.floor(x / 2) * 2)
  }
  return xs
}

/** Redondeo al entero más cercano, y en los medios al par (el lrint de C, que usa crop). */
function redondeoPar(v: number): number {
  const f = Math.floor(v)
  const d = v - f
  return d > 0.5 || (d === 0.5 && f % 2 !== 0) ? f + 1 : f
}

/**
 * El valor de un píxel (X, Y) de un plano de luz de W×H en q (0 empieza, 1 ya entró). `leer(cual, x, y)` da el píxel
 * del que sale (0) o del que entra (1), con x e y enteros dentro del plano; `negro`, el valor del negro.
 */
export function muestraPropia(
  tipo: TransicionPropia,
  q: number,
  X: number,
  Y: number,
  W: number,
  H: number,
  leer: (cual: 0 | 1, x: number, y: number) => number,
  negro = 0
): number {
  switch (tipo) {
    case 'giro-derecha':
    case 'giro-izquierda': {
      const g = encogidoGiro(q, W, H)
      const a = (tipo === 'giro-derecha' ? 1 : -1) * g.angulo
      const c = Math.cos(a)
      const s = Math.sin(a)
      // rotate: el punto de la entrada que cae en (X, Y), girando alrededor del centro.
      const dx = X - (W - 1) / 2
      const dy = Y - (H - 1) / 2
      const xs = (W - 1) / 2 + dx * c + dy * s
      const ys = (H - 1) / 2 - dx * s + dy * c
      const x1 = Math.floor(xs)
      const y1 = Math.floor(ys)
      if (x1 < -1 || x1 > W || y1 < -1 || y1 > H) return negro
      const fx = xs - x1
      const fy = ys - y1
      const ix = pinza(x1, 0, W - 1)
      const iy = pinza(y1, 0, H - 1)
      const ix1 = Math.min(ix + 1, W - 1)
      const iy1 = Math.min(iy + 1, H - 1)
      // El cuadro encogido y centrado (pad): el vecino más cercano de la fuente, o negro alrededor.
      const encogido = (cual: 0 | 1, px: number, py: number) => {
        const u = px - g.x
        const v = py - g.y
        if (u < 0 || u >= g.w || v < 0 || v >= g.h) return negro
        return leer(cual, Math.min(W - 1, Math.floor(((u + 0.5) * W) / g.w)), Math.min(H - 1, Math.floor(((v + 0.5) * H) / g.h)))
      }
      const bilineal = (cual: 0 | 1) => {
        const s0 = (1 - fx) * encogido(cual, ix, iy) + fx * encogido(cual, ix1, iy)
        const s1 = (1 - fx) * encogido(cual, ix, iy1) + fx * encogido(cual, ix1, iy1)
        return (1 - fy) * s0 + fy * s1
      }
      const w = pinza((q - GIRO.mezcla[0]) / (GIRO.mezcla[1] - GIRO.mezcla[0]), 0, 1)
      return bilineal(0) * (1 - w) + bilineal(1) * w
    }
    case 'onda': {
      const u = X + ONDA.amplitud * W * Math.sin(Math.PI * q) * Math.sin(2 * Math.PI * (ONDA.ondas * Y / H + ONDA.avance * q))
      const w = smoothstep(ONDA.mezcla[0], ONDA.mezcla[1], q)
      const x = Math.trunc(pinza(u + 0.5, 0, W - 1))
      return leer(0, x, Y) * (1 - w) + leer(1, x, Y) * w
    }
    default: {
      const horizontal = tipo === 'borroso-izquierda' || tipo === 'borroso-derecha'
      const adelante = tipo === 'borroso-izquierda' || tipo === 'borroso-arriba'
      const n = horizontal ? W : H
      let suma = 0
      for (const r of recortesBorroso(q, n, adelante)) {
        // La tira: el que sale y luego el que entra (adelante), o al revés.
        const pos = (horizontal ? X : Y) + r
        const primero: 0 | 1 = adelante ? 0 : 1
        const cual: 0 | 1 = pos < n ? primero : ((1 - primero) as 0 | 1)
        const t = pos < n ? pos : pos - n
        suma += horizontal ? leer(cual, t, Y) : leer(cual, X, t)
      }
      return suma / BORROSO.muestras
    }
  }
}

/** smoothstep para las expresiones de FFmpeg (sin variables: xfade reparte el cuadro en hilos). */
function ssExpr(e0: number, e1: number, x: string): string {
  const t = `clip((${x}-${e0})/${e1 - e0},0,1)`
  return `(${t}*${t}*(3-2*${t}))`
}
const numero = (n: number) => String(+n.toFixed(10))

/**
 * La onda para `xfade=transition=custom`: la misma cuenta que muestraPropia, con P (q = 1 − P) y el píxel del plano que
 * toca (PLANE: a0, a1, a2). Va entre comillas simples en el grafo (lleva comas).
 */
export function exprOnda(): string {
  const q = '(1-P)'
  const u = `clip(X+${numero(ONDA.amplitud)}*W*sin(PI*${q})*sin(${numero(2 * Math.PI)}*(${ONDA.ondas}*Y/H+${ONDA.avance}*${q}))+0.5,0,W-1)`
  const leer = (cual: 'a' | 'b') => `if(PLANE,if(eq(PLANE,1),${cual}1(${u},Y),${cual}2(${u},Y)),${cual}0(${u},Y))`
  const w = ssExpr(ONDA.mezcla[0], ONDA.mezcla[1], q)
  return `(${leer('a')}*(1-${w})+${leer('b')}*${w})`
}

/**
 * Los filtros de FFmpeg de una transición propia hecha con filtros (giro y empujar rápido): de los dos tramos `a`
 * (el que sale, quieto) y `b` (el que entra), de `d` segundos y empezando en 0, a `salida`. `n` da nombres únicos.
 */
export function filtrosPropia(tipo: TransicionPropia, a: string, b: string, salida: string, d: number, W: number, H: number, n: string): string[] {
  const D = numero(d)
  const q = `min(1,t/${D})`
  if (tipo === 'giro-derecha' || tipo === 'giro-izquierda') {
    const s = `(1-${numero(GIRO.encoge)}*sin(PI*${q}))`
    const angulo = `${tipo === 'giro-derecha' ? '' : '-'}${numero(2 * Math.PI * GIRO.vueltas)}*${ssExpr(0, 1, q)}`
    const girar = (de: string, a2: string) =>
      `${de}scale=w='max(2,trunc(iw*${s}/2)*2)':h='max(2,trunc(ih*${s}/2)*2)':eval=frame:flags=neighbor,` +
      `pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black:eval=frame,rotate=a='${angulo}':fillcolor=black${a2}`
    const [m0, m1] = GIRO.mezcla
    return [
      girar(a, `[ga${n}]`),
      girar(b, `[gb${n}]`),
      `[ga${n}][gb${n}]blend=all_expr='A+(B-A)*clip((T/${D}-${m0})/${numero(m1 - m0)},0,1)'${salida}`
    ]
  }
  const horizontal = tipo === 'borroso-izquierda' || tipo === 'borroso-derecha'
  const adelante = tipo === 'borroso-izquierda' || tipo === 'borroso-arriba'
  const N = horizontal ? W : H
  const o = `${ssExpr(0, 1, q)}*${N}`
  const medio = (BORROSO.muestras - 1) / 2
  const paso = `${numero((BORROSO.estela * 4) / medio)}*${q}*(1-${q})*${N}`
  const partes = [`${adelante ? a : b}${adelante ? b : a}${horizontal ? 'hstack' : 'vstack'}=inputs=2,split=${BORROSO.muestras}${Array.from({ length: BORROSO.muestras }, (_, k) => `[bt${n}_${k}]`).join('')}`]
  for (let k = 0; k < BORROSO.muestras; k++) {
    const corre = `${o}${k === medio ? '' : `${k < medio ? '-' : '+'}${Math.abs(k - medio)}*${paso}`}`
    const x = adelante ? corre : `${N}-(${corre})`
    partes.push(`[bt${n}_${k}]crop=w=${W}:h=${H}:${horizontal ? `x='${x}':y=0` : `x=0:y='${x}'`}[bc${n}_${k}]`)
  }
  partes.push(`${Array.from({ length: BORROSO.muestras }, (_, k) => `[bc${n}_${k}]`).join('')}mix=inputs=${BORROSO.muestras}${salida}`)
  return partes
}
