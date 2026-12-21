// Un escenario propio del usuario (un .glb con todo el lugar) con el formato de la biblioteca de modelos. Obsicut copia este
// archivo como modelo.js junto al modelo.glb; el director lo usa con "ambiente": "<id>". Se deja como viene: de pie, a su
// escala (un personaje mide 1.4), con la acción en el origen y mirando a +z.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'

/** A cuánto se agranda o achica (lo escribe Obsicut al traerlo). */
const ESCALA = 1
/** Grados que se gira para que se vea de frente (lo escribe Obsicut). */
const FRENTE = 0
/** Cuánto sube para que el suelo de la acción quede en 0 (lo escribe Obsicut si el usuario lo dice). */
const SUBE = 0

const gltf = await new GLTFLoader().loadAsync(import.meta.url.replace(/\.js(\?.*)?$/, '.glb'))

export function crear(THREE) {
  const grupo = new THREE.Group(), lugar = clone(gltf.scene)
  grupo.add(lugar)
  lugar.scale.multiplyScalar(ESCALA)
  lugar.rotation.y += (FRENTE * Math.PI) / 180
  lugar.position.y += SUBE
  lugar.traverse((h) => {
    if (h.isLight || h.isCamera) h.visible = false
    if (!h.isMesh) return
    const unlit = [h.material].flat().some((m) => m?.isMeshBasicMaterial)
    h.castShadow = h.receiveShadow = !unlit
  })
  // lo que se mueve en el lugar (un molino, el agua), dando vueltas
  if (gltf.animations.length) {
    const m = (grupo.userData.mezclador = new THREE.AnimationMixer(lugar))
    for (const c of gltf.animations) m.clipAction(c).play()
  }
  return grupo
}

export function animar(grupo, t) { grupo.userData.mezclador?.setTime(t) }
