// El pliegue «Imágenes» del chat: lee lo que se generó (pedidos y respuestas del agente), enlaza cada imagen con su clip,
// sigue los estados al cambiar una imagen o rehacer su clip, y arma el pedido para poner lo nuevo en el video.
// npm run prueba:imagenes-creacion
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const datos = mkdtempSync(join(tmpdir(), 'recorte-imgs-'))
process.env.RECORTE_USERDATA = datos
try {
  const { imagenesDe: leer, guardarCambios } = await import('../src/main/principal/imagenescreacionlogica.ts')
  const carpeta = join(datos, 'creacion')
  const imagenesDe = (c) => leer(c, carpeta)
  const cambiosDePrueba = (_id, c) => guardarCambios(carpeta, c)
  const { pedidoDePoner } = await import('../src/shared/imagenescreacion.ts')
  const c = { id: 'prueba1', formato: 'vertical', flow: { imagenes: true, videos: true, modeloVideo: 'Veo 3.1 - Lite' }, agente: {}, mensajes: [] }
  const medios = join(carpeta, 'trabajo', 'medios')
  mkdirSync(medios, { recursive: true })
  const hecho = (id, tipo, prompt, referencias, archivo, t) => {
    writeFileSync(join(medios, `pedido-${id}.json`), JSON.stringify({ tipo, prompt, referencias }))
    writeFileSync(join(medios, archivo.split('/').pop()), 'x')
    writeFileSync(join(medios, `respuesta-${id}.json`), JSON.stringify({ ok: true, tipo, archivo }))
    void t
  }
  hecho('a1', 'imagen', 'una taza de café', [], 'medios/img-a1.png')
  hecho('a2', 'imagen', 'la taza en una mesa', [], 'medios/img-a2.png')
  hecho('c1', 'clip', 'sale vapor de la taza', ['medios/img-a1.png'], 'medios/clip-c1.mp4')
  writeFileSync(join(medios, 'pedido-malo.json'), '{')

  let l = imagenesDe(c)
  assert.equal(l.length, 2)
  assert.equal(l[0].clip?.archivo, 'medios/clip-c1.mp4')
  assert.equal(l[0].costoClip, 10)
  assert.equal(l[1].clip, undefined)
  assert.ok(l.every((i) => i.estado === 'aprobada'))
  console.log('lista de imágenes con su clip ✓')

  // Cambiar una imagen: queda cambiada, con su versión; el clip rehecho la pasa a «falta ponerla»
  writeFileSync(join(medios, 'img-ed-1.png'), 'x')
  writeFileSync(join(medios, 'reclip-1.mp4'), 'x')
  cambiosDePrueba(c.id, { 'medios/img-a1.png': { versiones: ['medios/img-a1.png', 'medios/img-ed-1.png'], actual: 'medios/img-ed-1.png' } })
  l = imagenesDe(c)
  assert.equal(l[0].estado, 'cambiada')
  assert.equal(l[0].versiones.length, 2)
  cambiosDePrueba(c.id, { 'medios/img-a1.png': { versiones: ['medios/img-a1.png', 'medios/img-ed-1.png'], actual: 'medios/img-ed-1.png', clipNuevo: 'medios/reclip-1.mp4' } })
  assert.equal(imagenesDe(c)[0].estado, 'clip-listo')
  console.log('estados al cambiar la imagen y rehacer el clip ✓')

  // Ya puesto en el video: queda «puesta»; otro cambio la vuelve a «cambiada»
  cambiosDePrueba(c.id, { 'medios/img-a1.png': { versiones: ['medios/img-a1.png', 'medios/img-ed-1.png'], actual: 'medios/img-ed-1.png', clipNuevo: 'medios/reclip-1.mp4', puestoImagen: 'medios/img-ed-1.png', puestoClip: 'medios/reclip-1.mp4' } })
  assert.equal(imagenesDe(c)[0].estado, 'puesta')
  writeFileSync(join(medios, 'img-ed-2.png'), 'x')
  cambiosDePrueba(c.id, { 'medios/img-a1.png': { versiones: ['medios/img-a1.png', 'medios/img-ed-1.png', 'medios/img-ed-2.png'], actual: 'medios/img-ed-2.png', puestoImagen: 'medios/img-ed-1.png', puestoClip: 'medios/reclip-1.mp4' } })
  assert.equal(imagenesDe(c)[0].estado, 'cambiada')
  console.log('puesta y de nuevo cambiada ✓')

  // Un archivo que ya no está sale de las versiones; sin versiones queda la original
  rmSyncSafe(join(medios, 'img-ed-2.png'))
  assert.equal(imagenesDe(c)[0].actual, 'medios/img-ed-1.png')

  const t = pedidoDePoner([{ imagen: ['medios/a.png', 'medios/b.png'], clip: ['medios/c.mp4', 'medios/d.mp4'] }])
  assert.match(t, /sustituye la imagen medios\/a\.png por medios\/b\.png; el clip medios\/c\.mp4 por medios\/d\.mp4/)
  assert.match(t, /No pidas imágenes ni clips nuevos/)
  console.log('el pedido para el agente ✓')
} finally {
  rmSync(datos, { recursive: true, force: true })
}
function rmSyncSafe(p) {
  rmSync(p, { force: true })
}
