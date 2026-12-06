import assert from 'node:assert/strict'
const { diferenciaClips } = await import('../src/shared/diffagente.ts')
const clip = (id, salida = 5) => ({ id, fuente: 'principal', entrada: 0, salida })
const antes = { clips: [clip('a'), clip('b'), clip('c')] }
const despues = { clips: [clip('a'), clip('b', 3), clip('d')] }
const d = diferenciaClips(antes, despues)
assert.deepEqual(d, { nuevos: ['d'], cambiados: ['b'], quitados: 1 })
assert.deepEqual(diferenciaClips(antes, antes), { nuevos: [], cambiados: [], quitados: 0 })
// Mover un clip (A,B pasa a B,A) cuenta como cambio.
const m = diferenciaClips({ clips: [clip('a'), clip('b')] }, { clips: [clip('b'), clip('a')] })
assert.deepEqual([...m.cambiados].sort(), ['a', 'b'])
console.log('prueba-diff-agente: ok')
