import { DESENFOQUE_TEXTO, juntarExtra, type TextoTL } from './timeline'

/**
 * Las entradas de un rótulo que lo mueven entero y su tamaño de letra: lo mismo para quien lo dibuja (Rotulo, en el
 * monitor) y para la exportación rápida, que mueve la foto del rótulo quieto con la tarjeta gráfica.
 */

/** El tamaño de la letra de los rótulos (la variable CSS --rotulo) en un cuadro de `cw` × `ch` píxeles. */
export function tamLetraRotulo(cw: number, ch: number): number {
  return Math.min(cw, ch) * (ch > cw ? 0.06 : 0.065) * 0.93
}

/** Las entradas que mueven el rótulo entero (con su caja, como en el MP4): no las de palabra o letra a letra. */
export const animaEntero = (a: TextoTL['animacion']): boolean =>
  a === 'pop' || a === 'rotulo' || a === 'subir' || a === 'desenfoque' || a === 'zoom' || a === 'izquierda' || a === 'derecha' || a === 'juntar'

/** Cómo está la entrada de un rótulo que se anima entero `dt` segundos después de aparecer (lo mismo que animarAss). */
export function entradaEntera(r: TextoTL, dt: number): { opacidad: number; escala: number; sube: number; desenfoque: number; lado?: number; espacio?: number } {
  if (r.animacion === 'pop') {
    if (r.durEntrada) dt *= 0.24 / r.durEntrada
    const e = dt < 0.13 ? 0.45 + (dt / 0.13) * 0.72 : dt < 0.24 ? 1.17 - ((dt - 0.13) / 0.11) * 0.17 : 1
    return { opacidad: Math.min(1, dt / 0.08), escala: e, sube: 0, desenfoque: 0 }
  }
  if (r.animacion === 'rotulo') return { opacidad: Math.min(1, dt / 0.15), escala: 0.86 + 0.14 * Math.min(1, dt / 0.2), sube: 0, desenfoque: 0 }
  if (r.animacion === 'subir') return { opacidad: Math.min(1, dt / 0.25), escala: 1, sube: Math.max(0, 1 - dt / 0.35), desenfoque: 0 }
  if (r.animacion === 'desenfoque') return { opacidad: Math.min(1, dt / 0.25), escala: 1, sube: 0, desenfoque: DESENFOQUE_TEXTO * (1 - Math.min(1, dt / 0.35)) }
  if (r.animacion === 'zoom') return { opacidad: Math.min(1, dt / 0.2), escala: 1.6 - 0.6 * Math.min(1, dt / 0.3), sube: 0, desenfoque: 0 }
  // Las letras se juntan: entran separadas (con su caja más ancha) y se acercan hasta su espaciado.
  if (r.animacion === 'juntar') return { opacidad: Math.min(1, dt / 0.25), escala: 1, sube: 0, desenfoque: 0, espacio: juntarExtra(dt) }
  // Desde un lado: lo que le falta por llegar, hacia la izquierda (-) o la derecha (+).
  if (r.animacion === 'izquierda' || r.animacion === 'derecha')
    return { opacidad: Math.min(1, dt / 0.25), escala: 1, sube: 0, desenfoque: 0, lado: (r.animacion === 'izquierda' ? -1 : 1) * Math.max(0, 1 - dt / 0.35) }
  return { opacidad: 1, escala: 1, sube: 0, desenfoque: 0 }
}
