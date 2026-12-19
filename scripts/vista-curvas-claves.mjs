// Recorre en la app de verdad los fotogramas clave y las curvas Bézier de un texto, una capa y un clip: el diálogo, el
// teclado, el arrastre, los choques, los límites, deshacer y rehacer, guardar y reabrir; y mide que el MP4 coincida con
// el monitor cuadro a cuadro. Usa un perfil y un proyecto temporales, que borra al terminar.
// Uso: npm run build && node scripts/vista-curvas-claves.mjs            (las cuatro partes)
//      node scripts/vista-curvas-claves.mjs texto|capa|clip|mp4       (una sola)
// El MP4 se compara siempre con el monitor al doble de resolución, para medir posiciones y no el suavizado de los bordes.
// Con RECORTE_CARGA=1, las otras tres: ventana de 1080 × 700, pantalla al 150 % y 60 capas más en la línea de tiempo.
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import electronPath from 'electron'

const raiz = resolve(import.meta.dirname, '..')
const PARTES = ['texto', 'capa', 'clip', 'mp4']
const parte = process.argv[2]
const carga = Boolean(process.env.RECORTE_CARGA)
if (!parte) {
  // Cada parte, en su propia app y su propio perfil: no dependen unas de otras. De dos en dos, para no ahogar el equipo.
  const codigos = []
  const correr = (p) => new Promise((ok) => {
    const h = spawn(process.execPath, [import.meta.filename, p], { cwd: raiz })
    let todo = ''
    h.stdout.on('data', (d) => (todo += d))
    h.stderr.on('data', (d) => (todo += d))
    h.on('close', (codigo) => { console.log(`===== ${p}\n${todo.trim()}`); codigos.push(codigo); ok() })
  })
  const cola = [...PARTES]
  await Promise.all([0, 1].map(async () => { while (cola.length) await correr(cola.shift()) }))
  process.exit(codigos.some(Boolean) ? 1 : 0)
}
const puerto = 9347 + PARTES.indexOf(parte)
const datos = join(tmpdir(), `recorte-curvas-${parte}-${Date.now()}`)
const salida = join(tmpdir(), 'recorte-vista-curvas')
mkdirSync(datos, { recursive: true })
mkdirSync(salida, { recursive: true })
const ff = (args) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 28 })
  if (r.status !== 0) throw new Error(String(r.stderr))
  return r.stdout
}
// Cada pieza, de un color puro: así se mide dónde está en el monitor y en el MP4.
const video = join(datos, 'prueba-curvas-claves.mp4')
ff(['-f', 'lavfi', '-i', 'color=c=0x2020ff:s=1280x720:d=4:r=30', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '4', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', video])
const foto = join(datos, 'roja.png')
ff(['-f', 'lavfi', '-i', 'color=c=0xff2020:s=600x400', '-frames:v', '1', foto])

const entorno = { ...process.env }
delete entorno.ELECTRON_RUN_AS_NODE
let app, c
// Las ventanas de las cuatro partes se tapan unas a otras: sin esto, Chromium frena los temporizadores (y el guardado) de las de abajo.
const A_LA_VISTA = ['--disable-features=CalculateNativeWinOcclusion', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']
const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
const js = JSON.stringify
let malas = 0
let buenas = 0
const comprobar = (ok, texto) => {
  console.log(`${ok ? 'bien' : 'MAL'}: ${texto}`)
  ok ? buenas++ : malas++
  if (!ok) process.exitCode = 1
}
async function conectar() {
  let url
  for (let i = 0; i < 160 && !url; i++) {
    try {
      url = (await (await fetch(`http://127.0.0.1:${puerto}/json/list`)).json()).find((t) => t.type === 'page' && !t.url.startsWith('devtools://'))?.webSocketDebuggerUrl
    } catch {}
    if (!url) await esperar(250)
  }
  if (!url) throw new Error('No apareció la ventana.')
  const ws = new WebSocket(url)
  let n = 0
  const pend = new Map()
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data)
    const p = pend.get(m.id)
    if (!p) return
    pend.delete(m.id)
    m.error ? p[1](new Error(m.error.message)) : p[0](m.result)
  })
  await new Promise((r) => ws.addEventListener('open', r, { once: true }))
  c = { enviar: (method, params = {}) => new Promise((ok, mal) => { const id = ++n; pend.set(id, [ok, mal]); ws.send(js({ id, method, params })) }), cerrar: () => ws.close() }
  await c.enviar('Runtime.enable')
  await c.enviar('Emulation.setDeviceMetricsOverride', carga && parte !== 'mp4' ? { width: 1080, height: 700, deviceScaleFactor: 1.5, mobile: false } : { width: 1600, height: 1000, deviceScaleFactor: parte === 'mp4' ? 2 : 1, mobile: false })
}
async function abrirApp() {
  app = spawn(electronPath, ['.', `--remote-debugging-port=${puerto}`, `--user-data-dir=${datos}`, ...A_LA_VISTA], { cwd: raiz, stdio: 'ignore', env: entorno })
  await conectar()
  await esperar(1500)
}
async function cerrarApp() {
  const fin = new Promise((r) => app.once('exit', r))
  // Como el botón de cerrar: guarda lo pendiente. La respuesta puede no llegar (la ventana ya se fue).
  void c.enviar('Runtime.evaluate', { expression: 'window.close()' }).catch(() => {})
  await Promise.race([fin, esperar(5000)])
  c.cerrar()
  if (app.exitCode === null) app.kill()
  await Promise.race([fin, esperar(3000)])
}
const evaluar = async (expression) => {
  const r = await c.enviar('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
  return r.result.value
}
const raton = (type, x, y, extra = {}) => c.enviar('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra })
async function clic(p) {
  await raton('mouseMoved', p.x, p.y, { buttons: 0 })
  await raton('mousePressed', p.x, p.y)
  await raton('mouseReleased', p.x, p.y)
  await esperar(120)
}
async function pulsar(key, vk, modifiers = 0, code = key, texto) {
  await c.enviar('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, modifiers, ...(texto ? { text: texto } : {}) })
  await c.enviar('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, modifiers })
  await esperar(130)
}
const escape = () => pulsar('Escape', 27)
const supr = () => pulsar('Delete', 46)
const deshacer = () => pulsar('z', 90, 2, 'KeyZ')
const rehacer = () => pulsar('z', 90, 2 | 8, 'KeyZ')
const flecha = (dir, mayus = false) => pulsar(dir < 0 ? 'ArrowLeft' : 'ArrowRight', dir < 0 ? 37 : 39, mayus ? 8 : 0)
/** El centro de un elemento (lo lleva a la vista). `expr` es una expresión que da el elemento. */
const centro = (expr) => evaluar(`(() => { const e = ${expr}; if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height } })()`)
const porEtiqueta = (t) => `document.querySelector('[aria-label=${js(t)}]')`
async function captura(nombre, clip) {
  const s = await c.enviar('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) })
  const ruta = join(salida, nombre)
  writeFileSync(ruta, Buffer.from(s.data, 'base64'))
  return ruta
}
let id
/** El montaje como quedó guardado en el disco (espera al guardado automático). */
const guardado = async () => {
  // La app guarda 0,7 s después del último cambio (más, si el equipo está ocupado): hasta que lleve un rato igual.
  const quieto = carga ? 1500 : 1100
  let antes = ''
  let desde = Date.now()
  while (Date.now() - desde < quieto) {
    const ahora = await evaluar(`window.recorte.abrirProyecto(${js(id)}).then((p) => JSON.stringify(p.timeline))`)
    if (ahora !== antes) [antes, desde] = [ahora, Date.now()]
    await esperar(150)
  }
  return JSON.parse(antes)
}
async function abrirProyecto() {
  await evaluar("[...document.querySelectorAll('button')].find(b => /^Mis videos/i.test(b.innerText.trim()))?.click()")
  const abierto = await evaluar(`(async () => {
    for (let i = 0; i < 40; i++) {
      if (document.querySelector('.monitor-cuadro')?.getBoundingClientRect().width > 0 && document.querySelector('.tl-regla')) return true
      const tarjeta = [...document.querySelectorAll('button, [role=button], a, .card, article, li')].reverse().find((el) => /^\\s*prueba curvas claves/i.test(el.textContent || '') && el.getBoundingClientRect().width > 0)
      if (tarjeta) tarjeta.click()
      await new Promise((r) => setTimeout(r, 400))
    }
    return false
  })()`)
  if (!abierto) throw new Error(`No pude abrir el proyecto (${await captura('no-abrio.png')})`)
  await esperar(1200)
  await evaluar(`[...document.querySelectorAll('button')].find((b) => /Ahora no/.test(b.textContent || ''))?.click()`)
  await esperar(600)
}

const C = 1 / 30
const casi = (a, b, tol = 0.0021) => Math.abs(a - b) <= tol
const PIEZAS = [
  // `otros`: parámetros de la misma pieza con claves en los mismos segundos, que no deben cambiar.
  { tipo: 'texto', elegir: `document.querySelector('.tl-rotulo:not(.tl-capa)')`, existe: (t) => t.textos.length === 1, lista: (t) => t.textos[0].claves.y, claves: (t) => t.textos[0].claves, p: 'y', carril: 'Posición del texto', curva: 'Sitio' },
  { tipo: 'capa', elegir: `document.querySelector('.tl-capa')`, existe: (t) => t.capas.some((x) => x.id === 'k1'), lista: (t) => t.capas[0].claves.x, claves: (t) => t.capas[0].claves, p: 'x', carril: 'Sitio ↔', curva: 'Sitio ↔' },
  { tipo: 'clip', elegir: `document.querySelector('.tl-clip')`, existe: (t) => t.clips.length === 1, lista: (t) => t.clips[0].claves.escala, claves: (t) => t.clips[0].claves, p: 'escala', carril: null, curva: null }
]
const FINAL = [0.68, -0.42, 0.32, 1.42]

async function probar(q) {
  const di = (ok, t) => comprobar(ok, `${q.tipo}: ${t}`)
  await evaluar('document.activeElement?.blur?.()')
  await escape()
  const pieza = await centro(q.elegir)
  if (!pieza) return di(false, 'está en la línea de tiempo')
  await clic(pieza)
  await esperar(400)
  if (!q.carril) {
    // El nombre de la fila de la escala del clip (la primera que tiene tres claves).
    q.carril = q.curva = await evaluar(`[...document.querySelectorAll('.aj-carril')].find((e) => e.querySelectorAll('.aj-carril-clave').length === 3)?.getAttribute('aria-label').replace('Fotogramas clave de ', '') ?? null`)
    if (!q.carril) { await captura('sin-carril.png'); return di(false, 'muestra el carril de la escala') }
  }
  const CARRIL = porEtiqueta(`Fotogramas clave de ${q.carril}`)
  const ROMBOS = `[...(${CARRIL}?.querySelectorAll('.aj-carril-clave') ?? [])]`
  const tiempos = () => evaluar(`${ROMBOS}.map((e) => Number(e.dataset.ms) / 1000)`)
  const CURVA = porEtiqueta(`Editar curva de ${q.curva}`)
  const DIALOGO = `document.querySelector('dialog.ed-curva-libre[open]')`
  const boton = (t) => centro(`[...(${DIALOGO}?.querySelectorAll('button') ?? [])].find((b) => b.textContent === ${js(t)})`)
  const perfil = (v) => evaluar(`(() => { const s = ${DIALOGO}.querySelector('select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${js(v)}); s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  const valores = () => evaluar(`[...(${DIALOGO}?.querySelectorAll('input') ?? [])].map((i) => Number(i.value))`)
  const abierto = () => evaluar(`Boolean(${DIALOGO})`)
  const foco = (i) => evaluar(`${ROMBOS}[${i}].focus()`)
  const enFoco = () => evaluar(`document.activeElement?.getAttribute('aria-label') ?? ''`)
  const abrir = async () => { await clic(await centro(CURVA)); await esperar(150) }

  const base = await guardado()
  di((await tiempos()).length === 3, `su carril muestra las tres claves (${(await tiempos()).join(' · ')})`)
  await foco(0)
  await pulsar('Enter', 13, 0, 'Enter', '\r')
  if (!(await centro(CURVA))) { await captura(`sin-curva-${q.tipo}.png`); return di(false, 'en una clave con otra después, ofrece editar la curva') }
  di(true, 'en una clave con otra después, ofrece editar la curva')

  // El diálogo: Escape, Cancelar y los atajos de detrás.
  await abrir()
  di(await abierto(), 'el diálogo se abre')
  await perfil('Impulso')
  await escape()
  di(!(await abierto()) && (await enFoco()).startsWith('Editar curva de'), 'Escape lo cierra y devuelve el foco al botón')
  await abrir()
  await perfil('Impulso')
  await evaluar(`${DIALOGO}.querySelector('select').focus()`)
  await supr()
  await deshacer()
  await pulsar('s', 83, 0, 'KeyS', 's')
  di(await abierto(), 'con el diálogo abierto, los atajos no lo cierran')
  await clic(await boton('Cancelar'))
  di(!(await abierto()) && js(await guardado()) === js(base), 'Cancelar no cambia nada, ni los atajos tocaron el montaje de detrás')

  // Arrastrar un tirador: Escape deshace el gesto, no cierra.
  await abrir()
  const v0 = await valores()
  const tirador = await centro(`${DIALOGO}.querySelectorAll('circle')[0]`)
  await raton('mouseMoved', tirador.x, tirador.y, { buttons: 0 })
  await raton('mousePressed', tirador.x, tirador.y)
  await raton('mouseMoved', tirador.x + 20, tirador.y + 14)
  await esperar(120)
  const v1 = await valores()
  await escape()
  await raton('mouseReleased', tirador.x + 20, tirador.y + 14)
  await esperar(120)
  di(js(v1) !== js(v0) && js(await valores()) === js(v0) && (await abierto()), 'Escape a medio arrastre del tirador lo devuelve y deja el diálogo abierto')
  await raton('mousePressed', tirador.x, tirador.y)
  await raton('mouseMoved', tirador.x + 20, tirador.y + 14)
  await raton('mouseReleased', tirador.x + 20, tirador.y + 14)
  await esperar(120)
  const v2 = await valores()
  await clic(await boton('Aplicar'))
  const conTirador = await guardado()
  di(js(q.lista(conTirador)[0].bezier) === js(v2), `la curva dibujada con el tirador se guarda (${v2.join(', ')})`)
  await deshacer()
  di(js(await guardado()) === js(base), 'un Ctrl+Z la quita entera')

  // Un perfil, deshacer, rehacer y volver a abrirlo.
  await abrir()
  await perfil('Ida y vuelta')
  await clic(await boton('Aplicar'))
  di(!(await abierto()) && (await enFoco()).startsWith('Editar curva de'), 'Aplicar cierra y devuelve el foco')
  const conCurva = await guardado()
  di(js(q.lista(conCurva)[0].bezier) === js(FINAL) && q.lista(conCurva).slice(1).every((k) => !k.bezier), 'la Bézier queda solo en su clave')
  di(Object.keys(q.claves(base)).every((p) => p === q.p || js(q.claves(base)[p]) === js(q.claves(conCurva)[p])), 'los demás parámetros no cambian')
  await deshacer()
  di(js(await guardado()) === js(base), 'deshacer: vuelve en un solo paso')
  await rehacer()
  di(js(await guardado()) === js(conCurva), 'rehacer: la curva vuelve igual')
  await abrir()
  di(js(await valores()) === js(FINAL), 'al reabrir el diálogo están los valores guardados')
  await escape()

  // Mover la clave del medio con el teclado.
  await foco(1)
  await flecha(1)
  const t1 = await tiempos()
  di(casi(t1[1], 1.5 + C) && t1.length === 3, `→ la mueve un cuadro (1.5 → ${t1[1]})`)
  di((await enFoco()).startsWith('Clave de'), 'el foco sigue en la clave movida')
  await flecha(1, true)
  const t2 = await tiempos()
  di(casi(t2[1], 1.5 + 11 * C), `Mayús+→ la mueve diez (${t2[1]})`)
  const movida = await guardado()
  di(casi(q.lista(movida)[1].f, 1.5 + 11 * C) && q.lista(movida)[1].v === q.lista(base)[1].v && js(q.lista(movida)[0]) === js(q.lista(conCurva)[0]), 'conserva su valor, y la de antes su curva')
  await deshacer()
  di(casi((await tiempos())[1], 1.5 + C), 'cada pulsación es un paso: el primer Ctrl+Z deshace los diez')
  await deshacer()
  di(js(await guardado()) === js(conCurva), 'y el segundo, el otro cuadro')
  await rehacer()
  await rehacer()
  di(js(await guardado()) === js(movida), 'rehacer dos veces la deja donde estaba')
  await deshacer()
  await deshacer()

  // Dos teclas seguidas, sin esperar al dibujo: las dos mueven la clave.
  await foco(1)
  for (let k = 0; k < 2; k++) for (const type of ['keyDown', 'keyUp']) void c.enviar('Input.dispatchKeyEvent', { type, key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 })
  await esperar(500)
  di(casi((await tiempos())[1], 1.5 + 2 * C), `dos → muy seguidas la mueven dos cuadros (${(await tiempos())[1]})`)
  await deshacer()
  await deshacer()

  // Arrastrar, cancelar y chocar.
  const carril = await centro(CARRIL)
  const x = (t) => carril.x - carril.w / 2 + (carril.w * t) / 4
  const arrastrar = async (i, a, cancelar) => {
    const r = await centro(`${ROMBOS}[${i}]`)
    await raton('mouseMoved', r.x, r.y, { buttons: 0 })
    await raton('mousePressed', r.x, r.y)
    for (let k = 1; k <= 8; k++) await raton('mouseMoved', r.x + ((x(a) - r.x) * k) / 8, r.y)
    await esperar(100)
    if (cancelar) await escape()
    await raton('mouseReleased', x(a), r.y)
    await esperar(250)
  }
  await arrastrar(1, 2, true)
  di(js(await guardado()) === js(conCurva), 'Escape a medio arrastre la deja donde estaba')
  await arrastrar(0, 1)
  const arrastrada = await guardado()
  di(Math.abs(q.lista(arrastrada)[0].f - 1) < 0.06 && js(q.lista(arrastrada)[0].bezier) === js(FINAL), `arrastrarla la lleva con su curva (a ${q.lista(arrastrada)[0].f} s)`)
  await deshacer()
  di(js(await guardado()) === js(conCurva), 'el arrastre entero es un solo paso')
  await arrastrar(0, 1.5)
  const aviso = await evaluar(`${CARRIL}.querySelector('[role=status]')?.textContent ?? ''`)
  di(js(await guardado()) === js(conCurva) && /otra clave/.test(aviso), 'soltarla encima de otra no pisa ninguna y avisa')
  // Cruzar por encima de la siguiente y quedar al otro lado: no se pierde ninguna.
  await arrastrar(0, 2)
  const cruzada = q.lista(await guardado())
  di(cruzada.length === 3 && cruzada[0].v === q.lista(base)[1].v && js(cruzada[1].bezier) === js(FINAL), 'cruzar a otra la pasa de largo sin borrarla')
  await deshacer()

  // Acercarla con el teclado hasta el límite con la vecina, y contra el principio.
  await foco(0)
  for (let k = 0; k < 4; k++) await flecha(1, true)
  const junto = await tiempos()
  di(junto.length === 3, `acercarla a la vecina con el teclado no la pisa (${junto.join(' · ')})`)
  for (let k = 0; k < 8; k++) await flecha(-1, true)
  const limite = await tiempos()
  di(limite.length === 3 && limite[0] === 0, `contra el principio se queda en 0 (${limite.join(' · ')})`)
  for (let k = 0; k < 20 && js(await tiempos()) !== js([0.5, 1.5, 2.5]); k++) await deshacer()
  di(js(await guardado()) === js(conCurva), 'deshaciendo todo vuelve a la curva aplicada')

  // Supr: la clave, no la pieza.
  await foco(1)
  await supr()
  const sin = await guardado()
  di(q.lista(sin).length === 2 && q.existe(sin) && Object.keys(q.claves(base)).every((p) => p === q.p || js(q.claves(base)[p]) === js(q.claves(sin)[p])), 'Supr quita solo esa clave y la pieza sigue')
  await deshacer()
  di(js(await guardado()) === js(conCurva), 'y Ctrl+Z la devuelve')
}

async function elegirMomento(t) {
  await evaluar(`document.querySelector('button.tl-tc-grande').click()`)
  await esperar(100)
  await evaluar(`document.querySelector('input.tl-tc-grande').select()`)
  await c.enviar('Input.insertText', { text: `00:00:0${Math.floor(t / 30)}:${String(t % 30).padStart(2, '0')}` })
  await pulsar('Enter', 13, 0, 'Enter', '\r')
  await esperar(450)
}
/** Dónde está cada color (centro y tamaño, en fracción del cuadro) en una imagen RGB. */
function medir(rgb, w, h) {
  const r = {}
  for (const [nombre, es] of [['texto', (a, b, d) => b > 150 && a < 110 && d < 110], ['capa', (a, b, d) => a > 150 && b < 110 && d < 110], ['clip', (a, b, d) => d > 150 && a < 110 && b < 110]]) {
    let [x0, y0, x1, y1] = [w, h, -1, -1]
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3
      if (es(rgb[i], rgb[i + 1], rgb[i + 2])) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
    }
    r[nombre] = x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1]
  }
  return r
}

async function compararMp4() {
  // El MP4 entero frente al monitor, cuadro a cuadro, en la misma resolución y a 30 por segundo.
  const r = await evaluar(`window.recorte.exportarTimeline(${js(id)}, ${js(await guardado())}, { formato: 'original', subtitulos: false, fps: 30, calidad: 'alta', nombre: 'curvas', carpeta: ${js(datos)} })`)
  if (!r?.ok) throw new Error(`No se exportó: ${js(r)}`)
  const mp4 = r.archivo ?? r.ruta ?? join(datos, 'curvas.mp4')
  await evaluar('document.activeElement?.blur?.()')
  await escape()
  const W = 1280
  const H = 720
  // Que se vaya el aviso de la exportación (encoge el monitor) antes de medir.
  const ancho = () => evaluar(`document.querySelector('.monitor-cuadro').getBoundingClientRect().width`)
  for (let w = 0, igual = 0, k = 0; igual < 8 && k < 80; k++) {
    const a = await ancho()
    igual = a === w ? igual + 1 : 0
    w = a
    await esperar(250)
  }
  let peor = 0
  const por = {}
  for (const n of [10, 15, 18, 21, 25, 30, 35, 40, 43, 45, 52, 60, 68, 75, 90]) {
    await elegirMomento(n)
    // En cada captura: el aviso de la exportación cambia el tamaño del monitor al irse.
    const b = await evaluar(`(() => { const r = document.querySelector('.monitor-cuadro').getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height } })()`)
    const png = await captura(`monitor-${n}.png`, b)
    const aRgb = (entrada, filtro) => ff([...entrada, '-vf', `${filtro}scale=${W}:${H}:flags=bilinear,format=rgb24`, '-frames:v', '1', '-f', 'rawvideo', '-'])
    const m = medir(aRgb(['-i', png], ''), W, H)
    const f = medir(aRgb(['-i', mp4], `select=eq(n\\,${n}),`), W, H)
    for (const pieza of ['texto', 'capa', 'clip']) {
      const d = m[pieza] && f[pieza] ? Math.max(...m[pieza].map((v, i) => Math.abs(v - f[pieza][i]))) : 999
      peor = Math.max(peor, d)
      por[pieza] = Math.max(por[pieza] ?? 0, d)
      if (d > 4) comprobar(false, `cuadro ${n}, ${pieza}: monitor ${m[pieza]} y MP4 ${f[pieza]}`)
    }
  }
  comprobar(peor <= 4, `el MP4 coincide con el monitor en 15 momentos: como mucho ${peor.toFixed(0)} px de ${W} (${js(por)})`)
}

try {
  await abrirApp()
  await evaluar('window.recorte.actualizacionEstado().then(e => window.recorte.preferenciasGuardar({guiaVista:true, novedadesVistas:e.version}))')
  id = (await evaluar(`window.recorte.crearProyecto(${js(video)})`)).project.id
  const medio = (await evaluar(`window.recorte.importarRutas(${js(id)}, [${js(foto)}])`)).agregados[0]
  // Para comparar el MP4, las curvas ya puestas: una que se pasa por los dos lados y otra casi vertical.
  const curva = (bezier) => (parte === 'mp4' ? { bezier } : {})
  const tres = (a, b, d) => [{ f: 0.5, v: a, ...curva(FINAL) }, { f: 1.5, v: b, ...curva([0.95, 0, 0.05, 1]) }, { f: 2.5, v: d }]
  const timeline = {
    version: 1,
    clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 4, claves: { escala: tres(1, 0.6, 0.85), posx: [{ f: 0.5, v: 0 }, { f: 2.5, v: 0.1 }] } }],
    // Solo Y tiene claves de sitio: X se queda quieta.
    textos: [{ id: 't1', inicio: 0, duracion: 4, texto: 'HHHH', posicion: 'centro', x: 0.3, y: 0.3, sinCaja: true, contorno: 0, sombra: 0, color: '#00ff00', claves: { y: tres(0.25, 0.7, 0.45), tamano: [{ f: 0.5, v: 1 }, { f: 2.5, v: 1.6 }] } }],
    capas: [{ id: 'k1', fuente: medio, inicio: 0, duracion: 4, x: 0.5, y: 0.55, ancho: 0.15, claves: { x: tres(0.55, 0.8, 0.6), ancho: [{ f: 0.5, v: 0.12 }, { f: 2.5, v: 0.2 }] } }, ...(carga ? Array.from({ length: 60 }, (_, i) => ({ id: `m${i}`, fuente: medio, inicio: 3 + i * 0.015, duracion: 0.1, x: 0.05, y: 0.05, ancho: 0.02 })) : [])]
  }
  await evaluar(`(async () => { const p = await window.recorte.abrirProyecto(${js(id)}); await window.recorte.guardarProyecto({ ...p, timeline: ${js(timeline)} }); location.reload() })()`).catch(() => {})
  await esperar(2500)
  c.cerrar()
  await conectar()
  await esperar(1000)
  await abrirProyecto()
  const q = PIEZAS.find((x) => x.tipo === parte)
  if (q) {
    await probar(q)

    // Bloqueada (el clip, con su pista): sus claves no se tocan, pero se puede ir a ellas.
    const alternarCandado = (verbo) => evaluar(q.tipo === 'clip' ? `document.querySelector('[aria-label="${verbo} la pista Video"]').click()` : `[...document.querySelectorAll('.ed-inspector button')].find((b) => b.textContent.trim() === '${verbo}').click()`)
    const R = porEtiqueta(`Fotogramas clave de ${q.carril}`)
    const antes = await guardado()
    await alternarCandado('Bloquear')
    await esperar(300)
    const fija = await guardado()
    comprobar(js(fija) !== js(antes), `${q.tipo}: se bloquea`)
    await evaluar(`${R}.querySelector('.aj-carril-clave').focus()`)
    await pulsar('Enter', 13, 0, 'Enter', '\r')
    comprobar(await evaluar(`${R}.querySelector('.aj-carril-clave').classList.contains('is-aqui')`), `${q.tipo} bloqueado: se puede ir a una clave`)
    await flecha(1)
    await supr()
    const p = await centro(`${R}.querySelector('.aj-carril-clave')`)
    await raton('mouseMoved', p.x, p.y, { buttons: 0 })
    await raton('mousePressed', p.x, p.y)
    await raton('mouseMoved', p.x + 30, p.y)
    await raton('mouseReleased', p.x + 30, p.y)
    comprobar(js(await guardado()) === js(fija), `${q.tipo} bloqueado: ni el teclado ni el ratón mueven o quitan sus claves`)
    comprobar(await evaluar(`${porEtiqueta(`Editar curva de ${q.curva}`)}?.disabled === true && ${porEtiqueta(`Quitar la clave de ${q.curva}`)}?.disabled === true`), `${q.tipo} bloqueado: ni su curva ni su rombo se pueden cambiar`)
    await alternarCandado('Desbloquear')
    const libre = await guardado()
    comprobar(js(q.lista(libre)) === js(q.lista(antes)), `${q.tipo}: al desbloquear, todo sigue igual`)

    // Guardar, cerrar la app entera y volver a abrirla.
    await captura(`editor-${parte}.png`)
    await cerrarApp()
    await abrirApp()
    await abrirProyecto()
    const despues = await guardado()
    if (js(despues) !== js(libre)) console.log(`antes:   ${js(libre)}\ndespués: ${js(despues)}`)
    comprobar(js(despues) === js(libre) && js(q.lista(despues)[0].bezier) === js(FINAL), `${q.tipo}: cerrar la app y reabrir deja el montaje idéntico, con su Bézier`)
  } else await compararMp4()
} finally {
  console.log(`vista-curvas-claves: ${buenas} bien, ${malas} mal · capturas en ${salida}`)
  await cerrarApp().catch(() => app?.kill())
  for (let i = 0; i < 8; i++) {
    try { rmSync(datos, { recursive: true, force: true }); break } catch { await esperar(500) }
  }
}
