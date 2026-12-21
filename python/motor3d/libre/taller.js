// El taller de Obsicut para Three.js: lo que un agente necesita para crear personajes, animales, escenarios y objetos desde
// cero sin programar lo de siempre (huesos, animaciones, formas blandas, paisajes). Se mezcla con Three.js normal.
//
// Medidas: un personaje mide 1 de alto; en un escenario, 1.4. El frente mira a +z, arriba es +y y la izquierda del
// personaje (L) es +x. Los giros van en grados. Un color es '#rrggbb' o un material.
//
// El comentario /** … */ de cada función es su guía: de ahí sale la que lee el agente.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'

const V = (x, y, z) => (Array.isArray(x) ? new THREE.Vector3(...x) : x?.isVector3 ? x.clone() : new THREE.Vector3(x, y, z))
const RAD = Math.PI / 180
const TAU = Math.PI * 2
const ruidoso = new ImprovedNoise()
const paso = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x) }
/** Azar que siempre da lo mismo con la misma semilla: `const r = azar(3); r(min, max)`. */
export function azar(semilla = 1) {
  let s = (semilla * 2654435761) >>> 0
  return (min = 0, max = 1) => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return min + (max - min) * (((t ^ (t >>> 14)) >>> 0) / 4294967296)
  }
}

/** Una opción mal escrita se dice: si no, el agente no entiende por qué no pasó nada. */
function revisar(funcion, opciones, pueden) {
  const mal = Object.keys(opciones ?? {}).find((k) => !pueden.includes(k))
  if (mal) throw new Error(`${funcion}: no entiende la opción «${mal}». Se puede: ${pueden.join(', ')}`)
  return opciones ?? {}
}

// ------------------------------------------------------------------------------------------------ colores y formas
const guardados = new Map()
/** Un material. `brilla`: emite luz de su color (0 a 5). `transparente`: 0 a 1. `facetas`: low poly. */
export function material(color = '#cccccc', opciones = {}) {
  if (color?.isMaterial) return color
  const { rugosidad = 0.65, metal = 0, brilla = 0, transparente = 0, facetas = false, dosLados = false, textura = null } = revisar('material', opciones, ['rugosidad', 'metal', 'brilla', 'transparente', 'facetas', 'dosLados', 'textura'])
  const clave = textura ? null : JSON.stringify([color, rugosidad, metal, brilla, transparente, facetas, dosLados])
  if (clave && guardados.has(clave)) return guardados.get(clave)
  const m = new THREE.MeshStandardMaterial({ color, roughness: rugosidad, metalness: metal, map: textura, flatShading: facetas, side: dosLados ? THREE.DoubleSide : THREE.FrontSide })
  if (brilla) { m.emissive.set(color); m.emissiveIntensity = brilla }
  if (transparente) { m.transparent = true; m.opacity = 1 - transparente; m.depthWrite = transparente < 0.5 }
  if (clave) guardados.set(clave, m)
  return m
}
/** Un color plano, sin luces ni sombras (dibujo, contornos, pantallas). */
export function plano(color = '#141416') { return new THREE.MeshBasicMaterial({ color }) }
/** Una textura pintada a mano: `pintar(g, lado)` dibuja en un lienzo 2D (g es su CanvasRenderingContext2D). Va en material(…, { textura }). */
export function textura(pintar, lado = 1024, repite = 1) {
  const c = document.createElement('canvas')
  c.width = c.height = lado
  pintar(c.getContext('2d'), lado)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  if (repite !== 1) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...(Array.isArray(repite) ? repite : [repite, repite])) }
  return t
}

const COMUNES = ['en', 'giro', 'escala', 'nombre']
function hecha(geometria, color, o = {}, nombre = 'pieza') {
  const m = new THREE.Mesh(geometria, material(color))
  m.name = o.nombre ?? nombre
  if (o.en) m.position.copy(V(o.en))
  if (o.giro) m.rotation.set(...o.giro.map((g) => g * RAD))
  if (o.escala) m.scale.copy(Array.isArray(o.escala) ? V(o.escala) : V(o.escala, o.escala, o.escala))
  m.castShadow = m.receiveShadow = true
  return m
}
/** Una malla propia: `puntos` [[x, y, z], …] y `caras` [[a, b, c] o [a, b, c, d], …] en contra del reloj vistas de afuera. `suave`: sin aristas. */
export function malla(puntos, caras, color, opciones = {}) {
  const o = revisar('malla', opciones, [...COMUNES, 'suave'])
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(puntos.flatMap((p) => (p.isVector3 ? p.toArray() : p)), 3))
  g.setIndex(caras.flatMap((c) => Array.from({ length: c.length - 2 }, (_, i) => [c[0], c[i + 1], c[i + 2]]).flat()))
  const f = o.suave === false ? g.toNonIndexed() : g
  f.computeVertexNormals()
  return hecha(f, color, o, 'malla')
}
export function esfera(radio = 0.5, color = '#cccccc', opciones = {}) {
  const o = revisar('esfera', opciones, [...COMUNES, 'detalle'])
  return hecha(new THREE.SphereGeometry(radio, o.detalle ?? 32, Math.ceil((o.detalle ?? 32) / 2)), color, o, 'esfera')
}
/** `medidas`: [ancho, alto, fondo]. `borde`: lo redondeado de sus cantos. */
export function caja(medidas = [1, 1, 1], color = '#cccccc', opciones = {}) {
  const o = revisar('caja', opciones, [...COMUNES, 'borde'])
  const b = Math.min(o.borde ?? Math.min(...medidas) * 0.08, Math.min(...medidas) * 0.499)
  return hecha(b > 0 ? new RoundedBoxGeometry(...medidas, 3, b) : new THREE.BoxGeometry(...medidas), color, o, 'caja')
}
/** De pie. `punta`: el radio de arriba si es distinto (0 = cono). */
export function cilindro(radio = 0.5, alto = 1, color = '#cccccc', opciones = {}) {
  const o = revisar('cilindro', opciones, [...COMUNES, 'punta', 'detalle', 'borde'])
  const arriba = o.punta ?? radio, b = Math.min(o.borde ?? 0.015, alto / 4, radio / 3)
  const h = alto / 2, p = [[0, -h], [radio - b * 1.1, -h], [radio - b, -h]]
  for (const g of [30, 60, 90]) p.push([radio - b + b * Math.sin(g * RAD), -h + b - b * Math.cos(g * RAD)])
  p.push([radio - (radio - arriba) * (b * 2 / alto), -h + b * 1.2])
  if (arriba > b * 1.5) {
    p.push([arriba, h - b * 1.2])
    for (const g of [0, 30, 60, 90]) p.push([arriba - b + b * Math.cos(g * RAD), h - b + b * Math.sin(g * RAD)])
    p.push([arriba - b * 1.1, h], [0, h])
  } else p.push([Math.max(arriba, 0), h], ...(arriba > 0 ? [[0, h]] : []))
  return hecha(new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(Math.max(0, x), y)), o.detalle ?? 32), color, o, 'cilindro')
}
/** Acostada como un anillo de frente. */
export function dona(radio = 0.5, grosor = 0.15, color = '#cccccc', opciones = {}) {
  const o = revisar('dona', opciones, [...COMUNES, 'vuelta'])
  return hecha(new THREE.TorusGeometry(radio, grosor, 16, 48, (o.vuelta ?? 360) * RAD), color, o, 'dona')
}
/** Un perfil que da la vuelta (jarrones, copas, torres, ruedas): `perfil` [[radio, alto], …] de abajo arriba. */
export function torno(perfil, color = '#cccccc', opciones = {}) {
  const o = revisar('torno', opciones, [...COMUNES, 'detalle'])
  return hecha(new THREE.LatheGeometry(perfil.map(([x, y]) => new THREE.Vector2(x, y)), o.detalle ?? 48), color, o, 'torno')
}
/** Un dibujo plano con grosor (letreros, hojas, estrellas, muebles, siluetas): `puntos` [[x, y], …] y lo que se hunde. `huecos`: más listas de puntos. */
export function recorte(puntos, fondo = 0.1, color = '#cccccc', opciones = {}) {
  const o = revisar('recorte', opciones, [...COMUNES, 'borde', 'curvo', 'huecos'])
  const forma = (p) => { const s = new THREE.Shape(); if (o.curvo) { const c = new THREE.SplineCurve([...p, p[0]].map(([x, y]) => new THREE.Vector2(x, y))); s.setFromPoints(c.getPoints(p.length * 8)) } else s.setFromPoints(p.map(([x, y]) => new THREE.Vector2(x, y))); return s }
  const s = forma(puntos), b = o.borde ?? 0.01
  for (const h of o.huecos ?? []) s.holes.push(forma(h))
  const g = new THREE.ExtrudeGeometry(s, { depth: fondo, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 12 })
  g.translate(0, 0, -fondo / 2)
  return hecha(g, color, o, 'recorte')
}
/** Un cuerpo que pasa por `puntos` con el radio de cada uno (brazos, torsos, colas, troncos, cables, sonrisas). `radios`: uno o una lista. `ancho`: lo ancho (en x) contra lo hondo. */
export function tubo(puntos, radios, color = '#cccccc', opciones = {}) {
  const o = revisar('tubo', opciones, [...COMUNES, 'detalle', 'suaviza', 'ancho'])
  const detalle = o.detalle ?? 20, suaviza = o.suaviza ?? 6, ancho = o.ancho ?? 1
  const P = puntos.map((p) => V(p)), R = Array.isArray(radios) ? radios : P.map(() => radios)
  if (R.length !== P.length) throw new Error(`tubo: hay ${P.length} puntos y ${R.length} radios: uno por punto, o un solo número`)
  const curva = (v, i, k) => {
    const [a, b, c, d] = [v[Math.max(0, i - 1)], v[i], v[Math.min(v.length - 1, i + 1)], v[Math.min(v.length - 1, i + 2)]]
    const f = (a, b, c, d) => (b * 2 + (c - a) * k + (a * 2 - b * 5 + c * 4 - d) * k * k + (b * 3 - a - c * 3 + d) * k * k * k) * 0.5
    return b.isVector3 ? V(f(a.x, b.x, c.x, d.x), f(a.y, b.y, c.y, d.y), f(a.z, b.z, c.z, d.z)) : f(a, b, c, d)
  }
  const camino = [], radio = []
  for (let i = 0; i < P.length - 1; i++) for (let j = 0; j < suaviza; j++) { camino.push(curva(P, i, j / suaviza)); radio.push(Math.max(1e-4, curva(R, i, j / suaviza))) }
  camino.push(P.at(-1)); radio.push(Math.max(1e-4, R.at(-1)))
  for (const fin of [false, true]) {
    const c = fin ? camino.at(-1) : camino[0], r = fin ? radio.at(-1) : radio[0]
    const d = (fin ? camino.at(-1).clone().sub(camino.at(-2)) : camino[0].clone().sub(camino[1])).normalize()
    for (const g of [30, 55, 75, 88]) {
      const q = c.clone().addScaledVector(d, r * Math.sin(g * RAD)), s = r * Math.cos(g * RAD)
      if (fin) { camino.push(q); radio.push(s) } else { camino.unshift(q); radio.unshift(s) }
    }
  }
  const v = [], caras = []
  let lado = null
  camino.forEach((c, i) => {
    const t = camino[Math.min(i + 1, camino.length - 1)].clone().sub(camino[Math.max(i - 1, 0)]).normalize()
    lado ??= Math.abs(t.x) < 0.9 ? V(1, 0, 0) : V(0, 0, 1)
    lado = lado.clone().addScaledVector(t, -lado.dot(t)).normalize()
    const otro = t.clone().cross(lado)
    for (let j = 0; j < detalle; j++) { const a = (j / detalle) * TAU; v.push(c.clone().addScaledVector(lado, Math.cos(a) * radio[i] * ancho).addScaledVector(otro, Math.sin(a) * radio[i])) }
  })
  for (let i = 0; i < camino.length - 1; i++) for (let j = 0; j < detalle; j++) { const a = i * detalle + j, b = i * detalle + ((j + 1) % detalle); caras.push([a, b, b + detalle, a + detalle]) }
  caras.push(Array.from({ length: detalle }, (_, j) => detalle - 1 - j), Array.from({ length: detalle }, (_, j) => v.length - detalle + j))
  const { detalle: _d, suaviza: _s, ancho: _a, ...resto } = o
  return malla(v, caras, color, { nombre: 'tubo', ...resto })
}
/** Un cuerpo de una sola pieza fundiendo `bolas` [[x, y, z, radio], …] encimadas: criaturas, cabezas, nubes, zapatos. `funde`: cuánto se mezclan (0 a 1). `detalle`: el tamaño de sus triángulos (más chico, más fino). */
export function masa(bolas, color = '#cccccc', opciones = {}) {
  const o = revisar('masa', opciones, [...COMUNES, 'detalle', 'funde'])
  const chico = Math.min(...bolas.map((b) => b[3])), k = Math.max(1e-4, chico * 0.55 * (o.funde ?? 0.5) * 2)
  const sobra = k * (1 + Math.log(bolas.length)) // al fundirse, engordan
  const min = [0, 1, 2].map((i) => Math.min(...bolas.map((b) => b[i] - b[3])) - sobra), max = [0, 1, 2].map((i) => Math.max(...bolas.map((b) => b[i] + b[3])) + sobra)
  const largo = Math.max(...max.map((m, i) => m - min[i])), h = Math.max(largo / 110, o.detalle ?? Math.min(largo / 36, chico / 3))
  const campo = (x, y, z) => {
    let cerca = Infinity
    const d = bolas.map((b) => { const e = Math.hypot(x - b[0], y - b[1], z - b[2]) - b[3]; cerca = Math.min(cerca, e); return e })
    let s = 0
    for (const e of d) s += Math.exp(-(e - cerca) / k)
    return cerca - k * Math.log(s)
  }
  min.forEach((_, i) => { min[i] -= h * 2; max[i] += h * 2 })
  const N = min.map((m, i) => Math.ceil((max[i] - m) / h) + 2), id = (i, j, l) => i + N[0] * (j + N[1] * l)
  const f = new Float32Array(N[0] * N[1] * N[2])
  for (let l = 0; l < N[2]; l++) for (let j = 0; j < N[1]; j++) for (let i = 0; i < N[0]; i++) f[id(i, j, l)] = campo(min[0] + i * h, min[1] + j * h, min[2] + l * h)
  // «surface nets»: un punto por celda que cruza la superficie, unidos por cada arista que cambia de signo
  const puntos = [], cual = new Int32Array(f.length).fill(-1)
  const esquinas = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => [c & 1, (c >> 1) & 1, (c >> 2) & 1])
  for (let l = 0; l < N[2] - 1; l++) for (let j = 0; j < N[1] - 1; j++) for (let i = 0; i < N[0] - 1; i++) {
    const v = esquinas.map(([a, b, c]) => f[id(i + a, j + b, l + c)])
    const dentro = v.filter((x) => x < 0).length
    if (!dentro || dentro === 8) continue
    const s = [0, 0, 0]
    let n = 0
    for (let a = 0; a < 8; a++) for (const e of [1, 2, 4]) {
      const b = a | e
      if (b === a || v[a] < 0 === v[b] < 0) continue
      const u = v[a] / (v[a] - v[b])
      for (let q = 0; q < 3; q++) s[q] += esquinas[a][q] + (esquinas[b][q] - esquinas[a][q]) * u
      n++
    }
    cual[id(i, j, l)] = puntos.length
    puntos.push([min[0] + (i + s[0] / n) * h, min[1] + (j + s[1] / n) * h, min[2] + (l + s[2] / n) * h])
  }
  const caras = []
  for (let l = 1; l < N[2] - 1; l++) for (let j = 1; j < N[1] - 1; j++) for (let i = 1; i < N[0] - 1; i++) {
    const a = f[id(i, j, l)] < 0
    for (const [b, c] of [[[1, 0, 0], [[0, 1, 0], [0, 0, 1]]], [[0, 1, 0], [[0, 0, 1], [1, 0, 0]]], [[0, 0, 1], [[1, 0, 0], [0, 1, 0]]]]) {
      if (a === f[id(i + b[0], j + b[1], l + b[2])] < 0) continue
      const [u, w] = c, q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => cual[id(i - u[0] * x - w[0] * y, j - u[1] * x - w[1] * y, l - u[2] * x - w[2] * y)])
      caras.push(a ? q : q.reverse())
    }
  }
  const m = malla(puntos, caras, color, { nombre: o.nombre ?? 'masa', en: o.en, giro: o.giro, escala: o.escala })
  // la normal sale del campo: queda lisa aunque la malla sea gruesa
  const n = m.geometry.attributes.normal, e = h * 0.5
  puntos.forEach(([x, y, z], i) => { const g = V(campo(x + e, y, z) - campo(x - e, y, z), campo(x, y + e, z) - campo(x, y - e, z), campo(x, y, z + e) - campo(x, y, z - e)).normalize(); n.setXYZ(i, g.x, g.y, g.z) })
  return m
}
/** Un cartel con texto (varias líneas con \n) en un plano que mira al frente. `alto`: el de cada letra. */
export function letrero(texto, opciones = {}) {
  const o = revisar('letrero', opciones, [...COMUNES, 'alto', 'color', 'fondo', 'letra', 'brilla'])
  const lineas = String(texto).split('\n'), px = 160, c = document.createElement('canvas'), g = c.getContext('2d')
  const letra = `bold ${px}px ${o.letra ?? '"Segoe UI", Arial, sans-serif'}`
  g.font = letra
  c.width = Math.min(4096, Math.ceil(Math.max(...lineas.map((l) => g.measureText(l).width)) + px * 0.6))
  c.height = Math.ceil(px * (lineas.length * 1.2 + 0.4))
  if (o.fondo) { g.fillStyle = o.fondo; g.fillRect(0, 0, c.width, c.height) }
  g.font = letra; g.fillStyle = o.color ?? '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'
  lineas.forEach((l, i) => g.fillText(l, c.width / 2, px * (0.8 + i * 1.2)))
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  const e = (o.alto ?? 0.3) / px
  const m = o.brilla ? new THREE.MeshBasicMaterial({ map: t, transparent: !o.fondo }) : new THREE.MeshStandardMaterial({ map: t, transparent: !o.fondo, roughness: 0.7 })
  return hecha(new THREE.PlaneGeometry(c.width * e, c.height * e), m, o, 'letrero')
}

// ------------------------------------------------------------------------------------------------ herramientas
/** Varias piezas en un grupo. */
export function unir(...piezas) { const g = new THREE.Group(), p = piezas.flat(3).filter(Boolean); g.name = 'grupo'; if (p.length) g.add(...p); return g }
/** Recorre cada punto: `f(punto)` lo cambia (doblar, torcer, aplastar, afinar). Vale para una pieza o un grupo. */
export function mover(pieza, f) {
  const p = V(0, 0, 0)
  pieza.traverse((h) => {
    if (!h.isMesh) return
    let g = h.geometry.clone()
    // sin costuras: si no, al recalcular la luz se notaría por dónde cierra
    if (!h.material.map && !g.groups.length) { g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-5) }
    const a = g.attributes.position
    for (let i = 0; i < a.count; i++) { p.fromBufferAttribute(a, i); const r = f(p) ?? p; a.setXYZ(i, r.x, r.y, r.z) }
    g.computeVertexNormals()
    h.geometry = g
  })
  return pieza
}
/** Irregular, como hecho a mano: rocas, troncos, montañas, plastilina. */
export function deformar(pieza, fuerza = 0.05, tamano = 0.6, semilla = 1) {
  return mover(pieza, (p) => { const q = p.clone().divideScalar(tamano), s = semilla * 7.3; return p.add(V(ruidoso.noise(q.x + s, q.y, q.z), ruidoso.noise(q.x, q.y + s + 31, q.z), ruidoso.noise(q.x, q.y, q.z + s + 57)).multiplyScalar(fuerza)) })
}
/** Una copia que comparte la malla (no pesa más). */
export function copiar(pieza, opciones = {}) {
  const o = revisar('copiar', opciones, COMUNES), c = pieza.clone()
  if (o.en) c.position.copy(V(o.en))
  if (o.giro) c.rotation.set(...o.giro.map((g) => g * RAD))
  if (o.escala) c.scale.copy(Array.isArray(o.escala) ? V(o.escala) : V(o.escala, o.escala, o.escala))
  return c
}
/** La línea de dibujo alrededor (caricatura, anime). Llámalo después de vestir; vale para una pieza, un grupo o todo un esqueleto. */
export function contorno(pieza, grosor = 0.006, color = '#141416') {
  const m = plano(color), hechas = []
  pieza.traverse((h) => { if (h.isMesh && !h.material.isMeshBasicMaterial && !h.isInstancedMesh) hechas.push(h) })
  for (const h of hechas) {
    const g = h.geometry.index ? h.geometry.clone() : mergeVertices(h.geometry.clone())
    g.clearGroups()
    const p = g.attributes.position, n = g.attributes.normal, i = g.index.array, e = h.getWorldScale(V(0, 0, 0))
    for (let k = 0; k < p.count; k++) p.setXYZ(k, p.getX(k) + (n.getX(k) * grosor) / e.x, p.getY(k) + (n.getY(k) * grosor) / e.y, p.getZ(k) + (n.getZ(k) * grosor) / e.z)
    for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]]
    const c = h.isSkinnedMesh ? new THREE.SkinnedMesh(g, m) : new THREE.Mesh(g, m)
    if (h.isSkinnedMesh) c.bind(h.skeleton, h.bindMatrix)
    c.name = `${h.name} contorno`
    c.position.copy(h.position); c.quaternion.copy(h.quaternion); c.scale.copy(h.scale)
    h.parent ? h.parent.add(c) : h.add(c)
  }
  return pieza
}

// ------------------------------------------------------------------------------------------------ el esqueleto
export const LADOS = [['L', 1], ['R', -1]]
/**
 * Un esqueleto propio, con los huesos que quieras: `{ cuerpo: { en: [0, 1, 0], hasta: [0, 1.4, 0] }, ala: { en, hasta, padre: 'cuerpo' } }`.
 * Se viste con `vestir` y se anima con `mover_huesos`. Los nombres, sin puntos ni espacios.
 */
export function armazon(huesos) {
  const e = new THREE.Group()
  e.name = 'figura'
  e.huesos = {}
  e.reposo = {}
  for (const [n, h] of Object.entries(huesos)) {
    if (!/^[\p{L}\d_-]+$/u.test(n)) throw new Error(`armazon: el hueso «${n}» tiene que llamarse solo con letras y números`)
    if (h.padre && !e.huesos[h.padre]) throw new Error(`armazon: el padre «${h.padre}» de «${n}» va antes en la lista`)
    const b = new THREE.Bone()
    b.name = n
    e.reposo[n] = { en: V(h.en), hasta: V(h.hasta ?? h.en), padre: h.padre, deforma: h.deforma !== false }
    b.position.copy(e.reposo[n].en)
    if (h.padre) { b.position.sub(e.reposo[h.padre].en); e.huesos[h.padre].add(b) } else e.add(b)
    e.huesos[n] = b
  }
  e.updateMatrixWorld(true)
  e.esqueleto = new THREE.Skeleton(Object.values(e.huesos))
  e.animations = []
  return e
}
const hueso = (e, n) => { if (!e.reposo?.[n]) throw new Error(`No hay hueso «${n}». Están: ${Object.keys(e.reposo ?? {}).join(', ')}`); return e.reposo[n] }
/**
 * Un esqueleto de persona, con medidas en partes del alto: `cabeza` (0.13 realista, 0.26 caricatura, 0.42 chibi), `piernas`
 * (de la cadera al suelo), `hombros` y `caderas` (del centro a la articulación), `brazos` (del hombro a la mano), `pie`.
 * Huesos: raiz, cadera, columna, pecho, cuello, cabeza y, con L y R al final, brazo, antebrazo, mano, muslo, pierna, pie, punta (brazoL, pieR…).
 */
export function esqueleto(opciones = {}) {
  const { alto: H = 1, cabeza = 0.26, piernas = 0.4, hombros = 0.11, caderas = 0.06, brazos = 0.36, pie = 0.1 } = revisar('esqueleto', opciones, ['alto', 'cabeza', 'piernas', 'hombros', 'caderas', 'brazos', 'pie'])
  const yc = piernas * H, yh = (1 - cabeza) * H, t = yh - yc, ys = yc + t * 0.75
  const h = {
    raiz: { en: [0, 0, 0], hasta: [0, 0, 0.1 * H], deforma: false },
    cadera: { en: [0, yc, 0], hasta: [0, yc + t * 0.28, 0], padre: 'raiz' },
    columna: { en: [0, yc + t * 0.28, 0], hasta: [0, yc + t * 0.58, 0], padre: 'cadera' },
    pecho: { en: [0, yc + t * 0.58, 0], hasta: [0, yc + t * 0.92, 0], padre: 'columna' },
    cuello: { en: [0, yc + t * 0.92, 0], hasta: [0, yh, 0], padre: 'pecho' },
    cabeza: { en: [0, yh, 0], hasta: [0, H, 0], padre: 'cuello' }
  }
  const tob = pie * H * 0.45
  for (const [l, s] of LADOS) {
    const baja = V(s * 0.75, -0.66, 0).normalize(), a = V(s * hombros * H, ys, 0), en = (k) => a.clone().addScaledVector(baja, brazos * H * k)
    h[`brazo${l}`] = { en: a, hasta: en(0.45), padre: 'pecho' }
    h[`antebrazo${l}`] = { en: en(0.45), hasta: en(0.86), padre: `brazo${l}` }
    h[`mano${l}`] = { en: en(0.86), hasta: en(1), padre: `antebrazo${l}` }
    const x = s * caderas * H, rod = tob + (yc - tob) * 0.48
    h[`muslo${l}`] = { en: [x, yc, 0], hasta: [x, rod, 0], padre: 'cadera' }
    h[`pierna${l}`] = { en: [x, rod, 0], hasta: [x, tob, 0], padre: `muslo${l}` }
    h[`pie${l}`] = { en: [x, tob, 0], hasta: [x, tob * 0.3, pie * H * 0.62], padre: `pierna${l}` }
    h[`punta${l}`] = { en: [x, tob * 0.3, pie * H * 0.62], hasta: [x, tob * 0.3, pie * H], padre: `pie${l}` }
  }
  const e = armazon(h)
  e.persona = { H }
  return e
}
/** Dónde está un hueso en reposo (k: 0 su comienzo, 1 su final): un THREE.Vector3. */
export function punto(esq, nombre, k = 0) { const h = hueso(esq, nombre); return h.en.clone().lerp(h.hasta, k) }
/**
 * Pega una pieza o un grupo al esqueleto, donde esté. `huesos`: el nombre de uno (pieza rígida: cabeza, ojos, casco), una
 * lista (un brazo: ['brazoL', 'antebrazoL', 'manoL']; se dobla con ellos) o nada (un cuerpo de una pieza: lo reparte solo).
 */
export function vestir(pieza, esq, huesos) {
  if (!pieza?.isObject3D) throw new Error('vestir: primero va la pieza y después el esqueleto: vestir(pieza, esq, \'cabeza\')')
  if (!esq?.huesos) throw new Error('vestir: el segundo dato es el esqueleto (el de esqueleto(), armazon(), muneco().esq o animal().esq)')
  const lista = (typeof huesos === 'string' ? [huesos] : huesos ?? Object.keys(esq.reposo).filter((n) => esq.reposo[n].deforma))
  lista.forEach((n) => hueso(esq, n))
  if (lista.length === 1) {
    pieza.position.sub(esq.reposo[lista[0]].en)
    esq.huesos[lista[0]].add(pieza)
    return pieza
  }
  pieza.updateMatrixWorld(true)
  const nombres = Object.keys(esq.huesos), seg = lista.map((n) => [nombres.indexOf(n), esq.reposo[n].en, esq.reposo[n].hasta])
  const fino = Math.max(...Object.values(esq.reposo).map((h) => Math.max(h.en.y, h.hasta.y))) * 0.004
  const mallas = [], p = V(0, 0, 0), ab = V(0, 0, 0)
  pieza.traverse((h) => h.isMesh && mallas.push(h))
  const salen = mallas.map((h) => {
    const g = h.geometry.clone().applyMatrix4(h.matrixWorld), n = g.attributes.position.count
    const cuales = new Uint16Array(n * 4), pesos = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(g.attributes.position, i)
      const w = seg.map(([j, a, b]) => {
        ab.copy(b).sub(a)
        const k = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / Math.max(1e-9, ab.lengthSq())))
        return [1 / (p.distanceTo(ab.multiplyScalar(k).add(a)) + fino) ** 4, j]
      }).sort((x, y) => y[0] - x[0]).slice(0, 4)
      const total = w.reduce((s, x) => s + x[0], 0)
      w.forEach(([x, j], q) => { cuales[i * 4 + q] = j; pesos[i * 4 + q] = x / total })
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(cuales, 4))
    g.setAttribute('skinWeight', new THREE.BufferAttribute(pesos, 4))
    const s = new THREE.SkinnedMesh(g, h.material)
    s.name = h.name
    s.castShadow = s.receiveShadow = true
    s.frustumCulled = false
    esq.add(s)
    s.bind(esq.esqueleto, new THREE.Matrix4())
    return s
  })
  pieza.removeFromParent()
  return salen.length === 1 ? salen[0] : salen
}

// ------------------------------------------------------------------------------------------------ las poses
const Q = (x, y, z, g) => new THREE.Quaternion().setFromAxisAngle(V(x, y, z).normalize(), g)
/** Grados: inclina hacia adelante, gira hacia su izquierda, ladea hacia su izquierda. */
const giro = (inclina = 0, gira = 0, ladea = 0) => Q(0, 1, 0, gira * RAD).multiply(Q(1, 0, 0, inclina * RAD)).multiply(Q(0, 0, 1, -ladea * RAD))
const apunta = (desde, hacia) => new THREE.Quaternion().setFromUnitVectors(desde.clone().normalize(), hacia.clone().normalize())
const por = (...q) => q.reduce((a, b) => a.clone().multiply(b))
const DE_PIE = { cuerpo: [0, 0, 0], cadera: [0, 0, 0], pecho: [0, 0, 0], cabeza: [0, 0, 0], brazo: [3, 9], codo: [12], mano: [0, 0], pie: [0, 0, 0, 0] }
const ENTERAS = ['cuerpo', 'cadera', 'pecho', 'cabeza']
function completa(pose) {
  const r = {}
  for (const [k, v] of Object.entries(DE_PIE)) for (const c of ENTERAS.includes(k) ? [k] : [`${k}L`, `${k}R`]) {
    const x = pose[c] ?? (ENTERAS.includes(k) ? v : pose[`${k}s`] ?? v)
    r[c] = v.map((y, i) => [x].flat()[i] ?? y)
  }
  const mal = Object.keys(pose).find((k) => !r[k] && !['brazos', 'codos', 'manos', 'pies'].includes(k))
  if (mal) throw new Error(`La pose no entiende «${mal}». Se puede: ${Object.keys(r).join(', ')}, brazos, codos, manos, pies`)
  return r
}
/** Dos huesos que llegan a `meta`: los giros del de arriba y del de abajo (ambos cuelgan hacia `cuelga` en reposo) y dónde termina. */
function doblar(origen, meta, l1, l2, polo, cuelga1, cuelga2) {
  const v = meta.clone().sub(origen), d = Math.max(Math.abs(l1 - l2) + 1e-4, Math.min((l1 + l2) * 0.9995, v.length()))
  v.normalize()
  polo = polo.clone().addScaledVector(v, -polo.dot(v)).normalize()
  const c = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)))
  const rod = origen.clone().addScaledVector(v, l1 * c).addScaledVector(polo, l1 * Math.sqrt(Math.max(0, 1 - c * c)))
  const fin = origen.clone().addScaledVector(v, d)
  return [apunta(cuelga1, rod.clone().sub(origen)), apunta(cuelga2, fin.clone().sub(rod))]
}
/** Lleva los giros del espacio del personaje a cada hueso. */
function aplicar(e, G, dondeRaiz) {
  for (const [n, q] of Object.entries(G)) {
    const padre = e.reposo[n].padre
    e.huesos[n].quaternion.copy(padre && G[padre] ? G[padre].clone().invert().multiply(q) : q)
  }
  for (const [n, p] of Object.entries(dondeRaiz)) e.huesos[n].position.copy(e.reposo[n].en).add(p).sub(e.reposo[n].padre ? e.reposo[e.reposo[n].padre].en : V(0, 0, 0))
}
/**
 * Pone una persona en una pose. Lo que no se dice queda de pie y relajado.
 * cuerpo: [x, sube, adelante]   cuánto se corre la cadera, en partes del alto (sube -0.1: se agacha)
 * cadera, pecho, cabeza: [inclina, gira, ladea]   en grados, cada una sobre la anterior
 * brazoL: [adelante, afuera]   grados desde colgando: [90, 0] al frente, [0, 90] en cruz, [170, 10] arriba
 * codoL: doblado   0 estirado, 90 en ángulo
 * manoL: [dobla, ladea]
 * pieL: [x, sube, adelante, talon]   cuánto se mueve el pie en partes del alto, y los grados que levanta el talón (negativo: la punta)
 * Con L y R; brazos, codos, manos o pies ponen los dos a la vez.
 */
export function poner_pose(esq, pose) {
  if (!esq.persona) throw new Error('poner_pose es para esqueleto() o muneco(); uno propio se anima con mover_huesos')
  const P = completa(pose), R = esq.reposo, H = esq.persona.H, G = { raiz: new THREE.Quaternion() }
  const rc = giro(...P.cadera), corre = V(P.cuerpo).multiplyScalar(H), cad = R.cadera.en.clone().add(corre)
  const rp = por(rc, giro(...P.pecho))
  G.cadera = rc
  G.columna = por(rc, giro(...P.pecho.map((x) => x * 0.5)))
  G.pecho = rp
  G.cuello = por(rp, giro(...P.cabeza.map((x) => x * 0.35)))
  G.cabeza = por(rp, giro(...P.cabeza))
  for (const [l, s] of LADOS) {
    const [f, a] = P[`brazo${l}`].map((x) => x * RAD), cod = P[`codo${l}`][0] * RAD
    const d = V(s * Math.sin(a), -Math.cos(a) * Math.cos(f), Math.cos(a) * Math.sin(f))
    const flex = V(0, Math.sin(f), Math.cos(f)).multiplyScalar(Math.cos(a)).add(V(0, Math.abs(Math.sin(a)), 0))
    flex.addScaledVector(d, -flex.dot(d)).normalize()
    const d2 = d.clone().multiplyScalar(Math.cos(cod)).addScaledVector(flex, Math.sin(cod))
    const rep = apunta(R[`brazo${l}`].hasta.clone().sub(R[`brazo${l}`].en), d)
    G[`brazo${l}`] = por(rp, rep)
    const ra = (G[`antebrazo${l}`] = por(rp, apunta(d, d2), rep))
    const [dob, lad] = P[`mano${l}`].map((x) => x * RAD), eje = d.clone().cross(flex).applyQuaternion(rp), ej2 = flex.clone().applyQuaternion(rp)
    G[`mano${l}`] = por(Q(eje.x, eje.y, eje.z, dob), Q(ej2.x, ej2.y, ej2.z, lad), ra)
    // la pierna: el pie manda y la rodilla se dobla sola
    const [x, y, z, tal] = P[`pie${l}`], tob = R[`pie${l}`].en, bola = R[`pie${l}`].hasta
    const apoyo = tal >= 0 ? V(bola.x, 0, bola.z) : V(tob.x, 0, tob.z - Math.abs(bola.z - tob.z) * 0.35), rpie = Q(1, 0, 0, tal * RAD)
    const meta = tob.clone().sub(apoyo).applyQuaternion(rpie).add(apoyo).add(V(x, y, z).multiplyScalar(H))
    const ingle = R[`muslo${l}`].en.clone().sub(R.cadera.en).applyQuaternion(rc).add(cad), abajo = V(0, -1, 0)
    const largo = (n) => R[n].en.distanceTo(R[n].hasta)
    ;[G[`muslo${l}`], G[`pierna${l}`]] = doblar(ingle, meta, largo(`muslo${l}`), largo(`pierna${l}`), V(s * 0.08, 0, 1).applyQuaternion(rc), abajo, abajo)
    G[`pie${l}`] = rpie
    G[`punta${l}`] = tal > 0 ? new THREE.Quaternion() : rpie
  }
  aplicar(esq, G, { cadera: corre })
  return esq
}
const CUADROS = 24
/** Graba cómo queda el esqueleto en cada cuadro: una animación con su nombre. */
function grabar(e, nombre, dura, poner, repite, avance) {
  const id = String(nombre).trim()
  if (!id) throw new Error('A la animación le falta el nombre')
  if (!(dura > 0)) throw new Error(`«${id}»: dime cuántos segundos dura`)
  const n = Math.max(2, Math.round(dura * CUADROS)), T = [], giros = {}, sitios = {}
  for (let i = 0; i <= n; i++) {
    poner(repite && i === n ? 0 : i / n)
    T.push((i / n) * dura)
    for (const [b, h] of Object.entries(e.huesos)) {
      const g = (giros[b] ??= []), q = h.quaternion.clone()
      // un giro se puede escribir con dos signos: el que va por el lado corto
      if (g.length && q.x * g.at(-4) + q.y * g.at(-3) + q.z * g.at(-2) + q.w * g.at(-1) < 0) q.set(-q.x, -q.y, -q.z, -q.w)
      g.push(q.x, q.y, q.z, q.w)
      ;(sitios[b] ??= []).push(h.position.x, h.position.y, h.position.z)
    }
  }
  const cambia = (v, w) => v.some((x, i) => Math.abs(x - v[i % w]) > 1e-6) || v.slice(0, w).some((x, i) => Math.abs(x - rep[i]) > 1e-6)
  let rep = [0, 0, 0]
  const pistas = Object.keys(e.huesos).flatMap((b) => [
    new THREE.QuaternionKeyframeTrack(`${b}.quaternion`, T, giros[b]),
    ...((rep = e.reposo[b].en.clone().sub(e.reposo[b].padre ? e.reposo[e.reposo[b].padre].en : V(0, 0, 0)).toArray()), cambia(sitios[b], 3) ? [new THREE.VectorKeyframeTrack(`${b}.position`, T, sitios[b])] : [])
  ])
  const clip = new THREE.AnimationClip(id, dura, pistas)
  clip.suyo = { repite, avance }
  e.animations = e.animations.filter((a) => a.name !== id)
  e.animations.push(clip)
  // vuelve al reposo: lo que otra animación no mueve tiene que quedar en su sitio
  for (const [b, h] of Object.entries(e.huesos)) { const x = e.reposo[b]; h.quaternion.identity(); h.position.copy(x.en).sub(x.padre ? e.reposo[x.padre].en : V(0, 0, 0)) }
  return e
}
/** Entre claves, sin frenar en cada una: solo se detiene donde cambia de rumbo. `lee(i)`: la lista de números de la clave i. */
function entre(tiempos, lee, t) {
  const n = tiempos.length
  if (n === 1 || t <= tiempos[0]) return lee(0)
  if (t >= tiempos[n - 1]) return lee(n - 1)
  let i = 0
  while (t > tiempos[i + 1]) i++
  const h = tiempos[i + 1] - tiempos[i], k = (t - tiempos[i]) / h, [p0, p1] = [lee(i), lee(i + 1)], a = i ? lee(i - 1) : p0, b = i + 2 < n ? lee(i + 2) : p1
  return p0.map((x, j) => {
    const d = (p1[j] - x) / h
    const m = (d1, d2) => (d1 * d2 <= 0 ? 0 : (2 * d1 * d2) / (d1 + d2))
    const m0 = i ? m((x - a[j]) / (tiempos[i] - tiempos[i - 1]), d) : 0, m1 = i + 2 < n ? m(d, (b[j] - p1[j]) / (tiempos[i + 2] - tiempos[i + 1])) : 0
    return x * (1 + 2 * k) * (1 - k) ** 2 + p1[j] * k * k * (3 - 2 * k) + m0 * h * k * (1 - k) ** 2 + m1 * h * k * k * (k - 1)
  })
}
/**
 * Una animación para esqueleto() o muneco(). `claves`: [[segundo, pose], …] (pasa suave de una a otra) o una función que da
 * la pose para u de 0 a 1 (con `dura`). `repite` (sí por defecto): termina como empieza. `avance`: lo que camina en una vuelta, en altos (si camina). El nombre es el que se usa en la escena: saludar, volar, teclear…
 */
export function accion(esq, nombre, claves, opciones = {}) {
  const o = revisar('accion', opciones, ['dura', 'repite', 'avance']), repite = o.repite !== false
  if (typeof claves === 'function') return grabar(esq, nombre, o.dura ?? 1, (u) => poner_pose(esq, claves(u)), repite, o.avance)
  const c = claves.map(([t, p]) => [t, completa(p)]).sort((a, b) => a[0] - b[0])
  if (repite && JSON.stringify(c.at(-1)[1]) !== JSON.stringify(c[0][1])) c.push([c.at(-1)[0] + 0.5, c[0][1]])
  const T = c.map((x) => x[0]), dura = T.at(-1)
  return grabar(esq, nombre, dura, (u) => poner_pose(esq, Object.fromEntries(Object.keys(c[0][1]).map((k) => [k, entre(T, (i) => c[i][1][k], u * dura)]))), repite, o.avance)
}
/**
 * Una animación para cualquier esqueleto. `claves`: [[segundo, { ala: [x, y, z], cuerpo: { giro: [x, y, z], mueve: [x, y, z] } }], …]
 * o una función de u (0 a 1) que devuelve eso mismo (con `dura`). Grados y distancias desde el reposo; lo que no se dice no se mueve.
 */
export function mover_huesos(esq, nombre, claves, opciones = {}) {
  const o = revisar('mover_huesos', opciones, ['dura', 'repite', 'avance']), repite = o.repite !== false, nombres = Object.keys(esq.huesos)
  const plana = (p) => { Object.keys(p).forEach((n) => hueso(esq, n)); return nombres.flatMap((n) => { const x = p[n] ?? [0, 0, 0], g = Array.isArray(x) ? x : x.giro ?? [0, 0, 0]; return [...g, ...(Array.isArray(x) ? [0, 0, 0] : x.mueve ?? [0, 0, 0])] }) }
  const poner = (v) => nombres.forEach((n, i) => {
    const h = esq.reposo[n], [x, y, z, mx, my, mz] = v.slice(i * 6, i * 6 + 6)
    esq.huesos[n].quaternion.setFromEuler(new THREE.Euler(x * RAD, y * RAD, z * RAD, 'YXZ'))
    esq.huesos[n].position.copy(h.en).sub(h.padre ? esq.reposo[h.padre].en : V(0, 0, 0)).add(V(mx, my, mz))
  })
  if (typeof claves === 'function') return grabar(esq, nombre, o.dura ?? 1, (u) => poner(plana(claves(u))), repite, o.avance)
  const c = claves.map(([t, p]) => [t, plana(p)]).sort((a, b) => a[0] - b[0])
  if (repite && JSON.stringify(c.at(-1)[1]) !== JSON.stringify(c[0][1])) c.push([c.at(-1)[0] + 0.5, c[0][1]])
  const T = c.map((x) => x[0])
  return grabar(esq, nombre, T.at(-1), (u) => poner(entre(T, (i) => c[i][1], u * T.at(-1))), repite, o.avance)
}

function andar({ zancada, apoyo, alza, agacha, salta, tronco, brazo, codo, talon }) {
  return (u) => {
    const p = {}
    for (const [l, s] of LADOS) {
      const f = (u + (s > 0 ? 0 : 0.5)) % 1
      let z, y, t
      if (f < apoyo) { const k = f / apoyo; z = zancada / 2 - zancada * k; y = 0; t = -14 * (1 - paso(k / 0.2)) + talon * paso((k - 0.62) / 0.38) } // pisa: va hacia atrás, parejo
      else { const k = (f - apoyo) / (1 - apoyo); z = -zancada / 2 + zancada * paso(k); y = alza * Math.sin(Math.PI * k); t = talon * (1 - paso(k / 0.55)) - 14 * paso((k - 0.6) / 0.4) } // en el aire: vuelve adelante
      p[`pie${l}`] = [0, y, z, t]
      const m = Math.cos(TAU * f)
      p[`brazo${l}`] = [-brazo * m + tronco * 0.6, 9]
      p[`codo${l}`] = codo - codo * 0.25 * m
    }
    const g = Math.cos(TAU * u)
    return { ...p, cuerpo: [0.008 * Math.sin(TAU * u), -agacha - salta * Math.cos(2 * TAU * (u - 0.05)), 0], cadera: [tronco * 0.4, -6 * g, 0], pecho: [tronco * 0.6, 13 * g, 0], cabeza: [-tronco * 0.8, -7 * g, 0] }
  }
}
export const ANIMACIONES = ['quieto', 'caminar', 'correr', 'saludar', 'celebrar', 'hablar', 'saltar', 'pensar', 'asustarse', 'llorar', 'bailar', 'sentarse', 'senalar']
/** Las animaciones de siempre, ya hechas para esqueleto(): quieto, caminar, correr, saludar, celebrar, hablar, saltar, pensar, asustarse, llorar, bailar, sentarse, senalar. Todas si no dices cuáles. */
export function animaciones(esq, cuales) {
  if (!esq.persona) throw new Error('animaciones es para esqueleto(); uno propio se anima con mover_huesos')
  const L = esq.reposo.musloL.en.y / esq.persona.H, z = L * 0.62, S = (u, n = 1, d = 0) => Math.sin(TAU * (u * n + d))
  const sentado = { cuerpo: [0, -L * 0.48, -L * 0.42], cadera: [-4, 0, 0], pies: [0, 0, 0.02, 0], brazos: [42, 5], codos: 48 }
  const lista = {
    quieto: [(u) => ({ cuerpo: [0.004 * S(u), -0.004 + 0.003 * S(u, 2), 0], pecho: [1.5 * S(u, 2), 1.5 * S(u), 0], cabeza: [-S(u, 2, -0.1), 4 * S(u, 1, 0.1), 1.5 * S(u)], brazoL: [3 + 2 * S(u, 2), 9 + 1.5 * S(u, 2)], brazoR: [3 + 2 * S(u, 2, 0.1), 9 + 1.5 * S(u, 2)], codos: 14 + 2 * S(u, 2) }), 4],
    caminar: [andar({ zancada: z, apoyo: 0.6, alza: 0.035, agacha: 0.028, salta: 0.01, tronco: 4, brazo: 27, codo: 22, talon: 34 }), 1, true, z / 0.6],
    correr: [andar({ zancada: z * 1.15, apoyo: 0.36, alza: 0.13, agacha: 0.035, salta: 0.022, tronco: 14, brazo: 48, codo: 82, talon: 45 }), 0.62, true, (z * 1.15) / 0.36],
    saludar: [(u) => { const k = paso(u / 0.16) * (1 - paso((u - 0.84) / 0.16)); return { brazoR: [3, 9 + 91 * k], codoR: 12 + (76 + 24 * S(u, 4)) * k, cabeza: [0, 0, -7 * k], pecho: [0, 0, 3 * k], cuerpo: [0.01 * k, 0, 0] } }, 2.4],
    celebrar: [(u) => {
      const v = (u * 2) % 1, aire = v > 0.3 && v < 0.8 ? Math.sin((Math.PI * (v - 0.3)) / 0.5) : 0, baja = paso(v / 0.15) * (1 - paso((v - 0.2) / 0.1)) + paso((v - 0.8) / 0.08) * (1 - paso((v - 0.9) / 0.1))
      return { cuerpo: [0, 0.16 * aire - 0.06 * baja, 0], pies: [0, 0.15 * aire, -0.02 * aire, 22 * aire], brazos: [150 - 60 * baja, 25 + 12 * aire], codos: 35 - 25 * aire + 40 * baja, cabeza: [-12 * aire + 6 * baja, 0, 0] }
    }, 1.8],
    hablar: [(u) => ({ brazoL: [28 + 14 * S(u, 2), 16 + 6 * S(u)], brazoR: [30 + 14 * S(u, 2, 0.4), 16 + 6 * S(u, 1, 0.3)], codoL: 62 + 20 * S(u, 2, 0.1), codoR: 66 + 20 * S(u, 3, 0.5), cabeza: [4 * S(u, 3), 8 * S(u), 4 * S(u, 2)], pecho: [2 * S(u, 2), 5 * S(u), 0] }), 3],
    saltar: [[[0, {}], [0.36, { cuerpo: [0, -0.1, 0], cadera: [14, 0, 0], brazos: [-35, 14], codos: 20 }], [0.55, { cuerpo: [0, 0.1, 0], pies: [0, 0.07, 0, 40], brazos: [150, 14] }], [0.72, { cuerpo: [0, 0.26, 0], pies: [0, 0.27, 0, 25], brazos: [165, 18] }], [0.91, { cuerpo: [0, 0.02, 0], pies: [0, 0.02, 0, 5], brazos: [70, 20] }], [1.04, { cuerpo: [0, -0.09, 0], cadera: [12, 0, 0], brazos: [20, 14], codos: 30 }], [1.3, {}]]],
    pensar: [(u) => ({ brazoR: [38, 6], codoR: 128, brazoL: [22, 2], codoL: 88, cabeza: [-7 + 2 * S(u), 10 + 4 * S(u), 9], pecho: [0, 4, 3], cuerpo: [0.012, -0.004, 0] }), 3],
    asustarse: [(u) => { const k = paso(u / 0.07) * (1 - paso((u - 0.85) / 0.15)), t = k * S(u, 14); return { cuerpo: [0.003 * t, -0.035 * k, -0.05 * k], cadera: [-6 * k, 0, 0], pecho: [-8 * k, 0, 0], cabeza: [-6 * k, 2 * t, 0], brazos: [3 + 62 * k, 9 + 24 * k], codos: 12 + 98 * k } }, 2],
    llorar: [(u) => { const t = S(u, 8); return { cuerpo: [0, -0.012 + 0.004 * t, 0], pecho: [16 + 2 * t, 0, 0], cabeza: [17 + 2 * t, 3 * S(u), 0], brazos: [68, 6], codos: 122 + 4 * t } }, 3],
    bailar: [(u) => { const v = S(u, 2); return { cuerpo: [0.035 * v, -0.03 - 0.018 * S(u, 4, 0.25), 0], cadera: [0, 12 * v, 5 * v], pecho: [0, -20 * v, -7 * v], cabeza: [3 * S(u, 4), 10 * v, 7 * v], brazoL: [55 + 45 * v, 28], brazoR: [55 - 45 * v, 28], codos: 78, pieL: [0, 0, 0, Math.max(0, -20 * v)], pieR: [0, 0, 0, Math.max(0, 20 * v)] } }, 1.8],
    sentarse: [[[0, {}], [0.42, { cuerpo: [0, -L * 0.2, -L * 0.2], cadera: [26, 0, 0], cabeza: [-12, 0, 0], brazos: [38, 10] }], [0.96, sentado], [1.2, sentado]], null, false],
    senalar: [(u) => { const k = paso(u / 0.2) * (1 - paso((u - 0.82) / 0.18)); return { brazoL: [3 + 12 * k, 9 + 76 * k], codoL: 12 - 8 * k, cabeza: [0, 34 * k, 0], pecho: [0, 12 * k, 0] } }, 2.4]
  }
  for (const n of cuales ?? ANIMACIONES) {
    if (!lista[n]) throw new Error(`No hay animación «${n}». Están: ${ANIMACIONES.join(', ')}. Las demás, con accion()`)
    const [f, t, r, avance] = lista[n]
    accion(esq, n, f, { ...(t ? { dura: t } : {}), repite: r !== false, avance })
  }
  return esq
}

// ------------------------------------------------------------------------------------------------ personajes completos
/**
 * Una persona completa, con esqueleto y animaciones, para empezar de algo que ya funciona: cámbiale medidas y colores y
 * agrégale lo suyo (gorra, cola, mochila…) con `vestir(pieza, esq, 'cabeza')`. `peinado`: corto, largo, rulos, punk o null.
 * `boca`: feliz, seria, sorpresa o null. `grosor`: 0.7 flaco, 1.3 gordito. `mangas`: cortas o largas. `linea`: contorno de
 * dibujo (0.004). `animar`: qué animaciones (todas si no dices). Devuelve { esq, partes, cara }: `cara(x, y, fuera)` da un
 * punto de la cara (x e y de -1 a 1) para ponerle cosas. Al final, `return esq`.
 */
export function muneco(opciones = {}) {
  const { piel = '#f2b48c', ropa = '#3d7fd9', pantalon = '#2e3a59', zapatos = '#f4f1ea', pelo = '#3a2418', ojos = '#17171c', peinado = 'corto', cabeza = 0.28, piernas = 0.36, grosor = 1, linea = 0, boca = 'feliz', mangas = 'cortas', animar } =
    revisar('muneco', opciones, ['piel', 'ropa', 'pantalon', 'zapatos', 'pelo', 'ojos', 'peinado', 'cabeza', 'piernas', 'grosor', 'linea', 'boca', 'mangas', 'animar'])
  const A = 0.1 * grosor, e = esqueleto({ cabeza, piernas, hombros: 0.055 + A * 0.62, caderas: 0.02 + A * 0.38, brazos: 0.34, pie: 0.115 }), P = {}
  const yc = punto(e, 'cadera').y, yh = punto(e, 'cabeza').y, T = yh - yc
  P.torso = vestir(tubo([0, 0.3, 0.62, 0.86, 0.96].map((k) => [0, yc + T * k, 0]), [0.8, 0.86, 0.86, 0.7, 0.36].map((r) => A * r), ropa, { detalle: 32, ancho: 1.18, nombre: 'torso' }), e, ['cadera', 'columna', 'pecho'])
  P.cintura = vestir(tubo([[0, yc - 0.02, 0], [0, yc + T * 0.08, 0]], [A * 0.8, A * 0.87], pantalon, { detalle: 32, ancho: 1.2, nombre: 'cintura' }), e, 'cadera')
  P.cuello = vestir(tubo([[0, yh - T * 0.14, 0], [0, yh + cabeza * 0.14, 0]], A * 0.36, piel, { nombre: 'cuello' }), e, ['pecho', 'cuello', 'cabeza'])
  const c = V(0, yh + cabeza * 0.5, 0), rx = cabeza * 0.5, rz = cabeza * 0.46, ry = cabeza * 0.52
  const cara = (x, y, fuera = 0) => c.clone().add(V(x * rx, y * ry, Math.sqrt(Math.max(0.02, 1 - x * x - y * y)) * rz).multiplyScalar(1 + fuera))
  P.cabeza = vestir(esfera(1, piel, { en: c, escala: [rx, ry, rz], detalle: 40, nombre: 'craneo' }), e, 'cabeza')
  for (const [l, s] of LADOS) {
    P[`oreja${l}`] = vestir(esfera(cabeza * 0.085, piel, { en: c.clone().add(V(s * rx * 0.98, -0.08 * ry, 0)), escala: [0.6, 1.1, 0.9], nombre: 'oreja' }), e, 'cabeza')
    P[`ojo${l}`] = vestir(esfera(cabeza * 0.075, ojos, { en: cara(s * 0.36, 0.02, -0.02), escala: [0.85, 1.25, 0.5], nombre: 'ojo' }), e, 'cabeza')
    P[`brillo${l}`] = vestir(esfera(cabeza * 0.02, '#ffffff', { en: cara(s * 0.36 + 0.035, 0.1, 0.055), detalle: 12, nombre: 'brillo' }), e, 'cabeza')
    P[`ceja${l}`] = vestir(tubo([cara(s * 0.22, 0.3, 0.015), cara(s * 0.37, 0.36, 0.015), cara(s * 0.5, 0.3, 0.015)], [0.012, 0.02, 0.01].map((r) => cabeza * r), pelo, { detalle: 10, nombre: 'ceja' }), e, 'cabeza')
    const b = [`brazo${l}`, `antebrazo${l}`, `mano${l}`].map((n) => punto(e, n)), r = A * 0.36
    P[`brazo${l}`] = vestir(tubo([b[0], b[0].clone().lerp(b[1], 0.5), b[1], b[1].clone().lerp(b[2], 0.5), b[2]], [1.08, 1, 0.92, 0.85, 0.74].map((k) => r * k), mangas === 'cortas' ? piel : ropa, { nombre: 'brazo' }), e, [`brazo${l}`, `antebrazo${l}`])
    if (mangas === 'cortas') P[`manga${l}`] = vestir(tubo([b[0], b[0].clone().lerp(b[1], 0.35), b[0].clone().lerp(b[1], 0.72)], [1.25, 1.28, 1.36].map((k) => r * k), ropa, { nombre: 'manga' }), e, [`brazo${l}`, `antebrazo${l}`])
    const m = b[2], d = punto(e, `mano${l}`, 1).sub(m).normalize(), a = (k) => m.clone().addScaledVector(d, k)
    P[`mano${l}`] = vestir(unir(esfera(r * 1.05, piel, { en: a(0.02), escala: [0.9, 1.05, 1] }), tubo([a(0.02), a(0.052)], [r * 0.95, r * 0.7], piel), tubo([a(0.012), a(0.034).add(V(0, 0, r * 1.15))], [r * 0.42, r * 0.34], piel)), e, `mano${l}`)
    const j = [`muslo${l}`, `pierna${l}`, `pie${l}`].map((n) => punto(e, n)), g = A * 0.46
    P[`pierna${l}`] = vestir(tubo([j[0], j[0].clone().lerp(j[1], 0.5), j[1], j[1].clone().lerp(j[2], 0.5), j[2]], [1.06, 1, 0.9, 0.84, 0.84].map((k) => g * k), pantalon, { nombre: 'pantalon' }), e, [`muslo${l}`, `pierna${l}`])
    const t = punto(e, `pie${l}`), bola = punto(e, `punta${l}`), fin = punto(e, `punta${l}`, 1)
    P[`zapato${l}`] = vestir(mover(masa([[t.x, 0.035, t.z - 0.008, 0.036], [t.x, 0.032, t.z + 0.03, 0.036], [bola.x, 0.028, bola.z, 0.036], [fin.x, 0.026, fin.z - 0.02, 0.032]], zapatos, { detalle: 0.009, nombre: 'zapato' }), (p) => { p.y = Math.max(0, p.y) }), e, [`pie${l}`, `punta${l}`])
  }
  P.nariz = vestir(esfera(cabeza * 0.045, piel, { en: cara(0, -0.12), escala: [1, 0.9, 1], nombre: 'nariz' }), e, 'cabeza')
  if (boca === 'sorpresa') P.boca = vestir(esfera(cabeza * 0.06, '#6b1f24', { en: cara(0, -0.42, -0.02), escala: [0.9, 1.2, 0.4], nombre: 'boca' }), e, 'cabeza')
  else if (boca) P.boca = vestir(tubo([-0.26, -0.13, 0, 0.13, 0.26].map((x) => cara(x, -0.36 - (boca === 'feliz' ? 0.1 : 0) * (1 - (x / 0.26) ** 2), 0.004)), [0.008, 0.016, 0.016, 0.016, 0.008].map((r) => cabeza * r), '#6b1f24', { detalle: 10, nombre: 'boca' }), e, 'cabeza')
  if (peinado) {
    const r = azar(4), n = 36, f = 16, v = [], caras = [], enCabeza = (a, th, k) => c.clone().add(V(Math.cos(a) * Math.sin(th) * rx, Math.cos(th) * ry, -Math.sin(a) * Math.sin(th) * rz).multiplyScalar(k))
    // el casco de pelo: la cabeza un poco más grande, sin la cara
    for (let i = 0; i <= f; i++) for (let k = 0; k < n; k++) { const a = (k / n) * TAU, frente = Math.max(0, -Math.sin(a)); v.push(enCabeza(a, ((peinado === 'punk' ? 70 - 25 * frente : 112 - 62 * frente ** 0.7) * RAD * i) / f, i < f ? 1.075 : 1)) }
    for (let i = 0; i < f; i++) for (let k = 0; k < n; k++) { const a = i * n + k, b = i * n + ((k + 1) % n); caras.push([a, a + n, b + n, b]) }
    const partes = [malla(v, caras, pelo, { nombre: 'casco' })]
    if (peinado === 'largo') for (const x of [-0.8, -0.45, 0, 0.45, 0.8]) partes.push(tubo([[x * rx, ry * 0.2, -rz * (Math.abs(x) < 0.6 ? 0.75 : 0.35)], [x * rx * 1.15, -ry * 0.6, -rz * 0.85], [x * rx * 1.1, -ry * 1.35, -rz * 0.75]].map((p) => V(p).add(c)), [0.16, 0.17, 0.05].map((k) => cabeza * k), pelo, { detalle: 14 }))
    else if (peinado === 'rulos') for (let i = 0; i < 46; i++) { const a = r(0, TAU), th = r(0, 88) * RAD; if (Math.sin(a) < -0.35 && th > 52 * RAD) continue; partes.push(esfera(cabeza * r(0.1, 0.14), pelo, { en: enCabeza(a, th, 1.1), detalle: 14 })) }
    else if (peinado === 'punk') for (let k = 0; k < 7; k++) { const th = (-58 + k * 24) * RAD, p0 = c.clone().add(V(0, Math.cos(th) * ry, -Math.sin(th) * rz)); partes.push(tubo([p0, p0.clone().addScaledVector(p0.clone().sub(c), 0.65)], [cabeza * 0.11, cabeza * 0.012], pelo, { detalle: 12 })) }
    else for (const [x, y, g] of [[-0.5, 0.62, 0.11], [-0.18, 0.7, 0.13], [0.2, 0.68, 0.13], [0.52, 0.58, 0.1]]) partes.push(tubo([cara(x * 0.8, Math.min(0.93, y + 0.2), 0.04), cara(x + 0.08, y, 0.06), cara(x + 0.2, y - 0.2, 0.03)], [cabeza * g, cabeza * g * 0.85, cabeza * 0.02], pelo, { detalle: 12 }))
    P.pelo = vestir(unir(partes), e, 'cabeza')
  }
  if (linea) { e.updateMatrixWorld(true); for (const [k, p] of Object.entries(P)) if (!/^(brillo|boca|ceja|nariz)/.test(k)) contorno(p, linea) }
  animaciones(e, animar)
  return { esq: e, partes: P, cara }
}
/**
 * Un animal de cuatro patas completo (perro, gato, caballo, vaca, león, dinosaurio…), con esqueleto y sus animaciones: quieto, caminar,
 * correr, comer, saltar, sentarse. `patas`: su largo (0.2 salchicha, 0.38 perro, 0.6 caballo). `largo`: el del cuerpo.
 * `cabeza`: 0.4 caricatura, 0.28 realista. `cuello`: 0.1 a 0.6. `hocico`: 0.1 chato a 0.4 largo. `orejas`: puntas, caidas, redondas o null. `cola`: larga, corta, peluda o null.
 * `grosor`. Agrégale manchas, cuernos, melena, alas… con vestir. Huesos: raiz, cuerpo, lomo, cuello, cabeza, cola1, cola2 y,
 * con DL, DR, TL, TR (delantera o trasera, izquierda o derecha), pata, cana, pezuna. Devuelve { esq, partes, cabeza }: `cabeza` es el centro de su cabeza.
 */
export function animal(opciones = {}) {
  const { color = '#c98a4b', panza = '#f1d9b5', oscuro = '#2b2226', patas = 0.38, largo = 0.78, cuello = 0.15, cabeza = 0.4, hocico = 0.16, orejas = 'puntas', cola = 'larga', grosor = 1, linea = 0, animar } =
    revisar('animal', opciones, ['color', 'panza', 'oscuro', 'patas', 'largo', 'cuello', 'cabeza', 'hocico', 'orejas', 'cola', 'grosor', 'linea', 'animar'])
  const g = 0.16 * grosor, yl = patas + g * 0.7, d = largo / 2 - 0.06, w = g * 0.62
  const cue = V(0, yl + g * 0.35, d * 0.95), cab = cue.clone().add(V(0, cuello, cuello * 0.55 + 0.04)), cen = cab.clone().add(V(0, cabeza * 0.22, cabeza * 0.2))
  const h = {
    raiz: { en: [0, 0, 0], hasta: [0, 0, 0.1], deforma: false },
    cuerpo: { en: [0, yl, -d], hasta: [0, yl, 0], padre: 'raiz' },
    lomo: { en: [0, yl, 0], hasta: [0, yl, d], padre: 'cuerpo' },
    cuello: { en: cue, hasta: cab, padre: 'lomo' },
    cabeza: { en: cab, hasta: cen.clone().add(V(0, 0, cabeza * 0.5)), padre: 'cuello' },
    cola1: { en: [0, yl + g * 0.5, -d - g * 0.6], hasta: [0, yl + g * 0.6, -d - g * 0.6 - 0.14], padre: 'cuerpo' },
    cola2: { en: [0, yl + g * 0.6, -d - g * 0.6 - 0.14], hasta: [0, yl + g * 1.5, -d - g * 0.6 - 0.36], padre: 'cola1' }
  }
  const P = {}, LISTA = [['DL', 1, d * 0.86], ['DR', -1, d * 0.86], ['TL', 1, -d], ['TR', -1, -d]]
  for (const [n, s, z] of LISTA) {
    const rod = V(s * w, patas * 0.48, z + (n[0] === 'D' ? 0.012 : 0.03)), tob = V(s * w, 0.05, z)
    h[`pata${n}`] = { en: [s * w, yl - g * 0.15, z], hasta: rod, padre: n[0] === 'D' ? 'lomo' : 'cuerpo' }
    h[`cana${n}`] = { en: rod, hasta: tob, padre: `pata${n}` }
    h[`pezuna${n}`] = { en: tob, hasta: tob.clone().add(V(0, -0.03, 0.06)), padre: `cana${n}` }
  }
  const e = armazon(h)
  P.cuerpo = vestir(tubo([[0, yl, -d - g * 0.25], [0, yl + 0.005, -d * 0.4], [0, yl + 0.01, d * 0.35], [0, yl + 0.015, d + g * 0.15]], [g * 0.9, g * 0.95, g * 1.05, g * 0.92], color, { detalle: 30, ancho: 0.95, nombre: 'lomo' }), e, ['cuerpo', 'lomo'])
  P.panza = vestir(tubo([[0, yl - g * 0.22, -d * 0.7], [0, yl - g * 0.26, 0], [0, yl - g * 0.16, d * 0.95]], [g * 0.6, g * 0.82, g * 0.8], panza, { detalle: 24, nombre: 'panza' }), e, ['cuerpo', 'lomo'])
  P.cuello = vestir(tubo([cue.clone().add(V(0, -g * 0.35, -0.03)), cue.clone().lerp(cab, 0.5), cab.clone().add(V(0, cabeza * 0.1, cabeza * 0.05))], [g * 0.85, g * 0.62, g * 0.55], color, { nombre: 'cuello' }), e, ['lomo', 'cuello', 'cabeza'])
  const r = cabeza * 0.42, ho = cen.clone().add(V(0, -r * 0.3, r * 0.75 + hocico * 0.35))
  const craneo = masa([[...cen.toArray(), r], [cen.x, cen.y - r * 0.18, cen.z + r * 0.35, r * 0.72]], color, { detalle: r / 9, nombre: 'craneo' }), rayo = new THREE.Raycaster()
  craneo.material.side = THREE.DoubleSide
  /** Un punto de la piel de la cabeza, mirando desde su centro hacia ahí. */
  const piel = (x, y, z, fuera = 0) => { const dir = V(x, y, z).normalize(); rayo.set(cen, dir); return (rayo.intersectObject(craneo)[0]?.point ?? cen.clone().addScaledVector(dir, r)).addScaledVector(dir, fuera * r) }
  const ojos = Object.fromEntries(LADOS.map(([l, s]) => [l, [piel(s * 0.5, 0.26, 1, -0.02), piel(s * 0.46, 0.34, 1, 0.1)]]))
  craneo.material.side = THREE.FrontSide
  P.cabeza = vestir(craneo, e, 'cabeza')
  P.hocico = vestir(tubo([cen.clone().add(V(0, -r * 0.28, r * 0.3)), ho, ho.clone().add(V(0, -0.005, hocico * 0.35))], [r * 0.58, r * 0.46, r * 0.36], panza, { ancho: 1.15, nombre: 'hocico' }), e, 'cabeza')
  P.nariz = vestir(esfera(r * 0.17, oscuro, { en: ho.clone().add(V(0, r * 0.26, hocico * 0.35 + r * 0.26)), escala: [1.3, 0.9, 0.8], nombre: 'nariz' }), e, 'cabeza')
  P.boca = vestir(tubo([-0.3, 0, 0.3].map((x) => ho.clone().add(V(x * r, -r * 0.16 + x * x * r * 0.5, hocico * 0.35 + r * (0.36 - x * x * 0.9)))), r * 0.025, oscuro, { detalle: 8, nombre: 'boca' }), e, 'cabeza')
  for (const [l, s] of LADOS) {
    const [ojo, luz] = ojos[l]
    P[`ojo${l}`] = vestir(esfera(r * 0.16, oscuro, { en: ojo, escala: [0.9, 1.25, 0.65], nombre: 'ojo' }), e, 'cabeza')
    P[`brillo${l}`] = vestir(esfera(r * 0.045, '#ffffff', { en: luz, detalle: 10, nombre: 'brillo' }), e, 'cabeza')
    const base = cen.clone().add(V(s * r * 0.6, r * 0.72, -r * 0.05))
    if (orejas === 'puntas') P[`oreja${l}`] = vestir(tubo([base, base.clone().add(V(s * r * 0.16, r * 0.45, 0)), base.clone().add(V(s * r * 0.22, r * 0.85, 0))], [r * 0.3, r * 0.2, r * 0.03], color, { nombre: 'oreja', detalle: 14 }), e, 'cabeza')
    else if (orejas === 'caidas') P[`oreja${l}`] = vestir(tubo([base.clone().add(V(0, -r * 0.1, 0)), base.clone().add(V(s * r * 0.5, -r * 0.3, 0)), base.clone().add(V(s * r * 0.5, -r * 1.1, r * 0.05))], [r * 0.14, r * 0.2, r * 0.26], oscuro, { nombre: 'oreja', detalle: 14 }), e, 'cabeza')
    else if (orejas) P[`oreja${l}`] = vestir(esfera(r * 0.32, color, { en: base.clone().add(V(s * r * 0.08, r * 0.1, 0)), escala: [1, 1, 0.45], nombre: 'oreja' }), e, 'cabeza')
  }
  if (cola) {
    const a = punto(e, 'cola1'), b = punto(e, 'cola2'), z = punto(e, 'cola2', 1), k = { larga: [0.03, 0.026, 0.02], corta: [0.035, 0.02, 0.01], peluda: [0.035, 0.1, 0.03] }[cola]
    if (!k) throw new Error(`animal: la cola es larga, corta, peluda o null (no «${cola}»)`)
    P.cola = vestir(tubo([a.clone().add(V(0, -0.02, 0.05)), b, cola === 'corta' ? b.clone().lerp(z, 0.2) : z], k, color, { nombre: 'rabo' }), e, ['cola1', 'cola2'])
  }
  for (const [n] of LISTA) {
    const a = punto(e, `pata${n}`), b = punto(e, `cana${n}`), c = punto(e, `pezuna${n}`), f = g * 0.34
    P[`pata${n}`] = vestir(tubo([a, a.clone().lerp(b, 0.55), b, b.clone().lerp(c, 0.6), c], [f * 1.5, f * 1.15, f * 0.85, f * 0.72, f * 0.8], color, { nombre: 'pata' }), e, [`pata${n}`, `cana${n}`])
    P[`pezuna${n}`] = vestir(mover(masa([[c.x, 0.032, c.z + 0.004, f * 0.85], [c.x, 0.028, c.z + f * 0.75, f * 0.75]], panza, { detalle: f / 5, nombre: 'zarpa' }), (p) => { p.y = Math.max(0, p.y) }), e, `pezuna${n}`)
  }
  // las patas pisan solas: se dice dónde va cada pie y cómo está el cuerpo
  const R = e.reposo, abajo = (n) => R[n].hasta.clone().sub(R[n].en)
  const pose = ({ cuerpo = [0, 0, 0], inclina = 0, gira = 0, dobla = 0, cue = [0, 0], cab = [0, 0, 0], rabo = [0, 0], pies = {} }) => {
    const G = { raiz: new THREE.Quaternion() }, corre = V(cuerpo)
    G.cuerpo = giro(inclina, gira, 0)
    G.lomo = por(G.cuerpo, giro(dobla, -gira * 2, 0))
    G.cuello = por(G.lomo, giro(...cue)); G.cabeza = por(G.cuello, giro(...cab))
    G.cola1 = por(G.cuerpo, giro(-rabo[0], rabo[1], 0)); G.cola2 = por(G.cola1, giro(-rabo[0] * 0.7, rabo[1] * 0.9, 0))
    const en = { cuerpo: R.cuerpo.en.clone().add(corre) }
    en.lomo = R.lomo.en.clone().sub(R.cuerpo.en).applyQuaternion(G.cuerpo).add(en.cuerpo)
    for (const [n] of LISTA) {
      const padre = R[`pata${n}`].padre, [x, y, z, t = 0] = pies[n] ?? [0, 0, 0], o = R[`pata${n}`].en.clone().sub(R[padre].en).applyQuaternion(G[padre]).add(en[padre])
      const a = abajo(`pata${n}`), b = abajo(`cana${n}`)
      ;[G[`pata${n}`], G[`cana${n}`]] = doblar(o, R[`pezuna${n}`].en.clone().add(V(x, y, z)), a.length(), b.length(), V(0, 0, 1), a, b)
      G[`pezuna${n}`] = Q(1, 0, 0, t * RAD)
    }
    aplicar(e, G, { cuerpo: corre })
  }
  const S = (u, n = 1, f = 0) => Math.sin(TAU * (u * n + f))
  const marcha = (fases, zancada, apoyo, alza, sube, opc = {}) => (u) => {
    const pies = {}
    for (const n of Object.keys(fases)) {
      const f = (u + fases[n]) % 1
      if (f < apoyo) pies[n] = [0, 0, zancada / 2 - (zancada * f) / apoyo, 0]
      else { const k = (f - apoyo) / (1 - apoyo); pies[n] = [0, alza * Math.sin(Math.PI * k), -zancada / 2 + zancada * paso(k), 45 * Math.sin(Math.PI * Math.min(1, k * 1.2)) * (1 - k)] }
    }
    return { pies, cuerpo: [0, sube * S(u, opc.veces ?? 2), 0], ...(opc.mas?.(u) ?? {}) }
  }
  const anima = {
    quieto: [(u) => ({ cuerpo: [0, 0.004 * S(u, 2) - 0.004, 0], cue: [2 * S(u, 2), 6 * S(u)], cab: [-2 * S(u, 2, 0.1), 8 * S(u, 1, 0.1), 5 * S(u, 1, 0.3)], rabo: [6, 22 * S(u, 6)] }), 4],
    caminar: [marcha({ TL: 0, DL: 0.25, TR: 0.5, DR: 0.75 }, patas * 0.62, 0.64, patas * 0.13, 0.006, { mas: (u) => ({ gira: 3 * S(u), cue: [4 * S(u, 2, 0.1), 0], cab: [-3 * S(u, 2, 0.1), 3 * S(u), 0], rabo: [8, 14 * S(u)] }) }), 1.05, true, (patas * 0.62) / 0.64],
    correr: [marcha({ TL: 0, TR: 0.12, DL: 0.48, DR: 0.6 }, patas * 1.15, 0.36, patas * 0.32, 0.035, { veces: 1, mas: (u) => ({ inclina: 7 * S(u, 1, 0.2), dobla: 9 * S(u, 1, 0.45), cue: [10 + 5 * S(u), 0], cab: [-10, 0, 0], rabo: [25, 5 * S(u)] }) }), 0.52, true, (patas * 1.15) / 0.36],
    comer: [(u) => { const k = paso(u / 0.2) * (1 - paso((u - 0.82) / 0.18)); return { cuerpo: [0, -0.035 * k, 0], inclina: 8 * k, cue: [72 * k, 0], cab: [8 * k + 7 * k * S(u, 8), 0, 0], rabo: [6, 14 * S(u, 4)] } }, 3.2],
    saltar: [(u) => { const a = Math.sin(Math.PI * Math.max(0, Math.min(1, (u - 0.28) / 0.46))), b = paso(u / 0.2) * (1 - paso((u - 0.24) / 0.1)) + paso((u - 0.72) / 0.08) * (1 - paso((u - 0.82) / 0.18)), p = [0, 0.3 * a, 0.02 * a, 25 * a]; return { cuerpo: [0, 0.34 * a - 0.07 * b, 0], inclina: -12 * a * (u < 0.5 ? 1 : -0.6), cab: [-6 * a, 0, 0], rabo: [25 * a, 0], pies: { DL: p, DR: p, TL: p, TR: p } } }, 1.2],
    sentarse: [(u) => { const k = paso(u / 0.7); return { cuerpo: [0, -patas * 0.62 * k, 0.05 * k], inclina: -34 * k, cue: [14 * k, 0], cab: [16 * k, 0, 0], rabo: [-10 * k, 0], pies: { TL: [0.03 * k, 0, 0.1 * k], TR: [-0.03 * k, 0, 0.1 * k], DL: [0, 0, -0.07 * k], DR: [0, 0, -0.07 * k] } } }, 1.1, false]
  }
  for (const n of animar ?? Object.keys(anima)) {
    if (!anima[n]) throw new Error(`animal: no hay animación «${n}». Están: ${Object.keys(anima).join(', ')}. Las demás, con mover_huesos`)
    const [f, t, rep, avance] = anima[n]
    grabar(e, n, t, (u) => pose(f(u)), rep !== false, avance)
  }
  if (linea) { e.updateMatrixWorld(true); for (const [k, p] of Object.entries(P)) if (!/^(brillo|boca|nariz|ojo)/.test(k)) contorno(p, linea) }
  e.alto = cen.y + r * (orejas === 'puntas' ? 1.55 : 1.02)
  return { esq: e, partes: P, cabeza: cen }
}

// ------------------------------------------------------------------------------------------------ escenarios
/** El suelo, plano en el centro (donde pasa la acción) y con lomas alrededor y atrás. `claro`: el radio plano. `camino`: un color para un sendero que lo cruza. */
export function terreno(opciones = {}) {
  const { ancho = 26, fondo = 18, color = '#79b85a', relieve = 1.2, claro = 3.2, semilla = 1, detalle = 90, camino = null } = revisar('terreno', opciones, ['ancho', 'fondo', 'color', 'relieve', 'claro', 'semilla', 'detalle', 'camino'])
  const alto = (x, z) => Math.max(0, ruidoso.noise(x * 0.16 + semilla * 5.3, 0.37, z * 0.16) + 0.35) * relieve * paso((Math.hypot(x * 0.8, Math.max(0, -z)) - claro) / 5)
  const g = new THREE.PlaneGeometry(ancho, fondo, detalle, detalle).rotateX(-Math.PI / 2).translate(0, 0, -fondo * 0.2), p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setY(i, alto(p.getX(i), p.getZ(i)))
  g.computeVertexNormals()
  g.deleteAttribute('uv')
  let m = material(color, { rugosidad: 0.9 })
  if (camino) {
    const a = new THREE.Color(color), b = new THREE.Color(camino), c = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), k = 1 - paso((Math.abs(x - 1.6 * Math.sin(z * 0.35)) - 0.55) / 0.35); a.clone().lerp(b, k).toArray(c, i * 3) }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3))
    m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })
  }
  const o = hecha(g, m, {}, 'terreno')
  o.alto = alto
  return o
}
/** A qué alto está el terreno en (x, z). */
export function altura(suelo, x, z) { return suelo?.alto ? suelo.alto(x, z) : 0 }
/**
 * Reparte copias de uno o varios objetos detrás y a los lados, sin pisar el centro. `desde` y `hasta`: qué tan atrás. `claro`: lo que
 * deja libre en el medio. `separa`: la distancia entre copias. Sirve para miles (pasto, flores, público): pesan como una.
 */
export function dispersar(hechos, cuantos = 20, opciones = {}) {
  const { ancho = 20, desde = 2.6, hasta = 11, claro = 2.4, tam = [0.8, 1.3], suelo = null, semilla = 3, separa = 0.75 } = revisar('dispersar', opciones, ['ancho', 'desde', 'hasta', 'claro', 'tam', 'suelo', 'semilla', 'separa'])
  const lista = [hechos].flat(), r = azar(semilla), celdas = new Map(), sitios = lista.map(() => []), clave = (x, z) => `${Math.floor(x / separa)},${Math.floor(z / separa)}`
  for (let i = 0, n = 0; i < cuantos * 30 && n < cuantos; i++) {
    const x = r(-ancho / 2, ancho / 2), z = -r(desde, hasta)
    if (Math.hypot(x, z) < claro) continue
    if (separa > 0) {
      let choca = false
      for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const [q, w] of celdas.get(clave(x + a * separa, z + b * separa)) ?? []) if (Math.hypot(x - q, z - w) < separa) choca = true
      if (choca) continue
      const c = clave(x, z)
      celdas.set(c, [...(celdas.get(c) ?? []), [x, z]])
    }
    sitios[Math.floor(r(0, lista.length - 1e-6))].push(new THREE.Matrix4().compose(V(x, altura(suelo, x, z) - 0.02, z), Q(0, 1, 0, r(0, TAU)), V(1, 1, 1).multiplyScalar(r(...tam))))
    n++
  }
  const grupo = new THREE.Group()
  grupo.name = 'dispersos'
  lista.forEach((h, k) => {
    if (!sitios[k].length) return
    h.updateMatrixWorld(true)
    h.traverse((m) => {
      if (!m.isMesh) return
      const c = new THREE.InstancedMesh(m.geometry, m.material, sitios[k].length)
      sitios[k].forEach((s, i) => c.setMatrixAt(i, s.clone().multiply(m.matrixWorld)))
      c.castShadow = c.receiveShadow = true
      c.name = m.name
      grupo.add(c)
    })
  })
  return grupo
}
export function arbol(opciones = {}) {
  const { hojas = '#4f9a45', tronco = '#7a5236', alto = 2.6, semilla = 1 } = revisar('arbol', opciones, ['hojas', 'tronco', 'alto', 'semilla']), r = azar(semilla)
  const b = Array.from({ length: 7 }, () => [r(-0.24, 0.24) * alto, alto * r(0.56, 0.86), r(-0.2, 0.2) * alto, alto * r(0.15, 0.21)])
  return unir(tubo([[0, -0.05, 0], [0.04, alto * 0.3, 0], [0, alto * 0.62, 0]], [alto * 0.07, alto * 0.045, alto * 0.03], tronco, { detalle: 12, nombre: 'tronco' }), deformar(masa([...b, [0, alto * 0.7, 0, alto * 0.23]], hojas, { detalle: alto * 0.045, nombre: 'copa' }), alto * 0.03, alto * 0.13, semilla))
}
/** `nieve`: un color para las puntas de las ramas. */
export function pino(opciones = {}) {
  const { hojas = '#2f7d52', tronco = '#6b4a32', alto = 3, pisos = 4, nieve = null } = revisar('pino', opciones, ['hojas', 'tronco', 'alto', 'pisos', 'nieve'])
  const p = [cilindro(alto * 0.045, alto * 0.22, tronco, { en: [0, alto * 0.1, 0], detalle: 10, nombre: 'tronco' })]
  for (let i = 0; i < pisos; i++) {
    const k = i / pisos, y = alto * (0.32 + k * 0.6), r = alto * 0.24 * (1 - k * 0.72), h = alto * 0.36 * (1 - k * 0.35)
    p.push(cilindro(r, h, hojas, { en: [0, y, 0], punta: 0, detalle: 14, nombre: 'ramas' }))
    if (nieve) p.push(cilindro(r * 0.64, h * 0.62, nieve, { en: [0, y + h * 0.21, 0], punta: 0, detalle: 14, nombre: 'nieve' }))
  }
  return unir(p)
}
export function palmera(opciones = {}) {
  const { hojas = '#3f9d4f', tronco = '#9a7148', alto = 3, semilla = 1 } = revisar('palmera', opciones, ['hojas', 'tronco', 'alto', 'semilla']), r = azar(semilla), c = V(alto * 0.14, alto * 0.94, 0)
  const p = [tubo([[0, -0.05, 0], [alto * 0.02, alto * 0.45, 0], c], [alto * 0.05, alto * 0.034, alto * 0.026], tronco, { detalle: 12, nombre: 'tronco' })]
  for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + r(-0.2, 0.2), l = alto * r(0.34, 0.44), h = tubo([[0, 0, 0], [0, l * 0.22, l * 0.45], [0, -l * 0.22, l]], [l * 0.05, l * 0.15, l * 0.02], hojas, { detalle: 10, nombre: 'palma' }); h.geometry.scale(1, 0.25, 1); h.rotation.y = a; h.position.copy(c); p.push(h) }
  for (let i = 0; i < 3; i++) p.push(esfera(alto * 0.04, '#6b4528', { en: c.clone().add(V(Math.cos(i * 2.1) * alto * 0.05, -alto * 0.04, Math.sin(i * 2.1) * alto * 0.05)), detalle: 14 }))
  return unir(p)
}
export function roca(opciones = {}) {
  const { color = '#8d8f98', tam = 0.6, semilla = 1 } = revisar('roca', opciones, ['color', 'tam', 'semilla'])
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(tam, 3), material(color, { facetas: true, rugosidad: 0.9 }))
  m.geometry.scale(1, 0.62, 0.8).translate(0, tam * 0.25, 0)
  m.castShadow = m.receiveShadow = true
  m.name = 'roca'
  return deformar(m, tam * 0.5, tam * 0.7, semilla)
}
/** Una mata de pasto, para dispersar a cientos. */
export function pasto(opciones = {}) {
  const { color = '#5f9e48', alto = 0.16, semilla = 1 } = revisar('pasto', opciones, ['color', 'alto', 'semilla']), r = azar(semilla), v = [], c = []
  for (let i = 0; i < 9; i++) { const a = r(0, TAU), x = r(-0.05, 0.05), z = r(-0.05, 0.05), h = alto * r(0.6, 1.2), w = 0.009, n = v.length; v.push([x - Math.cos(a) * w, 0, z - Math.sin(a) * w], [x + Math.cos(a) * w, 0, z + Math.sin(a) * w], [x + Math.sin(a) * h * 0.35, h, z - Math.cos(a) * h * 0.35]); c.push([n, n + 1, n + 2]) }
  return malla(v, c, material(color, { dosLados: true, rugosidad: 0.9 }), { nombre: 'pasto' })
}
export function flor(opciones = {}) {
  const { petalos = '#ff7eb6', centro = '#ffd447', tallo = '#4f9a45', alto = 0.3 } = revisar('flor', opciones, ['petalos', 'centro', 'tallo', 'alto']), r = alto * 0.16, p = [tubo([[0, 0, 0], [0.01, alto, 0]], alto * 0.025, tallo, { detalle: 6 }), esfera(r * 0.55, centro, { en: [0.01, alto, 0.01], detalle: 12 })]
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; p.push(esfera(r * 0.55, petalos, { en: [0.01 + Math.cos(a) * r, alto + Math.sin(a) * r, 0], escala: [1, 1, 0.4], detalle: 10 })) }
  return unir(p)
}
export function nube(opciones = {}) {
  const { color = '#ffffff', tam = 1.4, semilla = 1 } = revisar('nube', opciones, ['color', 'tam', 'semilla']), r = azar(semilla)
  return masa([...Array.from({ length: 7 }, () => [r(-1, 1) * tam * 0.75, r(0, 0.3) * tam, r(-0.2, 0.2) * tam, tam * r(0.24, 0.38)]), [0, 0, 0, tam * 0.36]], color, { detalle: tam * 0.06, nombre: 'nube' })
}
export function casa(opciones = {}) {
  const { pared = '#f3dcb4', techo = '#c8553d', puerta = '#7a4a2e', ancho = 2.2, fondo = 1.8, alto = 1.9, luz = false } = revisar('casa', opciones, ['pared', 'techo', 'puerta', 'ancho', 'fondo', 'alto', 'luz'])
  const h = alto * 0.6, f = fondo / 2, vidrio = luz ? material('#ffd98a', { brilla: 1.6 }) : material('#8fd0ea', { rugosidad: 0.2 })
  const p = [caja([ancho, h * 2, fondo], pared, { en: [0, h, 0], borde: 0.03, nombre: 'paredes' }), caja([ancho * 0.22, h * 1.24, 0.08], puerta, { en: [0, h * 0.62, f] }), esfera(0.03, '#e8c24a', { en: [ancho * 0.07, h * 0.6, f + 0.06], detalle: 12 })]
  const a = ancho / 2 + 0.2, b = f + 0.2, y = h * 2 - 0.02
  p.push(malla([[-a, y, b], [a, y, b], [a, y, -b], [-a, y, -b], [-a, y + alto * 0.5, 0], [a, y + alto * 0.5, 0]], [[0, 1, 5, 4], [2, 3, 4, 5], [0, 4, 3], [1, 2, 5], [0, 3, 2, 1]], techo, { suave: false, nombre: 'techo' }))
  p.push(caja([ancho * 0.12, alto * 0.45, ancho * 0.12], techo, { en: [ancho * 0.28, y + alto * 0.38, -f * 0.4], nombre: 'chimenea' }))
  for (const s of [-1, 1]) p.push(caja([ancho * 0.22, h * 0.55, 0.07], '#ffffff', { en: [s * ancho * 0.31, h * 1.12, f] }), caja([ancho * 0.18, h * 0.45, 0.06], vidrio, { en: [s * ancho * 0.31, h * 1.12, f + 0.02] }))
  return unir(p)
}
/** Un edificio con sus ventanas (mira al frente). `luz`: cuántas están prendidas, de 0 a 1. */
export function edificio(opciones = {}) {
  const { color = '#8fa3b8', ventanas = '#cfe6f5', pisos = 6, ancho = 2.2, fondo = 2, luz = 0, semilla = 1 } = revisar('edificio', opciones, ['color', 'ventanas', 'pisos', 'ancho', 'fondo', 'luz', 'semilla'])
  const r = azar(semilla), alto = pisos * 0.75 + 0.4, n = Math.max(2, Math.round(ancho / 0.55)), v = caja([(ancho / n) * 0.6, 0.45, 0.05], '#ffffff', { borde: 0.01 }), de = [[], []]
  for (let i = 0; i < pisos; i++) for (let k = 0; k < n; k++) de[r() < luz ? 1 : 0].push(new THREE.Matrix4().makeTranslation((k + 0.5) * (ancho / n) - ancho / 2, 0.6 + i * 0.75, fondo / 2))
  return unir(caja([ancho, alto, fondo], color, { en: [0, alto / 2, 0], borde: 0.03, nombre: 'torre' }), caja([ancho + 0.14, 0.12, fondo + 0.14], color, { en: [0, alto, 0], borde: 0.02 }), de.map((m, i) => { if (!m.length) return null; const c = new THREE.InstancedMesh(v.geometry, i ? material('#ffd98a', { brilla: 1.5 }) : material(ventanas, { rugosidad: 0.2 }), m.length); m.forEach((x, k) => c.setMatrixAt(k, x)); c.name = 'ventanas'; return c }))
}
/** Un cuarto por dentro, abierto hacia la cámara: piso, pared del fondo y dos lados. Los muebles, con las formas. */
export function cuarto(opciones = {}) {
  const { pared = '#ffe3c2', lados = null, piso = '#b98a5e', ancho = 9, fondo = 7, alto = 4 } = revisar('cuarto', opciones, ['pared', 'lados', 'piso', 'ancho', 'fondo', 'alto']), z = 2.2 - fondo / 2
  return unir(caja([ancho, 0.1, fondo], piso, { en: [0, -0.05, z], borde: 0, nombre: 'piso' }), caja([ancho, alto, 0.12], pared, { en: [0, alto / 2, 2.2 - fondo], borde: 0, nombre: 'fondo' }), [-1, 1].map((s) => caja([0.12, alto, fondo], lados ?? pared, { en: [(s * ancho) / 2, alto / 2, z], borde: 0, nombre: 'lado' })), caja([ancho, 0.16, 0.05], '#ffffff', { en: [0, 0.08, 2.2 - fondo + 0.09], borde: 0.01, nombre: 'zocalo' }))
}
/** El color del cielo (o de lo que se vea detrás) de un escenario. */
export function cielo(color) { cielo.color = `#${new THREE.Color(color).getHexString()}`; return cielo.color }

// ------------------------------------------------------------------------------------------------ video
/** Para un video: pone en la escena un sol con sombras, el relleno del cielo y el fondo. `desde`: de dónde viene el sol. `niebla`: a qué distancia se pierde todo. */
export function luces(escena, opciones = {}) {
  const { sol = 2.5, cielo: c = '#cfe4f5', relleno = 0.9, desde = [-4, 7, 6], color = '#fff3e0', suelo = '#a8a39b', cubre = 12, niebla = 0 } = revisar('luces', opciones, ['sol', 'cielo', 'relleno', 'desde', 'color', 'suelo', 'cubre', 'niebla'])
  const s = new THREE.DirectionalLight(color, sol), h = new THREE.HemisphereLight(c, suelo, relleno), k = s.shadow.camera
  s.position.copy(V(desde).normalize().multiplyScalar(cubre * 2))
  s.castShadow = true
  s.shadow.mapSize.set(2048, 2048)
  Object.assign(k, { left: -cubre, right: cubre, top: cubre, bottom: -cubre, near: 0.1, far: cubre * 5 })
  s.shadow.bias = -0.0005
  s.shadow.normalBias = 0.02
  escena.add(s, s.target, h)
  escena.background = new THREE.Color(c)
  if (niebla) escena.fog = new THREE.Fog(c, niebla * 0.4, niebla)
  return { sol: s, relleno: h }
}
/** Para un video: la cámara en el segundo t. `claves`: [[segundo, desde, hacia], …]; pasa suave de una a otra. Para un corte, dos claves con el mismo segundo. */
export function mover_camara(camara, t, claves) {
  // un corte parte la lista: cada toma se mueve por su lado
  let tomas = [[]]
  for (const c of claves) { if (tomas.at(-1).length && c[0] <= tomas.at(-1).at(-1)[0]) tomas.push([]); tomas.at(-1).push(c) }
  const toma = tomas.findLast((x) => x[0][0] <= t) ?? tomas[0], v = entre(toma.map((c) => c[0]), (i) => [...V(toma[i][1]).toArray(), ...V(toma[i][2]).toArray()], t)
  camara.position.set(v[0], v[1], v[2])
  camara.lookAt(v[3], v[4], v[5])
  return camara
}
/**
 * Para un video: un modelo de la biblioteca (`await modelo('zorro')`) o un lugar. `alto`: lo que mide (1.4 si es un
 * personaje). Trae { objeto, animar, acciones, alto }: `escena.add(m.objeto)` y muévelo con `actuar`. Para varios iguales, llámalo varias veces.
 */
export async function modelo(id, opciones = {}) {
  const o = revisar('modelo', opciones, ['alto', 'opciones']), base = `/modelos-3d/${id}`
  const ficha = await fetch(`${base}/ficha.json`).then((r) => (r.ok ? r.json() : null))
  if (!ficha) throw new Error(`modelo: no hay «${id}» en la biblioteca 3D. Están: ${(await fetch('/modelos-3d.json').then((r) => r.json())).join(', ') || 'ninguno'}`)
  const M = await import(`${base}/modelo.js`), figura = M.crear(THREE, o.opciones ?? {}), objeto = new THREE.Group()
  objeto.add(figura)
  let alto = o.alto ?? 1.4
  if (ficha.tipo === 'personaje' || ficha.tipo === 'marioneta') figura.scale.multiplyScalar(alto)
  else if (o.alto) figura.scale.multiplyScalar(alto / Math.max(1e-6, new THREE.Box3().setFromObject(figura).getSize(V(0, 0, 0)).y))
  else alto = 1
  const acciones = Object.fromEntries(Object.entries(figura.userData.acciones ?? {}).map(([k, a]) => [k, { ...a, repite: (ficha.acciones?.[k]?.repite ?? a.repite) !== false }]))
  const m = { objeto, figura, alto, acciones, animar: (t, estado) => M.animar?.(figura, t, estado) }
  if (ficha.tipo === 'personaje') { efectos(m); if (ficha.caras) await caras(m, ficha, base) }
  if (ficha.tipo === 'marioneta') marionetaViva(m, ficha)
  return m
}
/**
 * Una marioneta 2.5D (piezas recortadas con articulaciones): siempre de frente a la cámara, con sus caras como las de un
 * personaje (`m.cara('Feliz')`, sus gestos por animación), parpadea si tiene «Ojos cerrados» y, si tiene «Boca abierta»,
 * mueve la boca mientras habla (hablar, explicar…).
 */
function marionetaViva(m, ficha) {
  const u = m.figura.userData.marioneta
  m.plano = true
  const llano = (n) => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const nombres = ['Normal', ...u.caras.filter((n) => llano(n) !== 'normal')]
  const buscar = (re) => nombres.find((n) => re.test(llano(n)))
  const parpadeo = buscar(/ojos cerrados|parpad|blink/), boca = buscar(/boca abierta|habla|talk/)
  const indice = (n) => {
    if (typeof n === 'number') return n >= 0 && n < nombres.length ? n : 0
    const i = nombres.findIndex((x) => llano(x) === llano(n))
    if (i < 0) throw new Error(`cara: no tiene «${n}». Tiene: ${nombres.join(', ')}`)
    return i
  }
  m.caras = nombres
  m.gestos = Object.fromEntries(Object.entries(ficha.gestos ?? {}).map(([k, l]) => [k, l.filter(([, n]) => nombres.some((x) => llano(x) === llano(n))).map(([t, n]) => [t, indice(n)])]))
  m.cara = (n, solo) => { if (n === null) { m.cara.mano = false; return } m.cara.actual = indice(n); if (!solo) m.cara.mano = true }
  m.cara.actual = 0
  // fijar cómo se ve: m.vista('perfil', -1) de perfil mirando a la izquierda, m.vista('frente'), m.vista(null) sola
  m.vista = (v, mira) => u.vista?.(v, mira)
  m.tienePerfil = !!u.tienePerfil
  const anima = m.animar
  m.animar = (t, estado = {}) => { m.ultima = estado.capas?.at(-1)?.accion ?? estado.accion; return anima(t, estado) }
  m.cara.poner = (t) => {
    const f = m.cara.fase ?? (m.cara.fase = (fases++ * 1.37) % 3.4)
    let n = nombres[m.cara.actual]
    // al hablar abre y cierra la boca: con la cara normal pone «Boca abierta»; con un gesto, ese gesto hablando si lo tiene
    let abre = false
    if (boca && /habl|talk|decir|cont|expl|narr/.test(m.ultima ?? '') && (m.cara.actual === 0 || u.hablaCon?.includes(n))) {
      const s = Math.floor(t * 9), r = Math.abs(Math.sin(s * 12.9898) * 43758.5453) % 1
      if (r > 0.4) { if (m.cara.actual === 0) n = boca; else abre = true }
    }
    if (parpadeo && m.cara.actual === 0 && n !== parpadeo && (t + f) % 3.4 < 0.12) { n = parpadeo; abre = false }
    u.cara(n === 'Normal' ? null : n, abre)
  }
}
/**
 * Para un video: pone a actuar un personaje hecho aquí mismo (muneco(), animal(), armazon(), esqueleto()), sin guardarlo antes.
 * `alto`: lo que mide. Da lo mismo que `modelo`. Del mismo personaje se pueden sacar muchos: `actor(zorro)`, `actor(zorro)`…
 */
export function actor(personaje, opciones = {}) {
  const { alto = 1.4 } = revisar('actor', opciones, ['alto']), esq = personaje.esq ?? personaje
  if (!esq?.isObject3D) throw new Error('actor: dale el esqueleto (o lo que devuelve muneco() o animal())')
  const objeto = new THREE.Group(), figura = clone(esq), mezclador = new THREE.AnimationMixer(figura)
  figura.scale.multiplyScalar(alto / (esq.persona?.H ?? esq.alto ?? 1))
  objeto.add(figura)
  const clips = Object.fromEntries(esq.animations.map((c) => [c.name, mezclador.clipAction(c).setLoop(THREE.LoopOnce, 1)]))
  const acciones = Object.fromEntries(esq.animations.map((c) => [c.name, { duracion: c.duration, avance: c.suyo?.avance ?? 0.9, repite: c.suyo?.repite !== false }]))
  const animar = (t, estado = {}) => {
    mezclador.stopAllAction()
    const nombre = estado.accion ?? Object.keys(clips)[0]
    for (const c of estado.capas ?? (nombre ? [{ accion: nombre, t: t % acciones[nombre].duracion, peso: 1 }] : [])) {
      const a = clips[c.accion]
      if (!a || !(c.peso > 0)) continue
      a.clampWhenFinished = true
      a.reset().play()
      a.time = Math.min(c.t, acciones[c.accion].duracion)
      a.setEffectiveWeight(c.peso)
    }
    mezclador.update(0)
  }
  animar(0)
  const m = { objeto, figura, alto, acciones, animar }
  efectos(m)
  return m
}
/**
 * Un look de dibujo: cada cosa en su color plano y, donde no le da la luz, ese color por un tinte de sombra con corte seco.
 * No trae colores de fábrica: tú eliges el tinte de los lugares (`sombra`) y el de los personajes (`piel`, si no, el mismo),
 * el color del sol y de dónde viene (`sol`, `direccion`). Llámalo al final del armado: cambia los materiales (deja los de
 * color propio, MeshBasic), quita las otras luces y pone el sol, que devuelve. Es una herramienta más: el estilo lo inventas tú.
 */
export function caricatura(escena, opciones = {}) {
  const o = revisar('caricatura', opciones, ['sombra', 'piel', 'sol', 'direccion'])
  const rampa = (c) => { const k = new THREE.Color(c), t = new THREE.DataTexture(new Uint8Array([k.r * 255, k.g * 255, k.b * 255, 255, 255, 255, 255, 255].map(Math.round)), 2, 1, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t }
  if (!o.sombra) throw new Error("caricatura: dile el tinte de sombra que quieres, p. ej. caricatura(escena, { sombra: '#8a7fa0' })")
  const lugar = rampa(o.sombra), piel = rampa(o.piel ?? o.sombra), hechos = new Map()
  const r = globalThis.__r3; if (r) { r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = false }
  const fuera = []
  escena.traverse((x) => {
    if (x.isLight) { fuera.push(x); return }
    if (!x.isMesh) return
    let conHuesos = false; for (let p = x; p && !conHuesos; p = p.parent) p.traverse?.((h) => { if (h.isSkinnedMesh) conHuesos = true })
    const cambia = (q) => {
      if (!q || q.isMeshBasicMaterial || q.isMeshToonMaterial || q.isShaderMaterial || q.isPointsMaterial || q.isLineBasicMaterial) return q
      const k = q.uuid + (conHuesos ? 'p' : 'l')
      if (!hechos.has(k)) {
        const n = new THREE.MeshToonMaterial({ name: q.name, color: q.color ?? '#ffffff', map: q.map ?? null, transparent: q.transparent, opacity: q.opacity, side: q.side, alphaTest: q.alphaTest, gradientMap: conHuesos ? piel : lugar, vertexColors: q.vertexColors })
        if (q.emissive && q.emissiveIntensity > 0 && q.emissive.getHex()) { n.emissive = q.emissive.clone(); n.emissiveIntensity = q.emissiveIntensity }
        if (q.onBeforeCompile && q.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) n.onBeforeCompile = q.onBeforeCompile
        if (q.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey) n.customProgramCacheKey = q.customProgramCacheKey
        hechos.set(k, n)
      }
      return hechos.get(k)
    }
    x.material = Array.isArray(x.material) ? x.material.map(cambia) : cambia(x.material)
    x.castShadow = x.receiveShadow = false
  })
  for (const l of fuera) l.parent?.remove(l)
  const sol = new THREE.DirectionalLight(o.sol ?? '#ffffff', Math.PI); sol.position.set(...(o.direccion ?? [1, 1.2, 1])); escena.add(sol, sol.target)
  return sol
}

// ---------------------------------------------------------------- personajes vivos: efectos, cara roja, vida, asiento y choque
/** El punto de partida del paso i (para medir cuánto camina). */
function desdeDe(pasos, i, desde) { for (let j = i - 1; j >= 0; j--) if (pasos[j][2]) return pasos[j][2]; return desde }
/** Cuánto rojo lleva «enojarse» en la fracción u de la animación: sube, aguanta y baja (las claves de «Es urgente»). */
function curvaRojo(u) { u = ((u % 1) + 1) % 1; return u < 0.15 ? 0 : u < 0.3 ? (u - 0.15) / 0.15 : u < 0.6 ? 1 : u < 0.85 ? 1 - (u - 0.6) / 0.25 : 0 }
const rampaEfecto = (() => { let t; return () => t ?? (t = (() => { const x = new THREE.DataTexture(new Uint8Array([190, 190, 205, 255, 255, 255, 255, 255]), 2, 1, THREE.RGBAFormat); x.minFilter = x.magFilter = THREE.NearestFilter; x.needsUpdate = true; return x })()) })()
const toonEfecto = (color, o = {}) => new THREE.MeshToonMaterial({ color, gradientMap: rampaEfecto(), transparent: !!o.opacidad, opacity: o.opacidad ?? 1, depthWrite: !o.opacidad })
const TINTA_EFECTO = new THREE.MeshBasicMaterial({ color: '#141416', side: THREE.BackSide })
/** Pega una malla a un hueso del esqueleto de `cuerpo` (peso 1), en la posición de reposo del hueso. */
function pegarAHueso(cuerpo, i, geo, mat) {
  const r = new THREE.Vector3().setFromMatrixPosition(cuerpo.skeleton.boneInverses[i].clone().invert()); geo.translate(r.x, r.y, r.z)
  const n = geo.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4)
  for (let k = 0; k < n; k++) { si[k * 4] = i; sw[k * 4] = 1 }
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4))
  const m = new THREE.SkinnedMesh(geo, mat); m.frustumCulled = false; m.castShadow = false; cuerpo.parent.add(m); m.bind(cuerpo.skeleton, cuerpo.bindMatrix); return m
}
/** La gota (de perfil), engordada `e` hacia afuera para su contorno. */
function gota(f, e = 0) {
  const pr = [[0, -0.0115], ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => [0.0115 * Math.sin((Math.PI * i) / 14), -0.0115 * Math.cos((Math.PI * i) / 14)]), [0.0078, 0.0085], [0.0042, 0.016], [0.0012, 0.022], [0, 0.0235]]
  return new THREE.LatheGeometry(pr.map(([r, y], i) => {
    if (!e) return new THREE.Vector2(r * f, y * f)
    if (i === 0 || i === pr.length - 1) return new THREE.Vector2(0, y * f + (i ? e : -e))
    const a = pr[i - 1], b = pr[i + 1], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty)
    return new THREE.Vector2(Math.max(0, r * f + (ty / l) * e), y * f - (tx / l) * e)
  }), 16)
}
const zeta = (f, e = 0) => {
  const z = [[-0.034, 0.04], [0.036, 0.04], [0.036, 0.02], [-0.004, -0.021], [0.037, -0.021], [0.037, -0.041], [-0.037, -0.041], [-0.037, -0.021], [0.003, 0.02], [-0.034, 0.02]]
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(z.map(([x, y]) => new THREE.Vector2(x * f * (1 + e * 30), y * f * (1 + e * 30)))), { depth: 0.014 * f + 2 * e, bevelEnabled: false })
  return g.translate(0, 0, -0.007 * f - e)
}
/**
 * Lo que un personaje trae de fábrica para actuar: mallas para sus huesos de efectos que vinieron sin ella (lágrimas, vapor,
 * zetas de dormir, burbuja, líneas de susto) y `m.rojo(0…1)`, que llena la cabeza de rojo de abajo arriba.
 */
function efectos(m) {
  const mallas = []; m.figura.traverse((h) => { if (h.isSkinnedMesh) mallas.push(h) })
  if (!mallas.length) return
  const pinta = (x) => ![x.material].flat().some((q) => q.isMeshBasicMaterial), vistas = mallas.filter(pinta).length ? mallas.filter(pinta) : mallas
  const cuerpo = vistas.reduce((a, b) => (b.geometry.attributes.position.count > a.geometry.attributes.position.count ? b : a)), huesos = cuerpo.skeleton.bones
  const conMalla = new Set()
  for (const x of mallas) {
    const si = x.geometry.attributes.skinIndex, sw = x.geometry.attributes.skinWeight
    if (si && sw) for (let i = 0; i < si.count; i++) for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > 0.3) conMalla.add(x.skeleton.bones[si.getComponent(i, k)])
  }
  let H = 0; for (const x of mallas) { x.geometry.computeBoundingBox(); H = Math.max(H, x.geometry.boundingBox.max.y - x.geometry.boundingBox.min.y) }
  const f = H / 1.224, e = 0.0035 * f // las medidas son las de Zuno (mide 1.224 en su archivo)
  huesos.forEach((h, i) => {
    if (conMalla.has(h)) return
    const n = h.name.toLowerCase()
    if (/^(lagrima|lágrima|tear)s?[_.-]?\d*$/.test(n)) { pegarAHueso(cuerpo, i, gota(f), toonEfecto('#7DD3FC')); pegarAHueso(cuerpo, i, gota(f, e), TINTA_EFECTO) }
    else if (/^(vapor|steam|humo)[_.-]?\d*$/.test(n)) for (const [x, y, z, r] of [[0, 0, 0, 0.036], [0.034, 0.01, -0.004, 0.026], [-0.03, 0.012, 0.004, 0.024], [0.004, 0.03, 0, 0.026]]) {
      pegarAHueso(cuerpo, i, new THREE.SphereGeometry(r * f, 20, 12).translate(x * f, y * f, z * f), toonEfecto('#ffffff'))
      pegarAHueso(cuerpo, i, new THREE.SphereGeometry(r * f + e, 20, 12).translate(x * f, y * f, z * f), TINTA_EFECTO)
    }
    else if (/^(zeta|z|zzz)[_.-]?\d*$/.test(n)) { pegarAHueso(cuerpo, i, zeta(f), toonEfecto('#8FA3FF')); pegarAHueso(cuerpo, i, zeta(f, 0.0045 * f), TINTA_EFECTO) }
    else if (/^(burbuja|bubble)$/.test(n)) { pegarAHueso(cuerpo, i, new THREE.SphereGeometry(0.04 * f, 32, 20), toonEfecto('#CFEFFF', { opacidad: 0.45 })); pegarAHueso(cuerpo, i, new THREE.SphereGeometry(0.04 * f + 0.0032 * f, 32, 20), TINTA_EFECTO) }
    else if (/^(susto|scare)$/.test(n)) for (let j = 0; j < 9; j++) {
      const a = (-104 + (208 * j) / 8) * RAD, d = new THREE.Vector3(Math.sin(a), Math.cos(a), 0), largo = (j % 2 ? 0.055 : 0.085) * f
      const g = new THREE.CylinderGeometry(0.0095 * f, 0.0035 * f, largo, 12).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)).translate(d.x * 0.262 * f, d.y * 0.262 * f, 0)
      pegarAHueso(cuerpo, i, g, new THREE.MeshBasicMaterial({ color: '#141416' }))
    }
  })
  // la cabeza: lo que pesa más de la mitad en el hueso de la cabeza, con su altura de reposo de 0 (cuello) a 1 (coronilla)
  const ic = huesos.findIndex((h) => /^(cabeza|head)$/i.test(h.name.replace(/^.*[:|]/, ''))) >= 0 ? huesos.findIndex((h) => /^(cabeza|head)$/i.test(h.name.replace(/^.*[:|]/, ''))) : huesos.findIndex((h) => /cabeza|head(?!.*(top|end))/i.test(h.name))
  if (ic < 0) return
  const u = { value: 0 }, enCabeza = []
  let y0 = Infinity, y1 = -Infinity
  for (const x of mallas) {
    const jc = x.skeleton.bones.indexOf(huesos[ic])
    if (!pinta(x) || jc < 0) continue
    const p = x.geometry.attributes.position, si = x.geometry.attributes.skinIndex, sw = x.geometry.attributes.skinWeight, a = new Float32Array(p.count).fill(-1)
    for (let i = 0; i < p.count; i++) { let w = 0; for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === jc) w += sw.getComponent(i, k); if (w > 0.5) { a[i] = p.getY(i); y0 = Math.min(y0, a[i]); y1 = Math.max(y1, a[i]) } }
    enCabeza.push([x, a])
  }
  if (!(y1 > y0)) return
  for (const [x, a] of enCabeza) {
    if (!a.some((v) => v >= 0)) continue
    x.geometry.setAttribute('cabezaRoja', new THREE.BufferAttribute(a.map((v) => (v < 0 ? -1 : (v - y0) / (y1 - y0))), 1))
    for (const q of [x.material].flat()) {
      const antes = q.onBeforeCompile
      q.onBeforeCompile = (sh, r) => {
        antes?.call(q, sh, r); sh.uniforms.rojoCabeza = u
        sh.vertexShader = 'attribute float cabezaRoja;\nvarying float vCabezaRoja;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCabezaRoja = cabezaRoja;')
        sh.fragmentShader = 'uniform float rojoCabeza;\nvarying float vCabezaRoja;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\nif (rojoCabeza > 0.01 && vCabezaRoja >= 0.0 && vCabezaRoja < rojoCabeza * 1.02) diffuseColor.rgb *= vec3(1.0, 0.235, 0.175);')
      }
      const clave = q.customProgramCacheKey?.bind(q); q.customProgramCacheKey = () => (clave ? clave() : '') + '|cabeza-roja'
      q.needsUpdate = true
    }
  }
  /** La cabeza roja: 0 nada, 1 llena. Si lo llamas tú, `actuar` ya no la mueve sola. */
  m.rojo = (k, solo) => { u.value = Math.max(0, Math.min(1, k)); if (!solo) m.rojo.mano = true }
}

/**
 * Las caras de un personaje que las trae en su ficha (`caras`: una imagen con todas en rejilla y la zona de la textura donde va
 * la cara; `gestos`: qué cara pone cada animación y cuándo). Da `m.cara('Enojado')` (o su número) para mandarla tú y
 * `m.cara(null)` para que vuelva a seguir sus animaciones; `m.caras` es la lista. Parpadea solo.
 */
async function caras(m, ficha, base) {
  const c = ficha.caras, nombres = c.nombres ?? [], tex = await new THREE.TextureLoader().loadAsync(`${base}/${c.imagen}`)
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4
  const u = { value: 0 }, [u0, v0, u1, v1] = c.zona, col = c.columnas ?? 4, fil = c.filas ?? Math.ceil(nombres.length / col)
  let hecho = false
  m.figura.traverse((x) => {
    if (!x.isMesh) return
    for (const q of [x.material].flat()) {
      if (c.material ? q.name !== c.material : !q.map) continue
      hecho = true
      const antes = q.onBeforeCompile
      q.onBeforeCompile = (sh, r) => {
        antes?.call(q, sh, r); sh.uniforms.caraN = u; sh.uniforms.carasMapa = { value: tex }
        sh.fragmentShader = 'uniform float caraN;\nuniform sampler2D carasMapa;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
#ifdef USE_MAP
{ float fx = (vMapUv.x - ${u0.toFixed(6)}) / ${(u1 - u0).toFixed(6)}, fy = (1.0 - vMapUv.y - ${v0.toFixed(6)}) / ${(v1 - v0).toFixed(6)};
  if (fx > 0.005 && fx < 0.995 && fy > 0.005 && fy < 0.995) { float cn = floor(caraN + 0.5), cc = mod(cn, ${col.toFixed(1)}), cf = floor(cn / ${col.toFixed(1)});
    diffuseColor.rgb = diffuse * texture2D(carasMapa, vec2((fx + cc) / ${col.toFixed(1)}, (fy + ${(fil - 1).toFixed(1)} - cf) / ${fil.toFixed(1)})).rgb; } }
#endif`)
      }
      const clave = q.customProgramCacheKey?.bind(q); q.customProgramCacheKey = () => (clave ? clave() : '') + '|caras'
      q.needsUpdate = true
    }
  })
  if (!hecho) return
  const indice = (n) => (typeof n === 'number' ? n : Math.max(0, nombres.findIndex((x) => x.toLowerCase() === String(n).toLowerCase())))
  const parpadeo = indice(c.parpadeo ?? 'Parpadeo'), abiertos = new Set((c.abiertos ?? nombres).map(indice))
  m.caras = nombres
  m.gestos = Object.fromEntries(Object.entries(ficha.gestos ?? {}).map(([k, l]) => [k, l.map(([t, n]) => [t, indice(n)])]))
  m.cara = (n, solo) => { if (n === null) { m.cara.mano = false; return } m.cara.actual = indice(n); if (!solo) m.cara.mano = true }
  m.cara.actual = 0; m.cara.poner = (t) => { const k = m.cara.actual, f = m.cara.fase ?? (m.cara.fase = (fases++ * 1.37) % 3.4); u.value = abiertos.has(k) && (t + f) % 3.4 < 0.13 ? parpadeo : k }
}

const Qv = new THREE.Quaternion(), Ev = new THREE.Euler()
/** Gira un hueso un poco por encima de lo que dejó la animación, sin que se acumule cuadro a cuadro. */
function sumar(h, x, y, z) {
  if (h.userData.ult && h.quaternion.equals(h.userData.ult)) h.quaternion.copy(h.userData.base)
  h.userData.base = h.quaternion.clone(); h.quaternion.multiply(Qv.setFromEuler(Ev.set(x, y, z))); h.userData.ult = h.quaternion.clone()
}
let fases = 0
/** Lo que nunca para: respira, mece la cabeza, los brazos y las antenas (por el nombre de sus huesos). */
function vida(m, t) {
  if (!m.figura) return
  const v = m.vida ?? (m.vida = (() => {
    const hs = []; m.figura.traverse((h) => { if (h.isBone) hs.push(h) })
    const n = (h) => h.name.replace(/^.*[:|]/, ''), lado = (h) => (/(L|_l|\.l|left|izq)$/.test(n(h)) || /^left/i.test(n(h)) ? 1 : -1)
    return {
      fase: (fases++ * 1.37) % 3.4,
      pecho: hs.find((h) => /^(pecho|chest|upperchest|spine2)$/i.test(n(h))) ?? hs.find((h) => /pecho|chest|spine/i.test(n(h))),
      cabeza: hs.find((h) => /^(cabeza|head)$/i.test(n(h))),
      brazos: hs.filter((h) => /^(brazo|upperarm|leftarm|rightarm|arm)[_.]?(l|r|left|right)?$|^(left|right)arm$/i.test(n(h))).map((h) => [h, lado(h)]),
      antenas: hs.filter((h) => /^(antena|antenna)/i.test(n(h)))
    }
  })())
  const f = v.fase, s = Math.sin(t * 2.3 + f), c = Math.sin(t * 1.15 + f * 2)
  if (v.pecho) sumar(v.pecho, 0.03 * s, 0, 0)
  if (v.cabeza) sumar(v.cabeza, 0.02 * c, 0.04 * Math.sin(t * 0.9 + f), 0.03 * c)
  for (const [h, l] of v.brazos) sumar(h, 0, 0, 0.035 * s * l)
  v.antenas.forEach((h, i) => sumar(h, 0.1 * Math.sin(t * 3.1 + f + i), 0, 0.12 * Math.sin(t * 2.6 + f + 2 * i)))
}

const Vt = new THREE.Vector3()
/**
 * Para un video: siéntalo de verdad. Pone `asiento` (silla, banco, sillón… cualquier objeto) justo bajo las nalgas de `m` en la
 * pose sentada (`accion` a los `t` segundos, con las mismas opciones que `actuar`) y lo estira o encoge para que su tope quede a
 * esa altura. Llámalo una vez, antes del `return (t) => …`. Devuelve la altura del asiento.
 */
export function sentar(m, asiento, accion = 'sentarse', t = 3, opciones = {}) {
  actuar(m, t, [[0, accion]], { ...opciones, vida: false }); m.objeto.updateMatrixWorld(true)
  const hs = []; m.objeto.traverse((h) => { if (h.isBone) hs.push(h) })
  const cadera = hs.find((h) => /cadera|hips?$|pelvis/i.test(h.name)) ?? hs[0]
  if (!cadera) throw new Error('sentar: ese personaje no tiene huesos')
  const c = cadera.getWorldPosition(new THREE.Vector3()), r = 0.045 * m.alto
  let y = c.y
  m.objeto.traverse((x) => {
    if (!x.isSkinnedMesh || [x.material].flat().some((q) => q.isMeshBasicMaterial)) return
    const n = x.geometry.attributes.position.count, cada = Math.max(1, Math.floor(n / 6000))
    for (let i = 0; i < n; i += cada) { x.getVertexPosition(i, Vt); Vt.applyMatrix4(x.matrixWorld); if (Math.hypot(Vt.x - c.x, Vt.z - c.z) < r && Vt.y < y) y = Vt.y }
  })
  if (asiento.userData.tope === undefined) { asiento.scale.y = 1; asiento.updateMatrixWorld(true); asiento.userData.tope = new THREE.Box3().setFromObject(asiento).max.y - asiento.getWorldPosition(Vt).y }
  asiento.position.x = c.x; asiento.position.z = c.z; asiento.scale.y = y / asiento.userData.tope
  asiento.userData.base = [c.x, c.z]; asiento.userData.sentado = m
  return y
}
/**
 * Para un video, en cada cuadro: que nadie atraviese `cosa` (un banco, una caja, un balón). Si la cadera, las rodillas o los pies
 * de alguno de `personajes` la tocan, la empujan y se queda donde quedó. `radio`: lo que ocupa (si no, se mide).
 * El que está sentado en ella (con `sentar`) no la empuja.
 */
export function apartar(cosa, personajes, opciones = {}) {
  const o = revisar('apartar', opciones, ['radio', 'holgura'])
  if (cosa.userData.radio === undefined) { const s = new THREE.Box3().setFromObject(cosa).getSize(Vt); cosa.userData.radio = Math.max(s.x, s.z) / 2 }
  const R = (o.radio ?? cosa.userData.radio) + (o.holgura ?? 0.1)
  let x = cosa.position.x, z = cosa.position.z // se queda donde la empujaron, como una cosa de verdad
  for (const m of [personajes].flat()) {
    if (!m || m === cosa.userData.sentado || !m.objeto.visible) continue
    m.objeto.updateMatrixWorld(true)
    const hs = m.choque ?? (m.choque = (() => { const l = []; m.objeto.traverse((h) => { if (h.isBone && /cadera|hip|pelvis|pierna|shin|leg|calf|knee|rodilla|pie|foot|tobillo|ankle/i.test(h.name)) l.push(h) }); return l.slice(0, 14) })())
    for (const h of hs) {
      h.getWorldPosition(Vt); let dx = x - Vt.x, dz = z - Vt.z, d = Math.hypot(dx, dz)
      if (d < R) { if (d < 1e-4) { dx = 0; dz = -1; d = 1 } x = Vt.x + (dx / d) * R; z = Vt.z + (dz / d) * R }
    }
  }
  cosa.position.x = x; cosa.position.z = z
  return cosa
}

/**
 * Para un video: lo que hace un personaje (de `modelo` o `actor`) en el segundo t. `pasos`: [[segundo, 'saludar'], …]; cada animación se
 * repite hasta la siguiente y se mezclan al cambiar. Con [segundo, 'caminar', [x, y, z]] va hasta ahí caminando hasta el
 * paso siguiente, mirando hacia donde va y sin patinar; si es el último paso, al llegar se para (y se gira a `mira` si lo das).
 * `desde`: dónde empieza; `mira`: hacia dónde mira quieto (grados). Nunca se queda de piedra: encima de cualquier animación
 * respira, mece la cabeza, los brazos y las antenas (`vida: false` lo apaga). Si su esqueleto trae huesos de efectos
 * (lagrima_1…, vapor_1…, zeta_1…, burbuja, susto) sin malla, se la pone; y con «enojarse» la cabeza se pone roja sola.
 */
export function actuar(m, t, pasos, opciones = {}) {
  const { desde = [0, 0, 0], mira = 0 } = revisar('actuar', opciones, ['desde', 'mira', 'vida'])
  // «caminar_mirando_atras», «Caminar mirando atrás» y «caminar-mirando-atras» son la misma
  const llano = (n) => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  pasos = pasos.map(([ini, n, ...r]) => [ini, m.acciones[n] ? n : Object.keys(m.acciones).find((k) => llano(k) === llano(n)) ?? n, ...r])
  let sitio = V(desde), rumbo = mira * RAD, capas = [], lugar = sitio.clone(), gira = rumbo, hacia = rumbo
  let llego = null
  // una marioneta pasa más despacio de una acción a otra: si no, los brazos de papel dan latigazos
  const MEZCLA = m.plano ? 0.5 : 0.25
  pasos.forEach(([ini, nombre, a], i) => {
    const x = m.acciones[nombre]
    if (!x) throw new Error(`actuar: no sabe «${nombre}». Sabe: ${Object.keys(m.acciones).join(', ') || 'nada (es un objeto)'}`)
    const fin = pasos[i + 1]?.[0] ?? Infinity
    if (t < ini && i) return
    let va = Math.max(0, t - ini)
    const antes = gira
    if (a) {
      const meta = V(a), dist = sitio.distanceTo(meta), dura = Number.isFinite(fin) ? fin - ini : Math.max(0.5, dist / 1.2), k = Math.min(1, va / dura)
      const destino = dist > 0.01 ? Math.atan2(meta.x - sitio.x, meta.z - sitio.z) : rumbo
      lugar = sitio.clone().lerp(meta, k)
      gira = antes + (((destino - antes + Math.PI * 3) % TAU) - Math.PI) * paso(va / 0.35)
      va = ((dist * k) / Math.max(0.05, (x.avance || 0.9) * m.alto)) * x.duracion
      sitio = meta
      hacia = destino
      if (t >= fin) gira = destino
    } else { lugar = sitio.clone(); hacia = rumbo; gira = antes + (((rumbo - antes + Math.PI * 3) % TAU) - Math.PI) * paso(va / 0.4) }
    if (a && !Number.isFinite(fin)) { const dura = Math.max(0.5, sitio.distanceTo(V(desdeDe(pasos, i, desde))) / 1.2); llego = t > ini + dura ? { t0: ini + dura, accion: nombre, fase: va % x.duracion, rumbo: gira } : null }
    // caminar tras caminar (otro tramo): la zancada sigue donde iba, no vuelve a empezar
    const sigue = a && pasos[i - 1]?.[1] === nombre && pasos[i - 1]?.[2] ? capas.find((c) => c.accion === nombre) : null
    if (sigue) va += sigue.t
    const repite = a || x.repite !== false
    const capa = { accion: nombre, t: repite ? va % x.duracion : Math.min(va, x.duracion), peso: 1 }
    const entra = i ? Math.min(1, (t - ini) / MEZCLA) : 1
    const otra = capas.find((c) => c.accion === nombre)
    capas = entra < 1 && !otra ? [...capas.map((c) => ({ ...c, peso: c.peso * (1 - entra) })), { ...capa, peso: entra }] : [capa]
  })
  // caminar como último paso: al llegar deja la zancada, se para y (si dijiste `mira`) se gira hacia allá
  if (llego) {
    const k = paso((t - llego.t0) / 0.3), quieto = m.acciones.quieto ? { accion: 'quieto', t: (t - llego.t0) % m.acciones.quieto.duracion } : m.figura?.userData?.personaje?.depie ? { accion: m.figura.userData.personaje.depie, t: 0 } : null
    if (quieto) capas = [{ accion: llego.accion, t: llego.fase, peso: 1 - k }, { ...quieto, peso: k }].filter((c) => c.peso > 0)
    if (opciones.mira !== undefined && t - llego.t0 > 0.4) hacia = mira * RAD
    if (opciones.mira !== undefined) gira = llego.rumbo + (((mira * RAD - llego.rumbo + Math.PI * 3) % TAU) - Math.PI) * paso((t - llego.t0 - 0.1) / 0.6)
  }
  m.objeto.position.copy(lugar)
  // una marioneta (plana) siempre de frente: camina de lado sin girarse
  m.objeto.rotation.y = m.plano ? 0 : gira
  // una marioneta con perfil se ve de perfil cuando va hacia un costado (le dice hacia dónde va)
  m.animar(t, m.plano ? { capas, rumbo: hacia } : { capas })
  // la cara roja va sola con «enojarse» (si no la mandas tú con m.rojo)
  if (m.rojo && !m.rojo.mano) { const c = capas.at(-1), x = c && m.acciones[c.accion]; m.rojo(c && /enoj|angry|mad|furi|rabia/i.test(c.accion) ? curvaRojo(c.t / x.duracion) : 0, true) }
  // la cara: la que pide su animación en ese momento (si no la mandas tú con m.cara), y parpadea
  if (m.cara) {
    if (!m.cara.mano) { const c = capas.at(-1), g = c && m.gestos[c.accion]; let k = 0; if (g) for (const [s, n] of g) if (c.t >= s) k = n; m.cara(k, true) }
    m.cara.poner(t)
  }
  if (opciones.vida !== false) vida(m, t)
  return m
}
/** Un valor que cambia con el tiempo: `claves` [[segundo, número o [números]], …], suave entre una y otra. Para mover cualquier cosa. */
export function valor(t, claves) {
  const v = entre(claves.map((c) => c[0]), (i) => [claves[i][1]].flat(), t)
  return Array.isArray(claves[0][1]) ? v : v[0]
}
