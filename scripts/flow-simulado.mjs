// Un Flow de mentira para probar sin cuenta de Google: una página local que imita lo que Obsicut lee de la de Flow
// (tarjetas `flow-tile-container` con su porcentaje mientras generan, su icono «redo» si son generadas, «play_circle» si
// son clips, la portada como <img> y el menú del clic derecho con «download» que baja un blob). Lo que se genera sigue
// en el servidor aunque se cierre el navegador, como en Flow.
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'

// Un PNG de 1×1, para las portadas.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><style>
flow-tile-container{display:inline-block;width:150px;height:200px;margin:6px;background:#333;color:#fff;font:12px sans-serif;vertical-align:top}
flow-tile-container img{width:100%;height:120px;display:block}
#menu{position:fixed;background:#222;color:#fff;padding:4px;display:none}
[role=menuitem]{padding:6px 12px;cursor:pointer}
</style></head><body><div id="tarjetas"></div>
<div id="menu" role="menu"><div role="menuitem"><mat-icon>download</mat-icon> Descargar</div></div>
<script>
let antes = '', elegida = null
const menu = document.getElementById('menu')
function tarjeta(t) {
  // Como Flow cuando bloquea un resultado: la tarjeta pasa a decir «Error», el motivo y que devolverá el importe.
  if (t.bloqueada) return '<flow-tile-container data-id="' + t.id + '"><mat-icon>warning</mat-icon><div>Error</div><div>This result was blocked because it may include a prominent person. Send feedback if you think this may be an error.</div><div>Se te reembolsará el importe de esta generación.</div></flow-tile-container>'
  const iconos = ['favorite', ...(t.subida ? [] : ['redo']), 'download', ...(t.tipo === 'video' ? ['play_circle'] : [])]
  const cuerpo = t.pct < 100 ? '<span>' + t.pct + ' %</span>' : '<img src="/portada/' + t.id + '.png"' + (t.tipo === 'imagen' ? ' data-media-id="' + t.id + '"' : '') + '>'
  return '<flow-tile-container data-id="' + t.id + '">' + cuerpo + iconos.map((i) => '<mat-icon>' + i + '</mat-icon>').join('') + '<div>' + t.titulo + '</div></flow-tile-container>'
}
async function pintar() {
  const ts = await fetch('/estado').then((r) => r.json())
  const html = ts.map(tarjeta).join('')
  if (html !== antes) document.getElementById('tarjetas').innerHTML = antes = html
}
document.addEventListener('contextmenu', (e) => {
  const t = e.target.closest('flow-tile-container')
  if (!t) return
  e.preventDefault()
  elegida = t.dataset.id
  menu.style.left = e.clientX + 'px'; menu.style.top = e.clientY + 'px'; menu.style.display = 'block'; menu.classList.add('cdk-overlay-pane')
})
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { menu.style.display = 'none'; menu.classList.remove('cdk-overlay-pane') } })
menu.querySelector('[role=menuitem]').addEventListener('click', async () => {
  menu.style.display = 'none'; menu.classList.remove('cdk-overlay-pane')
  const r = await fetch('/archivo/' + elegida)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(await r.blob())
  a.download = r.headers.get('x-nombre')
  document.body.append(a); a.click(); a.remove()
})
pintar(); setInterval(pintar, 1500)
</script></body></html>`

/** Arranca el Flow simulado. `generar` pone una tarjeta nueva arriba que termina en `segundos`. */
export async function flowSimulado() {
  const tarjetas = []
  const archivos = new Map()
  const estado = () =>
    tarjetas.map((t) => ({ id: t.id, tipo: t.tipo, subida: t.subida, bloqueada: t.bloqueada, titulo: t.titulo, pct: Math.min(100, Math.floor(((Date.now() - t.desde) / (t.listoEn - t.desde)) * 100)) }))
  const servidor = createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    if (url.pathname.startsWith('/project/')) return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGINA)
    if (url.pathname === '/estado') return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(estado()))
    if (url.pathname.startsWith('/portada/')) return res.writeHead(200, { 'content-type': 'image/png' }).end(PNG)
    const id = url.pathname.split('/')[2]
    const t = tarjetas.find((x) => x.id === id)
    if (url.pathname.startsWith('/archivo/') && t && Date.now() >= t.listoEn) {
      return res.writeHead(200, { 'content-type': 'application/octet-stream', 'x-nombre': `${t.titulo.replace(/\W+/g, '_')}.${t.tipo === 'video' ? 'mp4' : 'png'}` }).end(archivos.get(id))
    }
    res.writeHead(404).end()
  })
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r))
  const generar = (tipo, titulo, segundos = 0, subida = false) => {
    const id = randomBytes(8).toString('hex')
    // Lo justo para que Obsicut reconozca el tipo por sus primeros bytes: un MP4 («ftyp») o un PNG.
    const cuerpo = randomBytes(300_000)
    const cabeza = tipo === 'video' ? Buffer.from([0, 0, 0, 0x20, ...Buffer.from('ftypisom')]) : PNG.subarray(0, 8)
    archivos.set(id, Buffer.concat([cabeza, cuerpo]))
    const desde = Date.now() - 1
    tarjetas.unshift({ id, tipo, titulo, subida, desde, listoEn: desde + 1 + segundos * 1000 })
    return id
  }
  return {
    url: `http://127.0.0.1:${servidor.address().port}/project/obsicut-prueba`,
    generar,
    /** Flow cambia la tarjeta por la de «bloqueado» (persona famosa). */
    bloquear: (id) => { const t = tarjetas.find((x) => x.id === id); if (t) t.bloqueada = true },
    archivo: (id) => archivos.get(id),
    cerrar: () => new Promise((r) => servidor.close(r))
  }
}
