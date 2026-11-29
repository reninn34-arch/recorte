// La vista de la tarjeta «Explicativo 3D»: un foco de luz brillante (la idea que se explica) en un estudio azul marino
// con suelo que refleja; entran rebotando tres íconos 3D estilo app (un check, un corazón, una estrella), la cámara
// se mueve suave alrededor, el ambiente pasa de oscuro (el problema) a claro (la solución) y arriba va el texto
// palabra por palabra, con la palabra clave en una caja de selección.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { U } from './escenario.js'
import { DURACION, T } from './guion.js'
export { DURACION }

export const ACABADO = { tono: 'neutro', exposicion: 1.05, brillo: 0.35, umbral: 0.9, vineta: 0.2, grano: 0.01, obturador: 0.5, fov: 30, fondo: '#0d1630' }

const OSCURO = new THREE.Color('#0d1630'), CLARO = new THREE.Color('#dff1ff')
const SUELO_OSC = new THREE.Color('#14203f'), SUELO_CLA = new THREE.Color('#f4f9ff')

function forma(nombre) {
  const s = new THREE.Shape()
  if (nombre === 'corazon') {
    s.moveTo(0, -0.32)
    s.bezierCurveTo(-0.08, -0.2, -0.38, -0.05, -0.38, 0.12)
    s.bezierCurveTo(-0.38, 0.32, -0.12, 0.38, 0, 0.2)
    s.bezierCurveTo(0.12, 0.38, 0.38, 0.32, 0.38, 0.12)
    s.bezierCurveTo(0.38, -0.05, 0.08, -0.2, 0, -0.32)
  } else if (nombre === 'estrella') {
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.15 : 0.36, a = Math.PI / 2 + (i * Math.PI) / 5
      i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r)
    }
  } else {
    // el check: un trazo grueso
    const p = [[-0.3, 0.02], [-0.1, -0.2], [0.32, 0.24]], g = 0.08
    s.moveTo(p[0][0] - g, p[0][1] + g * 0.4); s.lineTo(p[1][0], p[1][1] - g * 1.3); s.lineTo(p[2][0] + g * 0.6, p[2][1] + g * 0.2)
    s.lineTo(p[2][0] - g * 0.6, p[2][1] + g * 1.1); s.lineTo(p[1][0], p[1][1] + g * 1.2); s.lineTo(p[0][0] + g * 0.3, p[0][1] + g * 1.6)
  }
  return new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 4 })
}

export async function construir(E) {
  const { scene } = E
  E.entorno({ arriba: '#3a4f8a', horizonte: '#1b2a55', abajo: '#0a1024', intensidad: 0.9, paneles: [{ pos: [-6, 8, 6], tam: [8, 6], color: '#ffffff', potencia: 3 }, { pos: [7, 4, 3], tam: [4, 6], color: '#9fd3ff', potencia: 2 }] })
  const foco = E.foco({ desde: [-4, 8, 6], hacia: [0, 0.8, 0], color: '#ffffff', potencia: 600, angulo: 0.6, penumbra: 1, suave: 1, cerca: 2, lejos: 30 })
  E.cielo({ color: '#cfe4ff', potencia: 0.5, cubre: 6, centro: [0, 1, 0], abierto: 0.8 })

  // el estudio: un ciclorama de un color que cambia, con suelo que refleja un poco
  const fondo = new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.MeshBasicMaterial({ color: OSCURO.clone(), side: THREE.BackSide }))
  scene.add(fondo)
  const suelo = new THREE.Mesh(new THREE.CircleGeometry(14, 64), new THREE.MeshPhysicalMaterial({ color: SUELO_OSC.clone(), roughness: 0.28, metalness: 0, clearcoat: 0.6 }))
  suelo.rotation.x = -Math.PI / 2
  suelo.receiveShadow = true
  scene.add(suelo)

  // el protagonista: un foco de luz brillante
  const idea = new THREE.Group()
  const vidrio = new THREE.Mesh(new THREE.SphereGeometry(0.62, 48, 32), new THREE.MeshPhysicalMaterial({ color: '#fff3c4', emissive: '#ffcf4a', emissiveIntensity: 0.9, roughness: 0.12, clearcoat: 1 }))
  vidrio.position.y = 1.55
  vidrio.castShadow = true
  const cuello = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 0.3, 32), new THREE.MeshPhysicalMaterial({ color: '#ffd96b', roughness: 0.3, emissive: '#ffb020', emissiveIntensity: 0.3 }))
  cuello.position.y = 0.95
  const base = new THREE.Group()
  for (let i = 0; i < 3; i++) {
    const anillo = new THREE.Mesh(new THREE.CylinderGeometry(0.3 - i * 0.02, 0.3 - i * 0.02, 0.1, 32), new THREE.MeshPhysicalMaterial({ color: i % 2 ? '#8b93a8' : '#c2c8d6', metalness: 0.6, roughness: 0.3 }))
    anillo.position.y = 0.75 - i * 0.12
    anillo.castShadow = true
    base.add(anillo)
  }
  const punta = new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 16), new THREE.MeshPhysicalMaterial({ color: '#40465a', roughness: 0.4 }))
  punta.position.y = 0.42
  idea.add(vidrio, cuello, base, punta)
  scene.add(idea)
  const brillo = new THREE.PointLight('#ffcf6a', 6, 6, 2)
  brillo.position.set(0, 1.55, 0)
  idea.add(brillo)

  // los íconos 3D, estilo app, que entran rebotando alrededor
  const ICONOS = [['check', '#2bb673', [-1.65, 0.95, 0.4]], ['corazon', '#ff5a7a', [1.65, 1.05, 0.3]], ['estrella', '#ffc53d', [-0.95, 2.3, -0.7]]]
  const iconos = ICONOS.map(([nombre, color, en], i) => {
    const g = new THREE.Group()
    const losa = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.9, 0.3, 6, 0.2), new THREE.MeshPhysicalMaterial({ color, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.15 }))
    losa.castShadow = true
    const simbolo = new THREE.Mesh(forma(nombre), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.3, clearcoat: 0.6 }))
    simbolo.position.z = 0.15
    simbolo.castShadow = true
    g.add(losa, simbolo)
    g.position.set(...en)
    scene.add(g)
    return { g, t0: T.iconos[i], en, giro: (i - 1) * 0.35 }
  })

  // el texto de arriba, palabra por palabra (borrosa → nítida), con la clave en una caja de selección
  await U.fuente('Outfit', 800).catch(() => {})
  await U.fuente('Outfit', 600).catch(() => {})
  const PALABRAS = [['Así', 0], ['se', 0], ['explica', 1], ['en', 0], ['3D', 1]]
  E.encima((ctx, t, W, H) => {
    const tam = H * 0.085, y = H * 0.14
    const medidas = PALABRAS.map(([w, c]) => { ctx.font = `${c ? 800 : 600} ${tam}px Outfit, sans-serif`; return ctx.measureText(w).width })
    const esp = tam * 0.27
    const avance = PALABRAS.map((_, i) => U.limitar((t - T.palabras[i]) / 0.17))
    const ease = (k) => 1 - (1 - k) ** 3
    let visible = 0
    avance.forEach((a, i) => (visible += ease(a) * (medidas[i] + (i ? esp : 0))))
    let x = W / 2 - visible / 2
    const blanco = t > T.claro + 0.3 ? '#14203f' : '#ffffff'
    PALABRAS.forEach(([w, c], i) => {
      const a = ease(avance[i])
      if (a <= 0) return
      const izq = x + (i ? esp * a : 0)
      x += a * (medidas[i] + (i ? esp : 0))
      if (i === 2) {
        // la caja de selección (borde, fondo suave y dos tiradores)
        ctx.save()
        ctx.globalAlpha = a
        ctx.fillStyle = 'rgba(47,128,237,0.18)'
        ctx.strokeStyle = '#2f80ed'
        ctx.lineWidth = Math.max(2, tam * 0.04)
        const pad = tam * 0.14
        ctx.fillRect(izq - pad, y - tam * 0.95, medidas[i] + pad * 2, tam * 1.2)
        ctx.strokeRect(izq - pad, y - tam * 0.95, medidas[i] + pad * 2, tam * 1.2)
        ctx.fillStyle = '#2f80ed'
        for (const [cx, cy] of [[izq - pad, y - tam * 0.95], [izq + medidas[i] + pad, y + tam * 0.25]]) { ctx.beginPath(); ctx.arc(cx, cy, tam * 0.11 * a, 0, 7); ctx.fill() }
        ctx.restore()
      }
      ctx.save()
      ctx.globalAlpha = a * (c ? 1 : 0.8)
      ctx.filter = `blur(${(1 - a) * tam * 0.15}px)`
      ctx.font = `${c ? 800 : 600} ${tam}px Outfit, sans-serif`
      ctx.fillStyle = blanco
      ctx.fillText(w, izq, y + (1 - a) * tam * 0.12)
      ctx.restore()
    })
  })

  const cam = U.camino([[0, [3.2, 2.4, 7.4]], [3, [0.8, 2.6, 6.6]], [6, [-2.6, 2.3, 7.0]]])
  E.alActualizar((t) => {
    // el foco aparece creciendo con rebote y respira
    const kf = U.limitar((t - T.foco) / 0.6)
    const s = kf <= 0 ? 0.001 : U.curva.saleAtras(kf, 2)
    idea.scale.setScalar(Math.max(0.001, s) * (1 + 0.02 * Math.sin(t * 3)))
    idea.rotation.y = Math.sin(t * 0.8) * 0.15
    vidrio.material.emissiveIntensity = 0.6 + 0.35 * U.limitar((t - 0.6) / 0.6) + 0.1 * Math.sin(t * 6)
    for (const ic of iconos) {
      const k = U.limitar((t - ic.t0) / 0.5)
      ic.g.visible = k > 0
      ic.g.scale.setScalar(Math.max(0.001, k < 1 ? U.curva.saleElastico(k) : 1))
      ic.g.position.y = ic.en[1] + Math.sin(t * 1.6 + ic.t0 * 3) * 0.08
      ic.g.rotation.y = ic.giro + Math.sin(t * 1.2 + ic.t0) * 0.25
    }
    // de oscuro (el problema) a claro (la solución)
    const kc = U.curva.entraSale(U.limitar((t - T.claro) / 0.8))
    fondo.material.color.copy(OSCURO).lerp(CLARO, kc)
    suelo.material.color.copy(SUELO_OSC).lerp(SUELO_CLA, kc)
    foco.intensity = 600 + 500 * kc
    E.camara(cam(t), [0, 1.45, 0])
    E.enfoque([0, 1.45, 0], 0.02)
  })
}
