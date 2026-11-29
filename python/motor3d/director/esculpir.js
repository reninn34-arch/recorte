// El escultor del director: arma un objeto como una sola masa modelada a mano, no como piezas pegadas. Cada parte es
// una forma con volumen (una espina con grosores, un elipsoide, una caja redonda…) y todas se funden entre sí con
// uniones suaves, como plastilina apretada con los dedos. Las partes con `resta` se hunden en la masa (una boca abierta,
// unas branquias) y las de `pinta` solo pintan su zona (la panza clara, con el borde irregular). Las de `suelta` (ojos,
// dientes) no van aquí: se pegan encima como piezas aparte.
//
// La superficie sale con «surface nets» sobre una rejilla: una malla continua, sin costuras, con el color de cada zona.
import * as THREE from 'three'

const rad = (g) => ((Number(g) || 0) * Math.PI) / 180
const v3 = (a, b = 0) => (Array.isArray(a) ? [Number(a[0]) || 0, Number(a[1]) || 0, Number(a[2]) || 0] : [Number(a ?? b), Number(a ?? b), Number(a ?? b)])

/** Unión suave (k = cuánto se funden) y resta suave. */
const smin = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
const smax = (a, b, k) => -smin(-a, -b, k)

/** Una parte lista para medir: su distancia firmada (negativa dentro) en un punto del objeto. */
function prepararParte(p) {
  const en = v3(p.en), esc = v3(p.escala ?? 1, 1), giro = v3(p.giro)
  const inv = new THREE.Matrix4().compose(new THREE.Vector3(...en), new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(giro[0]), rad(giro[1]), rad(giro[2]))), new THREE.Vector3(1, 1, 1)).invert()
  const e = inv.elements, minEsc = Math.min(...esc)
  const local = (x, y, z) => {
    const lx = (e[0] * x + e[4] * y + e[8] * z + e[12]) / esc[0], ly = (e[1] * x + e[5] * y + e[9] * z + e[13]) / esc[1], lz = (e[2] * x + e[6] * y + e[10] * z + e[14]) / esc[2]
    return [lx, ly, lz]
  }
  const f = p.forma || 'elipsoide'
  let d, caja
  if (f === 'espina') {
    // una línea de puntos con su grosor: [x, y, z, radio], unidos como conos redondos (cuerpos, aletas, colas, patas)
    const P = (p.puntos || [[0, 0, 0, 0.3], [1, 0, 0, 0.1]]).map((q) => [Number(q[0]) || 0, Number(q[1]) || 0, Number(q[2]) || 0, Math.max(0.005, Number(q[3] ?? p.radio ?? 0.1))])
    d = (x, y, z) => {
      let m = Infinity
      for (let i = 0; i + 1 < P.length; i++) {
        const [ax, ay, az, ra] = P[i], [bx, by, bz, rb] = P[i + 1]
        const bax = bx - ax, bay = by - ay, baz = bz - az, pax = x - ax, pay = y - ay, paz = z - az
        const h = Math.max(0, Math.min(1, (pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz || 1e-9)))
        const dx = pax - bax * h, dy = pay - bay * h, dz = paz - baz * h
        m = Math.min(m, Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * h))
      }
      if (P.length === 1) m = Math.hypot(x - P[0][0], y - P[0][1], z - P[0][2]) - P[0][3]
      return m
    }
    caja = P.reduce((c, [x, y, z, r]) => c.union(new THREE.Box3(new THREE.Vector3(x - r, y - r, z - r), new THREE.Vector3(x + r, y + r, z + r))), new THREE.Box3())
  } else if (f === 'linea') {
    // una línea de lado a lo largo del cuerpo, [[x, y], …]: todo lo que queda debajo es de su color (la panza)
    const P = (p.puntos || [[-1, 0], [1, 0]]).map((q) => [Number(q[0]) || 0, Number(q[1]) || 0]).sort((a, b) => a[0] - b[0])
    const alto = (x) => {
      if (x <= P[0][0]) return P[0][1]
      for (let i = 1; i < P.length; i++) if (x <= P[i][0]) { const k = (x - P[i - 1][0]) / (P[i][0] - P[i - 1][0]), s = k * k * (3 - 2 * k); return P[i - 1][1] + (P[i][1] - P[i - 1][1]) * s }
      return P[P.length - 1][1]
    }
    d = (x, y) => y - alto(x)
    caja = new THREE.Box3(new THREE.Vector3(-50, -50, -50), new THREE.Vector3(50, 50, 50))
  } else if (f === 'caja') {
    const [sx, sy, sz] = v3(p.tam ?? 1, 1).map((v) => v / 2), r = Math.min(sx, sy, sz) * Number(p.redondeo ?? 0.35)
    d = (x, y, z) => { const qx = Math.abs(x) - sx + r, qy = Math.abs(y) - sy + r, qz = Math.abs(z) - sz + r; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r }
    caja = new THREE.Box3(new THREE.Vector3(-sx, -sy, -sz), new THREE.Vector3(sx, sy, sz))
  } else if (f === 'toro') {
    const R = Number(p.radio ?? 0.5), g = Number(p.grosor ?? 0.15)
    d = (x, y, z) => Math.hypot(Math.hypot(x, z) - R, y) - g
    caja = new THREE.Box3(new THREE.Vector3(-R - g, -g, -R - g), new THREE.Vector3(R + g, g, R + g))
  } else {
    // elipsoide (o esfera): el radio, y la `escala` lo estira
    const r = Number(p.radio ?? 0.5)
    d = (x, y, z) => Math.sqrt(x * x + y * y + z * z) - r
    caja = new THREE.Box3(new THREE.Vector3(-r, -r, -r), new THREE.Vector3(r, r, r))
  }
  // la caja en el espacio del objeto (para saber dónde esculpir)
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...en), new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(giro[0]), rad(giro[1]), rad(giro[2]))), new THREE.Vector3(...esc))
  const cajaObj = caja.clone().applyMatrix4(m)
  return { p, conColor: Boolean(p.color), dist: (x, y, z) => { const [a, b, c] = local(x, y, z); return d(a, b, c) * minEsc }, caja: cajaObj, color: new THREE.Color(p.color || '#888888') }
}

/** Un ruido suave y barato (para que el borde entre colores sea irregular, como pintado a mano). */
function ruido(x, y, z) {
  return Math.sin(x * 7.3 + Math.sin(y * 5.1) * 1.3) * 0.5 + Math.sin(z * 6.7 + x * 3.1) * 0.3 + Math.sin(y * 9.2 + z * 4.4) * 0.2
}

/**
 * Esculpe las partes en una malla continua con color por zonas. op: suave (cuánto se funden, en unidades), detalle
 * (cuántas celdas en el lado largo), colorBase. Devuelve una BufferGeometry indexada con atributo `color`.
 */
export function esculpir(partes, op = {}) {
  const suave = Number(op.suave ?? 0.12)
  const masa = [], restas = [], pintas = []
  for (const p of partes) {
    const q = prepararParte({ ...p, color: p.color || (p.resta ? null : op.colorBase) })
    if (p.resta) restas.push(q)
    else if (p.pinta) pintas.push(q)
    else masa.push(q)
  }
  if (!masa.length) return null
  const caja = masa.reduce((c, q) => c.union(q.caja), new THREE.Box3()).expandByScalar(suave + 0.05)
  const tam = caja.getSize(new THREE.Vector3()), largo = Math.max(tam.x, tam.y, tam.z)
  const paso = largo / Number(op.detalle ?? 120)
  const nx = Math.ceil(tam.x / paso) + 1, ny = Math.ceil(tam.y / paso) + 1, nz = Math.ceil(tam.z / paso) + 1
  const o = caja.min
  const sdf = (x, y, z) => {
    let d = Infinity
    for (const q of masa) { if (!q.caja.containsPoint(PUNTO.set(x, y, z)) && q.caja.distanceToPoint(PUNTO) > suave + d) continue; d = smin(d, q.dist(x, y, z), suave) }
    for (const q of restas) d = smax(d, -q.dist(x, y, z), Number(q.p.suave ?? suave * 0.5))
    return d
  }
  const PUNTO = new THREE.Vector3()
  const campo = new Float32Array(nx * ny * nz)
  const at = (i, j, k) => i + nx * (j + ny * k)
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) campo[at(i, j, k)] = sdf(o.x + i * paso, o.y + j * paso, o.z + k * paso)

  // surface nets: un vértice por celda que corta la superficie (el promedio de los cruces de sus aristas)
  const idx = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1)
  const cel = (i, j, k) => i + (nx - 1) * (j + (ny - 1) * k)
  const pos = [], caras = []
  const ARISTAS = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]
  const v = new Float32Array(8)
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let dentro = 0
    for (let c = 0; c < 8; c++) { v[c] = campo[at(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))]; if (v[c] < 0) dentro++ }
    if (dentro === 0 || dentro === 8) continue
    let sx = 0, sy = 0, sz = 0, n = 0
    for (const [a, b] of ARISTAS) {
      if (v[a] < 0 === v[b] < 0) continue
      const t = v[a] / (v[a] - v[b])
      sx += (a & 1) + ((b & 1) - (a & 1)) * t
      sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t
      sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t
      n++
    }
    idx[cel(i, j, k)] = pos.length / 3
    pos.push(o.x + (i + sx / n) * paso, o.y + (j + sy / n) * paso, o.z + (k + sz / n) * paso)
  }
  // una cara por cada arista de la rejilla que cruza la superficie, con las cuatro celdas que la rodean
  const quad = (a, b, c, d, voltear) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (voltear) caras.push(a, d, c, a, c, b); else caras.push(a, b, c, a, c, d) }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s0 = campo[at(i, j, k)] < 0
    if (s0 !== campo[at(i + 1, j, k)] < 0) quad(idx[cel(i, j - 1, k - 1)], idx[cel(i, j, k - 1)], idx[cel(i, j, k)], idx[cel(i, j - 1, k)], !s0)
    if (s0 !== campo[at(i, j + 1, k)] < 0) quad(idx[cel(i - 1, j, k - 1)], idx[cel(i - 1, j, k)], idx[cel(i, j, k)], idx[cel(i, j, k - 1)], !s0)
    if (s0 !== campo[at(i, j, k + 1)] < 0) quad(idx[cel(i - 1, j - 1, k)], idx[cel(i, j - 1, k)], idx[cel(i, j, k)], idx[cel(i - 1, j, k)], !s0)
  }

  // el color de cada zona: el de la parte de masa más cercana, y encima lo que pinten las de `pinta`, con un borde
  // limpio y ondulado (como recortado a mano), no dentado
  const col = new Float32Array(pos.length)
  const tmp = new THREE.Color()
  for (let n = 0; n < pos.length; n += 3) {
    const x = pos[n], y = pos[n + 1], z = pos[n + 2]
    let mejor = masa[0], dm = Infinity
    for (const q of masa) { const d = q.dist(x, y, z) - (q.p.prioridad || 0); if (d < dm) { dm = d; mejor = q } }
    let c = tmp.copy(mejor.color)
    if (!mejor.p.propio) for (const q of pintas) {
      const borde = Number(q.p.borde ?? 0.03), ancho = Number(q.p.suavidad ?? 0.028)
      const s = q.dist(x, y, z) + (Math.sin(x * 4.1 + 0.7) * 0.6 + Math.sin(x * 9.3 + z * 2.1) * 0.4) * borde
      if (s < ancho) c = tmp.clone().lerp(q.color, Math.min(1, (ancho - s) / (2 * ancho)))
    }
    // el hueco se pinta por dentro; los labios quedan del color de la piel
    for (const q of restas) if (q.conColor && q.dist(x, y, z) < paso * 0.4) c = q.color
    col[n] = c.r; col[n + 1] = c.g; col[n + 2] = c.b
  }
  // los dientes: sobre el borde de verdad de la boca (donde el hueco corta la piel), apuntando hacia dentro
  const dientes = []
  for (const q of restas) {
    if (!q.p.dientes) continue
    const D = q.p.dientes, borde = []
    for (let n = 0; n < pos.length; n += 3) {
      const x = pos[n], y = pos[n + 1], z = pos[n + 2]
      if (Math.abs(q.dist(x, y, z)) > paso * 1.2) continue
      let piel = Infinity
      for (const m of masa) piel = smin(piel, m.dist(x, y, z), suave)
      if (Math.abs(piel) < paso * 1.5) borde.push([x, y, z])
    }
    if (borde.length < 4) continue
    const c = borde.reduce((a, b) => [a[0] + b[0] / borde.length, a[1] + b[1] / borde.length, a[2] + b[2] / borde.length], [0, 0, 0])
    const atras = c[0] - Number(D.fondo ?? 0.35)
    for (const [fila, arriba] of [[D.arriba ?? 9, true], [D.abajo ?? 7, false]]) {
      const lado = borde.filter((b) => (arriba ? b[1] > c[1] : b[1] < c[1])).sort((a, b) => Math.atan2(a[2] - c[2], a[0] - atras) - Math.atan2(b[2] - c[2], b[0] - atras))
      if (lado.length < 2 || !fila) continue
      for (let k = 0; k < fila; k++) {
        const b = lado[Math.round(((k + 0.5) / fila) * (lado.length - 1))]
        const hacia = new THREE.Vector3(c[0] - b[0], 0, c[2] - b[2]).normalize().multiplyScalar(0.35).add(new THREE.Vector3(0, arriba ? -1 : 1, 0)).normalize()
        dientes.push({ en: b, dir: hacia.toArray(), tam: Number(D.tam ?? 0.1) * (0.85 + 0.3 * Math.abs(Math.sin(k * 2.3))) })
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(caras)
  g.computeVertexNormals()
  g.userData.dientes = dientes
  return g
}
