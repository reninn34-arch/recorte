// Prueba de los videos largos: cuándo un pedido se hace por capítulos y cómo se reparten.
// node --experimental-strip-types --no-warnings --import ./scripts/ts-sin-extension.mjs scripts/prueba-video-largo.mjs
import assert from 'node:assert/strict'
import {
  CAPITULO_S, MAX_DURACION_S, UMBRAL_LARGO_S, capitulosDe, clipsDelPlan, duracionConPlan, duracionDeGuion, duracionPedida, esLargo, maxClipsDe, tramosDeCapitulos
} from '../src/shared/modoagente.ts'
import { duracionTimeline, insertarClip, timelineVacia, unirTimelines } from '../src/shared/timeline.ts'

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
// Juntar capítulos: clips en orden, lo anclado a un segundo se corre, una sola música y ningún id repetido.
const capitulo = (largo, conMusica) => {
  const tl = insertarClip(timelineVacia(), { fuente: 'm-1', entrada: 0, salida: largo }).timeline
  return {
    ...tl,
    textos: [{ id: 'texto-1', inicio: 1, duracion: 2, texto: 'hola' }],
    voces: [{ id: 'voz-1', inicio: 0.5, duracion: 1, archivo: 'media/v.wav', texto: 'x' }],
    ...(conMusica ? { musica: { archivo: 'media/musica.m4a', nombre: 'm', volumen: 0.3, ducking: false } } : {})
  }
}
const junto = unirTimelines([capitulo(10, true), capitulo(20, false), capitulo(5, true)])
assert.equal(junto.clips.length, 3)
assert.equal(duracionTimeline(junto), 35)
assert.deepEqual(junto.textos.map((t) => t.inicio), [1, 11, 31])
assert.deepEqual(junto.voces.map((v) => v.inicio), [0.5, 10.5, 30.5])
assert.equal(new Set([...junto.clips, ...junto.textos, ...junto.voces].map((x) => x.id)).size, 9)
assert.equal(junto.musica.archivo, 'media/musica.m4a')
assert.equal(unirTimelines([capitulo(4, false)]).musica, undefined)
// La música de un capítulo que no es el primero no sirve de corrido desde el segundo 0: sin música en el primero, no hay.
assert.equal(unirTimelines([capitulo(4, false), capitulo(4, true)]).musica, undefined)
assert.throws(() => unirTimelines([]))
// El plan aprobado manda: un pedido largo tomado por guion, con plan de 48 s, es un video corto.
const escena = (desde, hasta) => ({ texto: '', desde, hasta, medio: 'clip', visual: '' })
const plan48 = { entendi: '', pasos: [], preguntas: [], escenas: [escena(0, 8), escena(41, 48)] }
assert.equal(duracionConPlan(535, plan48), 48)
assert.equal(duracionConPlan(60, plan48), 60)
assert.equal(duracionConPlan(535, { ...plan48, escenas: [escena(0, 500)] }), 535)
assert.equal(duracionConPlan(535, undefined), 535)
console.log('✓ videos largos: capítulos, guion y topes')
