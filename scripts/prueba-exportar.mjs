// Exporta con FFmpeg de verdad una timeline con lo de la fase 6.1: una capa encima con «pop»,
// otra con fundido, un efecto de sonido y un rótulo en posición libre. Comprueba que el MP4 sale,
// que la capa se ve en su sitio y en su segundo, y que el sonido suena.
// npm run prueba:exportar
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportarTimeline } from '../src/main/exportar.ts'
import { juntar } from '../src/main/motor/exportadorRapido.ts'
import { aplicarParalaje, estadoCapa, normalizarTimeline, referenciaParalaje } from '../src/shared/timeline.ts'

const dir = mkdtempSync(join(tmpdir(), 'recorte-exportar-'))
const ff = (args) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}
mkdirSync(join(dir, 'media'))
const fondo = join(dir, 'fondo.mp4')
ff(['-f', 'lavfi', '-i', 'color=c=black:s=640x360:d=4:r=30', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '4', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', fondo])
const logo = join(dir, 'media', 'logo.png')
// La pista H.264 sin contenedor puede anunciar otra cadencia. La del proyecto
// debe mantenerse hasta el último cuadro, incluso tras el cuadro 50.
const crudo = join(dir, 'rapida.h264')
ff(['-f', 'lavfi', '-i', 'color=s=128x128:r=60:d=2', '-c:v', 'libx264', '-bf', '0', crudo])
for (const fps of [24, 30, 60]) {
  const mp4 = join(dir, 'rapida.mp4')
  await juntar(crudo, fps === 30 ? fondo : null, mp4, fps, crudo)
  const marcas = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', mp4], { encoding: 'utf8' })
  assert.equal(marcas.status, 0, marcas.stderr)
  const tiempos = marcas.stdout.trim().split(/\s+/).map(Number)
  assert.equal(tiempos.length, 120)
  tiempos.forEach((t, i) => assert.ok(Math.abs(t - i / fps) < 0.000002, `cuadro ${i} a ${fps} fps: ${t}`))
}
ff(['-f', 'lavfi', '-i', 'color=c=red:s=200x200', '-frames:v', '1', logo])
const toma = join(dir, 'media', 'toma.mp4')
ff(['-f', 'lavfi', '-i', 'color=c=blue:s=320x180:d=3:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', toma])
ff(['-f', 'lavfi', '-i', 'sine=f=880:d=0.4', join(dir, 'media', 'ding.wav')])

const proyecto = {
  id: 'p',
  name: 'prueba',
  source: { path: fondo, width: 640, height: 360, fps: 30, duration: 4 },
  brand: { primary: '#ffffff' },
  medios: [
    { id: 'm1', ruta: logo, tipo: 'imagen', conAudio: false, nombre: 'logo.png', duracion: 0 },
    { id: 'm2', ruta: toma, tipo: 'video', conAudio: false, nombre: 'toma.mp4', duracion: 3 }
  ]
}
const tl = normalizarTimeline(
  {
    clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 4 }],
    textos: [{ id: 't1', texto: 'Libre', inicio: 0, duracion: 4, posicion: 'abajo', x: 0.8, y: 0.2 }],
    capas: [
      { id: 'k1', fuente: 'm1', inicio: 1, duracion: 1.5, x: 0.25, y: 0.5, ancho: 0.2, entrada: 'pop' },
      { id: 'k2', fuente: 'm2', inicio: 2.5, duracion: 1, x: 0.75, y: 0.75, ancho: 0.3, entrada: 'fundido' }
    ],
    sonidos: [{ id: 's1', inicio: 1, duracion: 0.4, archivo: 'media/ding.wav', nombre: 'Ding', volumen: 0.8 }]
  },
  4,
  { m1: 5, m2: 3 }
)
assert.equal(tl.capas.length, 2, 'las capas sobreviven a normalizar')
assert.equal(tl.sonidos.length, 1, 'el sonido sobrevive a normalizar')
assert.equal(tl.textos[0].x, 0.8, 'la posición libre sobrevive a normalizar')

const r = await exportarTimeline(proyecto, tl, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas'))
assert.equal(r.ok, true, r.error)
assert.ok(existsSync(r.archivo ?? r.ruta ?? join(dir, 'salidas', 'timeline-prueba-original.mp4')))
const mp4 = join(dir, 'salidas', 'timeline-prueba-original.mp4')

/** El color medio de un recuadro del cuadro en el segundo `t`. */
function color(t, x, y, w = 20, h = 20) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', '-vf', `crop=${w}:${h}:${x}:${y},scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
  return [...r.stdout]
}
const rojo = (c) => c[0] > 150 && c[1] < 80
const azul = (c) => c[2] > 150 && c[0] < 80
assert.ok(!rojo(color(0.5, 150, 170)), 'antes de su segundo, el logo no está')
assert.ok(rojo(color(1.8, 150, 170)), 'el logo aparece a la izquierda, al centro')
assert.ok(!rojo(color(2.8, 150, 170)), 'el logo se va al terminar')
assert.ok(azul(color(3.3, 470, 260)), 'la toma de apoyo entra abajo a la derecha')

// El «ding» suena en el segundo 1 (y no antes).
const vol = (desde) => {
  const r = spawnSync('ffmpeg', ['-v', 'info', '-ss', String(desde), '-t', '0.3', '-i', mp4, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' })
  return Number(/max_volume: (-?[\d.]+)/.exec(r.stderr)?.[1] ?? -99)
}
assert.ok(vol(0.2) < -40, 'silencio antes del sonido')
assert.ok(vol(1.05) > -30, 'el sonido suena en su segundo')


// Una capa que entra desde la izquierda, cruza y gira, con todos los filtros: el MP4 la pone donde
// el monitor dice que va (estadoCapa) y los filtros oscurecen las esquinas (viñeta).
const blanco = join(dir, 'blanco.mp4')
ff(['-f', 'lavfi', '-i', 'color=c=white:s=640x360:d=3:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', blanco])
const mueve = normalizarTimeline(
  {
    clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 3 }],
    textos: [],
    capas: [{ id: 'k1', fuente: 'm1', inicio: 0.5, duracion: 2.5, x: 0.25, y: 0.5, ancho: 0.15, entrada: 'izquierda', giro: 0, fin: { x: 0.8, y: 0.4, ancho: 0.2, giro: 90 } }],
    filtros: { grano: 0.4, polvo: 0.5, trama: 0.5, vineta: 0.8, parpadeo: 0.3 }
  },
  3,
  { m1: 5 }
)
assert.deepEqual(mueve.capas[0].fin, { x: 0.8, y: 0.4, ancho: 0.2, giro: 90 }, 'el recorrido sobrevive a normalizar')
assert.equal(mueve.filtros.vineta, 0.8, 'los filtros sobreviven a normalizar')
const otro = { ...proyecto, source: { ...proyecto.source, path: blanco, duration: 3 } }
const r2 = await exportarTimeline(otro, mueve, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas2'))
assert.equal(r2.ok, true, r2.error)
const mp42 = join(dir, 'salidas2', 'timeline-prueba-original.mp4')
const color2 = (t, x, y) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', mp42, '-frames:v', '1', '-vf', `crop=8:8:${x}:${y},scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
  return [...r.stdout]
}
for (const t of [0.7, 1.5, 2.6]) {
  const e = estadoCapa(mueve.capas[0], t - 0.5)
  const [x, y] = [Math.round(e.x * 640) - 4, Math.round(e.y * 360) - 4]
  assert.ok(x > 0 && rojo(color2(t, x, y)), `en ${t} s la capa está donde dice el monitor (${x}, ${y}): ${color2(t, x, y)}`)
}
assert.ok(!rojo(color2(1.5, 150, 176)), 'ya no está donde empezó: se movió')
const esquina = color2(1.5, 2, 2)
const centro = color2(1.5, 316, 300)
assert.ok(esquina[0] + 40 < centro[0], `la viñeta oscurece la esquina (${esquina} frente a ${centro})`)

// Un barrido entre un clip blanco y uno rojo: a mitad de la transición, medio cuadro de cada uno.
const rojoVid = join(dir, 'rojo.mp4')
ff(['-f', 'lavfi', '-i', 'color=c=red:s=640x360:d=2:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', rojoVid])
const conBarrido = normalizarTimeline(
  {
    clips: [
      { id: 'c1', fuente: 'principal', entrada: 0, salida: 2 },
      { id: 'c2', fuente: 'm3', entrada: 0, salida: 2, fundido: 1, transicion: 'barrido-izquierda' }
    ],
    textos: [{ id: 't1', texto: 'Una pregunta que se arma', inicio: 0, duracion: 3, posicion: 'centro', animacion: 'palabras' }]
  },
  3,
  { m3: 2 }
)
assert.equal(conBarrido.clips[1].transicion, 'barrido-izquierda', 'la transición sobrevive a normalizar')
assert.equal(conBarrido.textos[0].animacion, 'palabras', 'la animación sobrevive a normalizar')
const otro3 = { ...otro, medios: [...proyecto.medios, { id: 'm3', ruta: rojoVid, tipo: 'video', conAudio: false, nombre: 'rojo.mp4', duracion: 2 }] }
const r3 = await exportarTimeline(otro3, conBarrido, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas3'))
assert.equal(r3.ok, true, r3.error)
const mp43 = join(dir, 'salidas3', 'timeline-prueba-original.mp4')
const color3 = (t, x, y, archivo = mp43) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', archivo, '-frames:v', '1', '-vf', `crop=8:8:${x}:${y},scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
  return [...r.stdout]
}
// En pleno barrido hacia la izquierda: a la izquierda aún el blanco, a la derecha ya entra el rojo.
const [izq, der] = [color3(2.5, 20, 300), color3(2.5, 610, 300)]
assert.ok(izq[1] > 200 && rojo(der), `a mitad del barrido, blanco a la izquierda y rojo a la derecha: ${izq} / ${der}`)

// Aplastar horizontal mantiene el centro blanco y descubre el rojo por ambos lados.
const aplastar = structuredClone(conBarrido)
aplastar.clips[1].transicion = 'aplastar-horizontal'
aplastar.textos = []
const dirAplastar = join(dir, 'aplastar')
const raplastar = await exportarTimeline(otro3, aplastar, dir, { formato: 'original', subtitulos: false }, () => {}, dirAplastar)
assert.ok(raplastar.ok, raplastar.error)
const muestra = (x, y) => color3(2.5, x, y, join(dirAplastar, 'timeline-prueba-original.mp4'))
assert.ok(rojo(muestra(20, 180)) && rojo(muestra(610, 180)), 'Aplastar horizontal revela ambos lados')
assert.ok(muestra(320, 20)[1] > 200 && muestra(320, 330)[1] > 200, 'Aplastar horizontal conserva toda la altura central')

// Un personaje que se mueve: un clip sobre verde croma, sin fondo (WebM con transparencia) como capa encima.
const croma = join(dir, 'croma.mp4')
ff(['-f', 'lavfi', '-i', 'color=c=0x00B140:s=320x180:d=2:r=24', '-f', 'lavfi', '-i', 'color=c=red:s=60x60:d=2:r=24', '-filter_complex', "[0][1]overlay=x='60+100*t':y=60", '-c:v', 'libx264', '-pix_fmt', 'yuv420p', croma])
const rv = spawnSync('python', [join(import.meta.dirname, '..', 'python', 'kit', 'kit.py'), 'recortar-video', croma], { encoding: 'utf8' })
assert.equal(rv.status, 0, rv.stderr)
const webm = join(dir, 'croma-recorte.webm')
const conClip = normalizarTimeline(
  {
    clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 3 }],
    textos: [],
    capas: [{ id: 'k1', fuente: 'm4', inicio: 0, duracion: 3, x: 0.5, y: 0.5, ancho: 1 }]
  },
  3,
  { m4: 2 }
)
const otro4 = { ...otro, medios: [...proyecto.medios, { id: 'm4', ruta: webm, tipo: 'video', conAudio: false, nombre: 'personaje.webm', duracion: 2, ancho: 320, alto: 180 }] }
const r4 = await exportarTimeline(otro4, conClip, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas4'))
assert.equal(r4.ok, true, r4.error)
const mp44 = join(dir, 'salidas4', 'timeline-prueba-original.mp4')
const fila = (t) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', mp44, '-frames:v', '1', '-vf', 'crop=640:2:0:180,scale=640:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
  const px = []
  for (let i = 0; i < r.stdout.length; i += 3) px.push([r.stdout[i], r.stdout[i + 1], r.stdout[i + 2]])
  return px
}
for (const t of [0.5, 2.5]) {
  const px = fila(t)
  const verdes = px.filter((p) => p[1] > p[0] + 40 && p[1] > p[2] + 40).length
  const rojos = px.filter((p) => rojo(p)).length
  assert.ok(verdes === 0 && rojos > 20, `en ${t} s el clip sin fondo se ve sin verde (${verdes} verdes, ${rojos} rojos)`)
}

// Escena 2.5D: un fondo (imagen) con zoom y paneo a la derecha; una capa pegada al fondo, una fija y una
// muy cercana y desenfocada. En el MP4 cada una está donde dice el monitor (aplicarParalaje).
const rejilla = join(dir, 'media', 'rejilla.png')
ff(['-f', 'lavfi', '-i', 'color=c=0x224466:s=1280x720,drawgrid=w=40:h=40:c=white', '-frames:v', '1', rejilla])
const escena = normalizarTimeline(
  {
    clips: [{ id: 'c1', fuente: 'm5', entrada: 0, salida: 3, ajustes: { zoom: 1.4, cx: 0.4, panx: 0.2, temblor: 0.6, campo: 0.3, foco: 0.5 } }],
    textos: [],
    capas: [
      { id: 'k1', fuente: 'm1', inicio: 0, duracion: 3, x: 0.5, y: 0.25, ancho: 0.08, profundidad: 0 },
      { id: 'k2', fuente: 'm1', inicio: 0, duracion: 3, x: 0.5, y: 0.5, ancho: 0.08 },
      { id: 'k3', fuente: 'm1', inicio: 0, duracion: 3, x: 0.5, y: 0.75, ancho: 0.08, profundidad: 1, desenfoque: 0.4 }
    ]
  },
  3,
  { m1: 5, m5: 3 }
)
assert.equal(escena.capas[2].profundidad, 1, 'la profundidad sobrevive a normalizar')
assert.equal(escena.clips[0].ajustes.panx, 0.2, 'el paneo sobrevive a normalizar')
const otro5 = { ...otro, medios: [...proyecto.medios, { id: 'm5', ruta: rejilla, tipo: 'imagen', conAudio: false, nombre: 'rejilla.png', duracion: 3, ancho: 1280, alto: 720 }] }
const r5 = await exportarTimeline(otro5, escena, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas5'))
assert.equal(r5.ok, true, r5.error)
const mp45 = join(dir, 'salidas5', 'timeline-prueba-original.mp4')
const centroRojo = (t, y) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', mp45, '-frames:v', '1', '-vf', `crop=640:2:0:${y},scale=640:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
  let suma = 0
  let n = 0
  for (let i = 0; i < r.stdout.length; i += 3) if (r.stdout[i] > 150 && r.stdout[i + 1] < 90 && r.stdout[i + 2] < 90) (suma += i / 3), n++
  return n ? suma / n : NaN
}
const movido = {}
for (const [i, y] of [[0, 90], [1, 180], [2, 270]]) {
  const c = escena.capas[i]
  const ref = referenciaParalaje(escena, c)
  for (const t of [0.5, 2.5]) {
    const e = estadoCapa(c, t)
    const x = (ref ? aplicarParalaje(ref, c.profundidad, c.inicio, t, e) : e).x * 640
    const visto = centroRojo(t, y)
    assert.ok(Math.abs(visto - x) < 6, `capa ${i + 1} en ${t} s: el MP4 la pone en ${visto.toFixed(1)}, el monitor en ${x.toFixed(1)}`)
  }
  movido[i] = centroRojo(2.5, y) - centroRojo(0.5, y)
}
assert.ok(movido[0] < -10 && Math.abs(movido[1]) < 2 && movido[2] < movido[0] * 2, `paralaje: ${JSON.stringify(movido)}`)

// Dos tomas de la misma imagen (otro encuadre tras el corte): la capa con profundidad sigue a la segunda, calzada.
const tomas = normalizarTimeline(
  {
    clips: [
      { id: 'c1', fuente: 'm5', entrada: 0, salida: 1.5, ajustes: { zoom: 1.4, cx: 0.3, panx: 0.1 } },
      { id: 'c2', fuente: 'm5', entrada: 0, salida: 1.5, ajustes: { zoom: 1.4, cx: 0.7, panx: -0.1 } }
    ],
    textos: [],
    capas: [{ id: 'k1', fuente: 'm1', inicio: 0, duracion: 3, x: 0.5, y: 0.5, ancho: 0.08, profundidad: 0.6 }]
  },
  3,
  { m1: 5, m5: 3 }
)
assert.equal(referenciaParalaje(tomas, tomas.capas[0]).tramos.length, 2, 'la capa conoce las dos tomas de su escena')
const r6 = await exportarTimeline(otro5, tomas, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas6'))
assert.equal(r6.ok, true, r6.error)
const mp46 = join(dir, 'salidas6', 'timeline-prueba-original.mp4')
const centro6 = (t) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', mp46, '-frames:v', '1', '-vf', 'crop=640:2:0:180,scale=640:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
  let suma = 0
  let n = 0
  for (let i = 0; i < r.stdout.length; i += 3) if (r.stdout[i] > 150 && r.stdout[i + 1] < 90 && r.stdout[i + 2] < 90) (suma += i / 3), n++
  return n ? suma / n : NaN
}
const ref6 = referenciaParalaje(tomas, tomas.capas[0])
for (const t of [0.7, 1.7, 2.6]) {
  const x = aplicarParalaje(ref6, 0.6, 0, t, estadoCapa(tomas.capas[0], t)).x * 640
  const visto = centro6(t)
  assert.ok(Math.abs(visto - x) < 6, `dos tomas, ${t} s: el MP4 pone la capa en ${visto.toFixed(1)}, el monitor en ${x.toFixed(1)}`)
}
assert.ok(Math.abs(centro6(1.7) - centro6(1.4)) > 40, 'en el corte la capa salta con el fondo (sigue a la segunda toma)')

// Velocidad y pistas: un clip al doble dura la mitad (en la timeline y en el MP4), dividirlo conserva su velocidad,
// y una pista silenciada u oculta no llega al MP4.
{
  const { cambiarVelocidad, cambiarPista, dividir, duracionTimeline, timelineActiva, ubicar } = await import('../src/shared/timeline.ts')
  const tonos = join(dir, 'tonos.mp4')
  ff(['-f', 'lavfi', '-i', 'testsrc2=s=640x360:d=4:r=30', '-f', 'lavfi', '-i', 'sine=f=440:d=4', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', tonos])
  const p7 = { ...proyecto, source: { ...proyecto.source, path: tonos, duration: 4 }, medios: [] }
  const base = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 4 }], textos: [{ id: 't1', texto: 'Hola', inicio: 0, duracion: 1, posicion: 'abajo' }] }, 4, {})
  const rapida = cambiarVelocidad(base, 'c1', 2)
  assert.ok(Math.abs(duracionTimeline(rapida) - 2) < 0.001, 'al doble de velocidad, el clip dura la mitad')
  assert.ok(Math.abs(ubicar(rapida, 1).tFuente - 2) < 0.001, 'el segundo 1 de la timeline es el 2 de la fuente')
  const partida = dividir(rapida, 0.5)
  assert.equal(partida.clips.length, 2)
  assert.ok(partida.clips.every((c) => c.velocidad === 2) && Math.abs(partida.clips[0].salida - 1) < 0.001, 'dividir conserva la velocidad y corta en la fuente')
  assert.ok(Math.abs(duracionTimeline(partida) - 2) < 0.001)
  assert.equal(normalizarTimeline(rapida, 4, {}).clips[0].velocidad, 2, 'la velocidad sobrevive a guardar y abrir')
  const mp4 = (r, carpeta) => r.archivo ?? r.ruta ?? join(dir, carpeta, 'timeline-prueba-original.mp4')
  const dur = (ruta) => Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', ruta], { encoding: 'utf8' }).stdout)
  const pistas = (ruta) => spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', ruta], { encoding: 'utf8' }).stdout
  const r7 = await exportarTimeline(p7, rapida, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas7'))
  assert.ok(r7.ok, r7.error)
  assert.ok(Math.abs(dur(mp4(r7, 'salidas7')) - 2) < 0.15, `al doble, el MP4 dura 2 s (dura ${dur(mp4(r7, 'salidas7'))})`)
  assert.ok(/audio/.test(pistas(mp4(r7, 'salidas7'))), 'el clip acelerado conserva su sonido')
  const lenta = cambiarVelocidad(normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 1 }], textos: [] }, 4, {}), 'c1', 0.25)
  const r8 = await exportarTimeline(p7, lenta, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas8'))
  assert.ok(r8.ok, r8.error)
  assert.ok(Math.abs(dur(mp4(r8, 'salidas8')) - 4) < 0.2, `a un cuarto, 1 s de fuente dura 4 s (dura ${dur(mp4(r8, 'salidas8'))})`)
  // Pistas: el texto oculto y el video silenciado.
  const callada = cambiarPista(cambiarPista(base, 'video', { oculta: true }), 'texto', { oculta: true })
  assert.equal(timelineActiva(callada).textos.length, 0)
  assert.equal(callada.textos.length, 1, 'ocultar una pista no borra lo que tiene')
  assert.equal(normalizarTimeline(callada, 4, {}).pistas?.video?.oculta, true, 'las pistas sobreviven a guardar y abrir')
  const r9 = await exportarTimeline(p7, callada, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas9'))
  assert.ok(r9.ok, r9.error)
  const vol = spawnSync('ffmpeg', ['-v', 'info', '-i', mp4(r9, 'salidas9'), '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr
  const max = Number(/max_volume: (-?[\d.]+|-inf)/.exec(vol)?.[1] ?? '-inf')
  assert.ok(!/audio/.test(pistas(mp4(r9, 'salidas9'))) || !(max > -60), `con la pista de video silenciada, el MP4 no suena (máx ${max} dB)`)
  console.log('velocidad (2× y 0,25×) y pistas ocultas en el MP4 ✓')

  // El sonido del clip: volumen, fundidos de entrada y salida y quitar el ruido de fondo, medidos en el MP4.
  const { ajustarSonidoClip, sonidoDe, volumenClipEn } = await import('../src/shared/timeline.ts')
  const { aplicarOperaciones, validarOperaciones } = await import('../src/shared/chat.ts')
  // El volumen medio (dB) de un tramo del MP4.
  const medio = (ruta, desde, largo) => {
    const e = spawnSync('ffmpeg', ['-v', 'info', '-ss', String(desde), '-t', String(largo), '-i', ruta, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr
    return Number(/mean_volume: (-?[\d.]+)/.exec(e)?.[1] ?? '-91')
  }
  const r10 = await exportarTimeline(p7, base, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-son0'))
  assert.ok(r10.ok, r10.error)
  const tal = mp4(r10, 'salidas-son0')
  const baja = ajustarSonidoClip(base, 'c1', { volumen: 0.5, entra: 1, sale: 1 })
  assert.deepEqual(sonidoDe(baja.clips[0]), { volumen: 0.5, entra: 1, sale: 1, limpio: 0, realce: 0, graves: 0, medios: 0, agudos: 0, comprimir: 0 })
  assert.ok(Math.abs(volumenClipEn(baja.clips[0], 0.5, 4) - 0.25) < 0.001 && Math.abs(volumenClipEn(baja.clips[0], 2, 4) - 0.5) < 0.001, 'el monitor sube y baja el volumen con los fundidos')
  assert.deepEqual(normalizarTimeline(baja, 4, {}).clips[0].sonido, { volumen: 0.5, entra: 1, sale: 1 }, 'el sonido del clip sobrevive a guardar y abrir')
  const dos = dividir(baja, 2)
  assert.ok(dos.clips[0].sonido.entra === 1 && dos.clips[0].sonido.sale === undefined && dos.clips[1].sonido.sale === 1 && dos.clips[1].sonido.entra === undefined, 'al dividir, entra en el primer trozo y sale en el segundo')
  assert.equal(ajustarSonidoClip(baja, 'c1', { volumen: 1, entra: 0, sale: 0 }).clips[0].sonido, undefined, 'lo neutro no se guarda')
  const r11 = await exportarTimeline(p7, baja, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-son1'))
  assert.ok(r11.ok, r11.error)
  const con = mp4(r11, 'salidas-son1')
  const centro = medio(con, 1.5, 1) - medio(tal, 1.5, 1)
  assert.ok(Math.abs(centro + 6) < 1.2, `a la mitad de volumen, el centro suena 6 dB menos (${centro.toFixed(1)} dB)`)
  assert.ok(medio(con, 0, 0.25) < medio(con, 1.5, 1) - 8, `entra fundiéndose (${medio(con, 0, 0.25)} dB al empezar, ${medio(con, 1.5, 1)} dB en el centro)`)
  assert.ok(medio(con, 3.75, 0.25) < medio(con, 1.5, 1) - 8, `sale fundiéndose (${medio(con, 3.75, 0.25)} dB al acabar)`)
  // Ruido de fondo: una voz sintética (tono que va y viene) con siseo debajo; al limpiar, el siseo baja y el tono se queda.
  const ruidoso = join(dir, 'ruidoso.mp4')
  ff(['-f', 'lavfi', '-i', 'testsrc2=s=640x360:d=4:r=30', '-f', 'lavfi', '-i', "aevalsrc='0.4*sin(2*PI*300*t)*gt(mod(t,2),1)+0.02*(random(0)*2-1)':d=4:s=48000", '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', ruidoso])
  const p13 = { ...proyecto, source: { ...proyecto.source, path: ruidoso, duration: 4 }, medios: [] }
  const r12 = await exportarTimeline(p13, base, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-ruido0'))
  const r13 = await exportarTimeline(p13, ajustarSonidoClip(base, 'c1', { limpio: 1 }), dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-ruido1'))
  assert.ok(r12.ok && r13.ok, r12.error ?? r13.error)
  const sucio = mp4(r12, 'salidas-ruido0')
  const limpio = mp4(r13, 'salidas-ruido1')
  // De 0 a 1 s y de 2 a 3 s solo hay siseo; de 1 a 2 y de 3 a 4, el tono.
  const bajaRuido = medio(sucio, 2.2, 0.6) - medio(limpio, 2.2, 0.6)
  const bajaTono = medio(sucio, 3.2, 0.6) - medio(limpio, 3.2, 0.6)
  assert.ok(bajaRuido > 6, `quitar el ruido baja el siseo (${bajaRuido.toFixed(1)} dB menos)`)
  assert.ok(Math.abs(bajaTono) < 2, `y deja la señal como estaba (${bajaTono.toFixed(1)} dB)`)
  const hecho = aplicarOperaciones(base, validarOperaciones([{ op: 'audio_clip', clip: 1, volumen: 0.8, sale: 0.5, limpio: 0.5 }]), { duracionFuente: 4, medios: {} })
  assert.deepEqual(hecho.timeline.clips[0].sonido, { volumen: 0.8, sale: 0.5, limpio: 0.5 }, `la op audio_clip no se aplicó: ${JSON.stringify(hecho.fallos)}`)
  console.log(`sonido del clip en el MP4: volumen (${centro.toFixed(1)} dB), fundidos y ruido de fondo (−${bajaRuido.toFixed(1)} dB el siseo, ${bajaTono.toFixed(1)} dB la señal); el agente lo pone ✓`)
}

// Efectos de clip: la sepia, el tono y el negativo salen en el MP4 con el mismo color que calcula el monitor (la matriz
// de CSS), y el desenfoque borra un borde nítido.
{
  const { ajustarClip, aplicarLook, matrizColor, ajustesDe, LOOKS } = await import('../src/shared/timeline.ts')
  const { aplicarOperaciones, validarOperaciones } = await import('../src/shared/chat.ts')
  const rojo = join(dir, 'rojo.mp4')
  // Mitad izquierda roja, mitad derecha azul: un color conocido y un borde nítido.
  ff(['-f', 'lavfi', '-i', 'color=c=0xC83232:s=320x360:d=1:r=30', '-f', 'lavfi', '-i', 'color=c=0x3232C8:s=320x360:d=1:r=30', '-filter_complex', 'hstack', '-c:v', 'libx264', '-pix_fmt', 'yuv444p', rojo])
  const p10 = { ...proyecto, source: { ...proyecto.source, path: rojo, duration: 1 }, medios: [] }
  const base = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 1 }], textos: [] }, 1, {})
  const mp4 = (carpeta) => join(dir, carpeta, 'timeline-prueba-original.mp4')
  const color = (ruta, x) => {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', '0.5', '-i', ruta, '-frames:v', '1', '-vf', `crop=40:40:${x}:160,scale=1:1:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' })
    return [...r.stdout.subarray(0, 3)]
  }
  const esperado = (rgb, a) => {
    const M = matrizColor(a) ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]
    let v = [0, 1, 2].map((i) => Math.min(255, Math.max(0, M[i * 3] * rgb[0] + M[i * 3 + 1] * rgb[1] + M[i * 3 + 2] * rgb[2])))
    if (a.invertir >= 0.5) v = v.map((x) => 255 - x)
    return v
  }
  // El color de partida, tal como sale sin efectos (la conversión de color del MP4 ya lo mueve un poco).
  const r0 = await exportarTimeline(p10, base, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-base'))
  assert.ok(r0.ok, r0.error)
  const partida = color(mp4('salidas-base'), 60)
  assert.ok(Math.abs(partida[0] - 200) < 6 && Math.abs(partida[1] - 50) < 6, `sin efectos, el color sale como entró (un rojo 200,50,50 da ${partida})`)
  let n = 10
  for (const [nombre, cambio] of [['sepia', { sepia: 1 }], ['tono', { tono: 90 }], ['sepia + tono', { sepia: 0.5, tono: -120 }], ['negativo', { invertir: 1 }]]) {
    const tl = ajustarClip(base, 'c1', cambio)
    const carpeta = `salidas${n++}`
    const r = await exportarTimeline(p10, tl, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, carpeta))
    assert.ok(r.ok, r.error)
    const visto = color(mp4(carpeta), 60)
    const quiero = esperado(partida, ajustesDe(tl.clips[0]))
    assert.ok(visto.every((v, i) => Math.abs(v - quiero[i]) < 8), `${nombre}: el MP4 da ${visto} y el monitor ${quiero.map(Math.round)}`)
  }
  // Desenfoque: en el borde entre el rojo y el azul, el color pasa a ser una mezcla.
  const borrosa = ajustarClip(base, 'c1', { desenfoque: 1 })
  const rb = await exportarTimeline(p10, borrosa, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-borrosa'))
  assert.ok(rb.ok, rb.error)
  const junto = color(mp4('salidas-borrosa'), 285)
  assert.ok(junto[2] > 70 && junto[0] > 70, `con desenfoque, junto al borde hay mezcla de rojo y azul (hay ${junto})`)
  // Un look sustituye al anterior, y el agente los pone con la op «color».
  const conLook = aplicarLook(aplicarLook(base, 'c1', LOOKS.find((l) => l.id === 'sepia').ajustes), 'c1', LOOKS.find((l) => l.id === 'bn').ajustes)
  assert.equal(conLook.clips[0].ajustes.sepia, undefined, 'un look nuevo quita el anterior')
  assert.equal(conLook.clips[0].ajustes.saturacion, 0)
  const ops = validarOperaciones([{ op: 'color', clip: 1, look: 'vintage' }, { op: 'color', clip: 1, desenfoque: 0.4 }, { op: 'pista', pista: 'musica', oculta: true }])
  const hecho = aplicarOperaciones(base, ops, { duracionFuente: 1, medios: {} })
  assert.ok(hecho.timeline.clips[0].ajustes.sepia > 0.5 && hecho.timeline.clips[0].ajustes.desenfoque === 0.4 && hecho.timeline.pistas.musica.oculta, `las ops del agente no se aplicaron: ${JSON.stringify(hecho)}`)
  console.log('efectos de clip (sepia, tono, negativo, desenfoque) iguales en el MP4; looks y ops del agente ✓')
}

// Fotogramas clave: el encuadre que viaja de un lado al otro y el brillo que baja salen en el MP4 como en el monitor.
{
  const { ajustarClip, ajustesEn, dividir, ponerClave, quitarClave, valorClave } = await import('../src/shared/timeline.ts')
  const { aplicarOperaciones, validarOperaciones } = await import('../src/shared/chat.ts')
  const dos = join(dir, 'dos.mp4')
  ff(['-f', 'lavfi', '-i', 'color=c=0xC83232:s=320x360:d=2:r=30', '-f', 'lavfi', '-i', 'color=c=0x3232C8:s=320x360:d=2:r=30', '-filter_complex', 'hstack', '-c:v', 'libx264', '-pix_fmt', 'yuv444p', dos])
  const p11 = { ...proyecto, source: { ...proyecto.source, path: dos, duration: 2 }, medios: [] }
  const base = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 2 }], textos: [] }, 2, {})
  const centro = (ruta, t) => {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', ruta, '-frames:v', '1', '-vf', 'crop=40:40:300:160,scale=1:1:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' })
    return [...r.stdout.subarray(0, 3)]
  }
  // El encuadre va de la izquierda (rojo) a la derecha (azul) con zoom 2.
  let viaja = ajustarClip(base, 'c1', { zoom: 2 })
  viaja = ponerClave(ponerClave(viaja, 'c1', 'cx', 0, 0), 'c1', 'cx', 2, 1)
  assert.ok(Math.abs(valorClave(viaja.clips[0].claves.cx, 1) - 0.5) < 0.001, 'a mitad de camino, el centro está en medio')
  assert.ok(Math.abs(ajustesEn(viaja.clips[0], 0.5).cx - 0.15625) < 0.001, 'entre dos claves cambia suave (acelera y frena)')
  assert.equal(normalizarTimeline(viaja, 2, {}).clips[0].claves.cx.length, 2, 'las claves sobreviven a guardar y abrir')
  const rv = await exportarTimeline(p11, viaja, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-claves'))
  assert.ok(rv.ok, rv.error)
  const mp4 = join(dir, 'salidas-claves', 'timeline-prueba-original.mp4')
  const [ini, fin] = [centro(mp4, 0.1), centro(mp4, 1.9)]
  assert.ok(ini[0] > 150 && ini[2] < 90, `al empezar, el centro del cuadro es rojo (es ${ini})`)
  assert.ok(fin[2] > 150 && fin[0] < 90, `al acabar, el centro del cuadro es azul (es ${fin})`)
  // Dividir conserva las claves en los dos trozos (van pegadas al material).
  const partida = dividir(viaja, 1)
  assert.ok(partida.clips.length === 2 && partida.clips.every((c) => c.claves?.cx?.length === 2), 'dividir conserva las claves')
  // El brillo que baja: al final, más oscuro.
  const oscurece = ponerClave(ponerClave(base, 'c1', 'brillo', 0, 0), 'c1', 'brillo', 2, -0.3)
  const ro = await exportarTimeline(p11, oscurece, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-claves2'))
  assert.ok(ro.ok, ro.error)
  const mp42 = join(dir, 'salidas-claves2', 'timeline-prueba-original.mp4')
  const izq = (t) => {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', mp42, '-frames:v', '1', '-vf', 'crop=40:40:60:160,scale=1:1:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' })
    return r.stdout[0]
  }
  assert.ok(izq(0.1) - izq(1.9) > 40, `con el brillo de 0 a -0,3, el final es más oscuro (${izq(0.1)} → ${izq(1.9)})`)
  // Quitar la última clave deja el ajuste fijo; y el agente las pone con la op «clave».
  const sin = quitarClave(quitarClave(oscurece, 'c1', 'brillo', 0), 'c1', 'brillo', 2)
  assert.equal(sin.clips[0].claves, undefined)
  const ops = validarOperaciones([{ op: 'clave', clip: 1, parametro: 'zoom', en: 0, valor: 1 }, { op: 'clave', clip: 1, parametro: 'zoom', en: 1, valor: 1.4 }])
  const hecho = aplicarOperaciones(base, ops, { duracionFuente: 2, medios: {} })
  assert.equal(hecho.timeline.clips[0].claves?.zoom?.length, 2, `la op clave no se aplicó: ${JSON.stringify(hecho.fallos)}`)
  console.log('fotogramas clave (encuadre y brillo) iguales en el MP4; se conservan al dividir y el agente los pone ✓')
}

// Claves de capa: un logo que va de izquierda a derecha y se desvanece sale en el MP4 donde lo pone el monitor.
{
  const { estadoCapa, ponerClaveCapa, quitarClaveCapa } = await import('../src/shared/timeline.ts')
  const { aplicarOperaciones, validarOperaciones } = await import('../src/shared/chat.ts')
  const negro = join(dir, 'negro2.mp4')
  ff(['-f', 'lavfi', '-i', 'color=c=black:s=640x360:d=2:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', negro])
  const p12 = { ...proyecto, source: { ...proyecto.source, path: negro, duration: 2 } }
  const medios12 = { m1: 0 }
  let tl = normalizarTimeline(
    { clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 2 }], textos: [], capas: [{ id: 'k', fuente: 'm1', inicio: 0, duracion: 2, x: 0.2, y: 0.5, ancho: 0.15, entrada: 'ninguna' }] },
    2,
    medios12
  )
  tl = ponerClaveCapa(tl, 'k', 'x', 0, 0.2, medios12)
  tl = ponerClaveCapa(tl, 'k', 'x', 2, 0.8, medios12)
  tl = ponerClaveCapa(tl, 'k', 'opacidad', 1.2, 1, medios12)
  tl = ponerClaveCapa(tl, 'k', 'opacidad', 2, 0, medios12)
  const capa = tl.capas[0]
  assert.ok(Math.abs(estadoCapa(capa, 1, false).x - 0.5) < 0.001, 'a mitad de camino, la capa está en medio')
  assert.ok(estadoCapa(capa, 1.6, false).opacidad < 0.6, 'la opacidad baja en sus claves')
  assert.equal(normalizarTimeline(tl, 2, medios12).capas[0].claves.x.length, 2, 'las claves de capa sobreviven a guardar y abrir')
  const r = await exportarTimeline(p12, tl, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-capa'))
  assert.ok(r.ok, r.error)
  const mp4 = join(dir, 'salidas-capa', 'timeline-prueba-original.mp4')
  // Dónde está lo rojo (el logo) en una fila del cuadro.
  const rojoEn = (t) => {
    const s = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', '-vf', 'crop=640:2:0:180', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' }).stdout
    let suma = 0
    let n = 0
    let max = 0
    for (let x = 0; x < 640; x++) {
      const r0 = s[x * 3]
      if (r0 > 60) {
        suma += x
        n++
      }
      max = Math.max(max, r0)
    }
    return { x: n ? suma / n / 640 : NaN, rojo: max }
  }
  for (const t of [0.3, 1.0]) {
    const visto = rojoEn(t).x
    const quiero = estadoCapa(capa, t, false).x
    assert.ok(Math.abs(visto - quiero) < 0.03, `a los ${t} s, el MP4 pone la capa en ${visto.toFixed(3)} y el monitor en ${quiero.toFixed(3)}`)
  }
  assert.ok(rojoEn(1.9).rojo < rojoEn(1.0).rojo - 80, `al final se desvanece (${rojoEn(1.0).rojo} → ${rojoEn(1.9).rojo})`)
  // Quitar las claves la deja fija; y el agente las pone con «clave_capa».
  const sin = quitarClaveCapa(quitarClaveCapa(tl, 'k', 'x', 0, medios12), 'k', 'x', 2, medios12)
  assert.equal(sin.capas[0].claves?.x, undefined)
  const ops = validarOperaciones([{ op: 'clave_capa', capa_n: 1, parametro: 'ancho', en: 0, valor: 0.1 }, { op: 'clave_capa', capa_n: 1, parametro: 'ancho', en: 1, valor: 0.4 }])
  const hecho = aplicarOperaciones(sin, ops, { duracionFuente: 2, medios: medios12 })
  assert.equal(hecho.timeline.capas[0].claves?.ancho?.length, 2, `la op clave_capa no se aplicó: ${JSON.stringify(hecho.fallos)}`)
  console.log('claves de capa (recorrido y desvanecer) iguales en el MP4; el agente las pone ✓')

  // Desenfoque animado: la capa empieza nítida y acaba borrosa (se ensancha y pierde fuerza en el MP4).
  let borr = normalizarTimeline(
    { clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 2 }], textos: [], capas: [{ id: 'k', fuente: 'm1', inicio: 0, duracion: 2, x: 0.5, y: 0.5, ancho: 0.15, entrada: 'ninguna' }] },
    2,
    medios12
  )
  borr = ponerClaveCapa(borr, 'k', 'desenfoque', 0, 0, medios12)
  borr = ponerClaveCapa(borr, 'k', 'desenfoque', 2, 1, medios12)
  assert.ok(Math.abs(estadoCapa(borr.capas[0], 1, false).desenfoque - 0.5) < 0.001, 'a mitad, el desenfoque va por la mitad')
  assert.equal(normalizarTimeline(borr, 2, medios12).capas[0].claves.desenfoque.length, 2, 'las claves de desenfoque sobreviven a guardar y abrir')
  const rb = await exportarTimeline(p12, borr, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-capa-borrosa'))
  assert.ok(rb.ok, rb.error)
  const mp4b = join(dir, 'salidas-capa-borrosa', 'timeline-prueba-original.mp4')
  const anchoRojo = (t) => {
    const s = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', mp4b, '-frames:v', '1', '-vf', 'crop=640:2:0:180', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' }).stdout
    let n = 0
    for (let x = 0; x < 640; x++) if (s[x * 3] > 8) n++
    return n
  }
  assert.ok(anchoRojo(1.9) > anchoRojo(0.1) + 6, `al final la capa está más difuminada (${anchoRojo(0.1)} → ${anchoRojo(1.9)} px)`)
  assert.ok(anchoRojo(1.0) > anchoRojo(0.1) && anchoRojo(1.0) < anchoRojo(1.9), `y a mitad, a medias (${anchoRojo(0.1)}, ${anchoRojo(1.0)}, ${anchoRojo(1.9)} px)`)
  console.log(`desenfoque animado de una capa en el MP4 (${anchoRojo(0.1)} → ${anchoRojo(1.0)} → ${anchoRojo(1.9)} px de ancho) ✓`)
}

// Varias pistas de video: dos capas que se pisan; la de la pista más alta queda encima aunque esté antes en la lista.
{
  const { capasEn, cambiarCapa } = await import('../src/shared/timeline.ts')
  const { aplicarOperaciones, validarOperaciones } = await import('../src/shared/chat.ts')
  const medios14 = { m1: 5, m2: 3 }
  const apiladas = normalizarTimeline(
    {
      clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 3 }],
      textos: [],
      capas: [
        { id: 'rojo', fuente: 'm1', inicio: 0, duracion: 3, x: 0.5, y: 0.5, ancho: 0.3, pista: 2 },
        { id: 'azul', fuente: 'm2', inicio: 0, duracion: 3, x: 0.5, y: 0.5, ancho: 0.5 }
      ]
    },
    4,
    medios14
  )
  assert.equal(apiladas.capas[0].pista, 2, 'la pista sobrevive a guardar y abrir')
  assert.deepEqual(capasEn(apiladas, 1).map((c) => c.id), ['azul', 'rojo'], 'el monitor pinta primero la pista 1 y encima la 2')
  const centro = async (tl, carpeta) => {
    const r = await exportarTimeline(proyecto, tl, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, carpeta))
    assert.ok(r.ok, r.error)
    const px = spawnSync('ffmpeg', ['-v', 'error', '-ss', '1', '-i', join(dir, carpeta, 'timeline-prueba-original.mp4'), '-frames:v', '1', '-vf', 'crop=4:4:318:178', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' }).stdout
    return px[0] > 150 && px[2] < 90 ? 'rojo' : px[2] > 150 && px[0] < 90 ? 'azul' : `otro (${px[0]},${px[1]},${px[2]})`
  }
  assert.equal(await centro(apiladas, 'salidas-pistas1'), 'rojo', 'en el MP4, la capa de la pista 2 tapa a la de la 1')
  // Al revés: se sube la azul a la pista 3 y pasa a tapar a la roja.
  const subida = cambiarCapa(apiladas, 'azul', { pista: 3 }, medios14)
  assert.equal(await centro(subida, 'salidas-pistas2'), 'azul', 'al subirla a la pista 3, la azul queda encima')
  assert.equal(cambiarCapa(subida, 'azul', { pista: 9 }, medios14).capas.find((c) => c.id === 'azul').pista, 9, 'las pistas de encima no tienen límite práctico')
  // Sin tope: la azul en la pista 9 y la roja en la 7 (más de 3 pistas), y el MP4 sigue el mismo orden que el monitor.
  const alta = cambiarCapa(cambiarCapa(subida, 'rojo', { pista: 7 }, medios14), 'azul', { pista: 9 }, medios14)
  assert.deepEqual(capasEn(alta, 1).map((c) => c.id), ['rojo', 'azul'], 'el monitor pinta la 7 y encima la 9')
  assert.equal(await centro(alta, 'salidas-pistas3'), 'azul', 'en el MP4, la pista 9 tapa a la 7')
  assert.equal(cambiarCapa(subida, 'azul', { pista: 1 }, medios14).capas.find((c) => c.id === 'azul').pista, undefined, 'la pista 1 no se guarda')
  const hecho = aplicarOperaciones(apiladas, validarOperaciones([{ op: 'cambiar_capa', capa_n: 2, pista: 3 }]), { duracionFuente: 4, medios: medios14 })
  assert.equal(hecho.timeline.capas[1].pista, 3, `el agente no pudo cambiar la pista: ${JSON.stringify(hecho.fallos)}`)
  console.log('varias pistas de video encima: la pista más alta tapa a las de abajo en el monitor y en el MP4; el agente las elige ✓')
}

// Color tipo Lumetri y Recortar/Transformar: el MP4 sale con la misma curva que el monitor y con la imagen movida.
{
  const { curvasColor, ajustesDe } = await import('../src/shared/timeline.ts')
  const gris = join(dir, 'gris.mp4')
  ff(['-f', 'lavfi', '-i', 'color=c=0x808080:s=640x360:d=2:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-color_range', 'tv', gris])
  const pg = { ...proyecto, source: { path: gris, width: 640, height: 360, fps: 30, duration: 2 }, medios: [] }
  const exportarCon = async (ajustes, carpeta) => {
    const tlc = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 2, ajustes }], textos: [] }, 2)
    const r = await exportarTimeline(pg, tlc, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, carpeta))
    assert.ok(r.ok, r.error)
    return (x, y) => [...spawnSync('ffmpeg', ['-v', 'error', '-ss', '1', '-i', join(dir, carpeta, 'timeline-prueba-original.mp4'), '-frames:v', '1', '-vf', `crop=8:8:${x}:${y},scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']).stdout]
  }
  const base = (await exportarCon(undefined, 'salidas-color0'))(316, 176)
  const exp = (await exportarCon({ exposicion: 1 }, 'salidas-color1'))(316, 176)
  // Lo que dice la curva (la misma del monitor) para ese gris.
  const curva = curvasColor({ ...ajustesDe(undefined), exposicion: 1 })
  const esperado = Math.round(curva.r[Math.round((base[0] / 255) * (curva.r.length - 1))] * 255)
  assert.ok(exp[0] > base[0] + 30, `la exposición +1 no aclaró: ${base} → ${exp}`)
  assert.ok(Math.abs(exp[0] - esperado) <= 8, `el MP4 no sigue la curva del monitor: ${exp[0]} en vez de ~${esperado}`)
  const calido = (await exportarCon({ temperatura: 1 }, 'salidas-color2'))(316, 176)
  // Lo mismo que el monitor (la curva cálida de ese gris), canal por canal.
  const curvaCalida = curvasColor({ ...ajustesDe(undefined), temperatura: 1 })
  const enCurva = (canal) => Math.round(canal[Math.round((base[0] / 255) * (canal.length - 1))] * 255)
  const calidoMonitor = [enCurva(curvaCalida.r), enCurva(curvaCalida.g), enCurva(curvaCalida.b)]
  assert.ok(calido[0] > calido[2] + 15, `la temperatura cálida no subió el rojo frente al azul: ${calido}`)
  assert.ok(calido.every((v, k) => Math.abs(v - calidoMonitor[k]) <= 5), `la temperatura cálida del MP4 no es la del monitor: ${calido} en vez de ~${calidoMonitor}`)
  const sombras = (await exportarCon({ sombras: 1, negros: 1 }, 'salidas-color3'))(316, 176)
  assert.ok(sombras[0] > base[0] + 10, `abrir sombras y negros no aclaró el gris medio: ${base} → ${sombras}`)
  console.log(`color tipo Lumetri en el MP4: exposición ${base[0]} → ${exp[0]} (curva del monitor: ${esperado}), cálido R${calido[0]}/B${calido[2]}, sombras ${sombras[0]} ✓`)

  // El color con fotogramas clave: la exposición sube de 0 a +1.5 a lo largo del clip.
  {
    const tlc = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 2, claves: { exposicion: [{ f: 0, v: 0 }, { f: 2, v: 1.5 }], temperatura: [{ f: 0, v: 0 }, { f: 2, v: 0.8 }] } }], textos: [] }, 2)
    const r = await exportarTimeline(pg, tlc, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-color-claves'))
    assert.ok(r.ok, r.error)
    const px = (t) => [...spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', join(dir, 'salidas-color-claves', 'timeline-prueba-original.mp4'), '-frames:v', '1', '-vf', 'crop=8:8:316:176,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']).stdout]
    const ini = px(0.05)
    const fin = px(1.9)
    const { valorClave } = await import('../src/shared/timeline.ts')
    const curvaFin = curvasColor({ ...ajustesDe(undefined), exposicion: valorClave([{ f: 0, v: 0 }, { f: 2, v: 1.5 }], 1.9), temperatura: valorClave([{ f: 0, v: 0 }, { f: 2, v: 0.8 }], 1.9) })
    const esperadoFin = Math.round(curvaFin.g[Math.round((base[1] / 255) * (curvaFin.g.length - 1))] * 255)
    assert.ok(Math.abs(ini[1] - base[1]) < 8, `al principio, el color como viene: ${ini} vs ${base}`)
    assert.ok(fin[1] > ini[1] + 30 && fin[0] > fin[2] + 15, `al final, más claro y cálido: ${ini} → ${fin}`)
    assert.ok(Math.abs(fin[1] - esperadoFin) <= 10, `al final, la curva del monitor: ${fin[1]} en vez de ~${esperadoFin}`)
    console.log(`color con fotogramas clave en el MP4: ${ini[1]} → ${fin[1]} (curva del monitor ${esperadoFin}), cálido al final ✓`)
  }
  const negro = (c) => c[0] < 30 && c[1] < 30 && c[2] < 30
  const grisV = (c) => c[0] > 90 && c[0] < 170
  const chica = await exportarCon({ escala: 0.5 }, 'salidas-mov1')
  assert.ok(negro(chica(20, 20)) && grisV(chica(316, 176)), `escala 50 %: debía quedar negro alrededor (${chica(20, 20)}) y la imagen al centro (${chica(316, 176)})`)
  const corrida = await exportarCon({ posx: 0.5 }, 'salidas-mov2')
  assert.ok(negro(corrida(100, 176)) && grisV(corrida(500, 176)), `posición → 50 %: la mitad izquierda debía quedar negra (${corrida(100, 176)}, ${corrida(500, 176)})`)
  const girada = await exportarCon({ giro: 45 }, 'salidas-mov3')
  assert.ok(negro(girada(2, 2)) && grisV(girada(316, 176)), `rotación 45°: las esquinas debían quedar negras (${girada(2, 2)})`)
  const recortada = await exportarCon({ recorteIzq: 0.25, recorteAba: 0.2 }, 'salidas-mov4')
  assert.ok(negro(recortada(60, 100)) && negro(recortada(400, 340)) && grisV(recortada(400, 100)), `recortar: el borde izquierdo y el de abajo debían quedar negros (${recortada(60, 100)}, ${recortada(400, 340)}, ${recortada(400, 100)})`)
  console.log('recortar y transformar en el MP4: escala, posición, rotación y recorte de bordes ✓')
  // Con fotogramas clave: se achica y se corre a una esquina mientras gira.
  {
    const tlk = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 2, claves: { escala: [{ f: 0, v: 1 }, { f: 2, v: 0.4 }], posx: [{ f: 0, v: 0 }, { f: 2, v: 0.25 }], giro: [{ f: 0, v: 0 }, { f: 2, v: 30 }] } }], textos: [] }, 2)
    const r = await exportarTimeline(pg, tlk, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-mov5'))
    assert.ok(r.ok, r.error)
    const px = (t, x, y) => [...spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', join(dir, 'salidas-mov5', 'timeline-prueba-original.mp4'), '-frames:v', '1', '-vf', `crop=8:8:${x}:${y},scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']).stdout]
    assert.ok(grisV(px(0.05, 20, 20)), `al empezar, la imagen llena el cuadro: ${px(0.05, 20, 20)}`)
    assert.ok(negro(px(1.9, 20, 20)) && negro(px(1.9, 100, 176)), `al final, chica y corrida a la derecha: ${px(1.9, 20, 20)} ${px(1.9, 100, 176)}`)
    assert.ok(grisV(px(1.9, 476, 176)), `al final, la imagen está a la derecha: ${px(1.9, 476, 176)}`)
    console.log('transformar con fotogramas clave en el MP4: se achica, se corre y gira cuadro a cuadro ✓')
  }
}

// Exportar solo entre la entrada y la salida, a 720p y en calidad ligera.
{
  const tlr = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 4 }], textos: [{ id: 't', inicio: 3, duracion: 1, texto: 'fin', posicion: 'abajo' }] }, 4)
  const r = await exportarTimeline(proyecto, tlr, dir, { formato: 'vertical', subtitulos: false, desde: 1, hasta: 3, resolucion: '720', calidad: 'ligera' }, () => {}, join(dir, 'salidas-tramo'))
  assert.ok(r.ok, r.error)
  const info = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', join(dir, 'salidas-tramo', 'timeline-prueba-vertical-tramo.mp4')], { encoding: 'utf8' })
  const d = JSON.parse(info.stdout)
  const v = d.streams.find((x) => x.width)
  assert.ok(Math.abs(Number(d.format.duration) - 2) < 0.15, `el tramo debía durar 2 s: ${d.format.duration}`)
  assert.equal(`${v.width}x${v.height}`, '720x1280', 'a 720p, el vertical sale 720×1280')
  console.log(`exportar entre la entrada y la salida: ${Number(d.format.duration).toFixed(2)} s, ${v.width}×${v.height} en calidad ligera ✓`)
}

// El volumen con fotogramas clave: el tono suena entero al principio y baja a casi nada al final.
{
  const tono = join(dir, 'tono.mp4')
  ff(['-f', 'lavfi', '-i', 'color=c=gray:s=320x180:d=3:r=30', '-f', 'lavfi', '-i', 'sine=f=440:d=3', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', tono])
  const pt = { ...proyecto, source: { path: tono, width: 320, height: 180, fps: 30, duration: 3 }, medios: [] }
  const tlv = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 3, clavesVolumen: [{ f: 0.5, v: 1 }, { f: 2.5, v: 0.1 }] }], textos: [] }, 3)
  assert.equal(tlv.clips[0].clavesVolumen.length, 2, 'las claves de volumen sobreviven a normalizar')
  const r = await exportarTimeline(pt, tlv, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-volclaves'))
  assert.ok(r.ok, r.error)
  const nivel = (desde) => Number(/mean_volume: (-?[\d.]+) dB/.exec(spawnSync('ffmpeg', ['-v', 'info', '-ss', String(desde), '-t', '0.3', '-i', join(dir, 'salidas-volclaves', 'timeline-prueba-original.mp4'), '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr)?.[1])
  const antes = nivel(0.1)
  const despues = nivel(2.6)
  assert.ok(antes - despues > 15, `el volumen debía bajar ~20 dB con sus claves: ${antes} → ${despues}`)
  console.log(`volumen con fotogramas clave en el MP4: ${antes} dB → ${despues} dB ✓`)
}

// Zonas tapadas: una difuminada (el detalle desaparece) y una en negro.
{
  const rejilla = join(dir, 'rejilla.mp4')
  ff(['-f', 'lavfi', '-i', 'testsrc2=s=640x360:d=2:r=30', '-vf', 'noise=alls=40:allf=u', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', rejilla])
  const pz = { ...proyecto, source: { path: rejilla, width: 640, height: 360, fps: 30, duration: 2 }, medios: [] }
  const exportarZ = async (zonas, carpeta) => {
    const tlz = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 2, zonas }], textos: [] }, 2)
    const r = await exportarTimeline(pz, tlz, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, carpeta))
    assert.ok(r.ok, r.error)
    return (x, y, w, h) => [...spawnSync('ffmpeg', ['-v', 'error', '-ss', '1', '-i', join(dir, carpeta, 'timeline-prueba-original.mp4'), '-frames:v', '1', '-vf', `crop=${w}:${h}:${x}:${y},format=gray`, '-f', 'rawvideo', '-']).stdout]
  }
  // El detalle fino: cuánto cambia cada píxel respecto del de al lado (un difuminado lo borra).
  const variacion = (px) => {
    let suma = 0
    for (let i = 1; i < px.length; i++) suma += Math.abs(px[i] - px[i - 1])
    return suma / (px.length - 1)
  }
  const sin = await exportarZ(undefined, 'salidas-zona0')
  const con = await exportarZ([{ x: 0.5, y: 0.5, ancho: 0.4, alto: 0.4, modo: 'desenfoque', fuerza: 1 }, { x: 0.12, y: 0.15, ancho: 0.15, alto: 0.2, modo: 'negro' }], 'salidas-zona1')
  const antes = variacion(sin(280, 150, 80, 60))
  const despues = variacion(con(280, 150, 80, 60))
  const negra = con(50, 40, 20, 20)
  assert.ok(despues < antes * 0.5, `la zona difuminada debía perder el detalle: ${antes.toFixed(1)} → ${despues.toFixed(1)}`)
  assert.ok(Math.max(...negra) < 30, `la zona en negro debía quedar negra: ${Math.max(...negra)}`)
  assert.ok(variacion(con(500, 280, 60, 40)) > antes * 0.5, 'fuera de las zonas, la imagen sigue igual')
  // Una zona negra que sigue algo: en 0.2 s está a la izquierda y en 1.8 s a la derecha.
  const sigue = await exportarZ([{ x: 0.2, y: 0.5, ancho: 0.1, alto: 0.15, modo: 'negro', recorrido: [{ f: 0, x: 0.2, y: 0.5 }, { f: 2, x: 0.8, y: 0.5 }] }], 'salidas-zona2')
  const negroEn = async (t, x) => {
    const px = [...spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', join(dir, 'salidas-zona2', 'timeline-prueba-original.mp4'), '-frames:v', '1', '-vf', `crop=10:10:${x}:175,format=gray`, '-f', 'rawvideo', '-']).stdout]
    return Math.max(...px) < 35
  }
  assert.ok((await negroEn(0.2, 160)) && !(await negroEn(0.2, 470)), 'al principio, la zona que sigue está a la izquierda')
  assert.ok((await negroEn(1.8, 470)) && !(await negroEn(1.8, 160)), 'al final, la zona que sigue está a la derecha')
  console.log(`zonas tapadas en el MP4: el detalle baja de ${antes.toFixed(1)} a ${despues.toFixed(1)} y la zona negra queda negra; una zona sigue su recorrido ✓`)
}

// Llenar el cuadro: una foto ancha en un video vertical lo cubre entero (sin franjas), y el zoom va sobre el cuadro
// lleno hacia su centro (cx), como en el monitor (object-fit: cover y la escala desde ese punto).
{
  const vertical = join(dir, 'vertical.mp4')
  ff(['-f', 'lavfi', '-i', 'color=c=black:s=360x640:d=1:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', vertical])
  // 1200×400: rojo hasta 560, blanco hasta 640 y azul el resto. Cubriendo 360×640 (×1,6) se ve de 487,5 a 712,5:
  // en el cuadro, rojo hasta ~116, blanco hasta ~244 y azul hasta 360.
  const ancha = join(dir, 'media', 'ancha.png')
  ff(['-f', 'lavfi', '-i', 'color=c=red:s=560x400', '-f', 'lavfi', '-i', 'color=c=white:s=80x400', '-f', 'lavfi', '-i', 'color=c=blue:s=560x400', '-filter_complex', 'hstack=3', '-frames:v', '1', ancha])
  const pl = { ...proyecto, source: { path: vertical, width: 360, height: 640, fps: 30, duration: 1 }, medios: [{ id: 'mf', ruta: ancha, tipo: 'imagen', conAudio: false, nombre: 'ancha.png', duracion: 0 }] }
  const exportarL = async (clip, carpeta) => {
    const tll = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'mf', entrada: 0, salida: 1, ...clip }], textos: [] }, 1, { mf: 5 })
    const r = await exportarTimeline(pl, tll, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, carpeta))
    assert.ok(r.ok, r.error)
    return (x, y) => [...spawnSync('ffmpeg', ['-v', 'error', '-ss', '0.5', '-i', join(dir, carpeta, 'timeline-prueba-original.mp4'), '-frames:v', '1', '-vf', `crop=6:6:${x}:${y},scale=1:1:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']).stdout]
  }
  const es = (px, c) => (c === 'negro' ? px.every((v) => v < 40) : c === 'blanco' ? px.every((v) => v > 200) : c === 'rojo' ? px[0] > 180 && px[2] < 80 : px[2] > 180 && px[0] < 80)
  const cabe = await exportarL({}, 'salidas-llenar0')
  assert.ok(es(cabe(177, 40), 'negro'), `sin llenar, la foto ancha deja franjas negras arriba: ${cabe(177, 40)}`)
  assert.equal(normalizarTimeline({ clips: [{ id: 'c1', fuente: 'mf', entrada: 0, salida: 1, llenar: true }], textos: [] }, 1, { mf: 5 }).clips[0].llenar, true, 'llenar sobrevive a guardar y abrir')
  const llena = await exportarL({ llenar: true }, 'salidas-llenar1')
  assert.ok(es(llena(177, 40), 'blanco') && es(llena(40, 600), 'rojo') && es(llena(310, 320), 'azul'), `llenando, cubre todo el cuadro: ${llena(177, 40)} ${llena(40, 600)} ${llena(310, 320)}`)
  // Zoom 2 hacia la izquierda (cx 0): se ven los primeros 180 px del cuadro lleno, al doble (rojo hasta ~232, blanco después).
  const izq = await exportarL({ llenar: true, ajustes: { zoom: 2, cx: 0 } }, 'salidas-llenar2')
  assert.ok(es(izq(150, 320), 'rojo') && es(izq(300, 320), 'blanco'), `zoom 2 a la izquierda: ${izq(150, 320)} ${izq(300, 320)}`)
  // Hacia la derecha (cx 1): los últimos 180 px (blanco hasta ~128, azul después).
  const der = await exportarL({ llenar: true, ajustes: { zoom: 2, cx: 1 } }, 'salidas-llenar3')
  assert.ok(es(der(50, 320), 'blanco') && es(der(250, 320), 'azul'), `zoom 2 a la derecha: ${der(50, 320)} ${der(250, 320)}`)
  // El agente del chat lo pone y lo quita con la op «llenar».
  const { aplicarOperaciones, validarOperaciones } = await import('../src/shared/chat.ts')
  const sinLlenar = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'mf', entrada: 0, salida: 1 }], textos: [] }, 1, { mf: 5 })
  const conOp = aplicarOperaciones(sinLlenar, validarOperaciones([{ op: 'llenar', clip: 1, llenar: true }]), { duracionFuente: 1, medios: {} })
  assert.equal(conOp.timeline.clips[0].llenar, true, `la op llenar no se aplicó: ${JSON.stringify(conOp.fallos)}`)
  assert.equal(aplicarOperaciones(conOp.timeline, validarOperaciones([{ op: 'llenar', clip: 1, llenar: false }]), { duracionFuente: 1, medios: {} }).timeline.clips[0].llenar, undefined)
  console.log('llenar el cuadro en el MP4: una foto ancha cubre el video vertical sin franjas, y el zoom va hacia su lado; el agente lo pone ✓')
}

// Mejorar la voz y el volumen para redes: un tono bajito sale a ~−14 LUFS; la voz realzada suena distinto.
{
  const bajo = join(dir, 'bajo.mp4')
  ff(['-f', 'lavfi', '-i', 'color=c=gray:s=320x180:d=4:r=30', '-f', 'lavfi', '-i', 'sine=f=300:d=4,volume=0.05', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', bajo])
  const pb = { ...proyecto, source: { path: bajo, width: 320, height: 180, fps: 30, duration: 4 }, medios: [] }
  const lufs = (ruta) => Number(/I:\s+(-?[\d.]+) LUFS/.exec(spawnSync('ffmpeg', ['-v', 'info', '-i', ruta, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }).stderr.split('Summary:').pop())?.[1])
  const tlb = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 4 }], textos: [] }, 4)
  const r1 = await exportarTimeline(pb, tlb, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-lufs0'))
  const r2 = await exportarTimeline(pb, tlb, dir, { formato: 'original', subtitulos: false, normalizar: true }, () => {}, join(dir, 'salidas-lufs1'))
  assert.ok(r1.ok && r2.ok, r1.error ?? r2.error)
  const sinN = lufs(join(dir, 'salidas-lufs0', 'timeline-prueba-original.mp4'))
  const conN = lufs(join(dir, 'salidas-lufs1', 'timeline-prueba-original.mp4'))
  assert.ok(Math.abs(conN + 14) < 2, `normalizado debía quedar cerca de −14 LUFS: ${sinN} → ${conN}`)
  const tlr = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 4, sonido: { realce: 1 } }], textos: [] }, 4)
  assert.equal(tlr.clips[0].sonido.realce, 1, 'el realce de voz sobrevive a normalizar')
  const r3 = await exportarTimeline(pb, tlr, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-realce'))
  assert.ok(r3.ok, r3.error)
  const realzado = lufs(join(dir, 'salidas-realce', 'timeline-prueba-original.mp4'))
  assert.ok(realzado > sinN + 1, `la voz realzada debía sonar más presente: ${sinN} → ${realzado}`)
  console.log(`volumen para redes: ${sinN} → ${conN} LUFS; mejorar voz: ${sinN} → ${realzado} LUFS ✓`)
}

// Rampa de velocidad: el brillo del cuadro dice de qué segundo de la fuente sale (sube 50 por segundo).
{
  const { largoClip, fuenteEnClip } = await import('../src/shared/timeline.ts')
  const reloj = join(dir, 'reloj.mp4')
  ff(['-f', 'lavfi', '-i', 'nullsrc=s=320x180:d=4:r=30,format=gray,geq=lum=20+50*T', '-c:v', 'libx264', '-crf', '8', '-pix_fmt', 'yuv420p', reloj])
  const pr = { ...proyecto, source: { path: reloj, width: 320, height: 180, fps: 30, duration: 4 }, medios: [] }
  const tlr = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 3, rampa: [{ f: 0, v: 2 }, { f: 1.5, v: 0.4 }, { f: 3, v: 0.4 }] }], textos: [] }, 4)
  const dura = largoClip(tlr.clips[0])
  const r = await exportarTimeline(pr, tlr, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-rampa'))
  assert.ok(r.ok, r.error)
  const mp4r = join(dir, 'salidas-rampa', 'timeline-prueba-original.mp4')
  const info = JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json', mp4r], { encoding: 'utf8' }).stdout)
  assert.ok(Math.abs(Number(info.format.duration) - dura) < 0.15, `la rampa debía durar ${dura.toFixed(2)} s: ${info.format.duration}`)
  const fuenteVista = (t) => {
    const px = [...spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', mp4r, '-frames:v', '1', '-vf', 'crop=20:20:150:80,format=gray,scale=1:1', '-f', 'rawvideo', '-']).stdout][0]
    return (px - 20) / 50
  }
  for (const t of [0.3, dura * 0.5, dura - 0.4]) {
    const esperado = fuenteEnClip(tlr.clips[0], t)
    const visto = fuenteVista(t)
    assert.ok(Math.abs(visto - esperado) < 0.15, `en ${t.toFixed(2)} s debía verse el segundo ${esperado.toFixed(2)} de la fuente: ${visto.toFixed(2)}`)
  }
  console.log(`rampa de velocidad en el MP4: 3 s de fuente en ${dura.toFixed(2)} s, cada cuadro del segundo que dice la curva ✓`)
}

// Un sonido recortado por su principio suena desde ese punto de su archivo (un tono que cambia de nota a los 1 s).
{
  const dos = join(dir, 'media', 'dos-notas.wav')
  ff(['-f', 'lavfi', '-i', 'sine=f=300:d=1', '-f', 'lavfi', '-i', 'sine=f=1200:d=1', '-filter_complex', '[0][1]concat=n=2:v=0:a=1', dos])
  const tls = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 2, mudo: true }], textos: [], sonidos: [{ id: 's', inicio: 0, duracion: 0.8, desde: 1.1, largo: 2, archivo: 'media/dos-notas.wav', nombre: 'dos', volumen: 1 }] }, 4)
  assert.equal(tls.sonidos[0].desde, 1.1, 'el recorte del sonido sobrevive a normalizar')
  const r = await exportarTimeline(proyecto, tls, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-sonrec'))
  assert.ok(r.ok, r.error)
  // La nota que suena al principio: si es la segunda (1200 Hz), el recorte funcionó.
  const agudo = Number(/mean_volume: (-?[\d.]+) dB/.exec(spawnSync('ffmpeg', ['-v', 'info', '-t', '0.6', '-i', join(dir, 'salidas-sonrec', 'timeline-prueba-original.mp4'), '-af', 'highpass=f=900,highpass=f=900,volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr)?.[1])
  const grave = Number(/mean_volume: (-?[\d.]+) dB/.exec(spawnSync('ffmpeg', ['-v', 'info', '-t', '0.6', '-i', join(dir, 'salidas-sonrec', 'timeline-prueba-original.mp4'), '-af', 'lowpass=f=500,lowpass=f=500,volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr)?.[1])
  assert.ok(agudo > grave + 15, `debía sonar la segunda nota (aguda): agudo ${agudo} dB, grave ${grave} dB`)
  console.log(`sonido recortado por su principio en el MP4: suena desde su segundo 1.1 (agudo ${agudo} dB frente a grave ${grave} dB) ✓`)
}

// Capas de ajuste: en su tramo, todo pasa a blanco y negro (y fuera de él, el color sigue).
{
  const tla = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 4 }], textos: [], capas: [{ id: 'k1', fuente: 'm1', inicio: 0, duracion: 4, x: 0.25, y: 0.5, ancho: 0.2 }], ajustesCapa: [{ id: 'a', inicio: 1, duracion: 2, ajustes: { saturacion: 0 } }] }, 4, { m1: 5, m2: 3 })
  assert.equal(tla.ajustesCapa.length, 1, 'la capa de ajuste sobrevive a normalizar')
  const r = await exportarTimeline(proyecto, tla, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-ajuste'))
  assert.ok(r.ok, r.error)
  const px = (t) => [...spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', join(dir, 'salidas-ajuste', 'timeline-prueba-original.mp4'), '-frames:v', '1', '-vf', 'crop=10:10:155:175,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']).stdout]
  const fuera = px(0.5)
  const dentro = px(2)
  assert.ok(fuera[0] > 150 && fuera[1] < 80, `fuera del tramo, el logo sigue rojo: ${fuera}`)
  assert.ok(Math.max(...dentro) - Math.min(...dentro) < 12, `dentro del tramo, el logo queda gris (sin color): ${dentro}`)
  console.log(`capa de ajuste en el MP4: el logo rojo ${fuera} queda gris ${dentro} solo en su tramo ✓`)
  // Solo el sonido: un WAV con la mezcla (el «ding» de la primera prueba en su segundo).
  const rs = await exportarTimeline(proyecto, tl, dir, { formato: 'original', subtitulos: false, soloAudio: 'wav' }, () => {}, join(dir, 'salidas-wav'))
  assert.ok(rs.ok && rs.output.endsWith('.wav'), rs.error ?? rs.output)
  const info = JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name:format=duration', '-of', 'json', rs.output], { encoding: 'utf8' }).stdout)
  assert.ok(info.streams.length === 1 && info.streams[0].codec_type === 'audio' && Math.abs(Number(info.format.duration) - 4) < 0.15, `el WAV debía ser solo audio de 4 s: ${JSON.stringify(info)}`)
  console.log(`exportar solo el sonido: WAV de ${Number(info.format.duration).toFixed(2)} s, sin video ✓`)
}

// Modos de fusión y capas que siguen algo: el MP4 mezcla y mueve la capa como el monitor.
{
  const { seguirConCapa, estadoCapa, MODOS_FUSION } = await import('../src/shared/timeline.ts')
  const { aplicarOperaciones, validarOperaciones } = await import('../src/shared/chat.ts')
  // Fondo: mitad izquierda gris medio (128), mitad derecha blanca. Capa: un cuadrado gris 100 que cubre el centro.
  const fondoF = join(dir, 'fondo-fusion.mp4')
  ff(['-f', 'lavfi', '-i', 'color=c=0x808080:s=320x360:d=1:r=30', '-f', 'lavfi', '-i', 'color=c=white:s=320x360:d=1:r=30', '-filter_complex', 'hstack', '-c:v', 'libx264', '-pix_fmt', 'yuv444p', fondoF])
  const gris = join(dir, 'media', 'gris.png')
  ff(['-f', 'lavfi', '-i', 'color=c=0x646464:s=400x400', '-frames:v', '1', gris])
  const p13 = { ...proyecto, source: { ...proyecto.source, path: fondoF, duration: 1 }, medios: [{ id: 'g', ruta: gris, tipo: 'imagen', conAudio: false, nombre: 'gris.png', duracion: 0 }] }
  const medios13 = { g: 0 }
  const leer = (ruta, x) => {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', '0.5', '-i', ruta, '-frames:v', '1', '-vf', `crop=20:20:${x}:170,scale=1:1:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' })
    return r.stdout[0]
  }
  // Lo que da cada modo con capa 100 sobre fondo 128 (izquierda) y 255 (derecha).
  const esperado = {
    multiplicar: (a, b) => (a * b) / 255,
    pantalla: (a, b) => 255 - ((255 - a) * (255 - b)) / 255,
    aclarar: (a, b) => Math.max(a, b),
    oscurecer: (a, b) => Math.min(a, b),
    diferencia: (a, b) => Math.abs(a - b),
    sumar: (a, b) => Math.min(255, a + b)
  }
  for (const [modo, f] of Object.entries(esperado)) {
    const tl = normalizarTimeline(
      { clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 1 }], textos: [], capas: [{ id: 'k', fuente: 'g', inicio: 0, duracion: 1, x: 0.5, y: 0.5, ancho: 0.5, entrada: 'ninguna', fusion: modo }] },
      1,
      medios13
    )
    assert.equal(tl.capas[0].fusion, modo, `el modo ${modo} sobrevive a guardar y abrir`)
    const carpeta = `salidas-fusion-${modo}`
    const r = await exportarTimeline(p13, tl, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, carpeta))
    assert.ok(r.ok, r.error)
    const mp4 = join(dir, carpeta, 'timeline-prueba-original.mp4')
    const izq = leer(mp4, 260)
    const der = leer(mp4, 360)
    const fuera = leer(mp4, 20)
    assert.ok(Math.abs(izq - f(100, 128)) < 10 && Math.abs(der - f(100, 255)) < 10, `${modo}: el MP4 da ${izq} y ${der}; el monitor ${Math.round(f(100, 128))} y ${Math.round(f(100, 255))}`)
    assert.ok(Math.abs(fuera - 128) < 6, `${modo}: fuera de la capa el fondo no cambia (${fuera})`)
  }
  assert.equal(MODOS_FUSION.length, 7)
  // Una capa que sigue algo: va por el camino del seguidor (en segundos de la fuente) con la distancia que tenía.
  const camino = [{ f: 0, x: 0.2, y: 0.5 }, { f: 0.5, x: 0.5, y: 0.5 }, { f: 1, x: 0.8, y: 0.5 }]
  let tl = normalizarTimeline(
    { clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 1 }], textos: [], capas: [{ id: 'k', fuente: 'g', inicio: 0, duracion: 1, x: 0.2, y: 0.3, ancho: 0.1, entrada: 'ninguna' }] },
    1,
    medios13
  )
  tl = seguirConCapa(tl, 'k', camino, { entrada: 0, inicio: 0 }, 0, medios13)
  const c = tl.capas[0]
  assert.ok(c.sigue && Math.abs(c.sigue.dy + 0.2) < 1e-3, 'conserva la distancia que tenía al objeto (0,2 más arriba)')
  assert.ok(Math.abs(estadoCapa(c, 0.75, false).x - 0.65) < 1e-3 && Math.abs(estadoCapa(c, 0.75, false).y - 0.3) < 1e-3, 'a los 0,75 s va entre dos puntos del camino')
  const negro3 = join(dir, 'negro3.mp4')
  ff(['-f', 'lavfi', '-i', 'color=c=black:s=640x360:d=1:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', negro3])
  const p14 = { ...p13, source: { ...p13.source, path: negro3 } }
  const r = await exportarTimeline(p14, tl, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-sigue'))
  assert.ok(r.ok, r.error)
  const mp4 = join(dir, 'salidas-sigue', 'timeline-prueba-original.mp4')
  const centroX = (t) => {
    const s = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', '-vf', 'crop=640:2:0:108', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' }).stdout
    let suma = 0
    let n = 0
    for (let x = 0; x < 640; x++) if (s[x * 3] > 50) (suma += x), n++
    return n ? suma / n / 640 : NaN
  }
  for (const t of [0.25, 0.75]) {
    const quiero = estadoCapa(c, t, false).x
    assert.ok(Math.abs(centroX(t) - quiero) < 0.03, `a los ${t} s el MP4 pone la capa que sigue en ${centroX(t).toFixed(3)} y el monitor en ${quiero.toFixed(3)}`)
  }
  // El agente pone el modo de fusión.
  const hecho = aplicarOperaciones(tl, validarOperaciones([{ op: 'cambiar_capa', capa_n: 1, fusion: 'pantalla' }]), { duracionFuente: 1, medios: medios13 })
  assert.equal(hecho.timeline.capas[0].fusion, 'pantalla', `la op no puso la fusión: ${JSON.stringify(hecho.fallos)}`)
  console.log('modos de fusión (6 medidos) y capa que sigue algo iguales en el MP4; el agente pone la fusión ✓')
}

// Efectos animados en un clip: la sepia que entra y el desenfoque que sube salen en el MP4 cuadro a cuadro.
{
  const { ponerClave, ajustesEn, matrizColor } = await import('../src/shared/timeline.ts')
  const rojo2 = join(dir, 'rojo2.mp4')
  ff(['-f', 'lavfi', '-i', 'color=c=0xC83232:s=320x360:d=2:r=30', '-f', 'lavfi', '-i', 'color=c=0x3232C8:s=320x360:d=2:r=30', '-filter_complex', 'hstack', '-c:v', 'libx264', '-pix_fmt', 'yuv444p', rojo2])
  const p15 = { ...proyecto, source: { ...proyecto.source, path: rojo2, duration: 2 }, medios: [] }
  let tl = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 2 }], textos: [] }, 2, {})
  tl = ponerClave(ponerClave(tl, 'c1', 'sepia', 0, 0), 'c1', 'sepia', 2, 1)
  tl = ponerClave(ponerClave(tl, 'c1', 'desenfoque', 0, 0), 'c1', 'desenfoque', 2, 1)
  const r = await exportarTimeline(p15, tl, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-efectos'))
  assert.ok(r.ok, r.error)
  const mp4 = join(dir, 'salidas-efectos', 'timeline-prueba-original.mp4')
  const color = (t, x) => {
    const o = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', '-vf', `crop=30:30:${x}:160,scale=1:1:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' }).stdout
    return [...o.subarray(0, 3)]
  }
  for (const t of [0.1, 1.0, 1.9]) {
    const M = matrizColor(ajustesEn(tl.clips[0], t))
    const quiero = M ? [0, 1, 2].map((q) => Math.min(255, M[q * 3] * 200 + M[q * 3 + 1] * 50 + M[q * 3 + 2] * 50)) : [200, 50, 50]
    const visto = color(t, 40)
    assert.ok(visto.every((v, q) => Math.abs(v - quiero[q]) < 12), `sepia animada a los ${t} s: el MP4 da ${visto} y el monitor ${quiero.map(Math.round)}`)
  }
  // El desenfoque sube: junto al borde rojo/azul, al principio nítido y al final mezclado.
  const borde = (t) => color(t, 296)
  assert.ok(borde(0.1)[2] < 80 && borde(1.9)[2] > 70, `el desenfoque animado sube (azul junto al borde ${borde(0.1)[2]} → ${borde(1.9)[2]})`)
  console.log('efectos animados (sepia y desenfoque) cuadro a cuadro en el MP4 ✓')
}

// Curvas dibujadas a mano: la curva de luz y la del azul salen en el MP4 con los valores que calcula el monitor.
{
  const { cambiarCurva, curvasDeClip, ajustesDe, curvaPuntos } = await import('../src/shared/timeline.ts')
  const { aplicarOperaciones, validarOperaciones } = await import('../src/shared/chat.ts')
  const grisM = join(dir, 'gris-medio.mp4')
  ff(['-f', 'lavfi', '-i', 'color=c=0x808080:s=640x360:d=1:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv444p', grisM])
  const p16 = { ...proyecto, source: { ...proyecto.source, path: grisM, duration: 1 }, medios: [] }
  let tl = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 1 }], textos: [] }, 1, {})
  tl = cambiarCurva(tl, 'c1', 'rgb', [[0.5, 0.7]])
  tl = cambiarCurva(tl, 'c1', 'b', [[0.5, 0.3]])
  assert.ok(Math.abs(curvaPuntos([[0.5, 0.7]])[16] - 0.7) < 0.01, 'la curva pasa por su punto')
  assert.ok(curvaPuntos([[0.25, 0.2], [0.75, 0.8]]).every((v, i, a) => i === 0 || v >= a[i - 1]), 'una S no se pasa: siempre sube')
  assert.equal(normalizarTimeline(tl, 1, {}).clips[0].curvas.b.length, 1, 'las curvas sobreviven a guardar y abrir')
  const c = curvasDeClip(tl.clips[0], ajustesDe(tl.clips[0]))
  const quiero = [c.r[16], c.g[16], c.b[16]].map((v) => v * 255)
  const r = await exportarTimeline(p16, tl, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-curvas'))
  assert.ok(r.ok, r.error)
  const o = spawnSync('ffmpeg', ['-v', 'error', '-ss', '0.5', '-i', join(dir, 'salidas-curvas', 'timeline-prueba-original.mp4'), '-frames:v', '1', '-vf', 'crop=40:40:300:160,scale=1:1:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' }).stdout
  const visto = [...o.subarray(0, 3)]
  assert.ok(visto.every((v, i) => Math.abs(v - quiero[i]) < 10), `curvas: el MP4 da ${visto} y el monitor ${quiero.map(Math.round)}`)
  assert.ok(visto[0] > 160 && visto[0] - visto[2] > 25, `la luz sube y el azul queda por debajo (${visto})`)
  const hecho = aplicarOperaciones(normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 1 }], textos: [] }, 1, {}), validarOperaciones([{ op: 'curva', clip: 1, canal: 'rgb', puntos: [[0.25, 0.2], [0.75, 0.8]] }]), { duracionFuente: 1, medios: {} })
  assert.equal(hecho.timeline.clips[0].curvas?.rgb?.length, 2, `la op curva no se aplicó: ${JSON.stringify(hecho.fallos)}`)
  console.log('curvas dibujadas (luz y azul) iguales en el MP4; el agente las pone ✓')
}

// LUT 3D (.cube): un look que cruza los canales sale en el MP4 con el color que calcula el monitor (trilineal), al
// 100 % y al 50 %.
{
  const { ponerLut } = await import('../src/shared/timeline.ts')
  const { leerCube, escribirCube, aplicarLut, mezclarLut } = await import('../src/shared/lut.ts')
  const { aplicarOperaciones, validarOperaciones } = await import('../src/shared/chat.ts')
  // Un LUT de 17³ que no se puede hacer con curvas: el rojo de salida sale del azul de entrada, y el azul del verde.
  const n = 17
  const filas = ['TITLE "prueba"', `LUT_3D_SIZE ${n}`]
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) {
    const R0 = r / (n - 1), G0 = g / (n - 1), B0 = b / (n - 1)
    filas.push(`${(0.3 * R0 + 0.7 * B0).toFixed(6)} ${G0.toFixed(6)} ${(0.5 * G0 + 0.5 * B0).toFixed(6)}`)
  }
  mkdirSync(join(dir, 'media', 'luts'), { recursive: true })
  const cube = filas.join(String.fromCharCode(10)) + String.fromCharCode(10)
  const { writeFileSync: escribe } = await import('node:fs')
  escribe(join(dir, 'media', 'luts', 'cruce.cube'), cube)
  const lut = leerCube(cube)
  assert.equal(lut.tamano, 17)
  assert.equal(leerCube(escribirCube(lut)).datos.length, lut.datos.length, 'escribir y volver a leer da el mismo LUT')
  const rojo3 = join(dir, 'rojo3.mp4')
  ff(['-f', 'lavfi', '-i', 'color=c=0xC85032:s=640x360:d=1:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv444p', rojo3])
  const p17 = { ...proyecto, source: { ...proyecto.source, path: rojo3, duration: 1 }, medios: [] }
  const base = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 1 }], textos: [] }, 1, {})
  const leer = (carpeta) => {
    const o = spawnSync('ffmpeg', ['-v', 'error', '-ss', '0.5', '-i', join(dir, carpeta, 'timeline-prueba-original.mp4'), '-frames:v', '1', '-vf', 'crop=40:40:300:160,scale=1:1:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' }).stdout
    return [...o.subarray(0, 3)]
  }
  // El color sin LUT, tal como sale (punto de partida de lo que calcula el monitor).
  const r0 = await exportarTimeline(p17, base, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'salidas-lut0'))
  assert.ok(r0.ok, r0.error)
  const partida = leer('salidas-lut0').map((v) => v / 255)
  for (const k of [1, 0.5]) {
    const tl = ponerLut(base, 'c1', { archivo: 'media/luts/cruce.cube', nombre: 'cruce', intensidad: k })
    assert.equal(normalizarTimeline(tl, 1, {}).clips[0].lut.intensidad, k, 'el LUT sobrevive a guardar y abrir')
    const carpeta = `salidas-lut-${k}`
    const r = await exportarTimeline(p17, tl, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, carpeta))
    assert.ok(r.ok, r.error)
    const visto = leer(carpeta)
    const quiero = aplicarLut(mezclarLut(lut, k), partida).map((v) => v * 255)
    assert.ok(visto.every((v, i) => Math.abs(v - quiero[i]) < 8), `LUT al ${k * 100} %: el MP4 da ${visto} y el monitor ${quiero.map(Math.round)}`)
  }
  // El agente cambia la intensidad del LUT que hay, y no puede inventarse uno.
  const conLut = ponerLut(base, 'c1', { archivo: 'media/luts/cruce.cube', nombre: 'cruce', intensidad: 1 })
  const hecho = aplicarOperaciones(conLut, validarOperaciones([{ op: 'lut', clip: 1, intensidad: 0.4 }]), { duracionFuente: 1, medios: {} })
  assert.equal(hecho.timeline.clips[0].lut.intensidad, 0.4, `la op lut no se aplicó: ${JSON.stringify(hecho.fallos)}`)
  const sin = aplicarOperaciones(base, validarOperaciones([{ op: 'lut', intensidad: 0.4 }]), { duracionFuente: 1, medios: {} })
  assert.ok(sin.fallos.length && !sin.timeline.clips[0].lut, 'sin LUT cargado, el agente no pone ninguno')
  assert.throws(() => leerCube(['LUT_1D_SIZE 4', '0 0 0'].join(String.fromCharCode(10))), /1D/)
  console.log('LUT 3D (.cube) igual en el MP4 que en el monitor, al 100 % y al 50 % ✓')
}

// Cristal de un gráfico por capas: en el MP4, lo de debajo se ve desenfocado dentro del cristal y nítido fuera (como en
// el monitor, con backdrop-filter). Con "desenfoque": 0, nítido también dentro.
{
  const { margenCapas, normalizarGrafico, zonasCristal } = await import('../src/shared/grafico.ts')
  const rayas = join(dir, 'rayas.mp4')
  ff(['-f', 'lavfi', '-i', 'color=c=black:s=640x360:d=1:r=30', '-vf', "format=gray,geq=lum='255*gt(mod(X,8),3)'", '-c:v', 'libx264', '-pix_fmt', 'yuv420p', rayas])
  const exportarCristal = async (desenfoque, carpeta) => {
    const grafico = normalizarGrafico({
      lienzo: { ancho: 400, alto: 200 },
      capas: [{ tipo: 'forma', forma: 'rectangulo', radio: 30, x: 200, y: 100, ancho: 400, alto: 200, cristal: { tinte: '#ffffff', opacidad: 0, desenfoque } }]
    })
    const pad = margenCapas(grafico.capas, grafico.lienzo)
    const W = 400 + 2 * pad
    const H = 200 + 2 * pad
    const png = join(dir, 'media', `cristal-${carpeta}.png`)
    ff(['-f', 'lavfi', '-i', `color=c=black@0:s=${W}x${H},format=rgba`, '-frames:v', '1', png])
    const pc = { ...proyecto, source: { ...proyecto.source, path: rayas, duration: 1 }, medios: [{ id: 'g1', ruta: png, tipo: 'imagen', conAudio: false, nombre: 'cristal.png', duracion: 0, ancho: W, alto: H }] }
    const tlc = normalizarTimeline(
      { clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 1 }], textos: [], capas: [{ id: 'g', fuente: 'g1', inicio: 0, duracion: 1, x: 0.5, y: 0.5, ancho: 0.6 * (W / 400), entrada: 'ninguna', grafico }] },
      1,
      { g1: 0 }
    )
    assert.ok(tlc.capas[0].grafico, 'el diseño del gráfico sigue en la capa')
    const r = await exportarTimeline(pc, tlc, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, carpeta))
    assert.ok(r.ok, r.error)
    const fila = spawnSync('ffmpeg', ['-v', 'error', '-ss', '0.5', '-i', join(dir, carpeta, 'timeline-prueba-original.mp4'), '-frames:v', '1', '-vf', 'crop=640:1:0:180,format=gray', '-f', 'rawvideo', '-'], { encoding: 'buffer' }).stdout
    // Cuánto cambia de un píxel al siguiente (las rayas nítidas cambian mucho; desenfocadas, casi nada).
    const contraste = (a, b) => {
      let s = 0
      for (let x = a; x < b; x++) s += Math.abs(fila[x + 1] - fila[x])
      return s / (b - a)
    }
    return { dentro: contraste(280, 360), fuera: contraste(10, 90) }
  }
  const z = zonasCristal(normalizarGrafico({ lienzo: { ancho: 400, alto: 200 }, capas: [{ tipo: 'forma', forma: 'rectangulo', x: 200, y: 100, ancho: 400, alto: 200, cristal: { tinte: '#ffffff' } }] }))
  assert.equal(z.length, 1, 'sin "desenfoque", el cristal desenfoca (24 por defecto)')
  const borroso = await exportarCristal(24, 'salidas-cristal')
  const nitido = await exportarCristal(0, 'salidas-cristal0')
  assert.ok(borroso.fuera > 40, `fuera del cristal, las rayas siguen nítidas (${borroso.fuera.toFixed(1)})`)
  assert.ok(borroso.dentro < borroso.fuera / 4, `dentro del cristal, lo de detrás sale desenfocado (${borroso.dentro.toFixed(1)} frente a ${borroso.fuera.toFixed(1)})`)
  assert.ok(nitido.dentro > 40, `con "desenfoque": 0, nítido también dentro (${nitido.dentro.toFixed(1)})`)
  console.log(`cristal de un gráfico: desenfoca lo de detrás en el MP4 (${borroso.dentro.toFixed(1)} dentro, ${borroso.fuera.toFixed(1)} fuera) ✓`)

  // La máscara del MP4 (geq) y la del kit (numpy) son la misma: girada, con esquinas y con una elipse.
  const { expresionCristal } = await import('../src/main/exportar.ts')
  const zonasP = [
    { x: 0.45, y: 0.5, w: 0.6, h: 0.5, rx: 0.08, ry: 0.16, elipse: false, giro: 25, desenfoque: 0.02 },
    { x: 0.8, y: 0.3, w: 0.2, h: 0.4, rx: 0, ry: 0, elipse: true, giro: 0, desenfoque: 0.02 }
  ]
  const Wp = 120
  const Hp = 60
  const geq = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${Wp}x${Hp}`, '-vf', `format=rgba,geq=r=255:g=255:b=255:a='255*${expresionCristal(zonasP, Wp, Hp)}',format=rgba,alphaextract,format=gray`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { encoding: 'buffer' })
  assert.equal(geq.status, 0, String(geq.stderr))
  const py = spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['-I', '-c', `import sys, json; sys.path.insert(0, sys.argv[1]); import kit; print(json.dumps(kit.mascara_cristal(kit.leer_cristal(json.loads(sys.argv[2])), ${Wp}, ${Hp}).ravel().tolist()))`, join(process.cwd(), 'python', 'kit'), JSON.stringify(zonasP)], { encoding: 'utf8' })
  assert.equal(py.status, 0, py.stderr)
  const delKit = JSON.parse(py.stdout)
  let peor = 0
  let llenos = 0
  for (let k = 0; k < Wp * Hp; k++) {
    peor = Math.max(peor, Math.abs(delKit[k] - geq.stdout[k]))
    if (geq.stdout[k] > 128) llenos++
  }
  assert.ok(llenos > Wp * Hp * 0.15 && llenos < Wp * Hp * 0.6, `la máscara cubre los cristales (${llenos} píxeles)`)
  assert.ok(peor <= 8, `la máscara del kit y la del MP4 coinciden (diferencia ${peor})`)
  console.log('cristal: la máscara del kit es la misma que la del MP4 ✓')
}

// Doce cortes de 5,7 cuadros. Si cada clip redondea por separado, el azul empieza tres cuadros tarde.
{
  const clips = Array.from({ length: 12 }, (_, i) => ({ id: 'fraccion-' + i, fuente: 'principal', entrada: 0, salida: 0.19 }))
  clips.push({ id: 'azul', fuente: 'm2', entrada: 0, salida: 0.72 })
  const t = normalizarTimeline({ clips, textos: [] }, 4, { m2: 3 })
  const r = await exportarTimeline(proyecto, t, dir, { formato: 'original', subtitulos: false }, () => {}, join(dir, 'cortes'))
  assert.ok(r.ok, r.error)
  const pixels = spawnSync('ffmpeg', ['-v', 'error', '-i', r.output, '-vf', 'scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'])
  assert.equal(pixels.status, 0)
  const azul = Array.from(pixels.stdout).filter((_, i) => i % 3 === 2)
  assert.equal(azul.findIndex(v => v > 150), Math.ceil(12 * 0.19 * 30))
  assert.equal(azul.length, 90)
  console.log('Cortes entre fotogramas sin desfase acumulado ✓')
}

rmSync(dir, { recursive: true, force: true })
console.log('exportar: ok')
