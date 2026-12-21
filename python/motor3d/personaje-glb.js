// Un personaje propio del usuario (un .glb con su esqueleto y sus animaciones) con el formato de la biblioteca de modelos:
// `crear` y `animar`. Obsicut copia este archivo como modelo.js junto al personaje cuando el usuario lo trae; lo usan el
// director (objeto "modelo": "<id>") y cualquier composición de Three.js.
//
// Los archivos van al lado y con el mismo nombre: modelo.js → modelo.glb, y las animaciones que vengan aparte (como las de
// Mixamo), modelo.1.glb, modelo.2.glb… Todo sale del segundo t: nada se acumula, se puede dibujar cualquier cuadro suelto.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'

/** Cuántos archivos de animaciones van aparte (lo escribe Obsicut al traerlo). */
const APARTE = 0
/** Cómo se llama cada animación, en orden (lo escribe Obsicut: las de Mixamo vienen todas con el mismo nombre). */
const NOMBRES = []
/** Grados que hay que girarlo para que mire a la cámara (lo escribe Obsicut si el usuario lo dice). */
const FRENTE = 0

const base = import.meta.url.replace(/\.js(\?.*)?$/, '')
const cargador = new GLTFLoader()
const gltf = await cargador.loadAsync(`${base}.glb`)
// las que no duran nada no cuentan (Obsicut tampoco las nombra)
const sirve = (c) => c.duration > 0
const clips = gltf.animations.filter(sirve)
for (let i = 1; i <= APARTE; i++) clips.push(...(await cargador.loadAsync(`${base}.${i}.glb`)).animations.filter(sirve))

/** El id de una animación: «Saludar.001» → «saludar-001». */
const idDe = (s) => String(s || '').replace(/^.*\|/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
// el tobillo se mueve distinto que la planta: la punta es la que dice cuánto avanza mientras pisa
const ES_PIE = new Set(['pie', 'foot', 'feet', 'ankle', 'tobillo', 'toe', 'toes', 'punta', 'ball'])
const palabras = (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/)

/**
 * `opciones.accion`: la que repite si nadie le dice otra cosa (en composiciones sin director).
 * El personaje: un grupo con los pies en el suelo, centrado, de alto 1 y mirando a +z. En `userData.acciones` quedan sus
 * animaciones: { id: { duracion, avance } }; `avance` es lo que camina en una vuelta, contado en altos del personaje.
 */
export function crear(THREE, opciones = {}) {
  const grupo = new THREE.Group(), centro = new THREE.Group(), figura = clone(gltf.scene)
  grupo.add(centro)
  centro.add(figura)
  centro.rotation.y = (FRENTE * Math.PI) / 180
  figura.traverse((h) => {
    if (h.isLight || h.isCamera) h.visible = false
    if (!h.isMesh) return
    h.frustumCulled = false // su caja es la de la pose quieta: al moverse desaparecería
    const unlit = [h.material].flat().some((m) => m?.isMeshBasicMaterial)
    h.castShadow = h.receiveShadow = !unlit // un contorno dibujado no da sombra
    h.material = Array.isArray(h.material) ? h.material.map((m) => m.clone()) : h.material.clone()
  })
  const mezclador = new THREE.AnimationMixer(figura), acciones = {}
  const usados = new Set()
  clips.forEach((clip, i) => {
    let id = NOMBRES[i] || idDe(clip.name) || `animacion-${i + 1}`
    if (usados.has(id)) { let n = 2; while (usados.has(`${id}-${n}`)) n++; id = `${id}-${n}` }
    usados.add(id)
    const a = mezclador.clipAction(clip)
    a.setLoop(THREE.LoopOnce, 1)
    a.clampWhenFinished = true
    acciones[id] = { a, duracion: clip.duration, avance: 0, deriva: null }
  })
  const D = { mezclador, acciones, centro, figura, orden: Object.keys(acciones), accion: idDe(opciones.accion) }

  // la medida: de alto 1, con la pose con que arranca
  const reposo = D.orden[0]
  poner(D, reposo ? [{ accion: reposo, t: 0, peso: 1 }] : [])
  figura.updateMatrixWorld(true)
  const caja = new THREE.Box3()
  const p = new THREE.Vector3()
  const medirCaja = () => {
    caja.makeEmpty()
    figura.updateMatrixWorld(true)
    figura.traverse((h) => {
      if (!h.isMesh) return
      const pos = h.geometry.attributes.position, paso = Math.max(1, Math.floor(pos.count / 1500))
      for (let i = 0; i < pos.count; i += paso) { h.getVertexPosition(i, p); caja.expandByPoint(p.applyMatrix4(h.matrixWorld)) }
    })
    return caja
  }
  // el alto se toma de pie: la más alta de las poses de arranque (una que empieza acostada no sirve de medida)
  let alto = 0
  for (const id of D.orden.length ? D.orden : [null]) {
    poner(D, id ? [{ accion: id, t: 0, peso: 1 }] : [])
    const c = medirCaja(), h = c.max.y - c.min.y
    if (h > alto * 1.001) { alto = h; D.depie = id; D.suelo = c.min.y; D.medio = c.getCenter(new THREE.Vector3()); D.ancho = c.getSize(new THREE.Vector3()) }
  }
  alto = Math.max(1e-4, alto)
  D.sitio = [-D.medio.x, -D.suelo, -D.medio.z]
  figura.position.set(...D.sitio)
  centro.scale.setScalar(1 / alto)
  // lo que ocupa de pie, con el alto en 1 (la caja de una malla con huesos no sirve: es la de su pose de fábrica)
  grupo.userData.tam = D.ancho.divideScalar(alto)

  // cuánto avanza cada animación: si el personaje se desplaza de verdad se lo quitamos (lo mueve la escena); si camina en el
  // sitio, el paso es lo rápido que el pie que pisa va hacia atrás
  const pies = [], huesos = []
  figura.traverse((h) => { if (h.isBone) { huesos.push(h); if (palabras(h.name).some((w) => ES_PIE.has(w))) pies.push(h) } })
  const raiz = huesos[0]
  const enCentro = (h) => centro.worldToLocal(h.getWorldPosition(new THREE.Vector3()))
  grupo.updateMatrixWorld(true)
  for (const id of D.orden) {
    const c = acciones[id]
    if (!raiz) continue
    const cadera = D.cadera ?? (D.cadera = huesos.find((h) => /hip|pelvis|cadera/i.test(h.name)) || raiz)
    const en = (u) => { poner(D, [{ accion: id, t: c.duracion * u, peso: 1 }]); grupo.updateMatrixWorld(true) }
    en(0)
    const a = enCentro(cadera)
    en(1)
    const b = enCentro(cadera), dx = (b.x - a.x) / alto, dz = (b.z - a.z) / alto
    if (Math.hypot(dx, dz) > 0.15) {
      c.avance = Math.hypot(dx, dz)
      if (/walk|run|camin|corr|jog|sprint/.test(id)) { c.deriva = [b.x - a.x, b.z - a.z]; continue }
    }
    if (!pies.length) { c.avance ||= 0.9; continue }
    const N = 24, donde = []
    for (let k = 0; k <= N; k++) { en(k / N); donde.push(pies.map((h) => enCentro(h).divideScalar(alto))) }
    const pisa = []
    pies.forEach((_, j) => {
      const bajo = Math.min(...donde.map((p) => p[j].y))
      for (let k = 0; k < N; k++) {
        const a = donde[k][j], b = donde[k + 1][j]
        if (a.y < bajo + 0.008 && b.y < bajo + 0.008 && a.z - b.z > 0.002) pisa.push((a.z - b.z) * N)
      }
    })
    pisa.sort((x, y) => x - y)
    c.avance = Math.max(0.1, pisa.length ? pisa[Math.floor(pisa.length / 2)] : 0.9)
  }
  grupo.userData.personaje = D
  grupo.userData.acciones = Object.fromEntries(D.orden.map((id) => [id, { duracion: acciones[id].duracion, avance: acciones[id].avance }]))
  animar(grupo, 0, {})
  return grupo
}

/** Deja el esqueleto en la mezcla de animaciones pedida: [{ accion, t, peso }]. */
function poner(D, capas) {
  const { mezclador, acciones, figura } = D
  mezclador.stopAllAction()
  let dx = 0, dz = 0
  const juntas = new Map()
  for (const c of capas) {
    const x = acciones[c.accion]
    if (!x || !(c.peso > 0)) continue
    // la misma animación en dos momentos no se puede mezclar consigo misma: manda la que más pesa
    if (!juntas.has(c.accion) || juntas.get(c.accion).peso < c.peso) juntas.set(c.accion, c)
  }
  for (const c of juntas.values()) {
    const x = acciones[c.accion]
    x.a.reset().play()
    x.a.time = Math.max(0, Math.min(x.duracion, c.t))
    x.a.setEffectiveWeight(c.peso)
    if (x.deriva) { const u = x.a.time / x.duracion; dx -= x.deriva[0] * u * c.peso; dz -= x.deriva[1] * u * c.peso }
  }
  mezclador.update(0)
  if (D.sitio) figura.position.set(D.sitio[0] + dx, D.sitio[1], D.sitio[2] + dz)
}

/**
 * Cómo está en el segundo t. `estado`: { capas: [{ accion, t, peso }] } para mezclar (lo usa el director) o { accion } para
 * repetir una; sin nada, de pie.
 */
export function animar(grupo, t, estado = {}) {
  const D = grupo.userData.personaje
  if (!D) return
  if (Array.isArray(estado.capas)) return poner(D, estado.capas)
  const id = estado.accion ? idDe(estado.accion) : D.accion, x = D.acciones[id]
  if (x) poner(D, [{ accion: id, t: t % x.duracion, peso: 1 }])
  else poner(D, D.depie ? [{ accion: D.depie, t: 0, peso: 1 }] : [])
}
