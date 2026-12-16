// Las transiciones propias de la etapa 6c (giro, empujar rápido con estela, onda): la cuenta de referencia
// (muestraPropia, la que copia el motor del monitor) y lo que sale de FFmpeg al exportar dan el mismo cuadro, el motor
// usa los mismos números, la escena las nombra por su id y el MP4 entero sale sin error. Siguen siendo transiciones
// editables de la timeline (no un video).
// npm run prueba:transiciones-propias (hace falta FFmpeg en el PATH; la exportación entera, FFmpeg 7)
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportarTimeline } from '../src/main/exportar.ts'
import { escenaEn, faltanEnTimeline } from '../src/shared/motor/escena.ts'
import { normalizarTimeline, TRANSICIONES } from '../src/shared/timeline.ts'
import { BORROSO, exprOnda, filtrosPropia, GIRO, muestraPropia, ONDA, TRANSICIONES_PROPIAS } from '../src/shared/transiciones.ts'

const ok = async (nombre, f) => {
  await f()
  console.log('bien ', nombre)
}
const ffmpeg = process.env.RECORTE_FFMPEG || 'ffmpeg'
const dir = mkdtempSync(join(tmpdir(), 'recorte-propias-'))

await ok('las siete están en la lista de transiciones como «custom» y la timeline las guarda', () => {
  for (const id of TRANSICIONES_PROPIAS) {
    const tr = TRANSICIONES.find((x) => x.id === id)
    assert.ok(tr, `${id}: está en TRANSICIONES`)
    assert.equal(tr.xfade, 'custom', `${id}: es propia`)
    const tl = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 2 }, { id: 'c2', fuente: 'principal', entrada: 2, salida: 4, fundido: 0.6, transicion: id }], textos: [] }, 4)
    assert.equal(tl.clips[1].transicion, id, `${id}: la timeline la guarda`)
  }
})

await ok('el motor del monitor usa los mismos números y el mismo orden que transiciones.ts', () => {
  const pintor = readFileSync(new URL('../src/shared/motor/pintor.ts', import.meta.url), 'utf8')
  const lista = /const TIPOS_TRANSICION = \[([^\]]*)\]/.exec(pintor)[1].match(/'[^']*'/g).map((s) => s.slice(1, -1))
  assert.equal(lista.indexOf('custom:nube') + 1, 38, 'la nube sigue siendo el tipo 38')
  TRANSICIONES_PROPIAS.forEach((id, i) => assert.equal(lista.indexOf(`custom:${id}`) + 1, 39 + i, `${id}: tipo ${39 + i} en el shader`))
  // pintor.ts se carga solo (sin imports), así que los números van escritos: aquí se comprueba que son los mismos.
  assert.ok(pintor.includes(`1.0 - ${GIRO.encoge} * sin(3.141592654 * q)`), 'giro: lo que encoge')
  assert.ok(pintor.includes(`6.283185307 * suave(0.0, 1.0, q)`) && GIRO.vueltas === 1, 'giro: una vuelta')
  assert.ok(pintor.includes(`clamp((q - ${GIRO.mezcla[0]}) / ${(GIRO.mezcla[1] - GIRO.mezcla[0]).toFixed(1)}, 0.0, 1.0)`), 'giro: cuándo entra el otro')
  assert.ok(pintor.includes(`${ONDA.amplitud} * fw * sin(3.141592654 * q) * sin(6.283185307 * (${ONDA.ondas.toFixed(1)} * float(y) / fh + ${ONDA.avance.toFixed(1)} * q))`), 'onda: amplitud, ondas y avance')
  assert.ok(pintor.includes(`suave(${ONDA.mezcla[0]}, ${ONDA.mezcla[1]}, q)`), 'onda: la mezcla')
  assert.ok(pintor.includes(`${(BORROSO.estela * 4) / 3} * q * (1.0 - q) * fn`) || pintor.includes(`${((BORROSO.estela * 4) / 3).toFixed(2)} * q * (1.0 - q) * fn`), 'empujar rápido: la estela')
  assert.ok(pintor.includes(`for (int k = 0; k < ${BORROSO.muestras}; k++)`) && pintor.includes(`suma / ${BORROSO.muestras.toFixed(1)}`), 'empujar rápido: las muestras')
})

await ok('la escena las nombra por su id (el motor las pinta, no hace falta FFmpeg para el monitor)', () => {
  for (const id of TRANSICIONES_PROPIAS) {
    const tl = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 2 }, { id: 'c2', fuente: 'principal', entrada: 2, salida: 4, fundido: 0.6, transicion: id }], textos: [] }, 4)
    assert.deepEqual(faltanEnTimeline(tl), [], `${id}: el motor la sabe pintar`)
    const e = escenaEn(tl, 2.3, { ancho: 320, alto: 180, medidas: { principal: { w: 320, h: 180 } } })
    assert.equal(e.transicion?.tipo, `custom:${id}`, `${id}: su nombre en la escena`)
  }
})

// Un cuadro de prueba con detalle y otro distinto, por cada propia: lo que sale de FFmpeg contra muestraPropia.
const W = 160
const H = 90
const fps = 10
const d = 1
const A = join(dir, 'a.png')
const B = join(dir, 'b.png')
for (const [png, fuente] of [[A, `testsrc2=s=${W}x${H}`], [B, `smptehdbars=s=${W}x${H}`]]) {
  const r = spawnSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', fuente, '-frames:v', '1', png], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}
const luma = (png) => spawnSync(ffmpeg, ['-v', 'error', '-i', png, '-vf', 'format=yuv420p,format=gray', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 24 }).stdout
const LA = luma(A)
const LB = luma(B)
// El giro de FFmpeg (rotate) cuenta con senos de punto fijo, así que se parece algo menos (con FFmpeg 9.1, unos 22 dB
// en el peor cuadro).
const minimo = { onda: 45 }
const fallos = []
for (const id of TRANSICIONES_PROPIAS) {
  await ok(`${id}: FFmpeg da el mismo cuadro que la cuenta del monitor`, () => {
    const entradas = ['-loop', '1', '-framerate', String(fps), '-t', String(d), '-i', A, '-loop', '1', '-framerate', String(fps), '-t', String(d), '-i', B]
    const grafo =
      id === 'onda'
        ? `[0]format=yuv420p[a];[1]format=yuv420p[b];[a][b]xfade=transition=custom:duration=${d}:offset=0:expr='${exprOnda()}',format=gray[s]`
        : `[0]format=yuv420p[a];[1]format=yuv420p[b];${filtrosPropia(id, '[a]', '[b]', '[o]', d, W, H, '0').join(';')};[o]format=gray[s]`
    const r = spawnSync(ffmpeg, ['-v', 'error', ...entradas, '-filter_complex', grafo, '-map', '[s]', '-frames:v', String(fps * d), '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 })
    assert.equal(r.status, 0, String(r.stderr))
    const n = W * H
    const cuadros = r.stdout.length / n
    assert.equal(cuadros, fps * d, 'los cuadros de la transición')
    const piso = id.startsWith('giro') ? 21 : (minimo[id] ?? 48)
    const notas = []
    for (let i = 0; i < cuadros; i++) {
      const q = i / (fps * d)
      let mse = 0
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const ref = muestraPropia(id, q, x, y, W, H, (c, xx, yy) => (c ? LB : LA)[yy * W + xx], 16)
          const e = r.stdout[i * n + y * W + x] - ref
          mse += e * e
        }
      const psnr = 10 * Math.log10((255 * 255) / Math.max(mse / n, 1e-9))
      notas.push(psnr.toFixed(1))
      if (psnr < piso) fallos.push(`${id}: en q=${q.toFixed(1)} se parecen ${psnr.toFixed(1)} dB (mínimo ${piso})`)
    }
    console.log(`      ${id}: ${notas.join(' ')} dB`)
  })
}
assert.deepEqual(fallos, [], 'FFmpeg y la cuenta del monitor no dan lo mismo')

const version = spawnSync(ffmpeg, ['-version'], { encoding: 'utf8' }).stdout ?? ''
const mayor = Number(/version n?(\d+)/.exec(version)?.[1] ?? 0)
if (mayor >= 7) {
  await ok('el MP4 entero con un giro y un empujar rápido sale sin error y dura lo que dice la timeline', async () => {
    const fuente = join(dir, 'fuente.mp4')
    const r0 = spawnSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:d=6:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', fuente], { encoding: 'utf8' })
    assert.equal(r0.status, 0, r0.stderr)
    const proyecto = { id: 'p', name: 'prueba', source: { path: fuente, width: 640, height: 360, fps: 30, duration: 6 }, brand: { primary: '#ffffff' }, medios: [] }
    const tl = normalizarTimeline(
      {
        clips: [
          { id: 'c1', fuente: 'principal', entrada: 0, salida: 2 },
          { id: 'c2', fuente: 'principal', entrada: 2, salida: 4, fundido: 0.6, transicion: 'giro-derecha' },
          { id: 'c3', fuente: 'principal', entrada: 4, salida: 6, fundido: 0.5, transicion: 'borroso-arriba' }
        ],
        textos: []
      },
      6
    )
    const r = await exportarTimeline(proyecto, tl, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas'))
    assert.ok(r.ok, r.error)
    const mp4 = join(dir, 'salidas', 'timeline-prueba-original.mp4')
    // Los cuadros que tiene el video (6 s a 30 cuadros por segundo).
    const salida = spawnSync(ffmpeg, ['-hide_banner', '-i', mp4, '-map', '0:v', '-f', 'null', '-'], { encoding: 'utf8' }).stderr
    const cuadros = Number([...salida.matchAll(/frame=\s*(\d+)/g)].pop()?.[1])
    assert.ok(Math.abs(cuadros - 180) <= 3, `tiene ${cuadros} cuadros`)
  })
  // En el MP4 entero: antes de la transición, lo mismo que con un fundido; durante, la cuenta del monitor con el
  // último cuadro del que sale (quieto) y el que entra, cuadro a cuadro (así se ve si FFmpeg la pone donde toca).
  await ok('en el MP4 entero cada propia empieza donde toca y va cuadro a cuadro como la cuenta', async () => {
    const fuente = join(dir, 'fuente.mp4')
    const W2 = 320
    const H2 = 180
    const proyecto = { id: 'p', name: 'prueba', source: { path: fuente, width: 640, height: 360, fps: 30, duration: 6 }, brand: { primary: '#ffffff' }, medios: [] }
    const exportar = async (transicion) => {
      const tl = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 1.5 }, { id: 'c2', fuente: 'principal', entrada: 3, salida: 5, fundido: 0.8, transicion }], textos: [] }, 6)
      const salidas = join(dir, `mp4-${transicion}`)
      const r = await exportarTimeline(proyecto, tl, dir, { formato: 'original', subtitulos: false, calidad: 'alta' }, () => {}, salidas)
      assert.ok(r.ok, r.error)
      const v = spawnSync(ffmpeg, ['-v', 'error', '-i', join(salidas, 'timeline-prueba-original.mp4'), '-vf', `scale=${W2}:${H2},format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 28 }).stdout
      return (k) => v.subarray(k * W2 * H2, (k + 1) * W2 * H2)
    }
    const fuenteGris = spawnSync(ffmpeg, ['-v', 'error', '-i', fuente, '-vf', `scale=${W2}:${H2},format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 28 }).stdout
    const deFuente = (k) => fuenteGris.subarray(k * W2 * H2, (k + 1) * W2 * H2)
    const parecido = (a, b) => {
      let mse = 0
      for (let i = 0; i < a.length; i++) mse += (a[i] - b[i]) ** 2
      return 10 * Math.log10((255 * 255) / Math.max(mse / a.length, 1e-9))
    }
    const fundido = await exportar('fundido')
    const malos = []
    for (const id of TRANSICIONES_PROPIAS) {
      const mp4 = await exportar(id)
      const antes = [30, 40, 44].map((k) => parecido(mp4(k), fundido(k)))
      // Durante: q = (t − 1.5) / 0.8; el que sale, quieto en su último cuadro (el 44); el que entra, desde el segundo 3.
      const durante = [48, 54, 60, 66].map((k) => {
        const q = (k / 30 - 1.5) / 0.8
        const A = deFuente(44)
        const B = deFuente(90 + (k - 45))
        const ref = new Uint8Array(W2 * H2)
        for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) ref[y * W2 + x] = muestraPropia(id, q, x, y, W2, H2, (c, xx, yy) => (c ? B : A)[yy * W2 + xx], 16)
        return parecido(mp4(k), ref)
      })
      console.log(`      ${id}: antes ${antes.map((d) => d.toFixed(1)).join(' ')}, durante ${durante.map((d) => d.toFixed(1)).join(' ')} dB`)
      if (Math.min(...antes) < 35) malos.push(`${id}: antes de la transición no sale lo mismo (${antes.map((d) => d.toFixed(1)).join(' ')} dB)`)
      if (Math.min(...durante) < (id.startsWith('giro') ? 21 : 30)) malos.push(`${id}: durante la transición no sale como la cuenta (${durante.map((d) => d.toFixed(1)).join(' ')} dB)`)
    }
    assert.deepEqual(malos, [])
  })
} else {
  console.log('(sin FFmpeg 7: no exporto el MP4 entero)')
}

console.log('Las transiciones propias salen igual en el monitor y en el MP4.')
