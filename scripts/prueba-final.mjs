// El final del video, con FFmpeg de verdad: lo que llega hasta el final se ve también en el último cuadro (antes se iba un
// cuadro antes y se veía lo de abajo), lo que acaba antes no dura de más, y el volumen para redes no pasa de 0 dB.
// npm run prueba:final
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportarTimeline } from '../src/main/exportar.ts'
import { medirExportado, textoExportado } from '../src/main/medirexportado.ts'
import { normalizarTimeline, ventanaTimeline } from '../src/shared/timeline.ts'

const dir = mkdtempSync(join(tmpdir(), 'recorte-final-'))
const ff = (args) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}
const fallos = []
const mirar = (bien, mensaje) => { console.log(bien ? 'bien ' : 'FALLA', mensaje); if (!bien) fallos.push(mensaje) }
try {
  mkdirSync(join(dir, 'media'))
  const fondo = join(dir, 'fondo.mp4')
  const roja = join(dir, 'media', 'roja.png')
  const toma = join(dir, 'media', 'toma.mp4')
  const golpes = join(dir, 'media', 'golpes.wav')
  ff(['-f', 'lavfi', '-i', 'color=c=black:s=320x180:d=4:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', fondo])
  ff(['-f', 'lavfi', '-i', 'color=c=red:s=200x200', '-frames:v', '1', roja])
  ff(['-f', 'lavfi', '-i', 'color=c=red:s=320x180:d=4:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', toma])
  // Un bajo, un acorde y platillos: al comprimirlo en AAC, los golpes suben por encima del techo de loudnorm.
  const musica = '0.6*(0.5*sin(2*PI*55*t)*exp(-6*mod(t,0.5))+0.15*sin(2*PI*220*t)+0.12*sin(2*PI*277*t)+0.12*sin(2*PI*330*t))+1.8*(random(0)-0.5)*exp(-18*mod(t+0.25,0.5))'
  ff(['-f', 'lavfi', '-i', `aevalsrc='${musica}':s=48000:d=12`, '-af', 'highshelf=f=7000:g=-4', '-ac', '2', golpes])
  const proyecto = {
    id: 'p', name: 'final', brand: { primary: '#ffffff' },
    source: { path: fondo, width: 320, height: 180, fps: 30, duration: 4 },
    medios: [
      { id: 'm1', ruta: roja, tipo: 'imagen', conAudio: false, nombre: 'roja.png', duracion: 0, ancho: 200, alto: 200 },
      { id: 'm2', ruta: toma, tipo: 'video', conAudio: false, nombre: 'toma.mp4', duracion: 4, ancho: 320, alto: 180 }
    ]
  }
  const armar = (total, capas, textos = []) => normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: total }], textos, capas }, 4, { m1: 600, m2: 4 })
  /** El rojo medio del centro en cada cuadro del MP4. */
  const rojos = (mp4) => [...spawnSync('ffmpeg', ['-v', 'error', '-i', mp4, '-vf', 'crop=20:20:150:80,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']).stdout].filter((_, i) => i % 3 === 0)
  let n = 0
  const exportar = async (tl, opciones = {}) => {
    const r = await exportarTimeline(proyecto, tl, dir, { formato: 'original', subtitulos: false, ...opciones }, () => {}, join(dir, `s${n++}`))
    assert.ok(r.ok, r.error)
    return r.output
  }
  const base = { id: 'k', x: 0.5, y: 0.5, ancho: 1, entrada: 'corte' }
  const casos = [
    ['una imagen', { fuente: 'm1' }],
    ['un video', { fuente: 'm2' }],
    ['una capa con esquinas y borde', { fuente: 'm1', redondeo: 0.2, borde: { color: '#ff0000', grosor: 0.02 } }],
    ['una capa con modo de fusión', { fuente: 'm1', fusion: 'pantalla' }]
  ]
  // Principios y finales que no caen justo en un cuadro.
  for (const [inicio, total] of [[0.75, 1.27], [0.617, 1.9], [0.5, 1.5]]) {
    for (const [nombre, mas] of casos) {
      const r = rojos(await exportar(armar(total, [{ ...base, ...mas, inicio, duracion: total - inicio }])))
      const primero = r.findIndex((v) => v > 150)
      mirar(r.at(-1) > 150 && r.slice(primero).every((v) => v > 150), `${nombre} de ${inicio} a ${total} s llega al último cuadro (${r.length} cuadros, acaba en ${r.lastIndexOf(r.findLast((v) => v > 150)) + 1})`)
      mirar(Math.abs(primero - inicio * 30) <= 1, `${nombre} empieza en su cuadro (${primero} para ${(inicio * 30).toFixed(1)})`)
    }
  }
  // Lo que acaba antes: el cuadro de su final ya no lo lleva (como el monitor).
  for (const [inicio, fin] of [[0.5, 1], [0.35, 1.05]]) {
    const r = rojos(await exportar(armar(1.6, [{ ...base, fuente: 'm1', inicio, duracion: fin - inicio }])))
    const cuadros = r.flatMap((v, i) => (v > 150 ? [i] : []))
    const esperado = Math.ceil(fin * 30 - 1e-6) - 1
    mirar(cuadros.at(-1) === esperado, `una capa de ${inicio} a ${fin} s acaba en el cuadro ${esperado} (acabó en ${cuadros.at(-1)})`)
  }
  // El último cuadro solo, como lo pide ver_cuadro.
  const corta = armar(1.27, [{ ...base, fuente: 'm1', inicio: 0.75, duracion: 0.52 }])
  const foto = await exportar(ventanaTimeline(corta, 0.97, 1.27), { vista: 'ultimo-chat' })
  mirar(rojos(foto)[0] > 150, 'el último cuadro suelto lleva su capa')
  // Volumen para redes.
  const conMusica = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 4 }, { id: 'c2', fuente: 'principal', entrada: 0, salida: 4 }, { id: 'c3', fuente: 'principal', entrada: 0, salida: 4 }], textos: [], sonidos: [{ id: 's', archivo: 'media/golpes.wav', nombre: 'golpes', inicio: 0, duracion: 12, volumen: 1 }] }, 4, {})
  const mp4 = await exportar(conMusica, { normalizar: true })
  const m = spawnSync('ffmpeg', ['-hide_banner', '-i', mp4, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr
  const pico = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(m.slice(m.lastIndexOf('True peak')))?.[1])
  const volumen = Number(/I:\s+(-?[\d.]+) LUFS/.exec(m.slice(m.lastIndexOf('Integrated')))?.[1])
  mirar(pico <= -1, `el pico real del MP4 queda por debajo de −1 dB (${pico})`)
  mirar(Math.abs(volumen + 14) <= 1.5, `y el volumen, cerca de −14 LUFS (${volumen})`)
  const medida = await medirExportado(mp4)
  mirar(medida.pico === pico && medida.lufs === volumen && Math.abs(medida.duracion - 12) < 0.05 && medida.ancho === 320 && medida.fps === 30, `el informe de la exportación dice lo mismo: ${textoExportado(medida)}`)
  const largo = (f) => Number(spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout)
  mirar(Math.abs(largo(mp4) - 12) < 0.05, `el sonido dura lo mismo que el video (${largo(mp4)} s)`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
assert.equal(fallos.length, 0, `${fallos.length} comprobaciones del final fallaron`)
console.log('final: ok')
