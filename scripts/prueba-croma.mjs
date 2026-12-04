// Chroma key de una capa: el color elegido con el gotero pasa a transparente, igual en el monitor y en el MP4.
// 1) La cuenta de alfa y derrame de src/shared/timeline/croma.ts (la que repite el monitor con WebGL) sale igual que
//    la cadena de FFmpeg (chromakey + lut3d) que usa el MP4.
// 2) Se exporta de verdad un video con una capa en pantalla verde: el verde deja ver el fondo y lo demás se queda.
// npm run prueba:croma
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportarTimeline } from '../src/main/exportar.ts'
import { alfaCroma, cuboDeDerrame, filtrosCroma, hayDerrame, normalizarCroma, normalizarTimeline, quitarDerrame } from '../src/shared/timeline.ts'

const dir = mkdtempSync(join(tmpdir(), 'recorte-croma-'))
const ff = (args, opciones = {}) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], opciones)
  assert.equal(r.status, 0, String(r.stderr))
  return r.stdout
}

// ----- Normalizar -----
assert.equal(normalizarCroma({ color: 'verde' }), undefined, 'un color que no es #rrggbb no vale')
assert.deepEqual(normalizarCroma({ color: '#00FF00', tolerancia: 5, suavizado: -1 }), { color: '#00ff00', tolerancia: 1, suavizado: 0, derrame: 0.5 }, 'se limita a 0..1 y se completa')

// ----- 1) Los números del monitor son los del MP4 -----
const croma = normalizarCroma({ color: '#1fb83a', tolerancia: 0.3, suavizado: 0.3, derrame: 0.6 })
const B = 16
const N = 400
let semilla = 7
const azar = () => ((semilla = (semilla * 1664525 + 1013904223) >>> 0) / 2 ** 32)
const colores = Array.from({ length: N }, (_, i) => (i < 120 ? [Math.round(azar() * 90), 120 + Math.round(azar() * 135), Math.round(azar() * 110)] : [0, 1, 2].map(() => Math.round(azar() * 255))))
const W = 20 * B
const H = 20 * B
const entrada = Buffer.alloc(W * H * 3)
colores.forEach((c, i) => {
  const [fy, fx] = [Math.floor(i / 20), i % 20]
  for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) entrada.set(c, ((fy * B + y) * W + fx * B + x) * 3)
})
mkdirSync(join(dir, 'x'))
writeFileSync(join(dir, 'x', 'derrame.cube'), cuboDeDerrame(croma))
const salida = ff(['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-i', '-', '-vf', `format=rgba${filtrosCroma(croma, 'derrame.cube')},format=rgba`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { input: entrada, cwd: join(dir, 'x'), maxBuffer: 1 << 28 })
let maxAlfa = 0
let maxColor = 0
colores.forEach((c, i) => {
  const [fy, fx] = [Math.floor(i / 20), i % 20]
  const o = ((fy * B + B / 2) * W + fx * B + B / 2) * 4
  const alfa = alfaCroma(c[0], c[1], c[2], croma) * 255
  maxAlfa = Math.max(maxAlfa, Math.abs(salida[o + 3] - alfa))
  // Donde el color se ve (no es transparente del todo), el derrame también sale igual.
  const d = quitarDerrame(c[0], c[1], c[2], croma)
  for (let k = 0; k < 3; k++) maxColor = Math.max(maxColor, Math.abs(salida[o + k] - d[k]))
})
// (FFmpeg cuenta U y V en 8 bits: un escalón de 1 mueve el alfa unos 8 puntos con este suavizado.)
console.log(`  alfa: diferencia máxima ${maxAlfa.toFixed(1)}/255 · derrame: ${maxColor.toFixed(1)}/255`)
assert.ok(maxAlfa <= 10, `el alfa del monitor y el del MP4 coinciden (diferencia ${maxAlfa})`)
assert.ok(maxColor <= 6, `el derrame del monitor y el del MP4 coinciden (diferencia ${maxColor})`)

// Píxeles sueltos (ruido): chromakey promedia la distancia con la de sus 8 vecinos, y el monitor también.
const R = 48
const ruido = Buffer.alloc(R * R * 3)
for (let i = 0; i < R * R; i++) {
  const verde = azar() < 0.7
  ruido.set(verde ? [Math.round(azar() * 80), 140 + Math.round(azar() * 115), Math.round(azar() * 100)] : [0, 1, 2].map(() => Math.round(azar() * 255)), i * 3)
}
const salRuido = ff(['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${R}x${R}`, '-i', '-', '-vf', `format=rgba${filtrosCroma({ ...croma, derrame: 0 }, null)}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { input: ruido, maxBuffer: 1 << 26 })
let maxVec = 0
for (let y = 1; y < R - 1; y++)
  for (let x = 1; x < R - 1; x++) {
    const vec = []
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) vec.push(ruido.subarray(((y + dy) * R + x + dx) * 3, ((y + dy) * R + x + dx) * 3 + 3))
    const q = ruido.subarray((y * R + x) * 3, (y * R + x) * 3 + 3)
    maxVec = Math.max(maxVec, Math.abs(salRuido[(y * R + x) * 4 + 3] - alfaCroma(q[0], q[1], q[2], croma, vec) * 255))
  }
console.log(`  alfa con vecinos 3×3: diferencia máxima ${maxVec.toFixed(1)}/255`)
assert.ok(maxVec <= 12, `el alfa con vecindad coincide también en píxeles sueltos (diferencia ${maxVec})`)
assert.ok(hayDerrame(croma) && !hayDerrame({ ...croma, derrame: 0 }), 'sin derrame no se hace LUT')

// ----- 2) Exportar de verdad -----
mkdirSync(join(dir, 'media'))
const fondo = join(dir, 'fondo.mp4')
ff(['-f', 'lavfi', '-i', 'color=c=0x808080:s=640x360:d=3:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', fondo])
// Una toma en pantalla verde (con una franja más oscura, la sombra) y un cuadro rojo en medio.
const toma = join(dir, 'media', 'verde.mp4')
ff(['-f', 'lavfi', '-i', 'color=c=0x1fb83a:s=320x180:d=3:r=30', '-vf', 'drawbox=x=0:y=0:w=60:h=180:color=0x0f6a22:t=fill,drawbox=x=120:y=60:w=80:h=60:color=0xd02828:t=fill', '-c:v', 'libx264', '-pix_fmt', 'yuv444p', '-crf', '8', toma])
// Una foto con la mitad izquierda transparente (roja, alfa 0) y la derecha azul opaca: el chroma key no le quita lo transparente.
ff(['-f', 'lavfi', '-i', 'color=c=0x0000ff:s=160x90,format=rgba', '-vf', 'drawbox=x=0:y=0:w=80:h=90:color=0xff0000@0:t=fill:replace=1', '-frames:v', '1', join(dir, 'media', 'mitad.png')])
const proyecto = {
  id: 'p',
  name: 'croma',
  source: { path: fondo, width: 640, height: 360, fps: 30, duration: 3 },
  brand: { primary: '#ffffff' },
  medios: [
    { id: 'm1', ruta: toma, tipo: 'video', conAudio: false, nombre: 'verde.mp4', duracion: 3 },
    { id: 'm2', ruta: join(dir, 'media', 'mitad.png'), tipo: 'imagen', conAudio: false, nombre: 'mitad.png', duracion: 0 }
  ]
}
const tl = normalizarTimeline(
  {
    clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 3 }],
    textos: [],
    capas: [
      { id: 'k1', fuente: 'm1', inicio: 0, duracion: 3, x: 0.5, y: 0.5, ancho: 0.5, croma: { color: '#1fb83a', tolerancia: 0.35, suavizado: 0.25, derrame: 0.5 } },
      { id: 'k2', fuente: 'm2', inicio: 0, duracion: 3, x: 0.85, y: 0.15, ancho: 0.2, croma: { color: '#1fb83a', tolerancia: 0.35, suavizado: 0.25, derrame: 0.5 } }
    ]
  },
  3,
  { m1: 3, m2: 5 }
)
assert.equal(tl.capas[0].croma?.color, '#1fb83a', 'el chroma key sobrevive a normalizar')
const r = await exportarTimeline(proyecto, tl, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas'))
assert.equal(r.ok, true, r.error)
const mp4 = join(dir, 'salidas', 'timeline-croma-original.mp4')
const color = (x, y) => [...ff(['-ss', '1', '-i', mp4, '-frames:v', '1', '-vf', `crop=6:6:${x}:${y},scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 20 })]
const cerca = (c, d, t = 14) => c.every((v, k) => Math.abs(v - d[k]) <= t)
// La capa mide 320×180 y va en el centro: ocupa de (160, 90) a (480, 270).
assert.ok(cerca(color(300, 100), [128, 128, 128]), `el verde deja ver el fondo gris: ${color(300, 100)}`)
assert.ok(cerca(color(180, 180), [128, 128, 128]), `la franja de sombra verde también se quita: ${color(180, 180)}`)
assert.ok(cerca(color(317, 177), [208, 40, 40], 20), `lo que no es verde se queda (el cuadro rojo): ${color(317, 177)}`)
// La foto (128×72 en la esquina de arriba a la derecha, centro en 544, 54): izquierda transparente, derecha azul.
assert.ok(cerca(color(500, 50), [128, 128, 128]), `lo que ya era transparente sigue transparente: ${color(500, 50)}`)
assert.ok(cerca(color(580, 50), [0, 0, 255], 20), `lo opaco que no es verde se queda: ${color(580, 50)}`)
console.log('  croma: ok')
