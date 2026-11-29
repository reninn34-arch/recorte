// El kit de Plastilina para el director (motor3d/director): lo que hace que cualquier cosa que pida escena.json salga
// de plastilina. El director arma las formas, los movimientos y la cámara; el kit pone el oficio: el material con
// huellas, el amasado a mano, el set de cartulina, las letras y el aplastado al tocar algo. Usa material.js tal cual.
import * as THREE from 'three'
import { plastilina, amasar, cartulina, aplasta } from './material.js'
import { letras3d, fuenteGoogle } from './letras3d.js'

/** La veta de un color: un poco más claro y cálido, como cuando se mezcla con otro al amasar. */
function veta(color) {
  const c = new THREE.Color(color), hsl = {}
  c.getHSL(hsl)
  return '#' + new THREE.Color().setHSL((hsl.h + 0.02) % 1, Math.min(1, hsl.s * 1.05), Math.min(0.92, hsl.l + 0.14)).getHexString()
}

export async function crearKit(E, conf = {}) {
  const mats = new Map()
  let semilla = 1
  const kit = {
    /** El material de un color (los iguales se comparten). op: rugosidad, relieve, veta (cuánto se ve), dosCaras. */
    material(color, op = {}) {
      const clave = `${color}|${JSON.stringify(op)}`
      if (!mats.has(clave)) {
        const m = plastilina([color, op.colorVeta || veta(color)], { veta: 0.4, ...op })
        // una pieza esculpida trae su color pintado por zonas (el lomo, la panza): el material lo respeta
        if (op.vertexColors) m.vertexColors = true
        mats.set(clave, m)
      }
      return mats.get(clave)
    },
    /** Una forma amasada a mano: nada queda perfecto. `tam` es su tamaño (las marcas van en proporción). */
    forma(geo, op = {}) {
      const tam = Math.max(0.05, op.tam ?? 0.5)
      return amasar(geo, { amp: 0.035 * tam, tam: 0.55 * tam, semilla: op.semilla ?? semilla++, dedos: op.dedos ?? 3, tamDedo: 0.28 * tam, hondo: 0.04 * tam })
    },
    /** El set: una hoja de cartulina que es mesa, curva y pared. Devuelve su malla, dónde está la pared y cómo cambiarle el color. */
    set(color) {
      const s = cartulina(color, -1.2, 2, 40)
      return { malla: s.malla, pared: s.pared, ponerColor: (c) => s.malla.material.color.set(c) }
    },
    /** Una palabra de plastilina: letras gruesas y redondas, cada una amasada. Devuelve un grupo con la base en y = 0. */
    async letras(texto, op = {}) {
      const t = conf.texto || {}
      const L = await letras3d(texto, { fuente: fuenteGoogle(t.fuente || 'Fredoka', t.peso || 600), tam: op.tam ?? 0.5, fondo: (op.tam ?? 0.5) * 0.32, bisel: (op.tam ?? 0.5) * 0.09, pasosBisel: 4 })
      const mat = kit.material(op.color || t.color || '#f6ead0', { veta: 0.25, relieve: 0.004 })
      const g = new THREE.Group()
      L.letras.forEach((l, i) => {
        const m = new THREE.Mesh(amasar(l.geometria, { amp: 0.024 * (op.tam ?? 0.5), tam: 0.36 * (op.tam ?? 0.5), semilla: 70 + i + texto.length * 7, dedos: 1, tamDedo: 0.2 * (op.tam ?? 0.5), hondo: 0.024 * (op.tam ?? 0.5) }), mat)
        m.castShadow = m.receiveShadow = true
        m.position.set(l.x, l.y, 0)
        m.rotation.z = (((i * 37) % 10) / 10 - 0.5) * 0.1
        g.add(m)
      })
      return g
    },
    /** Al tocar algo blando: [ancho, alto] según las poses desde el golpe (se aplasta, se estira de más y se asienta). */
    aplasta,
  }
  return kit
}
