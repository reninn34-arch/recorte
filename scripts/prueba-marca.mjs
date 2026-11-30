// Tu marca guardada para todos los proyectos: qué se acepta guardar.
import assert from 'node:assert/strict'
import { limpiarMarca } from '../src/shared/marca.ts'

const ok = (nombre, f) => { f(); console.log('bien ', nombre) }
ok('una marca válida se limpia', () => {
  assert.deepEqual(limpiarMarca({ name: '  Mi canal ', primary: '#C9F26A', secondary: '#ff8a5c', font: 'Manrope', logo: '/datos/marca/logo-1.png' }), { name: 'Mi canal', primary: '#c9f26a', secondary: '#ff8a5c', font: 'Manrope', logo: '/datos/marca/logo-1.png' })
})
ok('sin logo no lo inventa, y una letra desconocida vuelve a Inter', () => {
  assert.deepEqual(limpiarMarca({ name: 'x', primary: '#000000', secondary: '#ffffff', font: 'Comic' }), { name: 'x', primary: '#000000', secondary: '#ffffff', font: 'Inter' })
})
ok('lo inválido no se guarda', () => {
  assert.equal(limpiarMarca(null), null)
  assert.equal(limpiarMarca({ primary: 'rojo', secondary: '#ffffff' }), null)
  assert.equal(limpiarMarca({ primary: '#000000' }), null)
  assert.equal(limpiarMarca({ name: 'x'.repeat(200), primary: '#000000', secondary: '#ffffff' }).name.length, 80)
})
console.log('prueba-marca: todo bien')
