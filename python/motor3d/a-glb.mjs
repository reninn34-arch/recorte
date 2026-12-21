// Un objeto hecho con Three.js → un .glb, para seguirlo en Blender (huesos, animaciones) o traerlo a la biblioteca.
// node motor3d/a-glb.mjs modelo.js salida.glb   El módulo exporta crear(THREE, opciones), que devuelve un Object3D.
// Corre en el navegador que ya tiene el equipo (hacen falta sus texturas y su lienzo).
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, resolve, sep } from 'node:path'
import { abrirPagina, playwright, THREE } from './navegador.mjs'

const [modelo, salida] = process.argv.slice(2).map((x) => resolve(x))
const carpeta = dirname(modelo)
const falla = (m) => { console.log(`✗ ${m}`); process.exit(1) }
const pw = playwright([process.cwd(), process.env.RECORTE_MODULOS])
if (!pw) falla('falta playwright-core')
const PAGINA = `<!doctype html><script type="importmap">{"imports":{"three":"${THREE}/build/three.module.js","three/addons/":"${THREE}/examples/jsm/"}}</script>
<script type="module">
try {
  const THREE = await import('three')
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
  const M = await import('./${basename(modelo)}')
  if (typeof M.crear !== 'function') throw new Error('el módulo tiene que exportar crear(THREE)')
  const o = await M.crear(THREE, {})
  const escena = new THREE.Scene()
  escena.add(o)
  o.traverse((h) => {
    if (!h.isMesh) return
    // glTF solo guarda materiales estándar o sin luces
    const pasar = (m) => m.isMeshStandardMaterial || m.isMeshBasicMaterial ? m : new THREE.MeshStandardMaterial({ name: m.name, color: m.color ?? '#cccccc', map: m.map ?? null, roughness: 0.75, transparent: m.transparent, opacity: m.opacity, side: m.side, vertexColors: m.vertexColors, emissive: m.emissive ?? '#000000' })
    h.material = Array.isArray(h.material) ? h.material.map(pasar) : pasar(h.material)
  })
  escena.updateMatrixWorld(true)
  const b = await new GLTFExporter().parseAsync(escena, { binary: true, onlyVisible: true, animations: o.animations ?? [] })
  const r = await fetch('/salida', { method: 'POST', body: b })
  window.listo = r.ok ? 'ok' : 'no se pudo guardar'
} catch (e) { window.listo = String(e?.message || e) }
</script>`
let hecho = null
const srv = createServer((req, res) => {
  const url = new URL(req.url, 'http://x').pathname
  if (req.method === 'POST' && url === '/salida') {
    const t = []
    req.on('data', (b) => t.push(b)).on('end', () => { hecho = Buffer.concat(t); res.end('ok') })
    return
  }
  if (url === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(PAGINA) }
  const ruta = join(carpeta, decodeURIComponent(url))
  if (!ruta.startsWith(carpeta + sep) || !existsSync(ruta) || !statSync(ruta).isFile()) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'content-type': extname(ruta) === '.js' ? 'text/javascript' : 'application/octet-stream' })
  res.end(readFileSync(ruta))
}).listen(0, '127.0.0.1')
await new Promise((r) => srv.once('listening', r))
let nav = null, dicho = 'no encontré Edge ni Chrome en este equipo'
try {
  nav = await abrirPagina(pw)
  if (nav) {
    const pag = nav.pagina
    await pag.goto(`http://127.0.0.1:${srv.address().port}/`)
    dicho = await (await pag.waitForFunction(() => window.listo, null, { timeout: 60000 })).jsonValue()
  }
} catch (e) { dicho = String(e.message || e).split('\n')[0] }
await nav?.cerrar()
srv.close()
if (dicho !== 'ok' || !hecho?.length) falla(dicho)
writeFileSync(salida, hecho)
console.log(`✓ ${salida}`)
process.exit(0)
