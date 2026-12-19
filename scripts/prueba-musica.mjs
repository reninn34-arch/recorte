// La música que añade el usuario se oye bajo la voz en el MP4: con la narración en su pista y con un video de un solo
// clip que ya trae la voz dentro y no tiene transcripción. Se mide la música sola (la mezcla con ella menos sin ella).
// node --experimental-strip-types --no-warnings --import ./scripts/ts-sin-extension.mjs --import ./scripts/electron-falso.mjs scripts/prueba-musica.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportarTimeline } from '../src/main/exportar.ts'
import { DUCKING_FACTOR, musicaNueva, normalizarTimeline, VOLUMEN_MUSICA } from '../src/shared/timeline.ts'

// Cambiar de canción conserva el volumen y la bajada, salvo que fuera a quedar casi inaudible con voz.
{
  const nueva = { archivo: 'media/b.mp3', nombre: 'b', volumen: VOLUMEN_MUSICA, ducking: true }
  assert.deepEqual(musicaNueva('media/b.mp3', 'b'), nueva)
  const previa = (volumen, ducking) => musicaNueva('media/b.mp3', 'b', { archivo: 'media/a.mp3', nombre: 'a', volumen, ducking })
  assert.deepEqual(previa(0.12, false), nueva, 'la del agente, casi muda')
  assert.deepEqual(previa(0, true), nueva)
  assert.deepEqual(previa(0.9, true), { ...nueva, volumen: 0.9 })
  assert.deepEqual(previa(0.5, false), { ...nueva, volumen: 0.5, ducking: false })
}

const dir = mkdtempSync(join(tmpdir(), 'recorte-musica-'))
const ff = (args) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', ...args], { maxBuffer: 1 << 27 })
  assert.equal(r.status, 0, String(r.stderr))
  return r.stdout
}
try {
  mkdirSync(join(dir, 'media'))
  // La voz: un tono de 300 Hz; la música, otro de 900 Hz, los dos a un volumen normal.
  const voz = 'sine=f=300:r=48000:d=6,volume=1.6'
  const video = (salida, sonido) => ff(['-y', '-f', 'lavfi', '-i', 'color=c=black:s=320x180:d=6:r=30', '-f', 'lavfi', '-i', sonido, '-t', '6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', salida])
  video(join(dir, 'con-voz.mp4'), voz)
  video(join(dir, 'callado.mp4'), 'anullsrc=r=48000:cl=stereo')
  ff(['-y', '-f', 'lavfi', '-i', voz, join(dir, 'media', 'voz.wav')])
  ff(['-y', '-f', 'lavfi', '-i', 'sine=f=900:r=48000:d=3,volume=1.6', join(dir, 'media', 'm.wav')])
  const musica = musicaNueva('media/m.wav', 'm')
  const voces = [{ id: 'v', inicio: 0, duracion: 6, archivo: 'media/voz.wav', texto: 'hola' }]
  const nivel = async (fuente, otras, nombre) => {
    const proyecto = { id: 'p', name: 'prueba', source: { path: join(dir, fuente), width: 320, height: 180, fps: 30, duration: 6 }, brand: { primary: '#ffffff' } }
    const pcm = []
    for (const conMusica of [false, true]) {
      const tl = normalizarTimeline({ clips: [{ id: 'c', fuente: 'principal', entrada: 0, salida: 6 }], textos: [], ...otras, ...(conMusica ? { musica } : {}) }, 6)
      const salidas = join(dir, `${nombre}-${conMusica}`)
      const r = await exportarTimeline(proyecto, tl, dir, { formato: 'original', subtitulos: false, soloAudio: 'wav', nombre: 'x' }, () => {}, salidas)
      assert.ok(r.ok && existsSync(join(salidas, 'x.wav')), JSON.stringify(r))
      const b = ff(['-i', join(salidas, 'x.wav'), '-ac', '1', '-f', 'f32le', '-'])
      pcm.push(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)))
    }
    // De 2 a 4 s: sin los fundidos de los bordes.
    let v = 0
    let m = 0
    for (let i = 96000; i < 192000; i++) {
      v += pcm[0][i] ** 2
      m += (pcm[1][i] - pcm[0][i]) ** 2
    }
    const db = 10 * Math.log10(m / v)
    console.log(`${nombre}: la música queda a ${db.toFixed(1)} dB de la voz`)
    assert.ok(db > -14 && db < -5, `${nombre}: ${db.toFixed(1)} dB`)
    return db
  }
  const enPista = await nivel('callado.mp4', { voces }, 'voz en su pista')
  assert.ok(Math.abs(enPista - 20 * Math.log10(VOLUMEN_MUSICA * DUCKING_FACTOR)) < 0.5, 'baja lo mismo que en el monitor')
  await nivel('con-voz.mp4', {}, 'voz dentro del clip')
  console.log('la música añadida se oye bajo la voz ✓')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
