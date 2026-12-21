// Crear en 3D con Three.js, sin nada más que el navegador del equipo: un modelo (lo mira por todos lados y lo saca en .glb)
// o un video dibujado cuadro a cuadro.    node motor3d/libre/hacer.mjs pedido.json
//
// pedido.json: { que: 'modelo' | 'previa' | 'movimiento' | 'video' | 'pieza', nombre, carpeta, tipo, guardar, ancho, alto, fps, duracion, desde,
// hasta, momentos, cuantos, transparente, modelos: [carpetas de la biblioteca] }. El código está en <carpeta>/codigo/<nombre>.js
// (y las demás piezas al lado, para importarlas). Deja todo en <carpeta>/salida/ y el resultado en <carpeta>/resultado.json.
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, resolve, sep } from 'node:path'
import { abrirPagina, playwright, THREE } from '../navegador.mjs'

const P = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const MOTOR = resolve(import.meta.dirname, '..')
const CODIGO = join(P.carpeta, 'codigo'), SALIDA = join(P.carpeta, 'salida')
const terminar = (r) => { writeFileSync(join(P.carpeta, 'resultado.json'), JSON.stringify(r)); process.exit(r.ok ? 0 : 1) }
const falla = (error) => terminar({ ok: false, error })
mkdirSync(SALIDA, { recursive: true })

// ---- el código: con export se usa tal cual; si no, es el cuerpo de una función con todo el taller a la mano
const TALLER = [...readFileSync(join(import.meta.dirname, 'taller.js'), 'utf8').matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map((m) => m[1])
const VIDEO = 'escena, camara, renderer, g2d, lienzo, ancho, alto, fps, duracion'
function preparar(texto) {
  if (/^\s*export\s/m.test(texto)) return texto
  // los import van arriba, todo en la primera línea: así los errores dicen la línea de verdad
  let arriba = ''
  const cuerpo = texto.replace(/^[ \t]*import\s+(?:[\w*{][^;]*?from\s*)?['"][^'"]+['"];?/gm, (m) => { arriba += `${m.trim().replace(/\s+/g, ' ').replace(/;?$/, ';')}`; return m.replace(/[^\n]/g, '') })
  return `import * as THREE from 'three';import * as T from 'taller';${arriba}const { ${TALLER.join(', ')} } = T;export default async function (datos) { const { ${VIDEO} } = datos?.renderer ? datos : {}; {${cuerpo}\n}}\n`
}
const leerCodigo = (archivo) => preparar(readFileSync(archivo, 'utf8').replace(/^\uFEFF/, ''))
if (!existsSync(join(CODIGO, `${P.nombre}.js`))) falla(`no hay código guardado con el nombre «${P.nombre}»`)
// la sintaxis, antes de abrir nada: Node dice la línea
// (la de este y la de las piezas que usa: otra a medio hacer no estorba)
const usadas = new Set([`${P.nombre}.js`])
for (const f of usadas) {
  if (!existsSync(join(CODIGO, f))) continue
  if (P.que !== 'pieza') for (const m of readFileSync(join(CODIGO, f), 'utf8').matchAll(/['"`]\.\/([\w.-]+\.js)['"`]/g)) usadas.add(m[1])
  const tmp = join(SALIDA, 'revisar.mjs')
  writeFileSync(tmp, leerCodigo(join(CODIGO, f)))
  const r = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8', windowsHide: true })
  rmSync(tmp, { force: true })
  if (r.status === 0) continue
  const linea = Number(/revisar\.mjs:(\d+)/.exec(r.stderr)?.[1] ?? 0)
  falla(`${f}${linea ? `, línea ${linea}` : ''}: ${/^SyntaxError: .*$/m.exec(r.stderr)?.[0] ?? r.stderr.slice(0, 400)}${linea ? `\n  ${(readFileSync(join(CODIGO, f), 'utf8').split('\n')[linea - 1] ?? '').trim().slice(0, 200)}` : ''}`)
}
if (P.que === 'pieza') terminar({ ok: true })

const pw = playwright([process.cwd(), process.env.RECORTE_MODULOS])
if (!pw) falla('falta playwright-core')

const TIPOS = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm' }
const PAGINA = `<!doctype html><meta charset="utf-8"><script type="importmap">{"imports":{"three":"${THREE}/build/three.module.js","three/webgpu":"${THREE}/build/three.webgpu.js","three/tsl":"${THREE}/build/three.tsl.js","three/addons/":"${THREE}/examples/jsm/","three/examples/jsm/":"${THREE}/examples/jsm/","taller":"/motor3d/libre/taller.js"}}</script>
<script>window.pedido = ${JSON.stringify(P).replace(/</g, '\\u003c')}</script><script type="module" src="/motor3d/libre/pagina.js"></script>`
/** Un archivo de una de estas carpetas, sin salirse de ella. */
function dentro(carpetas, pedido) {
  for (const c of carpetas) {
    const ruta = resolve(c, pedido)
    if (!existsSync(ruta) || !statSync(ruta).isFile()) continue
    const real = realpathSync(ruta)
    if (real.startsWith(realpathSync(c) + sep)) return real
  }
  return null
}
const modelos = (P.modelos ?? []).filter((c) => existsSync(c))
let ff = null, dichoFf = ''
const VIDEO_SALE = P.que === 'video' ? join(SALIDA, `${P.nombre}-${Date.now().toString(36)}.${P.transparente ? 'webm' : 'mp4'}`) : null
function empezarVideo() {
  const color = ['-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv']
  ff = spawn(process.env.FFMPEG || 'ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(P.fps), '-c:v', P.transparente ? 'png' : 'mjpeg', '-i', '-',
    ...(P.transparente ? ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '20', '-row-mt', '1', '-cpu-used', '4', '-auto-alt-ref', '0'] : [...color, '-c:v', 'libx264', '-crf', '16', '-preset', 'fast', '-movflags', '+faststart']), VIDEO_SALE], { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] })
  ff.stderr.on('data', (b) => { dichoFf = (dichoFf + b).slice(-2000) })
  ff.stdin.on('error', () => {})
  ff.fin = new Promise((r) => { ff.on('close', r); ff.on('error', (e) => { dichoFf += e.message; r(1) }) })
}
const recibir = (req) => new Promise((r, mal) => { const t = []; req.on('data', (b) => t.push(b)).on('end', () => r(Buffer.concat(t))).on('error', mal) })
const srv = createServer(async (req, res) => {
  try {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    if (req.method === 'POST') {
      const b = await recibir(req)
      if (url === '/empieza') empezarVideo()
      else if (url === '/cuadro') {
        if (ff.exitCode != null) { res.writeHead(500); return res.end(`no pude armar el video: ${dichoFf}`) }
        if (!ff.stdin.write(b)) await Promise.race([new Promise((r) => ff.stdin.once('drain', r)), ff.fin])
      } else if (['/vista', '/hoja'].includes(url)) writeFileSync(join(SALIDA, `${url.slice(1)}.jpg`), b)
      else if (url === '/glb') writeFileSync(join(SALIDA, 'modelo.glb'), b)
      return res.end('ok')
    }
    const sale = (cuerpo, tipo) => { res.writeHead(200, { 'content-type': tipo, 'cache-control': 'no-store' }); res.end(cuerpo) }
    if (url === '/') return sale(PAGINA, 'text/html; charset=utf-8')
    if (url === '/modelos-3d.json') return sale(JSON.stringify([...new Set(modelos.flatMap((c) => readdirSync(c).filter((n) => existsSync(join(c, n, 'ficha.json')))))]), 'application/json')
    const de = [['/codigo/', [CODIGO]], ['/motor3d/', [MOTOR]], ['/modelos-3d/', modelos]].find(([p]) => url.startsWith(p))
    const ruta = de && dentro(de[1], url.slice(de[0].length))
    if (!ruta) { res.writeHead(404); return res.end() }
    const suyo = extname(ruta) === '.js' && (de[0] === '/codigo/' || /[\\/]fuente[\\/]/.test(ruta))
    sale(suyo ? leerCodigo(ruta) : readFileSync(ruta), TIPOS[extname(ruta).toLowerCase()] ?? 'application/octet-stream')
  } catch (e) { res.writeHead(500); res.end(String(e.message)) }
}).listen(0, '127.0.0.1')
await new Promise((r) => srv.once('listening', r))
const origen = `http://127.0.0.1:${srv.address().port}`
for (const f of ['vista.jpg', 'hoja.jpg', 'modelo.glb']) rmSync(join(SALIDA, f), { force: true })

// Librerías y letras de internet, sí; mandar algo a otro lado o tocar otros programas del equipo, no.
const SIRVE = /^https:\/\/(cdn\.jsdelivr\.net|esm\.sh|unpkg\.com|cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|dl\.polyhaven\.org)\//
const ESPERA = 4 * 60_000
let nav = null, r = { ok: false, error: 'no encontré Edge ni Chrome en este equipo' }
const faltan = new Set(), dicho = []
try {
  nav = await abrirPagina(pw, { ancho: 800, alto: 800 })
  if (nav) {
    const pag = nav.pagina
    let ultimo = Date.now()
    await pag.exposeFunction('avanzar', (pct, texto) => { ultimo = Date.now(); console.log(`@@ ${pct.toFixed(3)} ${texto}`) })
    await pag.route('**/*', (ruta) => {
      const q = ruta.request(), u = q.url()
      if (u.startsWith(`${origen}/`) || /^(data|blob):/.test(u) || (SIRVE.test(u) && q.method() === 'GET')) return ruta.fallback()
      faltan.add(`${u.slice(0, 160)} (esa dirección no se abre desde aquí: baja el archivo y pásalo en "archivos")`)
      return ruta.abort()
    })
    pag.on('response', (x) => { if (x.status() >= 400 && !x.url().endsWith('/favicon.ico')) faltan.add(x.url().replace(origen, '').replace(/^\/codigo\//, '').slice(0, 160)) })
    pag.on('console', (m) => { if (dicho.length < 60 && !/GPU stall|GL Driver|Failed to load resource|THREE\.(WebGLProgram|GLTFExporter)/.test(m.text())) dicho.push(m.text().slice(0, 2000)) })
    pag.on('pageerror', (e) => dicho.push(String(e.message).slice(0, 300)))
    let cayo = false
    pag.on('crash', () => { cayo = true })
    await pag.goto(`${origen}/`)
    for (;;) {
      const x = await pag.waitForFunction(() => window.listo, null, { timeout: 5000, polling: 100 }).then((h) => h.jsonValue(), (e) => (/Timeout/.test(e.message) && !cayo ? null : Promise.reject(cayo ? new Error('crash') : e)))
      if (x) { r = x; break }
      if (Date.now() - ultimo > ESPERA) { r = { ok: false, error: `se quedó ${ESPERA / 60_000} minutos sin avanzar y lo detuve (¿un bucle sin fin?, ¿demasiado detalle en una sola pieza?)` }; break }
    }
  }
} catch (e) { r = { ok: false, error: /closed|crash/i.test(String(e.message)) ? 'el navegador se cerró: la escena no cupo en la memoria. Usa dispersar() para repetir, menos detalle o tomas con preparar()' : String(e.message || e).split('\n')[0] } }
if (nav) await Promise.race([nav.cerrar(), new Promise((s) => setTimeout(s, 8000))])
srv.close()
if (ff) {
  ff.stdin.end()
  const codigo = await ff.fin
  if (r.ok && codigo !== 0) r = { ok: false, error: `no pude armar el video: ${dichoFf.slice(-400)}` }
}
if (!r.ok) {
  // en qué línea del código pasó
  const m = /\/codigo\/([\w.-]+\.js):(\d+)/.exec(r.pila ?? '')
  const linea = m && existsSync(join(CODIGO, m[1])) ? (readFileSync(join(CODIGO, m[1]), 'utf8').split('\n')[m[2] - 1] ?? '').trim() : ''
  const antes = /Cannot access '(\w+)' before/.exec(r.error)?.[1], noEs = /^(\w+) is not defined/.exec(r.error)?.[1]
  const ayuda = antes && TALLER.includes(antes) ? `\n«${antes}» es una función del taller: ponle otro nombre a tu variable.` : noEs && TALLER.includes(noEs) ? `\nComo tu código usa export, trae lo del taller: import { ${noEs} } from 'taller'` : ''
  r = { ok: false, error: `${m ? `${m[1]}, línea ${m[2]}: ` : ''}${r.error}${linea ? `\n  ${linea.slice(0, 200)}` : ''}${ayuda}${faltan.size ? `\nNo se pudo abrir: ${[...faltan].slice(0, 8).join(' · ')}` : ''}${dicho.length ? `\nLa consola dijo:\n${dicho.slice(0, 8).join('\n')}` : ''}` }
  if (VIDEO_SALE) rmSync(VIDEO_SALE, { force: true })
} else {
  const si = (n) => (existsSync(join(SALIDA, n)) ? join(SALIDA, n) : undefined)
  r = { ...r, avisos: [...(r.avisos ?? []), ...[...faltan].slice(0, 8).map((x) => `No se pudo abrir: ${x}`)], consola: dicho, hoja: si('hoja.jpg'), vista: si('vista.jpg'), glb: si('modelo.glb'), ...(VIDEO_SALE ? { video: VIDEO_SALE } : {}) }
}
terminar(r)
