// El explicativo (como el de Sloth, rehecho para Recorte con el motor 3D): un solo mundo que la cámara recorre de
// principio a fin. Cada cosa entra en la palabra que la nombra, en un hueco nuevo de la fila; lo ya dicho se queda
// atrás, apagado; lo desmentido (`gris`), gris. Los temas (oscuro / claro) repintan el mismo mundo. El texto palabra por
// palabra es el de Sloth (la pieza «Explicativo» de Recorte), dibujado encima.
//
// Lo arma hacer.mjs: este archivo, linea.js, director-linea.js, el motor y datos.js (momentos.json con las palabras de
// la voz, las frases del texto, los íconos que se usan y los modelos).
import * as THREE from 'three'
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js'
import { U } from './escenario.js'
import DATOS from './datos.js'
import { LUCES, PALETA, SIGNIFICA, alzaDe, propsEn, resolver, tamDe, visitaEn } from './linea.js'
import { coloresDe, dibujar } from './tarjetas.js'
import { normal } from './director-linea.js'

const L = resolver(DATOS, DATOS.__palabras || [], { duracion: DATOS.__duracion })
export const DURACION = L.duracion
const VERTICAL = (DATOS.formato || '9:16') === '9:16'
// dentro de Recorte, el titular y el texto palabra por palabra van en las pistas de su editor: aquí, solo el mundo
const SIN_TEXTO = Boolean(DATOS.__sinTexto)
const ASPECTO = VERTICAL ? 9 / 16 : 16 / 9
// Sin acabado de cine (ni curva de tono, ni viñeta, ni grano), como Sloth: el fondo del 3D sale del color exacto del
// fondo, y el degradado de arriba y abajo se funde sin que se note la unión. Con viñeta y curva, el fondo cambiaba un
// poco de color y se veía una franja.
export const ACABADO = { tono: 'neutro', exposicion: 1.0, brillo: 0.08, umbral: 1.4, vineta: 0, grano: 0, obturador: 0.5, fov: 40, fondo: '#14161c' }
const pal = { ...PALETA, ...(DATOS.paleta || {}) }
const colorDe = (c, otro = SIGNIFICA.protagonista) => (c ? SIGNIFICA[c] ?? c : otro)
const mm = (x) => (2 * Math.atan(18 / x) * 180) / Math.PI // lente en mm a campo vertical (lado largo de 36 mm)
const LENTE = { angular: 24, normal: 50, tele: 135 }

// ---- los íconos de Lucide como tubos gruesos (el trazo hecho volumen)
/** Un ícono de Phosphor (relleno) extruido: sólido, con bisel, de plástico brillante, a 24 de alto como los de Lucide. */
function solido(ds, color) {
  const datos = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">${ds.map((d) => `<path d="${d}"/>`).join('')}</svg>`)
  const formas = datos.paths.flatMap((p) => SVGLoader.createShapes(p))
  const caja = new THREE.Box2()
  const vol = formas.map((sh) => {
    const v = (pts) => pts.map((q) => new THREE.Vector2(q.x, -q.y))
    const n = new THREE.Shape(v(sh.getPoints(16)))
    n.holes = sh.holes.map((h) => new THREE.Path(v(h.getPoints(16))))
    n.getPoints(1).forEach((q) => caja.expandByPoint(q))
    return n
  })
  const tam = caja.getSize(new THREE.Vector2()), centro = caja.getCenter(new THREE.Vector2())
  const k = 24 / Math.max(tam.x, tam.y, 1e-3)
  const geo = new THREE.ExtrudeGeometry(vol, { depth: 0.16 * 24 / k, bevelEnabled: true, bevelThickness: 0.03 * 24 / k, bevelSize: 0.02 * 24 / k, bevelSegments: 3, curveSegments: 16 })
  geo.translate(-centro.x, -centro.y, 0)
  geo.scale(k, k, k)
  geo.computeVertexNormals()
  const m = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color, roughness: 0.28, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.15 }))
  m.castShadow = true
  const g = new THREE.Group()
  g.add(m)
  return g
}

function glifo(nodos, color) {
  if (nodos?.ph) return solido(nodos.ph, color)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${nodos.map(([t, a]) => `<${t} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('')}</svg>`
  const datos = new SVGLoader().parse(svg)
  const g = new THREE.Group()
  const mat = new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.2 })
  const R = 1.35
  for (const p of datos.paths) {
    for (const sp of p.subPaths) {
      const pts = sp.getPoints(24).map((q) => new THREE.Vector3(q.x - 12, 12 - q.y, 0))
      const limpios = pts.filter((q, i) => i === 0 || q.distanceTo(pts[i - 1]) > 0.05)
      if (limpios.length < 2) continue
      const cerrado = limpios[0].distanceTo(limpios.at(-1)) < 0.1
      const curva = new THREE.CatmullRomCurve3(limpios, cerrado, 'centripetal', 0.3)
      const tubo = new THREE.Mesh(new THREE.TubeGeometry(curva, Math.max(16, limpios.length * 4), R, 14, cerrado), mat)
      tubo.castShadow = true
      g.add(tubo)
      if (!cerrado) for (const q of [limpios[0], limpios.at(-1)]) {
        const tapa = new THREE.Mesh(new THREE.SphereGeometry(R, 16, 12), mat)
        tapa.position.copy(q)
        g.add(tapa)
      }
    }
  }
  return g
}

// La curva «neutro» del motor (escenario.js), en JS: suaviza los colores como en Sloth, pero oscurece un poco los
// fondos. El fondo, la niebla y el piso se pintan con el color de ANTES de la curva, para que después quede exacto (y el
// degradado de arriba y abajo, que va con el color del fondo, se funda sin franja).
const neutro = ([r, g, b]) => {
  const m = Math.min(r, g, b), off = m < 0.08 ? m - 6.25 * m * m : 0.04
  let c = [r - off, g - off, b - off]
  const p = Math.max(...c)
  if (p < 0.76) return c
  const q = 1 - 0.0576 / (p - 0.52)
  c = c.map((x) => (x * q) / p)
  const k = 1 - 1 / (0.15 * (p - q) + 1)
  return c.map((x) => x + (q - x) * k)
}
const antesDeLaCurva = (col) => {
  const meta = [col.r, col.g, col.b]
  let x = meta.slice()
  for (let i = 0; i < 24; i++) { const y = neutro(x); x = x.map((v, k) => Math.max(0, v + (meta[k] - y[k]))) }
  return new THREE.Color(x[0], x[1], x[2])
}

export async function construir(E) {
  const { scene } = E
  // ---- el estudio: un cuarto que se refleja, una luz principal con sombra y un contraluz del color de la luz
  E.entorno({ arriba: '#cfd6e6', horizonte: '#8d96a8', abajo: '#2a2d36', intensidad: 0.55, paneles: [{ pos: [-6, 9, 8], tam: [10, 8], color: '#ffffff', potencia: 2.6 }, { pos: [8, 5, -6], tam: [5, 8], color: pal.luz, potencia: 1.6 }] })
  const ancho = Math.max(10, L.huecos * 4.4 + 8)
  // las luces como en Sloth: siguen a lo que se mira (la sombra cae siempre cerca y nítida) y toman la luz de la escena
  // (noche, día, estudio…): la principal con sombra, un contraluz que recorta y el cielo que rellena
  const principal = E.sol({ desde: [3.5, 9, 6], hacia: [0, 0, 0], color: '#fff4e6', potencia: 2.4, cubre: 8, suave: 0.6, lejos: 40 })
  const contra = new THREE.DirectionalLight(pal.luz, 2.6)
  scene.add(contra, contra.target)
  const relleno = new THREE.HemisphereLight('#ffffff', '#d8d8d8', 0.25)
  scene.add(relleno)

  // el piso como en Sloth: del color exacto del fondo y sin luz (se funde con la niebla), una cuadrícula apenas
  // marcada y, encima, solo las sombras. El de antes era un piso iluminado con líneas blancas: se veía gris y sucio
  const LADO = Math.max(400, ancho * 8)
  const piso = new THREE.Mesh(new THREE.PlaneGeometry(LADO, LADO), new THREE.MeshBasicMaterial({ color: '#808080', polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 }))
  piso.rotation.x = -Math.PI / 2
  piso.position.set(ancho / 2 - 4, 0, 0)
  scene.add(piso)
  let rejilla = null
  if (DATOS.rejilla !== false) {
    const pts = []
    for (let i = -LADO / 2; i <= LADO / 2; i += 1) pts.push(i, 0, -LADO / 2, i, 0, LADO / 2, -LADO / 2, 0, i, LADO / 2, 0, i)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    rejilla = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#808080' }))
    rejilla.position.set(Math.round(ancho / 2 - 4), 0.002, 0)
    scene.add(rejilla)
  }
  const sombras = new THREE.Mesh(new THREE.PlaneGeometry(LADO, LADO), new THREE.ShadowMaterial({ opacity: 0.45, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }))
  sombras.rotation.x = -Math.PI / 2
  sombras.position.set(ancho / 2 - 4, 0.004, 0)
  sombras.receiveShadow = true
  scene.add(sombras)
  /** La luz en el segundo t: la de su escena, con ~0,66 s de paso al cambiar de una a otra. */
  const luzEn = (t) => {
    const de = (tr) => { const l = LUCES[tr?.luz || 'estudio']; return { ...l, contra: l.contra || pal.luz } }
    const k = L.escenas.findLastIndex((x) => x.desde <= t)
    const ahora = de(L.escenas[k])
    if (k <= 0 || t - L.escenas[k].desde >= 0.66) return ahora
    const antes = de(L.escenas[k - 1]), q = (t - L.escenas[k].desde) / 0.66
    const col = (a, b) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), q).getHexString()
    return { principal: col(antes.principal, ahora.principal), fuerza: U.mezcla(antes.fuerza, ahora.fuerza, q), contra: col(antes.contra, ahora.contra), contraFuerza: U.mezcla(antes.contraFuerza, ahora.contraFuerza, q), cielo: U.mezcla(antes.cielo, ahora.cielo, q), alto: U.mezcla(antes.alto, ahora.alto, q) }
  }
  scene.fog = new THREE.Fog('#14161c', 12, 34)
  scene.background = new THREE.Color('#14161c')

  // ---- las cosas
  const cosas = {}
  for (const [id, c] of Object.entries(DATOS.cosas || {})) {
    if (!L.visitas[id]) continue
    const grupo = new THREE.Group(), cuerpo = new THREE.Group()
    grupo.add(cuerpo)
    let obj = null
    if (c.imagen) {
      // una imagen sin fondo (de kit.py imagen --recorte, o una foto recortada), de pie en el mundo como un recorte de
      // cartón: con su sombra y del color de la escena cuando no es su momento
      const tex = await new THREE.TextureLoader().loadAsync(`./img/${encodeURIComponent(c.imagen.replace(/[\/]/g, '_'))}`).catch(() => null)
      if (tex) {
        tex.colorSpace = THREE.SRGBColorSpace
        tex.anisotropy = 8
        const asp = tex.image.width / tex.image.height
        const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.7 })
        const plano = new THREE.Mesh(new THREE.PlaneGeometry(asp, 1), mat)
        plano.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.4 })
        obj = new THREE.Group()
        plano.position.y = 0.5
        obj.add(plano)
      } else obj = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.05), new THREE.MeshStandardMaterial({ color: colorDe(c.color) }))
    } else if (c.icono) {
      const nodos = DATOS.__iconos?.[c.icono]
      obj = nodos ? glifo(nodos, colorDe(c.color)) : new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), new THREE.MeshPhysicalMaterial({ color: colorDe(c.color) }))
    } else if (c.modelo) {
      try {
        const M = await import(`./modelo-${c.modelo}.js`)
        const p0 = propsEn(L, id, c, 0, () => 0)
        const modelo = M.crear(THREE, { ...(c.opciones || {}), ...p0 })
        // algunos arman su forma en animar: se mide ya armado
        if (M.animar) M.animar(modelo, 0, p0)
        // el modelo va dentro de su propia caja: el motor escala y apoya la caja, y el modelo puede mover o escalar su
        // grupo en animar sin pisar su tamaño (la pierna que respiraba con grupo.scale salía al doble y se cortaba)
        obj = new THREE.Group()
        obj.add(modelo)
        obj.updateMatrixWorld(true)
        obj.userData.M = M
        obj.userData.modelo = modelo
      } catch (e) {
        console.error(`modelo ${c.modelo}: ${e?.message || e}`)
        obj = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshPhysicalMaterial({ color: colorDe(c.color) }))
      }
    }
    cuerpo.add(obj)
    // de su tamaño: lo más grande a `tam` metros, apoyado en el piso (los íconos flotan un poco)
    const caja = new THREE.Box3().setFromObject(obj, true), s = caja.getSize(new THREE.Vector3()), centro = caja.getCenter(new THREE.Vector3())
    const k = tamDe(c) / Math.max(s.x, s.y, s.z, 1e-3)
    obj.scale.multiplyScalar(k)
    obj.position.set(-centro.x * k, -caja.min.y * k + alzaDe(c), -centro.z * k)
    cuerpo.rotation.y = ((Number(c.giro) || 0) * Math.PI) / 180
    const mallas = []
    // un modelo maneja sus materiales y sus sombras (la boca tiene sombreadores propios: clonarlos o repintarlos los
    // rompía); a los íconos y a las imágenes se les clona el material para apagarlos cuando no son el foco
    if (!c.modelo) obj.traverse((h) => { if (h.isMesh) { h.castShadow = true; h.receiveShadow = true; const m = h.material.clone(); h.material = m; mallas.push({ m, color: m.color.clone() }) } })
    scene.add(grupo)
    cosas[id] = { id, c, grupo, cuerpo, obj, mallas, tam: tamDe(c), alto: s.y * k + alzaDe(c), ancho: Math.max(s.x, s.z) * k }
  }

  // ---- la cámara: un plano por momento (el que pide, o uno distinto cada vez), viajando entre ellos
  const ANG = { frente: [0, 9], 'tres-cuartos': [30, 13], lado: [68, 7], picado: [8, 36], contrapicado: [6, -4], cenital: [0, 78] }
  // cuánto del cuadro llena la cosa en cada plano (de la franja donde se ve el mundo: el texto va arriba en vertical y
  // abajo en horizontal). Nunca más que la franja: el detalle de una cosa alta la cortaba (la pierna de lado, sin pie)
  const LLENA = { general: 0.42, medio: 0.64, primer: 0.8, detalle: 0.92 }
  const FRANJA = VERTICAL ? 0.62 : 0.64
  const tanV = (fov) => Math.tan(((fov / 2) * Math.PI) / 180)
  /** La distancia a la que la cosa llena `llena` de la franja, a lo alto y a lo ancho (la que más pida). */
  const distPara = (o, fov, llena) => {
    const alto = o ? o.alto : 1.2, ancho = o ? o.ancho : 1.2
    const v = tanV(fov), h = v * ASPECTO
    return Math.max(alto / 2 / (v * FRANJA * llena), ancho / 2 / (h * 0.9 * llena)) + ancho / 2
  }
  const AUTO = [['medio', 'frente'], ['primer', 'tres-cuartos'], ['medio', 'tres-cuartos'], ['general', 'frente'], ['primer', 'frente'], ['medio', 'lado']]
  const centroDe = (id, t) => {
    const v = visitaEn(L, id, t)
    const o = cosas[id]
    if (!v || !o) return new THREE.Vector3(0, 0.8, 0)
    return new THREE.Vector3(v.p[0], o.alto * 0.5, v.p[2])
  }
  const pose = (m, i, fin) => {
    const cam = m.datos.camara || {}
    const [planoAuto, anguloAuto] = AUTO[i % AUTO.length]
    const plano = cam.plano || planoAuto, angulo = cam.angulo || anguloAuto
    const fov = mm(LENTE[cam.lente || 'normal'])
    const o = cosas[m.foco]
    const mira = m.foco ? centroDe(m.foco, m.t0 + 0.01) : new THREE.Vector3(0, 0.8, 0)
    const r = o ? Math.max(o.alto, o.ancho) / 2 : 0.7
    const [yaw0, pitch0] = ANG[angulo] || ANG.frente
    let yaw = yaw0, pitch = pitch0, d = distPara(o, fov, LLENA[plano] ?? LLENA.medio)
    const mov = cam.movimiento || (plano === 'general' ? 'fijo' : 'dolly')
    if (fin) {
      // el dolly se acerca, pero nunca hasta cortarla
      if (mov === 'dolly') d = Math.max(d * 0.86, distPara(o, fov, 0.96))
      if (mov === 'alejar') d *= 1.22
      if (mov === 'orbita') yaw += 24
      if (mov === 'grua') pitch += 14
    }
    // con tarjeta, aire arriba: la cosa baja en el cuadro y la tarjeta va encima
    if (m.datos.tarjeta && o) { mira.y += r * 0.95; d *= VERTICAL ? 1.25 : 1.1 }
    // la cosa, en el centro de la franja del mundo y no del cuadro: en vertical un poco abajo (el texto va arriba); en
    // horizontal, un poco arriba (el texto va abajo)
    mira.y += (VERTICAL ? 0.1 : -0.12) * tanV(fov) * d
    const desplaza = fin && mov === 'travelling' ? 0.9 : 0
    const y = (pitch * Math.PI) / 180, x = (yaw * Math.PI) / 180
    const pos = new THREE.Vector3(mira.x + Math.sin(x) * Math.cos(y) * d + desplaza, Math.max(0.2, mira.y + Math.sin(y) * d), mira.z + Math.cos(x) * Math.cos(y) * d)
    return { pos, mira: mira.clone().add(new THREE.Vector3(desplaza, 0, 0)), fov, corte: Boolean(cam.corte) }
  }
  const tomas = L.momentos.map((m, i) => ({ m, A: pose(m, i, false), B: pose(m, i, true) }))
  // el cierre: lo que quedó en el mundo (cada cosa en su última visita) se junta en una fila apretada, de izquierda a
  // derecha como entró, y la cámara se aleja hasta verla entera. Antes encuadraba todos los huecos: con un protagonista
  // que vuelve siete veces la fila medía 60 m y todo salía diminuto.
  // la fila se junta al final de la voz: si hay un cierre de la marca (el logo), antes de él
  const CIERRE = Math.max(0, (L.cierre ? L.cierre.t0 : L.duracion) - 1.6)
  const finales = Object.values(cosas).map((o) => ({ o, v: visitaEn(L, o.id, CIERRE) })).filter((x) => x.v).sort((a, b) => a.v.p[0] - b.v.p[0])
  const paso = Math.max(1.6, ...finales.map((x) => x.o.ancho)) * 1.35
  const centroX = finales.length ? finales.reduce((a, x) => a + x.v.p[0], 0) / finales.length : 0
  const enFila = {}
  finales.forEach((x, i) => (enFila[x.o.id] = [centroX + (i - (finales.length - 1) / 2) * paso, 0, 0]))
  const altoFila = Math.max(1, ...finales.map((x) => x.o.alto))
  const anchoFila = Math.max(0, finales.length - 1) * paso + Math.max(1.2, ...finales.map((x) => x.o.ancho))
  const filaCentro = new THREE.Vector3(centroX, altoFila * 0.5, 0)
  const dFila = Math.max((anchoFila / 2) * 1.12 / (tanV(mm(40)) * ASPECTO), (altoFila / 2) / (tanV(mm(40)) * FRANJA * 0.7)) + 1
  const filaPos = filaCentro.clone().add(new THREE.Vector3(0, dFila * 0.3, dFila * 0.95))
  filaCentro.y += (VERTICAL ? 0.1 : -0.12) * tanV(mm(40)) * dFila
  const juntaEn = (t) => (L.huecos > 1 && finales.length > 1 ? suave(U.limitar((t - CIERRE) / 1.0)) : 0)
  const suave = (k) => k * k * (3 - 2 * k)
  const camaraEn = (t) => {
    let i = tomas.findIndex((x) => t >= x.m.t0 && t < x.m.t1)
    if (i < 0) i = tomas.length - 1
    const { m, A, B } = tomas[i]
    const viaje = Math.min(0.8, (m.t1 - m.t0) * 0.4)
    const prev = i > 0 ? tomas[i - 1] : null
    let pos, mira, fov
    if (prev && !A.corte && t < m.t0 + viaje) {
      const k = suave(U.limitar((t - m.t0) / viaje))
      pos = prev.B.pos.clone().lerp(A.pos, k); mira = prev.B.mira.clone().lerp(A.mira, k); fov = U.mezcla(prev.B.fov, A.fov, k)
    } else {
      const k = U.limitar((t - m.t0 - (prev ? viaje : 0)) / Math.max(0.1, m.t1 - m.t0 - (prev ? viaje : 0)))
      pos = A.pos.clone().lerp(B.pos, k); mira = A.mira.clone().lerp(B.mira, k); fov = U.mezcla(A.fov, B.fov, k)
    }
    if (t > CIERRE && L.huecos > 1 && finales.length) {
      const k = suave(U.limitar((t - CIERRE) / 1.2))
      pos.lerp(filaPos, k); mira.lerp(filaCentro, k); fov = U.mezcla(fov, mm(40), k)
    }
    return { pos, mira, fov }
  }

  // ---- los temas: oscuro y claro repintan el mismo mundo (el fondo, el piso, la niebla, la luz)
  // el color de un tema: el fondo de su escena si lo trae (la noche azul, el consultorio), si no el de la paleta
  const colTema = (x) => new THREE.Color(x.fondo || (x.tema === 'claro' ? pal.claro : pal.oscuro))
  const temaEn = (t) => {
    let i = 0
    while (i + 1 < L.temas.length && L.temas[i + 1].t <= t) i++
    const actual = colTema(L.temas[i])
    const k = i > 0 ? U.limitar((t - L.temas[i].t) / 0.25) : 1
    const antes = i > 0 ? colTema(L.temas[i - 1]) : actual
    return { color: antes.clone().lerp(actual, k), claro: (L.temas[i].tema === 'claro') === (k > 0.5), k }
  }

  // ---- el texto de Sloth (la pieza «Explicativo»), dibujado encima: Figtree, palabra por palabra
  const letra = new FontFace('FigtreeSubs', 'url(./figtree.ttf)', { weight: '300 900' })
  await letra.load().then((f) => document.fonts.add(f)).catch(() => {})
  const frases = DATOS.__frases || []
  const ICONOS2D = {}
  for (const [n, nodos] of Object.entries(DATOS.__iconos || {})) {
    if (nodos.ph) { const l = nodos.ph.map((d) => new Path2D(d)); l.relleno = true; l.vb = 256; ICONOS2D[n] = l; continue }
    ICONOS2D[n] = nodos.map(([tag, a]) => {
      const p = new Path2D()
      if (tag === 'path') p.addPath(new Path2D(a.d))
      else if (tag === 'circle') p.arc(+a.cx, +a.cy, +a.r, 0, Math.PI * 2)
      else if (tag === 'rect') p.rect(+a.x, +a.y, +a.width, +a.height)
      else if (tag === 'line') { p.moveTo(+a.x1, +a.y1); p.lineTo(+a.x2, +a.y2) }
      else if (tag === 'polyline' || tag === 'polygon') { const n2 = String(a.points).trim().split(/[\s,]+/).map(Number); for (let j = 0; j < n2.length; j += 2) (j ? p.lineTo(n2[j], n2[j + 1]) : p.moveTo(n2[j], n2[j + 1])); if (tag === 'polygon') p.closePath() }
      return p
    })
  }
  // las imágenes de las tarjetas (fotos, logos), ya cargadas, y cuándo se subraya o parpadea cada una
  const imgs = {}
  for (const n of DATOS.__imagenes || []) {
    const im = new Image()
    im.src = `./img/${encodeURIComponent(n)}`
    await im.decode().then(() => (imgs[n] = im)).catch(() => {})
  }
  // por su nombre en momentos.json (que puede traer carpeta: img/x.jpg)
  for (const m of L.momentos) for (const n of [m.datos.tarjeta?.src, m.datos.tarjeta?.logo, ...(m.datos.tarjeta?.logos || [])].filter(Boolean)) { const k = n.replace(/[\/]/g, '_'); if (imgs[k]) imgs[n] = imgs[k] }
  // los clips (medios.mjs): su primer cuadro, en su rectángulo; después del render, ffmpeg pone encima el video en
  // movimiento en el mismo lugar. La ventana lleva su sombra (la pone la escena: ffmpeg solo pega el video)
  const CLIPS = DATOS.__clips || []
  for (const c of CLIPS) {
    const im = new Image()
    im.src = `./img/${encodeURIComponent(c.img)}`
    await im.decode().then(() => (c.poster = im)).catch(() => {})
  }
  const dibujarClips = (ctx, t, W, H) => {
    for (const c of CLIPS) {
      if (t < c.t0 || t > c.t1) continue
      const a = c.modo === 'completa' ? U.limitar((t - c.t0) / 0.2) : Math.min(U.limitar((t - c.t0) / 0.2), U.limitar((c.t1 - t) / 0.15))
      const x = c.x * W, y = c.y * H, w = c.w * W, h = c.h * H, R = c.radio * Math.min(W, H)
      ctx.save()
      ctx.globalAlpha = a
      if (c.modo === 'ventana') {
        ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 50 * (Math.min(W, H) / 1080); ctx.shadowOffsetY = 18 * (Math.min(W, H) / 1080)
        ctx.beginPath(); ctx.roundRect(x, y, w, h, R); ctx.fillStyle = '#000'; ctx.fill()
        ctx.shadowColor = 'transparent'
        ctx.clip()
      }
      if (c.poster) {
        if (c.modo === 'capa') ctx.drawImage(c.poster, x, y, w, h)
        else {
          // como object-fit: cover (igual que el crop de ffmpeg)
          const k = Math.max(w / c.poster.naturalWidth, h / c.poster.naturalHeight)
          const pw = c.poster.naturalWidth * k, ph = c.poster.naturalHeight * k
          if (c.modo === 'pantalla') {
            const g = ctx.createLinearGradient(0, y, 0, y + h)
            const b = 0.12
            if (c.funde === 'arriba') { g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(b, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,1)') }
            else { g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1 - b, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)') }
            // el fundido con el fondo: se dibuja aparte y se recorta con el degradado
            const off = new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)))
            const o = off.getContext('2d')
            o.drawImage(c.poster, (w - pw) / 2, (h - ph) / 2, pw, ph)
            o.globalCompositeOperation = 'destination-in'
            o.fillStyle = g
            o.translate(0, -y)
            o.fillRect(0, y, w, h)
            ctx.drawImage(off, x, y)
          } else ctx.drawImage(c.poster, x + (w - pw) / 2, y + (h - ph) / 2, pw, ph)
        }
      }
      ctx.restore()
    }
  }
  const palabras = DATOS.__palabras || []
  const cuandoDice = (texto, desde) => {
    const b = normal(String(texto || '')).split(' ')[0]
    const w = b && palabras.find((x) => x.inicio >= desde - 0.05 && normal(x.texto) === b)
    return w ? w.inicio : null
  }
  const conTarjeta = L.momentos.filter((m) => m.datos.tarjeta).map((m) => {
    const tj = m.datos.tarjeta
    const en = tj.tipo === 'prueba' ? cuandoDice(tj.subraya, m.t0) ?? m.t0 + 0.4 : tj.tipo === 'cifra' ? m.t0 + 0.15 : null
    const no = tj.tipo === 'boton' && tj.no ? cuandoDice(tj.no, m.t0) : null
    return { m, tj, en, no }
  })
  // ---- el titular del gancho: la primera frase de la voz (o `titular`), enorme y en mayúsculas, entera en el primer
  // medio segundo (una palabra cada 3 cuadros aunque la voz vaya más lenta), la última del color de la luz
  const limpiaT = (w) => normal(String(w)).replace(/ /g, '')
  const TITULAR = (() => {
    if (!palabras.length) return null
    let n, textos
    if (DATOS.titular) { textos = String(DATOS.titular).split(/\s+/).filter((w) => limpiaT(w)); n = textos.length }
    else {
      n = palabras.findIndex((p) => /[.!?¿¡]$/.test(p.texto)) + 1
      if (n <= 0 || n > 10) return null
      textos = palabras.slice(0, n).map((p) => p.texto)
    }
    const lista = textos.map((w, k) => ({ t: w.replace(/[.,;:!?¿¡«»"]/g, '').toLocaleUpperCase('es'), desde: Math.min(palabras[Math.min(k, palabras.length - 1)].inicio - 1 / 30, (k * 3) / 30) }))
    return { palabras: lista, hasta: palabras[Math.min(n, palabras.length) - 1].fin + 10 / 30 }
  })()
  // ---- el contador vivo: un número que corre con la historia (`contador` arriba y `cuenta` en los momentos)
  const CUENTAS = L.momentos.filter((m) => typeof m.datos.cuenta === 'number').map((m) => ({ desde: m.t0, valor: m.datos.cuenta }))
  const CIFRAS = conTarjeta.filter((x) => x.tj.tipo === 'cifra').map((x) => [x.m.t0, x.m.t1])
  // ---- el personaje: un sticker (una imagen por pose, con la boca cerrada y abierta) que habla con la voz
  const PJ = DATOS.__personaje
  const fotos = {}
  if (PJ) for (const [pose, b] of Object.entries(PJ.poses)) for (const [k, src] of Object.entries(b)) {
    const im = new Image()
    im.src = `./${src}`
    await im.decode().then(() => ((fotos[pose] ||= {})[k] = im)).catch(() => {})
  }
  const REMATES = new Set(['ladra', 'lentes', 'susto', 'tapa'])
  const tramosPJ = []
  if (PJ) {
    const primera = PJ.poses.normal ? 'normal' : Object.keys(PJ.poses)[0]
    tramosPJ.push({ desde: 0, pose: L.momentos.find((m) => m.datos.pose)?.t0 === 0 ? L.momentos[0].datos.pose : primera })
    for (const m of L.momentos) if (m.datos.pose && m.t0 > 0 && PJ.poses[m.datos.pose]) tramosPJ.push({ desde: m.t0, pose: m.datos.pose, esquina: ['primer', 'detalle'].includes(m.datos.camara?.plano) })
  }
  // la boca: abierta en las sílabas que suenan (con un poco de histéresis y dos cuadros mínimo, para que no parpadee)
  const BOCA = DATOS.__boca || { fps: 30, valores: [] }
  const ABIERTA = []
  { let abre = false, desde = -2
    for (let f = 0; f < BOCA.valores.length; f++) {
      const nivel = ((BOCA.valores[f] ?? 0) + (BOCA.valores[f + 1] ?? 0)) / 2
      if ((abre ? nivel < 0.2 : nivel > 0.35) && f - desde >= 2) { abre = !abre; desde = f }
      ABIERTA.push(abre)
    } }
  const nivelVoz = (t) => { const f = Math.round(t * BOCA.fps); let sm = 0; for (let k = -1; k <= 2; k++) sm += BOCA.valores[f + k] ?? 0; return sm / 4 }
  const chueco = (sem, max = 3.5) => { const x = Math.sin(sem * 12.9898 + 78.233) * 43758.5453; return ((x - Math.floor(x)) * 2 - 1) * max }
  const esquinaEn = (t) => {
    let k = 0
    for (const m of L.momentos) {
      const esq = ['primer', 'detalle'].includes(m.datos.camara?.plano) ? 1 : 0
      if (t >= m.t0) k = esq * U.limitar((t - m.t0) / 0.3) + (1 - U.limitar((t - m.t0) / 0.3)) * k
    }
    return k
  }
  const bez = (x1, y1, x2, y2) => (x) => { let t = x; for (let i = 0; i < 8; i++) { const cx = 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3 - x, dd = 3 * x1 * (1 - t) ** 2 + 6 * (x2 - x1) * t * (1 - t) + 3 * (1 - x2) * t * t; if (Math.abs(dd) < 1e-6) break; t = Math.min(1, Math.max(0, t - cx / dd)) } return 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3 }
  const curva = bez(0.2, 0.7, 0.2, 1)
  E.encima((ctx, t, W, H) => {
    const tema = temaEn(t)
    const fondo = '#' + tema.color.getHexString()
    // el mundo se funde con el fondo donde va el texto: arriba y abajo en vertical; en horizontal, el tercio de abajo
    const g = VERTICAL ? ctx.createLinearGradient(0, 0, 0, H) : ctx.createLinearGradient(0, 0, 0, H)
    if (VERTICAL) { g.addColorStop(0, fondo); g.addColorStop(0.11, fondo); g.addColorStop(0.25, fondo + '00'); g.addColorStop(PJ ? 0.74 : 0.86, fondo + '00'); g.addColorStop(PJ ? 0.96 : 1, fondo) }
    else { g.addColorStop(0, fondo + '00'); g.addColorStop(0.66, fondo + '00'); g.addColorStop(0.8, fondo); g.addColorStop(1, fondo) }
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
    // el cierre de la marca: ya terminó la voz; solo el logo, a pantalla completa, sin texto (antes el agente lo ponía
    // como un clip mientras hablaba, con los subtítulos y el degradado encima)
    if (L.cierre && t >= L.cierre.t0) {
      const a = U.limitar((t - L.cierre.t0) / 0.3)
      ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = DATOS.cierre?.fondo || '#000000'; ctx.fillRect(0, 0, W, H); ctx.restore()
      dibujarClips(ctx, t, W, H)
      return
    }
    // los clips de este momento (su primer cuadro; el video va encima después del render)
    dibujarClips(ctx, t, W, H)
    // las tarjetas: clavadas sobre su cosa, dentro de la franja del mundo; entran desenfocadas y un poco grandes
    const Et = Math.min(W, H) / 1080
    const col = coloresDe(fondo, tema.claro)
    for (const x of conTarjeta) {
      if (t < x.m.t0 || t > x.m.t1 + 0.25) continue
      const a = U.resorte(t - x.m.t0 - 0.05, 2.1, 0.75)
      const sale = U.limitar((t - x.m.t1) / 0.2)
      if (a <= 0 || sale >= 1) continue
      // Las fuentes y los recursos ya están cargados. La geometría sólo depende del lienzo.
      if (x.ancho !== W || x.alto !== H) {
        x.tam = dibujar(ctx, x.tj, { E: Et, medir: true, imgs, iconos: ICONOS2D, col, t, anchoMax: W * 0.86, altoMax: H * 0.36 })
        x.ancho = W
        x.alto = H
      }
      const tam = x.tam
      const arriba = VERTICAL ? H * 0.25 : H * 0.06, abajo = VERTICAL ? H * 0.84 : H * 0.64
      const esc = Math.min(1.08 - 0.08 * Math.min(1, a), (W - 48 * Et) / tam.w, (abajo - arriba) / tam.h)
      const ancho = tam.w * esc, alto = tam.h * esc
      let cx = W / 2, cy = VERTICAL ? H * 0.5 : H * 0.42
      const o = x.m.foco && cosas[x.m.foco]
      const v = o && visitaEn(L, o.id, t)
      if (o && v) {
        const q = new THREE.Vector3(v.p[0], o.alto + 0.15, v.p[2]).project(E.camera)
        cx = (q.x * 0.5 + 0.5) * W
        cy = (-q.y * 0.5 + 0.5) * H - alto / 2 - 16 * Et
      }
      const px = Math.min(W - ancho - 24 * Et, Math.max(24 * Et, cx - ancho / 2))
      const py = Math.min(abajo - alto, Math.max(arriba, cy - alto / 2))
      ctx.save()
      ctx.globalAlpha = Math.min(1, a * 1.6) * (1 - sale)
      const borroso = (1 - Math.min(1, a * 1.15)) * 14 + sale * 12
      if (borroso > 0.3) ctx.filter = `blur(${borroso * Et}px)`
      ctx.translate(px + ancho / 2, py + alto / 2 + (1 - Math.min(1, a)) * 24 * Et)
      ctx.scale(esc, esc)
      ctx.translate(-tam.w / 2, -tam.h / 2)
      dibujar(ctx, x.tj, { E: Et, col, t, imgs, iconos: ICONOS2D, en: x.en, no: x.no, anchoMax: W * 0.86, altoMax: H * 0.36 })
      ctx.restore()
    }
    // el texto
    const E1 = Math.min(W, H) / 1080, TAM = 74 * E1, RENGLON = 86 * E1, ESP = TAM * 0.27, ICON = TAM * 1.12
    const ZONA = VERTICAL ? { x: W / 2, centro: (330 / 1920) * H, ancho: 940 * E1 } : { x: W / 2, centro: (862 / 1080) * H, ancho: 1600 * E1 }
    // el personaje: abajo (en horizontal, en el tercio de la derecha), entra de golpe desde abajo y habla con la voz
    if (PJ && tramosPJ.length) {
      const i = Math.max(0, tramosPJ.findLastIndex((x) => x.desde <= t))
      const tr = tramosPJ[i], b = fotos[tr.pose] || fotos[tramosPJ[0].pose]
      if (b?.cerrada) {
        const lado = 600 * E1
        const subida = U.resorte(t, 2.48, 0.6)
        const golpe = i > 0 ? U.resorte(t - tr.desde, 3.63, 0.44) : 1
        const fuerte = REMATES.has(tr.pose) ? 2 : 1
        const zoom = i > 0 && REMATES.has(tr.pose) ? Math.min(U.suave(0, 5 / 30, t - tr.desde), 1 - U.suave(20 / 30, 28 / 30, t - tr.desde)) : 0
        const nivel = nivelVoz(t)
        const rincon = esquinaEn(t)
        const escala = (1 + 0.12 * fuerte * (1 - golpe)) * (1 + nivel * 0.035) * (1 + 0.18 * zoom) * (1 - 0.32 * rincon)
        const giro = chueco(i + 3, 3) + (1 - golpe) * 6 * fuerte
        const x = (VERTICAL ? W / 2 : W * (1580 / 1920)) + rincon * (VERTICAL ? 330 * E1 : 120 * E1)
        const abajo = H + 40 * E1 + (1 - Math.min(1, subida)) * lado - nivel * 16 * E1 - zoom * 70 * E1 + rincon * lado * 0.06
        const foto = b.abierta && ABIERTA[Math.round(t * BOCA.fps)] ? b.abierta : b.cerrada
        ctx.save()
        ctx.translate(x, abajo)
        ctx.rotate((giro * Math.PI) / 180)
        ctx.scale(escala, escala)
        const borde = Number(PJ.borde || 0) * E1
        ctx.filter = (borde ? [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a2, b2]) => `drop-shadow(${a2 * borde}px ${b2 * borde}px 0 #fff)`).join(' ') + ' ' : '') + `drop-shadow(0 ${18 * E1}px ${24 * E1}px rgba(0,0,0,0.5))`
        const k = lado / Math.max(foto.naturalWidth, foto.naturalHeight)
        ctx.drawImage(foto, -foto.naturalWidth * k / 2, -foto.naturalHeight * k, foto.naturalWidth * k, foto.naturalHeight * k)
        ctx.restore()
      }
    }
    // el titular (mientras se ve, el texto de abajo no)
    if (TITULAR && !SIN_TEXTO && t <= TITULAR.hasta + 0.2) {
      const sale = 1 - U.limitar((t - TITULAR.hasta) / 0.2)
      let T = 132 * E1
      ctx.font = `800 ${T}px FigtreeSubs, sans-serif`
      const anchoTotal = (k) => { ctx.font = `800 ${k}px FigtreeSubs, sans-serif`; return TITULAR.palabras.reduce((a2, p) => a2 + ctx.measureText(p.t).width + k * 0.28, 0) }
      while (T > 70 * E1 && anchoTotal(T) > ZONA.ancho * 1.75) T -= 4 * E1
      ctx.font = `800 ${T}px FigtreeSubs, sans-serif`
      const reng = [[]]
      let us = 0
      for (const p of TITULAR.palabras) {
        const w = ctx.measureText(p.t).width
        if (us + w > ZONA.ancho && reng.at(-1).length) { reng.push([]); us = 0 }
        reng.at(-1).push({ ...p, w }); us += w + T * 0.28
      }
      const ultima = TITULAR.palabras.length - 1
      let k = -1
      const top = ZONA.centro - T * 0.62 - (reng.length > 1 ? T * 0.6 : 0)
      ctx.save()
      ctx.globalAlpha = sale
      reng.forEach((r, ri) => {
        const total = r.reduce((a2, p) => a2 + p.w, 0) + T * 0.28 * (r.length - 1)
        let x = ZONA.x - total / 2
        const y = top + ri * T * 1.05
        for (const p of r) {
          k++
          const a = U.resorte(t - p.desde, 3.05, 0.48)
          if (t >= p.desde) {
            ctx.save()
            ctx.globalAlpha = sale * Math.min(1, a * 2)
            const sc = (1.25 - 0.25 * a) * (0.9 + 0.1 * sale)
            ctx.translate(x + p.w / 2, y + T / 2 + (1 - a) * T * 0.25)
            ctx.rotate(((1 - a) * -4 * Math.PI) / 180)
            ctx.scale(sc, sc)
            ctx.font = `800 ${T}px FigtreeSubs, sans-serif`
            ctx.textBaseline = 'middle'
            ctx.lineJoin = 'round'
            ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 30 * E1; ctx.shadowOffsetY = 10 * E1
            ctx.lineWidth = T * 0.076 * 2; ctx.strokeStyle = '#111111'
            ctx.strokeText(p.t, -p.w / 2, 0)
            ctx.shadowColor = 'transparent'
            ctx.fillStyle = k === ultima ? pal.luz : '#ffffff'
            ctx.fillText(p.t, -p.w / 2, 0)
            ctx.restore()
          }
          x += p.w + T * 0.28
        }
      })
      ctx.restore()
      return
    }
    // el contador, debajo del texto (con una cifra en pantalla se esconde: dos números a la vez no se leen)
    const cont = DATOS.contador
    const entraC = Math.max(CUENTAS[0]?.desde ?? Infinity, TITULAR ? TITULAR.hasta + 0.2 : 0)
    const conContador = Boolean(cont && CUENTAS.length && t >= entraC && t < CIERRE)
    if (conContador) {
      let valor = CUENTAS[0].valor
      for (let k = 1; k < CUENTAS.length; k++) {
        if (t < CUENTAS[k].desde) break
        const q = U.limitar((t - CUENTAS[k].desde) / 0.8)
        valor = CUENTAS[k - 1].valor + (CUENTAS[k].valor - CUENTAS[k - 1].valor) * (1 - (1 - q) ** 3)
      }
      const oculto = CIFRAS.some(([a2, b2]) => t >= a2 - 0.1 && t < b2 + 0.1)
      const entra = U.limitar((t - entraC) / (8 / 30)) * (oculto ? 0 : 1)
      if (entra > 0) {
        const colorC = cont.color ? SIGNIFICA[cont.color] ?? cont.color : pal.luz
        const dec = Number(cont.decimales ?? 0)
        const texto = (cont.prefijo ?? '') + valor.toLocaleString('es-MX', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + (cont.sufijo ?? '')
        const yC = VERTICAL ? H * 0.24 : H * 0.05
        ctx.save()
        ctx.globalAlpha = entra
        ctx.textAlign = 'center'
        ctx.textBaseline = 'top'
        ctx.font = `800 ${30 * E1}px FigtreeSubs, sans-serif`
        ctx.letterSpacing = `${0.18 * 30 * E1}px`
        ctx.fillStyle = tema.claro ? 'rgba(17,17,17,0.7)' : 'rgba(255,255,255,0.7)'
        ctx.fillText(String(cont.nota || '').toLocaleUpperCase('es'), ZONA.x, yC)
        ctx.letterSpacing = '0px'
        ctx.font = `700 ${120 * E1}px Consolas, 'SF Mono', Menlo, monospace`
        ctx.shadowColor = colorC + '66'; ctx.shadowBlur = 30 * E1
        ctx.fillStyle = colorC
        ctx.fillText(texto, ZONA.x, yC + 40 * E1)
        ctx.restore()
      }
    }
    if (SIN_TEXTO) return
    const n = frases.findLastIndex((f) => f.p[0].a - 1 / 30 <= t)
    if (n < 0) return
    const f = frases[n]
    // como Sloth: la negrita y la caja son las que marca subtitulos.txt (*negrita*, [caja]); sin marcas, todo es relleno
    const fichas = f.p.map((w) => {
      const clave = Boolean(w.k || w.c) // la de la caja también va en negrita, como en Sloth
      ctx.font = `${clave ? 800 : 600} ${TAM}px FigtreeSubs, sans-serif`
      const icono = w.i && ICONOS2D[w.i] ? w.i : null
      return { ...w, clave, icono, ancho: ctx.measureText(w.w).width - TAM * 0.01 * w.w.length + (icono ? ICON : 0) }
    })
    const todos = [[]]
    let usado = 0
    fichas.forEach((fi, i) => {
      const extra = (todos.at(-1).length ? ESP : 0) + fi.ancho
      if (usado + extra > ZONA.ancho && todos.at(-1).length) { todos.push([]); usado = 0 }
      todos.at(-1).push(i)
      usado += (todos.at(-1).length > 1 ? ESP : 0) + fi.ancho
    })
    // una frase larga va por páginas de dos renglones (la que se está diciendo): cuatro renglones tapaban la tarjeta
    const paginas = []
    for (let k = 0; k < todos.length; k += 2) paginas.push(todos.slice(k, k + 2))
    const pag = Math.max(0, paginas.findLastIndex((pg) => fichas[pg[0][0]].a - 1 / 30 <= t))
    const renglones = paginas[pag]
    const color = tema.claro ? '#111111' : '#ffffff'
    const avance = (fi) => curva(U.limitar((t - (fi.a - 1 / 30)) / (5 / 30)))
    renglones.forEach((r, ri) => {
      let visible = 0
      r.forEach((i, k) => (visible += avance(fichas[i]) * (fichas[i].ancho + (k ? ESP : 0))))
      let x = ZONA.x - visible / 2
      // con contador debajo, los renglones de más crecen hacia arriba
      const y = ZONA.centro - TAM / 2 + (ri - (conContador ? renglones.length - 1 : 0)) * RENGLON
      r.forEach((i, k) => {
        const fi = fichas[i], a = avance(fi)
        const izq = x + (k ? ESP * a : 0)
        x += a * (fi.ancho + (k ? ESP : 0))
        if (a <= 0) return
        if (fi.c) {
          const pad = 10 * E1
          ctx.save()
          ctx.globalAlpha = a
          ctx.fillStyle = 'rgba(47,128,237,0.16)'
          ctx.fillRect(izq - pad, y - 2 * E1, fi.ancho + pad * 2, TAM * 1.12 + 4 * E1)
          ctx.strokeStyle = '#2f80ed'; ctx.lineWidth = 3 * E1
          ctx.strokeRect(izq - pad, y - 2 * E1, fi.ancho + pad * 2, TAM * 1.12 + 4 * E1)
          const s = U.limitar((a - 0.3) / 0.7)
          ctx.fillStyle = '#2f80ed'
          for (const [cx, cy] of [[izq - pad, y - 2 * E1], [izq + fi.ancho + pad, y + TAM * 1.12 + 2 * E1]]) { ctx.beginPath(); ctx.arc(cx, cy, 8.5 * E1 * s, 0, 7); ctx.fill() }
          ctx.restore()
        }
        ctx.save()
        ctx.globalAlpha = a * (fi.clave ? 1 : 0.74)
        ctx.filter = `blur(${(1 - a) * 12 * E1}px)`
        const yy = y + (1 - a) * 10 * E1
        let xx = izq
        if (fi.icono) {
          const lado = TAM * 0.92
          ctx.save()
          ctx.translate(xx, yy + TAM * 0.14)
          const ic = ICONOS2D[fi.icono], vb = ic.vb || 24
          ctx.scale(lado / vb, lado / vb)
          ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
          for (const p of ic) ic.relleno ? ctx.fill(p) : ctx.stroke(p)
          ctx.restore()
          xx += ICON
        }
        ctx.font = `${fi.clave ? 800 : 600} ${TAM}px FigtreeSubs, sans-serif`
        ctx.textBaseline = 'top'
        ctx.fillStyle = color
        ctx.fillText(fi.w, xx, yy + TAM * 0.05)
        ctx.restore()
      })
    })
  })

  // ---- cada cuadro
  const gris = new THREE.Color('#8a8f98')
  E.alActualizar((t) => {
    const tema = temaEn(t)
    const base = antesDeLaCurva(tema.color)
    scene.background.copy(base)
    scene.fog.color.copy(base)
    piso.material.color.copy(base)
    // la cuadrícula, apenas: el fondo con un 7 % de blanco (oscuro) o un 8 % de negro (claro), como en Sloth
    if (rejilla) rejilla.material.color.copy(antesDeLaCurva(tema.color.clone().lerp(new THREE.Color(tema.claro ? '#000000' : '#ffffff'), tema.claro ? 0.084 : 0.067)))
    sombras.material.opacity = tema.claro ? 0.2 : 0.5
    const momento = L.momentos.find((m) => t >= m.t0 && t < m.t1) ?? L.momentos.at(-1)
    for (const o of Object.values(cosas)) {
      const v = visitaEn(L, o.id, t)
      o.grupo.visible = Boolean(v)
      if (!v) continue
      // entra con un golpe de resorte en su palabra (y vuelve igual en cada visita nueva)
      const e = U.resorte(t - v.desde, 2.4, 0.45)
      o.grupo.position.set(v.p[0], 0, v.p[2])
      const junta = enFila[o.id] ? juntaEn(t) : 0
      if (junta > 0) o.grupo.position.lerp(new THREE.Vector3(...enFila[o.id]), junta)
      o.grupo.scale.setScalar(Math.max(0.001, e))
      // lo que hace una y otra vez (golpea, late, tiembla, gira, salta), desde el momento que lo pide
      let accion = null, desde = 0
      // la acción dura su momento, como en Sloth (la boca que temblaba en «No te mientas» seguía temblando hasta el final)
      for (const m of L.momentos) if (m.t0 <= t && t < m.t1 && m.datos.cosa === o.id && m.datos.accion) { accion = m.datos.accion; desde = m.t0 }
      o.cuerpo.position.y = 0; o.cuerpo.rotation.x = 0; o.cuerpo.rotation.z = 0
      const s = t - desde
      if (accion === 'late') o.cuerpo.scale.setScalar(1 + 0.07 * Math.max(0, Math.sin(s * 7.5)) ** 3)
      else o.cuerpo.scale.setScalar(1)
      if (accion === 'golpea') o.cuerpo.rotation.z = -0.35 * Math.max(0, Math.sin(s * 6)) ** 4
      if (accion === 'tiembla') { o.cuerpo.position.x = Math.sin(s * 53) * 0.025; o.cuerpo.rotation.z = Math.sin(s * 41) * 0.03 }
      if (accion === 'gira') o.cuerpo.rotation.y = ((Number(o.c.giro) || 0) * Math.PI) / 180 + s * 1.6
      if (accion === 'salta') o.cuerpo.position.y = Math.abs(Math.sin(s * 4)) * 0.3
      // flota apenas (los íconos), y lo que no es de este momento se queda atrás, apagado; lo desmentido, gris
      if (o.c.icono) o.cuerpo.position.y += Math.sin(t * 1.7 + v.p[0]) * 0.04
      const activo = momento?.foco === o.id
      const esGris = L.momentos.some((m) => m.t0 <= t && m.datos.cosa === o.id && m.datos.gris)
      const apaga = esGris ? 0.9 : activo ? 0 : 0.55
      for (const x of o.mallas) x.m.color.copy(x.color).lerp(esGris ? gris : tema.color, apaga * (esGris ? 1 : 0.6))
      if (o.obj.userData.M?.animar) o.obj.userData.M.animar(o.obj.userData.modelo, t, propsEn(L, o.id, o.c, t, (dt) => U.resorte(dt, 1.6, 0.8)))
    }
    const c = camaraEn(t)
    // una imagen es plana: siempre de frente a la cámara (de lado era una raya)
    for (const o of Object.values(cosas)) if (o.c.imagen && o.grupo.visible) o.cuerpo.rotation.y = Math.atan2(c.pos.x - o.grupo.position.x, c.pos.z - o.grupo.position.z)
    // la niebla empieza detrás de lo que se mira: eso queda nítido y lo lejano se funde con el fondo
    const d = c.pos.distanceTo(c.mira)
    scene.fog.near = d * 1.05
    scene.fog.far = d * 2.3 + 4
    E.camara(c.pos.toArray(), c.mira.toArray(), c.fov)
    E.enfoque(c.mira.toArray(), 0.012)
    // las luces siguen a lo que se mira, con la luz de la escena
    const l = luzEn(t), k = tema.claro ? 1 : 0, m = c.mira
    principal.position.set(m.x + 3.5, m.y + l.alto, m.z + 6); principal.target.position.copy(m); principal.target.updateMatrixWorld()
    principal.color.set(l.principal); principal.intensity = Math.max(0.3, l.fuerza - 0.6 * k)
    contra.position.set(m.x - 6, m.y + 3, m.z - 6); contra.target.position.copy(m); contra.target.updateMatrixWorld()
    contra.color.set(l.contra); contra.intensity = Math.max(0, l.contraFuerza - 1.8 * k * (l.contraFuerza / 2.6))
    relleno.intensity = l.cielo + 0.6 * k
    // el estudio se refleja más, como en Sloth: los labios y el plástico se ven claros y suaves, no oscuros
    scene.environmentIntensity = 0.75 + 0.25 * k
  })
}
