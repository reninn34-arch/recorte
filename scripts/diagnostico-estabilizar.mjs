// TEMPORAL: prueba variantes de vid.stab con el FFmpeg del equipo y dice cuánto tiembla cada una. Se borra al arreglar.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, existsSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'diag-estable-'))
const ff = (args) => spawnSync('ffmpeg', args, { cwd: dir, encoding: 'utf8' })
console.log(ff(['-hide_banner', '-version']).stdout.split('\n')[0])
for (const f of ['vidstabdetect', 'vidstabtransform']) console.log(ff(['-hide_banner', '-h', `filter=${f}`]).stdout)
const tiembla = join(dir, 'tiembla.mp4')
let r = ff(['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=800x480:d=6:r=30',
  '-vf', "crop=640:360:'80+60*sin(n*1.7)*cos(n*0.9)':'60+45*sin(n*2.3)',noise=alls=8:allf=t", '-c:v', 'libx264', '-pix_fmt', 'yuv420p', tiembla])
if (r.status) throw new Error(r.stderr)
const quieto = join(dir, 'quieto.mp4')
ff(['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=800x480:d=6:r=30', '-vf', 'crop=640:360:80:60,noise=alls=8:allf=t', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', quieto])

const movimiento = (ruta) => {
  const s = ff(['-v', 'info', '-i', ruta, '-vf', 'format=gray,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-f', 'null', '-'])
  const v = [...s.stderr.matchAll(/YAVG=([\d.]+)/g)].map((m) => Number(m[1])).slice(2)
  return { media: v.reduce((a, b) => a + b, 0) / v.length, cuadros: v.length + 2 }
}
const cuadros = (ruta) => ff(['-v', 'error', '-count_frames', '-i', ruta, '-f', 'null', '-']) && spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames,r_frame_rate,start_time', '-of', 'csv=p=0', ruta], { encoding: 'utf8' }).stdout.trim()
console.log(`tiembla: ${JSON.stringify(movimiento(tiembla))} · ${cuadros(tiembla)}`)
console.log(`quieto (ideal): ${JSON.stringify(movimiento(quieto))}`)

const enc = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p']
const entrada = ['-ss', '1.000', '-t', '4.000', '-i', tiembla]
const salidaSeek = ['-i', tiembla, '-ss', '1.000', '-t', '4.000']
const variantes = [
  ['actual', entrada, 'shakiness=6:accuracy=12', 'smoothing=24:zoom=3:optzoom=1,unsharp=5:5:0.5'],
  ['optalgo gauss', entrada, 'shakiness=6:accuracy=12', 'optalgo=gauss:smoothing=24:zoom=3:optzoom=1,unsharp=5:5:0.5'],
  ['optalgo gauss smoothing 30', entrada, 'shakiness=6:accuracy=12', 'optalgo=gauss:smoothing=30:zoom=3:optzoom=1,unsharp=5:5:0.5'],
  ['L1 zoom 15', entrada, 'shakiness=6:accuracy=12', 'smoothing=24:zoom=15:optzoom=1,unsharp=5:5:0.5'],
  ['L1 optzoom 2', entrada, 'shakiness=6:accuracy=12', 'smoothing=24:zoom=3:optzoom=2,unsharp=5:5:0.5'],
  ['sin unsharp', entrada, 'shakiness=6:accuracy=12', 'smoothing=24:zoom=3:optzoom=1'],
  ['buscar en salida', salidaSeek, 'shakiness=6:accuracy=12', 'smoothing=24:zoom=3:optzoom=1,unsharp=5:5:0.5'],
  ['video entero', ['-i', tiembla], 'shakiness=6:accuracy=12', 'smoothing=24:zoom=3:optzoom=1,unsharp=5:5:0.5'],
  ['shakiness 10 accuracy 15', entrada, 'shakiness=10:accuracy=15', 'smoothing=24:zoom=3:optzoom=1,unsharp=5:5:0.5'],
  ['stepsize 4 mincontrast 0.1', entrada, 'shakiness=6:accuracy=12:stepsize=4:mincontrast=0.1', 'smoothing=24:zoom=3:optzoom=1,unsharp=5:5:0.5'],
  ['optzoom 0', entrada, 'shakiness=6:accuracy=12', 'smoothing=24:zoom=8:optzoom=0,unsharp=5:5:0.5'],
  ['optzoom 2', entrada, 'shakiness=6:accuracy=12', 'smoothing=24:optzoom=2,unsharp=5:5:0.5'],
  ['smoothing 60', entrada, 'shakiness=6:accuracy=12', 'smoothing=60:zoom=3:optzoom=1,unsharp=5:5:0.5'],
  ['smoothing 0 (fijo)', entrada, 'shakiness=6:accuracy=12', 'smoothing=0:zoom=3:optzoom=1,unsharp=5:5:0.5'],
  ['tripod', entrada, 'shakiness=6:accuracy=12:tripod=1', 'tripod=1:zoom=3:optzoom=1,unsharp=5:5:0.5'],
  ['relative 1 explícito', entrada, 'shakiness=6:accuracy=12', 'relative=1:smoothing=24:zoom=3:optzoom=1,unsharp=5:5:0.5'],
  ['relative 0', entrada, 'shakiness=6:accuracy=12', 'relative=0:smoothing=24:zoom=3:optzoom=1'],
  ['interpol bicubic', entrada, 'shakiness=6:accuracy=12', 'smoothing=24:zoom=3:optzoom=1:interpol=bicubic'],
  ['fileformat ascii', entrada, 'shakiness=6:accuracy=12:fileformat=ascii', 'smoothing=24:zoom=3:optzoom=1'],
]
for (const [nombre, abre, detect, transform] of variantes) {
  const trf = `v${variantes.findIndex((v) => v[0] === nombre)}.trf`
  const sal = join(dir, `${trf}.mp4`)
  const a = ff(['-y', '-v', 'error', ...abre, '-vf', `vidstabdetect=${detect}:result=${trf}`, '-f', 'null', '-'])
  if (a.status) { console.log(`${nombre}: detect falló · ${a.stderr.trim().split('\n').pop()}`); continue }
  const b = ff(['-y', '-v', 'error', ...abre, '-vf', `vidstabtransform=input=${trf}:${transform}`, ...enc, sal])
  if (b.status) { console.log(`${nombre}: transform falló · ${b.stderr.trim().split('\n').pop()}`); continue }
  let final = sal
  if (nombre === 'video entero') { final = join(dir, 'entero-tramo.mp4'); ff(['-y', '-v', 'error', '-ss', '1', '-t', '4', '-i', sal, ...enc, final]) }
  const texto = existsSync(join(dir, trf)) ? readFileSync(join(dir, trf), 'latin1') : ''
  const lineas = texto.split('\n')
  const frames = lineas.filter((l) => /^Frame \d+/.test(l))
  const vacios = frames.filter((l) => /List 0 \[\]/.test(l)).length
  const m = movimiento(final)
  console.log(`${nombre}: ${m.media.toFixed(1)} (${m.cuadros} cuadros) · trf ${statSync(join(dir, trf)).size} B, ${frames.length} cuadros, ${vacios} sin campos, binario=${/[\x00-\x08]/.test(texto.slice(0, 200))} · ${cuadros(final)}`)
  if (nombre === 'actual') console.log('  trf: ' + lineas.slice(0, 4).map((l) => l.slice(0, 160)).join(' | '))
}
rmSync(dir, { recursive: true, force: true })
