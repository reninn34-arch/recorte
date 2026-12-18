// Prueba de «no me gusta» y «Seguir donde iba»: qué es una queja sin detalle y qué mensaje recibe el agente.
// node --experimental-strip-types --no-warnings --import ./scripts/ts-sin-extension.mjs scripts/prueba-pedido-agente.mjs
import assert from 'node:assert/strict'
import { direccionDeEdicion } from '../src/shared/modoagente.ts'

const material = { peticion: 'Edita mi video, sin referencia', mensajes: [], adjuntos: [{tipo: 'video'}, {tipo: 'imagen', nombre: 'logo_marca.png'}] }
const original = direccionDeEdicion(material)
assert.equal(original.buscarReferencia, false)
assert.equal(original.marca, true)
assert.equal(direccionDeEdicion({ ...material, peticion: 'No tengo un video de referencia. Haz un acercamiento lento.' }).buscarReferencia, false)
assert.match(original.criterio, /Creación original/)
const copiar = { ...material, peticion: 'Copia el estilo del video adjunto' }
assert.equal(direccionDeEdicion(copiar).buscarReferencia, true)
assert.equal(direccionDeEdicion(copiar, 'Olvida eso, crea desde cero').buscarReferencia, false)
assert.equal(direccionDeEdicion(material, 'Ahora sí replica el segundo video').buscarReferencia, true)
assert.equal(direccionDeEdicion({ ...material, adjuntos: [], peticion: 'Usa #dd0102 y un título al segundo 2' }).marca, true)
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
