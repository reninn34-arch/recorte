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
import { fileURLToPath, pathToFileURL } from 'node:url'
import { exportarTimeline } from '../src/main/exportar.ts'
import { usarPintorMotor } from '../src/main/motor/videoMotor.ts'
import { usarFotografoTextos } from '../src/main/motor/textosMotor.ts'
import { createServer } from 'node:http'
import { normalizarTimeline } from '../src/shared/timeline.ts'
import { escenaEn } from '../src/shared/motor/escena.ts'
import { escribirCube, leerCube } from '../src/shared/lut.ts'

/** El parecido mínimo (dB) entre el cuadro del motor y el del MP4. 30 dB ya no se distingue a simple vista. */
const MINIMO = 30

/** Para ir más rápido en varios procesos: PARTE=1/4 corre uno de cada cuatro casos (sin PARTE, todos). */
const [parte, partes] = (process.env.PARTE ?? '1/1').split('/').map(Number)
const deEstaParte = (casos) => casos.filter((_, i) => i % partes === parte - 1)

const dir = mkdtempSync(join(tmpdir(), 'recorte-motor-'))
const ff = (args) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}
mkdirSync(join(dir, 'media'))
// Los videos de prueba van etiquetados en BT.709 (como casi todo lo que se graba hoy): sin etiqueta, cada versión de
// FFmpeg supone una cosa distinta al exportar y la prueba mediría eso, no el motor.
const fondo = join(dir, 'fondo.mp4')
ff(['-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=6', '-f', 'lavfi', '-i', 'sine=f=440:d=6', '-c:a', 'aac', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', fondo])
const foto = join(dir, 'media', 'foto.png')
ff(['-f', 'lavfi', '-i', 'testsrc2=s=400x500:r=1', '-frames:v', '1', foto])
const cuatroTercios = join(dir, 'media', 'cuatro.mp4')
ff(['-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=30:d=4', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', cuatroTercios])
// Para las capas: un logo con transparencia y una pieza animada en WebM con transparencia (como las de HyperFrames).
const logo = join(dir, 'media', 'logo.png')
ff(['-f', 'lavfi', '-i', 'testsrc2=s=240x160:r=1', '-frames:v', '1', '-vf', 'format=rgba,geq=r=r(X\\,Y):g=g(X\\,Y):b=b(X\\,Y):a=if(lt(hypot(X-W/2\\,Y-H/2)\\,70)\\,255\\,90)', logo])
const pieza = join(dir, 'media', 'pieza.webm')
ff(['-f', 'lavfi', '-i', 'testsrc2=s=200x200:r=30:d=1.5', '-vf', 'format=yuva420p,geq=lum=lum(X\\,Y):cb=cb(X\\,Y):cr=cr(X\\,Y):a=if(lt(abs(X-100)+abs(Y-100)\\,90)\\,255\\,0)', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '4M', pieza])
// Un LUT de «look» (17³, como muchos packs): cálido, con las sombras hacia el azul y el verde apagado.
mkdirSync(join(dir, 'media', 'luts'))
{
  const n = 17
  const datos = new Float32Array(n * n * n * 3)
  for (let b = 0, i = 0; b < n; b++)
    for (let g = 0; g < n; g++)
      for (let r = 0; r < n; r++, i += 3) {
        const [R, G, B] = [r / (n - 1), g / (n - 1), b / (n - 1)]
        const l = 0.3 * R + 0.5 * G + 0.2 * B
        datos[i] = Math.min(1, R * 1.1 + 0.03)
        datos[i + 1] = Math.min(1, G * 0.85 + l * 0.1)
        datos[i + 2] = Math.min(1, B * 0.8 + (1 - l) * 0.12)
      }
  writeFileSync(join(dir, 'media', 'luts', 'look.cube'), escribirCube({ tamano: n, datos }))
}
const LUT = { archivo: 'media/luts/look.cube', nombre: 'look', intensidad: 0.7 }
const lutsPrueba = { [LUT.archivo]: leerCube(readFileSync(join(dir, LUT.archivo), 'utf8')) }

const W = 640
const H = 360
const proyecto = {
  id: 'p',
  name: 'motor',
  source: { path: fondo, width: W, height: H, fps: 30, duration: 6 },
  brand: { primary: '#ffffff' },
  medios: [
    { id: 'foto', ruta: foto, tipo: 'imagen', conAudio: false, nombre: 'foto.png', duracion: 0, ancho: 400, alto: 500 },
    { id: 'cuatro', ruta: cuatroTercios, tipo: 'video', conAudio: false, nombre: 'cuatro.mp4', duracion: 4, ancho: 320, alto: 240 },
    { id: 'logo', ruta: logo, tipo: 'imagen', conAudio: false, nombre: 'logo.png', duracion: 0, ancho: 240, alto: 160 },
    { id: 'pieza', ruta: pieza, tipo: 'video', conAudio: false, nombre: 'pieza.webm', duracion: 1.5, ancho: 200, alto: 200 }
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
  { nombre: 'separación RGB', clips: [clip({ ajustes: { rgb: 0.7 } })] },
  { nombre: 'separación RGB con cámara que se acerca', clips: [clip({ ajustes: { rgb: 0.5, zoom: 1.3, acercar: 0.1, cx: 0.3 } })] },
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
  { nombre: 'color por zonas', clips: [clip({ ajustes: { zonaMatiz: 120, zonaAncho: 40, zonaSuave: 0.5, zonaGiro: 60, zonaSat: 0.4, zonaLuz: -0.2 } })] },
  {
    nombre: 'zonas tapadas (difuminada y en negro)',
    clips: [clip({ ajustes: { brillo: 0.05 }, zonas: [{ x: 0.3, y: 0.4, ancho: 0.25, alto: 0.3, modo: 'desenfoque', fuerza: 0.6 }, { x: 0.75, y: 0.7, ancho: 0.15, alto: 0.12, modo: 'negro', fuerza: 0.5 }] })]
  },
  {
    nombre: 'zonas de borde suave (difuminada que sigue algo y en negro)',
    clips: [clip({ zonas: [{ x: 0.3, y: 0.4, ancho: 0.3, alto: 0.4, modo: 'desenfoque', fuerza: 0.6, suave: 0.7, recorrido: [{ f: 0.5, x: 0.3, y: 0.4 }, { f: 2.5, x: 0.5, y: 0.5 }] }, { x: 0.8, y: 0.7, ancho: 0.2, alto: 0.2, modo: 'negro', fuerza: 0.5, suave: 0.4 }] })]
  },
  {
    nombre: 'zona que sigue algo, con zoom',
    clips: [clip({ ajustes: { zoom: 1.25 }, zonas: [{ x: 0.5, y: 0.5, ancho: 0.2, alto: 0.25, modo: 'desenfoque', fuerza: 1, recorrido: [{ f: 0.5, x: 0.3, y: 0.4 }, { f: 2.5, x: 0.7, y: 0.6 }] }] })]
  },
  { nombre: 'LUT al 70 % y color', clips: [clip({ lut: LUT, ajustes: { saturacion: 1.2, zoom: 1.25 } })] },
  {
    nombre: 'fundido entre clips',
    clips: [clip({ salida: 1.5 }), { id: 'c2', fuente: 'foto', entrada: 0, salida: 2, fundido: 0.8, ajustes: { saturacion: 0.3 } }],
    tiempos: [1.4, 1.5]
  },
  // Entrega 11: las transiciones de xfade, pintadas por el motor (una de cada forma de hacerlas).
  ...[
    'a-negro', 'gris', 'desenfoque', 'nube', 'mosaico-azul', 'barrido-izquierda', 'barrido-abajo', 'tapar-derecha', 'destapar-arriba', 'cortina-izquierda',
    'suave-abajo', 'reloj', 'circulo', 'circulo-cierra', 'abrir-vertical', 'cerrar-horizontal', 'iris-negro', 'cuadro-negro', 'zoom',
    'aplastar-vertical', 'aplastar-horizontal',
    // Etapa 6c: las propias hechas con filtros (giro, empujar rápido) y con expresión (onda).
    'giro-derecha', 'giro-izquierda', 'onda', 'borroso-izquierda', 'borroso-derecha', 'borroso-arriba', 'borroso-abajo'
  ].map((transicion) => ({
    nombre: `transición «${transicion}»`,
    clips: [clip({ salida: 1.5 }), { id: 'c2', fuente: 'cuatro', entrada: 0.2, salida: 2, fundido: 0.8, transicion, mudo: true }],
    // En cuadros justos (38 y 47 a 30 por segundo): una transición que se mueve cambia mucho de un cuadro a otro.
    // (En «zoom», de la mitad al final el que sale es solo su píxel del centro: se mira la primera mitad.)
    tiempos: transicion === 'mosaico-azul' ? [34/30, 38/30, 43/30, 47/30, 52/30] : transicion === 'zoom' ? [34 / 30, 38 / 30] : [38 / 30, 47 / 30],
    // El giro pasa por rotate, que calcula el seno a su manera (int_sin): los bordes finos quedan medio píxel corridos.
    ...(transicion.startsWith('giro') ? { minimo: 25 } : {})
  }))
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
for (const caso of deEstaParte(CASOS)) {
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
    const luts = Object.fromEntries(Object.entries(lutsPrueba).map(([k, l]) => [k, { tamano: l.tamano, datos: [...l.datos] }]))
    const pintado = await pagina.evaluate(
      async ({ escena, imagenes, luts }) => {
        const bitmaps = {}
        for (const [k, b64] of Object.entries(imagenes)) bitmaps[k] = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob())
        const canvas = document.getElementById('c')
        window.pintor ??= new window.Pintor(canvas)
        window.pintor.pintar(escena, (f, t) => bitmaps[`${f}@${t}`] ?? null, (a) => luts[a] ?? null)
        return canvas.toDataURL('image/png').split(',')[1]
      },
      { escena, imagenes, luts }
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
assert.equal(mal, 0, `${mal} cuadros del motor no salen como el MP4 (quedaron en ${tmpdir()}/motor-*.png)`)
console.log('el motor pinta cada cuadro igual que el MP4 ✓')

// Entrega 2: el MP4 entero con el motor (opciones.motor). En calidad alta: se comparan dos MP4 comprimidos, y el ruido
// de la imagen de prueba, comprimido dos veces, no debe contar como diferencia. Aquí el pintor es la misma página de Chrome; en la app, una
// ventana oculta de Electron (principal/motor.ts). Se compara con el MP4 de siempre: los mismos cuadros, el mismo
// largo y el sonido intacto.
await pagina.evaluate(() => {
  const deB64 = (b) => {
    const s = atob(b)
    const u = new Uint8ClampedArray(s.length)
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i)
    return u
  }
  const aB64 = (u) => {
    let s = ''
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000))
    return btoa(s)
  }
  window.lutsRgba = {}
  // Como la ventana del motor (src/preload/motor.ts): imágenes en crudo (RGBA o YUV) y el cuadro en RGBA o YUV.
  window.pintarRgba = (escena, imagenes, luts, yuv) => {
    Object.assign(window.lutsRgba, luts)
    const crudas = {}
    for (const [k, im] of Object.entries(imagenes)) crudas[k] = { ancho: im.ancho, alto: im.alto, formato: im.formato, fija: im.fija, datos: new Uint8Array(deB64(im.b64).buffer) }
    window.pintorRgba ??= new window.Pintor(new OffscreenCanvas(escena.ancho, escena.alto))
    return aB64(window.pintorRgba.pintarCrudas(escena, crudas, (a) => window.lutsRgba[a] ?? null, yuv))
  }
})
const fabricaPrueba = async () => ({
  pintar: async (escena, imagenes, luts = {}, yuv = false) => {
    const enviadas = Object.fromEntries(Object.entries(imagenes).map(([k, im]) => [k, { ancho: im.ancho, alto: im.alto, formato: im.formato, fija: im.fija, b64: Buffer.from(im.datos).toString('base64') }]))
    const lutsJson = Object.fromEntries(Object.entries(luts).map(([k, l]) => [k, { tamano: l.tamano, datos: [...l.datos] }]))
    return new Uint8Array(Buffer.from(await pagina.evaluate(({ escena, enviadas, lutsJson, yuv }) => window.pintarRgba(escena, enviadas, lutsJson, yuv), { escena, enviadas, lutsJson, yuv }), 'base64'))
  },
  cerrar: () => {}
})
usarPintorMotor(fabricaPrueba)
/**
 * Aquí se comparan dos MP4 ya comprimidos (el parecido de cada efecto ya lo midió la primera parte, a 30 dB): con el
 * FFmpeg de GitHub (9.1), el acercamiento del camino de siempre cambia un poco de una versión a otra y queda en 29-30.
 */
const MINIMO_MP4 = 28
const ffprobe = (ruta, ...q) => spawnSync('ffprobe', ['-v', 'error', ...q, '-of', 'default=nw=1:nk=1', ruta], { encoding: 'utf8' }).stdout.trim()
const ENTEROS = [
  // Zoom 1.25: el recorte encaja justo. Con uno que deja una medida impar (1.3: 359 líneas), el camino de siempre deja la
  // última línea casi negra (FFmpeg en 4:2:0) y el motor no copia ese defecto.
  { nombre: 'con sonido, zoom y color', clips: [clip({ mudo: false, ajustes: { zoom: 1.25, brillo: 0.05, saturacion: 1.3 } })] },
  { nombre: 'un clip con LUT y otro sin', clips: [clip({ salida: 1.5, lut: LUT }), { id: 'c2', fuente: 'cuatro', entrada: 0.2, salida: 1.4, mudo: true }] },
  // Una transición que no es un fundido (antes, con ella todo el video iba por FFmpeg).
  { nombre: 'círculo que abre a un video 4:3', clips: [clip({ salida: 1.5 }), { id: 'c2', fuente: 'cuatro', entrada: 0.2, salida: 2, fundido: 1, transicion: 'circulo', mudo: true }] },
  {
    nombre: 'fundido a una foto, cámara y rótulo encima',
    clips: [clip({ salida: 1.5, ajustes: { acercar: 0.3 } }), { id: 'c2', fuente: 'foto', entrada: 0, salida: 1.5, fundido: 0.5 }],
    textos: [{ id: 't1', texto: 'Hola', inicio: 0.2, duracion: 2, estilo: 'titulo' }]
  }
]
for (const caso of deEstaParte(ENTEROS)) {
  const tl = normalizarTimeline({ clips: caso.clips, textos: caso.textos ?? [] }, 6, { foto: 5, cuatro: 4 })
  const hechos = {}
  for (const motor of [false, true]) {
    const salidas = join(dir, motor ? 'con-motor' : 'sin-motor')
    rmSync(salidas, { recursive: true, force: true })
    const r = await exportarTimeline(proyecto, tl, dir, { formato: 'original', subtitulos: false, calidad: 'alta', motor }, () => {}, salidas)
    assert.equal(r.ok, true, `${caso.nombre}: ${r.error}`)
    assert.equal(Boolean(r.conMotor), motor, `${caso.nombre}: ${motor ? 'no lo pintó el motor' : 'lo pintó el motor sin pedirlo'}`)
    hechos[motor ? 'motor' : 'ffmpeg'] = r.output
  }
  const cuadros = (ruta) => ffprobe(ruta, '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames')
  assert.equal(cuadros(hechos.motor), cuadros(hechos.ffmpeg), `${caso.nombre}: el MP4 del motor no tiene los mismos cuadros`)
  const audio = (ruta) => ffprobe(ruta, '-select_streams', 'a', '-show_entries', 'stream=codec_name')
  assert.equal(audio(hechos.motor), audio(hechos.ffmpeg), `${caso.nombre}: el sonido no sale igual`)
  const notas = []
  for (const t of [0.2, 0.9, 1.6, 2.6].filter((x) => x < Number(ffprobe(hechos.ffmpeg, '-show_entries', 'format=duration')) - 0.1)) {
    const db = psnr(cuadro(hechos.motor, t), cuadro(hechos.ffmpeg, t))
    notas.push(`${t.toFixed(1)} s: ${db.toFixed(1)} dB`)
    if (db < MINIMO_MP4) {
      const n = `motor-mp4-${caso.nombre.replace(/\W+/g, '-')}-${t}`
      writeFileSync(join(tmpdir(), `${n}-motor.png`), Buffer.from(cuadro(hechos.motor, t), 'base64'))
      writeFileSync(join(tmpdir(), `${n}-ffmpeg.png`), Buffer.from(cuadro(hechos.ffmpeg, t), 'base64'))
    }
    assert.ok(db >= MINIMO_MP4, `${caso.nombre}, ${t} s: el MP4 del motor no se parece al de siempre (${db.toFixed(1)} dB)`)
  }
  console.log(`✓ MP4 con el motor, ${caso.nombre}: ${notas.join(', ')}`)
}

// Si el motor falla a medio pintar (los cuadros ya van entrando a FFmpeg), se exporta otra vez por el camino de siempre.
{
  let pintados = 0
  usarPintorMotor(async () => {
    const real = await fabricaPrueba()
    return {
      pintar: async (...a) => {
        if (++pintados > 10) throw new Error('falla de prueba')
        return real.pintar(...a)
      },
      cerrar: () => {}
    }
  })
  const tl = normalizarTimeline({ clips: [clip({ mudo: false })] }, 6, { foto: 5, cuatro: 4 })
  const salidas = join(dir, 'motor-falla')
  const r = await exportarTimeline(proyecto, tl, dir, { formato: 'original', subtitulos: false, motor: true }, () => {}, salidas)
  assert.equal(r.ok, true, `con el motor fallando: ${r.error}`)
  assert.ok(!r.conMotor, 'con el motor fallando, dice que lo pintó el motor')
  assert.ok(pintados > 10, 'el motor de prueba no llegó a fallar')
  const largo = Number(ffprobe(r.output, '-show_entries', 'format=duration'))
  assert.ok(Math.abs(largo - 2) < 0.15, `con el motor fallando, el MP4 dura ${largo} s`)
  usarPintorMotor(fabricaPrueba)
  console.log('✓ si el motor falla a medio pintar, el MP4 sale igual por el camino de siempre')
}

// Entrega 3: los rótulos con el motor, pintados por la página textos.html (el mismo componente que el monitor) y no
// por libass. La página es la de la app ya construida: se sirve por http a Chrome, que la fotografía cuadro a cuadro.
// Compilación aislada para no reemplazar out/ mientras se usa el editor.
const bin = fileURLToPath(new URL('../node_modules/electron-vite/bin/electron-vite.js', import.meta.url))
const destinoPrueba = join(dir, 'compilacion')
const construida = spawnSync(process.execPath, [bin, 'build', '--outDir', destinoPrueba], { encoding: 'utf8', windowsHide: true })
assert.equal(construida.status, 0, construida.stderr)
const raizRenderer = pathToFileURL(join(destinoPrueba, 'renderer') + '/')
const servidor = createServer((q, res) => {
  const ruta = new URL(`.${decodeURIComponent(q.url.split('?')[0])}`, raizRenderer)
  if (!existsSync(ruta)) return res.writeHead(404).end()
  const tipo = /\.js$/.test(ruta.pathname) ? 'text/javascript' : /\.css$/.test(ruta.pathname) ? 'text/css' : /\.html$/.test(ruta.pathname) ? 'text/html' : /\.ttf$/.test(ruta.pathname) ? 'font/ttf' : 'application/octet-stream'
  res.writeHead(200, { 'content-type': tipo }).end(readFileSync(ruta))
})
await new Promise((r) => servidor.listen(0, '127.0.0.1', r))
const paginaTextos = await nav.newPage({ viewport: { width: W, height: H } })
await paginaTextos.goto(`http://127.0.0.1:${servidor.address().port}/textos.html`)
await paginaTextos.waitForFunction(() => 'pintarTextos' in window)
/** Lo que pinta la página en un cuadro, como PNG con transparencia. */
async function fotoTextos(d) {
  await paginaTextos.evaluate((d) => window.pintarTextos(d), d)
  return paginaTextos.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: d.ancho, height: d.alto } })
}
usarFotografoTextos(async () => ({
  pintar: async (d) => {
    const png = await fotoTextos(d)
    const r = spawnSync('ffmpeg', ['-v', 'error', '-i', '-', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { input: png, maxBuffer: 64 * 1024 * 1024 })
    assert.equal(r.status, 0, String(r.stderr))
    return new Uint8Array(r.stdout)
  },
  cerrar: () => {}
}))
const TEXTOS = [
  { id: 'trama', inicio: 0.12, duracion: 2.1, texto: 'este\ntexto', x: 0.76, y: 0.3, fuente: 'coiny', fuenteClave: 'normal', animacion: 'trama', salida: 'fundido', durSalida: 0.4, sinCaja: true, contorno: 0, sombra: 0 },
  { id: 'ola', inicio: 0, duracion: 2, texto: 'Una *ola*', x: 0.62, y: 0.58, fuente: 'fina', fuenteClave: 'gruesa',
    animacion: 'ola', alturaOla: -0.8, desenfoqueOla: 0.25, durEntrada: 1.6, colorClave: '#46bcff', sinCaja: true },
  { id: 't1', inicio: 0.2, duracion: 1.5, texto: 'Hola *mundo*', posicion: 'abajo' },
  { id: 't2', inicio: 0, duracion: 2, texto: 'Título', posicion: 'arriba', sinCaja: true, animacion: 'pop', color: '#ffd23f' },
  { id: 't3', inicio: 0.5, duracion: 1, texto: 'Aquí', x: 0.3, y: 0.45, giro: -8, tamano: 1.4, salida: 'encoger' }
]
{
  const tl = normalizarTimeline({ clips: [clip({ salida: 2.5 })], textos: TEXTOS }, 6, { foto: 5, cuatro: 4 })
  const sinTextos = normalizarTimeline({ clips: [clip({ salida: 2.5 })], textos: [] }, 6, { foto: 5, cuatro: 4 })
  const exportar = async (t, motor, nombre) => {
    const salidas = join(dir, nombre)
    const r = await exportarTimeline(proyecto, t, dir, { formato: 'original', subtitulos: false, calidad: 'alta', motor }, () => {}, salidas)
    assert.equal(r.ok, true, `${nombre}: ${r.error}`)
    return r
  }
  const conMotor = await exportar(tl, true, 'textos-motor')
  assert.equal(conMotor.textosConMotor, true, 'los rótulos no los pintó el motor')
  const fondoSolo = await exportar(sinTextos, true, 'textos-fondo')
  const notas = []
  for (const t of [0.05, 0.6, 1.2, 1.9]) {
    // Lo que se ve en el monitor: el cuadro sin rótulos y, encima, lo que pinta la página en ese segundo.
    const visibles = tl.textos.filter((x) => t >= x.inicio && t < x.inicio + x.duracion)
    const foto = join(dir, 'foto.png')
    writeFileSync(foto, await fotoTextos({ ancho: W, alto: H, tiempo: t, textos: visibles }))
    const fondo = join(dir, 'fondo.png')
    writeFileSync(fondo, Buffer.from(cuadro(fondoSolo.output, t), 'base64'))
    const r = spawnSync('ffmpeg', ['-v', 'error', '-i', fondo, '-i', foto, '-filter_complex', '[0][1]overlay=0:0', '-f', 'image2pipe', '-c:v', 'png', '-'])
    assert.equal(r.status, 0, String(r.stderr))
    const monitor = r.stdout.toString('base64')
    const mp4 = cuadro(conMotor.output, t)
    const db = psnr(mp4, monitor)
    const sinNada = psnr(mp4, cuadro(fondoSolo.output, t))
    notas.push(`${t.toFixed(2)} s: ${db.toFixed(1)} dB (sin rótulos: ${sinNada.toFixed(1)} dB)`)
    if (db < MINIMO) {
      writeFileSync(join(tmpdir(), `motor-textos-${t}-mp4.png`), Buffer.from(mp4, 'base64'))
      writeFileSync(join(tmpdir(), `motor-textos-${t}-monitor.png`), Buffer.from(monitor, 'base64'))
    }
    assert.ok(db >= MINIMO, `rótulos en ${t} s: el MP4 no sale como el monitor (${db.toFixed(1)} dB)`)
    // Que de verdad haya rótulos: sin ellos, el cuadro se parece menos (bastante menos con los tres a la vista; al
    // empezar, el título aún es pequeño).
    assert.ok(sinNada < db - (visibles.length >= 3 ? 10 : 0.5), `rótulos en ${t} s: el MP4 sale sin los rótulos`)
  }
  console.log(`✓ rótulos con el motor, como en el monitor: ${notas.join(', ')}`)
}

// Entrega 5: las capas de encima (gráficos, piezas animadas, tomas de apoyo, 3D: todas son un medio con transparencia)
// pintadas por el motor, frente al MP4 de siempre (scale, rotate y overlay de FFmpeg).
const CAPAS = [
  {
    nombre: 'despliegue de puntos',
    tiempos: [0.3, 0.5, 0.7, 1.3],
    capas: [{ id: 'panel', fuente: 'logo', inicio: 0, duracion: 2.3, x: 0.5, y: 0.5, ancho: 0.42,
      entrada: 'despliegue', grafico: { elementos: [{ tipo: 'texto', texto: 'Aa' }] } }]
  },
  {
    nombre: 'un logo quieto con «pop» y una toma de apoyo',
    capas: [
      { id: 'k1', fuente: 'logo', inicio: 0.1, duracion: 2, x: 0.3, y: 0.4, ancho: 0.35, entrada: 'pop' },
      { id: 'k2', fuente: 'cuatro', inicio: 0.5, duracion: 1.5, x: 0.75, y: 0.7, ancho: 0.3, desde: 1, salida: 'fundido' }
    ]
  },
  {
    nombre: 'una pieza que se mueve, gira y se repite; volteada y recortada',
    capas: [
      { id: 'k3', fuente: 'pieza', inicio: 0, duracion: 2.4, x: 0.25, y: 0.5, ancho: 0.3, giro: -10, fin: { x: 0.7, y: 0.4, ancho: 0.4, giro: 25 }, entrada: 'fundido' },
      { id: 'k4', fuente: 'logo', inicio: 0.3, duracion: 2, x: 0.6, y: 0.6, ancho: 0.3, voltearH: true, recorte: { izq: 0.1, der: 0, arriba: 0.2, abajo: 0 }, pista: 2 }
    ]
  },
  // Entrega 9: los efectos de las capas.
  {
    nombre: 'esquinas redondeadas, borde y sombra (también girada y recortada)',
    capas: [
      { id: 'k5', fuente: 'cuatro', inicio: 0, duracion: 2.4, x: 0.3, y: 0.4, ancho: 0.38, desde: 0.5, redondeo: 0.3, borde: 0.03, colorBorde: '#ffcc00', sombraCapa: 0.8 },
      { id: 'k6', fuente: 'foto', inicio: 0.2, duracion: 2.2, x: 0.72, y: 0.55, ancho: 0.22, giro: 12, redondeo: 0.5, sombraCapa: 1, colorSombraCapa: '#202060', recorte: { izq: 0, der: 0, arriba: 0.15, abajo: 0.1 }, pista: 2 }
    ]
  },
  {
    nombre: 'desenfoque y modos de fusión',
    capas: [
      { id: 'k7', fuente: 'logo', inicio: 0, duracion: 2.4, x: 0.28, y: 0.35, ancho: 0.34, desenfoque: 0.5 },
      { id: 'k8', fuente: 'cuatro', inicio: 0.1, duracion: 2.3, x: 0.7, y: 0.4, ancho: 0.45, desde: 1, fusion: 'pantalla', pista: 2 },
      { id: 'k9', fuente: 'pieza', inicio: 0, duracion: 2.4, x: 0.45, y: 0.72, ancho: 0.3, fusion: 'superponer', giro: -8, desenfoque: 0.2, pista: 3 }
    ]
  },
  // Entrega 10: la escena 2.5D (las capas siguen la cámara del clip, más las cercanas, con su profundidad de campo) y
  // los textos «detrás» (entre el video y las capas).
  {
    nombre: 'escena 2.5D: la cámara se desliza',
    clips: [clip({ salida: 2.5, ajustes: { zoom: 1.25, panx: 0.3, pany: -0.15, cx: 0.4 } })],
    capas: [
      { id: 'p1', fuente: 'logo', inicio: 0, duracion: 2.4, x: 0.3, y: 0.4, ancho: 0.3, profundidad: 0.2 },
      { id: 'p2', fuente: 'pieza', inicio: 0.1, duracion: 2.3, x: 0.65, y: 0.6, ancho: 0.32, profundidad: 0.9, pista: 2 }
    ]
  },
  // Con la cámara quieta: el desenfoque de las capas con un tamaño que cambia no sale bien en el camino de siempre
  // (con FFmpeg 9, gblur se queda con el tamaño del primer cuadro y recorta la capa); el motor sí lo pinta bien.
  {
    nombre: 'escena 2.5D: profundidad de campo',
    clips: [clip({ salida: 2.5, ajustes: { zoom: 1.25, cx: 0.4, campo: 0.6, foco: 0.8 } })],
    capas: [
      { id: 'p3', fuente: 'logo', inicio: 0, duracion: 2.4, x: 0.3, y: 0.4, ancho: 0.3, profundidad: 0.1 },
      { id: 'p4', fuente: 'cuatro', inicio: 0.1, duracion: 2.3, x: 0.65, y: 0.6, ancho: 0.32, profundidad: 0.8, desde: 1, pista: 2 }
    ]
  },
  // Etapa 7a: pegada a una superficie (4 esquinas que se mueven; la imagen entera, en perspectiva).
  {
    nombre: 'pegadas a una superficie con 4 esquinas',
    capas: [
      { id: 's1', fuente: 'cuatro', inicio: 0, duracion: 2.4, x: 0.5, y: 0.5, ancho: 0.3, desde: 0.5, esquinas: { puntos: [{ f: 0, c: [[0.1, 0.15], [0.5, 0.22], [0.48, 0.8], [0.08, 0.7]] }, { f: 2, c: [[0.18, 0.1], [0.6, 0.18], [0.55, 0.85], [0.15, 0.78]] }] } },
      { id: 's2', fuente: 'logo', inicio: 0.2, duracion: 2.2, x: 0.5, y: 0.5, ancho: 0.3, entrada: 'fundido', esquinas: { puntos: [{ f: 0, c: [[0.6, 0.3], [0.92, 0.2], [0.95, 0.75], [0.62, 0.66]] }] }, pista: 2 }
    ]
  },
  {
    nombre: 'textos «detrás» de las capas',
    // El de siempre pone el rótulo de encima con un overlay de FFmpeg, y el de 9.1 vuelve a muestrear el color de todo
    // el cuadro (bordes de las barras incluidos: el brillo queda en 38 dB, el color en 29-32); el motor ya lo pinta en
    // la tarjeta. Las capas se siguen distinguiendo de sobra (sin ellas, ~15 dB).
    minimo: 25,
    textos: [
      { id: 'd1', inicio: 0, duracion: 2.4, texto: 'DETRÁS', x: 0.5, y: 0.45, tamano: 2.2, sinCaja: true, color: '#ffd23f', detras: true },
      { id: 'd2', inicio: 0.2, duracion: 2, texto: 'Encima', posicion: 'abajo' }
    ],
    capas: [{ id: 'q1', fuente: 'cuatro', inicio: 0, duracion: 2.4, x: 0.5, y: 0.45, ancho: 0.3, redondeo: 0.4, desde: 0.5 }]
  }
]
{
  const duraciones = { foto: 5, cuatro: 4, logo: 5, pieza: 1.5 }
  const sinCapas = normalizarTimeline({ clips: [clip({ salida: 2.5 })], textos: [] }, 6, duraciones)
  const exportar = async (t, motor, nombre) => {
    const salidas = join(dir, nombre)
    rmSync(salidas, { recursive: true, force: true })
    const r = await exportarTimeline(proyecto, t, dir, { formato: 'original', subtitulos: false, calidad: 'alta', motor }, () => {}, salidas)
    assert.equal(r.ok, true, `${nombre}: ${r.error}`)
    return r
  }
  const fondoSolo = await exportar(sinCapas, true, 'capas-fondo')
  for (const caso of deEstaParte(CAPAS)) {
    const tl = normalizarTimeline({ clips: caso.clips ?? [clip({ salida: 2.5 })], textos: caso.textos ?? [], capas: caso.capas }, 6, duraciones)
    assert.equal(tl.capas?.length, caso.capas.length, `${caso.nombre}: se perdió una capa al normalizar`)
    const conMotor = await exportar(tl, true, 'capas-motor')
    assert.equal(conMotor.capasConMotor, true, `${caso.nombre}: las capas no las pintó el motor`)
    let siempre
    if (caso.textos) {
      // Con textos, los dos con los del motor de textos (libass los dibuja distinto): las capas, con FFmpeg.
      assert.equal(conMotor.textosConMotor, true, `${caso.nombre}: los textos no los pintó el motor`)
      usarPintorMotor(null)
      siempre = await exportar(tl, true, 'capas-ffmpeg')
      usarPintorMotor(fabricaPrueba)
      assert.equal(siempre.textosConMotor, true)
      assert.ok(!siempre.capasConMotor)
    } else siempre = await exportar(tl, false, 'capas-ffmpeg')
    const notas = []
    for (const t of caso.tiempos ?? [0.15, 0.7, 1.3, 1.9]) {
      const mp4 = cuadro(conMotor.output, t)
      const db = psnr(mp4, cuadro(siempre.output, t))
      const sinNada = psnr(mp4, cuadro(fondoSolo.output, t))
      notas.push(`${t.toFixed(2)} s: ${db.toFixed(1)} dB (sin capas: ${sinNada.toFixed(1)} dB)`)
      if (db < (caso.minimo ?? MINIMO_MP4)) {
        const n = `motor-capas-${caso.nombre.replace(/\W+/g, '-')}-${t}`
        writeFileSync(join(tmpdir(), `${n}-motor.png`), Buffer.from(mp4, 'base64'))
        writeFileSync(join(tmpdir(), `${n}-ffmpeg.png`), Buffer.from(cuadro(siempre.output, t), 'base64'))
      }
      assert.ok(db >= (caso.minimo ?? MINIMO_MP4), `${caso.nombre}, ${t} s: las capas del motor no salen como las de siempre (${db.toFixed(1)} dB)`)
      // Que de verdad estén: sin ellas, el cuadro se parece bastante menos.
      assert.ok(sinNada < db - 3, `${caso.nombre}, ${t} s: el MP4 sale sin las capas`)
    }
    console.log(`✓ capas con el motor, ${caso.nombre}: ${notas.join(', ')}`)
  }
}
usarPintorMotor(null)
usarFotografoTextos(null)
servidor.close()
await nav.close()
rmSync(dir, { recursive: true, force: true })
console.log('prueba motor: el motor pinta igual que el MP4, el MP4 entero sale igual con él, los rótulos salen como en el monitor y las capas como siempre')
