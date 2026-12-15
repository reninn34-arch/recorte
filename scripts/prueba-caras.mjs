import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { areaComun, caraEnCuadro, conAire, lugarSinCara, parteTapada } from '../src/shared/espacio.ts'

/**
 * «Que no tape la cara»: de la cara en la fuente a la cara en el cuadro, y adónde mover un texto o una capa para no
 * taparla. Al final, caras.py con un video sin caras (si hay Python con OpenCV).
 * Uso: npm run prueba:caras
 */

const W = 1920
const H = 1080
// Un clip sin recortes ni zoom: la fuente llena el cuadro tal cual.
const igual = { ventana: { x: 0, y: 0, w: 1, h: 1 }, destino: { x: 0, y: 0, w: W, h: H }, vista: { x: 0, y: 0, w: 1, h: 1 }, tam: { w: W, h: H }, centro: { x: W / 2, y: H / 2 } }
const cerca = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} ≠ ${b}`)

// Sin encuadre, la cara queda donde está en la fuente.
const c1 = caraEnCuadro({ x: 0.4, y: 0.2, w: 0.2, h: 0.3 }, igual, W, H)
cerca(c1.izq, 0.4, 'izq')
cerca(c1.der, 0.6, 'der')
cerca(c1.arriba, 0.2, 'arriba')
cerca(c1.abajo, 0.5, 'abajo')

// Con zoom 2× al centro (la cámara mira la mitad del medio), la cara del centro se ve el doble.
const zoom = { ...igual, vista: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 } }
const c2 = caraEnCuadro({ x: 0.45, y: 0.45, w: 0.1, h: 0.1 }, zoom, W, H)
cerca(c2.izq, 0.4, 'zoom izq')
cerca(c2.der, 0.6, 'zoom der')
// Y una cara en la esquina queda fuera del cuadro: no cuenta.
assert.equal(caraEnCuadro({ x: 0.02, y: 0.02, w: 0.1, h: 0.1 }, zoom, W, H), null)

// Transformar a la mitad y a la derecha: la cara se achica y se corre.
const chico = { ...igual, tam: { w: W / 2, h: H / 2 }, centro: { x: W * 0.75, y: H / 2 } }
const c3 = caraEnCuadro({ x: 0, y: 0, w: 1, h: 1 }, chico, W, H)
cerca(c3.izq, 0.5, 'chico izq')
cerca(c3.der, 1, 'chico der')
cerca(c3.arriba, 0.25, 'chico arriba')

// Una fuente vertical encajada en un cuadro horizontal (barras a los lados).
const vertical = { ...igual, destino: { x: (W - H * 9 / 16) / 2, y: 0, w: H * 9 / 16, h: H } }
const c4 = caraEnCuadro({ x: 0, y: 0, w: 1, h: 0.5 }, vertical, W, H)
cerca(c4.izq, (W - H * 9 / 16) / 2 / W, 'vertical izq')
cerca(c4.abajo, 0.5, 'vertical abajo')

// El recorte de Transformar quita lo que tapa: una cara entre 0,1 y 0,2 con 0,3 recortado a la izquierda no se ve.
assert.equal(caraEnCuadro({ x: 0.1, y: 0.4, w: 0.1, h: 0.2 }, { ...igual, recorte: { izq: 0.3, der: 0, arr: 0, aba: 0 } }, W, H), null)
// Y una cara a medias del recorte queda solo en su parte visible.
const c5 = caraEnCuadro({ x: 0.2, y: 0.4, w: 0.2, h: 0.2 }, { ...igual, recorte: { izq: 0.3, der: 0, arr: 0, aba: 0 } }, W, H)
cerca(c5.izq, 0.3, 'recorte izq')
cerca(c5.der, 0.4, 'recorte der')
// Fuera de la ventana del encuadre no se ve, aunque Transformar la achique hacia dentro: zoom 2× al centro y al 50 %.
const achicado = { ...igual, vista: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }, tam: { w: W / 2, h: H / 2 } }
assert.equal(caraEnCuadro({ x: 0.02, y: 0.4, w: 0.1, h: 0.2 }, achicado, W, H), null)

// Áreas y aire.
cerca(areaComun({ izq: 0, der: 0.5, arriba: 0, abajo: 0.5 }, { izq: 0.25, der: 1, arriba: 0.25, abajo: 1 }), 0.0625, 'área común')
const aire = conAire({ izq: 0.4, der: 0.6, arriba: 0.2, abajo: 0.5 })
assert.ok(aire.izq < 0.4 && aire.der > 0.6 && aire.arriba < 0.2 && aire.abajo > 0.5)

// Un título encima de la cara se mueve a un sitio libre, dentro de la zona segura y sin irse lejos.
const cara = { izq: 0.42, der: 0.58, arriba: 0.2, abajo: 0.5 }
const titulo = { izq: 0.3, der: 0.7, arriba: 0.3, abajo: 0.4 }
const m = lugarSinCara([cara], titulo)
assert.ok(m && m.mejora, 'el título tapaba la cara y debía moverse')
assert.ok(m.antes > 0.2, `tapaba bastante: ${m.antes}`)
assert.equal(m.despues, 0, `después no tapa nada: ${m.despues}`)
const movido = { izq: titulo.izq + m.dx, der: titulo.der + m.dx, arriba: titulo.arriba + m.dy, abajo: titulo.abajo + m.dy }
assert.equal(areaComun(movido, conAire(cara)), 0)
assert.ok(movido.izq >= 0.05 - 1e-9 && movido.der <= 0.95 + 1e-9 && movido.arriba >= 0.05 - 1e-9 && movido.abajo <= 0.95 + 1e-9, 'queda dentro de la zona segura')
// Lo más cerca posible: un salto corto hacia abajo, no a la otra punta.
assert.ok(Math.hypot(m.dx, m.dy) < 0.35, `se fue lejos: ${m.dx}, ${m.dy}`)

// Una cara fija vista en 24 momentos cuenta una vez: la parte tapada sigue siendo una fracción (de 0 a 1).
// Una pieza grande sin sitio mejor no anuncia un movimiento que no hace (misma medida antes y después).
const grande = lugarSinCara([{ izq: 0.242, der: 0.758, arriba: 0.1, abajo: 0.9 }], { izq: 0.05, der: 0.95, arriba: 0.05, abajo: 0.95 })
assert.ok(!grande || !grande.mejora || grande.despues < grande.antes, `sin mejora real: ${JSON.stringify(grande)}`)
assert.ok(!grande || grande.mejora || (grande.dx === 0 && grande.dy === 0))
// Aunque tape poco, si hay un sitio libre se usa.
const poquito = lugarSinCara([{ izq: 0.485, der: 0.495, arriba: 0.34, abajo: 0.36 }], { izq: 0.3, der: 0.7, arriba: 0.3, abajo: 0.4 })
assert.ok(poquito && poquito.mejora && poquito.despues < 0.01, `tapa poco y hay sitio: ${JSON.stringify(poquito)}`)
const repetida = lugarSinCara(Array.from({ length: 24 }, () => cara), titulo)
assert.ok(repetida.antes > 0 && repetida.antes <= 1, `fracción tapada: ${repetida.antes}`)
cerca(repetida.antes, m.antes, 'misma fracción con la cara repetida')
cerca(parteTapada({ izq: 0, der: 1, arriba: 0, abajo: 1 }, [{ izq: 0, der: 0.5, arriba: 0, abajo: 1 }, { izq: 0, der: 0.5, arriba: 0, abajo: 1 }]), 0.5, 'lo que se pisa cuenta una vez')

// Si ya no tapa nada, no hay que moverlo.
assert.equal(lugarSinCara([cara], { izq: 0.1, der: 0.3, arriba: 0.75, abajo: 0.85 }), null)
assert.equal(lugarSinCara([], titulo), null)
// Si la pieza es tan grande que tapa igual en todas partes, no se mueve y lo dice (no es «no tapa»).
const sinSitio = lugarSinCara([{ izq: 0.1, der: 0.9, arriba: 0.1, abajo: 0.9 }], { izq: 0.05, der: 0.95, arriba: 0.05, abajo: 0.95 })
assert.ok(sinSitio && sinSitio.mejora === false && sinSitio.dx === 0 && sinSitio.dy === 0, JSON.stringify(sinSitio))
console.log('  ✓ de la fuente al cuadro y adónde mover la pieza')

// caras.py con un video sin caras: contesta con el tamaño y las muestras, sin caras.
const python = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import cv2'], { encoding: 'utf8' }).status === 0)
if (!python) {
  console.log('  - caras.py: no hay Python con OpenCV, la salto')
} else {
  const dir = mkdtempSync(join(tmpdir(), 'recorte-caras-'))
  try {
    const video = join(dir, 'sin-caras.mp4')
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:d=3:r=25', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video], { encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
    const salida = join(dir, 'caras.json')
    const p = spawnSync(python, [join('python', 'caras.py'), video, salida, '--tiempos', '0.5,1.5,2.5'], { encoding: 'utf8' })
    if (p.status !== 0 && p.stderr.includes('no trae un detector de caras')) {
      // OpenCV 5 sin el modelo YuNet: tiene que decirlo claro, y no hay más que probar.
      assert.ok(p.stderr.includes('face_detection_yunet_2023mar.onnx'), p.stderr)
      console.log('  ⚠ caras.py: este OpenCV no trae detector de caras y falta el modelo YuNet (python/modelos-caras/); lo avisa claro')
      console.log('caras: todo bien')
      process.exit(0)
    }
    assert.equal(p.status, 0, p.stderr)
    const res = JSON.parse(readFileSync(salida, 'utf8'))
    assert.equal(res.ancho, 640)
    assert.equal(res.alto, 360)
    assert.equal(res.muestras.length, 3)
    assert.ok(res.muestras.every((s) => Array.isArray(s.caras) && s.caras.length === 0), JSON.stringify(res.muestras))
    // Y con una imagen.
    const foto = join(dir, 'gris.png')
    assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=gray:s=400x300', '-frames:v', '1', foto]).status, 0)
    const q = spawnSync(python, [join('python', 'caras.py'), foto, salida, '--tiempos', '0,2'], { encoding: 'utf8' })
    assert.equal(q.status, 0, q.stderr)
    const img = JSON.parse(readFileSync(salida, 'utf8'))
    assert.equal(img.ancho, 400)
    assert.equal(img.muestras.length, 2)
    console.log('  ✓ caras.py lee videos e imágenes y no ve caras donde no hay')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
console.log('caras: todo bien')
