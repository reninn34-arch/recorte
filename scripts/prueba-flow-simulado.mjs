// Lo de Flow que depende del sistema (Windows o Mac), contra un Flow simulado y sin cuenta: el navegador para Google
// (Edge o Chrome) se abre oculto, Obsicut reconoce la tarjeta de su pedido, la baja a su carpeta (también si la ruta viene
// con «/») y, si se cierra el navegador a medias, lo vuelve a abrir y trae lo que Flow terminó. Corre en la Mac de GitHub.
// npm run prueba:flow-simulado
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { flowSimulado } from './flow-simulado.mjs'

const { edgePerfil, navegadorGoogle, procesosConPerfil } = await import('../src/main/edgeperfil.ts')
const { abrirPagina, cerrarPaneles, idsHechas, motivoDeError, PestanaFlow, recuperarEnPestana, seCerro, tarjetasConError } = await import('../src/main/flowpagina.ts')

const dir = mkdtempSync(join(tmpdir(), 'recorte-flow-simulado-'))
// Con «/» a propósito: en Windows el navegador cancelaba la descarga con una ruta así.
const salida = join(dir, 'salida').replace(/\\/g, '/')
const flow = await flowSimulado()
const perfil = edgePerfil(join(dir, 'perfil'))
const t0 = Date.now()
const s = () => `${((Date.now() - t0) / 1000).toFixed(0)} s`
const pestana = async (b) => {
  const p = new PestanaFlow(await abrirPagina(b))
  p.proyecto = flow.url
  // Edge de Windows con un perfil recién hecho tarda ~40 s en su primera página (después, al instante): se reintenta.
  for (let i = 0; ; i++) {
    const ok = await p.page.goto(flow.url, { waitUntil: 'domcontentloaded', timeout: 30_000 }).then(() => true, (e) => (i >= 3 ? Promise.reject(e) : false))
    if (ok) break
  }
  await p.page.locator('flow-tile-container').first().waitFor({ timeout: 15_000 })
  return p
}
const igual = (ruta, id) => assert.ok(readFileSync(ruta).equals(flow.archivo(id)), `bajó lo de la tarjeta ${id} entero`)

try {
  console.log(`navegador: ${navegadorGoogle()?.nombre}`)
  // Lo que ya había en el proyecto: una imagen, una referencia subida y un clip viejo.
  flow.generar('imagen', 'Una imagen de antes')
  flow.generar('imagen', 'recorte-subida.png', 0, true)
  flow.generar('video', 'Un clip de antes')

  // 0. Un navegador que quedó abierto con el perfil (de una vez anterior de Obsicut, sin el puerto que conoce): antes el
  // nuevo no arrancaba («Edge no abrió»); ahora se reconoce, se cierra y se abre bien.
  mkdirSync(join(dir, 'perfil'), { recursive: true })
  const huerfano = spawn(navegadorGoogle().exe, [`--user-data-dir=${join(dir, 'perfil')}`, '--headless=new', '--no-first-run', 'about:blank'], { stdio: 'ignore', detached: true })
  huerfano.unref()
  let suyos = []
  for (let i = 0; i < 40 && !suyos.length; i++) {
    await new Promise((r) => setTimeout(r, 500))
    suyos = procesosConPerfil(join(dir, 'perfil'))
  }
  // En Windows el ejecutable puede pasarle el trabajo a otro proceso: basta con que haya uno con ese perfil.
  assert.ok(suyos.length > 0, 'reconoce el navegador que tiene el perfil')
  assert.equal(procesosConPerfil(join(dir, 'perf')).length, 0, 'no confunde otro perfil que empieza igual')
  console.log(s(), 'navegador que quedó abierto con el perfil → reconocido ✓')

  // 1. Un clip que se está generando: espera a que termine y baja el suyo (no el de antes).
  const vistos = await perfil.enEdge(async (b) => {
    const p = await pestana(b)
    const v = await idsHechas(p.page)
    await p.page.close()
    return v
  })
  assert.equal(vistos.length, 3)
  const clip = flow.generar('video', 'Gato en patineta', 6)
  const r1 = await perfil.enEdge(async (b) => recuperarEnPestana(b, await pestana(b), { tipo: 'video', vistos, yaBajados: [] }, salida, perfil.enDescarga))
  assert.equal(r1.id.includes(clip), true, `eligió la tarjeta del clip nuevo (${r1.id})`)
  assert.ok(r1.archivo.endsWith('.mp4'))
  igual(r1.archivo, clip)
  console.log(s(), 'clip generándose → esperado y bajado a su carpeta (ruta con «/») ✓')

  // 2. Se cierra el navegador mientras Flow genera: falla como «cerrado», se vuelve a abrir y se trae.
  const vistos2 = [...vistos, r1.id]
  const clip2 = flow.generar('video', 'Perro en la nieve', 10)
  const corte = perfil
    .enEdge(async (b) => recuperarEnPestana(b, await pestana(b), { tipo: 'video', vistos: vistos2, yaBajados: [r1.id] }, salida, perfil.enDescarga))
    .then(
      () => null,
      (e) => e
    )
  await new Promise((r) => setTimeout(r, 3000))
  await perfil.cerrar()
  const error = await corte
  assert.ok(error, 'cerrar el navegador corta la espera')
  assert.ok(seCerro({ isClosed: () => true }, { isConnected: () => false }, error), `se reconoce como navegador cerrado: ${error.message}`)
  console.log(s(), 'navegador cerrado a medias → reconocido ✓')
  // Como hace Obsicut: si aún lo da por abierto, espera y vuelve a probar.
  let r2 = null
  for (let intento = 0; !r2; intento++) {
    try {
      r2 = await perfil.enEdge(async (b) => {
        if (!b.isConnected()) throw new Error('Target browser has been closed')
        return recuperarEnPestana(b, await pestana(b), { tipo: 'video', vistos: vistos2, yaBajados: [r1.id] }, salida, perfil.enDescarga)
      })
    } catch (e) {
      if (intento >= 4 || !/has been closed|disconnected|Target closed|no abrió/i.test(e.message)) throw e
      await new Promise((r) => setTimeout(r, 3000))
    }
  }
  igual(r2.archivo, clip2)
  console.log(s(), 'navegador vuelto a abrir → el clip que Flow terminó, traído sin pedirlo otra vez ✓')

  // 3. Una imagen: se reconoce por su id y la referencia subida (sin «redo») no cuenta.
  const vistos3 = [...vistos2, r2.id]
  flow.generar('imagen', 'otra-subida.png', 0, true)
  const img = flow.generar('imagen', 'Tetera en la luna', 3)
  const r3 = await perfil.enEdge(async (b) => recuperarEnPestana(b, await pestana(b), { tipo: 'imagen', vistos: vistos3, yaBajados: [] }, salida, perfil.enDescarga))
  assert.equal(r3.id, img)
  assert.ok(r3.archivo.endsWith('.png'))
  igual(r3.archivo, img)
  console.log(s(), 'imagen bajada; la referencia subida no se confunde con lo generado ✓')

  // 4. Flow bloquea un resultado (sale una persona famosa): se reconoce su tarjeta de error y se explica por qué.
  const bloqueado = flow.generar('video', 'Gato imitando a un actor', 60)
  await perfil.enEdge(async (b) => {
    const { page } = await pestana(b)
    const antes = (await tarjetasConError(page)).length
    flow.bloquear(bloqueado)
    let errores = []
    for (let i = 0; i < 20 && errores.length <= antes; i++) {
      await page.waitForTimeout(500)
      errores = await tarjetasConError(page)
    }
    assert.equal(errores.length, antes + 1, 'la tarjeta de bloqueado cuenta como error')
    assert.match(motivoDeError(errores[0]), /persona famosa/)
    assert.match(motivoDeError(errores[0]), /devuelve los puntos/)
    assert.match(motivoDeError('warning Error This result was blocked because it may include harmful content.'), /dañino/)
    // 5. Lo que Flow deja abierto y tapa el compositor: la hoja de abajo de su vista estrecha (Escape no la cierra,
    // un clic en su fondo sí) y el fondo transparente de un menú.
    await page.evaluate(() => {
      const hoja = document.createElement('flow-mobile-long-press-menu')
      hoja.innerHTML = '<div class="backdrop" style="position:fixed;inset:0;background:#0008"></div>'
      hoja.querySelector('.backdrop').addEventListener('click', () => hoja.remove())
      const fondo = document.createElement('div')
      fondo.className = 'cdk-overlay-backdrop cdk-overlay-backdrop-showing'
      fondo.style.cssText = 'position:fixed;inset:0'
      fondo.addEventListener('click', () => fondo.remove())
      document.body.append(fondo, hoja)
    })
    await cerrarPaneles(page)
    assert.equal(await page.locator('flow-mobile-long-press-menu, .cdk-overlay-backdrop-showing').count(), 0, 'no queda nada tapando')
  })
  console.log(s(), 'resultado bloqueado por Flow → reconocido y explicado; menús que tapan → cerrados ✓')
  console.log('prueba flow-simulado: ok')
} finally {
  await perfil.cerrar().catch(() => {})
  await flow.cerrar()
  // Si el navegador aún suelta su perfil, que no tape el resultado.
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 })
  } catch {}
}
process.exit(0)
