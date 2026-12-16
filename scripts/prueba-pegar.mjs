// Etapa 7b: pegar una capa a una superficie que se mueve (como el seguidor plano de After Effects). Las esquinas de
// partida salen de cómo se ve la capa, se corrigen a mano en todo su recorrido, el agente las pone y las quita, y el
// seguidor (python/pegar.py, OpenCV) encuentra las cuatro esquinas de una superficie en un video hecho a propósito con
// FFmpeg, donde se sabe dónde está en cada momento.
// npm run prueba:pegar (hace falta FFmpeg en el PATH; el seguidor, Python con OpenCV: en CI no se salta)
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportarTimeline, perspectivaCapa } from '../src/main/exportar.ts'
import { aplicarOperaciones, describirTimelineParaAgente, validarOperaciones } from '../src/shared/chat.ts'
import { aplicarHomografia, esquinasValidas, homografia } from '../src/shared/perspectiva.ts'
import { esquinasEn, esquinasIniciales, moverEsquinas, normalizarTimeline, pedidoSuperficie, pegarConEsquinas } from '../src/shared/timeline.ts'

const ok = async (nombre, f) => {
  await f()
  console.log('bien ', nombre)
}
const cerca = (a, b, tol, que) => assert.ok(Math.abs(a - b) <= tol, `${que}: ${a} en vez de ${b}`)
const ffmpeg = process.env.RECORTE_FFMPEG || 'ffmpeg'
const PARED = [[0.2, 0.15], [0.75, 0.25], [0.7, 0.85], [0.15, 0.7]]
const PARED2 = [[0.3, 0.1], [0.9, 0.2], [0.85, 0.9], [0.25, 0.8]]
const medios = { principal: 10, m1: 5 }

await ok('las esquinas de partida son las de la capa tal como se ve (con su giro)', () => {
  const recta = esquinasIniciales({ x: 0.5, y: 0.5, ancho: 0.5 }, 0.5, 16 / 9)
  assert.deepEqual(recta[0], [0.25, 0.2778])
  assert.deepEqual(recta[2], [0.75, 0.7222])
  assert.ok(esquinasValidas(recta, 1e-5))
  // Girada 90°: lo que era alto queda a lo ancho (0,444 del alto del cuadro = 0,25 del ancho) y sigue en su centro.
  const girada = esquinasIniciales({ x: 0.5, y: 0.5, ancho: 0.5, giro: 90 }, 0.5, 16 / 9)
  const xs = girada.map((p) => p[0])
  cerca(Math.min(...xs), 0.375, 1e-3, 'girada, izquierda')
  cerca(Math.max(...xs), 0.625, 1e-3, 'girada, derecha')
  assert.ok(esquinasValidas(girada, 1e-5), 'girada sigue en orden de reloj')
})

await ok('corregir a mano: quieta queda donde se suelta; siguiendo, la esquina se corre en todo el recorrido', () => {
  const quieta = moverEsquinas({ puntos: [{ f: 0, c: PARED }] }, 1, PARED2)
  assert.deepEqual(quieta.puntos, [{ f: 0, c: PARED2 }])
  const cruzada = moverEsquinas({ puntos: [{ f: 0, c: PARED }] }, 0, [PARED[0], PARED[2], PARED[1], PARED[3]])
  assert.equal(cruzada, null, 'no se puede dibujar: no vale')
  const sigue = { puntos: [{ f: 0, c: PARED }, { f: 2, c: PARED2 }] }
  const ahora = esquinasEn({ esquinas: sigue }, 1)
  const nuevas = ahora.map((p, j) => (j === 1 ? [p[0] + 0.05, p[1] - 0.02] : p))
  const r = moverEsquinas(sigue, 1, nuevas)
  assert.equal(r.puntos.length, 2)
  cerca(r.puntos[0].c[1][0], PARED[1][0] + 0.05, 1e-4, 'al empezar, la esquina corrida')
  cerca(r.puntos[1].c[1][1], PARED2[1][1] - 0.02, 1e-4, 'al terminar, también')
  assert.deepEqual(r.puntos[0].c[0], PARED[0], 'las otras no se mueven')
  const enUno = esquinasEn({ esquinas: r }, 1)
  cerca(enUno[1][0], nuevas[1][0], 1e-4, 'en el cabezal queda donde se soltó')
})

await ok('el recorrido del seguidor (en segundos de la fuente) pasa a segundos de la capa y la capa deja de seguir un punto', () => {
  const tl = normalizarTimeline(
    {
      clips: [
        { id: 'c0', fuente: 'principal', entrada: 0, salida: 2 },
        { id: 'c1', fuente: 'principal', entrada: 5, salida: 9 }
      ],
      textos: [],
      capas: [{ id: 'k1', fuente: 'm1', inicio: 3, duracion: 2, x: 0.5, y: 0.5, ancho: 0.3, sigue: { puntos: [{ f: 0, x: 0.4, y: 0.4 }], dx: 0, dy: 0 } }]
    },
    10,
    medios
  )
  // La fuente 6..8 cae en la timeline 3..5 (el clip c1 empieza en 2 de la timeline y en 5 de la fuente).
  const recorrido = []
  for (let i = 0; i <= 120; i++) {
    const f = 5 + i / 30
    const d = (f - 6) * 0.05
    recorrido.push({ f, c: PARED.map(([x, y]) => [x + d, y]) })
  }
  const r = pegarConEsquinas(tl, 'k1', recorrido, { entrada: 5, inicio: 2 }, medios)
  const c = r.capas[0]
  assert.equal(c.sigue, undefined, 'ya no sigue un punto')
  assert.ok(c.esquinas.puntos.length >= 16 && c.esquinas.puntos.length <= 26, `unas 10 por segundo: ${c.esquinas.puntos.length}`)
  assert.equal(c.esquinas.puntos[0].f, 0)
  cerca(esquinasEn(c, 0)[0][0], PARED[0][0], 2e-3, 'al empezar la capa (fuente 6)')
  cerca(esquinasEn(c, 1.5)[0][0], PARED[0][0] + 0.075, 2e-3, 'a mitad (fuente 7,5)')
  assert.equal(pegarConEsquinas(tl, 'k1', [], { entrada: 5, inicio: 2 }, medios), tl, 'sin recorrido no cambia')
})

await ok('qué seguir: el clip de debajo, el tramo que pisa la capa y las esquinas del cabezal', () => {
  const tl = normalizarTimeline(
    {
      clips: [
        { id: 'c0', fuente: 'principal', entrada: 0, salida: 2 },
        { id: 'c1', fuente: 'principal', entrada: 5, salida: 9 }
      ],
      textos: [],
      capas: [
        { id: 'k1', fuente: 'm1', inicio: 3, duracion: 5, x: 0.5, y: 0.5, ancho: 0.3, esquinas: { puntos: [{ f: 0, c: PARED }, { f: 2, c: PARED2 }] } },
        { id: 'k2', fuente: 'm1', inicio: 0, duracion: 1, x: 0.5, y: 0.5, ancho: 0.3 }
      ]
    },
    10,
    medios
  )
  const k1 = tl.capas.find((c) => c.id === 'k1')
  const q = pedidoSuperficie(tl, k1, 4)
  assert.equal(q.clip.id, 'c1')
  assert.equal(q.inicio, 2)
  cerca(q.desde, 6, 1e-6, 'desde (donde empieza la capa)')
  cerca(q.hasta, 9, 1e-6, 'hasta (se acaba el clip antes que la capa)')
  cerca(q.en, 7, 1e-6, 'en (el cabezal)')
  cerca(q.esquinas[0][0], (PARED[0][0] + PARED2[0][0]) / 2, 1e-6, 'las esquinas del cabezal')
  assert.equal(pedidoSuperficie(tl, tl.capas.find((c) => c.id === 'k2'), 0.5), null, 'sin esquinas no hay nada que seguir')
})

await ok('el agente la pega a una pared, la ve pegada y la despega; un cuadrilátero cruzado no vale', () => {
  const tl = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 10 }], textos: [], capas: [{ id: 'k', fuente: 'm1', inicio: 0, duracion: 3, x: 0.5, y: 0.5, ancho: 0.5 }] }, 10, medios)
  const aplicar = (t, ops) => aplicarOperaciones(t, validarOperaciones(ops), { duracionFuente: 10, transcript: [], medios })
  const r = aplicar(tl, [{ op: 'cambiar_capa', capa_n: 1, esquinas: PARED }])
  assert.deepEqual(r.timeline.capas[0].esquinas, { puntos: [{ f: 0, c: PARED }] })
  const texto = describirTimelineParaAgente(r.timeline, [], 10)
  assert.ok(/PEGADA a una superficie quieta/.test(texto), texto)
  const mal = aplicar(tl, [{ op: 'cambiar_capa', capa_n: 1, esquinas: [PARED[0], PARED[2], PARED[1], PARED[3]] }])
  assert.equal(mal.timeline.capas[0].esquinas, undefined, 'cruzado: no se pega')
  const fuera = aplicar(r.timeline, [{ op: 'cambiar_capa', capa_n: 1, esquinas: null }])
  assert.equal(fuera.timeline.capas[0].esquinas, undefined, 'null la despega')
})

// Etapa 7c: que se vea real. Pegada y «Pintada» (multiplicar), la capa toma la luz de la pared: más oscura donde la
// pared es oscura. Con el MP4 entero (FFmpeg 7, en CI).
const version = spawnSync(ffmpeg, ['-version'], { encoding: 'utf8' }).stdout ?? ''
if (Number(/version n?(\d+)/.exec(version)?.[1] ?? 0) >= 7) {
  await ok('pegada y «Pintada»: en el MP4 la capa toma la luz de la pared (más oscura en la mitad oscura)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'recorte-pintada-'))
    mkdirSync(join(dir, 'media'))
    const ff = (args) => {
      const r = spawnSync(ffmpeg, ['-v', 'error', '-y', ...args], { encoding: 'utf8' })
      assert.equal(r.status, 0, r.stderr)
    }
    // La pared: clara a la izquierda (200) y oscura a la derecha (100).
    const fondo = join(dir, 'pared.mp4')
    ff(['-f', 'lavfi', '-i', 'color=c=0xc8c8c8:s=320x360:d=2:r=30', '-f', 'lavfi', '-i', 'color=c=0x646464:s=320x360:d=2:r=30', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-filter_complex', '[0][1]hstack[v]', '-map', '[v]', '-map', '2', '-t', '2', '-shortest', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', fondo])
    const logo = join(dir, 'media', 'rojo.png')
    ff(['-f', 'lavfi', '-i', 'color=c=red:s=200x100', '-frames:v', '1', logo])
    const proyecto = { id: 'p', name: 'prueba', source: { path: fondo, width: 640, height: 360, fps: 30, duration: 2 }, brand: { primary: '#ffffff' }, medios: [{ id: 'm1', ruta: logo, tipo: 'imagen', conAudio: false, nombre: 'rojo.png', duracion: 0, ancho: 200, alto: 100 }] }
    const exportar = async (fusion) => {
      const tl = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 2 }], textos: [], capas: [{ id: 'k1', fuente: 'm1', inicio: 0, duracion: 2, x: 0.5, y: 0.5, ancho: 0.3, ...(fusion ? { fusion } : {}), esquinas: { puntos: [{ f: 0, c: PARED }] } }] }, 2, { principal: 2, m1: 5 })
      const salida = join(dir, `salidas-${fusion ?? 'normal'}`)
      const r = await exportarTimeline(proyecto, tl, dir, { formato: 'original', subtitulos: false }, () => {}, salida)
      assert.ok(r.ok, r.error)
      const img = spawnSync(ffmpeg, ['-v', 'error', '-ss', '1', '-i', join(salida, 'timeline-prueba-original.mp4'), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 24 }).stdout
      const ida = homografia([[0, 0], [1, 0], [1, 1], [0, 1]], PARED.map(([x, y]) => [x * 640, y * 360]))
      return (u, v) => {
        const [x, y] = aplicarHomografia(ida, u, v).map(Math.round)
        const k = (y * 640 + x) * 3
        return [img[k], img[k + 1], img[k + 2]]
      }
    }
    const normal = await exportar(undefined)
    const pintada = await exportar('multiplicar')
    // (0,15; 0,5) de la imagen cae en la mitad clara; (0,9; 0,5), en la oscura.
    const [claraN, oscuraN] = [normal(0.15, 0.5), normal(0.9, 0.5)]
    const [claraP, oscuraP] = [pintada(0.15, 0.5), pintada(0.9, 0.5)]
    assert.ok(claraN[0] > 230 && oscuraN[0] > 230, `normal: rojo pleno en las dos mitades (${claraN}, ${oscuraN})`)
    cerca(claraP[0], 200, 18, 'pintada sobre la mitad clara: rojo × 200')
    cerca(oscuraP[0], 100, 18, 'pintada sobre la mitad oscura: rojo × 100')
    assert.ok(claraP[1] < 40 && oscuraP[1] < 40, `sigue siendo roja (${claraP}, ${oscuraP})`)
  })
} else {
  console.log('(sin FFmpeg 7: no exporto el MP4 de la capa «Pintada»)')
}

// El seguidor de verdad: una textura pegada con perspective a una superficie que se mueve y se tuerce.
const python = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import cv2, numpy'], { encoding: 'utf8' }).status === 0)
if (!python) {
  if (process.env.CI) assert.fail('En CI tiene que haber Python con OpenCV para probar el seguidor.')
  console.log('  - pegar.py: no hay Python con OpenCV, lo salto')
} else {
  await ok('pegar.py encuentra las cuatro esquinas de una superficie que se mueve, hacia adelante y hacia atrás', () => {
    const dir = mkdtempSync(join(tmpdir(), 'recorte-pegar-'))
    const W = 640
    const H = 360
    const fps = 30
    // La superficie: va de A a B a C (corre, se acerca y gira un poco), recto entre medias.
    const A = [[0.18, 0.2], [0.62, 0.26], [0.6, 0.8], [0.16, 0.72]]
    const B = [[0.28, 0.16], [0.76, 0.2], [0.78, 0.84], [0.26, 0.78]]
    const C = [[0.34, 0.24], [0.8, 0.18], [0.84, 0.76], [0.36, 0.82]]
    const capa = { id: 's', fuente: 't', inicio: 0, duracion: 4, x: 0.5, y: 0.5, ancho: 0.5, esquinas: { puntos: [{ f: 0, c: A }, { f: 2, c: B }, { f: 4, c: C }] } }
    const p = perspectivaCapa(capa, W, H, 180 / 320, fps)
    assert.ok(p)
    // Una textura quieta con manchas (ruido suavizado: como una pared o un cartel con dibujo).
    const textura = join(dir, 'textura.png')
    let r = spawnSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=320x180,noise=alls=90:allf=u,gblur=sigma=1.6,eq=contrast=1.6', '-frames:v', '1', textura], { encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
    const video = join(dir, 'superficie.mp4')
    const grafo =
      `[1:v]loop=loop=-1:size=1,fps=${fps},scale=${p.w}:${p.h},format=rgba,pad=${p.w + 2 * p.borde}:${p.h + 2 * p.borde}:${p.borde}:${p.borde}:color=black@0,` +
      `scale=${W}:${H},${p.filtro},format=rgba[q];[0:v][q]overlay=0:0:shortest=1,format=yuv420p[v]`
    r = spawnSync(
      ffmpeg,
      ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=0x303438:s=${W}x${H}:r=${fps}:d=4`, '-i', textura, '-filter_complex', grafo, '-map', '[v]', '-frames:v', String(4 * fps), '-c:v', 'libx264', '-crf', '16', '-r', String(fps), video],
      { encoding: 'utf8' }
    )
    assert.equal(r.status, 0, r.stderr)
    const salida = join(dir, 'recorrido.json')
    // Desde la mitad (segundo 2, donde está B): tiene que ir hacia adelante hasta C y hacia atrás hasta A.
    r = spawnSync(python, [join('python', 'pegar.py'), video, salida, '--desde', '0', '--hasta', '4', '--en', '2', '--esquinas', JSON.stringify(B)], { encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
    const res = JSON.parse(readFileSync(salida, 'utf8'))
    assert.ok(res.recorrido.length >= 50, `pocos momentos: ${res.recorrido.length}`)
    assert.ok(res.perdido <= 0.05, `la perdió en ${res.perdido}`)
    let peor = 0
    const notas = []
    for (const t of [0.2, 0.8, 1.4, 2.6, 3.2, 3.8]) {
      const m = res.recorrido.reduce((a, b) => (Math.abs(b.f - t) < Math.abs(a.f - t) ? b : a))
      const real = esquinasEn(capa, m.f)
      const error = Math.max(...m.c.map(([x, y], j) => Math.hypot((x - real[j][0]) * W, (y - real[j][1]) * H)))
      peor = Math.max(peor, error)
      notas.push(`${m.f.toFixed(2)} s: ${error.toFixed(1)} px`)
    }
    console.log('   ', notas.join(' · '))
    // A 640 de ancho: un error de unos pocos píxeles no se nota en una capa pegada.
    assert.ok(peor <= 8, `se corrió ${peor.toFixed(1)} px`)
  })
}

console.log('pegar: todo bien')
