// Prueba Muse (Meta) con un programa `muse` de mentira: lo que se le pide, que el clip y la imagen llegan a su carpeta,
// las referencias, los fallos en palabras, el agente y su lista de modelos. Sin cuenta ni red.
// npm run prueba:muse
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const base = mkdtempSync(join(tmpdir(), 'prueba muse-'))
process.env.RECORTE_USERDATA = join(base, 'datos')
process.env.MUSE_AUTH_PATH = join(base, 'auth.json')
const bin = join(base, 'bin')
mkdirSync(bin)
const registro = join(base, 'registro.json')
process.env.MUSE_FALSO_REGISTRO = registro
writeFileSync(
  join(bin, 'falso.mjs'),
  `import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
const a = process.argv.slice(2)
if (a.includes('--list-models')) { console.log('muse-spark-1.2\\nmuse-spark-1.3\\nmuse-image-2.0\\nAviso: algo'); process.exit(0) }
if (a[0] === 'usage') { console.log('{"schemaVersion":1,"allowance":{"tier":"Muse Code High Usage","window":{"usedPercent":17,"resetsAtMs":9999999999999},"weekly":{"usedPercent":5,"resetsAtMs":9999999999999}}}'); process.exit(0) }
const pedido = readFileSync(a[a.indexOf('--prompt-file') + 1], 'utf8')
writeFileSync(process.env.MUSE_FALSO_REGISTRO, JSON.stringify({ a, pedido, refs: [1, 2].filter((i) => existsSync('referencias/' + i + '.png')) }))
if (/LIMITE/.test(pedido)) { console.error('You have reached your usage limit'); process.exit(1) }
const dir = /video clip/.test(pedido) ? 'generated_videos' : 'generated_images'
mkdirSync(dir)
if (existsSync('referencias/video.mp4')) copyFileSync('referencias/video.mp4', dir + '/clip.mp4')
else writeFileSync(dir + (dir === 'generated_videos' ? '/clip.mp4' : '/foto.png'), 'contenido')
console.log(dir)
// Un código de error al final no tira lo que ya se generó.
process.exit(/SALE MAL/.test(pedido) ? 1 : 0)
`
)
const muse = join(bin, process.platform === 'win32' ? 'muse.cmd' : 'muse')
writeFileSync(muse, process.platform === 'win32' ? '@echo off\r\nnode "%~dp0falso.mjs" %*\r\n' : '#!/bin/sh\nexec node "$(dirname "$0")/falso.mjs" "$@"\n')
chmodSync(muse, 0o755)

const { anadirCarpetaBinarios } = await import('../src/main/binarios.ts')
anadirCarpetaBinarios(bin)
const M = await import('../src/main/muse.ts')
const { ADAPTADORES } = await import('../src/main/adaptadoresagente.ts')
const { RECETA_BASE } = await import('../src/main/recetabase.ts')
const { comandoConEleccion } = await import('../src/main/modelos.ts')
const { deListaMuse } = await import('../src/main/catalogo.ts')
const { conectarMcp } = await import('../src/main/chatherramientas.ts')
const { mediosConectados, mediosDisponibles } = await import('../src/main/mediosagente.ts')
const temporales = () => readdirSync(tmpdir()).filter((n) => n.startsWith('obsicut-muse-')).length
const antes = temporales()
try {
  const salida = join(base, 'proyecto')
  const clip = { tipo: 'video', prompt: 'Un "duende" en el río & la abuela %PATH%', formato: '9:16', modelo: 'Muse Video 2' }
  // 1. Sin sesión no se lanza nada.
  assert.deepEqual(M.estadoMuse(), { instalado: true, conectado: false })
  await assert.rejects(M.pedirMuse(clip, salida), /Conecta Muse/)
  assert.ok(!existsSync(registro))
  writeFileSync(process.env.MUSE_AUTH_PATH, '{}')
  assert.equal(M.estadoMuse().conectado, true)
  assert.equal(M.estadoMuse(false).conectado, false)

  // 2. Un clip: sale en la carpeta del proyecto, sin créditos, con el pedido entero y sin contribuir a entrenar.
  const r = await M.pedirMuse({ ...clip, segundos: 60 }, salida)
  assert.equal(readFileSync(r.archivo, 'utf8'), 'contenido')
  assert.ok(r.archivo.startsWith(salida) && r.archivo.endsWith('.mp4') && r.creditos === 0)
  let visto = JSON.parse(readFileSync(registro, 'utf8'))
  assert.ok(visto.pedido.includes(clip.prompt) && visto.pedido.includes('30 seconds') && visto.pedido.includes('9:16'))
  assert.equal(visto.a[visto.a.indexOf('--contributor-mode') + 1], 'off')
  assert.ok(!visto.a.includes('--yolo'), 'para generar no lleva todos los permisos')

  // 3. Una imagen con referencias: van copiadas y no se confunden con el resultado.
  const ref = join(base, 'mi foto.PNG')
  writeFileSync(ref, 'referencia')
  const i = await M.pedirMuse({ ...clip, tipo: 'imagen', modelo: 'Muse Image 2', referencias: [ref, ref] }, salida)
  visto = JSON.parse(readFileSync(registro, 'utf8'))
  assert.deepEqual(visto.refs, [1, 2])
  assert.equal(readFileSync(i.archivo, 'utf8'), 'contenido')

  // 4. Lo generado se trae aunque Muse salga con error; el límite se dice en palabras; editar video no va aquí.
  assert.ok(existsSync((await M.pedirMuse({ ...clip, prompt: 'SALE MAL' }, salida)).archivo))
  await assert.rejects(M.pedirMuse({ ...clip, prompt: 'LIMITE' }, salida), /llegó a su límite/)
  // Editar un video: entra en un tamaño exacto a 24 fps y vuelve con su forma y su duración.
  const original = join(base, 'mi video.mp4')
  assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=800x640:rate=30:duration=4.5', '-pix_fmt', 'yuv420p', original]).status, 0)
  const ed = await M.pedirMuse({ ...clip, video: original, referencias: [ref] }, salida)
  visto = JSON.parse(readFileSync(registro, 'utf8'))
  assert.ok(visto.pedido.includes('referencias/video.mp4') && visto.pedido.includes('5 seconds') && visto.pedido.includes('4:3') && visto.pedido.includes('referencias/1.png'))
  const { probeVideo } = await import('../src/main/ffmpeg.ts')
  const info = await probeVideo(ed.archivo)
  assert.ok(Math.abs(info.duration - 4.5) < 0.1 && Math.abs(info.width / info.height - 1.25) < 0.01, JSON.stringify(info))
  assert.deepEqual(M.encajeMuse(1080, 1920), { formato: '9:16', w: 720, h: 1280, cw: 720, ch: 1280, justo: true })
  const corte = new AbortController()
  corte.abort()
  await assert.rejects(M.pedirMuse(clip, salida, corte.signal))
  assert.equal(temporales(), antes, 'no deja carpetas temporales')

  // 5. El agente: su orden, sus modelos y las herramientas de Obsicut en el chat.
  const orden = ADAPTADORES.muse.orden(comandoConEleccion(RECETA_BASE.agentes.muse.comando, 'muse', { modelo: 'muse-spark-1.3', esfuerzo: 'high' }), base)
  assert.match(orden, /^muse exec --prompt-file "\{prompt\}" --contributor-mode off --model muse-spark-1\.3 --reasoning-effort high --/)
  const lista = deListaMuse('muse-spark-1.2\r\nmuse-spark-1.3\nmuse-image-2.0\nAviso: algo\n')
  assert.deepEqual(lista.map((m) => [m.nombre, Boolean(m.anterior)]), [['Muse Spark 1.2', true], ['Muse Spark 1.3', false]])
  const con = conectarMcp('muse', base, { url: 'http://127.0.0.1:1/mcp', contrasena: 'secreta' })
  assert.equal(con.entorno.RECORTE_MCP_TOKEN, 'secreta')
  assert.ok(!readFileSync(join(base, '.mcp.json'), 'utf8').includes('secreta'))

  // El cupo del plan, con su cuenta; con otra cuenta, la lectura vieja no vale.
  const U = await import('../src/main/uso.ts')
  await M.leerUsoMuse() // la que quedó de fondo al generar
  writeFileSync(process.env.MUSE_AUTH_PATH, JSON.stringify({ providers: { meta: { user_email: 'a@b.c' } } }))
  assert.equal(await M.leerUsoMuse(), true)
  const uso = (cuentaMuse) => U.estadoUso({ agentes: ['muse'], cuentaMuse, voz: false }).servicios[0]
  assert.deepEqual(uso('a@b.c').ventanas.map((v) => [v.nombre, v.usado]), [['5 horas', 0.17], ['semana', 0.05]])
  assert.equal(uso('a@b.c').cuenta, 'a@b.c')
  assert.equal(uso('otra@b.c').ventanas.length, 0)
  assert.deepEqual(U.deUsoMuse('error').ventanas, [])

  // 6. En la caja de crear, Muse no depende de Flow, ni Flow de Muse.
  const elegido = { imagenes: true, videos: true, modeloImagen: 'Nano Banana 2.1', modeloVideo: 'Muse Video 2' }
  assert.deepEqual(mediosDisponibles(mediosConectados(elegido, { flow: false, chatgpt: false, muse: true })), { imagenes: null, clips: 'Muse · Muse Video 2' })
  assert.equal(mediosDisponibles(mediosConectados(elegido, { flow: true, chatgpt: false, muse: false })).clips, null)
  console.log('Muse: clip, imagen, referencias, fallos, agente y caja de crear ✓')
} finally {
  rmSync(base, { recursive: true, force: true })
}
