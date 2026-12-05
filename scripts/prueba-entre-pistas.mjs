// Pasar un medio de la pista de video a «Encima» y de «Encima» al video (el modelo, sin ventana).
// node --experimental-strip-types --no-warnings --import ./scripts/ts-sin-extension.mjs scripts/prueba-entre-pistas.mjs
import assert from 'node:assert/strict'
import { capaAClip, clipACapa, motivoClipNoPasaAEncima, normalizarTimeline, tramos, duracionTimeline } from '../src/shared/timeline.ts'

const medios = { principal: 10, m1: 4, foto: 20 }
const base = normalizarTimeline(
  { clips: [{ id: 'a', fuente: 'principal', entrada: 0, salida: 6 }, { id: 'b', fuente: 'm1', entrada: 1, salida: 4 }, { id: 'c', fuente: 'principal', entrada: 6, salida: 9 }], textos: [] },
  12,
  medios
)
assert.equal(duracionTimeline(base), 12)

// Video → Encima: el clip b sale de la pista de video y queda como capa, de borde a borde, con su tramo del medio.
{
  assert.equal(motivoClipNoPasaAEncima(base, 'b', false), null)
  assert.match(motivoClipNoPasaAEncima(base, 'b', true), /sonido/)
  const r = clipACapa(base, 'b', 2, 2)
  assert.ok(r)
  assert.deepEqual(r.timeline.clips.map((c) => c.id), ['a', 'c'])
  const capa = r.timeline.capas.find((c) => c.id === r.id)
  assert.equal(capa.fuente, 'm1')
  assert.equal(capa.inicio, 2)
  assert.equal(capa.duracion, 3)
  assert.equal(capa.desde, 1)
  assert.equal(capa.pista, 2)
  assert.equal(capa.ancho, 1)
  // Lo de abajo se cerró: 6 + 3 = 9 s, y la capa (2 a 5 s) cabe.
  assert.equal(duracionTimeline(r.timeline), 9)
  // Se puede volver: pasa a ser un clip del mismo tramo del medio, en el corte más cercano.
  const v = capaAClip(r.timeline, r.id, 5.5, 4)
  assert.ok(v)
  assert.equal(v.timeline.capas, undefined)
  const t = tramos(v.timeline).find((x) => x.clip.id === v.id)
  assert.equal(t.clip.fuente, 'm1')
  assert.equal(t.clip.entrada, 1)
  assert.equal(t.clip.salida, 4)
  assert.equal(t.inicio, 6)
}

// Una capa al final alarga el video con negro, no se pierde.
{
  const r = clipACapa(base, 'b', 8.5, 1)
  assert.ok(r)
  assert.equal(duracionTimeline(r.timeline) >= 11.5, true)
  assert.ok(r.timeline.capas.some((c) => c.id === r.id))
}

// No se puede dejar la pista de video vacía, ni pasar un anidado o un clip con otra velocidad.
{
  const solo = normalizarTimeline({ clips: [{ id: 'a', fuente: 'principal', entrada: 0, salida: 6 }], textos: [] }, 6, medios)
  assert.match(motivoClipNoPasaAEncima(solo, 'a', false), /único/)
  assert.equal(clipACapa(solo, 'a', 0, 1), null)
  const rapido = { ...base, clips: base.clips.map((c) => (c.id === 'b' ? { ...c, velocidad: 2 } : c)) }
  assert.match(motivoClipNoPasaAEncima(rapido, 'b', false), /velocidad/)
}

// Una capa de un gráfico (o con animación) no pasa al video.
{
  const g = { ...base, capas: [{ id: 'k', fuente: 'foto', inicio: 0, duracion: 3, x: 0.5, y: 0.5, ancho: 0.3, grafico: { tipo: 'x' } }] }
  assert.equal(capaAClip(g, 'k', 0, 20), null)
}
console.log('prueba-entre-pistas: todo bien')
