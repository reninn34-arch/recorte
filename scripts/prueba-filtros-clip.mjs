// Filtros por clip: cada clip puede llevar sus propios filtros de película (grano, polvo, trama, viñeta, parpadeo) que
// mandan en su tramo sobre los de todo el video. El modelo, lo que acepta el chat y que el MP4 los aplica solo ahí.
// npm run prueba:filtros-clip (hace falta FFmpeg en el PATH)
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { filtrosFfmpeg } from '../src/main/exportar.ts'
import { aplicarOperaciones, validarOperaciones } from '../src/shared/chat.ts'
import { describirRetoques } from '../src/shared/retoques.ts'
import { cambiarFiltrosClip, filtrosEn, normalizarTimeline, tramosFiltros } from '../src/shared/timeline.ts'

const ok = (nombre, f) => {
  f()
  console.log('bien ', nombre)
}
const base = () =>
  normalizarTimeline(
    {
      clips: [
        { id: 'a', fuente: 'principal', entrada: 0, salida: 1.5 },
        { id: 'b', fuente: 'principal', entrada: 1.5, salida: 3 },
        { id: 'c', fuente: 'principal', entrada: 3, salida: 4 }
      ],
      textos: [],
      filtros: { grano: 0.2 }
    },
    4,
    {}
  )

ok('un clip parte de los filtros de todo el video y los cambia solo en su tramo', () => {
  const tl = cambiarFiltrosClip(base(), 'b', { vineta: 0.9, grano: 0 })
  assert.deepEqual(tl.clips[1].filtros, { vineta: 0.9 })
  assert.deepEqual(filtrosEn(tl, 0.5), { grano: 0.2 })
  assert.deepEqual(filtrosEn(tl, 2), { vineta: 0.9 })
  assert.deepEqual(filtrosEn(tl, 3.5), { grano: 0.2 })
  assert.deepEqual(
    tramosFiltros(tl).map((t) => [t.inicio, t.fin]),
    [[0, 1.5], [1.5, 3], [3, 4]]
  )
})
ok('vacío = ese clip limpio; null = vuelve a los de todo el video; los vecinos iguales se juntan', () => {
  let tl = cambiarFiltrosClip(base(), 'c', { grano: 0 })
  assert.deepEqual(tl.clips[2].filtros, {})
  assert.equal(filtrosEn(tl, 3.5), undefined)
  assert.deepEqual(tramosFiltros(tl), [{ inicio: 0, fin: 3, filtros: { grano: 0.2 } }])
  tl = cambiarFiltrosClip(tl, 'c', null)
  assert.equal(tl.clips[2].filtros, undefined)
  // Guardado y vuelto a abrir: el «sin filtros» de un clip se conserva.
  const guardada = normalizarTimeline(JSON.parse(JSON.stringify(cambiarFiltrosClip(base(), 'a', { grano: 0 }))), 4, {})
  assert.deepEqual(guardada.clips[0].filtros, {})
})
ok('el chat y el MCP: "clip" pone los del clip y "propios": false los quita', () => {
  const ops = validarOperaciones([{ op: 'filtros', clip: 2, polvo: 0.4 }])
  assert.deepEqual(ops, [{ op: 'filtros', polvo: 0.4, clip: 2 }])
  const r = aplicarOperaciones(base(), ops, { duracionFuente: 4 })
  assert.deepEqual(r.timeline.clips[1].filtros, { grano: 0.2, polvo: 0.4 })
  assert.equal(r.timeline.filtros?.grano, 0.2, 'los de todo el video no cambian')
  assert.match(r.cambios[0], /clip 2/)
  const quitar = aplicarOperaciones(r.timeline, validarOperaciones([{ op: 'filtros', clip: 2, propios: false }]), { duracionFuente: 4 })
  assert.equal(quitar.timeline.clips[1].filtros, undefined)
  const mal = aplicarOperaciones(base(), validarOperaciones([{ op: 'filtros', clip: 9, grano: 0.1 }]), { duracionFuente: 4 })
  assert.match(mal.fallos[0], /No existe el clip 9/)
  // Si el usuario lo retoca a mano, el agente lo sabe al rehacer.
  const dichos = describirRetoques(base(), r.timeline, { archivo: (x) => x, medio: (x) => x })
  assert.ok(dichos.some((x) => /filtros propios al clip 2/.test(x)), dichos.join(' | '))
})
ok('el MP4: cada tramo con sus filtros y el resto limpio', () => {
  const dir = mkdtempSync(join(tmpdir(), 'recorte-filtros-clip-'))
  try {
    let tl = cambiarFiltrosClip(base(), 'b', { vineta: 0.9, polvo: 0.6, trama: 0.5, grano: 0 })
    tl = cambiarFiltrosClip(tl, 'c', { grano: 0 })
    let entrada = '[0:v]'
    const partes = []
    tramosFiltros(tl).forEach((f, k) => {
      partes.push(...filtrosFfmpeg(f.filtros, entrada, `[f${k}]`, 640, 360, 30, 4, { desde: f.inicio, hasta: f.fin, sufijo: String(k) }))
      entrada = `[f${k}]`
    })
    const mp4 = join(dir, 'f.mp4')
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x808080:s=640x360:d=4:r=30', '-filter_complex', partes.join(';'), '-map', entrada, '-c:v', 'libx264', '-crf', '10', '-pix_fmt', 'yuv420p', mp4], { encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
    const gris = (t, crop) => spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', '-vf', crop, '-f', 'rawvideo', '-pix_fmt', 'gray', '-']).stdout
    const esquina = (t) => gris(t, 'crop=16:16:0:0,scale=1:1')[0]
    const ruido = (t) => {
      const b = gris(t, 'crop=64:64:288:148')
      const m = b.reduce((a, v) => a + v, 0) / b.length
      return Math.sqrt(b.reduce((a, v) => a + (v - m) ** 2, 0) / b.length)
    }
    // Clip 1: solo el grano de todo el video. Clip 2: viñeta, trama y polvo. Clip 3: limpio.
    assert.ok(esquina(0.5) > 110 && ruido(0.5) > 1.5, `clip 1 con grano y sin viñeta (${esquina(0.5)}, ${ruido(0.5)})`)
    assert.ok(esquina(2.2) < 70, `clip 2 con viñeta (${esquina(2.2)})`)
    assert.ok(esquina(3.5) > 110 && ruido(3.5) < 1, `clip 3 limpio (${esquina(3.5)}, ${ruido(3.5)})`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
console.log('prueba-filtros-clip: todo bien')
