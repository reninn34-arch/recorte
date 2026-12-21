// Lo que corre en el navegador: prueba un modelo (lo mira por todos lados y lo pasa a .glb) o dibuja un video cuadro a cuadro.
// Lo abre hacer.mjs; `window.pedido` dice qué hacer.
import * as THREE from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import * as T from 'taller'

const P = window.pedido
const enviar = async (ruta, cuerpo) => { const r = await fetch(ruta, { method: 'POST', body: cuerpo }); if (!r.ok) throw new Error(await r.text()) }
const aviso = (pct, texto) => window.avanzar?.(pct, texto)
const jpg = (c, calidad = 0.92) => new Promise((r) => c.toBlob(r, 'image/jpeg', calidad))
const lienzo = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }

function motor(ancho, alto, transparente = false) {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: transparente, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
  r.setPixelRatio(1)
  r.setSize(ancho, alto, false)
  r.shadowMap.enabled = true
  r.shadowMap.type = THREE.PCFSoftShadowMap
  r.toneMapping = THREE.NeutralToneMapping
  const p = new THREE.PMREMGenerator(r)
  r.reflejos = p.fromScene(new RoomEnvironment(), 0.04).texture
  p.dispose()
  return r
}
/** Una escena con reflejos suaves: lo metálico y lo brillante se ven bien sin más. */
function escenaNueva(r) {
  const e = new THREE.Scene()
  e.environment = r.reflejos
  e.environmentIntensity = 0.35
  return e
}
/** La caja de lo que se ve, con los huesos como estén. */
function cajaDe(o) {
  const caja = new THREE.Box3(), p = new THREE.Vector3(), m = new THREE.Matrix4()
  o.updateMatrixWorld(true)
  o.traverseVisible((h) => {
    const pos = h.geometry?.attributes.position
    if (!pos) return
    if (h.isInstancedMesh) {
      h.geometry.computeBoundingBox()
      for (let i = 0; i < h.count; i++) { h.getMatrixAt(i, m); caja.union(h.geometry.boundingBox.clone().applyMatrix4(m.premultiply(h.matrixWorld))) }
      return
    }
    const paso = Math.max(1, Math.floor(pos.count / 2000))
    for (let i = 0; i < pos.count; i += paso) { h.isMesh ? h.getVertexPosition(i, p) : p.fromBufferAttribute(pos, i); caja.expandByPoint(p.applyMatrix4(h.matrixWorld)) }
  })
  return caja
}

/** Varias imágenes en una, cada una con su nombre. */
function hojaDe(fotos, ancho, alto = ancho) {
  const n = fotos.length, col = Math.min(n, alto > ancho ? Math.min(6, Math.ceil(Math.sqrt(n * 1.9))) : n <= 5 ? Math.min(n, 3) : Math.ceil(Math.sqrt(n * 1.2)))
  const w = Math.min(ancho, Math.floor(1800 / col)), h = Math.round((w * alto) / ancho), c = lienzo(col * (w + 4), Math.ceil(n / col) * (h + 4)), g = c.getContext('2d')
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, c.width, c.height)
  fotos.forEach(([nombre, f], i) => {
    const x = (i % col) * (w + 4), y = Math.floor(i / col) * (h + 4)
    g.drawImage(f, x, y, w, h)
    g.font = '600 15px "Segoe UI", Arial, sans-serif'
    const l = g.measureText(nombre).width
    g.fillStyle = 'rgba(0,0,0,.62)'
    g.fillRect(x, y, l + 14, 24)
    g.fillStyle = '#fff'
    g.fillText(nombre, x + 7, y + 17)
  })
  return c
}

// ------------------------------------------------------------------------------------------------ un modelo
async function hacerModelo(M) {
  const hacer = M.crear ?? M.default
  if (typeof hacer !== 'function') throw new Error('el código tiene que devolver el modelo (return …) o exportar crear()')
  T.cielo.color = null
  let o = await hacer(THREE, {})
  o = o?.esq ?? o?.objeto ?? o
  if (Array.isArray(o)) o = T.unir(o)
  if (!o?.isObject3D) throw new Error('falta devolver el modelo: termina con "return" y el objeto (un grupo, un esqueleto o lo que da muneco())')
  aviso(0.35, 'mirándolo')
  const lugar = P.tipo === 'escenario', raiz = new THREE.Group()
  raiz.add(o)
  const caja = cajaDe(raiz)
  if (caja.isEmpty()) throw new Error('no hay nada que dibujar: lo que devuelves no tiene ninguna malla')
  const tam = caja.getSize(new THREE.Vector3()), centro = caja.getCenter(new THREE.Vector3()), clips = o.animations ?? []
  let caras = 0
  const avisos = new Set()
  raiz.traverse((h) => {
    if (h.isMesh) caras += ((h.geometry.index?.count ?? h.geometry.attributes.position.count) / 3) * (h.isInstancedMesh ? h.count : 1)
    if ([h.material].flat().some((m) => m?.isShaderMaterial)) avisos.add('Un material con shader propio no cabe en un .glb: en la biblioteca se verá liso. Para conservarlo, usa este código como pieza de un video.')
    if (h.isSprite) avisos.add('Los sprites no caben en un .glb: en la biblioteca no salen. Para conservarlos, usa este código como pieza de un video.')
  })
  // las vistas
  const lado = P.lado ?? 420, r = motor(lado, lado), escena = escenaNueva(r), camara = new THREE.PerspectiveCamera(32, 1, 0.01, 4000)
  const fondo = lugar ? T.cielo.color ?? '#cfe4f5' : '#dfe5ec', mayor = Math.max(tam.x, tam.y, tam.z)
  escena.add(raiz)
  T.luces(escena, { cielo: fondo, cubre: lugar ? Math.min(60, mayor * 0.7) : mayor * 1.4 })
  let persona = null
  if (lugar) {
    persona = T.actor(T.muneco({ animar: ['quieto'] })).objeto
    escena.add(persona)
  } else {
    const piso = new THREE.Mesh(new THREE.CircleGeometry(mayor * 6, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: fondo, roughness: 1 }))
    piso.position.y = caja.min.y - mayor * 0.001
    piso.receiveShadow = true
    escena.add(piso)
  }
  const fotos = []
  const foto = (nombre) => {
    r.render(escena, camara)
    const c = lienzo(lado, lado)
    c.getContext('2d').drawImage(r.domElement, 0, 0)
    fotos.push([nombre, c])
  }
  const mirar = (desde, hacia) => { camara.position.set(...desde); camara.lookAt(...hacia) }
  const alrededor = (grados, sube = 0.18, radio = tam.length() / 2, c = centro) => {
    const d = (radio / Math.sin((camara.fov / 2) * (Math.PI / 180))) * 1.02, a = (grados * Math.PI) / 180
    mirar([c.x + Math.sin(a) * d * Math.cos(sube), c.y + Math.sin(sube) * d, c.z + Math.cos(a) * d * Math.cos(sube)], c.toArray())
  }
  if (lugar) {
    camara.fov = 45
    camara.updateProjectionMatrix()
    for (const [n, d, h] of [['de frente', [0, 1.7, 7.5], [0, 1.2, 0]], ['cerca', [0.6, 1.5, 3.6], [0, 1.1, 0]], ['desde la izquierda', [-5.5, 2.2, 5], [0, 1, -1]], ['desde la derecha', [5.5, 2.2, 5], [0, 1, -1]]]) { mirar(d, h); foto(n) }
    persona.visible = false
    alrededor(25, 0.75)
    foto('todo, desde arriba')
  } else for (const [n, g, s] of [['tres cuartos', 35, 0.18], ['de frente', 0, 0.08], ['de lado', 90, 0.08], ['por detrás', 180, 0.18], ['desde arriba', 35, 0.95]]) { alrededor(g, s); foto(n) }
  // lo que hace: cada animación en dos momentos
  const mezclador = new THREE.AnimationMixer(o)
  for (const clip of clips) {
    mezclador.stopAllAction()
    const a = mezclador.clipAction(clip)
    a.setLoop(THREE.LoopOnce, 1)
    a.clampWhenFinished = true
    a.reset().play()
    for (const k of [0.3, clip.suyo?.repite === false ? 1 : 0.75]) {
      a.time = clip.duration * k
      mezclador.update(0)
      if (!lugar) { const c = cajaDe(raiz), s = c.getSize(new THREE.Vector3()); alrededor(35, 0.15, Math.max(s.length(), tam.length()) / 2, c.getCenter(new THREE.Vector3())) }
      foto(`${clip.name} ${Math.round(k * 100)} %`)
    }
  }
  mezclador.stopAllAction()
  await enviar('/vista', await jpg(fotos[0][1]))
  await enviar('/hoja', await jpg(hojaDe(fotos, lado), 0.85))
  if (P.guardar) {
    aviso(0.8, 'pasándolo a .glb')
    const sale = new THREE.Scene(), hechos = new Map()
    sale.add(raiz)
    // glTF guarda materiales estándar o sin luces
    const pasar = (m) => {
      if (m.isMeshStandardMaterial || m.isMeshBasicMaterial) return m
      if (!hechos.has(m)) hechos.set(m, new THREE.MeshStandardMaterial({ name: m.name, color: m.color ?? '#cccccc', map: m.map ?? null, roughness: 0.75, transparent: m.transparent, opacity: m.opacity, side: m.side, vertexColors: m.vertexColors, emissive: m.emissive ?? '#000000' }))
      return hechos.get(m)
    }
    raiz.traverse((h) => { if (h.isMesh) h.material = Array.isArray(h.material) ? h.material.map(pasar) : pasar(h.material) })
    sale.updateMatrixWorld(true)
    await enviar('/glb', await new GLTFExporter().parseAsync(sale, { binary: true, onlyVisible: true, animations: clips, maxTextureSize: 4096 }))
  }
  if (!lugar && Math.abs(caja.min.y) > 0.03 * tam.y) avisos.add(`No apoya en el suelo: lo más bajo está en y = ${caja.min.y.toFixed(2)} (tiene que ser 0).`)
  return { medidas: tam.toArray().map((x) => +x.toFixed(3)), caras: Math.round(caras), acciones: clips.map((c) => c.name), vistas: fotos.map((f) => f[0]), avisos: [...avisos], ...(T.cielo.color ? { cielo: T.cielo.color } : {}) }
}

// ------------------------------------------------------------------------------------------------ un video
async function hacerVideo(M) {
  const hacer = M.video ?? M.default ?? M.crear
  if (typeof hacer !== 'function') throw new Error('el código del video tiene que devolver una función de t (return (t) => { … }) o exportar video()')
  const { ancho, alto, fps } = P, r = motor(ancho, alto, P.transparente)
  if (P.transparente) r.setClearColor(0, 0)
  const encima = lienzo(ancho, alto), g2d = encima.getContext('2d'), fin = lienzo(ancho, alto), f = fin.getContext('2d', { alpha: Boolean(P.transparente) })
  const nuevos = () => {
    const n = { escena: escenaNueva(r), camara: new THREE.PerspectiveCamera(35, ancho / alto, 0.05, 2000) }
    n.camara.position.set(0, 1.4, 6)
    n.camara.lookAt(0, 1, 0)
    return n
  }
  const base = { THREE, T, renderer: r, g2d, lienzo: encima, ancho, alto, fps }, primero = nuevos()
  const dado = await hacer({ ...base, ...primero, duracion: P.duracion })
  // una función, { duracion, cuadro } o una lista de tomas
  const lista = (Array.isArray(dado) ? dado : [typeof dado === 'function' ? { cuadro: dado } : dado]).filter(Boolean)
  if (!lista.length || lista.some((x) => typeof x.cuadro !== 'function' && typeof x.preparar !== 'function')) throw new Error('falta devolver el video: return (t) => { … }, return { duracion, cuadro(t) { … } } o una lista de tomas')
  let en = 0
  const tomas = lista.map((x, i) => {
    const dura = Number(x.duracion ?? (lista.length === 1 ? P.duracion ?? M.duracion : 0))
    if (!(dura > 0)) throw new Error(lista.length === 1 ? 'dime cuánto dura: "duracion" en el pedido o en lo que devuelves' : `la toma ${i + 1} no dice su "duracion"`)
    const pasa = i ? Math.min(Number(x.pasa ?? 0), dura, lista[i - 1].duracion) : 0, desde = en - pasa
    en = desde + dura
    return { de: x, dura, pasa, desde, hasta: en, hecho: null }
  })
  const total = en
  let vivo = null
  const dibujar = async (t) => {
    if (P.transparente) f.clearRect(0, 0, ancho, alto)
    for (const [i, x] of tomas.entries()) {
      if (t < x.desde - 1e-6 || (t >= x.hasta - 1e-6 && i < tomas.length - 1)) {
        // lo que ya pasó se suelta: así una historia larga no llena la memoria
        if (x.hecho && x.de.preparar && t >= x.hasta) { x.hecho.escena.traverse((h) => { h.geometry?.dispose(); [h.material].flat().forEach((m) => m?.dispose?.()) }); x.hecho = null }
        continue
      }
      if (!x.hecho) {
        const s = { ...(x.de.preparar ? nuevos() : primero), ...(x.de.escena ? { escena: x.de.escena } : {}), ...(x.de.camara ? { camara: x.de.camara } : {}) }
        const c = x.de.preparar ? await x.de.preparar({ ...base, ...s, duracion: x.dura }) : x.de.cuadro.bind(x.de)
        const cuadro = typeof c === 'function' ? c : c?.cuadro?.bind(c)
        if (typeof cuadro !== 'function') throw new Error(`preparar() de la toma ${i + 1} tiene que devolver una función de t`)
        x.hecho = { escena: c.escena ?? s.escena, camara: c.camara ?? s.camara, cuadro }
      }
      vivo = x.hecho
      const { escena, camara, cuadro } = x.hecho, suyo = Math.max(0, t - x.desde)
      g2d.setTransform(1, 0, 0, 1, 0, 0)
      g2d.globalAlpha = 1
      g2d.clearRect(0, 0, ancho, alto)
      // si devuelve true, ya dibujó por su cuenta (posprocesado, varias pasadas…)
      if ((await cuadro(suyo, { u: suyo / x.dura, dt: 1 / fps, escena, camara, total: t })) !== true) r.render(escena, camara)
      f.globalAlpha = x.pasa && suyo < x.pasa ? suyo / x.pasa : 1
      f.drawImage(r.domElement, 0, 0, ancho, alto)
      f.drawImage(encima, 0, 0)
      f.globalAlpha = 1
    }
  }
  if (P.que === 'movimiento') return await revisarMovimiento({ dibujar, total, r, fin, ancho, alto, fps, vivo: () => vivo })
  if (P.que === 'previa') {
    const n = Math.max(1, Math.min(60, P.cuantos ?? 8)), ts = (P.momentos?.length ? [...P.momentos] : Array.from({ length: n }, (_, i) => (total * (i + 0.5)) / n)).sort((a, b) => a - b)
    const fotos = [], k = Math.min(1, (ts.length <= 2 ? 1100 : 620) / Math.max(ancho, alto)), w = Math.round(ancho * k), h = Math.round(alto * k)
    for (const [i, t] of ts.entries()) {
      await dibujar(Math.max(0, Math.min(t, total - 1 / fps)))
      const c = lienzo(w, h), g = c.getContext('2d')
      g.imageSmoothingQuality = 'high'
      if (P.transparente) { g.fillStyle = '#8a8f99'; g.fillRect(0, 0, w, h) }
      g.drawImage(fin, 0, 0, w, h)
      fotos.push([`${t.toFixed(1)} s`, c])
      aviso(0.2 + (0.75 * (i + 1)) / ts.length, `imagen ${i + 1} de ${ts.length}`)
    }
    await enviar('/hoja', await jpg(hojaDe(fotos, w, h), 0.86))
    return { duracion: total, tomas: tomas.length, vistas: fotos.map((x) => x[0]) }
  }
  const ini = Math.round((P.desde ?? 0) * fps), cuadros = Math.min(Math.round(total * fps), P.hasta ? Math.round(P.hasta * fps) : Infinity) - ini
  if (cuadros < 1) throw new Error(`no hay nada que sacar: el video dura ${total.toFixed(1)} s`)
  await enviar('/empieza', '')
  let antes = Promise.resolve()
  for (let i = 0; i < cuadros; i++) {
    await dibujar((ini + i) / fps)
    const b = await new Promise((s) => (P.transparente ? fin.toBlob(s, 'image/png') : fin.toBlob(s, 'image/jpeg', 0.96)))
    // mientras se guarda uno se dibuja el otro
    await antes
    antes = enviar('/cuadro', b)
    antes.catch(() => {})
    if (i % 10 === 0) aviso(0.05 + (0.9 * i) / cuadros, `cuadro ${i + 1} de ${cuadros}`)
  }
  await antes
  return { duracion: cuadros / fps, tomas: tomas.length }
}

// ------------------------------------------------------------------------------------------------ revisar el movimiento
// Para ver lo que no se ve en una foto: recorre todos los cuadros, mide cada articulación de cada personaje y avisa de
// latigazos, piezas que se cruzan a la misma profundidad (se mezclan y parpadean), cambios bruscos de imagen, partes
// que nunca se mueven y personajes fuera de cuadro. Devuelve el informe y una hoja con papel cebolla y gráficas.
const GRADOS = 180 / Math.PI
function actoresDe(escena) {
  const lista = []
  escena.traverse((o) => { if (o.userData?.acciones && !lista.some((a) => esDe(o, a))) lista.push(o) })
  return lista.filter((a) => !lista.some((b) => b !== a && esDe(a, b)))
}
function esDe(o, padre) { for (let x = o.parent; x; x = x.parent) if (x === padre) return true; return false }
function juntasDe(a) {
  const j = a.userData.marioneta?.juntas
  if (j) return Object.entries(j).map(([n, o]) => [n, () => o.rotation.z * GRADOS])
  // los huesos de efectos (lágrimas, vapor, zetas…) nacen y desaparecen de golpe a propósito: no son articulaciones
  const EFECTO = /^(lagrima|lágrima|tear|vapor|steam|humo|zeta|z|zzz|burbuja|bubble|susto|scare)s?[_.-]?\d*$/i
  const huesos = [], base = new THREE.Vector3()
  a.traverse((o) => { if (o.isBone && !EFECTO.test(o.name)) huesos.push(o) })
  return huesos.map((h) => {
    const q0 = h.quaternion.clone()
    const e = new THREE.Vector3()
    return [h.name || 'hueso', () => {
      h.getWorldScale(e); a.getWorldScale(base)
      if (Math.min(e.x, e.y, e.z) < 0.05 * Math.min(base.x, base.y, base.z)) return NaN
      const d = Math.min(1, Math.abs(q0.dot(h.quaternion))); return 2 * Math.acos(d) * GRADOS
    }]
  })
}
function rectDe(o, camara, ancho, alto) {
  const c = cajaDe(o)
  if (c.isEmpty()) return null
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  const v = new THREE.Vector3()
  for (const x of [c.min.x, c.max.x]) for (const y of [c.min.y, c.max.y]) for (const z of [c.min.z, c.max.z]) {
    v.set(x, y, z).project(camara)
    const px = ((v.x + 1) / 2) * ancho, py = ((1 - v.y) / 2) * alto
    x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py)
  }
  return [x0, y0, x1, y1]
}
const tramos = (ts, paso) => { const r = []; for (const t of ts) { const u = r.at(-1); if (u && t - u[1] <= paso * 1.6) u[1] = t; else r.push([t, t]) } return r }
const enTramos = (ts, paso) => tramos(ts, paso).slice(0, 4).map(([a, b]) => (b - a < paso * 1.5 ? `${a.toFixed(2)} s` : `${a.toFixed(1)}–${b.toFixed(1)} s`)).join(', ')

// dónde se ve de verdad una pieza (sin su parte transparente), dibujándola sola en chico
function mascaraDe(o, escena, camara, r, rt, px) {
  const capas = o.layers.mask, ver = camara.layers.mask, fondo = escena.background, niebla = escena.fog
  o.layers.set(31); camara.layers.set(31); escena.background = null; escena.fog = null
  const antes = r.getRenderTarget(), color = r.getClearColor(new THREE.Color()), alfa = r.getClearAlpha()
  r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(); r.render(escena, camara)
  r.readRenderTargetPixels(rt, 0, 0, rt.width, rt.height, px)
  r.setRenderTarget(antes); r.setClearColor(color, alfa)
  o.layers.mask = capas; camara.layers.mask = ver; escena.background = fondo; escena.fog = niebla
  const m = new Uint8Array(rt.width * rt.height)
  for (let i = 0; i < m.length; i++) m[i] = px[i * 4 + 3] > 20 ? 1 : 0
  return m
}

async function revisarMovimiento({ dibujar, total, r, fin, ancho, alto, fps, vivo }) {
  const t0 = Math.max(0, P.desde ?? 0), t1 = Math.min(total, P.hasta ?? total), paso = 1 / Math.min(fps, 30)
  const n = Math.max(2, Math.min(1200, Math.floor((t1 - t0) / paso)))
  const cw = 72, ch = Math.round((72 * alto) / ancho), chico = lienzo(cw, ch), gc = chico.getContext('2d', { willReadFrequently: true })
  const series = new Map(), raices = new Map(), fuera = new Map(), cruces = new Map(), difs = [], tiempos = []
  // papel cebolla: ventanas de ~1 s con 6 poses cada una, el personaje solo, sobre blanco
  const ventanas = Math.max(1, Math.min(12, Math.round(t1 - t0))), porVentana = 6, cebolla = Array.from({ length: ventanas }, () => [])
  const cada = Math.max(1, Math.floor(n / (ventanas * porVentana)))
  let prev = null, juntas = null
  const rt = new THREE.WebGLRenderTarget(cw * 2, ch * 2), pxRt = new Uint8Array(cw * 2 * ch * 2 * 4)
  const tocan = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) n += a[i] & b[i]; return n }
  const v = new THREE.Vector3()
  for (let i = 0; i < n; i++) {
    const t = t0 + i * paso
    tiempos.push(t)
    await dibujar(Math.min(t, total - 1 / fps))
    const { escena, camara } = vivo() ?? {}
    if (!escena) continue
    const actores = actoresDe(escena)
      if (!juntas) juntas = new Map(actores.map((a, k) => [a, { nombre: `${a.name || a.userData.personaje?.nombre || 'personaje'} ${k + 1}`, lista: juntasDe(a) }]))
    for (const a of actores) {
      const J = juntas.get(a)
      if (!J) continue
      for (const [nj, leer] of J.lista) {
        const k = `${J.nombre} · ${nj}`
        if (!series.has(k)) series.set(k, new Float32Array(n).fill(NaN))
        series.get(k)[i] = leer()
      }
      a.getWorldPosition(v)
      if (!raices.has(J.nombre)) raices.set(J.nombre, [])
      raices.get(J.nombre)[i] = v.clone()
      const rc = rectDe(a, camara, ancho, alto)
      if (rc) {
        const area = Math.max(1, (rc[2] - rc[0]) * (rc[3] - rc[1]))
        const dentro = Math.max(0, Math.min(rc[2], ancho) - Math.max(rc[0], 0)) * Math.max(0, Math.min(rc[3], alto) - Math.max(rc[1], 0))
        if (!fuera.has(J.nombre)) fuera.set(J.nombre, [])
        fuera.get(J.nombre)[i] = 1 - dentro / area
      }
      // piezas transparentes que se tapan entre sí a la misma profundidad: la tarjeta no sabe cuál va adelante
      const mallas = []
      a.traverseVisible((o) => { if (o.isMesh && [o.material].flat().some((m) => m?.transparent)) mallas.push(o) })
      if (mallas.length < 80) {
        const info = mallas.map((o) => { o.getWorldPosition(v); const prof = a.worldToLocal(v.clone()).z; return { o, prof, rc: rectDe(o, camara, ancho, alto) } })
        for (let x = 0; x < info.length; x++) for (let y = x + 1; y < info.length; y++) {
          const A = info[x], B = info[y]
          if (!A.rc || !B.rc || A.o.renderOrder !== B.o.renderOrder || Math.abs(A.prof - B.prof) > 1e-4) continue
          const se = Math.min(A.rc[2], B.rc[2]) - Math.max(A.rc[0], B.rc[0]) > 2 && Math.min(A.rc[3], B.rc[3]) - Math.max(A.rc[1], B.rc[1]) > 2
          if (!se) continue
          // ¿se tapan de verdad? (los recuadros incluyen la parte transparente)
          A.m ??= mascaraDe(A.o, escena, camara, r, rt, pxRt); B.m ??= mascaraDe(B.o, escena, camara, r, rt, pxRt)
          const ambos = A.m.map((x, i) => x & B.m[i])
          if (ambos.reduce((n, x) => n + x, 0) < 3) continue
          for (const C of info) if (C.o.renderOrder > A.o.renderOrder && C.rc) { C.m ??= mascaraDe(C.o, escena, camara, r, rt, pxRt); for (let i = 0; i < ambos.length; i++) if (C.m[i]) ambos[i] = 0 }
          if (ambos.reduce((n, x) => n + x, 0) < 3) continue
          const nombre = (o) => { let x = o; while (x && !x.name) x = x.parent; return x?.name || 'pieza' }
          const k = `${J.nombre}: ${nombre(A.o.parent ?? A.o)} y ${nombre(B.o.parent ?? B.o)}`
          if (!cruces.has(k)) cruces.set(k, [])
          cruces.get(k).push(t)
        }
      }
    }
    // cuánto cambia la imagen de un cuadro al otro
    gc.drawImage(fin, 0, 0, cw, ch)
    const px = gc.getImageData(0, 0, cw, ch).data
    if (prev) { let s = 0; for (let k = 0; k < px.length; k += 4) s += Math.abs(px[k] - prev[k]) + Math.abs(px[k + 1] - prev[k + 1]) + Math.abs(px[k + 2] - prev[k + 2]); difs[i] = s / (cw * ch * 3) }
    prev = px
    // una pose para el papel cebolla: el personaje solo
    const w = Math.min(ventanas - 1, Math.floor((i / n) * ventanas))
    if (i % cada === 0 && cebolla[w].length < porVentana && actores.length) {
      const escondidos = [], fondo = escena.background
      escena.traverse((o) => { if ((o.isMesh || o.isSprite || o.isPoints || o.isLine) && o.visible && !actores.some((a) => esDe(o, a))) { o.visible = false; escondidos.push(o) } })
      escena.background = new THREE.Color('#ffffff')
      r.render(escena, camara)
      escondidos.forEach((o) => (o.visible = true))
      escena.background = fondo
      const c = lienzo(ancho, alto)
      c.getContext('2d').drawImage(r.domElement, 0, 0)
      cebolla[w].push({ t, c, rc: actores.map((a) => rectDe(a, camara, ancho, alto)).filter(Boolean) })
    }
    if (i % 15 === 0) aviso(0.1 + (0.8 * i) / n, `cuadro ${i + 1} de ${n}`)
  }

  // ---- lo que se encontró
  const avisos = [], marcas = [], marcasCruce = []
  const dif = (a, b) => { let d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d }
  const rangos = []
  const nuncaSe = new Set([...fuera].filter(([, f]) => f.every((x) => x == null || x > 0.98)).map(([k]) => k))
  const latigazos = []
  for (const [k, s] of series) {
    if (nuncaSe.has(k.split(' · ')[0])) continue
    let lo = Infinity, hi = -Infinity
    const saltos = []
    for (let i = 0; i < n; i++) {
      if (Number.isNaN(s[i])) continue
      lo = Math.min(lo, s[i]); hi = Math.max(hi, s[i])
      if (i && !Number.isNaN(s[i - 1]) && dif(s[i], s[i - 1]) > 14 * (30 * paso)) saltos.push([tiempos[i], dif(s[i], s[i - 1])])
    }
    rangos.push([k, hi - lo])
    if (saltos.length) {
      const peor = saltos.reduce((a, b) => (b[1] > a[1] ? b : a))
      latigazos.push([peor[1], `${k} ${Math.round(peor[1])}° (${enTramos(saltos.map((x) => x[0]), paso)})`])
      saltos.forEach(([t]) => marcas.push(t))
    }
  }
  if (latigazos.length) {
    latigazos.sort((a, b) => b[0] - a[0])
    avisos.push(`Latigazos (se mueve mucho en un solo cuadro; hazlo más lento o pon una pose en medio): ${latigazos.slice(0, 8).map((x) => x[1]).join('; ')}${latigazos.length > 8 ? `; y ${latigazos.length - 8} más (en rojo en la gráfica)` : ''}.`)
  }
  // solo extremidades, y solo si el personaje hace algo
  const LIMB = /(rodilla|codo|pierna|antebrazo|muslo|brazo|knee|elbow|leg|arm|shin|thigh|forearm)/i
  const activos = new Set(rangos.filter(([, d]) => d > 8).map(([k]) => k.split(' · ')[0]))
  const quietas = rangos.filter(([k, d]) => d < 1.5 && LIMB.test(k.split(' · ')[1] ?? '') && activos.has(k.split(' · ')[0]) && !nuncaSe.has(k.split(' · ')[0])).map(([k]) => k)
  if (quietas.length) avisos.push(`No se mueven nunca: ${quietas.slice(0, 14).join(', ')}${quietas.length > 14 ? '…' : ''}. Si deberían doblarse (rodillas, codos), la animación no las usa.`)
  for (const [k, ts] of cruces) if (ts.length >= 2) { avisos.push(`Se cruzan a la misma profundidad (se mezclan y se ven transparentes): ${k}, en ${enTramos(ts, paso)}. Sepáralas un poco en z o dales distinto renderOrder.`); marcasCruce.push(...ts) }
  const nunca = []
  for (const [k, f] of fuera) {
    if (f.every((x) => x == null || x > 0.98)) { nunca.push(k); continue }
    const ts = tiempos.filter((_, i) => f[i] > 0.4)
    if (ts.length) avisos.push(`${k} está casi fuera de cuadro en ${enTramos(ts, paso)} (${Math.round((ts.length / n) * 100)} % del tiempo).`)
  }
  if (nunca.length) avisos.push(`No salen en cuadro nunca: ${nunca.join(', ')} (si es a propósito, ignóralo).`)
  for (const [k, ps] of raices) {
    const ts = []
    for (let i = 1; i < n; i++) if (ps[i] && ps[i - 1] && ps[i].distanceTo(ps[i - 1]) > 0.25) ts.push(tiempos[i])
    if (ts.length) { avisos.push(`${k} se teletransporta (salta de lugar de golpe) en ${enTramos(ts, paso)}.`); marcas.push(...ts) }
  }
  const ds = difs.filter((x) => x != null).sort((a, b) => a - b), mediana = ds[Math.floor(ds.length / 2)] ?? 0
  const golpes = []
  for (let i = 2; i < n - 1; i++) if (difs[i] > Math.max(6, mediana * 5) && difs[i] > 2.5 * Math.max(difs[i - 1] ?? 0, difs[i + 1] ?? 0) * 0.5) golpes.push(tiempos[i])
  if (golpes.length) avisos.push(`La imagen cambia de golpe (corte, parpadeo o algo que aparece/desaparece) en ${enTramos(golpes, paso)}. Si no es un corte buscado, revisa ese momento.`)

  // ---- la hoja: papel cebolla arriba, gráficas abajo
  const W = 1800, panel = Math.floor(W / Math.min(6, ventanas)), filasC = Math.ceil(ventanas / Math.min(6, ventanas)), altoP = Math.round(panel * 1.25)
  const series2 = [...series].filter(([k]) => !nuncaSe.has(k.split(' · ')[0])).map(([k, s]) => { let m = 0, c = 0; for (const x of s) if (!Number.isNaN(x)) { m += x; c++ } m /= Math.max(1, c); let va = 0; for (const x of s) if (!Number.isNaN(x)) va += (x - m) ** 2; return [k, s, va / Math.max(1, c)] }).sort((a, b) => b[2] - a[2]).slice(0, 10)
  const altoG = 360, H = filasC * altoP + altoG + 80
  const hoja = lienzo(W, H), g = hoja.getContext('2d')
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H)
  cebolla.forEach((poses, k) => {
    if (!poses.length) return
    const x0 = (k % 6) * panel, y0 = Math.floor(k / 6) * altoP
    let a = [Infinity, Infinity, -Infinity, -Infinity]
    poses.forEach((p) => p.rc.forEach((r) => { a = [Math.min(a[0], r[0]), Math.min(a[1], r[1]), Math.max(a[2], r[2]), Math.max(a[3], r[3])] }))
    const m = 0.06 * Math.max(a[2] - a[0], a[3] - a[1])
    a = [Math.max(0, a[0] - m), Math.max(0, a[1] - m), Math.min(ancho, a[2] + m), Math.min(alto, a[3] + m)]
    const sw = Math.max(1, a[2] - a[0]), sh = Math.max(1, a[3] - a[1]), k2 = Math.min((panel - 8) / sw, (altoP - 30) / sh)
    const dw = sw * k2, dh = sh * k2, dx = x0 + (panel - dw) / 2, dy = y0 + 24 + (altoP - 30 - dh) / 2
    const tmp = lienzo(Math.ceil(dw), Math.ceil(dh)), gt = tmp.getContext('2d')
    poses.forEach((p, j) => {
      gt.globalCompositeOperation = 'source-over'; gt.globalAlpha = 1; gt.fillStyle = '#fff'; gt.fillRect(0, 0, dw, dh)
      gt.globalAlpha = j === poses.length - 1 ? 1 : 0.18 + 0.5 * (j / poses.length)
      gt.drawImage(p.c, a[0], a[1], sw, sh, 0, 0, dw, dh)
      g.globalCompositeOperation = 'multiply'; g.drawImage(tmp, dx, dy)
    })
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1
    g.strokeStyle = '#ddd'; g.strokeRect(x0 + 1, y0 + 1, panel - 2, altoP - 2)
    g.fillStyle = '#222'; g.font = '600 16px "Segoe UI", Arial'
    g.fillText(`${poses[0].t.toFixed(1)}–${poses.at(-1).t.toFixed(1)} s  (lo tenue es antes)`, x0 + 8, y0 + 18)
  })
  // gráficas
  const gy = filasC * altoP + 40, gx = 60, gw = W - 300
  g.fillStyle = '#222'; g.font = '600 16px "Segoe UI", Arial'
  g.fillText('Ángulo de cada articulación (las que más se mueven); rojo = latigazo o golpe de imagen', gx, gy - 12)
  let lo = Infinity, hi = -Infinity
  series2.forEach(([, s]) => s.forEach((x) => { if (!Number.isNaN(x)) { lo = Math.min(lo, x); hi = Math.max(hi, x) } }))
  if (!(hi > lo)) { lo -= 1; hi += 1 }
  const X = (t) => gx + ((t - t0) / Math.max(1e-6, t1 - t0)) * gw, Y = (x) => gy + altoG - ((x - lo) / (hi - lo)) * altoG
  g.strokeStyle = '#ccc'; g.strokeRect(gx, gy, gw, altoG)
  g.fillStyle = '#666'; g.font = '13px "Segoe UI", Arial'
  for (let t = Math.ceil(t0); t <= t1; t++) { g.fillText(`${t}s`, X(t) - 8, gy + altoG + 16); g.fillStyle = '#eee'; g.fillRect(X(t), gy, 1, altoG); g.fillStyle = '#666' }
  g.fillText(`${Math.round(hi)}°`, 8, gy + 12); g.fillText(`${Math.round(lo)}°`, 8, gy + altoG)
  g.fillStyle = 'rgba(220,30,30,.45)'
  for (const t of marcas) g.fillRect(X(t), gy, 2, altoG)
  // carril de abajo: piezas que se mezclan
  g.fillStyle = 'rgba(255,140,0,.9)'
  for (const t of marcasCruce) g.fillRect(X(t), gy + altoG + 22, Math.max(2, gw * paso / Math.max(1e-6, t1 - t0)), 10)
  if (marcasCruce.length) { g.fillStyle = '#b86000'; g.fillText('piezas que se mezclan', gx + gw + 20, gy + altoG + 32) }
  const colores = ['#1f77b4', '#ff7f0e', '#2ca02c', '#9467bd', '#8c564b', '#e377c2', '#17becf', '#bcbd22', '#7f7f7f', '#d62728']
  series2.forEach(([k, s], j) => {
    g.strokeStyle = colores[j % colores.length]; g.lineWidth = 2; g.beginPath()
    let pluma = false
    for (let i = 0; i < n; i++) { if (Number.isNaN(s[i])) { pluma = false; continue } const x = X(tiempos[i]), y = Y(s[i]); pluma ? g.lineTo(x, y) : g.moveTo(x, y); pluma = true }
    g.stroke()
    g.fillStyle = colores[j % colores.length]; g.fillRect(gx + gw + 20, gy + j * 22 + 4, 14, 14)
    g.fillStyle = '#222'; g.fillText(k.slice(0, 34), gx + gw + 40, gy + j * 22 + 16)
  })
  rt.dispose()
  await enviar('/hoja', await jpg(hoja, 0.88))
  const resumen = rangos.sort((a, b) => b[1] - a[1]).slice(0, 16).map(([k, d]) => `${k} ${Math.round(d)}°`).join(' · ')
  return { duracion: t1 - t0, informe: [avisos.length ? avisos.map((a) => `- ${a}`).join('\n') : 'Sin avisos: nada de latigazos, cruces, golpes de imagen ni salidas de cuadro.', series.size ? `Cuánto se mueve cada articulación: ${resumen}.` : 'No encontré personajes animados (con acciones) en la escena.'].join('\n'), vistas: [] }
}

try {
  aviso(0.1, 'armando')
  const M = await import(`/codigo/${P.nombre}.js`)
  window.listo = { ok: true, ...(await (P.que === 'modelo' ? hacerModelo(M) : hacerVideo(M))) }
} catch (e) {
  window.listo = { ok: false, error: String(e?.message ?? e), pila: String(e?.stack ?? '') }
}
