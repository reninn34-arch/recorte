// La vista de la tarjeta «Cine 3D»: unos audífonos con cancelación de ruido en un estudio oscuro. La cámara se acerca,
// el corte técnico abre un auricular (el parlante, el imán, la bobina y el micrófono) y la onda azul que sale de adentro
// borra la onda naranja del ruido. Hecho con el kit (piezas.js) y atado a la voz con D.cuando.
import * as THREE from 'three'
import * as K from './piezas.js'
import { U } from './escenario.js'

export const ACABADO = { exposicion: 1.15, vineta: 0.18, brillo: 0.2, umbral: 0.95 }

export async function construir(E, D) {
  const tex = K.texturas(11)
  const c = K.corte(E, { normal: [0, 0, -1], desde: 0.5, hasta: -0.02 })
  const mat = K.materiales({ tex })
  const matCorte = K.materiales({ tex, planos: c.planos })
  const luz = K.luces(E, 'producto', { contra: '#4fb3ff' })
  K.estudio(E, { fondo: '#071326', sombra: 0.5 })
  const AZUL = '#4fb3ff', NARANJA = '#ff8a3d'

  const casco = new THREE.Group()
  const sombras = (o) => o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true } })

  // la diadema: un arco con su almohadilla por dentro y las horquillas
  const arco = (r, a0, a1) => new THREE.CatmullRomCurve3(Array.from({ length: 33 }, (_, i) => { const a = a0 + (a1 - a0) * (i / 32); return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0) }))
  const R = 0.86, C = 0.62
  const diadema = new THREE.Mesh(new THREE.TubeGeometry(arco(R, -0.08, Math.PI + 0.08), 160, 0.05, 20), mat.negro)
  const almohada = new THREE.Mesh(new THREE.TubeGeometry(arco(R - 0.055, 0.55, Math.PI - 0.55), 120, 0.042, 16), mat.M({ color: '#2a3038', roughness: 0.85, sheen: 1, sheenColor: '#55606c' }))
  almohada.scale.z = 1.6
  const brillo = new THREE.Mesh(new THREE.TubeGeometry(arco(R + 0.02, 0.2, Math.PI - 0.2), 120, 0.012, 8), mat.aceroCepillado)
  const cabeza = new THREE.Group(); cabeza.add(diadema, almohada, brillo); cabeza.position.y = C
  casco.add(cabeza)

  // un auricular: concha torneada, tapa de metal, anillo de luz, almohadilla y, por dentro, el parlante
  const auricular = (lado, cortar) => {
    const g = new THREE.Group()
    const m = cortar ? matCorte : mat
    const perfil = []
    for (let i = 0; i <= 20; i++) { const a = (i / 20) * Math.PI / 2; perfil.push(new THREE.Vector2(0.001 + Math.sin(a) * 0.36, Math.cos(a) * 0.13 - 0.13)) }
    perfil.push(new THREE.Vector2(0.36, -0.2))
    const concha = new THREE.Mesh(new THREE.LatheGeometry(perfil, 96), m.M({ color: '#1c222a', roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.15 }))
    const tapa = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 96), m.aceroCepillado)
    tapa.position.y = 0.005
    const anillo = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.008, 12, 120), m.emisor(AZUL, 2.6))
    anillo.rotation.x = Math.PI / 2; anillo.position.y = -0.005
    const cojin = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.085, 24, 96), m.M({ color: '#2a3038', roughness: 0.9, sheen: 1, sheenColor: '#6b7480' }))
    cojin.rotation.x = Math.PI / 2; cojin.position.y = -0.24; cojin.scale.z = 0.8
    const rejilla = new THREE.Mesh(new THREE.CircleGeometry(0.24, 64), m.M({ color: '#ffffff', map: tex.tela, roughness: 0.95 }))
    rejilla.rotation.x = Math.PI / 2; rejilla.position.y = -0.27
    g.add(concha, tapa, anillo, cojin, rejilla)
    // por dentro (no se cortan: se ven enteros cuando se abre)
    const parlanteP = []
    for (let i = 0; i <= 16; i++) { const k = i / 16; parlanteP.push(new THREE.Vector2(0.03 + k * 0.2, -0.17 - k * k * 0.07)) }
    const parlante = new THREE.Mesh(new THREE.LatheGeometry(parlanteP, 64), mat.M({ color: '#d9dde2', roughness: 0.4, side: THREE.DoubleSide }))
    const iman = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.07, 48), mat.cromo); iman.position.y = -0.12
    const bobina = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.016, 12, 48), mat.cobre); bobina.rotation.x = Math.PI / 2; bobina.position.y = -0.165
    const placa = new THREE.Mesh(new K.RoundedBoxGeometry(0.2, 0.018, 0.12, 4, 0.006), mat.M({ color: '#0f3d2e', roughness: 0.5 }))
    placa.position.set(0, -0.055, 0.1)
    const chip = new THREE.Mesh(new K.RoundedBoxGeometry(0.05, 0.012, 0.05, 2, 0.003), mat.negro); chip.position.set(0.03, -0.042, 0.1)
    const micro = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 24), mat.aceroCepillado); micro.position.set(-0.05, -0.04, 0.1)
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 8), mat.emisor(AZUL, 4)); led.position.set(-0.01, -0.042, 0.13)
    const dentro = new THREE.Group(); dentro.add(parlante, iman, bobina, placa, chip, micro, led)
    g.add(dentro)
    g.rotation.z = lado * Math.PI / 2   // la tapa hacia afuera
    g.position.set(lado * (R + 0.06), C - 0.06, 0)
    // la horquilla que lo une a la diadema
    const horquilla = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.018, 12, 64, Math.PI), mat.aceroCepillado)
    horquilla.rotation.y = Math.PI / 2; horquilla.position.set(lado * (R + 0.03), C - 0.06, 0)
    casco.add(g, horquilla)
    g.userData = { anillo, parlante }
    return g
  }
  auricular(-1, false)
  const der = auricular(1, true)
  sombras(casco)
  casco.position.y = 0.42
  casco.rotation.y = -0.35
  E.scene.add(casco)

  // las ondas: el ruido (naranja) que llega desde afuera y la onda de adentro (azul) que lo borra
  const onda = (color) => {
    const n = 120, geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 2 * 3)
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const idx = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
    geo.setIndex(idx)
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.4), transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }))
    m.frustumCulled = false
    E.scene.add(m)
    m.userData.poner = (desde, hasta, alto, fase, amp, grosor, opacidad) => {
      for (let i = 0; i < n; i++) {
        const k = i / (n - 1), x = desde[0] + (hasta[0] - desde[0]) * k, z = desde[2] + (hasta[2] - desde[2]) * k
        const y = alto + Math.sin(k * 26 - fase) * amp(k)
        pos.set([x, y - grosor, z, x, y + grosor, z], i * 6)
      }
      geo.attributes.position.needsUpdate = true
      m.material.opacity = opacidad
    }
    return m
  }
  const ruido = onda(NARANJA), anti = onda(AZUL), calma = onda('#e8f4ff')

  const tAbre = D.cuando('una onda'), tBorra = D.cuando('borra')
  const centro = new THREE.Vector3()
  const cam = K.recorrido([
    [0, [-0.6, 1.55, 3.3], [0.1, 1.0, 0], 30],
    [tAbre, [1.0, 1.35, 3.1], [0.5, 0.95, 0], 30],
    [tBorra + 0.5, [1.6, 1.2, 2.75], [0.95, 0.92, 0.05], 28],
    [D.duracion, [1.8, 1.25, 2.9], [1.0, 0.92, 0.05], 28],
  ])

  E.alActualizar((t) => {
    casco.rotation.y = -0.35 + 0.35 * U.tramo(t, 0, tAbre + 0.6, U.curva.entraSale) + 0.03 * Math.sin(t * 0.8)
    casco.position.y = 0.42 + 0.02 * Math.sin(t * 1.1)
    c.abrir(U.tramo(t, tAbre - 0.4, tAbre + 0.6, U.curva.entraSale))
    der.userData.anillo.material.color.set(AZUL).multiplyScalar(1.6 + 1.4 * (0.5 + 0.5 * Math.sin(t * 3)))
    der.userData.parlante.position.y = 0.006 * Math.sin(t * 40) * U.tramo(t, tAbre, tAbre + 0.4)
    // el lugar del auricular en el mundo: de ahí sale la onda azul y ahí llega el ruido
    der.getWorldPosition(centro)
    const y = centro.y, x0 = centro.x + 0.25, z0 = centro.z
    const kRuido = U.tramo(t, tAbre - 0.3, tAbre + 0.3)
    const kBorra = U.tramo(t, tBorra - 0.1, tBorra + 0.9, U.curva.entraSale)
    const fase = t * 7
    // el ruido llega desde la derecha; cerca del auricular, donde lo alcanza la onda azul, se aplana
    ruido.userData.poner([x0 + 1.6, 0, z0], [x0, 0, z0], y, fase, (k) => 0.11 * (1 - kBorra * U.limitar(k * 1.6)), 0.007, 0.95 * kRuido)
    anti.userData.poner([x0 + 0.7 * kBorra, 0, z0], [x0, 0, z0], y, fase + Math.PI, (k) => 0.11 * U.limitar((1 - k) * 3) * (1 - U.tramo(t, tBorra + 1.2, tBorra + 1.8)), 0.007, 0.95 * U.tramo(t, tBorra - 0.2, tBorra + 0.2))
    calma.userData.poner([x0 + 0.7, 0, z0], [x0, 0, z0], y, 0, () => 0, 0.004, 0.8 * U.tramo(t, tBorra + 0.8, tBorra + 1.4))
    const p = cam(t)
    K.plano(E, p, 0.008)
    luz.mirar(p.mira, 0.9)
  })
}
