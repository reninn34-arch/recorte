// piezas.js — el kit de la tarjeta «Cine 3D»: piezas de calidad de comercial para que la escena se arme con lo que ya
// está afinado (texturas, materiales, luces, lugares, cámaras, el corte técnico) y el agente gaste su esfuerzo en lo
// propio de la historia: el objeto, sus detalles, cómo se mueve y cómo se cuenta. Todo es opcional: se usa, se cambia o
// se deja de lado. Los valores salen de lo que funcionó (la lavadora con corte técnico de Tecnoviq Clean).
//
//   import * as K from './piezas.js'
//   const tex = K.texturas(), mat = K.materiales({ tex })
//   const luz = K.luces(E, 'producto')            // y en cada cuadro: luz.mirar([x, y, z])
//   K.estudio(E, { fondo: '#0b1f3a' })            // o K.cuarto(E, …) / K.exterior(E, …)
//   const cam = K.recorrido([[0, [0, 1.5, 2.4], [0, 0.5, 0]], [4, [0.3, 1.2, 1.6], [0, 0.6, 0.3]]])
//   const c = K.corte(E, { normal: [-1, 0, 0] })   // mat con { planos: c.planos }; en cada cuadro c.abrir(0..1)
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { U } from './escenario.js'

export { RoundedBoxGeometry }

// ------------------------------------------------------------------------------------------------ texturas
/** Texturas hechas en un lienzo (deterministas): acero perforado, acero cepillado, madera, azulejo, tela de rizo, concreto, halo. */
export function texturas(semilla = 7) {
  const r = U.azar(semilla)
  return {
    aceroPerforado: U.lienzo(1024, 512, (ctx, w, h) => {
      ctx.fillStyle = '#c8ced3'; ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 1400; i++) { ctx.fillStyle = `rgba(${r() < 0.5 ? 255 : 120},${r() < 0.5 ? 255 : 128},${r() < 0.5 ? 255 : 135},0.05)`; ctx.fillRect(0, r() * h, w, 1) }
      ctx.fillStyle = '#2a2f35'
      for (let y = 16; y < h; y += 32) for (let x = (y / 32) % 2 ? 16 : 0; x < w; x += 32) { ctx.beginPath(); ctx.arc(x, y, 5, 0, 6.283); ctx.fill() }
    }, { repetir: [6, 2] }),
    aceroCepillado: U.lienzo(1024, 256, (ctx, w, h) => {
      ctx.fillStyle = '#c9cfd4'; ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 2200; i++) { ctx.fillStyle = `rgba(${r() < 0.5 ? 255 : 110},${r() < 0.5 ? 255 : 118},${r() < 0.5 ? 255 : 126},0.06)`; ctx.fillRect(0, r() * h, w, 1) }
    }, { repetir: [3, 3] }),
    madera: U.lienzo(1024, 1024, (ctx, w, h) => {
      for (let i = 0; i < 8; i++) {
        const b = 150 + r() * 30; ctx.fillStyle = `rgb(${b + 40},${b + 18},${b - 12})`; ctx.fillRect(0, (i * h) / 8, w, h / 8)
        for (let k = 0; k < 120; k++) { ctx.fillStyle = `rgba(90,60,30,${0.04 + r() * 0.05})`; ctx.fillRect(0, (i * h) / 8 + r() * (h / 8), w, 1 + r() * 2) }
        ctx.fillStyle = 'rgba(60,40,20,0.35)'; ctx.fillRect(0, (i * h) / 8, w, 2)
      }
    }, { repetir: [3, 3] }),
    azulejo: U.lienzo(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#c9d3d8'; ctx.fillRect(0, 0, w, h)
      for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) { ctx.fillStyle = '#eef2f4'; ctx.fillRect(x * 128 + (y % 2 ? 64 : 0) - 64 + 3, y * 64 + 3, 122, 58); ctx.fillRect(x * 128 + (y % 2 ? 64 : 0) + 64 + 3, y * 64 + 3, 122, 58) }
    }, { repetir: [6, 2] }),
    tela: U.lienzo(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#d8e4ee'; ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 5000; i++) { const v = 200 + r() * 55; ctx.fillStyle = `rgb(${v - 8},${v},${v + 6})`; ctx.fillRect(r() * w, r() * h, 2, 2) }
    }, { repetir: [3, 3] }),
    concreto: U.lienzo(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#9a9ea2'; ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 9000; i++) { const v = 120 + r() * 70; ctx.fillStyle = `rgba(${v},${v},${v + 3},0.25)`; ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2) }
    }, { repetir: [4, 4] }),
    halo: U.lienzo(256, 256, (ctx, w) => {
      const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2)
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, w)
    }),
  }
}

// ------------------------------------------------------------------------------------------------ materiales
/**
 * Materiales de producto (MeshPhysicalMaterial afinado): esmalte (electrodoméstico), plastico, plasticoMate, cromo,
 * acero (perforado), aceroCepillado, goma, vidrio, negro (brillante), madera, tela, ceramica, cobre, oro, emisor(color).
 * op.tex: las de texturas(); op.planos: los planos del corte técnico (lo de dentro se ve por las dos caras).
 */
export function materiales(op = {}) {
  const tex = op.tex || texturas()
  const planos = op.planos || null
  const M = (p) => { const m = new THREE.MeshPhysicalMaterial(p); if (planos) { m.clippingPlanes = planos; m.clipShadows = true; m.side = THREE.DoubleSide } return m }
  return {
    M,
    esmalte: M({ color: '#f3f5f7', roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 }),
    plastico: M({ color: '#e7ebee', roughness: 0.45 }),
    plasticoMate: M({ color: '#8e98a2', roughness: 0.6 }),
    cromo: M({ color: '#dfe4e8', metalness: 1, roughness: 0.14 }),
    acero: M({ color: '#ffffff', map: tex.aceroPerforado, metalness: 0.95, roughness: 0.3 }),
    aceroCepillado: M({ color: '#ffffff', map: tex.aceroCepillado, metalness: 1, roughness: 0.28 }),
    goma: M({ color: '#3a4047', roughness: 0.72 }),
    vidrio: M({ color: '#d4ecf5', roughness: 0.04, transparent: true, opacity: 0.2, metalness: 0, clearcoat: 1, depthWrite: false }),
    negro: M({ color: '#151a20', roughness: 0.25, clearcoat: 1 }),
    madera: M({ color: '#ffffff', map: tex.madera, roughness: 0.55 }),
    tela: M({ color: '#f1efe9', map: tex.tela, roughness: 0.95, sheen: 1 }),
    ceramica: M({ color: '#f4f4f2', roughness: 0.18, clearcoat: 0.8 }),
    cobre: M({ color: '#b87333', metalness: 1, roughness: 0.35 }),
    oro: M({ color: '#e0b45a', metalness: 1, roughness: 0.25 }),
    /** Algo que brilla (una pantalla, un led): su color multiplicado, sin luz. */
    emisor: (color, fuerza = 2.2) => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(fuerza) }); if (planos) m.clippingPlanes = planos; return m },
  }
}

// ------------------------------------------------------------------------------------------------ luces
/** Las luces de cada tipo de plano (las tres de siempre: cambiar cuántas hay recompila los materiales). */
const LUCES = {
  producto: { entorno: { arriba: '#e9eef2', horizonte: '#c9d3da', abajo: '#6f6a62', paneles: [{ pos: [-6, 4, 4], tam: [5, 4], color: '#fff4e6', potencia: 5 }, { pos: [3, 8, 3], tam: [6, 3], color: '#ffffff', potencia: 3 }, { pos: [5, 2, -5], tam: [3, 3], color: '#bfe9ff', potencia: 2 }] }, sol: ['#fff1df', 2.4], cielo: ['#eaf2f8', 0.8], clave: ['#f2f7ff', 14], contra: ['#7fe0e6', 10], fondo: 1.0 },
  hogar: { entorno: { arriba: '#f4efe6', horizonte: '#d9d2c4', abajo: '#7a6c5c', paneles: [{ pos: [-5, 3, 3], tam: [4, 3], color: '#fff4e0', potencia: 6 }, { pos: [3, 6, 2], tam: [5, 3], color: '#ffffff', potencia: 2 }] }, sol: ['#fff1da', 2.8], cielo: ['#f1ece2', 0.9], clave: ['#fff6ea', 6], contra: ['#cfe2ff', 4], fondo: 1.0 },
  noche: { entorno: { arriba: '#1b2a44', horizonte: '#0e1a2e', abajo: '#05080f', paneles: [{ pos: [-6, 4, 4], tam: [5, 4], color: '#9fb6ff', potencia: 2.5 }, { pos: [5, 2, -5], tam: [3, 3], color: '#ffb347', potencia: 3 }] }, sol: ['#9fb6ff', 0.9], cielo: ['#2a3d63', 0.25], clave: ['#cfe0ff', 18], contra: ['#ffb347', 22], fondo: 0.45 },
  dramatica: { entorno: { arriba: '#202330', horizonte: '#121420', abajo: '#05060a', paneles: [{ pos: [-4, 6, 2], tam: [2, 6], color: '#ffffff', potencia: 6 }] }, sol: ['#ffffff', 0.6], cielo: ['#1a1d28', 0.1], clave: ['#ffffff', 26], contra: ['#7fe0e6', 26], fondo: 0.35 },
  exterior: { entorno: { arriba: '#8fbfff', horizonte: '#dfeaf5', abajo: '#6d7a5a', paneles: [{ pos: [4, 9, 3], tam: [4, 4], color: '#fff6e0', potencia: 8 }] }, sol: ['#fff1da', 3.2], cielo: ['#cfe3ff', 1.0], clave: ['#ffffff', 0], contra: ['#ffe2b0', 4], fondo: 1.0 },
}
export const NOMBRES_LUCES = Object.keys(LUCES)

/**
 * Las luces de un plano de comercial: el entorno que se refleja, un sol con sombra suave, la luz de cielo (sombras de
 * contacto), una clave y un contraluz que recortan el objeto. `mirar(p)` las apunta a lo que se mira (llámalo en cada
 * cuadro con lo que enfoca la cámara); `poner(preset, k)` cambia a otra luz (k de 0 a 1 para mezclarlas en un paso).
 */
export function luces(E, preset = 'producto', op = {}) {
  const P = LUCES[preset] || LUCES.producto
  E.entorno({ ...P.entorno, intensidad: 1 })
  const sol = E.sol({ desde: [-2.4, 3.2, 2.8], hacia: [0, 0.5, 0], color: P.sol[0], potencia: P.sol[1], cubre: op.cubre ?? 2.2, suave: 0.6, mapa: 2048 })
  const cielo = E.cielo({ color: P.cielo[0], potencia: P.cielo[1], cubre: op.cubre ?? 2.2, centro: op.centro || [0, 0.4, 0] })
  const clave = E.foco({ desde: [1.6, 2.3, 1.8], hacia: [0, 0.45, 0], color: P.clave[0], potencia: P.clave[1], angulo: 0.55, penumbra: 0.8, suave: 0.25 })
  const contra = E.foco({ desde: [-1.3, 1.7, -1.4], hacia: [0, 0.5, 0], color: op.contra || P.contra[0], potencia: P.contra[1], angulo: 0.6, penumbra: 0.7, suave: 0.2 })
  let actual = P
  const v = new THREE.Vector3()
  const ctl = {
    sol, cielo, clave, contra,
    /** Apunta las luces a lo que se mira, con la misma geometría (la sombra cae cerca y nítida). */
    mirar(p, escala = 1) {
      v.set(p[0], p[1], p[2])
      sol.position.set(v.x - 2.4 * escala, v.y + 3.2 * escala, v.z + 2.8 * escala); sol.target.position.copy(v); sol.target.updateMatrixWorld()
      clave.position.set(v.x + 1.6 * escala, v.y + 2.3 * escala, v.z + 1.8 * escala); clave.target.position.copy(v); clave.target.updateMatrixWorld()
      contra.position.set(v.x - 1.3 * escala, v.y + 1.7 * escala, v.z - 1.4 * escala); contra.target.position.copy(v); contra.target.updateMatrixWorld()
    },
    /** Pasa a otra luz (noche → producto, por ejemplo); k de 0 a 1 mezcla la de antes con la nueva. */
    poner(nuevo, k = 1) {
      const B = LUCES[nuevo] || LUCES.producto, A = actual
      const mez = (a, b) => new THREE.Color(a).lerp(new THREE.Color(b), k)
      sol.color.copy(mez(A.sol[0], B.sol[0])); sol.intensity = U.mezcla(A.sol[1], B.sol[1], k)
      cielo.color?.copy?.(mez(A.cielo[0], B.cielo[0])); cielo.intensity = U.mezcla(A.cielo[1], B.cielo[1], k)
      clave.color.copy(mez(A.clave[0], B.clave[0])); clave.intensity = U.mezcla(A.clave[1], B.clave[1], k)
      contra.color.copy(mez(A.contra[0], B.contra[0])); contra.intensity = U.mezcla(A.contra[1], B.contra[1], k)
      E.scene.environmentIntensity = U.mezcla(A.fondo, B.fondo, k)
      if (k >= 1) actual = B
    },
  }
  return ctl
}

// ------------------------------------------------------------------------------------------------ lugares
/** Un estudio de producto: piso brillante del color del fondo y una cúpula que lo envuelve (sin horizonte). */
export function estudio(E, op = {}) {
  const g = new THREE.Group()
  const fondo = op.fondo || '#0b1f3a'
  // el piso es del color exacto del fondo (sin luz, así no hay horizonte) y encima solo la sombra de lo que hay
  const R = op.radio || 9
  const piso = new THREE.Mesh(new THREE.CircleGeometry(R, 96), new THREE.MeshBasicMaterial({ color: op.piso || fondo }))
  piso.rotation.x = -Math.PI / 2; g.add(piso)
  const sombra = new THREE.Mesh(new THREE.CircleGeometry(R, 96), new THREE.ShadowMaterial({ color: '#000000', opacity: op.sombra ?? 0.45, depthWrite: false }))
  sombra.rotation.x = -Math.PI / 2; sombra.position.y = 0.001; sombra.receiveShadow = true; g.add(sombra)
  const cupula = new THREE.Mesh(new THREE.SphereGeometry(R + 3, 48, 24), new THREE.MeshBasicMaterial({ color: fondo, side: THREE.BackSide }))
  g.add(cupula)
  E.scene.add(g)
  /** Cambia el color del estudio (y de su piso), por ejemplo de la noche al día. */
  g.userData.color = (c, cPiso) => { cupula.material.color.set(c); piso.material.color.set(cPiso || c); E.scene.background = new THREE.Color(c) }
  E.scene.background = new THREE.Color(fondo)
  return g
}

/**
 * Un cuarto de casa (cocina, lavandería, baño, sala, consultorio): piso (madera, azulejo o concreto), pared del fondo
 * y una lateral, zócalo y, si quieres, una franja de azulejo. op: piso, pared, azulejos (alto en m), ancho, fondo.
 */
export function cuarto(E, op = {}) {
  const tex = op.tex || texturas()
  const g = new THREE.Group()
  const ancho = op.ancho || 8, z0 = op.fondo ?? -0.36
  const mapaPiso = { madera: tex.madera, azulejo: tex.azulejo, concreto: tex.concreto }[op.piso || 'madera']
  const piso = new THREE.Mesh(new THREE.PlaneGeometry(ancho, ancho), new THREE.MeshStandardMaterial({ map: mapaPiso, roughness: 0.55 }))
  piso.rotation.x = -Math.PI / 2; piso.receiveShadow = true; g.add(piso)
  const pared = new THREE.Mesh(new THREE.PlaneGeometry(ancho, 3.2), new THREE.MeshStandardMaterial({ color: op.pared || '#dbe3e8', roughness: 0.9 }))
  pared.position.set(0, 1.6, z0); pared.receiveShadow = true; g.add(pared)
  const lado = new THREE.Mesh(new THREE.PlaneGeometry(4, 3.2), new THREE.MeshStandardMaterial({ color: op.paredLado || op.pared || '#d3dce2', roughness: 0.9 }))
  lado.rotation.y = Math.PI / 2; lado.position.set(op.lado ?? -0.75, 1.6, 1.6); lado.receiveShadow = true; g.add(lado)
  const zocalo = new THREE.Mesh(new THREE.BoxGeometry(ancho, 0.08, 0.02), new THREE.MeshStandardMaterial({ color: '#f4f4f2', roughness: 0.5 }))
  zocalo.position.set(0, 0.04, z0 + 0.01); g.add(zocalo)
  if (op.azulejos) {
    const az = new THREE.Mesh(new THREE.PlaneGeometry(ancho, op.azulejos), new THREE.MeshStandardMaterial({ map: tex.azulejo, roughness: 0.3 }))
    az.position.set(0, 0.9 + op.azulejos / 2, z0 + 0.005); az.receiveShadow = true; g.add(az)
  }
  E.scene.add(g)
  E.scene.background = new THREE.Color(op.pared || '#dbe3e8')
  return g
}

/** Un exterior sencillo: cielo de degradado, el suelo (cesped, tierra o asfalto) que se pierde en la niebla. */
export function exterior(E, op = {}) {
  const g = new THREE.Group()
  const suelo = { cesped: '#5c7a43', tierra: '#8a6f52', asfalto: '#4a4d52' }[op.suelo || 'cesped'] || op.suelo
  const piso = new THREE.Mesh(new THREE.CircleGeometry(80, 64), new THREE.MeshStandardMaterial({ color: suelo, roughness: 0.95 }))
  piso.rotation.x = -Math.PI / 2; piso.receiveShadow = true; g.add(piso)
  const cielo = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { a: { value: new THREE.Color(op.cielo || '#7fb2ec') }, h: { value: new THREE.Color(op.horizonte || '#e6eef6') } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 a, h; varying vec3 d; void main(){ float y = max(normalize(d).y, 0.0); gl_FragColor = vec4(mix(h, a, pow(y, 0.6)), 1.0); }',
  }))
  g.add(cielo)
  E.scene.add(g)
  E.scene.fog = new THREE.Fog(op.horizonte || '#e6eef6', op.nieblaDesde ?? 12, op.nieblaHasta ?? 60)
  return g
}

// ------------------------------------------------------------------------------------------------ cámara
/**
 * Un recorrido de cámara suave por claves: [[t, [x, y, z] (dónde está), [x, y, z] (a dónde mira), fov?], …].
 * Devuelve (t) => { pos, mira, fov }. Para entrar en algo, atravesarlo o un plano subjetivo, pon las claves por ahí.
 */
export function recorrido(claves) {
  const conFov = claves.map(([t, p, m, f]) => [t, [...p, ...m, f ?? 38]])
  const fn = U.camino(conFov)
  return (t) => { const c = fn(t); return { pos: [c[0], c[1], c[2]], mira: [c[3], c[4], c[5]], fov: c[6] } }
}

/** Una órbita alrededor de algo: centro, radio, alto (sobre el centro), de qué ángulo a cuál (grados), entre t0 y t1. */
export function orbita({ centro = [0, 0.5, 0], radio = 2, alto = 0.6, desde = -20, hasta = 30, t0 = 0, t1 = 5, fov = 38 } = {}) {
  return (t) => {
    const k = U.tramo(t, t0, t1, U.curva.entraSale), a = ((desde + (hasta - desde) * k) * Math.PI) / 180
    return { pos: [centro[0] + Math.sin(a) * radio, centro[1] + alto, centro[2] + Math.cos(a) * radio], mira: centro.slice(), fov }
  }
}

/** Pone la cámara de un plano ({ pos, mira, fov }) y enfoca lo que mira (profundidad de campo: `campo` 0.004–0.02). */
export function plano(E, c, campo = 0.008) {
  E.camara(c.pos, c.mira, c.fov ?? 38)
  E.enfoque(c.mira, campo)
}

// ------------------------------------------------------------------------------------------------ corte técnico
/**
 * El corte técnico (cutaway): un plano que abre el objeto y deja ver por dentro. Los materiales que se cortan van con
 * `materiales({ planos: c.planos })`. `abrir(k)`: 0 cerrado, 1 abierto hasta `hasta`. normal: hacia dónde queda lo que se
 * conserva (por defecto [-1, 0, 0]: se queda lo de x <= constante).
 */
export function corte(E, op = {}) {
  E.renderer.localClippingEnabled = true
  const plano = new THREE.Plane(new THREE.Vector3(...(op.normal || [-1, 0, 0])), op.desde ?? 0.45)
  return { plano, planos: [plano], abrir(k) { plano.constant = U.mezcla(op.desde ?? 0.45, op.hasta ?? 0, U.limitar(k)) } }
}

// ------------------------------------------------------------------------------------------------ marcas
/** Un halo que marca una zona (lo que la voz nombra): un sprite aditivo que late. `marca.poner(fuerza, t)` en cada cuadro. */
export function marca(E, op = {}) {
  const tex = op.tex || texturas()
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.halo, color: op.color || '#ffab3d', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }))
  s.position.set(...(op.en || [0, 0.5, 0]))
  E.scene.add(s)
  const base = op.tam || 0.15
  return { sprite: s, poner(fuerza, t = 0) { const p = 0.5 + 0.5 * Math.sin(t * 5.5); s.material.opacity = U.limitar(fuerza) * (0.55 + 0.35 * p); s.scale.setScalar(base * (0.9 + 0.15 * p)) } }
}
