// El director de los estilos 3D: arma la escena entera desde escena.json (qué pasa en cada momento, qué objetos hay
// y, si se quiere, cómo dirigir la luz y la cámara). El oficio lo pone el kit del estilo (kit.js: material, amasado,
// set, letras) y su director.json (lo que hace solo si escena.json no lo dice). Así cualquier agente, aunque no sepa
// animar en 3D, saca el estilo bien hecho: solo describe la historia.
//
// Lo arma hacer.mjs en la carpeta de la composición: este archivo, linea.js, el motor, el kit del estilo y dos módulos
// generados: datos.js (escena.json con las palabras de la voz) y estilo-director.js (director.json del estilo).
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { U } from './escenario.js'
import { personaje } from './personaje.js'
import { crearKit } from './kit.js'
import CONF from './estilo-director.js'
import DATOS from './datos.js'
import { clipDe, resolver, textosDe } from './linea.js'
import { esculpir } from './esculpir.js'

const L = resolver(DATOS, DATOS.__palabras || [])
export const DURACION = L.duracion
/** Los objetos ya hechos (director/hechos/) y el ambiente elegido (director/ambientes/): los mete hacer.mjs en datos.js. */
const HECHOS = DATOS.__hechos || {}
const AMB = (DATOS.__ambientes || {})[DATOS.ambiente ?? DATOS.direccion?.ambiente] || null
const D = { ...(CONF.direccion || {}), ...(AMB ? { fondo: AMB.fondo, ...(AMB.luz ? { luz: { tipo: 'estudio', ...AMB.luz } } : {}) } : {}), ...(DATOS.direccion || {}) }
const FORMATO = DATOS.formato || '9:16'
const ASPECTO = FORMATO === '16:9' ? 16 / 9 : FORMATO === '1:1' ? 1 : 9 / 16
const STOP = (D.ritmo || 'stopmotion') === 'stopmotion' && (CONF.poses || 0) > 0
const POSES = STOP ? CONF.poses : 0
/** El lente en mm a campo de visión vertical (como una cámara de cine, con el lado largo del cuadro de 36 mm). */
const fovDe = (mm) => (2 * Math.atan((ASPECTO >= 1 ? 24 : 36) / 2 / Math.max(12, Number(mm) || 45)) * 180) / Math.PI
export const ACABADO = {
  ...(CONF.acabado || {}),
  ...(D.acabado || {}),
  fov: fovDe(D.lente),
  ...(STOP ? {} : { obturador: 0.5 }),
}

const rad = (g) => ((Number(g) || 0) * Math.PI) / 180
const v3 = (a, b = 0) => (Array.isArray(a) ? [Number(a[0]) || 0, Number(a[1]) || 0, Number(a[2]) || 0] : [Number(a) || b, Number(a) || b, Number(a) || b])
const pose = (t) => (POSES ? Math.floor(t * POSES + 1e-4) / POSES : t)
const lista = (x) => (x == null ? [] : Array.isArray(x) ? x : [x])

// ---------------------------------------------------------------------------------------------------------- formas
function geometria(p) {
  const f = p.forma || 'esfera'
  const r = Number(p.radio ?? (Array.isArray(p.tam) ? null : p.tam) ?? 0.5) || 0.5
  if (f === 'esfera') return { g: new THREE.SphereGeometry(r, 40, 28), tam: r * 2 }
  if (f === 'caja') {
    const [x, y, z] = Array.isArray(p.tam) ? v3(p.tam) : [r * 2, r * 2, r * 2]
    const m = Math.min(x, y, z)
    return { g: new RoundedBoxGeometry(x, y, z, 5, Math.min(m * 0.49, Number(p.redondeo ?? 0.22) * m)), tam: Math.max(x, y, z) }
  }
  if (f === 'cilindro' || f === 'disco') {
    const [arriba, abajo] = Array.isArray(p.radio) ? p.radio : [r, r]
    const alto = Number(p.alto ?? (f === 'disco' ? 0.12 : 1))
    return { g: new THREE.CylinderGeometry(arriba, abajo, alto, 44, Math.max(2, Math.round(alto * 8))), tam: Math.max(alto, arriba * 2, abajo * 2) }
  }
  if (f === 'cono') { const alto = Number(p.alto ?? 1); return { g: new THREE.ConeGeometry(r, alto, 36, 6), tam: Math.max(alto, r * 2) } }
  if (f === 'capsula') { const largo = Number(p.largo ?? 1); return { g: new THREE.CapsuleGeometry(r, largo, 14, 28), tam: largo + r * 2 } }
  if (f === 'toro') { const grosor = Number(p.grosor ?? r * 0.3); return { g: new THREE.TorusGeometry(r, grosor, 22, 56), tam: (r + grosor) * 2 } }
  if (f === 'gota') {
    const g = new THREE.SphereGeometry(r, 40, 28), a = g.attributes.position
    for (let i = 0; i < a.count; i++) {
      const y = a.getY(i) / r
      if (y > 0) { const k = Math.pow(Math.max(0, 1 - y), 0.9); a.setX(i, a.getX(i) * k); a.setZ(i, a.getZ(i) * k); a.setY(i, a.getY(i) * 1.7) }
    }
    g.computeVertexNormals()
    return { g, tam: r * 2.7 }
  }
  if (f === 'hoja') {
    const largo = Number(p.largo ?? r * 2), ancho = Number(p.ancho ?? largo * 0.55)
    const g = new THREE.SphereGeometry(0.5, 32, 16)
    g.scale(largo, ancho * 0.28, ancho)
    return { g, tam: largo }
  }
  if (f === 'tubo') {
    const pts = (p.puntos || [[0, 0, 0], [0, 1, 0]]).map((q) => new THREE.Vector3(...v3(q)))
    const curva = new THREE.CatmullRomCurve3(pts)
    return { g: new THREE.TubeGeometry(curva, 64, Number(p.radio ?? 0.08), 14), tam: curva.getLength() }
  }
  if (f === 'cuerpo') return { g: cuerpo(p), tam: Number(p.largo ?? 2) }
  if (f === 'aleta') return { g: aleta(p), tam: Math.max(Number(p.largo ?? 0.6), Number(p.alto ?? 0.5)) }
  return { g: new THREE.SphereGeometry(r, 32, 20), tam: r * 2 }
}

/**
 * Un cuerpo orgánico a lo largo del eje x (de la cola, -x, a la nariz, +x): un pez, un tiburón, una ballena, un pájaro,
 * un auto. `perfil` dice qué tan grueso es en cada punto del largo: [[0, 0], [0.3, 1], [1, 0]] (0 = la cola, 1 = la
 * nariz; el grosor de 0 a 1 se multiplica por `grosor`). `alto` y `ancho` aplastan la sección (1 = redonda),
 * `vientre` hace la panza más llena que el lomo y `curva` lo arquea hacia arriba.
 */
const PERFILES = {
  pez: [[0, 0.06], [0.08, 0.2], [0.35, 0.92], [0.55, 1], [0.8, 0.82], [0.95, 0.45], [1, 0]],
  tiburon: [[0, 0.05], [0.12, 0.2], [0.4, 0.88], [0.6, 1], [0.82, 0.86], [0.95, 0.5], [1, 0.05]],
  ballena: [[0, 0.08], [0.15, 0.32], [0.45, 0.95], [0.7, 1], [0.9, 0.9], [1, 0.25]],
  gota: [[0, 0], [0.25, 0.75], [0.6, 1], [0.9, 0.7], [1, 0]],
  huso: [[0, 0], [0.5, 1], [1, 0]],
}
function cuerpo(p) {
  const largo = Number(p.largo ?? 2), grosor = Number(p.grosor ?? largo * 0.18)
  const perfil = (typeof p.perfil === 'string' ? PERFILES[p.perfil] : p.perfil) || PERFILES.pez
  const alto = Number(p.alto ?? 1), ancho = Number(p.ancho ?? 0.8), vientre = Number(p.vientre ?? 0.15), curva = Number(p.curva ?? 0)
  const N = 64, M = 40
  const radio = (u) => {
    for (let i = 1; i < perfil.length; i++) {
      const [u0, r0] = perfil[i - 1], [u1, r1] = perfil[i]
      if (u <= u1) { const k = (u - u0) / Math.max(1e-6, u1 - u0), s = k * k * (3 - 2 * k); return r0 + (r1 - r0) * s }
    }
    return perfil[perfil.length - 1][1]
  }
  const pos = [], idx = []
  for (let i = 0; i <= N; i++) {
    const u = i / N, R = Math.max(0.002, radio(u) * grosor), x = (u - 0.5) * largo
    const cy = curva * largo * 0.25 * (1 - (2 * u - 1) ** 2)
    for (let j = 0; j <= M; j++) {
      const a = (j / M) * Math.PI * 2, sy = Math.sin(a), cz = Math.cos(a)
      const y = sy * R * alto * (sy < 0 ? 1 + vientre : 1 - vientre * 0.4)
      pos.push(x, y + cy, cz * R * ancho)
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; idx.push(a, b, a + 1, b, b + 1, a + 1) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}
/**
 * Una aleta, un ala, una oreja o un pétalo: una lámina curva y gruesa en el plano xy (la base sobre y = 0, de x = 0 a
 * x = `largo`), con la punta en `alto` y corrida hacia atrás con `barrido` (0 = derecha, 1 = muy echada atrás).
 * `grosor` es lo gruesa. Se gira y se pone con `giro` y `en` como cualquier parte.
 */
function aleta(p) {
  const largo = Number(p.largo ?? 0.6), alto = Number(p.alto ?? 0.5), barrido = Number(p.barrido ?? 0.5), grosor = Number(p.grosor ?? Math.min(largo, alto) * 0.16)
  const punta = [largo * (0.5 - barrido * 0.9), alto]
  const sh = new THREE.Shape()
  sh.moveTo(0, 0)
  sh.quadraticCurveTo(largo * 0.15, alto * 0.65, punta[0], punta[1])
  sh.quadraticCurveTo(largo * (0.55 - barrido * 0.3), alto * 0.35, largo, 0)
  sh.quadraticCurveTo(largo * 0.5, -alto * 0.06, 0, 0)
  const g = new THREE.ExtrudeGeometry(sh, { depth: grosor, bevelEnabled: true, bevelThickness: grosor * 0.5, bevelSize: Math.min(largo, alto) * 0.05, bevelSegments: 4, curveSegments: 24 })
  g.translate(-largo / 2, 0, -grosor / 2)
  g.deleteAttribute('uv')
  return g
}

// ---------------------------------------------------------------------------------------------------------- escena
export async function construir(E) {
  const { scene } = E
  const kit = await crearKit(E, CONF)
  const paleta = CONF.paleta || ['#2f86d4', '#ef6f97', '#5fae4f', '#f7c335']
  let nColor = 0
  const otroColor = () => paleta[nColor++ % paleta.length]

  // el set
  const set = kit.set(D.fondo || '#e7ad3f')
  scene.add(set.malla)
  const PARED = set.pared
  // un escenario propio (el .glb de todo el lugar) va en vez de la cartulina, con su cielo y un sol que lo alumbra entero
  let solPropio = null
  if (AMB?.propio) {
    const M = await import(`./modelo-${AMB.propio}.js`)
    scene.add(M.crear(THREE))
    set.malla.visible = false
    scene.background = new THREE.Color(D.fondo || '#cfe4f5')
    solPropio = E.sol({ cubre: 14, mapa: 4096, lejos: 90, suave: 1.6 })
  }
  const ANCHO = FORMATO === '16:9' ? 2.1 : FORMATO === '1:1' ? 1.5 : 1.1
  const LUGAR = {
    centro: [0, 0, 0], izquierda: [-ANCHO, 0, 0], derecha: [ANCHO, 0, 0], fondo: [0, 0, -0.9], frente: [0, 0, 0.9],
    'fondo-izquierda': [-ANCHO * 0.8, 0, -0.9], 'fondo-derecha': [ANCHO * 0.8, 0, -0.9], 'frente-izquierda': [-ANCHO * 0.8, 0, 0.9], 'frente-derecha': [ANCHO * 0.8, 0, 0.9],
    arriba: [0, 2.9, PARED + 0.4], 'arriba-izquierda': [-ANCHO, 2.9, PARED + 0.4], 'arriba-derecha': [ANCHO, 2.9, PARED + 0.4],
  }

  /** Arma las partes de un objeto (formas del vocabulario) con el material y el amasado del estilo. */
  function armarPartes(grupo, partes, color, semilla) {
    partes.forEach((p, k) => {
      const { g, tam } = geometria(p)
      const malla = new THREE.Mesh(kit.forma(g, { tam, semilla: semilla + k * 5, dedos: p.dedos }), kit.material(p.color || color, p.material || {}))
      malla.castShadow = malla.receiveShadow = true
      malla.position.set(...v3(p.en))
      if (p.giro) malla.rotation.set(rad(v3(p.giro)[0]), rad(v3(p.giro)[1]), rad(v3(p.giro)[2]))
      if (p.escala != null) malla.scale.set(...v3(p.escala, 1))
      grupo.add(malla)
    })
  }

  // ---- los objetos
  const objetos = new Map()
  const defs = Array.isArray(DATOS.objetos) ? DATOS.objetos : []
  for (const [i, def] of defs.entries()) {
    const grupo = new THREE.Group(), cuerpo = new THREE.Group()
    grupo.add(cuerpo)
    const o = { id: def.id, def, grupo, cuerpo, tipo: 'cosa', mallas: [], semilla: i * 17 + 3 }
    if (def.personaje) {
      const pc = def.personaje === true ? {} : def.personaje
      const colores = { piel: '#e9a77f', ropa: otroColor(), pantalon: '#3d5a9c', zapato: '#f2d04a', pelo: '#5a3220', ...(pc.colores || {}) }
      o.P = personaje({ alto: Number(def.tam ?? pc.alto ?? 1.4), pelo: pc.pelo || 'corto', cara: pc.cara || 'feliz', semilla: i + 4, colores, material: (parte, color) => kit.material(color), forma: (geo, parte, k) => kit.forma(geo, { tam: 0.25, semilla: 200 + k, dedos: 1 }) })
      cuerpo.add(o.P.grupo)
      o.tipo = 'personaje'
    } else if (def.modelo) {
      const M = await import(`./modelo-${def.modelo}.js`)
      const m = M.crear(THREE, def.opciones || {})
      // un personaje propio (con esqueleto) conserva sus colores y su cara; "vestir": true le pone el material del estilo
      const propio = Boolean(m.userData.personaje)
      if (!propio || def.vestir) m.traverse((h) => {
        if (!h.isMesh) return
        const c = h.material?.color ? '#' + h.material.color.getHexString() : otroColor()
        h.material = kit.material(c)
        h.castShadow = h.receiveShadow = true
      })
      cuerpo.add(m)
      o.modelo = { M, m }
      o.tipo = propio ? 'propio' : 'modelo'
      if (propio) o.clips = m.userData.acciones
    } else if (def.libre) {
      const M = await import(`./libre-${def.id}.js`)
      const m = await M.crear({ THREE, U, kit, E })
      cuerpo.add(m)
      o.libre = { M, m }
      o.tipo = 'libre'
    } else {
      const R = def.hecho ? HECHOS[def.hecho] : null
      const coloresR = { ...(R?.colores || {}), ...(def.colores || {}) }
      const pinta = (c) => (typeof c === 'string' && c.startsWith('@') ? coloresR[c.slice(1)] : c)
      const partes = R ? R.partes : lista(def.partes).length ? lista(def.partes) : [{ forma: def.forma || 'esfera', color: def.color }]
      if (R) { o.vida = def.vida ?? R.vida; o.altura = def.altura ?? R.altura }
      const color = def.color || otroColor()
      if (R?.esculpir ?? def.esculpir) {
        // una sola masa modelada a mano (las partes se funden), con los ojos y los dientes pegados encima
        const masa = partes.filter((p) => !p.suelta).map((p) => ({ ...p, color: pinta(p.color) || (p.resta ? null : color) }))
        const geo = esculpir(masa, { suave: R?.suave ?? def.suave, detalle: R?.detalle ?? def.detalle, colorBase: color })
        if (geo) {
          const dientes = geo.userData.dientes || []
          const malla = new THREE.Mesh(kit.forma(geo, { tam: Number(R?.amasado ?? def.amasado ?? 0.55), semilla: o.semilla, dedos: 5 }), kit.material('#ffffff', { vertexColors: true, veta: 0, relieve: 0.008, rugosidad: 0.66 }))
          malla.castShadow = malla.receiveShadow = true
          cuerpo.add(malla)
          // los dientes, sobre el borde de la boca que dejó el escultor, cada uno apuntando hacia dentro
          const cDiente = pinta(masa.find((p) => p.dientes)?.dientes?.color) || '#f6edd5'
          dientes.forEach((d, k) => {
            const g = new THREE.ConeGeometry(d.tam * 0.42, d.tam, 14, 3)
            g.translate(0, d.tam / 2, 0)
            const m = new THREE.Mesh(kit.forma(g, { tam: d.tam * 1.5, semilla: o.semilla + 300 + k, dedos: 1 }), kit.material(cDiente, { veta: 0.15 }))
            m.position.set(d.en[0] - d.dir[0] * d.tam * 0.25, d.en[1] - d.dir[1] * d.tam * 0.25, d.en[2] - d.dir[2] * d.tam * 0.25)
            m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...d.dir))
            m.castShadow = true
            cuerpo.add(m)
          })
        }
        armarPartes(cuerpo, partes.filter((p) => p.suelta).map((p) => ({ ...p, color: pinta(p.color) })), color, o.semilla + 100)
      } else armarPartes(cuerpo, partes.map((p) => ({ ...p, color: pinta(p.color) })), color, o.semilla)
    }
    if (o.vida === undefined) { o.vida = def.vida; o.altura = def.altura }
    // la base en el suelo y centrado: así aparece, se aplasta y se coloca desde abajo
    if (o.tipo === 'propio') {
      // ya viene de pie, centrado y con el alto en 1: `tam` es su alto
      o.escReal = Number(def.tam ?? 1.4)
      cuerpo.scale.setScalar(o.escReal)
    } else if (o.tipo !== 'personaje') {
      const caja = new THREE.Box3().setFromObject(cuerpo), c = caja.getCenter(new THREE.Vector3())
      for (const h of cuerpo.children) h.position.sub(new THREE.Vector3(c.x, caja.min.y, c.z))
      let esc = 1
      // proporciones: con su tamaño real (en metros), el largo en escena sale de comprimir las diferencias como en una
      // ilustración (una ballena se ve más grande que un pez, pero el pez no desaparece); `tam` lo agranda o achica encima
      const real = Number(def.real ?? (def.hecho ? HECHOS[def.hecho]?.real : 0)) || 0
      const largo = Math.max(caja.max.x - caja.min.x, caja.max.z - caja.min.z, 1e-3)
      if (real > 0) esc = ((2.4 * Math.max(0.3, Math.pow(real / 10, 0.35))) / largo) * Number(def.tam ?? 1)
      else if (o.tipo === 'modelo' || o.tipo === 'libre') esc = Number(def.tam ?? 1) / Math.max(1e-3, caja.max.y - caja.min.y)
      else if (def.tam != null) esc = Number(def.tam)
      o.escReal = esc
      cuerpo.scale.setScalar(esc)
    }
    cuerpo.traverse((h) => { if (h.isMesh && h.material?.color) o.mallas.push({ m: h, color: h.material.color.clone() }) })
    const caja = new THREE.Box3().setFromObject(cuerpo)
    o.tam = o.tipo === 'propio' ? o.modelo.m.userData.tam.clone().multiplyScalar(o.escReal) : caja.getSize(new THREE.Vector3())
    o.giroBase = rad(def.giro ?? 0)
    scene.add(grupo)
    objetos.set(def.id, o)
  }

  // ---- el nado: el cuerpo de lo que nada ondula como una ola que va de la cabeza a la cola (la cola bate más)
  for (const o of objetos.values()) {
    o.piezas = []
    o.cuerpo.updateMatrixWorld(true)
    const inv = new THREE.Matrix4().copy(o.cuerpo.matrixWorld).invert()
    o.cuerpo.traverse((h) => { if (h.isMesh) { h.userData.esc0 = h.scale.clone(); o.piezas.push(h) } })
    if (o.vida !== 'nada' || o.tipo === 'personaje') continue
    let x0 = Infinity, x1 = -Infinity
    const mallas = o.piezas.map((m) => {
      const rel = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)
      const pos = m.geometry.attributes.position, orig = Float32Array.from(pos.array), xs = new Float32Array(pos.count), v = new THREE.Vector3()
      for (let i = 0; i < pos.count; i++) { v.fromArray(orig, i * 3).applyMatrix4(rel); xs[i] = v.x; x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x) }
      // cuánto se corre el vértice (en su propio espacio) cuando el cuerpo se dobla una unidad hacia z
      // de lado y un poco hacia arriba: de perfil (como casi siempre se ve) el batido se lee en pantalla
      const d = new THREE.Vector3(0, 0.55, 0.84).applyMatrix3(new THREE.Matrix3().setFromMatrix4(rel).invert())
      m.frustumCulled = false
      return { m, pos, orig, xs, d }
    })
    o.ondula = { mallas, x0, x1, clave: '' }
  }
  /** Dobla el cuerpo: `fuerza` 0 (quieto) a 1,6 (atacando); en stop-motion cambia una vez por pose. */
  const ondular = (o, t, fuerza) => {
    const O = o.ondula, clave = `${t.toFixed(4)}|${fuerza.toFixed(2)}`
    if (O.clave === clave) return
    O.clave = clave
    const L = Math.max(1e-3, O.x1 - O.x0), amp = L * (0.045 + 0.075 * fuerza), frec = 1.1 + 1.7 * fuerza
    for (const { pos, orig, xs, d } of O.mallas) {
      const a = pos.array
      for (let i = 0; i < xs.length; i++) {
        const u = (O.x1 - xs[i]) / L, off = amp * u * u * Math.sin(t * frec * Math.PI * 2 - u * 2.4 + o.semilla)
        a[i * 3] = orig[i * 3] + d.x * off; a[i * 3 + 1] = orig[i * 3 + 1] + d.y * off; a[i * 3 + 2] = orig[i * 3 + 2] + d.z * off
      }
      pos.needsUpdate = true
    }
  }

  // ---- dónde va cada uno: un lugar con nombre, [x, y, z], { sobre }, { junto, lado } o, si no dice, en fila
  const sinLugar = []
  const colocar = (o, visto = new Set()) => {
    if (o.base) return o.base
    if (visto.has(o.id)) return (o.base = [0, 0, 0])
    visto.add(o.id)
    const en = o.def.en
    if (Array.isArray(en)) o.base = v3(en)
    else if (typeof en === 'string' && LUGAR[en]) o.base = [...LUGAR[en]]
    else if (en && typeof en === 'object' && en.sobre && objetos.has(en.sobre)) {
      const b = objetos.get(en.sobre), p = colocar(b, visto)
      o.base = [p[0] + (Number(en.x) || 0), p[1] + b.tam.y * 0.97, p[2] + (Number(en.z) || 0)]
    } else if (en && typeof en === 'object' && en.junto && objetos.has(en.junto)) {
      const b = objetos.get(en.junto), p = colocar(b, visto), sep = Number(en.separacion ?? 0.25)
      const lado = en.lado || 'derecha'
      const dx = (b.tam.x + o.tam.x) / 2 + sep, dz = (b.tam.z + o.tam.z) / 2 + sep
      o.base = lado === 'izquierda' ? [p[0] - dx, p[1], p[2]] : lado === 'detras' || lado === 'atras' ? [p[0], p[1], p[2] - dz] : lado === 'delante' || lado === 'frente' ? [p[0], p[1], p[2] + dz] : [p[0] + dx, p[1], p[2]]
    } else { sinLugar.push(o); o.base = null; return [0, 0, 0] }
    return o.base
  }
  for (const o of objetos.values()) colocar(o)
  // lo que va en un lugar con nombre no se encima con lo de al lado: se corre hacia su lado hasta que quepa
  const conNombre = [...objetos.values()].filter((o) => typeof o.def.en === 'string' && o.base && o.base[1] < 0.5)
  for (let pasada = 0; pasada < 3; pasada++) {
    for (const [i, o] of conNombre.entries()) {
      for (const b of conNombre.slice(0, i)) {
        const dx = o.base[0] - b.base[0], dz = Math.abs(o.base[2] - b.base[2])
        const necesita = (o.tam.x + b.tam.x) / 2 + 0.2
        if (dz < (o.tam.z + b.tam.z) / 2 && Math.abs(dx) < necesita) {
          const lado = Math.sign(dx) || (o.def.en.includes('izquierda') ? -1 : 1)
          o.base[0] = b.base[0] + lado * necesita
        }
      }
    }
  }
  if (sinLugar.length) {
    const sep = 0.35, total = sinLugar.reduce((s, o) => s + o.tam.x, 0) + sep * (sinLugar.length - 1)
    let x = -total / 2
    for (const o of sinLugar) { o.base = [x + o.tam.x / 2, 0, 0]; x += o.tam.x + sep }
  }
  // lo que nada o vuela (un tiburón, un pájaro) está a su altura cuando se pone en un lugar del suelo
  for (const o of objetos.values()) if (o.altura && o.base && o.base[1] < 0.01 && !Array.isArray(o.def.en) && !(o.def.en && typeof o.def.en === 'object')) o.base[1] = Number(o.altura)
  const punto = (q, t = 0) => {
    if (Array.isArray(q)) return v3(q)
    if (typeof q === 'string' && objetos.has(q)) { const o = objetos.get(q); return o.base ? [...o.base] : [0, 0, 0] }
    if (typeof q === 'string' && LUGAR[q]) return [...LUGAR[q]]
    return null
  }

  // ---- el ambiente: el suelo, la niebla del agua o del aire, el decorado alrededor de la acción y las burbujas
  const decorado = [], burbujas = []
  let pintarSet = null
  if (AMB) {
    if (AMB.suelo) {
      // el set de dos colores: el suelo abajo y el fondo arriba, con el paso en la curva
      const g = set.malla.geometry, pos = g.attributes.position, col = new Float32Array(pos.count * 3)
      g.setAttribute('color', new THREE.BufferAttribute(col, 3))
      set.malla.material.vertexColors = true
      set.malla.material.color.set('#ffffff')
      const suelo = new THREE.Color(AMB.suelo), c = new THREE.Color()
      pintarSet = (fondo) => {
        for (let i = 0; i < pos.count; i++) {
          c.copy(suelo).lerp(fondo, U.suave(0.12, 1.7, pos.getY(i)))
          col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b
        }
        g.attributes.color.needsUpdate = true
      }
      pintarSet(new THREE.Color(D.fondo))
    }
    if (AMB.niebla) scene.fog = new THREE.Fog(AMB.niebla.color, AMB.niebla.cerca ?? 8, AMB.niebla.lejos ?? 28)
    const caja = new THREE.Box3()
    for (const o of objetos.values()) caja.expandByPoint(new THREE.Vector3(o.base[0] - o.tam.x / 2, 0, o.base[2] - o.tam.z / 2)).expandByPoint(new THREE.Vector3(o.base[0] + o.tam.x / 2, 0, o.base[2] + o.tam.z / 2))
    if (caja.isEmpty()) caja.set(new THREE.Vector3(-1, 0, -0.5), new THREE.Vector3(1, 0, 0.5))
    const x0 = caja.min.x, x1 = caja.max.x, z0 = caja.min.z
    const r = U.azar(77)
    let n = 0
    for (const d of AMB.decorado || []) {
      const R = HECHOS[d.hecho]
      if (!R) continue
      for (let k = 0; k < (d.cuantos || 1); k++, n++) {
        const g = new THREE.Group(), c = new THREE.Group()
        g.add(c)
        armarPartes(c, R.partes.map((p) => ({ ...p, color: typeof p.color === 'string' && p.color.startsWith('@') ? R.colores[p.color.slice(1)] : p.color })), '#888888', 500 + n * 13)
        const bb = new THREE.Box3().setFromObject(c), cc = bb.getCenter(new THREE.Vector3())
        for (const h of c.children) h.position.sub(new THREE.Vector3(cc.x, bb.min.y, cc.z))
        const [ta, tb] = d.tam || [0.8, 1.2]
        c.scale.setScalar(r.rango(ta, tb))
        const zona = d.zona || 'detras'
        if (zona === 'pared') g.position.set(U.mezcla(x0 - 1.2, x1 + 1.2, (k + 0.5) / d.cuantos) + r.rango(-0.3, 0.3), r.rango(2.5, 3.7), PARED + 0.45)
        else if (zona === 'lados') {
          const lado = k % 2 ? 1 : -1, paso = Math.floor(k / 2)
          g.position.set(lado > 0 ? x1 + 0.6 + paso * 0.8 + r.rango(0, 0.3) : x0 - 0.6 - paso * 0.8 - r.rango(0, 0.3), 0, r.rango(-0.8, 0.5))
        } else g.position.set(U.mezcla(x0 - 0.8, x1 + 0.8, (k + 0.5) / d.cuantos) + r.rango(-0.25, 0.25), 0, Math.max(-1.15, Math.min(z0 - 0.5, -0.45) - r.rango(0, 0.4)))
        g.rotation.y = r.rango(-0.7, 0.7)
        scene.add(g)
        decorado.push({ g, vida: R.vida, semilla: n * 7 + 3, y0: g.position.y })
      }
    }
    for (let i = 0; i < (AMB.burbujas || 0); i++) {
      const m = new THREE.Mesh(kit.forma(new THREE.SphereGeometry(0.05, 16, 12), { tam: 0.1, semilla: 900 + i }), kit.material('#d8f1fb', { rugosidad: 0.35 }))
      const x = U.mezcla(x0 - 1.4, x1 + 1.4, r()), z = r.rango(-1.1, 0.7)
      scene.add(m)
      burbujas.push({ m, x, z, fase: r(), vel: r.rango(0.18, 0.32), tam: r.rango(0.6, 1.6) })
    }
  }

  // ---- las acciones de cada objeto, en orden
  for (const a of L.acciones) {
    const o = objetos.get(a.quien)
    if (!o) continue
    ;(o.acciones ||= []).push(a)
  }
  for (const o of objetos.values()) {
    o.acciones = (o.acciones || []).sort((a, b) => a.t0 - b.t0 || a.orden - b.orden)
    o.aparece = o.acciones.some((a) => a.accion === 'aparece')
    if (o.tipo === 'personaje') o.P.ponerEn(o.base[0], o.base[2], o.giroBase)
  }

  const LADO = { izquierda: [-1, 0, 0], derecha: [1, 0, 0], arriba: [0, 1, 0], abajo: [0, -1, 0], frente: [0, 0, 1], atras: [0, 0, -1] }
  /** El aplastado al tocar algo: por poses en stop-motion, con un resorte si es fluido. [ancho, alto]. */
  const aplastado = (dt) => {
    if (dt < 0) return [1, 1]
    if (POSES) { const a = Math.round(dt * POSES); return a > 3 ? [1, 1] : kit.aplasta(a) }
    const k = Math.exp(-dt * 7) * Math.cos(dt * 22)
    return [1 + 0.22 * k, 1 - 0.3 * k]
  }

  /** Cómo está un objeto en el segundo t (tiempo de la animación): dónde, de qué tamaño, girado y si se ve. */
  function estado(o, t) {
    let pos = [...o.base], nadando = 0, arma = null
    // lo que está encima de otro se mueve, crece y se aplasta con él
    const padre = o.def.en && typeof o.def.en === 'object' && !Array.isArray(o.def.en) && objetos.get(o.def.en.sobre)
    if (padre && padre !== o) {
      const ps = estado(padre, t), off = [o.base[0] - padre.base[0], o.base[1] - padre.base[1], o.base[2] - padre.base[2]]
      pos = [ps.pos[0] + off[0] * ps.esc * ps.sx, ps.pos[1] + off[1] * ps.esc * ps.sy, ps.pos[2] + off[2] * ps.esc * ps.sz]
    }
    let vis = !o.aparece, esc = 1, escBase = 1, sx = 1, sy = 1, sz = 1, gy = o.giroBase, gx = 0, gz = 0, color = null, golpe = -1
    for (const a of o.acciones) {
      if (t < a.t0) break
      const k = U.limitar((t - a.t0) / Math.max(1e-3, a.t1 - a.t0))
      switch (a.accion) {
        case 'aparece': {
          vis = true
          let como = a.como || (o.vida === 'nada' ? 'nada' : CONF.aparece || 'pop')
          if (como === 'desliza' && o.vida === 'nada') como = 'nada'
          if (como === 'arma' && o.tipo === 'propio') como = 'pop' // un cuerpo con esqueleto no se arma por piezas
          const dir = LADO[a.desde] || (como === 'cae' ? LADO.arriba : LADO.izquierda)
          if (como === 'nada') {
            // entra nadando desde su lado: mira hacia donde va, se pasa un poco y se acomoda
            const e = U.curva.saleAtras(k, 0.7), lejos = 3.4
            pos = [pos[0] + dir[0] * lejos * (1 - e), pos[1] + dir[1] * lejos * (1 - e), pos[2] + dir[2] * lejos * (1 - e)]
            gy = Math.atan2(dir[2], -dir[0] || 1e-6)
            if (k < 1) nadando = Math.max(nadando, 1 - k * 0.6)
          } else if (como === 'arma') { if (t < a.t1 + 0.5) arma = { t0: a.t0, t1: a.t1 } }
          else if (como === 'cae') {
            if (k < 1) { pos[1] += 2.4 * (1 - k * k); sx = 0.92; sy = 1.12 } else golpe = a.t1
          } else if (como === 'salta') {
            if (k < 1) { const lejos = 2.4; pos = [pos[0] + dir[0] * lejos * (1 - k), pos[1] + 1.3 * 4 * k * (1 - k) + Math.max(0, dir[1]) * lejos * (1 - k), pos[2] + dir[2] * lejos * (1 - k)]; gz += (1 - k) * 2 * -Math.sign(dir[0] || 1) } else golpe = a.t1
          } else if (como === 'crece') esc *= Math.max(0.001, U.curva.saleAtras(k))
          else if (como === 'pop') esc *= Math.max(0.001, k < 1 ? U.curva.saleElastico(k) : 1)
          else if (como === 'desliza') { const e = 1 - U.curva.saleFuerte(k); pos = [pos[0] + dir[0] * 3 * e, pos[1] + dir[1] * 3 * e, pos[2] + dir[2] * 3 * e] }
          else if (como === 'pega') { golpe = a.t0; if (POSES && Math.round((t - a.t0) * POSES) === 0) { sz = 0.45 } }
          break
        }
        case 'sale': {
          const como = a.como || 'encoge', dir = LADO[a.hacia] || LADO.derecha
          if (k >= 1) { vis = false; break }
          if (como === 'encoge') esc *= Math.max(0.001, 1 - U.curva.entra(k))
          else if (como === 'cae' || como === 'hunde') {
            pos[1] -= (o.tam.y + 0.2 + (o.altura || 0)) * k * k
            if (o.vida === 'nada') { gz -= 0.75 * U.curva.entraSale(k); nadando = Math.max(nadando, 0.3 * (1 - k)) }
            else if (como === 'hunde') { sx *= 1 + 0.25 * k; sy *= 1 - 0.5 * k }
          }
          else if (como === 'salta') pos = [pos[0] + dir[0] * 2.6 * k, pos[1] + 1.3 * 4 * k * (1 - k) + dir[1] * 2.6 * k, pos[2] + dir[2] * 2.6 * k]
          else if (como === 'desliza') { const e = U.curva.entra(k); pos = [pos[0] + dir[0] * 3.2 * e, pos[1], pos[2] + dir[2] * 3.2 * e] }
          break
        }
        case 'ataca': {
          // toma impulso hacia atrás, se lanza contra el objetivo y vuelve
          const p = punto(a.a)
          if (!p) break
          if (objetos.has(a.a)) p[1] += objetos.get(a.a).tam.y * 0.4
          const dx = p[0] - pos[0], dy = p[1] - pos[1], dz = p[2] - pos[2], dist = Math.hypot(dx, dy, dz) || 1
          const alcance = Math.min(dist * 0.75, Number(a.alcance ?? dist * 0.75))
          const f = k < 0.3 ? -0.25 * U.curva.entraSale(k / 0.3) : k < 0.5 ? U.mezcla(-0.25, alcance, U.curva.saleFuerte((k - 0.3) / 0.2)) : U.mezcla(alcance, 0, U.curva.entraSale((k - 0.5) / 0.5))
          pos = [pos[0] + (dx / dist) * f, pos[1] + (dy / dist) * f, pos[2] + (dz / dist) * f]
          if (o.tipo === 'propio') gy = Math.atan2(dx, dz)
          else if (o.tipo !== 'personaje') gy = Math.atan2(-dz, dx)
          if (k > 0.3 && k < 0.55) { sx *= 1.14; sy *= 0.9 } else if (k < 0.3) { sx *= 0.94; sy *= 1.05 }
          if (k < 1) nadando = Math.max(nadando, k > 0.25 && k < 0.6 ? 1.6 : 0.8)
          break
        }
        case 'nada':
        case 'camina':
        case 'corre':
        case 'va': {
          const pts = (a.camino ? lista(a.camino) : [a.a]).map((q) => {
            const p = punto(q)
            if (p && o.altura && typeof q === 'string' && LUGAR[q] && p[1] < 0.01) p[1] = Number(o.altura)
            return p
          }).filter(Boolean)
          if (!pts.length) break
          if (a.a && objetos.has(a.a) && (a.sobre ?? Boolean(a.arco))) { const b = objetos.get(a.a); pts[pts.length - 1][1] += b.tam.y * 0.95 }
          // un personaje que va hacia algo se para al lado, no dentro
          if (o.tipo === 'propio' && objetos.has(a.a) && !a.sobre && !a.arco) {
            const fin = pts[pts.length - 1], antes = pts[pts.length - 2] || pos, dx = fin[0] - antes[0], dz = fin[2] - antes[2], d = Math.hypot(dx, dz)
            const libre = Math.min(d, (objetos.get(a.a).tam.x + Math.min(o.tam.x, o.tam.y * 0.6)) / 2 + 0.1)
            if (d > 1e-3) { fin[0] -= (dx / d) * libre; fin[2] -= (dz / d) * libre }
          }
          const camino = [pos, ...pts], tramos = camino.length - 1
          const arco = Number(a.arco || 0), nadador = o.vida === 'nada' || a.accion === 'nada'
          // lo que no nada ni salta toma impulso (un pasito atrás), se lanza y llega pasándose un poco
          const conImpulso = !nadador && !arco && o.tipo !== 'personaje' && o.tipo !== 'propio'
          const kk = conImpulso ? (k < 0.18 ? -0.05 * Math.sin((k / 0.18) * Math.PI) : U.curva.saleAtras((k - 0.18) / 0.82, 0.8)) : U.curva.entraSale(k)
          const f = U.limitar(kk, -0.1, 1.2) * tramos, i = Math.max(0, Math.min(tramos - 1, Math.floor(f))), u = f - i
          const p0 = camino[i], p1 = camino[i + 1]
          if (conImpulso && k < 1) { if (k < 0.18) { sx *= 1.07; sy *= 0.93 } else if (k < 0.6) { sx *= 0.94; sy *= 1.07 } }
          if (conImpulso && k >= 1) golpe = a.t1
          pos = [U.mezcla(p0[0], p1[0], u), U.mezcla(p0[1], p1[1], u) + arco * 4 * kk * (1 - kk), U.mezcla(p0[2], p1[2], u)]
          if (o.tipo === 'propio') {
            // mira hacia donde camina y, al llegar, vuelve a mirar como estaba (salvo con "orienta": true)
            const dx = p1[0] - p0[0], dz = p1[2] - p0[2]
            const f = Math.min(U.suave(a.t0, a.t0 + 0.25, t), a.orienta ? 1 : 1 - U.suave(a.t1, a.t1 + 0.35, t))
            if (a.orienta !== false && Math.hypot(dx, dz) > 1e-3) { const d = Math.atan2(dx, dz) - gy; gy += Math.atan2(Math.sin(d), Math.cos(d)) * f }
          } else if ((a.orienta ?? nadador) && k < 1) {
            // las cosas miran hacia +x: giran para mirar hacia donde van, y el nadador sube o baja la nariz
            const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2]
            if (Math.hypot(dx, dz) > 1e-3) gy = Math.atan2(-dz, dx) + rad(a.giro ?? 0)
            if (nadador) gz += Math.atan2(dy, Math.hypot(dx, dz) || 1e-3) * 0.5 * Math.sin(Math.PI * k)
          }
          if (nadador && k < 1) nadando = Math.max(nadando, 1)
          if (arco && k >= 1) golpe = a.t1
          if (arco && k < 1) { sx = 0.94; sy = 1.08 }
          break
        }
        case 'gira': {
          const vueltas = Number(a.vueltas ?? 1) * Math.PI * 2 * U.curva.entraSale(k) + rad(a.grados ?? 0) * U.curva.entraSale(k)
          if (a.eje === 'x') gx += vueltas
          else if (a.eje === 'z') gz += vueltas
          else gy += vueltas
          break
        }
        case 'escala': escBase = U.mezcla(escBase, Number(a.a ?? 1), U.curva.saleAtras(k)); break
        case 'salta': {
          if (a.clip) break // salta con su propia animación
          const veces = Math.max(1, Number(a.veces) || 1), f = k * veces, u = f - Math.floor(f)
          if (k < 1) { pos[1] += Number(a.alto ?? 0.6) * 4 * u * (1 - u) / (1 + Math.floor(f) * 0.6) } else golpe = a.t1
          break
        }
        case 'tiembla': if (k < 1) { const tp = POSES ? Math.round(t * POSES) : t * 30; gz += (U.hash(o.semilla, tp) - 0.5) * 0.18 * (1 - k * 0.5); pos[0] += (U.hash(o.semilla + 9, tp) - 0.5) * 0.04 } break
        case 'color': color = { de: color?.a ?? null, a: a.a || a.color, k: U.curva.entraSale(k) }; break
        case 'flota': { const s = t - a.t0, alto = Number(a.alto ?? 0.15); pos[1] += alto * (0.5 + 0.5 * Math.sin(s * 2.4)); gz += Math.sin(s * 1.7) * 0.06; break }
        case 'late': esc *= 1 + Number(a.cuanto ?? 0.05) * Math.sin((t - a.t0) * Math.PI * 2 * Number(a.ritmo ?? 1.2)); break
        case 'mira': {
          const p = punto(a.a)
          if (!p) break
          let f = U.curva.entraSale(k)
          const hacia = Math.atan2(p[0] - pos[0], p[2] - pos[2])
          if (o.tipo !== 'propio') { gy = U.mezcla(gy, hacia, f); break }
          // un personaje propio vuelve a dar la cara cuando hace lo siguiente (con "orienta": true se queda mirando), y gira por el lado corto
          const sig = a.orienta ? null : o.acciones.find((b) => b.clip && b.t0 > a.t0)
          if (sig) f *= 1 - U.suave(sig.t0, sig.t0 + 0.35, t)
          const d = hacia - gy
          gy += Math.atan2(Math.sin(d), Math.cos(d)) * f
          break
        }
      }
    }
    // el aplastado del último golpe, y lo que vive solo: respira y tiembla un poco en cada pose (está hecho a mano)
    esc *= escBase
    // la vida que tiene solo: nada, se mece o flota (además de lo que haga)
    if (vis && o.vida) {
      const f = o.semilla
      if (o.vida === 'nada') { gy += Math.sin(t * 1.3 + f) * 0.07; pos[1] += Math.sin(t * 0.9 + f) * 0.05; gz += Math.sin(t * 1.3 + f + 1) * 0.03 }
      else if (o.vida === 'mece') gz += Math.sin(t * 1.1 + f) * 0.07
      else if (o.vida === 'flota') pos[1] += Math.sin(t * 0.8 + f) * 0.08
    }
    const [w, h] = aplastado(golpe < 0 ? -1 : t - golpe)
    sx *= w; sz *= w; sy *= h
    if (vis && CONF.respira) esc *= 1 + CONF.respira * Math.sin(t * 5.1 + o.semilla)
    if (vis && CONF.temblor && POSES) gz += (U.hash(o.semilla, Math.round(t * POSES)) - 0.5) * CONF.temblor
    return { pos, vis, esc, sx, sy, sz, gx, gy, gz, color, nadando, arma }
  }

  /** Lo que se ve raro y tiene arreglo en escena.json (lo dice el director de arte). */
  const avisos = []
  // ---- los personajes propios: qué animación toca en cada segundo
  for (const o of objetos.values()) {
    if (o.tipo !== 'propio') continue
    const ids = Object.keys(o.clips)
    const camina = clipDe(o.clips, 'camina'), corre = clipDe(o.clips, 'corre')
    // sin animación de estar quieto, la primera pose de una que arranque de pie
    const quieto = clipDe(o.clips, 'quieto'), depie = clipDe(o.clips, 'saluda') || clipDe(o.clips, 'festeja') || ids.find((id) => id !== camina && id !== corre) || ids[0]
    const tramos = o.acciones.filter((a) => a.clip || a.accion === 'quieto' || ['va', 'camina', 'corre'].includes(a.accion))
    /** Cuánto ha caminado desde t0, en altos suyos: así el pie que pisa no patina. */
    const andado = (t0, t) => {
      let d = 0, antes = estado(o, t0).pos
      const N = Math.max(1, Math.ceil((t - t0) * 12))
      for (let i = 1; i <= N; i++) { const p = estado(o, t0 + ((t - t0) * i) / N).pos; d += Math.hypot(p[0] - antes[0], p[2] - antes[2]); antes = p }
      return d / Math.max(0.05, o.tam.y)
    }
    const parado = (t, desde) => (quieto ? { accion: quieto, t: t % o.clips[quieto].duracion, desde } : { accion: depie, t: 0, desde })
    /** Lo que avanza por segundo una animación de andar a su ritmo, en altos suyos. */
    const velocidad = (id) => o.clips[id].avance / Math.max(0.05, o.clips[id].duracion)
    const toca = (t) => {
      let a = null
      for (const b of tramos) if (b.t0 <= t) a = b
      if (!a || a.accion === 'quieto') return parado(t, a ? a.t0 : -1)
      if (t >= a.t1 && !(a.sigue && !o.repite[a.clip])) return parado(t, a.t1)
      if (a.clip) {
        const c = o.clips[a.clip], s = (t - a.t0) * Math.max(0.1, Number(a.velocidad) || 1)
        return { accion: a.clip, t: o.repite[a.clip] || a.veces != null || a.dura != null ? s % c.duracion : Math.min(s, c.duracion), desde: a.t0 }
      }
      const medio = andado(a.t0, a.t1) / Math.max(0.05, a.t1 - a.t0)
      const paso = a.accion === 'corre' || (a.accion === 'va' && corre && camina && medio > velocidad(camina) * 2.2) ? corre || camina : camina || corre
      if (!paso || a.arco) return parado(t, a.t0)
      const c = o.clips[paso]
      return { accion: paso, t: ((andado(a.t0, t) / c.avance) % 1) * c.duracion, desde: a.t0 }
    }
    o.repite = Object.fromEntries(ids.map((id) => [id, DATOS.__personajes?.[o.def.modelo]?.acciones?.[id]?.repite !== false]))
    // lo que ocupa cada animación que se usa (brazos arriba, acostado…), para que la cámara la encuadre entera
    const huesos = []
    o.modelo.m.traverse((h) => { if (h.isBone) huesos.push(h) })
    const v = new THREE.Vector3(), inv = new THREE.Matrix4()
    const ocupa = (id, n) => {
      const caja = new THREE.Box3()
      for (let i = 0; i < n; i++) {
        o.modelo.M.animar(o.modelo.m, 0, { capas: [{ accion: id, t: (o.clips[id].duracion * i) / n, peso: 1 }] })
        o.grupo.updateMatrixWorld(true)
        inv.copy(o.grupo.matrixWorld).invert()
        for (const h of huesos) caja.expandByPoint(v.setFromMatrixPosition(h.matrixWorld).applyMatrix4(inv))
      }
      return caja
    }
    o.ocupa = {}
    if (huesos.length && depie) {
      const base = ocupa(quieto || depie, 1), s = base.getSize(new THREE.Vector3())
      const aire = [Math.max(0, o.tam.x - s.x) / 2, Math.max(0, o.tam.y - base.max.y), Math.max(0, o.tam.z - s.z) / 2]
      for (const a of tramos) {
        const id = a.clip || null
        if (!id || o.ocupa[id]) continue
        const c = ocupa(id, 8)
        o.ocupa[id] = { x0: c.min.x - aire[0], x1: c.max.x + aire[0], y1: c.max.y + aire[1], z0: c.min.z - aire[2], z1: c.max.z + aire[2] }
      }
    }
    // andar mucho más rápido que su paso se ve como un dibujo acelerado: se avisa, con lo que lo arregla
    for (const a of tramos) {
      if (a.clip || a.arco || !['camina', 'corre', 'va'].includes(a.accion)) continue
      const { accion: id } = toca((a.t0 + a.t1) / 2), altos = andado(a.t0, a.t1)
      if (id !== camina && id !== corre) continue
      const veces = altos / Math.max(0.05, a.t1 - a.t0) / velocidad(id)
      if (veces > 2) avisos.push(`momento ${a.momento ?? '?'}: ${o.id} mueve las piernas ${veces.toFixed(1)} veces más rápido de lo normal. Dale "dura": ${(altos / velocidad(id) / 1.4).toFixed(1)}${id === camina && corre ? ', usa "corre"' : ''} o menos distancia`)
    }
    const PASA = 0.22
    o.cajaEn = (t) => o.ocupa[toca(t).accion] ?? null
    o.capas = (t) => {
      const ahora = toca(t), k = ahora.desde > 0 ? U.suave(0, PASA, t - ahora.desde) : 1
      if (k >= 1 || !ahora.accion) return [{ ...ahora, peso: 1 }]
      const antes = toca(ahora.desde - 1e-3)
      return antes.accion === ahora.accion ? [{ ...ahora, peso: 1 }] : [{ ...antes, peso: 1 - k }, { ...ahora, peso: k }]
    }
  }

  // ---- el personaje: sus acciones en el formato de personaje.js
  for (const o of objetos.values()) {
    if (o.tipo !== 'personaje') continue
    o.accP = []
    for (const a of o.acciones) {
      const fin = a.t1
      if (a.accion === 'va' || a.accion === 'camina') { const p = punto(a.a ?? a.hasta); if (p) o.accP.push({ hace: 'camina', t0: a.t0, t1: fin, hasta: [p[0] + (a.a && objetos.has(a.a) ? -0.6 : 0), p[2]] }) }
      else if (a.accion === 'senala' || a.accion === 'mira') { const p = punto(a.a ?? a.hacia); if (p) { const b = objetos.get(a.a); o.accP.push({ hace: a.accion, t0: a.t0, t1: fin, hacia: [p[0], p[1] + (b ? b.tam.y * 0.7 : 0.6), p[2]], mano: a.mano }) } }
      else if (a.accion === 'cara') o.accP.push({ hace: 'cara', t0: a.t0, t1: fin, como: a.como || 'feliz' })
      else if (a.accion === 'gira') o.accP.push({ hace: 'gira', t0: a.t0, hacia: a.a ? (punto(a.a) || [0, 0, 0]).filter((_, i) => i !== 1) : rad(a.grados ?? 180), dura: fin - a.t0 })
      else if (['saluda', 'habla', 'festeja', 'piensa', 'salta'].includes(a.accion)) o.accP.push({ hace: a.accion, t0: a.t0, t1: fin, mano: a.mano, alto: a.alto })
    }
  }

  // ---- los textos: palabras de plastilina que se pegan cerca de lo que se cuenta
  const textos = []
  const tx = textosDe(L)
  for (const x of tx) {
    const g = await kit.letras(String(x.dice ?? ''), { tam: Number(x.tam ?? 0.5), color: x.color })
    const caja = new THREE.Box3().setFromObject(g), c = caja.getCenter(new THREE.Vector3())
    for (const h of g.children) h.position.sub(new THREE.Vector3(c.x, caja.min.y, c.z))
    const exterior = new THREE.Group()
    exterior.add(g)
    scene.add(exterior)
    textos.push({ ...x, tamPedido: x.tam ?? null, escala: 1, g: exterior, tam: new THREE.Box3().setFromObject(exterior).getSize(new THREE.Vector3()), semilla: textos.length * 13 + 7 })
  }

  // ---- la caja de lo que se ve en cada momento (para la cámara y para colocar los textos)
  const cajaDe = (ids, t) => {
    const caja = new THREE.Box3()
    for (const id of ids) {
      const o = objetos.get(id)
      if (!o) continue
      const s = estado(o, t)
      if (!s.vis && !o.acciones.some((a) => a.accion === 'aparece' && a.t0 > t && a.t0 <= t + 0.8)) continue
      const p = s.pos, e = s.esc, c = o.cajaEn?.(t)
      if (c) {
        // girado, lo ancho y lo hondo se cambian: se toma lo mayor de los dos
        const cos = Math.abs(Math.cos(s.gy)), sen = Math.abs(Math.sin(s.gy)), rx = Math.max(-c.x0, c.x1), rz = Math.max(-c.z0, c.z1)
        const frente = cos > 0.95, ax = frente ? null : rx * cos + rz * sen, az = rx * sen + rz * cos
        caja.expandByPoint(new THREE.Vector3(p[0] + (frente ? c.x0 : -ax) * e, p[1], p[2] - az * e))
        caja.expandByPoint(new THREE.Vector3(p[0] + (frente ? c.x1 : ax) * e, p[1] + c.y1 * e, p[2] + az * e))
        continue
      }
      caja.expandByPoint(new THREE.Vector3(p[0] - (o.tam.x * e) / 2, p[1], p[2] - (o.tam.z * e) / 2))
      caja.expandByPoint(new THREE.Vector3(p[0] + (o.tam.x * e) / 2, p[1] + o.tam.y * e, p[2] + (o.tam.z * e) / 2))
    }
    return caja
  }
  const visiblesEn = (t) => [...objetos.values()].filter((o) => estado(o, t).vis || o.acciones.some((a) => a.accion === 'aparece' && Math.abs(a.t0 - t) < 0.8)).map((o) => o.id)
  const todos = () => [...objetos.keys()]

  const ANG = { frente: [0, ASPECTO < 1 ? 20 : 13], alto: [0, 34], bajo: [0, 3], izquierda: [-38, ASPECTO < 1 ? 18 : 12], derecha: [38, ASPECTO < 1 ? 18 : 12], cenital: [0, 70] }
  /**
   * La cámara que encuadra una caja: plano (cuánto aire), ángulo y lo que la dirección pida. Mide de verdad: proyecta
   * las ocho esquinas y busca la distancia en que todo entra con su aire, y centra lo que se ve.
   */
  const camPrueba = new THREE.PerspectiveCamera(ACABADO.fov, ASPECTO, 0.05, 200)
  const esquinas = (caja) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new THREE.Vector3(i & 1 ? caja.max.x : caja.min.x, i & 2 ? caja.max.y : caja.min.y, i & 4 ? caja.max.z : caja.min.z))
  function encuadre(caja, plano, angulo, extra = {}) {
    const c = caja.getCenter(new THREE.Vector3())
    const aire = ({ detalle: 1.08, cerca: 1.22, medio: 1.4, general: ASPECTO < 1 ? 1.6 : 1.9, todo: 1.12 }[plano] ?? 1.4) * (extra.aire || 1)
    // en vertical lo ancho llena el cuadro de lado a lado: poco aire a los costados, el de arriba y abajo lo da el formato
    const aireX = ASPECTO < 1 ? 1 + (aire - 1) * 0.35 : aire
    const [yaw0, pitch0] = Array.isArray(angulo) ? angulo : ANG[angulo] || ANG.frente
    const yaw = rad(yaw0 + (extra.yaw || 0)), pitch = rad(Math.min(80, Math.max(0, pitch0 + (extra.pitch || 0))))
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    const pts = esquinas(caja)
    let mira = c.clone()
    const medir = (d) => {
      camPrueba.position.copy(mira).addScaledVector(dir, d)
      camPrueba.lookAt(mira)
      camPrueba.updateMatrixWorld()
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
      for (const p of pts) { const q = p.clone().project(camPrueba); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y) }
      return { x0, x1, y0, y1, ext: Math.max(x1 - x0, y1 - y0 * 1) / 2, ancho: (x1 - x0) / 2, alto: (y1 - y0) / 2 }
    }
    const buscar = () => {
      let a = 0.3, b = 80
      for (let k = 0; k < 40; k++) { const d = (a + b) / 2, m = medir(d); if (Math.max(m.ancho * aireX, m.alto * aire) > 1) a = d; else b = d }
      return b
    }
    let d = buscar()
    // centrar: correr el punto de mira hasta que lo que se ve quede en el medio del cuadro (dos pasadas bastan)
    for (let k = 0; k < 2; k++) {
      const m = medir(d), dx = (m.x0 + m.x1) / 2, dy = (m.y0 + m.y1) / 2
      const der = new THREE.Vector3().setFromMatrixColumn(camPrueba.matrixWorld, 0), arr = new THREE.Vector3().setFromMatrixColumn(camPrueba.matrixWorld, 1)
      const tg = Math.tan(rad(ACABADO.fov) / 2) * d
      mira.addScaledVector(der, dx * tg * ASPECTO).addScaledVector(arr, dy * tg)
      d = buscar()
    }
    d *= extra.dist || 1
    const pos = mira.clone().addScaledVector(dir, d)
    if (angulo === 'bajo') pos.y = Math.max(0.18, Math.min(pos.y, caja.min.y + 0.25))
    pos.y = Math.max(0.15, pos.y)
    pos.z = Math.max(PARED + 1.2, pos.z)
    return { pos: pos.toArray(), mira: mira.toArray(), foco: [c.x, c.y, c.z], d }
  }

  // ---- por momento: qué se mira, dónde van los textos y las claves de la cámara
  const claves = { pos: [], mira: [], foco: [], ap: [] }
  const seguir = []
  const apertura = (Number(D.desenfoque ?? 0.6) || 0) * 0.08
  let ultimoPlano = 'medio', ultimoAngulo = 'frente'
  L.momentos.forEach((m, i) => {
    const cam = m.datos.camara || {}
    const ids = new Set(lista(cam.mira).filter((id) => objetos.has(id)))
    if (!ids.size) for (const a of lista(m.datos.hace)) { if (objetos.has(a?.quien)) ids.add(a.quien); if (typeof a?.a === 'string' && objetos.has(a.a)) ids.add(a.a) }
    const tmed = Math.min(m.t1, m.t0 + Math.max(0.6, (m.t1 - m.t0) * 0.6))
    const ultimo = i === L.momentos.length - 1
    const plano = cam.plano || (ultimo && !m.datos.camara ? 'general' : ids.size ? (m.datos.camara ? ultimoPlano : 'medio') : 'general')
    // lo que se mira, en todo el momento (lo que entra o viaja también cuenta)
    const muestras = [m.t0 + 0.2, (m.t0 + m.t1) / 2, tmed, m.t1 - 0.05].filter((x) => x >= m.t0 && x <= m.t1)
    let foco = new THREE.Box3()
    for (const ts of muestras) foco.union(plano === 'todo' ? cajaDe(todos(), ts) : plano === 'general' || !ids.size ? cajaDe([...new Set([...visiblesEn(ts), ...ids])], ts) : cajaDe([...ids], ts))
    if (foco.isEmpty()) foco = cajaDe(todos(), m.t1)
    if (foco.isEmpty()) foco = new THREE.Box3(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 1.5, 1))
    let angulo = cam.angulo || (m.datos.camara && cam.angulo ? ultimoAngulo : 'frente')
    // en vertical, lo largo (un tiburón, una fila de cosas) se ve de tres cuartos: así llena más el cuadro y tiene volumen
    const sf = foco.getSize(new THREE.Vector3())
    if (!cam.angulo && ASPECTO < 1 && sf.x > sf.y * 1.5 && plano !== 'todo') angulo = [m.n % 2 ? 26 : -26, 15]
    ultimoPlano = plano; ultimoAngulo = angulo

    // los textos de este momento: cerca de lo que se mira, de cara a la cámara
    const caja = foco.clone()
    for (const x of textos.filter((x) => x.momento === m.n)) {
      const c = foco.getCenter(new THREE.Vector3()), s = foco.getSize(new THREE.Vector3())
      const donde = x.donde || CONF.texto?.donde || 'arriba'
      // sin tamaño pedido, la palabra va tan ancha como lo que acompaña (más en vertical, donde sobra alto)
      if (x.tamPedido == null && x.escala === 1) {
        const k = U.limitar((s.x * (ASPECTO < 1 ? 0.95 : 0.7)) / Math.max(0.1, x.tam.x), 0.7, 2.2)
        x.escala = k
        x.tam = x.tam.clone().multiplyScalar(k)
      }
      let p
      if (donde === 'pared') p = [c.x, Math.max(2.35, Math.min(4.5, foco.max.y + 0.5)), PARED + 0.06]
      else if (donde === 'izquierda') p = [foco.min.x - x.tam.x / 2 - 0.25, foco.min.y + s.y * 0.35, c.z]
      else if (donde === 'derecha') p = [foco.max.x + x.tam.x / 2 + 0.25, foco.min.y + s.y * 0.35, c.z]
      else if (donde === 'abajo') p = [c.x, 0, foco.max.z + 0.45]
      else if (donde === 'centro') p = [c.x, foco.min.y + s.y * 0.3, foco.max.z + 0.3]
      else p = [c.x, foco.max.y + 0.2, Math.min(c.z, foco.min.z + s.z * 0.3) - 0.1]
      if (Array.isArray(x.en)) p = v3(x.en)
      x.pos = p
      caja.expandByPoint(new THREE.Vector3(p[0] - x.tam.x / 2, p[1], p[2])).expandByPoint(new THREE.Vector3(p[0] + x.tam.x / 2, p[1] + x.tam.y, p[2]))
    }
    for (const x of textos) if (x.pos && x.momento < m.n && x.t1 > m.t0 + 0.3 && plano !== 'detalle') caja.expandByPoint(new THREE.Vector3(x.pos[0] - x.tam.x / 2, x.pos[1], x.pos[2])).expandByPoint(new THREE.Vector3(x.pos[0] + x.tam.x / 2, x.pos[1] + x.tam.y, x.pos[2]))
    const mov = cam.mov || cam.movimiento || (plano === 'general' || plano === 'todo' ? 'quieta' : 'acerca')
    const A = encuadre(caja, plano, angulo, { yaw: Number(cam.giro || 0), pitch: Number(cam.inclina || 0) })
    const B = encuadre(caja, plano, angulo, {
      yaw: Number(cam.giro || 0) + (mov === 'rodea' ? 22 : mov === 'rodea-izquierda' ? -22 : 0),
      pitch: Number(cam.inclina || 0) + (mov === 'sube' ? 14 : mov === 'baja' ? -8 : 0),
      // acercarse es apretar el aire, no meterse: lo que se mira sigue entero en el cuadro
      aire: mov === 'acerca' ? 0.86 : mov === 'aleja' ? 1.25 : 1,
    })
    for (const x of textos.filter((x) => x.momento === m.n)) x.giro = (x.donde || CONF.texto?.donde) === 'pared' ? 0 : Math.atan2(A.pos[0] - x.pos[0], A.pos[2] - x.pos[2]) * 0.85
    const llega = i === 0 ? 0 : Math.max(claves.pos[claves.pos.length - 1][0] + 0.2, m.t0 - 0.1)
    const dura = m.t1 - m.t0, sale = Math.max(llega + 0.25, m.t1 - Math.min(0.75, dura * 0.45))
    if (i === 0 && m.t0 > 0) { claves.pos.push([0, A.pos]); claves.mira.push([0, A.mira]) }
    claves.pos.push([Math.max(llega, i === 0 ? m.t0 : 0), A.pos], [sale, B.pos])
    claves.mira.push([Math.max(llega, i === 0 ? m.t0 : 0), A.mira], [sale, B.mira])
    claves.foco.push([llega, A.foco])
    claves.ap.push([llega, apertura * Math.min(1.4, Math.max(0.6, A.d / 6))])
    if (mov === 'sigue' && ids.size) seguir.push({ t0: m.t0, t1: m.t1, id: [...ids][0], off: [A.pos[0] - A.mira[0], A.pos[1] - A.mira[1], A.pos[2] - A.mira[2]] })
  })
  if (!claves.pos.length) {
    const A = encuadre(cajaDe(todos(), DURACION), 'general', 'frente')
    claves.pos.push([0, A.pos]); claves.mira.push([0, A.mira]); claves.foco.push([0, A.foco]); claves.ap.push([0, apertura])
  }
  // sin claves repetidas en el mismo segundo (el camino necesita tiempos que suben)
  const limpiar = (c) => c.filter((k, i) => i === 0 || k[0] > c[i - 1][0] + 1e-3)
  // la cámara llega suave a cada encuadre y no se pasa de él (una curva que no frena se acercaría de más y cortaría)
  const camPos = U.pista(limpiar(claves.pos)), camMira = U.pista(limpiar(claves.mira))
  const camFoco = U.pista(limpiar(claves.foco)), camAp = U.pista(limpiar(claves.ap))

  // ---- la luz: un foco grande que se puede dirigir, el relleno del cielo y la luz de toda la cúpula
  const total = cajaDe(todos(), DURACION)
  const centro = total.isEmpty() ? new THREE.Vector3(0, 0.6, 0) : total.getCenter(new THREE.Vector3())
  const escala = total.isEmpty() ? 1 : Math.max(1, total.getSize(new THREE.Vector3()).length() / 3)
  const LUCES = {
    estudio: { desde: 'izquierda', color: CONF.luzColor || '#fff0dc', fuerza: 1, dureza: 0.15, relleno: 0.55, cielo: '#fff6e8', suelo: '#6b5330' },
    suave: { desde: 'frente', color: '#fff6ea', fuerza: 0.8, dureza: 0, relleno: 0.85, cielo: '#fffaf2', suelo: '#8a7350' },
    lateral: { desde: 'izquierda', alto: 0.35, color: '#fff2e0', fuerza: 1.1, dureza: 0.3, relleno: 0.3, cielo: '#f2eadc', suelo: '#4a3a24' },
    contraluz: { desde: 'atras', color: '#ffe1b0', fuerza: 1.25, dureza: 0.2, relleno: 0.42, cielo: '#e8dccb', suelo: '#4d3a26' },
    atardecer: { desde: 'derecha', alto: 0.3, color: '#ffb36b', fuerza: 1.15, dureza: 0.2, relleno: 0.38, cielo: '#e9a3a8', suelo: '#5b3a2c' },
    noche: { desde: 'derecha', color: '#a9c4ff', fuerza: 0.55, dureza: 0.25, relleno: 0.2, cielo: '#40507a', suelo: '#151a2a' },
    dramatica: { desde: 'arriba', color: '#fff3e0', fuerza: 1.3, dureza: 0.45, relleno: 0.2, cielo: '#5a5248', suelo: '#1a1612', angulo: 0.5 },
    misterio: { desde: 'abajo', color: '#9fe0c8', fuerza: 0.9, dureza: 0.4, relleno: 0.15, cielo: '#2c3b44', suelo: '#0f1416' },
  }
  const DESDE = { izquierda: [-7, 10, 9], derecha: [7, 10, 9], arriba: [0.4, 12, 1.5], frente: [0.5, 7, 11], atras: [1.5, 5.5, -2.6], abajo: [0, 0.35, 7.5] }
  const leerLuz = (l) => {
    const base = LUCES[(typeof l === 'string' ? l : l?.tipo) || 'estudio'] || LUCES.estudio
    const o = typeof l === 'object' && l ? { ...base, ...l } : { ...base }
    let d = Array.isArray(o.desde) ? v3(o.desde) : [...(DESDE[o.desde] || DESDE.izquierda)]
    if (o.alto != null && !Array.isArray(o.desde)) d[1] = U.mezcla(1.2, d[1], Number(o.alto))
    if (o.desde === 'atras') d = [d[0], d[1], PARED + 0.9 - centro.z]
    const col = new THREE.Color(o.color)
    return { d: d.map((x, i) => x * (i === 1 && o.desde === 'abajo' ? 1 : escala)), col: [col.r, col.g, col.b], pot: 1300 * Number(o.fuerza ?? 1) * escala * escala, suave: U.mezcla(2.2, 0.15, U.limitar(Number(o.dureza ?? 0.15))) * escala, relleno: Number(o.relleno ?? 0.5), angulo: Number(o.angulo ?? 0.62), cielo: new THREE.Color(o.cielo).toArray(), suelo: new THREE.Color(o.suelo).toArray() }
  }
  const luz0 = leerLuz(D.luz)
  E.entorno({ arriba: '#f7f1e6', horizonte: '#d9c9a8', abajo: '#6b5330', intensidad: 0.22, paneles: [{ pos: [-9, 11, 10], tam: [14, 10], color: '#fff2df', potencia: 2.2 }] })
  const lampara = E.foco({ desde: luz0.d.map((x, i) => x + centro.toArray()[i]), hacia: centro.toArray(), color: '#fff', potencia: luz0.pot, angulo: luz0.angulo, penumbra: 1, suave: luz0.suave, cerca: 1, lejos: 60 * escala, sesgo: -0.0003 })
  const hemi = new THREE.HemisphereLight('#fff', '#000', 1)
  scene.add(hemi)
  const cielo = E.cielo({ color: '#fff6e8', potencia: 0.7, cubre: 8 * escala, centro: [centro.x, 1.5, centro.z], abierto: 0.85 })
  // las claves de la luz y del fondo: cada momento que las cambia, con medio segundo de paso
  const clL = [[0, luz0]], clF = [[0, new THREE.Color(D.fondo || '#e7ad3f').toArray()]]
  for (const m of L.momentos) {
    if (m.datos.luz) { const prev = clL[clL.length - 1][1]; clL.push([m.t0, prev], [m.t0 + Number(m.datos.luz?.paso ?? 0.6), leerLuz(m.datos.luz)]) }
    if (m.datos.fondo) { const prev = clF[clF.length - 1][1]; clF.push([m.t0, prev], [m.t0 + 0.6, new THREE.Color(m.datos.fondo).toArray()]) }
  }
  const mezclaLuz = (t) => {
    let i = 0
    while (i + 1 < clL.length && clL[i + 1][0] <= t) i++
    const [ta, a] = clL[i], sig = clL[i + 1]
    if (!sig) return a
    const k = U.curva.entraSale(U.limitar((t - ta) / Math.max(1e-3, sig[0] - ta))), b = sig[1], mz = (x, y) => (Array.isArray(x) ? x.map((v, j) => U.mezcla(v, y[j], k)) : U.mezcla(x, y, k))
    return { d: mz(a.d, b.d), col: mz(a.col, b.col), pot: mz(a.pot, b.pot), suave: mz(a.suave, b.suave), relleno: mz(a.relleno, b.relleno), angulo: mz(a.angulo, b.angulo), cielo: mz(a.cielo, b.cielo), suelo: mz(a.suelo, b.suelo) }
  }
  const fondoEn = U.pista(clF.map(([t, c]) => [t, c, 'lineal']))

  // para revisar a mano en el navegador: window.__director
  globalThis.__director = {
    L, claves, camPos, camMira, objetos, avisos,
    /** El director de arte: cuánto del cuadro ocupa cada cosa que se ve y cuánto queda fuera (en el cuadro dibujado). */
    medir() {
      const r = []
      for (const o of objetos.values()) {
        if (!o.grupo.visible) continue
        // la caja de una malla con huesos se queda en la pose en que se midió
        if (o.tipo === 'propio') o.grupo.traverse((h) => { if (h.isSkinnedMesh) h.computeBoundingBox() })
        const b = new THREE.Box3().setFromObject(o.grupo)
        if (b.isEmpty()) continue
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
        for (const p of esquinas(b)) { const q = p.project(E.camera); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y) }
        const total = Math.max(1e-6, (x1 - x0) * (y1 - y0)), dentro = Math.max(0, Math.min(1, x1) - Math.max(-1, x0)) * Math.max(0, Math.min(1, y1) - Math.max(-1, y0))
        r.push({ id: o.id, area: dentro / 4, fuera: 1 - dentro / total })
      }
      return r
    },
  }

  // ---- cada cuadro
  const color = new THREE.Color()
  E.alActualizar((t) => {
    const tp = pose(t)
    for (const o of objetos.values()) {
      const s = estado(o, tp)
      o.grupo.visible = s.vis
      if (!s.vis) continue
      o.grupo.position.set(...s.pos)
      o.grupo.rotation.set(s.gx, o.tipo === 'personaje' ? 0 : s.gy, s.gz)
      o.grupo.scale.set(s.esc * s.sx, s.esc * s.sy, s.esc * s.sz)
      if (o.ondula) ondular(o, tp, s.nadando)
      // se arma pieza a pieza: cada parte se pega en su pose, aplastándose
      if (s.arma || o.armado) {
        const n = o.piezas.length
        o.piezas.forEach((m, i) => {
          const ti = s.arma ? s.arma.t0 + ((s.arma.t1 - s.arma.t0) * i) / Math.max(1, n) : -1
          m.visible = !s.arma || tp >= ti
          const [w, h] = s.arma ? aplastado(tp - ti) : [1, 1]
          m.scale.set(m.userData.esc0.x * w, m.userData.esc0.y * h, m.userData.esc0.z * w)
        })
        o.armado = Boolean(s.arma)
      }
      if (s.color) for (const mm of o.mallas) mm.m.material.color.copy(s.color.de ? color.set(s.color.de) : mm.color).lerp(new THREE.Color(s.color.a), s.color.k)
      if (o.tipo === 'personaje') { o.grupo.position.set(0, s.pos[1] - o.base[1], 0); o.P.animar(tp, o.accP) }
      if (o.capas) o.modelo.M.animar(o.modelo.m, tp, { capas: o.capas(tp) })
      else if (o.modelo?.M.animar) o.modelo.M.animar(o.modelo.m, tp, o.def.estado || {})
      if (o.libre?.M.animar) o.libre.M.animar(o.libre.m, tp, t)
    }
    for (const x of textos) {
      const vis = tp >= x.t0 && tp < x.t1 + 0.3
      x.g.visible = vis && Boolean(x.pos)
      if (!x.g.visible) continue
      const [w, h] = aplastado(tp - x.t0), sale = tp > x.t1 ? Math.max(0.001, 1 - (tp - x.t1) / 0.3) : 1
      x.g.position.set(...x.pos)
      x.g.rotation.set(0, x.giro || 0, POSES ? (U.hash(x.semilla, Math.round(tp * POSES)) - 0.5) * 0.06 * U.limitar(1 - (tp - x.t0) * 2) : 0)
      x.g.scale.set(w * sale * x.escala, w * sale * x.escala, h * sale * x.escala)
    }
    const l = mezclaLuz(tp)
    lampara.position.set(centro.x + l.d[0], centro.y + l.d[1], centro.z + l.d[2])
    lampara.target.position.copy(centro)
    lampara.color.setRGB(...l.col)
    lampara.intensity = l.pot * (POSES ? 1 + (U.hash(3, Math.round(tp * POSES)) - 0.5) * 0.024 : 1)
    lampara.angle = l.angulo
    hemi.color.setRGB(...l.cielo)
    hemi.groundColor.setRGB(...l.suelo)
    hemi.intensity = l.relleno * 1.1
    cielo.intensity = 0.25 + l.relleno * 0.8
    if (solPropio) {
      // lo mismo que daría el foco en la acción, pero parejo hasta el fondo
      const largo = Math.hypot(...l.d)
      solPropio.position.copy(lampara.position).sub(centro).setLength(40).add(centro)
      solPropio.target.position.copy(centro)
      solPropio.color.copy(lampara.color)
      solPropio.intensity = lampara.intensity / (largo * largo)
      lampara.intensity = 0
      scene.background.setRGB(...fondoEn(tp))
    } else if (pintarSet) pintarSet(color.setRGB(...fondoEn(tp)))
    else set.ponerColor(color.setRGB(...fondoEn(tp)))
    for (const d of decorado) {
      if (d.vida === 'mece') d.g.rotation.z = Math.sin(tp * 1.1 + d.semilla) * 0.08
      else if (d.vida === 'flota') d.g.position.y = d.y0 + Math.sin(tp * 0.8 + d.semilla) * 0.08
    }
    for (const b of burbujas) {
      const k = (tp * b.vel + b.fase) % 1
      b.m.position.set(b.x + Math.sin(tp * 2 + b.fase * 9) * 0.05, k * 3.6, b.z)
      b.m.scale.setScalar(b.tam * (0.6 + k * 0.6) * U.limitar((1 - k) * 8))
    }
    const seg = seguir.find((s) => t >= s.t0 && t < s.t1)
    if (seg) {
      const o = objetos.get(seg.id), s = estado(o, tp), m = [s.pos[0], s.pos[1] + o.tam.y * 0.5, s.pos[2]]
      E.camara([m[0] + seg.off[0], m[1] + seg.off[1], m[2] + seg.off[2]], m)
      E.enfoque(m, camAp(t))
    } else {
      E.camara(camPos(t), camMira(t))
      E.enfoque(camFoco(t), camAp(t))
    }
    // la niebla (el agua, el aire) empieza un poco detrás de lo que se mira: eso queda nítido y lo lejano se pierde
    if (scene.fog) {
      const d = E.camera.position.distanceTo(new THREE.Vector3(...(seg ? E.camera.position.toArray() : camMira(t))))
      const k = Number(AMB?.niebla?.fuerza ?? 1)
      scene.fog.near = Math.max(2, d * 1.05) / k
      scene.fog.far = Math.max(8, d * 3.2) / k
    }
  })
}
