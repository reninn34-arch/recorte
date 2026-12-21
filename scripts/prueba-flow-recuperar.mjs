// Con tu cuenta de Flow de verdad (la primera conectada en Ajustes → Google Flow): pide una imagen (Nano Banana, tope 0
// créditos), cierra la pestaña mientras Flow la genera —como cuando alguien cierra el navegador a medias— y comprueba que
// el error lo dice y que recuperarEnPestana la trae del proyecto de Flow. Deja la imagen en la carpeta que imprime.
// RECORTE_USERDATA=%APPDATA%/obsicut npm run prueba:flow-recuperar
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { edgePerfil, carpetaPerfil } = await import('../src/main/edgeperfil.ts')
const { abrirPestanaFlow, generarEnPestana, recuperarEnPestana, CortadoEnFlow } = await import('../src/main/flowpagina.ts')

const base = join(process.env.APPDATA, 'obsicut', 'flow')
const datos = JSON.parse(readFileSync(join(base, 'flow.json'), 'utf8'))
const cuenta = datos.cuentas[0]
assert.ok(cuenta && datos.proyectos[cuenta.correo], 'hace falta una cuenta de Flow conectada con su proyecto')
const perfil = edgePerfil(carpetaPerfil(join(base, 'cuentas', cuenta.id, 'perfil')))
const salida = mkdtempSync(join(tmpdir(), 'recorte-flow-recuperar-'))
const t0 = Date.now()
const s = () => `${((Date.now() - t0) / 1000).toFixed(0)} s`
const pedido = { tipo: 'imagen', prompt: 'Ilustración plana: una tetera roja sobre la luna, fondo negro con estrellas', formato: '1:1', modelo: 'Nano Banana 2.1' }

const r = await perfil.enEdge(async (b) => {
  const pest = await abrirPestanaFlow(b, datos.proyectos[cuenta.correo])
  console.log(s(), 'pestaña en el proyecto')
  let vistos = null
  const error = await generarEnPestana(b, pest, pedido, 0, join(salida, 'no'), perfil.enDescarga, (v, creditos) => {
    vistos = v
    console.log(s(), `Flow la empezó (${v.length} tarjetas antes, ${creditos} créditos): cierro la pestaña`)
    setTimeout(() => void pest.page.close(), 1500)
  }).then(() => null, (e) => e)
  assert.ok(vistos, 'Flow tenía que empezarla')
  assert.ok(error instanceof CortadoEnFlow, `se esperaba el aviso de cortado y llegó: ${error?.message ?? 'nada (bajó antes de cerrar)'}`)
  assert.match(error.message, /recuperar_de_flow/)
  console.log(s(), 'aviso:', error.message.slice(0, 120), '…')
  // Como al volver a abrir: una pestaña nueva del proyecto.
  const otra = await abrirPestanaFlow(b, datos.proyectos[cuenta.correo])
  const hecho = await recuperarEnPestana(b, otra, { tipo: 'imagen', vistos, yaBajados: [] }, salida, perfil.enDescarga)
  const titulo = await otra.page.evaluate((id) => {
    const t = [...document.querySelectorAll('flow-tile-container')].find((x) => x.querySelector(`[data-media-id="${id}"]`))
    return t ? t.innerText.replace(/\s+/g, ' ') : ''
  }, hecho.id)
  await otra.page.close().catch(() => {})
  return { ...hecho, titulo, vistos }
})
assert.ok(!r.vistos.includes(r.id), 'trajo una imagen nueva, no una de antes')
assert.ok(statSync(r.archivo).size > 10_000, 'la imagen bajó entera')
console.log(s(), `recuperada: ${r.archivo} · tarjeta «${r.titulo.slice(0, 60)}»`)
assert.match(r.titulo, /teapot|tetera|moon|luna/i, 'es la tarjeta de este pedido')
console.log('prueba flow-recuperar: ok')
process.exit(0)
