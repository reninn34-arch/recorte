// Curvas libres (bézier) de los fotogramas clave: el modelo, lo que acepta el agente y que el MP4 (expresión de FFmpeg)
// da lo mismo que el monitor (valorClave).
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { avanceBezier, avanceCurva, bezierClaveCapa, exprClave, formaClave, normalizarBezier, normalizarTimeline, ponerClave, ponerClaveCapa, ponerClaveTexto, valorClave } from '../src/shared/timeline.ts'
import { aplicarOperaciones, validarOperaciones } from '../src/shared/chat.ts'

const ok = (nombre, f) => { f(); console.log('bien ', nombre) }
const cerca = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`)

ok('la curva lineal y la «ease» de CSS', () => {
  for (const k of [0, 0.25, 0.5, 1]) cerca(avanceBezier([0, 0, 1, 1], k), k, 1e-6, `lineal en ${k}`)
  cerca(avanceBezier([0.25, 0.1, 0.25, 1], 0.5), 0.8024, 0.002, 'ease en 0,5 (CSS: 0,8024)')
  assert.ok(avanceBezier([0.34, 1.56, 0.64, 1], 0.7) > 1, 'una curva que se pasa, se pasa')
})
ok('lo inválido se descarta y los límites se respetan', () => {
  assert.equal(normalizarBezier([1, 2, 3]), undefined)
  assert.equal(normalizarBezier(['a', 0, 0, 0]), undefined)
  assert.deepEqual(normalizarBezier([-1, 5, 3, -9]), [0, 2, 1, -1])
})

const medios = { m1: 5 }
const tl0 = () => normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 3 }], textos: [], capas: [{ id: 'k', fuente: 'm1', inicio: 0, duracion: 3, x: 0.5, y: 0.5, ancho: 0.3 }] }, 3, medios)
let tl = ponerClaveCapa(ponerClaveCapa(tl0(), 'k', 'x', 0, 0.2, medios), 'k', 'x', 3, 0.8, medios)
tl = bezierClaveCapa(tl, 'k', 'x', 0, [0.34, 1.56, 0.64, 1], medios)

ok('la curva libre sobrevive a normalizar y a cambiar el valor de la clave', () => {
  assert.deepEqual(tl.capas[0].claves.x[0].bezier, [0.34, 1.56, 0.64, 1])
  const otra = ponerClaveCapa(tl, 'k', 'x', 0, 0.3, medios)
  assert.deepEqual(otra.capas[0].claves.x[0].bezier, [0.34, 1.56, 0.64, 1])
  assert.equal(bezierClaveCapa(tl, 'k', 'x', 0, null, medios).capas[0].claves.x[0].bezier, undefined, 'null la quita')
})
ok('el agente pone una curva libre', () => {
  const r = aplicarOperaciones(tl0(), validarOperaciones([{ op: 'clave_capa', capa_n: 1, parametro: 'x', en: 0, valor: 0.1 }, { op: 'clave_capa', capa_n: 1, parametro: 'x', en: 2, valor: 0.9, curva: 'lineal' }, { op: 'clave_capa', capa_n: 1, parametro: 'x', en: 0, valor: 0.1, bezier: [0.1, 0.9, 0.2, 1] }]), { duracionFuente: 3, transcript: [], medios })
  assert.deepEqual(r.fallos, [])
  assert.deepEqual(r.timeline.capas[0].claves.x[0].bezier, [0.1, 0.9, 0.2, 1])
})
ok('el MP4 (expresión de FFmpeg) da lo mismo que el monitor', () => {
  const lista = tl.capas[0].claves.x
  const expr = exprClave(lista, 't')
  const r = spawnSync(process.env.RECORTE_FFMPEG ?? 'ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `aevalsrc='${expr}':d=3:s=20`, '-f', 'f32le', '-'], { maxBuffer: 1 << 20 })
  assert.equal(r.status, 0, String(r.stderr))
  const v = new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.byteLength))
  assert.ok(v.length >= 50)
  let peor = 0
  for (let i = 0; i < v.length; i++) peor = Math.max(peor, Math.abs(v[i] - valorClave(lista, i / 20)))
  assert.ok(peor < 0.005, `diferencia máxima ${peor}`)
  // Y se pasa de 0,8 (el rebote) en algún momento.
  assert.ok(Math.max(...v) > 0.8, 'el rebote se pasa')
})
ok('las curvas de siempre siguen igual', () => {
  assert.equal(avanceCurva('lineal', 0.3), 0.3)
})
ok('las curvas más empinadas también salen iguales en el MP4', () => {
  for (const bezier of [[1, 0, 0, 1], [0, 1, 1, 0], [0, 2, 1, -1], [0.68, -0.42, 0.32, 1.42], [0, 0, 0, 0]]) {
    const lista = [{ f: 0.5, v: 0, bezier }, { f: 1.5, v: 1, bezier }, { f: 2.5, v: 0.2 }]
    const r = spawnSync(process.env.RECORTE_FFMPEG ?? 'ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `aevalsrc='${exprClave(lista, 't')}':d=3:s=240`, '-f', 'f64le', '-'], { maxBuffer: 1 << 20 })
    assert.equal(r.status, 0, String(r.stderr))
    const v = new Float64Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.byteLength))
    assert.equal(v.length, 720)
    v.forEach((x, i) => cerca(x, valorClave(lista, i / 240), 0.0005, `${bezier} en ${i / 240} s`))
  }
})
ok('cambiar un valor no mueve la clave, no le quita la curva ni pisa a la de al lado', () => {
  const b = [0.2, 0, 0.4, 1]
  const tres = () => [1, 1.05, 3].map((f, i) => ({ f, v: (i + 6) / 10, bezier: b }))
  const base = normalizarTimeline({ clips: [{ id: 'c', fuente: 'principal', entrada: 0, salida: 4, claves: { escala: tres() } }], textos: [{ id: 't', inicio: 0, duracion: 4, texto: 'a', posicion: 'centro', x: 0.5, y: 0.5, claves: { y: tres() } }], capas: [{ id: 'k', fuente: 'm1', inicio: 0, duracion: 4, x: 0.5, y: 0.5, ancho: 0.3, claves: { x: tres() } }] }, 4, medios)
  for (const lista of [ponerClave(base, 'c', 'escala', 1.033, 0.9).clips[0].claves.escala, ponerClaveCapa(base, 'k', 'x', 1.033, 0.9, medios).capas[0].claves.x, ponerClaveTexto(base, 't', 'y', 1.033, 0.9).textos[0].claves.y]) {
    assert.deepEqual(lista, [{ f: 1, v: 0.6, bezier: b }, { f: 1.05, v: 0.9, bezier: b }, { f: 3, v: 0.8, bezier: b }])
  }
})
ok('la curva de un clip se pone, se cambia y se quita', () => {
  const base = normalizarTimeline({ clips: [{ id: 'c', fuente: 'principal', entrada: 0, salida: 4, claves: { zoom: [{ f: 0, v: 1 }, { f: 2, v: 2 }] } }], textos: [] }, 4, medios)
  const k = (t) => t.clips[0].claves.zoom[0]
  const libre = formaClave(base, 'c', 'zoom', 0, [0.1, 0.9, 0.2, 1])
  assert.deepEqual(k(libre), { f: 0, v: 1, bezier: [0.1, 0.9, 0.2, 1] })
  assert.deepEqual(k(formaClave(libre, 'c', 'zoom', 0, 'frena')), { f: 0, v: 1, curva: 'frena' })
  assert.deepEqual(k(formaClave(libre, 'c', 'zoom', 0, 'suave')), { f: 0, v: 1 })
})
console.log('prueba-curvas: todo bien')
