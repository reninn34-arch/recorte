// El motor (fase 2) frente al MP4 de hoy: para cada caso (color, zoom, cámara, llenar, encuadre, Transformar,
// desenfoque, fundido…) se exporta la timeline con FFmpeg como siempre y se pinta el mismo cuadro con el motor
// (src/shared/motor: escena.ts calcula qué se ve y pintor.ts lo pinta con WebGL2 en Chromium). Los dos cuadros tienen
// que ser casi iguales (PSNR alto: lo que cambia es el redondeo, no lo que se ve).
// npm run prueba:motor
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportarTimeline } from '../src/main/exportar.ts'
import { normalizarTimeline } from '../src/shared/timeline.ts'
import { escenaEn } from '../src/shared/motor/escena.ts'

/** El parecido mínimo (dB) entre el cuadro del motor y el del MP4. 30 dB ya no se distingue a simple vista. */
const MINIMO = 30

const dir = mkdtempSync(join(tmpdir(), 'recorte-motor-'))
const ff = (args) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}
mkdirSync(join(dir, 'media'))
// Los videos de prueba van etiquetados en BT.709 (como casi todo lo que se graba hoy): sin etiqueta, cada versión de
// FFmpeg supone una cosa distinta al exportar y la prueba mediría eso, no el motor.
const fondo = join(dir, 'fondo.mp4')
ff(['-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=6', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', fondo])
const foto = join(dir, 'media', 'foto.png')
ff(['-f', 'lavfi', '-i', 'testsrc2=s=400x500:r=1', '-frames:v', '1', foto])
const cuatroTercios = join(dir, 'media', 'cuatro.mp4')
ff(['-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=30:d=4', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', cuatroTercios])

const W = 640
const H = 360
const proyecto = {
  id: 'p',
  name: 'motor',
  source: { path: fondo, width: W, height: H, fps: 30, duration: 6 },
  brand: { primary: '#ffffff' },
  medios: [
    { id: 'foto', ruta: foto, tipo: 'imagen', conAudio: false, nombre: 'foto.png', duracion: 0 },
    { id: 'cuatro', ruta: cuatroTercios, tipo: 'video', conAudio: false, nombre: 'cuatro.mp4', duracion: 4 }
  ]
}
const rutas = { principal: fondo, foto, cuatro: cuatroTercios }
const medidas = { principal: { w: 640, h: 360 }, foto: { w: 400, h: 500 }, cuatro: { w: 320, h: 240 } }

const clip = (extra = {}) => ({ id: 'c1', fuente: 'principal', entrada: 0.5, salida: 2.5, mudo: true, ...extra })
const CASOS = [
  { nombre: 'sin nada', clips: [clip()] },
  { nombre: 'brillo, contraste y saturación', clips: [clip({ ajustes: { brillo: 0.08, contraste: 1.3, saturacion: 0.5 } })] },
  { nombre: 'sepia y tono', clips: [clip({ ajustes: { sepia: 0.6, tono: 40 } })] },
  { nombre: 'negativo', clips: [clip({ ajustes: { invertir: 1 } })] },
  { nombre: 'color tipo Lumetri', clips: [clip({ ajustes: { exposicion: 0.4, temperatura: 0.5, sombras: 0.3 } })] },
  { nombre: 'curvas a mano', clips: [clip({ curvas: { rgb: [[0.3, 0.2], [0.7, 0.85]], b: [[0.5, 0.6]] } })] },
  { nombre: 'zoom hacia una esquina', clips: [clip({ ajustes: { zoom: 1.6, cx: 0.25, cy: 0.75 } })] },
  { nombre: 'acercar', clips: [clip({ ajustes: { acercar: 0.4 } })] },
  { nombre: 'paneo', clips: [clip({ ajustes: { zoom: 1.4, panx: 0.4, pany: -0.2 } })] },
  { nombre: 'cámara en mano', clips: [clip({ ajustes: { temblor: 0.8 } })] },
  { nombre: 'foto vertical encajada', clips: [{ id: 'c1', fuente: 'foto', entrada: 0, salida: 2 }] },
  { nombre: 'foto vertical llenando el cuadro', clips: [{ id: 'c1', fuente: 'foto', entrada: 0, salida: 2, llenar: true, ajustes: { cy: 0.3 } }] },
  { nombre: 'video 4:3 encajado', clips: [{ id: 'c1', fuente: 'cuatro', entrada: 0.3, salida: 2.3, mudo: true }] },
  {
    nombre: 'Transformar',
    clips: [clip({ ajustes: { escala: 0.6, giro: 15, posx: 0.12, posy: -0.06, recorteIzq: 0.1, recorteAba: 0.15 } })],
    // Girado, todos los bordes quedan en diagonal y cada versión de FFmpeg los suaviza un poco distinto (rotate y
    // swscale): la diferencia está solo en esas líneas de un píxel, no en el sitio ni en el color.
    minimo: 28
  },
  { nombre: 'desenfoque', clips: [clip({ ajustes: { desenfoque: 0.3 } })] },
  {
    nombre: 'fundido entre clips',
    clips: [clip({ salida: 1.5 }), { id: 'c2', fuente: 'foto', entrada: 0, salida: 2, fundido: 0.8, ajustes: { saturacion: 0.3 } }],
    tiempos: [1.4, 1.5]
  }
]

// El pintor, sin tipos, para la página (es un módulo de un solo archivo: solo importa tipos).
const pintor = stripTypeScriptTypes(readFileSync(new URL('../src/shared/motor/pintor.ts', import.meta.url), 'utf8')).replace(/^import\s.*$/m, '')
const { chromium } = await import('playwright-core')
const opciones = { headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }
const local = ['/opt/pw-browsers/chromium', process.env.CHROMIUM].filter((x) => x && existsSync(x))
const nav = await chromium
  .launch({ ...opciones, ...(local.length ? { executablePath: local[0] } : { channel: 'chrome' }) })
  .catch(() => chromium.launch({ ...opciones, channel: 'chrome' }))
const pagina = await nav.newPage()
await pagina.setContent('<canvas id="c"></canvas>')
await pagina.addScriptTag({ type: 'module', content: `${pintor}\nwindow.Pintor = Pintor` })
await pagina.waitForFunction(() => 'Pintor' in window)

/** Un cuadro de un archivo en el segundo `t` como PNG en base64 (los videos, leídos en BT.709). */
function cuadro(ruta, t) {
  if (/\.png$/i.test(ruta)) return readFileSync(ruta).toString('base64')
  const r = spawnSync('ffmpeg', [
    '-v', 'error', '-ss', Math.max(0, t - 0.001).toFixed(4), '-i', ruta, '-frames:v', '1',
    '-vf', 'scale=in_color_matrix=bt709:in_range=tv',
    '-f', 'image2pipe', '-c:v', 'png', '-'
  ])
  assert.equal(r.status, 0, String(r.stderr))
  return r.stdout.toString('base64')
}
/** Lo parecidos que son dos PNG (PSNR en dB, sobre la imagen a la mitad para no medir el submuestreo del color). */
function psnr(a, b) {
  const pa = join(dir, 'a.png')
  const pb = join(dir, 'b.png')
  writeFileSync(pa, Buffer.from(a, 'base64'))
  writeFileSync(pb, Buffer.from(b, 'base64'))
  const r = spawnSync('ffmpeg', ['-v', 'info', '-i', pa, '-i', pb, '-lavfi', '[0]scale=iw/2:-1[x];[1]scale=iw/2:-1[y];[x][y]psnr', '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /average:([\d.]+|inf)/.exec(r.stderr)
  return m?.[1] === 'inf' ? 99 : Number(m?.[1] ?? 0)
}

let mal = 0
for (const caso of CASOS) {
  const tl = normalizarTimeline({ clips: caso.clips }, 6, { foto: 5, cuatro: 4 })
  const salidas = join(dir, 'salidas')
  rmSync(salidas, { recursive: true, force: true })
  const r = await exportarTimeline(proyecto, tl, dir, { formato: 'original', subtitulos: false }, () => {}, salidas)
  assert.equal(r.ok, true, `${caso.nombre}: ${r.error}`)
  const mp4 = join(salidas, 'timeline-motor-original.mp4')
  const notas = []
  for (const t of caso.tiempos ?? [0.4, 1.3]) {
    const escena = escenaEn(tl, t, { ancho: W, alto: H, formato: 'original', medidas, fps: 30 })
    assert.deepEqual(escena.faltan, [], `${caso.nombre}: el motor dice que le falta ${escena.faltan.join(', ')}`)
    const imagenes = Object.fromEntries(escena.pinturas.map((p) => [`${p.fuente}@${p.tFuente}`, cuadro(rutas[p.fuente], p.tFuente)]))
    const pintado = await pagina.evaluate(
      async ({ escena, imagenes }) => {
        const bitmaps = {}
        for (const [k, b64] of Object.entries(imagenes)) bitmaps[k] = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob())
        const canvas = document.getElementById('c')
        window.pintor ??= new window.Pintor(canvas)
        window.pintor.pintar(escena, (f, t) => bitmaps[`${f}@${t}`] ?? null)
        return canvas.toDataURL('image/png').split(',')[1]
      },
      { escena, imagenes }
    )
    const db = psnr(pintado, cuadro(mp4, t))
    notas.push(`${t.toFixed(2)} s: ${db.toFixed(1)} dB`)
    if (db < (caso.minimo ?? MINIMO)) {
      mal++
      writeFileSync(join(tmpdir(), `motor-${caso.nombre.replace(/\W+/g, '-')}-${t}-motor.png`), Buffer.from(pintado, 'base64'))
      writeFileSync(join(tmpdir(), `motor-${caso.nombre.replace(/\W+/g, '-')}-${t}-mp4.png`), Buffer.from(cuadro(mp4, t), 'base64'))
    }
  }
  console.log(`${notas.every((n) => Number(/([\d.]+) dB/.exec(n)[1]) >= (caso.minimo ?? MINIMO)) ? '✓' : '✗'} ${caso.nombre}: ${notas.join(', ')}`)
}
await nav.close()
rmSync(dir, { recursive: true, force: true })
assert.equal(mal, 0, `${mal} cuadros del motor no salen como el MP4 (quedaron en ${tmpdir()}/motor-*.png)`)
console.log('prueba motor: el motor pinta igual que el MP4')
