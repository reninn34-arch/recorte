// Exportar con la tarjeta gráfica (fase 1): el motor pinta cada cuadro y la propia ventana lo codifica con WebCodecs;
// FFmpeg solo copia el H.264 al MP4 y mezcla el sonido. Aquí el codificador es el de la página de Chrome (en el equipo de
// pruebas es el del procesador: RECORTE_CODIFICADOR_GPU=cpu lo permite); en la app, el de la tarjeta.
// Se comprueba que: el MP4 sale con los mismos cuadros y el sonido, con el color de siempre (BT.709, rango de TV) y casi
// igual que el del camino de FFmpeg; que con rótulos, o si la comprobación del codificador falla, o si falla a medio
// camino, sale igual por el camino de antes; y que la comprobación rechaza un codificador que cambia el color o usa
// cuadros B.
// npm run prueba:codificador-gpu
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportarTimeline } from '../src/main/exportar.ts'
import { usarPintorMotor } from '../src/main/motor/videoMotor.ts'
import { configCodificador, revisarPrueba, olvidarPruebasCodificador } from '../src/main/motor/codificadorGpu.ts'
import { normalizarTimeline } from '../src/shared/timeline.ts'

process.env.RECORTE_CODIFICADOR_GPU = 'cpu'

const dir = mkdtempSync(join(tmpdir(), 'recorte-gpu-'))
const ff = (args) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}
const ffprobe = (ruta, ...q) => spawnSync('ffprobe', ['-v', 'error', ...q, '-of', 'default=nw=1:nk=1', ruta], { encoding: 'utf8' }).stdout.trim()
const W = 640
const H = 360
const fondo = join(dir, 'fondo.mp4')
ff(['-f', 'lavfi', '-i', `testsrc2=s=${W}x${H}:r=30:d=6`, '-f', 'lavfi', '-i', 'sine=f=440:d=6', '-c:a', 'aac', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', fondo])
const proyecto = { id: 'p', name: 'gpu', source: { path: fondo, width: W, height: H, fps: 30, duration: 6 }, brand: { primary: '#ffffff' }, medios: [] }
const clip = (extra = {}) => ({ id: 'c1', fuente: 'principal', entrada: 0.5, salida: 3, mudo: false, ...extra })

// El pintor y el codificador, en una página de Chrome (como la ventana oculta de la app).
const leer = (ruta) => stripTypeScriptTypes(readFileSync(new URL(ruta, import.meta.url), 'utf8')).replace(/^import\s.*$/gm, '')
const { chromium } = await import('playwright-core')
const opciones = { headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }
const local = ['/opt/pw-browsers/chromium', process.env.CHROMIUM].filter((x) => x && existsSync(x))
const nav = await chromium.launch({ ...opciones, ...(local.length ? { executablePath: local[0] } : { channel: 'chrome' }) }).catch(() => chromium.launch({ ...opciones, channel: 'chrome' }))
// WebCodecs solo existe en un contexto seguro: la página se sirve desde localhost.
const { createServer } = await import('node:http')
const servidor = createServer((q, res) => res.writeHead(200, { 'content-type': 'text/html' }).end('<canvas id="c"></canvas>'))
await new Promise((r) => servidor.listen(0, '127.0.0.1', r))
const pagina = await nav.newPage()
await pagina.goto(`http://127.0.0.1:${servidor.address().port}/`)
await pagina.addScriptTag({ type: 'module', content: `${leer('../src/shared/motor/pintor.ts')}\n${leer('../src/shared/motor/codificador.ts')}\nwindow.Pintor = Pintor; window.CodificadorGpu = CodificadorGpu; window.cuadroPlano = cuadroPlano` })
await pagina.waitForFunction(() => 'Pintor' in window && 'CodificadorGpu' in window)
await pagina.evaluate(() => {
  const deB64 = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0))
  const aB64 = (u) => {
    let s = ''
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000))
    return btoa(s)
  }
  window.lutsRgba = {}
  window.trozos = []
  window.pintarYCodificar = async (escena, imagenes, luts, indice) => {
    Object.assign(window.lutsRgba, luts)
    const crudas = {}
    for (const [k, im] of Object.entries(imagenes)) crudas[k] = { ancho: im.ancho, alto: im.alto, formato: im.formato, fija: im.fija, datos: deB64(im.b64) }
    window.pintorRgba ??= new window.Pintor(new OffscreenCanvas(escena.ancho, escena.alto))
    await window.cod.codificar(window.pintorRgba.pintarCrudas(escena, crudas, (a) => window.lutsRgba[a] ?? null, true), indice)
  }
  window.abrirCod = async (cfg) => {
    window.trozos = []
    window.cod = new window.CodificadorGpu((d) => window.trozos.push(aB64(d)))
    return window.cod.abrir(cfg)
  }
  window.sacarTrozos = () => window.trozos.splice(0)
  window.terminarCod = async () => {
    await window.cod.terminar()
    window.cod.cerrar()
  }
  window.probarCod = async (cfg, colores) => {
    const sal = []
    const c = new window.CodificadorGpu((d) => sal.push(d))
    const codec = await c.abrir(cfg)
    if (!codec) return null
    for (let i = 0; i < cfg.claveCada; i++) await c.codificar(window.cuadroPlano(cfg.ancho, cfg.alto, ...colores[i % colores.length]), i)
    await c.terminar()
    c.cerrar()
    return { codec, datos: aB64(Uint8Array.from(sal.flatMap((x) => [...x]))) }
  }
})
const aBytes = (b64) => new Uint8Array(Buffer.from(b64, 'base64'))
const enviar = (im) => ({ ancho: im.ancho, alto: im.alto, formato: im.formato, fija: im.fija, b64: Buffer.from(im.datos).toString('base64') })
const lutsJson = (luts) => Object.fromEntries(Object.entries(luts).map(([k, l]) => [k, { tamano: l.tamano, datos: [...l.datos] }]))

/** El pintor de prueba: el de siempre (pintar) y el codificador de la página. */
const fabrica = async ({ falla = 0, colorMal = false } = {}) => {
  let pintados = 0
  let alTrozo = null
  return {
    pintar: async () => {
      throw new Error('el camino de siempre no se usa en esta prueba')
    },
    abrirCodificador: async (cfg, trozo) => {
      alTrozo = trozo
      return pagina.evaluate((cfg) => window.abrirCod(cfg), cfg)
    },
    pintarYCodificar: async (escena, imagenes, luts, indice) => {
      if (falla && ++pintados > falla) throw new Error('falla de prueba')
      await pagina.evaluate(({ escena, imagenes, luts, indice }) => window.pintarYCodificar(escena, imagenes, luts, indice), { escena, imagenes: Object.fromEntries(Object.entries(imagenes).map(([k, im]) => [k, enviar(im)])), luts: lutsJson(luts), indice })
      for (const t of await pagina.evaluate(() => window.sacarTrozos())) alTrozo?.(aBytes(t))
    },
    terminarCodificador: async () => {
      await pagina.evaluate(() => window.terminarCod())
      for (const t of await pagina.evaluate(() => window.sacarTrozos())) alTrozo?.(aBytes(t))
    },
    probarCodificador: async (cfg, colores) => {
      // «colorMal»: un codificador que cambia el color (se le piden otros colores de los que se comprueban).
      const r = await pagina.evaluate(({ cfg, colores }) => window.probarCod(cfg, colores), { cfg, colores: colorMal ? colores.map(([y, u, v]) => [255 - y, u, v]) : colores })
      return r && { codec: r.codec, datos: aBytes(r.datos) }
    },
    cerrar: () => {}
  }
}
// Un pintor sin codificador (la ventana de siempre): para ver que, sin él, todo sigue como antes.
const fabricaSinCodificador = async () => {
  const f = await fabrica()
  return { pintar: f.pintar, cerrar: f.cerrar }
}

// «pintar» (cuadro a cuadro) que usa el camino de siempre del motor: el de la página, en RGBA/YUV.
await pagina.evaluate(() => {
  window.pintarCuadro = (escena, imagenes, luts, yuv) => {
    const crudas = {}
    for (const [k, im] of Object.entries(imagenes)) crudas[k] = { ancho: im.ancho, alto: im.alto, formato: im.formato, fija: im.fija, datos: Uint8Array.from(atob(im.b64), (c) => c.charCodeAt(0)) }
    Object.assign(window.lutsRgba, luts)
    window.pintorRgba ??= new window.Pintor(new OffscreenCanvas(escena.ancho, escena.alto))
    const u = window.pintorRgba.pintarCrudas(escena, crudas, (a) => window.lutsRgba[a] ?? null, yuv)
    let s = ''
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000))
    return btoa(s)
  }
})
const pintarSiempre = async (escena, imagenes, luts = {}, yuv = false) =>
  aBytes(await pagina.evaluate(({ escena, imagenes, luts, yuv }) => window.pintarCuadro(escena, imagenes, luts, yuv), { escena, imagenes: Object.fromEntries(Object.entries(imagenes).map(([k, im]) => [k, enviar(im)])), luts: lutsJson(luts), yuv }))
const conGpu = (o = {}) => async () => ({ ...(await fabrica(o)), pintar: pintarSiempre })
const sinGpuPintor = async () => ({ pintar: pintarSiempre, cerrar: () => {} })

const exportar = async (nombre, tl, extra = {}) => {
  const salidas = join(dir, nombre)
  rmSync(salidas, { recursive: true, force: true })
  const r = await exportarTimeline(proyecto, tl, dir, { formato: 'original', subtitulos: false, calidad: 'alta', motor: true, ...extra }, () => {}, salidas)
  assert.equal(r.ok, true, `${nombre}: ${r.error}`)
  return r
}
const cuadros = (ruta) => Number(ffprobe(ruta, '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames'))
/** Un cuadro del MP4 en el segundo `t`, como PNG en base64, leído en BT.709 de rango de TV (lo que debe ser). */
const cuadro = (ruta, t) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', t.toFixed(3), '-i', ruta, '-frames:v', '1', '-vf', 'scale=in_color_matrix=bt709:in_range=tv', '-f', 'image2pipe', '-c:v', 'png', '-'])
  assert.equal(r.status, 0, String(r.stderr))
  return r.stdout.toString('base64')
}
const psnr = (a, b) => {
  const pa = join(dir, 'a.png')
  const pb = join(dir, 'b.png')
  writeFileSync(pa, Buffer.from(a, 'base64'))
  writeFileSync(pb, Buffer.from(b, 'base64'))
  const r = spawnSync('ffmpeg', ['-v', 'info', '-i', pa, '-i', pb, '-lavfi', '[0]scale=iw/2:-1[x];[1]scale=iw/2:-1[y];[x][y]psnr', '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m?.[1] === 'inf' ? 99 : Number(m?.[1] ?? 0)
}

const tl = normalizarTimeline({ clips: [clip(), { id: 'c2', fuente: 'principal', entrada: 4, salida: 5, mudo: false, fundido: 0.4 }] }, 6, {})

// 1. Con la tarjeta: el MP4 sale igual que el de FFmpeg (mismos cuadros, sonido, color de TV BT.709).
usarPintorMotor(sinGpuPintor)
const base = await exportar('base', tl)
assert.ok(!base.codificadoConGpu, 'sin codificador de la tarjeta, dice que codificó la tarjeta')
usarPintorMotor(conGpu())
olvidarPruebasCodificador()
const gpu = await exportar('gpu', tl)
assert.equal(gpu.codificadoConGpu, true, 'no codificó la tarjeta')
assert.equal(gpu.conMotor, true)
assert.equal(ffprobe(gpu.output, '-select_streams', 'v:0', '-show_entries', 'stream=codec_name'), 'h264')
assert.equal(ffprobe(gpu.output, '-select_streams', 'v:0', '-show_entries', 'stream=pix_fmt'), 'yuv420p')
for (const [campo, valor] of [['color_range', 'tv'], ['color_space', 'bt709'], ['color_primaries', 'bt709'], ['color_transfer', 'bt709']])
  assert.equal(ffprobe(gpu.output, '-select_streams', 'v:0', '-show_entries', `stream=${campo}`), valor, `el MP4 de la tarjeta no dice ${campo}=${valor}`)
assert.equal(cuadros(gpu.output), cuadros(base.output), 'el MP4 de la tarjeta no tiene los mismos cuadros')
assert.equal(ffprobe(gpu.output, '-select_streams', 'a', '-show_entries', 'stream=codec_name'), 'aac', 'el MP4 de la tarjeta no trae sonido')
// Las horas de los cuadros van seguidas a 30 por segundo (un H.264 «crudo» no las trae: FFmpeg las pone).
{
  const horas = ffprobe(gpu.output, '-select_streams', 'v:0', '-show_entries', 'packet=pts_time').split(/\r?\n/).map(Number)
  horas.forEach((h, i) => assert.ok(Math.abs(h - i / 30) < 0.002, `el cuadro ${i} tiene la hora ${h}`))
  assert.ok(Math.abs(Number(ffprobe(gpu.output, '-select_streams', 'v:0', '-show_entries', 'stream=duration')) - 3.5) < 0.1, 'el video dura distinto que el sonido')
}
const dur = (r) => Number(ffprobe(r.output, '-show_entries', 'format=duration'))
assert.ok(Math.abs(dur(gpu) - dur(base)) < 0.1, `duran distinto: ${dur(gpu)} y ${dur(base)}`)
{
  const notas = []
  for (const t of [0.3, 1.2, 2.2, 3.1]) {
    const db = psnr(cuadro(gpu.output, t), cuadro(base.output, t))
    notas.push(`${t.toFixed(1)} s: ${db.toFixed(1)} dB`)
    assert.ok(db >= 28, `${t} s: el MP4 de la tarjeta no se parece al de siempre (${db.toFixed(1)} dB)`)
  }
  console.log(`✓ exporta con la tarjeta: H.264 BT.709 de TV, ${cuadros(gpu.output)} cuadros, con sonido, como el de FFmpeg (${notas.join(', ')})`)
}

// 2. Sin sonido: no queda ningún filtro y sale igual.
{
  const mudo = normalizarTimeline({ clips: [clip({ mudo: true })] }, 6, {})
  const r = await exportar('mudo', mudo)
  assert.equal(r.codificadoConGpu, true)
  assert.equal(ffprobe(r.output, '-select_streams', 'a', '-show_entries', 'stream=codec_name'), '', 'un video mudo sale con sonido')
  assert.equal(cuadros(r.output), Math.round(2.5 * 30))
  console.log('✓ sin sonido (sin ningún filtro en FFmpeg) también sale')
}

// 3. Con rótulos, con tramo, vertical… lo que no es solo video: por el camino de siempre, y sin romper nada.
{
  const conTexto = normalizarTimeline({ clips: [clip()], textos: [{ id: 't1', inicio: 0.2, duracion: 1.5, texto: 'Hola', posicion: 'abajo' }] }, 6, {})
  const r = await exportar('texto', conTexto)
  assert.ok(!r.codificadoConGpu, 'con rótulos, la tarjeta codificó (FFmpeg tiene que tocar la imagen)')
  const tramo = await exportar('tramo', tl, { desde: 0.5, hasta: 2 })
  assert.equal(tramo.codificadoConGpu, true, 'con un tramo, no codificó la tarjeta')
  assert.equal(cuadros(tramo.output), 45)
  console.log('✓ con rótulos va por FFmpeg; con un tramo, por la tarjeta')
}

// 4. Si la comprobación falla (cambia el color, o no hay codificador), todo va por el camino de siempre.
{
  usarPintorMotor(conGpu({ colorMal: true }))
  olvidarPruebasCodificador()
  const r = await exportar('color-mal', tl)
  assert.ok(!r.codificadoConGpu, 'la comprobación dejó pasar un codificador que cambia el color')
  assert.equal(r.conMotor, true)
  usarPintorMotor(sinGpuPintor)
  olvidarPruebasCodificador()
  const sin = await exportar('sin-codificador', tl)
  assert.ok(!sin.codificadoConGpu)
  console.log('✓ si el codificador cambia el color, o no hay, se exporta como siempre (con el motor)')
}

// 5. Si falla a medio camino (ya entró H.264 a FFmpeg), la segunda vuelta pinta con el motor y codifica FFmpeg.
{
  usarPintorMotor(conGpu({ falla: 10 }))
  olvidarPruebasCodificador()
  const r = await exportar('falla', tl)
  assert.ok(!r.codificadoConGpu, 'con la tarjeta fallando, dice que codificó la tarjeta')
  assert.equal(r.conMotor, true, 'con la tarjeta fallando, ya no pintó el motor')
  assert.equal(cuadros(r.output), cuadros(base.output))
  console.log('✓ si la tarjeta falla a medio camino, el MP4 sale igual (el motor pinta, FFmpeg codifica)')
}

// 6. La comprobación rechaza lo que no sirve: cuadros B, color cambiado y cuadros de menos.
{
  const cfg = { ...configCodificador(W, H, 30), claveCada: 8 }
  const hacer = (args) => {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=s=${W}x${H}:r=30,format=yuv420p`, '-frames:v', String(cfg.claveCada), ...args, '-f', 'h264', '-'], { maxBuffer: 1 << 26 })
    assert.equal(r.status, 0, String(r.stderr))
    return new Uint8Array(r.stdout)
  }
  const conB = hacer(['-c:v', 'libx264', '-x264-params', 'bframes=2:b-adapt=0:keyint=8'])
  assert.match(String(await revisarPrueba(conB, cfg)), /cuadros B/, 'no rechazó cuadros B')
  const negro = hacer(['-c:v', 'libx264', '-bf', '0', '-g', '8'])
  assert.match(String(await revisarPrueba(negro, cfg)), /cambia el color/, 'no rechazó un color distinto')
  assert.match(String(await revisarPrueba(negro, { ...cfg, claveCada: 9 })), /cuadros/, 'no rechazó cuadros de menos')
  console.log('✓ la comprobación rechaza cuadros B, un color cambiado y cuadros de menos')
}

await nav.close()
servidor.close()
rmSync(dir, { recursive: true, force: true })
console.log('exportar con la tarjeta gráfica ✓')
