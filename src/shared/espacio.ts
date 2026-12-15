/**
 * Jugar con el espacio del cuadro: dónde están las caras y dónde poner un texto o una capa para no taparlas.
 * Puro y sin Node ni DOM: lo usan el editor (el botón «Que no tape la cara») y el agente.
 */
import type { Pintura } from './motor/escena'

/** Una caja en fracciones del cuadro (0,0 arriba a la izquierda), como las de alinear del editor. */
export interface CajaEspacio {
  izq: number
  der: number
  arriba: number
  abajo: number
}

/** Una cara como la da caras.py: esquina de arriba a la izquierda y tamaño, en fracciones de su fuente. */
export interface CaraFuente {
  x: number
  y: number
  w: number
  h: number
}

/**
 * Dónde cae en el cuadro (en fracciones) una caja de la fuente, con el encuadre del clip en ese momento: lo que se
 * recorta o encaja, el zoom, la cámara y el tamaño y sitio de Transformar (el giro no se tiene en cuenta).
 */
export function caraEnCuadro(cara: CaraFuente, p: Pick<Pintura, 'ventana' | 'destino' | 'vista' | 'tam' | 'centro'>, ancho: number, alto: number): CajaEspacio | null {
  const punto = (sx: number, sy: number) => {
    // De la fuente al cuadro encuadrado (en píxeles), luego la cámara (fracciones), luego Transformar.
    const fx = (p.destino.x + ((sx - p.ventana.x) / p.ventana.w) * p.destino.w) / ancho
    const fy = (p.destino.y + ((sy - p.ventana.y) / p.ventana.h) * p.destino.h) / alto
    const vx = (fx - p.vista.x) / p.vista.w
    const vy = (fy - p.vista.y) / p.vista.h
    return { x: (p.centro.x - p.tam.w / 2 + vx * p.tam.w) / ancho, y: (p.centro.y - p.tam.h / 2 + vy * p.tam.h) / alto }
  }
  const a = punto(cara.x, cara.y)
  const b = punto(cara.x + cara.w, cara.y + cara.h)
  const caja = { izq: Math.max(0, a.x), der: Math.min(1, b.x), arriba: Math.max(0, a.y), abajo: Math.min(1, b.y) }
  // Fuera del cuadro (recortada por el zoom): no cuenta.
  return caja.der - caja.izq > 0.005 && caja.abajo - caja.arriba > 0.005 ? caja : null
}

/** La parte común de dos cajas (su área, en fracciones del cuadro al cuadrado). */
export function areaComun(a: CajaEspacio, b: CajaEspacio): number {
  return Math.max(0, Math.min(a.der, b.der) - Math.max(a.izq, b.izq)) * Math.max(0, Math.min(a.abajo, b.abajo) - Math.max(a.arriba, b.arriba))
}

/** Una cara con aire alrededor: el pelo, la barbilla y un poco de margen también cuentan. */
export function conAire(c: CajaEspacio, aire = 0.25): CajaEspacio {
  const w = c.der - c.izq
  const h = c.abajo - c.arriba
  return { izq: c.izq - w * aire, der: c.der + w * aire, arriba: c.arriba - h * aire * 1.2, abajo: c.abajo + h * aire }
}

export interface Movida {
  dx: number
  dy: number
  /** Cuánto de la pieza tapaba caras antes y cuánto después (fracción de su área). */
  antes: number
  despues: number
}

/**
 * Cuánto mover una pieza (`caja`, en fracciones del cuadro) para que no tape ninguna cara (`caras`), dentro de la zona
 * segura (`margen` de cada borde) y lo menos posible. Prueba sitios en una rejilla y se queda con el que menos tapa y,
 * a igual, el más cerca. null si no tapa nada (no hay que moverla).
 */
export function lugarSinCara(caras: CajaEspacio[], caja: CajaEspacio, margen = 0.05): Movida | null {
  const w = caja.der - caja.izq
  const h = caja.abajo - caja.arriba
  if (w <= 0 || h <= 0) return null
  const zonas = caras.map((c) => conAire(c))
  const tapa = (c: CajaEspacio) => zonas.reduce((s, z) => s + areaComun(c, z), 0) / (w * h)
  const antes = tapa(caja)
  if (antes < 0.01) return null
  // Los sitios posibles: la esquina de arriba a la izquierda, en una rejilla dentro de la zona segura.
  const minX = Math.min(margen, 1 - w)
  const maxX = Math.max(minX, 1 - margen - w)
  const minY = Math.min(margen, 1 - h)
  const maxY = Math.max(minY, 1 - margen - h)
  const pasos = 24
  let mejor = { dx: 0, dy: 0, tapa: antes, lejos: 0 }
  for (let i = 0; i <= pasos; i++) {
    for (let j = 0; j <= pasos; j++) {
      const x = minX + ((maxX - minX) * i) / pasos
      const y = minY + ((maxY - minY) * j) / pasos
      const prueba = { izq: x, der: x + w, arriba: y, abajo: y + h }
      const t = tapa(prueba)
      const dx = x - caja.izq
      const dy = y - caja.arriba
      const lejos = Math.hypot(dx, dy)
      // Tapar pesa mucho más que moverse: entre dos que no tapan, el más cerca.
      if (t < mejor.tapa - 1e-4 || (Math.abs(t - mejor.tapa) <= 1e-4 && lejos < mejor.lejos)) mejor = { dx, dy, tapa: t, lejos }
    }
  }
  if (mejor.tapa >= antes - 1e-4) return null
  return { dx: mejor.dx, dy: mejor.dy, antes, despues: mejor.tapa }
}
