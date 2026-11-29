// Ejemplo de la tarjeta «Cine 3D»: un termo en un estudio oscuro; el corte técnico lo abre para mostrar las dos
// paredes y el vacío entre ellas, y las ondas de calor rebotan adentro. Todo lo que pasa va atado a lo que dice la voz
// (D.cuando). Usa el kit (piezas.js) para la luz, el estudio, los materiales, el corte y la cámara.
import * as THREE from 'three'
import * as K from './piezas.js'
import { U } from './escenario.js'

export const ACABADO = { exposicion: 1.2, vineta: 0.14 }

export async function construir(E, D) {
  const tex = K.texturas()
  const c = K.corte(E, { normal: [-1, 0, 0], desde: 0.5, hasta: 0 })
  const mat = K.materiales({ tex, planos: c.planos })
  const luz = K.luces(E, 'producto', { contra: '#4fb3ff' })
  K.estudio(E, { fondo: '#0b1f3a', piso: '#0e2747' })

  // el termo: torno de un perfil (pared de afuera, pared de adentro y el vacío entre ellas)
  const perfil = (r, alto, fondo = 0.04) => { const p = []; for (let i = 0; i <= 24; i++) { const y = fondo + (alto - fondo) * (i / 24); p.push(new THREE.Vector2(r * (i > 21 ? 0.94 : 1), y)) } p.unshift(new THREE.Vector2(0, fondo)); return p }
  const termo = new THREE.Group()
  const afuera = new THREE.Mesh(new THREE.LatheGeometry(perfil(0.34, 1.5, 0.0), 96), mat.aceroCepillado)
  const adentro = new THREE.Mesh(new THREE.LatheGeometry(perfil(0.27, 1.46, 0.08), 96), mat.cromo)
  const vacio = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 1.38, 96, 1, true), mat.M({ color: '#4fb3ff', transparent: true, opacity: 0, roughness: 0.2, depthWrite: false }))
  vacio.position.y = 0.78
  const cafe = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.265, 1.05, 96), mat.M({ color: '#3b2216', roughness: 0.15, clearcoat: 1 }))
  cafe.position.y = 0.62
  const tapa = new THREE.Mesh(new K.RoundedBoxGeometry(0.62, 0.22, 0.62, 6, 0.1), mat.negro)
  tapa.position.y = 1.6
  const anillo = new THREE.Mesh(new THREE.TorusGeometry(0.345, 0.012, 12, 96), mat.goma)
  anillo.rotation.x = Math.PI / 2; anillo.position.y = 1.49
  for (const m of [afuera, adentro, cafe, tapa, anillo]) { m.castShadow = true; m.receiveShadow = true }
  termo.add(afuera, adentro, vacio, cafe, tapa, anillo)
  E.scene.add(termo)

  // las ondas de calor: anillos que salen del café y rebotan en la pared de adentro
  const ondas = Array.from({ length: 4 }, () => { const o = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.006, 8, 64), mat.emisor('#ff8a3d', 2.4)); o.rotation.x = Math.PI / 2; termo.add(o); return o })
  const marcaVacio = K.marca(E, { color: '#4fb3ff', en: [0.31, 0.8, 0], tam: 0.22 })

  // cuándo pasa cada cosa: lo que dice la voz
  const tParedes = D.cuando('dos paredes'), tVacio = D.cuando('vacío'), tCalor = D.cuando('calor'), tCafe = D.cuando('café')
  const cam = K.recorrido([
    [0, [2.6, 1.6, 3.6], [0, 1.15, 0], 32],
    [tParedes, [2.6, 1.4, 3.1], [0, 1.15, 0], 32],
    [tVacio + 0.4, [2.3, 1.3, 2.2], [0, 1.15, 0], 30],
    [tCalor + 0.6, [2.4, 1.3, 2.4], [0, 1.15, 0], 30],
    [tCafe, [2.5, 1.5, 3.2], [0, 1.15, 0], 32],
    [D.duracion, [2.7, 1.6, 3.6], [0, 1.15, 0], 32],
  ])

  E.alActualizar((t) => {
    termo.rotation.y = 0.15 * Math.sin(t * 0.4)
    // abre el corte con «dos paredes» y lo cierra al final
    c.abrir(U.tramo(t, tParedes - 0.3, tParedes + 0.9, U.curva.entraSale) * (1 - U.tramo(t, tCafe + 0.5, tCafe + 1.5, U.curva.entraSale)))
    // el vacío se ilumina cuando se nombra
    const kv = U.tramo(t, tVacio - 0.1, tVacio + 0.5) * (1 - U.tramo(t, tCalor + 1.2, tCalor + 1.8))
    vacio.material.opacity = 0.22 * kv
    marcaVacio.poner(kv, t)
    // el calor: ondas que crecen hasta la pared de adentro y no pasan
    const kc = U.tramo(t, tCalor - 0.2, tCalor + 0.3) * (1 - U.tramo(t, tCafe + 0.8, tCafe + 1.4))
    ondas.forEach((o, i) => {
      const f = ((t * 0.7 + i / ondas.length) % 1)
      o.scale.setScalar(0.6 + f * 1.9)
      o.position.y = 0.4 + f * 0.7
      o.material.color.setRGB(2.4, 1.1 * (1 - f * 0.4), 0.5).multiplyScalar(kc * (1 - f * 0.6))
      o.visible = kc > 0.01
    })
    const p = cam(t)
    K.plano(E, p, 0.01)
    luz.mirar(p.mira)
  })
}
