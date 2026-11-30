// Los atajos de teclado que se pueden cambiar: la traducción de teclas y lo que se acepta guardar.
import assert from 'node:assert/strict'
import { normalizarAtajos, traducirTecla } from '../src/shared/atajos.ts'

let bien = 0
const ok = (nombre, f) => { f(); bien++; console.log('bien ', nombre) }

ok('sin cambios todo queda igual', () => {
  assert.equal(traducirTecla('v', undefined), 'v')
  assert.equal(traducirTecla('v', {}), 'v')
  assert.equal(traducirTecla('7', { v: 'x' }), '7')
})
ok('V pasa a X: X vale como V y V queda libre', () => {
  assert.equal(traducirTecla('x', { v: 'x' }), 'v')
  assert.equal(traducirTecla('v', { v: 'x' }), '')
  assert.equal(traducirTecla('c', { v: 'x' }), 'c')
})
ok('intercambiar dos acciones', () => {
  const a = normalizarAtajos({ v: 'c', c: 'v' })
  assert.deepEqual(a, { v: 'c', c: 'v' })
  assert.equal(traducirTecla('c', a), 'v')
  assert.equal(traducirTecla('v', a), 'c')
})
ok('no se acepta lo inválido', () => {
  assert.deepEqual(normalizarAtajos(null), {})
  assert.deepEqual(normalizarAtajos({ v: 'F' }), {})
  assert.deepEqual(normalizarAtajos({ v: 'f' }), {}) // reservada
  assert.deepEqual(normalizarAtajos({ v: '1' }), {})
  assert.deepEqual(normalizarAtajos({ z: 'x' }), {}) // z no es una acción
  assert.deepEqual(normalizarAtajos({ v: 'v' }), {})
})
ok('no pisa la tecla de otra acción que no se movió', () => {
  assert.deepEqual(normalizarAtajos({ v: 'c' }), {})
})
ok('dos acciones no comparten la misma tecla', () => {
  const a = normalizarAtajos({ v: 'x', c: 'x' })
  assert.deepEqual(a, { v: 'x' })
})
console.log(`\n${bien} bien`)
