// Los bucles en vivo de una capa (etapa 6b): flota, se balancea y late sin hacer un video. Se guardan y se acotan, el
// monitor (estadoCapa), el motor (escenaEn) y FFmpeg (expresionesCapa) cuentan lo mismo, el agente los pone con
// cambiar_capa y el balanceo se mece desde abajo. Y la marca «generado»: lo que el kit trae de la IA (medios/).
// npm run prueba:bucles-capa (hace falta FFmpeg en el PATH; la exportación entera, FFmpeg 7)
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expresionesCapa, exportarTimeline } from '../src/main/exportar.ts'
import { esGeneradoPorIA } from '../src/main/recetaeditor.ts'
import { aplicarOperaciones, validarOperaciones } from '../src/shared/chat.ts'
import { escenaEn, faltanEnTimeline } from '../src/shared/motor/escena.ts'
import { AMPLITUD_BUCLE, BUCLES_CAPA, bucleCapaEn, estadoCapa, FUERZA_BUCLE, normalizarBucleCapa, normalizarTimeline } from '../src/shared/timeline.ts'

const ok = async (nombre, f) => {
  await f()
  console.log('bien ', nombre)
}
const cerca = (a, b, tol, que) => assert.ok(Math.abs(a - b) <= tol, `${que}: ${a} y ${b}`)
const ffmpeg = process.env.RECORTE_FFMPEG || 'ffmpeg'
const dir = mkdtempSync(join(tmpdir(), 'recorte-bucles-'))
const medios = { img: 0 }
const conCapa = (extra) =>
  normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 4 }], textos: [], capas: [{ id: 'k1', fuente: 'img', inicio: 0, duracion: 4, x: 0.5, y: 0.5, ancho: 0.25, ...extra }] }, 4, medios)
const periodo = (id) => BUCLES_CAPA.find((b) => b.id === id).periodo

/** Lo que vale una expresión de FFmpeg de una capa (las de expresionesCapa) en el segundo T. */
function evaluar(expr, T) {
  const js = expr.replace(/\bPI\b/g, 'Math.PI').replace(/\b(sin|cos|pow)\(/g, 'Math.$1(').replace(/\bT\b/g, String(T))
  return Function(`"use strict"; return (${js})`)()
}

await ok('el bucle se limpia: uno de la lista, la fuerza entre 0 y 1,5 y la de siempre no se guarda', () => {
  assert.equal(normalizarBucleCapa({ tipo: 'girar' }), undefined)
  assert.equal(normalizarBucleCapa('flotar'), undefined)
  assert.deepEqual(normalizarBucleCapa({ tipo: 'flotar' }), { tipo: 'flotar' })
  assert.deepEqual(normalizarBucleCapa({ tipo: 'latido', fuerza: 9 }), { tipo: 'latido', fuerza: 1.5 })
  assert.deepEqual(normalizarBucleCapa({ tipo: 'balanceo', fuerza: FUERZA_BUCLE }), { tipo: 'balanceo' })
  const tl = conCapa({ bucle: { tipo: 'balanceo', fuerza: 0.8 } })
  assert.deepEqual(tl.capas[0].bucle, { tipo: 'balanceo', fuerza: 0.8 })
  assert.equal(conCapa({ bucle: { tipo: 'nada' } }).capas[0].bucle, undefined)
})

await ok('el monitor: flota hacia arriba, se mece y late, y en pausa se queda en su sitio', () => {
  const flota = conCapa({ bucle: { tipo: 'flotar', fuerza: 1 } }).capas[0]
  const arriba = estadoCapa(flota, periodo('flotar') / 4)
  cerca(arriba.y, 0.5 - AMPLITUD_BUCLE.flotar * 0.25, 1e-9, 'flota hacia arriba un cuarto de vuelta')
  cerca(estadoCapa(flota, periodo('flotar') / 2).y, 0.5, 1e-9, 'a media vuelta vuelve a su sitio')
  assert.equal(estadoCapa(flota, periodo('flotar') / 4, false).y, 0.5)
  const mece = conCapa({ bucle: { tipo: 'balanceo' } }).capas[0]
  cerca(estadoCapa(mece, periodo('balanceo') / 4).giro, AMPLITUD_BUCLE.balanceo * FUERZA_BUCLE, 1e-9, 'el giro del balanceo')
  cerca(estadoCapa(mece, (3 * periodo('balanceo')) / 4).giro, -AMPLITUD_BUCLE.balanceo * FUERZA_BUCLE, 1e-9, 'y al otro lado')
  const late = conCapa({ bucle: { tipo: 'latido' } }).capas[0]
  cerca(estadoCapa(late, 0).escala, 1, 1e-9, 'empieza en su tamaño')
  cerca(estadoCapa(late, periodo('latido') / 2).escala, 1 + AMPLITUD_BUCLE.latido * FUERZA_BUCLE, 1e-9, 'lo más grande a media vuelta')
  assert.deepEqual(bucleCapaEn({ ancho: 0.3 }, 1), { dy: 0, giro: 0, escala: 1 })
})

await ok('el MP4 cuenta lo mismo que el monitor (expresionesCapa)', () => {
  for (const tipo of ['flotar', 'balanceo', 'latido']) {
    const c = conCapa({ bucle: { tipo, fuerza: 1.2 }, giro: 10 }).capas[0]
    const ex = expresionesCapa(c)
    for (const T of [0, 0.37, 0.9, 1.6, 2.25, 3.4]) {
      const e = estadoCapa(c, T)
      cerca(evaluar(ex.y, T), e.y, 1e-4, `${tipo}: y en ${T}`)
      cerca(evaluar(ex.giro, T), e.giro, 1e-3, `${tipo}: giro en ${T}`)
      cerca(evaluar(ex.escala, T), e.escala, 1e-4, `${tipo}: escala en ${T}`)
    }
  }
})

await ok('el motor dibuja el balanceo girando desde abajo (su anclaje) y no lo deja a FFmpeg', () => {
  const tl = conCapa({ bucle: { tipo: 'balanceo' }, ancla: { x: 0.5, y: 1 } })
  assert.deepEqual(faltanEnTimeline(tl), [])
  const o = { ancho: 640, alto: 360, medidas: { principal: { w: 640, h: 360 }, img: { w: 100, h: 100 } }, capas: { duraciones: medios } }
  const e = escenaEn(tl, periodo('balanceo') / 4, o)
  assert.equal(e.capas.length, 1)
  cerca(e.capas[0].giro, AMPLITUD_BUCLE.balanceo * FUERZA_BUCLE, 1e-6, 'el giro en el motor')
  assert.deepEqual(e.capas[0].ancla, { x: 0.5, y: 1 })
})

await ok('el agente: cambiar_capa con bucle, su fuerza y «ninguno»', () => {
  const tl = conCapa({})
  const [op] = validarOperaciones([{ op: 'cambiar_capa', capa_n: 1, bucle: 'balanceo', fuerza_bucle: 0.9 }])
  assert.equal(op.bucle, 'balanceo')
  let r = aplicarOperaciones(tl, [op], { duracionFuente: 4, medios })
  assert.deepEqual(r.timeline.capas[0].bucle, { tipo: 'balanceo', fuerza: 0.9 })
  assert.deepEqual(r.timeline.capas[0].ancla, { x: 0.5, y: 1 }, 'se mece desde abajo')
  r = aplicarOperaciones(r.timeline, validarOperaciones([{ op: 'cambiar_capa', capa_n: 1, fuerza_bucle: 0.3 }]), { duracionFuente: 4, medios })
  assert.deepEqual(r.timeline.capas[0].bucle, { tipo: 'balanceo', fuerza: 0.3 })
  r = aplicarOperaciones(r.timeline, validarOperaciones([{ op: 'cambiar_capa', capa_n: 1, bucle: 'ninguno' }]), { duracionFuente: 4, medios })
  assert.equal(r.timeline.capas[0].bucle, undefined)
  assert.equal(validarOperaciones([{ op: 'cambiar_capa', capa_n: 1, bucle: 'girar' }])[0].bucle, undefined)
})

await ok('«generado»: lo que el kit deja en medios/ es de la IA; lo que trae el usuario, no', () => {
  const trabajo = join(dir, 'trabajo')
  assert.equal(esGeneradoPorIA(trabajo, join(trabajo, 'medios', 'clip-abc.mp4')), true)
  assert.equal(esGeneradoPorIA(trabajo, join(trabajo, 'entrada', '01-video.mp4')), false)
  assert.equal(esGeneradoPorIA(trabajo, join(trabajo, 'medios-viejos', 'x.mp4')), false)
  assert.equal(esGeneradoPorIA(trabajo, join(trabajo, 'medios')), false)
})

const version = spawnSync(ffmpeg, ['-version'], { encoding: 'utf8' }).stdout ?? ''
const mayor = Number(/version n?(\d+)/.exec(version)?.[1] ?? 0)
if (mayor >= 7) {
  await ok('el MP4: un cuadrado que flota sube y baja lo mismo que en el monitor', async () => {
    const fuente = join(dir, 'fuente.mp4')
    const cuadrado = join(dir, 'cuadrado.png')
    mkdirSync(join(dir, 'media'), { recursive: true })
    let r0 = spawnSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=640x360:d=4:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv444p', '-crf', '10', fuente], { encoding: 'utf8' })
    assert.equal(r0.status, 0, r0.stderr)
    r0 = spawnSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=100x100', '-frames:v', '1', cuadrado], { encoding: 'utf8' })
    assert.equal(r0.status, 0, r0.stderr)
    const proyecto = {
      id: 'p',
      name: 'prueba',
      source: { path: fuente, width: 640, height: 360, fps: 30, duration: 4 },
      brand: { primary: '#ffffff' },
      medios: [{ id: 'img', ruta: cuadrado, nombre: 'cuadrado.png', tipo: 'imagen', duracion: 0, ancho: 100, alto: 100, conAudio: false }]
    }
    const tl = conCapa({ bucle: { tipo: 'flotar', fuerza: 1.5 } })
    const r = await exportarTimeline(proyecto, tl, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas'))
    assert.ok(r.ok, r.error)
    const mp4 = join(dir, 'salidas', 'timeline-prueba-original.mp4')
    // La fila de arriba del cuadrado (el primer píxel claro de la columna del centro).
    const borde = (t) => {
      const o = spawnSync(ffmpeg, ['-v', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', '-vf', 'crop=2:360:319:0,format=gray', '-f', 'rawvideo', '-'], { encoding: 'buffer' }).stdout
      assert.ok(o.length >= 720, 'no pude leer el cuadro del MP4')
      for (let y = 0; y < 360; y++) if (o[y * 2] > 128) return y
      return -1
    }
    const quieto = borde(0)
    const p = periodo('flotar')
    const sube = borde(p / 4)
    const baja = borde((3 * p) / 4)
    const px = AMPLITUD_BUCLE.flotar * 1.5 * 0.25 * 360
    cerca(quieto, 180 - (0.25 * 640) / 2, 2, 'empieza en su sitio')
    cerca(quieto - sube, px, 2, 'sube')
    cerca(baja - quieto, px, 2, 'baja')
  })
  await ok('el MP4: el balanceo desde abajo y el latido salen sin error, y el latido crece', async () => {
    const proyecto = {
      id: 'p',
      name: 'prueba2',
      source: { path: join(dir, 'fuente.mp4'), width: 640, height: 360, fps: 30, duration: 4 },
      brand: { primary: '#ffffff' },
      medios: [{ id: 'img', ruta: join(dir, 'cuadrado.png'), nombre: 'cuadrado.png', tipo: 'imagen', duracion: 0, ancho: 100, alto: 100, conAudio: false }]
    }
    const tl = normalizarTimeline(
      {
        clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 4 }],
        textos: [],
        capas: [
          { id: 'k1', fuente: 'img', inicio: 0, duracion: 4, x: 0.25, y: 0.5, ancho: 0.2, ancla: { x: 0.5, y: 1 }, bucle: { tipo: 'balanceo', fuerza: 1.5 } },
          { id: 'k2', fuente: 'img', inicio: 0, duracion: 4, x: 0.75, y: 0.5, ancho: 0.2, bucle: { tipo: 'latido', fuerza: 1.5 } }
        ]
      },
      4,
      medios
    )
    const r = await exportarTimeline(proyecto, tl, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas'))
    assert.ok(r.ok, r.error)
    const mp4 = join(dir, 'salidas', 'timeline-prueba2-original.mp4')
    // El ancho claro de la fila del centro del cuadrado que late: más ancho a media vuelta que al empezar.
    const ancho = (t) => {
      const o = spawnSync(ffmpeg, ['-v', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', '-vf', 'crop=320:2:320:179,format=gray', '-f', 'rawvideo', '-'], { encoding: 'buffer' }).stdout
      assert.ok(o.length >= 640, 'no pude leer el cuadro del MP4')
      let n = 0
      for (let x = 0; x < 320; x++) if (o[x] > 128) n++
      return n
    }
    const k = 1 + AMPLITUD_BUCLE.latido * 1.5
    cerca(ancho(0), 128, 3, 'el cuadrado que late empieza en su tamaño')
    cerca(ancho(periodo('latido') * 2.5), 128 * k, 4, 'y a media vuelta es más grande')
  })
} else console.log('(sin FFmpeg 7: la exportación entera se prueba en CI)')
