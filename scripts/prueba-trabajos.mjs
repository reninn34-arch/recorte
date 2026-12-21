// Lo que sigue de fondo (clips de Flow, exportar) sobrevive a que se cierre la app: al volver, lo que estaba a medias
// queda como cortado con qué hacer, y lo terminado conserva su resultado. Y si se cierra el navegador de Flow con el
// pedido ya empezado, el error dice que lo pagado sigue en la web de Flow. npm run prueba:trabajos
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Trabajos, textoTrabajo } from '../src/main/trabajos.ts'
import { cerradoAMedias, cualEs, seCerro } from '../src/main/flowpagina.ts'

const dir = mkdtempSync(join(tmpdir(), 'recorte-prueba-trabajos-'))
const ruta = join(dir, 'trabajos.json')
try {
  // Primera vez: una exportación termina y un clip de Flow se queda a medias (la app «se cierra»).
  const a = new Trabajos()
  a.guardarEn(ruta)
  const listo = a.empezar('p1', 'Exportación', async () => 'Listo: C:/videos/final.mp4')
  const medias = a.empezar('p1', 'Clip de Flow', () => new Promise(() => {}), { siSeCorta: 'Está en la web de Flow: bájalo de ahí.' })
  a.empezar('p1', 'Subtítulos animados', () => new Promise(() => {}), { guardar: false })
  await a.esperar(listo.id, 2000)
  const guardados = JSON.parse(readFileSync(ruta, 'utf8'))
  assert.equal(guardados.length, 2, 'los subtítulos (se rehacen solos) no se guardan')
  assert.equal(guardados.find((t) => t.id === listo.id).estado, 'listo')

  // La app vuelve a abrir: lo terminado sigue, lo de a medias dice que se cortó y qué hacer.
  const b = new Trabajos()
  b.guardarEn(ruta)
  assert.match(textoTrabajo(b.get(listo.id)), /LISTO.*final\.mp4/)
  const cortado = b.get(medias.id)
  assert.equal(cortado.estado, 'fallo')
  assert.match(cortado.resultado, /Se cerró Obsicut antes de que terminara\. Está en la web de Flow/)
  assert.deepEqual(b.de('p1').map((t) => t.id).sort(), [listo.id, medias.id].sort(), 'ver_trabajo los encuentra por proyecto')
  // Un archivo roto no impide arrancar.
  const c = new Trabajos()
  c.guardarEn(join(dir, 'no-existe', 'trabajos.json'))
  assert.equal(c.de('p1').length, 0)
  console.log('Trabajos guardados y cortados al reabrir ✓')

  // El navegador de Flow cerrado a medias: se reconoce y se dice dónde quedó lo pagado.
  const pagina = (cerrada) => ({ isClosed: () => cerrada })
  const nav = (conectado) => ({ isConnected: () => conectado })
  assert.ok(seCerro(pagina(true), nav(true), new Error('x')))
  assert.ok(seCerro(pagina(false), nav(false), new Error('x')))
  assert.ok(seCerro(pagina(false), nav(true), new Error('locator.evaluate: Target page, context or browser has been closed')))
  assert.ok(!seCerro(pagina(false), nav(true), new Error('Flow no lo generó: política de contenido')))
  const aviso = cerradoAMedias({ tipo: 'video' }, 20, 'https://flow.google.com/project/abc')
  assert.match(aviso, /gastó 20 créditos/)
  assert.match(aviso, /flow\.google\.com\/project\/abc/)
  assert.match(aviso, /No lo pidas otra vez/)
  assert.match(aviso, /recuperar_de_flow/)
  console.log('Navegador de Flow cerrado a medias: aviso claro ✓')

  // Cuál tarjeta es la del pedido al recuperarlo (casos vistos con Flow real). Las nuevas arriba.
  const uuid = (n) => `0000000${n}-0000-4000-8000-000000000000`
  const img = (n, generada = true) => ({ id: uuid(n), video: false, generada })
  const vid = (src) => ({ id: src, video: true, generada: true })
  const vistos = [uuid(1), uuid(2)]
  // La suya (3) encima de las de antes; otra posterior (4) encima de la suya.
  assert.equal(cualEs([img(4), img(3), img(1), img(2)], vistos, [], false), 1)
  // Una referencia subida (sin «redo») no es lo generado.
  assert.equal(cualEs([img(5, false), img(3), img(1), img(2)], vistos, [], false), 1)
  // Al recargar Flow carga más de abajo: una vieja que no estaba en «vistos» no cuenta.
  assert.equal(cualEs([img(3), img(1), img(2), img(9)], vistos, [], false), 0)
  // Ya bajada (la recuperó antes otro pedido): la siguiente.
  assert.equal(cualEs([img(4), img(3), img(1), img(2)], vistos, [uuid(3)], false), 0)
  // Nada nuevo, o solo de otro tipo.
  assert.equal(cualEs([img(1), img(2)], vistos, [], false), -1)
  assert.equal(cualEs([img(3), img(1), img(2)], vistos, [], true), -1)
  // Un video cuyo src cambió al recargar: se ancla en las imágenes de antes, que sí se reconocen.
  assert.equal(cualEs([vid('https://x/nuevo'), img(1), vid('https://x/viejo-cambiado')], [uuid(1), 'https://x/viejo'], [], true), 0)
  console.log('Recuperar de Flow elige la tarjeta del pedido ✓')
  console.log('prueba trabajos: ok')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
