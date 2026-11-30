// El punto de anclaje de una capa: gira y crece alrededor de él, en el MP4 igual que en el monitor (transform-origin).
// Con la capa de 192 px en el centro de un cuadro de 640×360, anclada en el borde izquierdo y girada 90°, sale hacia abajo.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportarTimeline } from '../src/main/exportar.ts'
import { anclaDe, cambiarCapa, normalizarTimeline } from '../src/shared/timeline.ts'
import { aplicarOperaciones, describirTimelineParaAgente, validarOperaciones } from '../src/shared/chat.ts'

const dir = mkdtempSync(join(tmpdir(), 'recorte-ancla-'))
const ff = (args) => {
  const r = spawnSync(process.env.RECORTE_FFMPEG ?? 'ffmpeg', ['-v', 'error', '-y', ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}
mkdirSync(join(dir, 'media'))
const W = 640
const H = 360
const fondo = join(dir, 'fondo.mp4')
ff(['-f', 'lavfi', '-i', `color=c=black:s=${W}x${H}:d=3:r=30`, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '3', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', fondo])
// Mitad izquierda roja, derecha verde (cuadrada).
const logo = join(dir, 'media', 'logo.png')
ff(['-f', 'lavfi', '-i', 'color=c=red:s=200x200', '-f', 'lavfi', '-i', 'color=c=lime:s=100x200', '-filter_complex', '[0][1]overlay=100:0', '-frames:v', '1', logo])
const proyecto = { id: 'p', name: 'prueba', source: { path: fondo, width: W, height: H, fps: 30, duration: 3 }, brand: { primary: '#ffffff' }, medios: [{ id: 'm1', ruta: logo, tipo: 'imagen', conAudio: false, nombre: 'logo.png', duracion: 0 }] }
const medios = { principal: 3, m1: 5 }
const capa = { id: 'k1', fuente: 'm1', inicio: 0, duracion: 3, x: 0.5, y: 0.5, ancho: 0.3 }
const nuevo = (extra) => normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 3 }], textos: [], capas: [{ ...capa, ...extra }] }, 3, medios)

// ===== El modelo =====
assert.equal(nuevo({ ancla: { x: 0.5, y: 0.5 } }).capas[0].ancla, undefined, 'el centro no se guarda')
assert.deepEqual(nuevo({ ancla: { x: -3, y: 0.25 } }).capas[0].ancla, { x: 0, y: 0.25 }, 'se queda dentro de la capa')
assert.equal(nuevo({ ancla: { x: 'a', y: 1 } }).capas[0].ancla, undefined, 'lo inválido se descarta')
assert.equal(anclaDe({ ancla: { x: 0, y: 0 }, redondeo: 0.3 }), undefined, 'con esquinas redondeadas no vale')
assert.deepEqual(anclaDe({ ancla: { x: 0, y: 0 } }), { x: 0, y: 0 })
assert.equal(cambiarCapa(nuevo({ ancla: { x: 0, y: 0 } }), 'k1', { ancla: undefined }, medios).capas[0].ancla, undefined, 'se quita')

// El agente puede ponerlo.
{
  const r = aplicarOperaciones(nuevo({}), validarOperaciones([{ op: 'cambiar_capa', capa_n: 1, ancla_x: 0.5, ancla_y: 0, giro: 20 }]), { duracionFuente: 3, transcript: [], medios })
  assert.deepEqual(r.fallos, [])
  assert.deepEqual(r.timeline.capas[0].ancla, { x: 0.5, y: 0 })
  assert.match(describirTimelineParaAgente(r.timeline, [], 3, 30_000, { m1: 'logo.png' }), /ancla \(0\.5, 0\)/)
  console.log('bien  el agente pone el ancla')
}

// ===== El MP4 =====
const cuadro = (mp4) => spawnSync(process.env.RECORTE_FFMPEG ?? 'ffmpeg', ['-v', 'error', '-ss', '1', '-i', mp4, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 24 }).stdout
const px = (img, x, y) => [img[(y * W + x) * 3], img[(y * W + x) * 3 + 1], img[(y * W + x) * 3 + 2]]
const rojo = (c) => c[0] > 150 && c[1] < 90 && c[2] < 90
const verde = (c) => c[1] > 150 && c[0] < 90
const negro = (c) => c[0] < 40 && c[1] < 40 && c[2] < 40
async function exportar(timeline, nombre) {
  const r = await exportarTimeline(proyecto, timeline, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, nombre))
  assert.equal(r.ok, true, r.error)
  return cuadro(join(dir, nombre, 'timeline-prueba-original.mp4'))
}
// La capa (192 px, x 224..416, y 84..276) anclada en el borde izquierdo y girada 90°: queda hacia abajo desde (224, 180).
{
  const img = await exportar(nuevo({ ancla: { x: 0, y: 0.5 }, giro: 90 }), 'ancla90')
  assert.ok(rojo(px(img, 224, 228)), `rojo debajo del ancla (${px(img, 224, 228)})`)
  assert.ok(verde(px(img, 224, 330)), `verde más abajo (${px(img, 224, 330)})`)
  assert.ok(negro(px(img, 330, 180)), 'donde estaba sin girar ya no hay nada')
  assert.ok(negro(px(img, 224, 120)), 'ni arriba del ancla')
  console.log('bien  anclada en el borde izquierdo y girada 90°')
}
// Sin giro, el ancla no mueve la capa.
{
  const img = await exportar(nuevo({ ancla: { x: 1, y: 1 } }), 'ancla0')
  assert.ok(rojo(px(img, 260, 180)) && verde(px(img, 380, 180)), 'sin giro queda donde estaba')
  assert.ok(negro(px(img, 200, 180)) && negro(px(img, 430, 180)), 'y no se sale de su sitio')
  console.log('bien  sin giro no se mueve')
}
// Ancla en la esquina de abajo a la derecha, girada −90° (contra el reloj): la capa sube a la izquierda del ancla.
{
  const img = await exportar(nuevo({ ancla: { x: 1, y: 1 }, giro: -90 }), 'anclaMenos')
  // Ancla en (416, 276). Contra el reloj, un punto a (dx,dy) del ancla pasa a (dy, −dx): la capa (dx,dy ≤ 0) queda debajo del ancla,
  // x de 224 a 416 y y de 276 hacia abajo (el verde, que era su mitad derecha, pegado al ancla; el rojo, más abajo y fuera del cuadro).
  assert.ok(verde(px(img, 370, 300)), `el verde junto al ancla (${px(img, 370, 300)})`)
  assert.ok(verde(px(img, 230, 300)), 'y se extiende hacia la izquierda (el borde que estaba arriba de la capa)')
  assert.ok(negro(px(img, 210, 300)), 'sin pasarse de su ancho')
  assert.ok(negro(px(img, 330, 180)), 'y no donde estaba')
  console.log('bien  anclada abajo a la derecha, girada −90°')
}
console.log('prueba-ancla: todo bien')
