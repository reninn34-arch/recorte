// Prueba de «no me gusta» y «Seguir donde iba»: qué es una queja sin detalle y qué mensaje recibe el agente.
// node --experimental-strip-types --no-warnings --import ./scripts/ts-sin-extension.mjs scripts/prueba-pedido-agente.mjs
import assert from 'node:assert/strict'
import { esPedidoVago, OPCIONES_QUE_CAMBIAR, pasosAnunciados, ultimoPedidoDelUsuario } from '../src/shared/modoagente.ts'

for (const t of ['edita mejor ese video no me gusta la edicion', 'No me gusta', 'está muy feo', 'mejóralo', 'edita mejor', 'cámbialo', 'no me gusta, al final quedó feo']) {
  assert.equal(esPedidoVago(t), true, `debía preguntar: ${t}`)
}
for (const t of [
  ...OPCIONES_QUE_CAMBIAR,
  'no me gusta la música, quítala',
  'esa letra se ve fea',
  'no me gusta el segundo 4',
  'pon el precio más grande',
  'cortes más rápidos y otros rótulos',
  'No me gusta, añade subtítulos',
  'hazlo',
  'añade el logo al final'
]) {
  assert.equal(esPedidoVago(t), false, `no debía preguntar: ${t}`)
}

assert.equal(
  ultimoPedidoDelUsuario([
    { rol: 'usuario', texto: 'cambia el título' },
    { rol: 'agente', texto: 'Se acabó el uso' },
    { rol: 'usuario', texto: 'Seguir donde iba' }
  ]),
  'cambia el título'
)
assert.equal(ultimoPedidoDelUsuario([{ rol: 'usuario', texto: 'Seguir donde iba, pero usa verde' }]), 'Seguir donde iba, pero usa verde')
console.log('Pedido del agente: bien')

// Los pasos de un cambio: la línea con la que el agente los anuncia, aunque venga pegada al primer «PASO».
assert.deepEqual(pasosAnunciados('PASOS: cortes rápidos | otras letras | revisar PASO 1: corto'), ['cortes rápidos', 'otras letras', 'revisar'])
assert.equal(pasosAnunciados('Hice los pasos: uno y dos'), null)
