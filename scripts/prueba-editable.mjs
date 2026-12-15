// El proyecto editable para Premiere y DaVinci Resolve (src/shared/intercambio.ts): el XML de Final Cut Pro 7 que
// importan los dos. Comprueba los tiempos en cuadros, las pistas, los fundidos, las capas, la música repetida, la
// narración, las marcas y las rutas (de Windows y de Mac). No hace falta FFmpeg ni la app.
// Con FFmpeg, además, exporta de verdad un proyecto pequeño y mira que los textos salgan con transparencia.
// npm run prueba:editable
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { armarXmeml, urlDeArchivo } = await import('../src/shared/intercambio.ts')

// Rutas como las quieren los dos editores.
assert.equal(urlDeArchivo('C:\\Users\\Ana\\Mis videos\\toma 1.mp4'), 'file://localhost/C%3a/Users/Ana/Mis%20videos/toma%201.mp4')
assert.equal(urlDeArchivo('/Users/ana/Videos/año.mov'), 'file://localhost/Users/ana/Videos/a%C3%B1o.mov')

const principal = { ruta: '/v/toma.mp4', nombre: 'toma.mp4', duracion: 60, ancho: 1920, alto: 1080, conVideo: true, conAudio: true }
const logo = { ruta: '/v/logo.png', nombre: 'logo.png', duracion: 0, ancho: 400, alto: 400, imagen: true, conVideo: true, conAudio: false }
const cancion = { ruta: '/p/media/cancion.mp3', nombre: 'cancion.mp3', duracion: 4, conVideo: false, conAudio: true }
const voz = { ruta: '/p/media/voz1.mp3', nombre: 'voz1.mp3', duracion: 2, conVideo: false, conAudio: true }
const textos = { ruta: '/p/editable/textos.mov', nombre: 'textos.mov', duracion: 10, ancho: 1920, alto: 1080, conVideo: true, conAudio: false }

const timeline = {
  version: 1,
  clips: [
    { id: 'a', fuente: 'principal', entrada: 2, salida: 6 },
    { id: 'b', fuente: 'principal', entrada: 10, salida: 14, fundido: 0.5, velocidad: 2 },
    { id: 'c', fuente: 'principal', entrada: 20, salida: 24, mudo: true, ajustes: { zoom: 1.5 } }
  ],
  textos: [],
  capas: [{ id: 'l', fuente: 'logo', inicio: 1, duracion: 3, x: 0.75, y: 0.25, ancho: 0.2 }],
  musica: { archivo: 'media/cancion.mp3', nombre: 'Canción', volumen: 0.5, ducking: true },
  voces: [{ id: 'v', inicio: 3, duracion: 2, archivo: 'media/voz1.mp3', texto: 'hola' }],
  marcadores: [{ id: 'm', t: 5, nombre: 'Gancho' }]
}

const { xml, avisos } = armarXmeml({
  nombre: 'Mi <video>',
  fps: 30,
  ancho: 1920,
  alto: 1080,
  timeline,
  medios: { principal, logo },
  audios: { 'media/cancion.mp3': cancion, 'media/voz1.mp3': voz },
  textos
})

assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'), 'cabecera XML')
assert.ok(xml.includes('<xmeml version="5">'), 'xmeml 5')
assert.ok(xml.includes('<name>Mi &lt;video&gt;</name>'), 'nombre escapado')
// 4 s + 2 s (4 s a velocidad 2) + 4 s = 10 s = 300 cuadros.
assert.ok(xml.includes('<duration>300</duration>'), 'duración de la secuencia')
// Clip a: 0–120, entra en el cuadro 60 de la fuente.
assert.ok(xml.includes('<start>0</start><end>120</end><in>60</in><out>180</out>'), 'clip a')
// Clip b, a velocidad 2: dura 60 cuadros y lleva el cambio de velocidad.
assert.ok(xml.includes('<start>120</start><end>180</end>'), 'clip b')
assert.ok(xml.includes('<value>200</value>'), 'velocidad 200 %')
// Su fundido: un fundido cruzado centrado en el corte (cuadro 120, 15 cuadros).
assert.ok(xml.includes('<transitionitem><start>113</start><end>128</end><alignment>center</alignment>'), 'fundido')
assert.ok(xml.includes('Cross Dissolve'), 'efecto del fundido')
// Clip c: con zoom (150 %) y mudo (sin su sonido).
assert.ok(xml.includes('<start>180</start><end>300</end>'), 'clip c')
assert.ok(xml.includes('<value>150</value>'), 'zoom del clip c')
const audioPrincipal = xml.split('<audio><numOutputChannels>')[1].split('</track>')[0]
assert.equal((audioPrincipal.match(/<clipitem /g) ?? []).length, 2, 'el clip mudo no suena')

// El archivo se describe una vez y luego se nombra.
assert.equal((xml.match(/<pathurl>file:\/\/localhost\/v\/toma.mp4<\/pathurl>/g) ?? []).length, 1, 'un solo <file> completo')
assert.ok(xml.includes('<file id="archivo-1"/>'), 'referencias al archivo')

// La capa: escala 0.2 × 1920 / 400 = 96 %, centrada a la derecha y arriba.
assert.ok(xml.includes('<value>96</value>'), 'escala de la capa')
assert.ok(xml.includes('<horiz>0.25</horiz><vert>-0.25</vert>'), 'posición de la capa')
assert.ok(xml.includes('<start>30</start><end>120</end>'), 'tiempo de la capa')

// Los textos, encima de todo y en todo el video.
const pistasVideo = xml.split('</video><audio><numOutputChannels>')[0]
const ultimaPista = pistasVideo.split('<track>').pop()
assert.ok(ultimaPista.includes('<name>Textos</name>'), 'los textos van en la pista de arriba')

// La música de 4 s se repite en 10 s: 3 clips (4 + 4 + 2), a volumen 0,5.
assert.equal((xml.match(/<name>Canción<\/name>/g) ?? []).length, 3, 'música repetida')
assert.ok(xml.includes('<start>240</start><end>300</end><in>0</in><out>60</out>'), 'última vuelta de la música')
assert.ok(xml.includes('<value>0.5</value>'), 'volumen de la música')

// La narración en su segundo.
assert.ok(xml.includes('<start>90</start><end>150</end>'), 'narración')
// La marca.
assert.ok(xml.includes('<marker><name>Gancho</name><comment></comment><in>150</in><out>-1</out></marker>'), 'marca')

// Lo que no pasa queda dicho.
assert.ok(avisos.some((a) => a.includes('ducking')), 'aviso del ducking')

// 29,97: base 30 con NTSC.
const ntsc = armarXmeml({ nombre: 'x', fps: 29.97, ancho: 1080, alto: 1920, timeline: { version: 1, clips: [timeline.clips[0]], textos: [] }, medios: { principal }, audios: {} })
assert.ok(ntsc.xml.includes('<timebase>30</timebase><ntsc>TRUE</ntsc>'), 'NTSC')
// Material horizontal en un cuadro vertical: cabe entero (1080 / 1920 = 56,25 %).
assert.ok(ntsc.xml.includes('<value>56.25</value>'), 'encaje en vertical')

// ----- De punta a punta, con FFmpeg de verdad -----
const ffmpeg = process.env.RECORTE_FFMPEG ?? 'ffmpeg'
if (spawnSync(ffmpeg, ['-version']).status !== 0) {
  console.log('editable: el XML sale bien (sin FFmpeg no pruebo los textos con transparencia)')
  process.exit(0)
}
const { exportarEditable } = await import('../src/main/exportarEditable.ts')
const dir = mkdtempSync(join(tmpdir(), 'recorte-editable-'))
try {
  const fuente = join(dir, 'fuente.mp4')
  const carpeta = join(dir, 'proyecto')
  mkdirSync(join(carpeta, 'media'), { recursive: true })
  const hecho = (args) => assert.equal(spawnSync(ffmpeg, ['-v', 'error', '-y', ...args]).status, 0, args.join(' '))
  hecho(['-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=6', '-f', 'lavfi', '-i', 'sine=f=440:d=6', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', fuente])
  hecho(['-f', 'lavfi', '-i', 'sine=f=220:d=2', join(carpeta, 'media', 'musica.wav')])
  const proyecto = { id: 'p', name: 'Prueba', source: { path: fuente, name: 'fuente.mp4', duration: 6, width: 640, height: 360, fps: 30 }, brand: { primary: '#ff0000' }, medios: [] }
  const tl = {
    version: 1,
    clips: [
      { id: 'a', fuente: 'principal', entrada: 0, salida: 2 },
      { id: 'b', fuente: 'principal', entrada: 3, salida: 5, fundido: 0.4 }
    ],
    textos: [{ id: 't', inicio: 0.5, duracion: 2, texto: 'Hola editable', posicion: 'abajo' }],
    musica: { archivo: 'media/musica.wav', nombre: 'Música', volumen: 0.4, ducking: false }
  }
  const r = await exportarEditable(proyecto, tl, carpeta, { formato: 'original', subtitulos: false, destino: join(dir, 'salida') }, () => {})
  assert.ok(r.ok && r.carpeta && existsSync(r.carpeta), r.error)
  const archivos = readdirSync(r.carpeta).sort()
  assert.deepEqual(archivos, ['LEEME.txt', 'Prueba editable-textos.mov', 'Prueba editable-textos.srt', 'Prueba editable.xml'])
  const xmlReal = readFileSync(join(r.carpeta, 'Prueba editable.xml'), 'utf8')
  assert.ok(xmlReal.includes('Prueba%20editable-textos.mov'), 'el XML usa el video de textos')
  assert.equal((xmlReal.match(/<name>Música<\/name>/g) ?? []).length, 2, 'la música de 2 s se repite en 4 s')
  assert.ok(readFileSync(join(r.carpeta, 'Prueba editable-textos.srt'), 'utf8').includes('Hola editable'), 'el .srt tiene el texto')
  // El video de textos: ProRes 4444 con transparencia, 4 s, y con el texto en el canal alfa.
  const mov = join(r.carpeta, 'Prueba editable-textos.mov')
  const info = spawnSync(process.env.RECORTE_FFPROBE ?? 'ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,pix_fmt,nb_frames', '-of', 'csv=p=0', mov], { encoding: 'utf8' }).stdout.trim()
  assert.ok(info.startsWith('prores,yuva444p'), `video de textos con alfa: ${info}`)
  assert.ok(info.endsWith(',120'), `dura 4 s: ${info}`)
  // El canal alfa crudo, en 8 bits: el más opaco de sus puntos (0 = todo transparente). Se lee como gris para que
  // FFmpeg no lo pase a YUV de rango limitado (desde FFmpeg 8, ahí el 0 se vuelve 16).
  const alfa = (seg) => {
    const r = spawnSync(ffmpeg, ['-v', 'error', '-ss', String(seg), '-i', mov, '-vf', 'alphaextract', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 64 * 1024 * 1024 })
    assert.equal(r.status, 0, String(r.stderr))
    return r.stdout.reduce((m, v) => Math.max(m, v), 0)
  }
  assert.ok(alfa(1) > 200, 'con texto: el texto es opaco')
  assert.equal(alfa(3.5), 0, 'sin texto: todo transparente')
} finally {
  rmSync(dir, { recursive: true, force: true })
}

console.log('editable: el XML para Premiere y DaVinci sale bien, y los textos con transparencia también')
