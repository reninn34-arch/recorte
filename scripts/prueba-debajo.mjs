// Capas «Debajo» (pista 0 o negativa): van por detrás del video principal y se ven donde este deja hueco (un clip
// achicado con Transformar), como el fondo en CapCut. Comprueba el orden y que el MP4 pinta el fondo igual que el monitor.
// npm run prueba:debajo
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportarTimeline } from '../src/main/exportar.ts'
import { capasDebajoEn, capasEn, cambiarCapa, hayCapasDebajo, normalizarTimeline, timelineActiva } from '../src/shared/timeline.ts'

const dir = mkdtempSync(join(tmpdir(), 'recorte-debajo-'))
const ff = (args) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}
mkdirSync(join(dir, 'media'))
const fondo = join(dir, 'fondo.mp4')
ff(['-f', 'lavfi', '-i', 'color=c=0x00c000:s=640x360:d=3:r=30', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '3', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', fondo])
const rojo = join(dir, 'media', 'rojo.png')
ff(['-f', 'lavfi', '-i', 'color=c=red:s=640x360', '-frames:v', '1', rojo])
const azul = join(dir, 'media', 'azul.png')
ff(['-f', 'lavfi', '-i', 'color=c=blue:s=640x360', '-frames:v', '1', azul])
const proyecto = {
  id: 'p',
  name: 'prueba',
  source: { path: fondo, width: 640, height: 360, fps: 30, duration: 3 },
  brand: { primary: '#ffffff' },
  medios: [
    { id: 'm1', ruta: rojo, tipo: 'imagen', conAudio: false, nombre: 'rojo.png', duracion: 0 },
    { id: 'm2', ruta: azul, tipo: 'imagen', conAudio: false, nombre: 'azul.png', duracion: 0 }
  ]
}
const medios = { m1: 5, m2: 5 }
const base = {
  clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 3, ajustes: { escala: 0.5 } }],
  textos: [],
  capas: [
    { id: 'rojo', fuente: 'm1', inicio: 0, duracion: 3, x: 0.5, y: 0.5, ancho: 1, pista: 0 },
    { id: 'azul', fuente: 'm2', inicio: 0, duracion: 3, x: 0.5, y: 0.5, ancho: 1, pista: -1 }
  ]
}
const tl = normalizarTimeline(base, 3, medios)
assert.deepEqual(tl.capas.map((c) => c.pista), [0, -1], 'las pistas «Debajo» sobreviven a guardar y abrir')
assert.deepEqual(normalizarTimeline(JSON.parse(JSON.stringify(tl)), 3, medios).capas.map((c) => c.pista), [0, -1])
assert.ok(hayCapasDebajo(tl))
assert.deepEqual(capasEn(tl, 1), [], 'no van encima del video')
assert.deepEqual(capasDebajoEn(tl, 1).map((c) => c.id), ['azul', 'rojo'], 'de abajo a arriba: la −1 y encima la 0')
assert.equal(cambiarCapa(tl, 'rojo', { pista: 1 }, medios).capas.find((c) => c.id === 'rojo').pista, undefined, 'subirla a la 1 la deja encima del video')
assert.equal(timelineActiva({ ...tl, pistas: { debajo: { oculta: true } } }).capas, undefined, 'ocultar «Debajo» las quita')

/** El color de un píxel del MP4 en el segundo `t`. */
const pixel = (mp4, t, x, y) => [...spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', '-vf', `crop=4:4:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' }).stdout.subarray(0, 3)]
const exportar = async (t, carpeta) => {
  const r = await exportarTimeline(proyecto, t, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, carpeta))
  assert.ok(r.ok, r.error)
  return join(dir, carpeta, 'timeline-prueba-original.mp4')
}
const mp4 = await exportar(tl, 'salidas-debajo')
const centro = pixel(mp4, 1, 318, 178)
assert.ok(centro[1] > 120 && centro[0] < 60 && centro[2] < 60, `en el centro sigue el video (verde): ${centro}`)
const esquina = pixel(mp4, 1, 8, 8)
assert.ok(esquina[0] > 200 && esquina[2] < 90, `en el hueco de Transformar se ve la capa de la pista 0 (rojo), que tapa a la −1 (azul): ${esquina}`)
// Sin capas «Debajo», el hueco sigue negro.
const sin = await exportar(normalizarTimeline({ ...base, capas: [] }, 3, medios), 'salidas-sin')
const negro = pixel(sin, 1, 8, 8)
assert.ok(negro[0] < 20 && negro[1] < 20 && negro[2] < 20, `sin capas «Debajo», el hueco es negro: ${negro}`)
// Con un recorte (Transformar), la franja recortada tampoco tapa lo de «Debajo»: se ve el rojo a la izquierda y el verde a la derecha.
const recortado = await exportar(normalizarTimeline({ ...base, clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 3, ajustes: { recorteIzq: 0.5 } }] }, 3, medios), 'salidas-recorte')
const izq = pixel(recortado, 1, 80, 170)
const der = pixel(recortado, 1, 560, 170)
assert.ok(izq[0] > 200 && izq[1] < 90 && izq[2] < 90, `a la izquierda (recortada) se ve la capa «Debajo»: ${izq}`)
assert.ok(der[1] > 120 && der[0] < 60 && der[2] < 60, `a la derecha sigue el video: ${der}`)
console.log('capas «Debajo»: por detrás del video principal, visibles solo donde Transformar deja hueco, igual en el MP4 ✓')
