// sonido-real.mjs — arma el sonido de un estilo 3D con grabaciones reales (en Node): corre el guion (sonido(M) de
// sonido.js anota qué efectos y qué música van y cuándo) y mezcla los archivos de la biblioteca de Recorte con ffmpeg.
// Nada se sintetiza. La biblioteca: la que apunta kit/biblioteca.json en la carpeta de trabajo, o python/sonidos y
// python/musica junto al motor.
//
//   import { sonidoReal } from './sonido-real.mjs'
//   const r = await sonidoReal(G, { conVoz: true, salida: 'efectos.wav' })   // G: el guion importado (DURACION, sonido)
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { crearMezcla } from './sonido.js'

const AQUI = import.meta.dirname
const FFMPEG = process.env.FFMPEG || 'ffmpeg'
// la música por su nombre de antes: un colchón tranquilo o un pulso alegre
const PISTA = { colchon: 'calma-lofi-relajado', pulso: 'alegre-campo-suenos' }

/** Las carpetas de la biblioteca: { sonidos, musica }. `desde`: la carpeta de trabajo o de la escena (opcional). */
export function biblioteca(desde) {
  const res = { sonidos: null, musica: null }
  const kits = [desde && join(desde, 'kit'), desde && join(desde, '..', 'kit'), join(AQUI, '..', 'kit'), join(process.cwd(), 'kit')].filter(Boolean)
  for (const k of kits) {
    try {
      const b = JSON.parse(readFileSync(join(k, 'biblioteca.json'), 'utf8'))
      if (!res.sonidos && b.sonidos && existsSync(b.sonidos)) res.sonidos = b.sonidos
      if (!res.musica && b.musica && existsSync(b.musica)) res.musica = b.musica
    } catch { /* sin biblioteca.json */ }
  }
  res.sonidos ||= [join(AQUI, '..', 'sonidos'), ...kits.map((k) => join(k, 'sonidos'))].find((d) => existsSync(join(d, 'catalogo.json'))) || null
  res.musica ||= [join(AQUI, '..', 'musica'), ...kits.map((k) => join(k, 'musica'))].find((d) => existsSync(join(d, 'catalogo.json'))) || null
  return res
}

/** Corre el guion y deja en `salida` un WAV con sus efectos y su música reales (o en silencio si no pide nada). */
export async function sonidoReal(G, { conVoz = false, salida, desde } = {}) {
  const M = crearMezcla(G.DURACION, { conVoz, musica: G.MUSICA === true })
  G.sonido(M)
  const { efectos, musica } = M.pedidos()
  const B = biblioteca(desde || dirname(salida))
  const dur = G.DURACION
  const ent = ['-f', 'lavfi', '-t', dur.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo'], partes = [], pistas = ['[0:a]'], faltan = []
  let k = 0
  for (const e of efectos) {
    const ruta = B.sonidos && join(B.sonidos, `${e.sonido}.wav`)
    if (!ruta || !existsSync(ruta)) { faltan.push(e.sonido); continue }
    ent.push('-i', ruta); k++
    partes.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${e.volumen * (conVoz ? 0.8 : 1)},adelay=${Math.round(e.en * 1000)}:all=1[e${k}]`)
    pistas.push(`[e${k}]`)
  }
  for (const m of musica) {
    const nombre = m.pista || PISTA[m.nombre] || PISTA.colchon
    const ruta = B.musica && [join(B.musica, nombre), join(B.musica, `${nombre}.mp3`)].find(existsSync)
    if (!ruta) { faltan.push(nombre); continue }
    const largo = Math.max(0.1, m.t1 - m.t0), fundido = Math.min(1.5, largo / 3)
    ent.push('-stream_loop', '-1', '-i', ruta); k++
    partes.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${largo.toFixed(3)},asetpts=PTS-STARTPTS,volume=${m.volumen},afade=t=in:d=0.6,afade=t=out:st=${Math.max(0, largo - fundido).toFixed(3)}:d=${fundido.toFixed(3)},adelay=${Math.round(m.t0 * 1000)}:all=1[m${k}]`)
    pistas.push(`[m${k}]`)
  }
  partes.push(`${pistas.join('')}amix=inputs=${pistas.length}:normalize=0:duration=first[a]`)
  const r = spawnSync(FFMPEG, ['-v', 'error', '-y', ...ent, '-filter_complex', partes.join(';'), '-map', '[a]', '-ar', '48000', '-c:a', 'pcm_s16le', salida], { stdio: ['ignore', 'ignore', 'inherit'] })
  if (r.status !== 0) throw new Error('ffmpeg no pudo armar el sonido')
  return { efectos: efectos.length - faltan.filter((f) => efectos.some((e) => e.sonido === f)).length, musica: musica.length, faltan }
}
