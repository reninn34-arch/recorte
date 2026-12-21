// El navegador sin ventana donde se dibuja lo 3D (las imágenes previas, pasar algo de Three.js a .glb). Si Obsicut tiene
// uno abierto (RECORTE_NAVEGADOR) se usa ese, que ahorra abrirlo y cerrarlo cada vez; si no, se abre uno propio.
// Three.js se baja una vez y queda en el equipo: después va más rápido y no hace falta internet.
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

export const THREE = 'https://cdn.jsdelivr.net/npm/three@0.181.2'
/** Con la tarjeta de video del equipo, si hay. */
export const ARGS = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader']

/** playwright-core, de donde esté; null si no hay. */
export function playwright(bases) {
  for (const base of bases.filter(Boolean)) {
    try { return createRequire(join(base, 'package.json'))('playwright-core') } catch { /* el siguiente */ }
  }
  return null
}

const guardado = () => join(process.env.RECORTE_CACHE || join(tmpdir(), 'obsicut-cache'), 'three-0.181.2')

async function servirThree(contexto) {
  await contexto.route(`${THREE}/**`, async (ruta) => {
    const pedido = new URL(ruta.request().url()).pathname.replace(/^\/npm\/three@[^/]+\//, '')
    if (!/^(build|examples\/jsm)\/[\w./-]+\.js$/.test(pedido) || pedido.includes('..')) return ruta.continue()
    const archivo = join(guardado(), pedido)
    let cuerpo = null
    try { if (existsSync(archivo)) cuerpo = readFileSync(archivo) } catch { /* se baja */ }
    if (!cuerpo?.length) {
      try {
        const r = await fetch(`${THREE}/${pedido}`, { signal: AbortSignal.timeout(30_000) })
        if (!r.ok) return ruta.continue()
        cuerpo = Buffer.from(await r.arrayBuffer())
      } catch { return ruta.continue() }
      try {
        // con otro nombre hasta estar completo: dos escenas a la vez no se leen a medias
        mkdirSync(dirname(archivo), { recursive: true })
        const mitad = `${archivo}.${process.pid}`
        writeFileSync(mitad, cuerpo)
        renameSync(mitad, archivo)
      } catch { /* sin guardar también sirve */ }
    }
    await ruta.fulfill({ body: cuerpo, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } })
  })
}

/** Una página nueva, o null si en el equipo no hay Edge ni Chrome. `cerrar` suelta la página (y el navegador, si es propio). */
export async function abrirPagina(pw, { ancho = 1280, alto = 720 } = {}) {
  let nav = null
  let prestado = false
  if (process.env.RECORTE_NAVEGADOR) nav = await pw.chromium.connect(process.env.RECORTE_NAVEGADOR, { timeout: 5000 }).catch(() => null)
  prestado = Boolean(nav)
  for (const channel of ['msedge', 'chrome']) {
    if (nav) break
    nav = await pw.chromium.launch({ channel, headless: true, args: ARGS }).catch(() => null)
  }
  if (!nav) return null
  try {
    const contexto = await nav.newContext({ viewport: { width: ancho, height: alto } })
    await servirThree(contexto)
    return { pagina: await contexto.newPage(), cerrar: async () => { if (prestado) await contexto.close().catch(() => {}); await nav.close().catch(() => {}) } }
  } catch (e) {
    await nav.close().catch(() => {})
    throw e
  }
}
