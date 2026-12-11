// Prueba de los videos largos: cuándo un pedido se hace por capítulos y cómo se reparten.
// node --experimental-strip-types --no-warnings --import ./scripts/ts-sin-extension.mjs scripts/prueba-video-largo.mjs
import assert from 'node:assert/strict'
import {
  CAPITULO_S, MAX_DURACION_S, UMBRAL_LARGO_S, capitulosDe, clipsDelPlan, duracionDeGuion, duracionPedida, esLargo, maxClipsDe, tramosDeCapitulos
} from '../src/shared/modoagente.ts'

// Corto: nada cambia.
assert.equal(esLargo(60), false)
assert.equal(esLargo(UMBRAL_LARGO_S), false)
assert.equal(capitulosDe(60), 1)
assert.equal(maxClipsDe(60), 12)
assert.equal(esLargo(UMBRAL_LARGO_S + 1), true)

// Diez minutos: siete capítulos de ~86 s que suman 600 s, sin huecos.
const t = tramosDeCapitulos(600)
assert.equal(t.length, Math.ceil(600 / CAPITULO_S))
assert.equal(t[0].desde, 0)
assert.equal(t.at(-1).hasta, 600)
for (let i = 1; i < t.length; i++) assert.equal(t[i].desde, t[i - 1].hasta)
assert.equal(maxClipsDe(600), 12 * t.length)

// Nunca pasa de una hora.
assert.equal(tramosDeCapitulos(99999).at(-1).hasta, MAX_DURACION_S)
assert.equal(capitulosDe(99999), MAX_DURACION_S / CAPITULO_S)

// Un guion: 1.500 palabras son 10 minutos; una descripción de 300 palabras no cuenta como guion.
const palabras = (n) => Array.from({ length: n }, () => 'hola').join(' ')
assert.equal(duracionDeGuion(palabras(1500)), 600)
assert.equal(duracionDeGuion(palabras(300)), 0)
assert.equal(duracionPedida({ peticion: palabras(1500), duracion: 0 }), 600)
assert.equal(duracionPedida({ peticion: palabras(1500), duracion: 900 }), 900)
assert.equal(duracionPedida({ peticion: 'un video', duracion: 0 }), 30)
assert.equal(duracionPedida({ peticion: 'un video', duracion: 99999 }), MAX_DURACION_S)

// Los clips del plan se topan por duración, no por 12 fijos.
const plan = { entendi: '', pasos: [], escenas: Array.from({ length: 40 }, () => ({ texto: 'x', medio: 'clip', visual: 'y' })) }
assert.equal(clipsDelPlan(plan), 12)
assert.equal(clipsDelPlan(plan, 600), 40)
console.log('✓ videos largos: capítulos, guion y topes')
