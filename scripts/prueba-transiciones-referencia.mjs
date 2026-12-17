// `analizar`: en un video de referencia reconoce cómo entra cada toma (un fundido, un barrido, un círculo…) con el id de
// las transiciones del editor y su duración, para que el agente las ponga en la receta como transiciones editables.
// Los videos de prueba se hacen aquí con las mismas transiciones de FFmpeg que usa el editor.
// npm run prueba:transiciones-referencia
import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'

const correr = promisify(execFile)
const python = process.env.RECORTE_PYTHON || (spawnSync('python3', ['--version']).status === 0 ? 'python3' : 'python')
const ffmpeg = process.env.RECORTE_FFMPEG || 'ffmpeg'
const dir = mkdtempSync(join(tmpdir(), 'transiciones-ref-'))
const { TRANSICIONES } = await import('../src/shared/timeline/clips.ts')

// Dos tomas distintas (una con movimiento, otra con color) unidas por una transición de FFmpeg a los 2 s, o por un corte seco.
async function video(nombre, xfade, dura = 0.6) {
  const ruta = join(dir, `${nombre}.mp4`)
  const a = 'testsrc2=s=640x360:r=25:d=5'
  const b = 'mandelbrot=s=640x360:r=25,trim=0:5,hue=h=120'
  // Giro de 90° para crear la referencia horizontal sin invocar squeezev, que falla en FFmpeg 9.0.
  const filtro = xfade === 'squeezev'
    ? `[0]transpose=clock[a];[1]transpose=clock[b];[a][b]xfade=transition=squeezeh:duration=${dura}:offset=2,transpose=cclock,format=yuv420p[v]`
    : xfade
    ? `[0][1]xfade=transition=${xfade}:duration=${dura}:offset=2,format=yuv420p[v]`
    : '[0]trim=0:2,setpts=PTS-STARTPTS[x];[1]trim=0:3,setpts=PTS-STARTPTS[y];[x][y]concat=n=2:v=1:a=0,format=yuv420p[v]'
  await correr(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', a, '-f', 'lavfi', '-i', b, '-filter_complex', filtro, '-map', '[v]',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', ruta])
  return ruta
}

async function analizar(ruta, nombre) {
  const salida = join(dir, `an-${nombre}`)
  await correr(python, [resolve('python', 'kit', 'analizar.py'), ruta, '--salida', salida, '--ffmpeg', ffmpeg,
    '--ffprobe', process.env.RECORTE_FFPROBE || 'ffprobe'], { maxBuffer: 1 << 24 })
  const datos = JSON.parse(readFileSync(join(salida, 'analisis.json'), 'utf8'))
  return { datos, md: readFileSync(join(salida, 'ANALISIS.md'), 'utf8'), tomasMd: readFileSync(join(salida, 'tomas.md'), 'utf8') }
}

const casos = [
  ['fundido', 'fade'], ['a-negro', 'fadeblack'], ['barrido-izquierda', 'slideleft'], ['cortina-derecha', 'wiperight'],
  ['circulo', 'circleopen'], ['zoom', 'zoomin'], ['aplastar-horizontal', 'squeezev'],
]
try {
  const ids = new Set(TRANSICIONES.map((t) => t.id))
  const rutas = await Promise.all([
    ...casos.map(([id, x]) => video(id, x)),
    video('lento', 'fade', 1.5),
    video('seco', null),
  ])
  const res = await Promise.all(rutas.map((r, i) => analizar(r, String(i))))

  casos.forEach(([id], i) => {
    const { datos, md, tomasMd } = res[i]
    assert.equal(datos.version, 3)
    assert.equal(datos.tomas.length, 2, `${id}: una sola transición, dos tomas (${datos.tomas.map((t) => t.inicio)})`)
    const tr = datos.tomas[1].entra_con
    assert.ok(tr, `${id}: la segunda toma dice cómo entra`)
    assert.equal(tr.tipo, id, `${id}: reconoce el tipo (salió ${tr.tipo}, parecidas ${tr.parecidas})`)
    assert.ok(ids.has(tr.tipo), `${id}: es un id del editor`)
    assert.ok(tr.dura >= 0.2 && tr.dura <= 1.0, `${id}: dura unos 0.6 s (salió ${tr.dura})`)
    // El corte queda en el medio de la transición (de 2 a 2.6 s).
    assert.ok(Math.abs(datos.tomas[1].inicio - 2.3) < 0.25, `${id}: la toma empieza en el medio (${datos.tomas[1].inicio})`)
    assert.ok(md.includes('## Las transiciones') && md.includes(`${id} `), `${id}: ANALISIS.md la cuenta`)
    assert.ok(md.includes('"transicion"'), `${id}: ANALISIS.md dice cómo copiarla en la receta`)
    assert.ok(tomasMd.includes('entra con') && tomasMd.includes(`${id} `), `${id}: tomas.md la tiene en su columna`)
    assert.ok(datos.resumen.transiciones.some((r) => r.que === id), `${id}: el resumen la cuenta`)
  })

  // Un fundido lento (1,5 s) da dos picos de cambio: es una sola transición, no dos cortes.
  const lento = res[casos.length].datos
  assert.equal(lento.tomas.length, 2, `fundido lento: dos tomas (${lento.tomas.map((t) => t.inicio)})`)
  assert.equal(lento.tomas[1].entra_con.tipo, 'fundido')
  assert.ok(lento.tomas[1].entra_con.dura >= 1.0 && lento.tomas[1].entra_con.dura <= 2.0, `fundido lento: dura ~1,5 s (${lento.tomas[1].entra_con.dura})`)

  // Un corte seco es un corte (en la receta, "entra": 0), no una transición.
  const seco = res[casos.length + 1]
  assert.equal(seco.datos.tomas.length, 2)
  assert.equal(seco.datos.tomas[1].entra_con.tipo, 'corte')
  assert.equal(seco.datos.tomas[1].entra_con.dura, 0)
  assert.ok(Math.abs(seco.datos.tomas[1].inicio - 2) < 0.15)
  assert.ok(seco.tomasMd.includes('corte seco'))
  console.log(`Las transiciones de la referencia se reconocen (${casos.length} tipos, un fundido lento y un corte seco).`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
