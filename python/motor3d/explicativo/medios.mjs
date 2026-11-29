// Lo que el explicativo combina con su mundo 3D (en Node, no en el navegador): los clips de video (los del usuario o los
// que genera Flow con `kit.py clip`), las imágenes sin fondo que se paran en el mundo como una cosa más y la música de
// fondo (la biblioteca de Recorte con `kit.py musica`, o la del usuario), que se agacha sola cuando habla la voz.
//
// Un clip va en un momento, de tres maneras:
//  - "ventana": una tarjeta con el video, en la franja del mundo (el mundo sigue alrededor);
//  - "pantalla": el video ocupa todo bajo el texto (en horizontal, todo sobre el texto), fundido con el fondo en su orilla;
//  - "capa": un clip sin fondo (WebM con transparencia, `kit.py clip … --recorte`) encima del mundo: alguien que pasa,
//    que señala, que reacciona.
// La escena dibuja su primer cuadro en el mismo lugar (así las previas lo enseñan) y, después del render, ffmpeg pone
// encima el video en movimiento, cuadro a cuadro en el mismo rectángulo.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, isAbsolute, join } from 'node:path'

export const MODOS_CLIP = ['ventana', 'pantalla', 'capa']
export const LUGARES = ['centro', 'abajo', 'izquierda', 'derecha']
const FFPROBE = process.env.FFPROBE || 'ffprobe'
const FFMPEG = process.env.FFMPEG || 'ffmpeg'

/** Dónde está un archivo que nombra momentos.json: tal cual, en la carpeta, en img/, clips/, ../medios o ../entrada. */
export function buscar(base, n) {
  if (!n) return null
  const r = [isAbsolute(n) ? n : join(base, n), join(base, 'img', n), join(base, 'clips', n), join(base, '..', 'medios', n), join(base, '..', 'entrada', n), join(base, '..', n)]
  return r.find((x) => existsSync(x) && statSync(x).isFile()) ?? null
}

const probados = new Map()
/** Lo que dura un video o audio, su tamaño y si trae sonido. */
export function probar(ruta) {
  if (probados.has(ruta)) return probados.get(ruta)
  const r = spawnSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', ruta], { encoding: 'utf8' })
  let x = null
  try {
    const j = JSON.parse(r.stdout)
    const v = (j.streams || []).find((s) => s.codec_type === 'video')
    x = { duracion: Number(j.format?.duration) || 0, ancho: v?.width || 0, alto: v?.height || 0, sonido: (j.streams || []).some((s) => s.codec_type === 'audio') }
  } catch { /* no se pudo leer */ }
  probados.set(ruta, x)
  return x
}

/** El clip de un momento, como objeto (acepta solo la ruta). */
export const clipDe = (m) => (m?.clip == null ? null : typeof m.clip === 'string' ? { src: m.clip } : m.clip)

const par = (x) => Math.max(2, Math.round(x / 2) * 2)

/**
 * El rectángulo del clip en el cuadro (en píxeles de W×H). La franja del mundo: en vertical, bajo el texto (que va
 * arriba hasta ~0,24 del alto); en horizontal, sobre el texto (que va en el tercio de abajo).
 */
export function rectClip(clip, aspecto, W, H) {
  const vertical = H > W
  const modo = clip.modo || 'ventana'
  let w, h, cx, cy
  if (modo === 'pantalla') {
    if (vertical) { w = W; h = H * 0.75; return { x: 0, y: par(H - h), w: par(w), h: par(h), funde: 'arriba' } }
    w = W; h = H * 0.74; return { x: 0, y: 0, w: par(w), h: par(h), funde: 'abajo' }
  }
  if (modo === 'capa') {
    const tam = Number(clip.tam) || (vertical ? 0.42 : 0.6)
    h = H * tam; w = h * aspecto
    if (w > W * 0.9) { w = W * 0.9; h = w / aspecto }
    const lugar = clip.lugar || 'centro'
    cx = lugar === 'izquierda' ? W * 0.3 : lugar === 'derecha' ? W * 0.7 : W / 2
    cy = vertical ? (lugar === 'abajo' ? H * 0.97 - h / 2 : H * 0.6) : Math.min(H * 0.4, H * 0.72 - h / 2)
    return { x: par(cx - w / 2), y: par(cy - h / 2), w: par(w), h: par(h) }
  }
  // ventana
  if (vertical) { w = W * 0.84; h = w / aspecto; if (h > H * 0.5) { h = H * 0.5; w = h * aspecto }; cx = W / 2; cy = H * 0.57 }
  else { h = H * 0.56; w = h * aspecto; if (w > W * 0.62) { w = W * 0.62; h = w / aspecto }; cx = W / 2; cy = H * 0.37 }
  return { x: par(cx - w / 2), y: par(cy - h / 2), w: par(w), h: par(h), radio: Math.round(Math.min(W, H) * 0.03) }
}

/**
 * Los clips de los momentos, con su archivo, su tiempo en el video (de la línea) y su rectángulo. Los errores y avisos
 * van al revisor.
 */
export function clipsDe(datos, base, linea, W, H) {
  const clips = [], errores = [], avisos = []
  ;(linea?.momentos || []).forEach((m) => {
    const c = clipDe(m.datos)
    if (!c) return
    const d = `momento ${m.n}.clip`
    if (!c.src) { errores.push(`${d}: le falta "src" (el archivo del video: uno del usuario en entrada/ o uno de kit.py clip en medios/)`); return }
    const ruta = buscar(base, c.src)
    if (!ruta) { errores.push(`${d}: no encuentro «${c.src}» (pon la ruta desde la carpeta de momentos.json, como "../medios/clip-….mp4")`); return }
    if (c.modo && !MODOS_CLIP.includes(c.modo)) { errores.push(`${d}.modo: «${c.modo}» no existe (${MODOS_CLIP.join(', ')})`); return }
    if (c.lugar && !LUGARES.includes(c.lugar)) errores.push(`${d}.lugar: «${c.lugar}» no existe (${LUGARES.join(', ')})`)
    if (m.datos.tarjeta) errores.push(`momento ${m.n}: lleva "clip" y "tarjeta"; uno por momento (se taparían)`)
    const info = probar(ruta)
    if (!info || !info.ancho) { errores.push(`${d}: «${c.src}» no es un video que ffmpeg pueda leer`); return }
    const desde = Number(c.desde) || 0, vel = Math.min(4, Math.max(0.25, Number(c.velocidad) || 1))
    const dura = m.t1 - m.t0
    if (info.duracion && (info.duracion - desde) / vel < dura - 0.1) avisos.push(`${d}: el clip dura ${((info.duracion - desde) / vel).toFixed(1)} s y el momento ${dura.toFixed(1)} s: el final se queda quieto (pon "desde" antes, "velocidad" menor o parte el momento)`)
    const alfa = /\.(webm|mov)$/i.test(ruta)
    if ((c.modo || 'ventana') === 'capa' && !alfa) avisos.push(`${d}: una "capa" va sin fondo (un WebM de \`kit.py clip … --recorte\`); con «${c.src}» se verá con su fondo`)
    const r = rectClip(c, info.ancho / info.alto, W, H)
    clips.push({ n: m.n, ruta, t0: m.t0, t1: m.t1, desde, vel, modo: c.modo || 'ventana', alfa, sonido: Boolean(c.sonido) && info.sonido, volumen: Number(c.volumen ?? 0.6), r, img: `clip-${m.n}.png` })
  })
  // el cierre de la marca ("cierre": su logo, en video o imagen): después de la voz, a pantalla completa, sin texto
  const ci = datos?.cierre
  if (ci && linea?.cierre) {
    const src = ci.clip || ci.imagen || ci.src
    const ruta = src && buscar(base, src)
    if (!src) errores.push('"cierre": pon "clip" (el video del logo) o "imagen" (el logo en imagen)')
    else if (!ruta) errores.push(`"cierre": no encuentro «${src}» (pon la ruta desde la carpeta de momentos.json, como "../entrada/logo.mp4")`)
    else {
      const info = probar(ruta)
      const esImagen = /\.(png|jpe?g|webp)$/i.test(ruta)
      if (!info?.ancho) errores.push(`"cierre": «${src}» no es un video ni una imagen que ffmpeg pueda leer`)
      else {
        const asp = info.ancho / info.alto, cuadro = W / H
        // del mismo formato: llena el cuadro; si no, entero sobre el fondo (un logo cuadrado no se corta)
        const r = Math.abs(asp - cuadro) / cuadro < 0.2 ? { x: 0, y: 0, w: W, h: H } : asp > cuadro ? { x: 0, y: par((H - W / asp) / 2), w: W, h: par(W / asp) } : { x: par((W - H * asp) / 2), y: 0, w: par(H * asp), h: H }
        clips.push({ n: 'cierre', ruta, t0: linea.cierre.t0, t1: linea.cierre.t1, desde: Number(ci.desde) || 0, vel: 1, modo: 'completa', alfa: false, imagen: esImagen, sonido: Boolean(ci.sonido) && info.sonido, volumen: Number(ci.volumen ?? 0.8), r, img: 'clip-cierre.png' })
      }
    }
  }
  return { clips, errores, avisos }
}

/** El primer cuadro de cada clip, para que la escena lo dibuje en su lugar (y las previas lo enseñen). */
export function posters(clips, carpeta) {
  for (const c of clips) {
    const dec = c.alfa && /\.webm$/i.test(c.ruta) ? ['-c:v', 'libvpx-vp9'] : []
    spawnSync(FFMPEG, ['-v', 'error', '-y', ...(c.imagen ? [] : ['-ss', String(c.desde + 0.05)]), ...dec, '-i', c.ruta, '-frames:v', '1', join(carpeta, 'img', c.img)])
  }
}

/** Para la escena (en fracciones del cuadro, así sirve igual en las previas a media resolución). */
export const clipsParaEscena = (clips, W, H) => clips.map((c) => ({ t0: c.t0, t1: c.t1, modo: c.modo, img: c.img, x: c.r.x / W, y: c.r.y / H, w: c.r.w / W, h: c.r.h / H, radio: (c.r.radio || 0) / Math.min(W, H), funde: c.r.funde || null }))

const ENTRA = 0.2, SALE = 0.15

/** Pone los clips en movimiento sobre el video mudo, cada uno en su rectángulo y su tiempo. */
export function componerClips(mudo, salida, clips, W, H, fps = 30) {
  const ent = ['-i', mudo], partes = []
  let ultimo = '[0:v]'
  clips.forEach((c, i) => {
    const k = i + 1, dura = c.t1 - c.t0
    const dec = c.alfa && /\.webm$/i.test(c.ruta) ? ['-c:v', 'libvpx-vp9'] : []
    if (c.imagen) ent.push('-loop', '1', '-framerate', String(fps), '-t', dura.toFixed(3), '-i', c.ruta)
    else ent.push('-ss', String(c.desde), ...dec, '-i', c.ruta)
    const { w, h } = c.r
    let f = `[${k}:v]setpts=(PTS-STARTPTS)/${c.vel},fps=${fps},`
    f += c.modo === 'capa' || c.modo === 'completa' ? `scale=${w}:${h},` : `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},`
    f += `setsar=1,format=yuva420p,tpad=stop_mode=clone:stop_duration=${dura.toFixed(2)},trim=duration=${dura.toFixed(3)}`
    // las esquinas redondas de la ventana y el fundido de la pantalla con el fondo
    if (c.modo === 'ventana' && c.r.radio) {
      const R = c.r.radio
      f += `,geq=lum='lum(X,Y)':cb='cb(X,Y)':cr='cr(X,Y)':a='if(gt(abs(X-W/2),W/2-${R})*gt(abs(Y-H/2),H/2-${R}),if(lte(hypot(abs(X-W/2)-(W/2-${R}),abs(Y-H/2)-(H/2-${R})),${R}),alpha(X,Y),0),alpha(X,Y))'`
    }
    if (c.modo === 'pantalla') {
      const b = Math.round(h * 0.12)
      f += c.r.funde === 'arriba' ? `,geq=lum='lum(X,Y)':cb='cb(X,Y)':cr='cr(X,Y)':a='alpha(X,Y)*min(1,Y/${b})'` : `,geq=lum='lum(X,Y)':cb='cb(X,Y)':cr='cr(X,Y)':a='alpha(X,Y)*min(1,(H-Y)/${b})'`
    }
    f += `,fade=t=in:st=0:d=${ENTRA}:alpha=1,${c.modo === 'completa' ? '' : `fade=t=out:st=${Math.max(0, dura - SALE).toFixed(3)}:d=${SALE}:alpha=1,`}setpts=PTS+${c.t0.toFixed(3)}/TB[c${k}]`
    partes.push(f)
    partes.push(`${ultimo}[c${k}]overlay=${c.r.x}:${c.r.y}:eof_action=pass:enable='between(t,${c.t0.toFixed(3)},${c.t1.toFixed(3)})'[v${k}]`)
    ultimo = `[v${k}]`
  })
  const r = spawnSync(FFMPEG, ['-v', 'error', '-y', ...ent, '-filter_complex', partes.join(';'), '-map', ultimo, '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-r', String(fps), salida], { stdio: ['ignore', 'ignore', 'inherit'] })
  return r.status === 0 && existsSync(salida)
}

/**
 * La biblioteca de efectos de sonido de Recorte (grabaciones reales, CC0): la que apunta kit/biblioteca.json en la
 * carpeta de trabajo, o python/sonidos junto al motor (pruebas). Devuelve su carpeta y su catálogo.
 */
export function bibliotecaSonidos(base) {
  const candidatas = []
  for (const kit of [join(base, '..', 'kit'), join(process.cwd(), 'kit')]) {
    try { const r = JSON.parse(readFileSync(join(kit, 'biblioteca.json'), 'utf8')).sonidos; if (r) candidatas.push(r) } catch { /* sin biblioteca.json */ }
    candidatas.push(join(kit, 'sonidos'))
  }
  candidatas.push(join(import.meta.dirname, '..', '..', 'sonidos'))
  const dir = candidatas.find((d) => existsSync(join(d, 'catalogo.json')) || (existsSync(d) && statSync(d).isDirectory() && readdirSync(d).some((f) => f.endsWith('.wav'))))
  if (!dir) return { dir: null, ids: [] }
  let ids = []
  try { ids = JSON.parse(readFileSync(join(dir, 'catalogo.json'), 'utf8')).map((c) => c.id) } catch { ids = readdirSync(dir).filter((f) => f.endsWith('.wav')).map((f) => f.slice(0, -4)) }
  return { dir, ids }
}

/**
 * Los efectos de sonido de los momentos: `"sonido": "puerta"` o `{ "sonido": "puerta", "volumen": 0.4, "desfase": 0.2 }`
 * (o `"archivo"` con uno propio). Por defecto, ninguno: solo los que pide el agente, de la biblioteca real.
 */
export function efectosDe(datos, base, linea) {
  const efectos = [], errores = []
  const { dir, ids } = bibliotecaSonidos(base)
  for (const m of linea?.momentos || []) {
    const s = m.datos.sonido
    if (s == null) continue
    const c = typeof s === 'string' ? { sonido: s } : s
    const d = `momento ${m.n}.sonido`
    let ruta = null
    if (c.archivo) { ruta = buscar(base, c.archivo); if (!ruta) errores.push(`${d}: no encuentro «${c.archivo}»`) }
    else if (c.sonido) {
      if (!dir) errores.push(`${d}: no encuentro la biblioteca de sonidos de Recorte`)
      else if (!ids.includes(c.sonido)) errores.push(`${d}: la biblioteca no tiene «${c.sonido}» (\`python kit/kit.py sonidos\` da la lista: ${ids.slice(0, 12).join(', ')}…)`)
      else ruta = join(dir, `${c.sonido}.wav`)
    } else errores.push(`${d}: pon "sonido" (uno de la biblioteca) o "archivo"`)
    if (ruta) efectos.push({ ruta, en: Math.max(0, m.t0 + (Number(c.desfase) || 0)), volumen: Math.min(1, Math.max(0.05, Number(c.volumen ?? 0.45))) })
  }
  return { efectos, errores }
}

/** La música: de momentos.json ("musica": "archivo" o { "archivo", "volumen", "desde", "fundido" }). */
export function musicaDe(datos, base) {
  const m = datos?.musica
  if (!m) return { musica: null, errores: [] }
  const c = typeof m === 'string' ? { archivo: m } : m
  const ruta = buscar(base, c.archivo)
  if (!ruta) return { musica: null, errores: [`"musica": no encuentro «${c.archivo}» (elige una con \`python kit/kit.py musica\` y cópiala con \`--usar\`: queda en ../medios/)`] }
  return { musica: { ruta, volumen: Number(c.volumen ?? 0.18), desde: Number(c.desde) || 0, fundido: Number(c.fundido ?? 1.5) }, errores: [] }
}

/**
 * El sonido final: la voz (nivelada), los efectos (que se agachan con la voz), la música (en bucle, que se agacha
 * con la voz y se va al final) y el sonido de los clips que lo piden (en su momento). La imagen no se toca.
 */
export function mezclar({ video, voz, efectos, sonidos = [], musica, clips = [], duracion, salida }) {
  const ent = ['-i', video], partes = [], pistas = []
  let n = 0
  const entrada = (...a) => { ent.push(...a); return ++n }
  let vozSc = null
  if (voz) {
    const k = entrada('-i', voz)
    const usos = 1 + (efectos ? 1 : 0) + (musica ? 1 : 0)
    partes.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${duracion},loudnorm=I=-16:TP=-1.5${usos > 1 ? `,asplit=${usos}[voz]` + Array.from({ length: usos - 1 }, (_, i) => `[sc${i}]`).join('') : '[voz]'}`)
    pistas.push('[voz]')
    vozSc = Array.from({ length: usos - 1 }, (_, i) => `[sc${i}]`)
  }
  if (efectos) {
    const k = entrada('-i', efectos)
    partes.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=${voz ? -28 : -18}:TP=-4[fx0]`)
    if (voz) partes.push(`[fx0]${vozSc.shift()}sidechaincompress=threshold=0.05:ratio=3:attack=10:release=250[fx]`)
    else partes.push('[fx0]anull[fx]')
    pistas.push('[fx]')
  }
  if (musica) {
    const k = entrada('-stream_loop', '-1', '-ss', String(musica.desde), '-i', musica.ruta)
    partes.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${duracion.toFixed(3)},asetpts=PTS-STARTPTS,volume=${voz ? musica.volumen : Math.max(musica.volumen, 0.7)},afade=t=in:d=0.4,afade=t=out:st=${Math.max(0, duracion - musica.fundido).toFixed(3)}:d=${musica.fundido}[mus0]`)
    // se agacha cuando habla la voz y vuelve en las pausas
    if (voz) partes.push(`[mus0]${vozSc.shift()}sidechaincompress=threshold=0.04:ratio=5:attack=30:release=450[mus]`)
    else partes.push('[mus0]anull[mus]')
    pistas.push('[mus]')
  }
  // los efectos de la biblioteca, cada uno en su segundo (por debajo de la voz)
  sonidos.forEach((s, i) => {
    const k = entrada('-i', s.ruta)
    partes.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${voz ? s.volumen * 0.8 : s.volumen},adelay=${Math.round(s.en * 1000)}:all=1[sf${i}]`)
    pistas.push(`[sf${i}]`)
  })
  clips.filter((c) => c.sonido).forEach((c, i) => {
    if (c.imagen) return
    const k = entrada('-ss', String(c.desde), '-i', c.ruta)
    const dura = c.t1 - c.t0
    partes.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,atempo=${c.vel},atrim=0:${dura.toFixed(3)},asetpts=PTS-STARTPTS,volume=${c.volumen},afade=t=in:d=0.1,afade=t=out:st=${Math.max(0, dura - 0.2).toFixed(3)}:d=0.2,adelay=${Math.round(c.t0 * 1000)}:all=1[cl${i}]`)
    pistas.push(`[cl${i}]`)
  })
  // sin voz, música ni efectos: un silencio (el video lleva su pista de audio igual)
  if (!pistas.length) { const k = entrada('-f', 'lavfi', '-t', String(duracion), '-i', 'anullsrc=r=48000:cl=stereo'); pistas.push(`[${k}:a]`) }
  partes.push(`${pistas.join('')}amix=inputs=${pistas.length}:normalize=0:duration=longest,apad=whole_dur=${duracion.toFixed(3)},atrim=0:${duracion.toFixed(3)}[a]`)
  const r = spawnSync(FFMPEG, ['-v', 'error', '-y', ...ent, '-filter_complex', partes.join(';'), '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', salida], { stdio: ['ignore', 'ignore', 'inherit'] })
  return r.status === 0 && existsSync(salida)
}

void extname
