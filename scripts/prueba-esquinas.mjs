// Etapa 7a: una capa pegada a una superficie con 4 esquinas (como un texto en una pared). Las esquinas se guardan,
// se mueven en el tiempo y se cortan con la capa; la matriz de perspectiva lleva la imagen entera al cuadrilátero, la
// escena se la pasa al motor, y FFmpeg (perspective) da lo mismo que la cuenta de referencia. El MP4 entero, con FFmpeg 7.
// npm run prueba:esquinas (hace falta FFmpeg en el PATH)
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportarTimeline, perspectivaCapa } from '../src/main/exportar.ts'
import { escenaEn } from '../src/shared/motor/escena.ts'
import { aplicarHomografia, esquinasRect, esquinasValidas, homografia, invertir3, matrizCss } from '../src/shared/perspectiva.ts'
import { cambiarCapa, correrEsquinas, esquinasEn, normalizarEsquinas, normalizarTimeline } from '../src/shared/timeline.ts'

const ok = async (nombre, f) => {
  await f()
  console.log('bien ', nombre)
}
const cerca = (a, b, tol, que) => assert.ok(Math.abs(a - b) <= tol, `${que}: ${a} en vez de ${b}`)
const ffmpeg = process.env.RECORTE_FFMPEG || 'ffmpeg'
const dir = mkdtempSync(join(tmpdir(), 'recorte-esquinas-'))
const PARED = [[0.2, 0.15], [0.75, 0.25], [0.7, 0.85], [0.15, 0.7]]
const PARED2 = [[0.3, 0.1], [0.9, 0.2], [0.85, 0.9], [0.25, 0.8]]

await ok('la cuenta de la perspectiva: lleva las esquinas, se deshace y rechaza un cuadrilátero cruzado', () => {
  const de = esquinasRect(200, 100)
  const a = PARED.map(([x, y]) => [x * 640, y * 360])
  const m = homografia(de, a)
  de.forEach(([x, y], i) => {
    const [u, v] = aplicarHomografia(m, x, y)
    cerca(u, a[i][0], 1e-6, `esquina ${i} x`)
    cerca(v, a[i][1], 1e-6, `esquina ${i} y`)
  })
  const inv = invertir3(m)
  const [u, v] = aplicarHomografia(inv, ...aplicarHomografia(m, 37, 61))
  cerca(u, 37, 1e-6, 'ida y vuelta x')
  cerca(v, 61, 1e-6, 'ida y vuelta y')
  assert.ok(esquinasValidas(PARED, 1e-5))
  assert.ok(!esquinasValidas([PARED[0], PARED[2], PARED[1], PARED[3]], 1e-5), 'cruzado: no vale')
  assert.ok(!esquinasValidas([...PARED].reverse(), 1e-5), 'al revés del reloj: no vale')
  assert.ok(!esquinasValidas([[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001]], 1e-5), 'diminuto: no vale')
  // La de CSS (matrix3d en columnas): el monitor pone la imagen en el mismo sitio.
  const css = matrizCss(200, 100, a)
  const n = css.slice(9, -1).split(',').map(Number)
  for (const [i, [x, y]] of de.entries()) {
    const X = n[0] * x + n[4] * y + n[12]
    const Y = n[1] * x + n[5] * y + n[13]
    const Wh = n[3] * x + n[7] * y + n[15]
    cerca(X / Wh, a[i][0], 1e-4, `CSS esquina ${i} x`)
    cerca(Y / Wh, a[i][1], 1e-4, `CSS esquina ${i} y`)
  }
})

await ok('las esquinas se guardan limpias, se mueven en el tiempo, se cortan con la capa y se quitan', () => {
  const n = normalizarEsquinas({ puntos: [{ f: 2, c: PARED2 }, { f: -1, c: PARED }, { f: 1, c: [PARED[0], PARED[2], PARED[1], PARED[3]] }, { f: 'x', c: PARED }] })
  assert.equal(n.puntos.length, 2, 'se quitan los cruzados y los que no tienen tiempo')
  assert.deepEqual(n.puntos.map((p) => p.f), [0, 2], 'en orden y desde 0')
  assert.deepEqual(normalizarEsquinas({ puntos: [{ f: 0, c: [[-3, -0.5], [1.5, 0], [1.2, 1.1], [0, 1]] }] }).puntos[0].c[0], [-1, -0.5], 'las coordenadas, dentro de lo razonable')
  assert.equal(normalizarEsquinas({ puntos: [] }), undefined)
  assert.equal(normalizarEsquinas('no'), undefined)
  const capa = { esquinas: { puntos: [{ f: 0, c: PARED }, { f: 2, c: PARED2 }] } }
  assert.deepEqual(esquinasEn(capa, -1), PARED, 'antes del primero, el primero')
  assert.deepEqual(esquinasEn(capa, 5), PARED2, 'después del último, el último')
  const medio = esquinasEn(capa, 1)
  cerca(medio[1][0], (0.75 + 0.9) / 2, 1e-9, 'a la mitad, la mitad')
  assert.equal(esquinasEn({}, 1), null)
  const corrida = correrEsquinas(capa.esquinas, 1)
  assert.equal(corrida.puntos[0].f, 0)
  cerca(corrida.puntos[0].c[1][0], medio[1][0], 1e-9, 'al cortar, empieza donde estaba')
  assert.equal(corrida.puntos[1].f, 1, 'el resto se corre')
  const medios = { principal: 4, m1: 5 }
  const tl = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 4 }], textos: [], capas: [{ id: 'k1', fuente: 'm1', inicio: 0, duracion: 3, x: 0.5, y: 0.5, ancho: 0.3, esquinas: capa.esquinas }] }, 4, medios)
  assert.equal(tl.capas[0].esquinas.puntos.length, 2, 'la timeline las guarda')
  assert.equal(cambiarCapa(tl, 'k1', { esquinas: undefined }, medios).capas[0].esquinas, undefined, 'y se quitan')
})

await ok('la escena le pasa al motor la matriz: de cada píxel del cuadro al punto de la imagen', () => {
  const tl = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 4 }], textos: [], capas: [{ id: 'k1', fuente: 'm1', inicio: 0, duracion: 3, x: 0.5, y: 0.5, ancho: 0.3, giro: 30, esquinas: { puntos: [{ f: 0, c: PARED }] } }] }, 4, { principal: 4, m1: 5 })
  const e = escenaEn(tl, 1, { ancho: 640, alto: 360, formato: 'original', medidas: { principal: { w: 640, h: 360 }, m1: { w: 200, h: 100 } }, capas: { duraciones: { principal: 4, m1: 0 } } })
  assert.equal(e.capas.length, 1)
  const m = e.capas[0].homografia
  assert.ok(m, 'lleva matriz')
  assert.equal(e.capas[0].giro, 0, 'el giro no cuenta')
  const uv = esquinasRect(1, 1)
  PARED.forEach(([x, y], i) => {
    const [u, v] = aplicarHomografia(m, x * 640, y * 360)
    cerca(u, uv[i][0], 1e-6, `esquina ${i} u`)
    cerca(v, uv[i][1], 1e-6, `esquina ${i} v`)
  })
})

// FFmpeg contra la cuenta: la imagen (con detalle suave) deformada hasta un cuadrilátero que se mueve.
const W = 320
const H = 180
const fps = 10
const cw = 200
const chh = 120
const capaPng = join(dir, 'capa.png')
{
  const r = spawnSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=gray:s=${cw}x${chh},format=rgb24,geq=r='60+X*170/W':g='60+Y*170/H':b='145+80*sin(X/15)'`, '-frames:v', '1', capaPng], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}
await ok('FFmpeg (perspective) pone la imagen donde la cuenta, cuadro a cuadro, con las esquinas moviéndose', () => {
  const cap = spawnSync(ffmpeg, ['-v', 'error', '-i', capaPng, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 24 }).stdout
  const capa = { esquinas: { puntos: [{ f: 0, c: PARED }, { f: 1, c: PARED2 }] } }
  const pg = perspectivaCapa(capa, W, H, chh / cw, fps)
  const grafo = `color=black:s=${W}x${H}:r=${fps}:d=1,format=rgba[f];[0]format=rgba,scale=${pg.w}:${pg.h}:flags=bicubic,pad=w=iw+${2 * pg.borde}:h=ih+${2 * pg.borde}:x=${pg.borde}:y=${pg.borde}:color=black@0,scale=${W}:${H}:flags=bicubic,${pg.filtro},format=rgba[k];[f][k]overlay=0:0:format=auto,format=gray`
  const r = spawnSync(ffmpeg, ['-v', 'error', '-loop', '1', '-framerate', String(fps), '-t', '1', '-i', capaPng, '-filter_complex', grafo, '-frames:v', String(fps), '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 })
  assert.equal(r.status, 0, String(r.stderr))
  const out = r.stdout
  const n = W * H
  assert.equal(out.length / n, fps, 'los cuadros')
  const muestra = (u, v) => {
    const x = u * cw - 0.5
    const y = v * chh - 0.5
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const fx = x - x0
    const fy = y - y0
    const g = (xx, yy) => cap[Math.min(chh - 1, Math.max(0, yy)) * cw + Math.min(cw - 1, Math.max(0, xx))]
    return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy
  }
  for (let i = 0; i < fps; i++) {
    const m = homografia(esquinasEn(capa, i / fps).map(([x, y]) => [x * W, y * H]), esquinasRect(1, 1))
    // Por dentro, el mismo dibujo; fuera (a más de un píxel y medio del borde), negro; dentro, nunca negro.
    let mse = 0
    let cuenta = 0
    let malos = 0
    const margenU = 1.5 / cw
    const margenV = 1.5 / chh
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const [u, v] = aplicarHomografia(m, x + 0.5, y + 0.5)
        const p = out[i * n + y * W + x]
        const dentro = u > 0.03 && u < 0.97 && v > 0.03 && v < 0.97
        const fuera = u < -margenU * 2 || u > 1 + margenU * 2 || v < -margenV * 2 || v > 1 + margenV * 2
        if (dentro) {
          const d = p - muestra(u, v)
          mse += d * d
          cuenta++
          if (p < 30) malos++
        } else if (fuera && p > 12) malos++
      }
    const psnr = 10 * Math.log10((255 * 255) / Math.max(mse / cuenta, 1e-9))
    assert.ok(psnr >= 32, `cuadro ${i}: por dentro se parecen ${psnr.toFixed(1)} dB`)
    assert.ok(malos <= n * 0.002, `cuadro ${i}: ${malos} píxeles fuera de su sitio`)
  }
})

const version = spawnSync(ffmpeg, ['-version'], { encoding: 'utf8' }).stdout ?? ''
const mayor = Number(/version n?(\d+)/.exec(version)?.[1] ?? 0)
if (mayor >= 7) {
  await ok('el MP4 entero: la mitad roja y la verde quedan en su parte de la pared mientras se mueve, y fuera se ve el video', async () => {
    mkdirSync(join(dir, 'media'))
    const fondo = join(dir, 'fondo.mp4')
    const ff = (args) => {
      const r = spawnSync(ffmpeg, ['-v', 'error', '-y', ...args], { encoding: 'utf8' })
      assert.equal(r.status, 0, r.stderr)
    }
    ff(['-f', 'lavfi', '-i', 'color=c=blue:s=640x360:d=3:r=30', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '3', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', fondo])
    const logo = join(dir, 'media', 'logo.png')
    ff(['-f', 'lavfi', '-i', 'color=c=red:s=200x100', '-f', 'lavfi', '-i', 'color=c=lime:s=100x100', '-filter_complex', '[0][1]overlay=100:0', '-frames:v', '1', logo])
    const proyecto = { id: 'p', name: 'prueba', source: { path: fondo, width: 640, height: 360, fps: 30, duration: 3 }, brand: { primary: '#ffffff' }, medios: [{ id: 'm1', ruta: logo, tipo: 'imagen', conAudio: false, nombre: 'logo.png', duracion: 0, ancho: 200, alto: 100 }] }
    const tl = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 3 }], textos: [], capas: [{ id: 'k1', fuente: 'm1', inicio: 0.5, duracion: 2.5, x: 0.5, y: 0.5, ancho: 0.2, giro: 40, esquinas: { puntos: [{ f: 0, c: PARED }, { f: 1, c: PARED2 }] } }] }, 3, { principal: 3, m1: 5 })
    const r = await exportarTimeline(proyecto, tl, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas'))
    assert.ok(r.ok, r.error)
    const img = spawnSync(ffmpeg, ['-v', 'error', '-ss', '1', '-i', join(dir, 'salidas', 'timeline-prueba-original.mp4'), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 24 }).stdout
    // En el segundo 1 la capa (que empieza en 0.5) va por la mitad de su recorrido.
    const ida = homografia(esquinasRect(1, 1), esquinasEn(tl.capas[0], 0.5).map(([x, y]) => [x * 640, y * 360]))
    const px = (u, v) => {
      const [x, y] = aplicarHomografia(ida, u, v).map(Math.round)
      const k = (y * 640 + x) * 3
      return [img[k], img[k + 1], img[k + 2]]
    }
    for (const [u, v] of [[0.2, 0.3], [0.25, 0.7], [0.1, 0.5]]) {
      const c = px(u, v)
      assert.ok(c[0] > 150 && c[1] < 90, `rojo en (${u}, ${v}) de la imagen: ${c}`)
    }
    for (const [u, v] of [[0.8, 0.3], [0.75, 0.7], [0.9, 0.5]]) {
      const c = px(u, v)
      assert.ok(c[1] > 150 && c[0] < 90, `verde en (${u}, ${v}) de la imagen: ${c}`)
    }
    for (const [u, v] of [[-0.15, 0.5], [1.15, 0.5], [0.5, -0.2], [0.5, 1.2]]) {
      const c = px(u, v)
      assert.ok(c[2] > 150 && c[0] < 60 && c[1] < 60, `fuera de la pared se ve el video (azul) en (${u}, ${v}): ${c}`)
    }
  })
} else {
  console.log('(sin FFmpeg 7: no exporto el MP4 entero)')
}

console.log('La capa pegada a una superficie sale igual en la cuenta, en el motor y en el MP4.')
