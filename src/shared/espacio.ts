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
 * recorta o encaja, el zoom, la cámara y el tamaño, el sitio y el recorte de Transformar (el giro no se tiene en
 * cuenta). En cada paso se queda solo con lo que sigue a la vista, como el render. null si no se ve nada.
 */
export function caraEnCuadro(
  cara: CaraFuente,
  p: Pick<Pintura, 'ventana' | 'destino' | 'vista' | 'tam' | 'centro'> & Partial<Pick<Pintura, 'recorte'>>,
  ancho: number,
  alto: number
): CajaEspacio | null {
  type Tramo = [number, number]
  const cortar = ([a, b]: Tramo, lo: number, hi: number): Tramo | null => {
    const x: Tramo = [Math.max(a, lo), Math.min(b, hi)]
    return x[1] - x[0] > 1e-9 ? x : null
  }
  const llevar = ([a, b]: Tramo, f: (v: number) => number): Tramo => [f(a), f(b)]
  const eje = (a: number, largo: number, ventana: [number, number], destino: [number, number], total: number, vista: [number, number], tam: number, centro: number, recorte: Tramo): Tramo | null => {
    // 1. Lo que de la fuente entra en la ventana del encuadre.
    let t = cortar([a, a + largo], ventana[0], ventana[0] + ventana[1])
    if (!t) return null
    // 2. Al cuadro encuadrado (fracciones), donde se recorta al cuadro.
    t = cortar(llevar(t, (s) => (destino[0] + ((s - ventana[0]) / ventana[1]) * destino[1]) / total), 0, 1)
    if (!t) return null
    // 3. La cámara: lo que agranda al cuadro, en fracciones del clip; ahí se aplica el recorte de Transformar.
    t = cortar(llevar(t, (f) => (f - vista[0]) / vista[1]), recorte[0], recorte[1])
    if (!t) return null
    // 4. Transformar: el clip escalado y corrido, y lo que quede dentro del cuadro final.
    return cortar(llevar(t, (r) => (centro - tam / 2 + r * tam) / total), 0, 1)
  }
  const rec = p.recorte ?? { izq: 0, der: 0, arr: 0, aba: 0 }
  const x = eje(cara.x, cara.w, [p.ventana.x, p.ventana.w], [p.destino.x, p.destino.w], ancho, [p.vista.x, p.vista.w], p.tam.w, p.centro.x, [rec.izq, 1 - rec.der])
  const y = eje(cara.y, cara.h, [p.ventana.y, p.ventana.h], [p.destino.y, p.destino.h], alto, [p.vista.y, p.vista.h], p.tam.h, p.centro.y, [rec.arr, 1 - rec.aba])
  if (!x || !y) return null
  const caja = { izq: x[0], der: x[1], arriba: y[0], abajo: y[1] }
  // Un resto mínimo (una cara casi fuera del cuadro): no cuenta.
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
  /** Qué parte de la pieza tapaba caras antes y cuál después (fracción de su área, de 0 a 1). */
  antes: number
  despues: number
  /** false si no hay un sitio donde tape menos: no se mueve (dx y dy en 0). */
  mejora: boolean
}

/** Qué parte de `caja` cae dentro de alguna de `zonas` (de 0 a 1), contando una vez lo que se pisa. */
export function parteTapada(caja: CajaEspacio, zonas: CajaEspacio[], puntos = 20): number {
  const w = caja.der - caja.izq
  const h = caja.abajo - caja.arriba
  const cerca = zonas.filter((z) => areaComun(caja, z) > 0)
  if (w <= 0 || h <= 0 || !cerca.length) return 0
  let dentro = 0
  for (let i = 0; i < puntos; i++) {
    const x = caja.izq + (w * (i + 0.5)) / puntos
    for (let j = 0; j < puntos; j++) {
      const y = caja.arriba + (h * (j + 0.5)) / puntos
      if (cerca.some((z) => x >= z.izq && x <= z.der && y >= z.arriba && y <= z.abajo)) dentro++
    }
  }
  return dentro / (puntos * puntos)
}

/** Quita las cajas repetidas (la misma cara en varias muestras) para no medir lo mismo muchas veces. */
function sinRepetir(cajas: CajaEspacio[]): CajaEspacio[] {
  const unicas: CajaEspacio[] = []
  for (const c of cajas) {
    if (!unicas.some((u) => Math.abs(u.izq - c.izq) < 0.01 && Math.abs(u.der - c.der) < 0.01 && Math.abs(u.arriba - c.arriba) < 0.01 && Math.abs(u.abajo - c.abajo) < 0.01)) unicas.push(c)
  }
  return unicas
}

/**
 * Cuánto mover una pieza (`caja`, en fracciones del cuadro) para que no tape ninguna cara (`caras`), dentro de la zona
 * segura (`margen` de cada borde) y lo menos posible. Prueba sitios en una rejilla y se queda con el que menos tapa y,
 * a igual, el más cerca. null si no tapa nada (no hay que moverla); con `mejora: false` si tapa y no hay un sitio mejor.
 */
export function lugarSinCara(caras: CajaEspacio[], caja: CajaEspacio, margen = 0.05): Movida | null {
  const w = caja.der - caja.izq
  const h = caja.abajo - caja.arriba
  if (w <= 0 || h <= 0) return null
  const zonas = sinRepetir(caras.map((c) => conAire(c)))
  const antes = parteTapada(caja, zonas)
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
      const t = parteTapada({ izq: x, der: x + w, arriba: y, abajo: y + h }, zonas)
      const dx = x - caja.izq
      const dy = y - caja.arriba
      const lejos = Math.hypot(dx, dy)
      // Tapar pesa mucho más que moverse: entre dos que tapan igual, el más cerca.
      if (t < mejor.tapa - 1e-4 || (Math.abs(t - mejor.tapa) <= 1e-4 && lejos < mejor.lejos)) mejor = { dx, dy, tapa: t, lejos }
    }
  }
  // Sirve un sitio libre (aunque antes tapara poco) o uno que tape bastante menos; si no, se queda donde está.
  const sirve = mejor.tapa < antes - 1e-4 && (mejor.tapa < 0.01 || mejor.tapa <= antes - 0.02)
  if (!sirve) return { dx: 0, dy: 0, antes, despues: antes, mejora: false }
  const despues = parteTapada({ izq: caja.izq + mejor.dx, der: caja.der + mejor.dx, arriba: caja.arriba + mejor.dy, abajo: caja.abajo + mejor.dy }, zonas)
  return { dx: mejor.dx, dy: mejor.dy, antes, despues, mejora: true }
}
