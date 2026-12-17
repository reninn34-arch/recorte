// Audio de un vídeo hecho con código. Sólo material sintético, sin proveedores.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { revisarYPublicar, recetaDeMezcla } from '../src/main/modoagente.ts'
import { proyectoDesdeReceta } from '../src/main/recetaeditor.ts'
import { aplicarOperaciones } from '../src/shared/chat.ts'
import { exportarTimeline } from '../src/main/exportar.ts'

const dir = mkdtempSync(join(tmpdir(), 'obsicut-mezcla-'))
const trabajo = join(dir, 'trabajo')
const proyecto = join(dir, 'proyecto')
const final = join(trabajo, 'salida', 'final.mp4')
const python = process.env.RECORTE_PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
try {
  mkdirSync(trabajo)
  const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', ...args], { cwd: trabajo })
  ff('-f', 'lavfi', '-i', 'color=c=teal:s=180x320:d=3:r=30', '-f', 'lavfi', '-i', 'sine=f=200:d=3', '-c:v', 'libx264', 'base.mp4')
  for (const hz of [440, 660, 880]) ff('-f', 'lavfi', '-i', `sine=f=${hz}:d=2`, `${hz}.wav`)
  writeFileSync(join(trabajo, 'mezcla.json'), JSON.stringify({
    video: 'base.mp4', salida: 'salida/final.mp4', audio_del_video: true,
    voz: { archivo: '440.wav', en: 0.1 }, musica: { archivo: '660.wav', en: 0.2, fundido: 0.4 },
    sonidos: [{ archivo: '880.wav', en: 0.3 }]
  }))
  // Comprobar las dependencias antes de abrir el kit, que podría intentar instalarlas.
  execFileSync(python, ['-c', 'import numpy, PIL.Image, PIL.ImageDraw, PIL.ImageFilter, PIL.ImageFont'])
  execFileSync(python, [resolve('python/kit/kit.py'), 'mezclar', 'mezcla.json'], { cwd: trabajo, env: { ...process.env, PIP_NO_INDEX: '1' } })
  assert.ok(recetaDeMezcla(final))
  writeFileSync(join(trabajo, 'resultado.json'), JSON.stringify({ archivo: 'salida/final.mp4' }))
  const { resultado, problemas } = await revisarYPublicar({ adjuntos: [] }, dir, 1)
  assert.ok(resultado?.receta, problemas.join(' '))
  const receta = join(dir, resultado.receta)
  const { timeline: tl } = await proyectoDesdeReceta(receta, trabajo, proyecto, 3)
  assert.ok(tl.clips[0].mudo)
  assert.equal(tl.voces[0].inicio, 0.1)
  assert.equal(tl.musica.tramos[0].inicio, 0.2)
  assert.equal(tl.musica.sale, 0.4)
  assert.equal(tl.musica.ducking, true)
  assert.deepEqual(tl.sonidos.map(s => s.inicio), [0, 0.3])
  assert.notEqual(tl.sonidos[0].pista, tl.sonidos[1].pista)
  for (const pista of [...tl.voces, tl.musica, ...tl.sonidos]) assert.ok(existsSync(join(proyecto, pista.archivo)))
  const soloVoz = aplicarOperaciones(tl, ['musica', 'sonidos'].map(pista => ({ op: 'pista', pista, oculta: true })), { duracionFuente: 3 })
  assert.deepEqual(soloVoz.fallos, [])
  const p = { id: 'mezcla', name: 'Mezcla', brand: {}, source: { path: final, duration: 3, width: 180, height: 320, fps: 30 } }
  const r = await exportarTimeline(p, soloVoz.timeline, proyecto, { formato: 'original', subtitulos: false, soloAudio: 'wav' }, () => {})
  assert.ok(r.ok, r.error)
  const pcm = ff('-ss', '0.5', '-i', r.output, '-t', '1', '-ac', '1', '-ar', '8000', '-f', 's16le', '-')
  const energia = hz => {
    let a = 0, b = 0
    for (let i = 0; i < pcm.length / 2; i++) {
      const ang = 2 * Math.PI * hz * i / 8000
      a += pcm.readInt16LE(2 * i) * Math.sin(ang)
      b += pcm.readInt16LE(2 * i) * Math.cos(ang)
    }
    return Math.hypot(a, b)
  }
  assert.ok(energia(440) > 1e5)
  for (const hz of [200, 660, 880]) assert.ok(energia(hz) < energia(440) / 100, String(hz))
  rmSync(join(trabajo, '440.wav'))
  await assert.rejects(proyectoDesdeReceta(receta, trabajo, proyecto, 3), /recuperar todas las pistas/)
  writeFileSync(final, 'sustituido')
  assert.equal(recetaDeMezcla(final), null)
  console.log('Mezclar, publicar, recuperar cuatro componentes, exportar solo la voz y detectar un original perdido ✓')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
