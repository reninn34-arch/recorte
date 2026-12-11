// «Tomas» de Editar con IA (src/shared/tomasimagen.ts): los planos que se piden, la orden que se arma y los ids que se
// leen de la respuesta. npm run prueba:tomas
import assert from 'node:assert/strict'
import { MAX_TOMAS, PLANOS_TOMA, idsDeTomas, pedidoDeToma, planosDe } from '../src/shared/tomasimagen.ts'
import { HERRAMIENTAS_IMAGEN } from '../src/shared/editarimagen.ts'

const ok = (nombre, f) => (f(), console.log('bien ', nombre))

ok('sin pedir nada salen 4 planos conocidos', () => {
  const p = planosDe('')
  assert.equal(p.length, 4)
  assert.ok(p.every((x) => x.pedido.length > 10))
})
ok('los nombres se reconocen sin tildes ni mayúsculas', () => {
  const p = planosDe('CENITAL, primer plano, Gran Angular')
  assert.deepEqual(p.map((x) => x.nombre), ['Cenital', 'Primer plano', 'Gran angular'])
})
ok('un encuadre escrito a mano se respeta', () => {
  const p = planosDe(['desde la canasta mirando hacia abajo'])
  assert.equal(p.length, 1)
  assert.match(p[0].pedido, /desde la canasta mirando hacia abajo/)
})
ok('nunca más de MAX_TOMAS ni entradas vacías', () => {
  assert.equal(planosDe(PLANOS_TOMA.map((x) => x.nombre)).length, MAX_TOMAS)
  assert.equal(planosDe(' , ; ,').length, 4)
})
ok('la orden conserva la escena y solo mueve la cámara', () => {
  const o = pedidoDeToma('un contrapicado')
  assert.match(o, /misma escena/)
  assert.match(o, /Solo cambia la posición y la lente de la cámara/)
})
ok('los ids se leen de la respuesta', () => {
  assert.deepEqual(idsDeTomas('Tomas: m4, m5, m6.\nSalieron 3: a, b, c.'), ['m4', 'm5', 'm6'])
  assert.deepEqual(idsDeTomas('Error'), [])
})
ok('«Tomas» está entre las herramientas de la ventana', () => {
  assert.ok(HERRAMIENTAS_IMAGEN.some((h) => h.id === 'tomas'))
})
