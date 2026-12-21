// Un video explicativo (como el de Sloth, rehecho para Recorte) desde momentos.json, con un solo comando. El agente
// escribe el guion, la voz y momentos.json (qué se ve en cada palabra); esto lo revisa, arma el mundo 3D con el motor
// de Recorte, saca las previas o renderiza el video con su sonido y la voz.
//
//   node motor3d/explicativo/hacer.mjs <carpeta o momentos.json> --revisa     todo lo que falla, de una vez
//   node motor3d/explicativo/hacer.mjs <…> --previa                           una imagen por momento en previas/
//   node motor3d/explicativo/hacer.mjs <…> [--salida salida/video.mp4] [--rapido] [--sin-editor]
//
// En la carpeta: momentos.json; la voz en "voz": { "archivo", "palabras" } de momentos.json (sin voz, las palabras
// salen de guion.md a ritmo de voz, para probar); y subtitulos.txt si el texto lleva marcas (*negrita*, [caja],
// {Icono}palabra), una frase por renglón.
//
// Dentro de Recorte, el video lo arma su editor (../recorte.mjs): aquí se renderiza solo el mundo (con sus tarjetas y
// sus clips), y el titular, el texto palabra por palabra, la voz, la música, los sonidos y el cierre de la marca van a
// sus pistas, editables. --sin-editor (o si Recorte no responde) lo hace todo aquí, como antes.
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, isAbsolute, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { renderEscena } from '../cache-escena.mjs'
import { capturar, ffmpeg, hyperframes } from '../director/hacer.mjs'
import { PALETA, VOCAB, frasesDe, leerPalabras, palabrasDeTexto, resolver } from './linea.js'
import { parecida } from '../director/linea.js'
import { TIPOS } from './tarjetas.js'
import { bibliotecaSonidos, buscar, clipsDe, clipsParaEscena, componerClips, efectosDe, mezclar, musicaDe, posters } from './medios.mjs'
import { armarEnRecorte, escribirReceta, frasesReceta, recorteArmar, recorteVivo, rutaEscena, sonidoReceta, textoTitular, titularDe } from '../recorte.mjs'

const AQUI = import.meta.dirname
const MOTOR = resolve(AQUI, '..')
const THREE = 'https://cdn.jsdelivr.net/npm/three@0.181.2'
const TAM = { '9:16': [1080, 1920], '16:9': [1920, 1080] }
const leerJson = (r) => JSON.parse(readFileSync(r, 'utf8').replace(/^﻿/, ''))
const kebab = (n) => n.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2').replace(/[_\s]+/g, '-').toLowerCase()
let LUCIDE = null, PHOSPHOR = null
const lucide = () => (LUCIDE ||= leerJson(join(AQUI, 'lucide.json')))
// los íconos como en Sloth: Phosphor relleno (sólidos, se extruyen en 3D); Lucide solo para los nombres que Phosphor no tiene
const phosphor = () => (PHOSPHOR ||= leerJson(join(AQUI, 'phosphor.json')))
const nombresIconos = () => [...new Set([...Object.keys(phosphor()), ...Object.keys(lucide())])]
/** Los íconos de unos nombres (Phosphor relleno, o Lucide si Phosphor no lo tiene), para el texto y las escenas. */
export function iconosDe(nombres) { const out = {}; for (const n of nombres) { const k = kebab(n), ph = phosphor()[k]; if (ph) out[n] = { ph }; else if (lucide()[k]) out[n] = lucide()[k] } return out }

function carpetasModelos(base) {
  return [join(base, 'modelos-3d'), join(process.cwd(), 'modelos-3d'), join(MOTOR, '..', 'modelos-3d')].filter((c) => existsSync(c))
}

/** Lo que dura un WAV (de su cabecera: el tamaño de "data" entre los bytes por segundo). */
function duraWav(ruta) {
  const b = readFileSync(ruta)
  let porSeg = 0
  for (let i = 12; i + 8 <= b.length;) {
    const id = b.toString('ascii', i, i + 4), n = b.readUInt32LE(i + 4)
    if (id === 'fmt ') porSeg = b.readUInt32LE(i + 16)
    if (id === 'data') return porSeg ? Math.min(n, b.length - i - 8) / porSeg : 0
    i += 8 + n + (n % 2)
  }
  return 0
}

const PAUSA_PUNTO = 0.3, PAUSA_COMA = 0.2, PAUSA = 0.12

/**
 * Junta las frases de la voz en una sola, al ritmo del estilo (ver prepararContexto). Se guarda: si las frases y la
 * velocidad no cambiaron, no se vuelve a hacer. Devuelve el archivo, las palabras con sus tiempos y los `trozos`: ese
 * mismo sonido cortado por frases (cada una con la pausa que la sigue), para que en el editor cada frase sea una pieza.
 */
export function juntarVoz(lineas, archivos, carpeta, velocidad) {
  const tempo = Math.min(1.4, Math.max(0.8, Number.isFinite(velocidad) && velocidad > 0 ? velocidad : 1.12))
  const salida = join(carpeta, 'voz-explicativo.wav'), memo = join(carpeta, 'voz-explicativo.json')
  const clave = JSON.stringify({ lineas, archivos: archivos.map((a) => [a, existsSync(a) ? statSync(a).mtimeMs : 0]), tempo, v: 3 })
  try { const m = leerJson(memo); if (m.clave === clave && existsSync(salida) && m.trozos.every((x) => existsSync(join(carpeta, x.archivo)))) return { archivo: salida, palabras: m.palabras, trozos: m.trozos.map((x) => ({ ...x, archivo: join(carpeta, x.archivo) })) } } catch { /* se hace */ }
  const tmp = join(carpeta, '.frases-limpias')
  mkdirSync(tmp, { recursive: true })
  const QUITA = 'silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.03'
  const limpias = archivos.map((a, i) => {
    const r = join(tmp, `${String(i).padStart(3, '0')}.wav`)
    const ok = ffmpeg(['-i', a, '-af', `aresample=48000,aformat=channel_layouts=mono,${QUITA},areverse,${QUITA},areverse`, '-c:a', 'pcm_s16le', '-map_metadata', '-1', r])
    return ok && existsSync(r) && duraWav(r) > 0.05 ? r : null
  })
  if (limpias.some((x) => !x)) return null
  const duras = limpias.map(duraWav)
  const pausas = lineas.map((l, i) => (i === lineas.length - 1 ? 0.35 : /[.!?…]["»”)]*$/.test(l) ? PAUSA_PUNTO : /[,;:]["»”)]*$/.test(l) ? PAUSA_COMA : PAUSA))
  const filtro = limpias.map((_, i) => `[${i}:a]apad=pad_dur=${pausas[i]}[a${i}]`).join(';') + ';' + limpias.map((_, i) => `[a${i}]`).join('') + `concat=n=${limpias.length}:v=0:a=1` + (Math.abs(tempo - 1) > 0.005 ? `,atempo=${tempo}` : '') + '[s]'
  const ok = ffmpeg([...limpias.flatMap((r) => ['-i', r]), '-filter_complex', filtro, '-map', '[s]', '-ar', '48000', salida])
  rmSync(tmp, { recursive: true, force: true })
  if (!ok) return null
  const palabras = [], cortes = []
  let t = 0
  lineas.forEach((l, i) => {
    // el corte cae en la pausa, un pelo antes de la frase: no se come su primer sonido
    cortes.push(i ? Math.max(0, t / tempo - 0.02) : 0)
    const ws = l.split(/\s+/).filter(Boolean), total = ws.reduce((a, w) => a + w.length + 1, 0), dura = duras[i] || 1
    let k = 0
    for (const w of ws) { const d = ((w.length + 1) / total) * dura; palabras.push({ texto: w, inicio: (t + k) / tempo, fin: (t + k + d * 0.9) / tempo }); k += d }
    t += dura + pausas[i]
  })
  for (const w of palabras) { w.inicio = Math.round(w.inicio * 1000) / 1000; w.fin = Math.round(w.fin * 1000) / 1000 }
  const trozos = lineas.map((texto, i) => ({ archivo: `voz-frase-${String(i + 1).padStart(3, '0')}.wav`, en: Math.round(cortes[i] * 1000) / 1000, texto, origen: archivos[i], ritmo: tempo }))
  const muestra = (s) => Math.round(s * 48000)
  const cortado = trozos.every((x, i) => ffmpeg(['-i', salida, '-af', `atrim=start_sample=${muestra(x.en)}${trozos[i + 1] ? `:end_sample=${muestra(trozos[i + 1].en)}` : ''},asetpts=PTS-STARTPTS`, '-c:a', 'pcm_s16le', join(carpeta, x.archivo)]))
  if (!cortado) trozos.length = 0
  writeFileSync(memo, JSON.stringify({ clave, palabras, trozos }))
  const n = palabras.length, fin = palabras.at(-1)?.fin || 1
  console.log(`voz: ${n} palabras en ${fin.toFixed(1)} s (${Math.round((n / fin) * 60)} por minuto, ×${tempo})`)
  return { archivo: salida, palabras, trozos: trozos.map((x) => ({ ...x, archivo: join(carpeta, x.archivo) })) }
}

/** La voz de `"frases"` (las de kit.py voz) ya junta, con sus palabras y sus trozos; null si falta alguna frase por generar. */
export function vozDeFrases(voz, base, velocidad = 1.12) {
  const texto = isAbsolute(voz.frases) ? voz.frases : join(base, voz.frases)
  const lineas = existsSync(texto) ? readFileSync(texto, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : []
  const memoria = [join(base, 'voz', '.frases.json'), join(base, '..', 'voz', '.frases.json'), join(process.cwd(), 'voz', '.frases.json')].find(existsSync)
  const hechas = memoria ? leerJson(memoria) : {}
  const raiz = memoria ? dirname(dirname(memoria)) : base
  const piezas = lineas.map((l) => hechas[l]).filter((x) => x?.archivo)
  if (!piezas.length || piezas.length !== lineas.length) return null
  return juntarVoz(lineas, piezas.map((x) => (isAbsolute(x.archivo) ? x.archivo : join(raiz, x.archivo))), join(base, 'voz'), Number(voz.velocidad ?? velocidad))
}

/** Un modelo de la biblioteca: dónde está, su ficha, las props que cambia y lo que le falta para servir. */
export function leerModelo(base, id) {
  const dir = carpetasModelos(base).map((d) => join(d, id)).find((d) => existsSync(join(d, 'modelo.js')))
  if (!dir) return null
  const fallas = []
  let ficha = {}
  if (!existsSync(join(dir, 'ficha.json'))) fallas.push('le falta ficha.json')
  else try { ficha = leerJson(join(dir, 'ficha.json')) } catch (e) { fallas.push(`ficha.json no es JSON válido (${e.message})`) }
  const codigo = readFileSync(join(dir, 'modelo.js'), 'utf8')
  if (!/export\s+(async\s+)?function\s+crear\b|export\s+(const|let)\s+crear\b|export\s*\{[^}]*\bcrear\b/.test(codigo)) fallas.push('modelo.js no exporta crear(THREE, opciones)')
  if (/^\s*import\s/m.test(codigo)) fallas.push('modelo.js no importa nada (recibe THREE en crear)')
  // las props que cambia: las de "props" de su ficha y la primera palabra de cada estado ("abierto 0-1")
  const props = [...new Set([...Object.keys(ficha.props || {}), ...(ficha.estados || []).map((e) => String(e).trim().split(/\s+/)[0]).filter((x) => /^[a-zA-Z]\w*$/.test(x))])]
  return { dir, ficha, props, fallas }
}

/** Lee el proyecto: momentos.json, las palabras de la voz (o de guion.md), las frases del texto y los íconos. */
const nombresTarjeta = lista => Array.isArray(lista) ? lista.filter(x => typeof x === 'string' && x.trim()) : []

export function prepararContexto(ruta) {
  const archivo = existsSync(join(ruta, 'momentos.json')) ? resolve(ruta, 'momentos.json') : resolve(ruta)
  const base = dirname(archivo)
  const datos = leerJson(archivo)
  const rel = (r) => (isAbsolute(r) ? r : join(base, r))
  let palabras = [], sinVoz = false, trozosVoz = null
  // la voz que genera Recorte (`kit.py voz voz/narracion.txt`): una frase por archivo. Como en Sloth, al ritmo del
  // estilo: a cada frase se le quita el silencio de las orillas, entre frases queda una pausa corta (más tras un punto
  // que tras una coma: el respiro antes del remate) y todo se acelera un poco sin cambiar el tono ("velocidad", 1,12
  // por defecto; 1 la deja como está). El tiempo de cada frase se reparte entre sus palabras (por lo largas que son).
  if (datos.voz?.frases && !datos.voz.archivo) {
    const r = vozDeFrases(datos.voz, base)
    if (r) { palabras = r.palabras; trozosVoz = r.trozos; datos.voz = { ...datos.voz, archivo: r.archivo } }
  }
  if (!palabras.length && datos.voz?.palabras && existsSync(rel(datos.voz.palabras))) palabras = leerPalabras(leerJson(rel(datos.voz.palabras)))
  const vel = Number(datos.voz?.velocidad)
  if (palabras.length && datos.voz?.archivo && !datos.voz.frases && vel > 0 && Math.abs(vel - 1) > 0.005 && existsSync(rel(datos.voz.archivo))) {
    const tempo = Math.min(1.4, Math.max(0.8, vel)), salida = join(base, 'voz', 'voz-velocidad.wav')
    mkdirSync(dirname(salida), { recursive: true })
    if (ffmpeg(['-i', rel(datos.voz.archivo), '-af', `atempo=${tempo}`, '-ar', '48000', salida])) {
      palabras = palabras.map((w) => ({ ...w, inicio: w.inicio / tempo, fin: w.fin / tempo }))
      datos.voz = { ...datos.voz, archivo: salida }
    }
  }
  if (!palabras.length && existsSync(join(base, 'guion.md'))) {
    const texto = readFileSync(join(base, 'guion.md'), 'utf8').split(/\r?\n/).filter((l) => l.trim() && !/^#|^Corte de datos/i.test(l.trim())).join(' ')
    palabras = palabrasDeTexto(texto)
    sinVoz = true
  }
  const renglones = existsSync(join(base, 'subtitulos.txt')) ? readFileSync(join(base, 'subtitulos.txt'), 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')) : null
  const frases = frasesDe(palabras, renglones)
  const tarjetas = (datos.momentos || []).map((m) => m.tarjeta).filter(Boolean)
  const nombres = new Set([...Object.values(datos.cosas || {}).map((c) => c.icono), ...frases.flatMap((f) => f.p.map((w) => w.i)), ...tarjetas.flatMap((tj) => [tj.icono, ...(tj.tipo === 'iconos' ? nombresTarjeta(tj.iconos) : [])])].filter(Boolean))
  // las imágenes de las tarjetas: fotos (en la carpeta del proyecto o en img/) y logos (en logos/)
  const imagenes = {}
  for (const tj of tarjetas) {
    for (const n of [tj.tipo === 'imagen' ? tj.src : null, tj.tipo === 'prueba' ? tj.logo : null, ...(tj.tipo === 'logos' ? nombresTarjeta(tj.logos) : [])].filter(Boolean)) {
      const r = [rel(n), join(base, 'img', n), join(base, 'logos', n), join(base, 'logos', `${n}.png`), join(base, 'public', n)].find((x) => existsSync(x) && statSync(x).isFile())
      imagenes[n] = r ?? buscar(base, n)
    }
  }
  // las imágenes que se paran en el mundo como una cosa (una de kit.py imagen --recorte, una foto sin fondo)
  for (const c of Object.values(datos.cosas || {})) if (c.imagen) imagenes[c.imagen] = buscar(base, c.imagen)
  const iconos = {}
  for (const n of nombres) { const k = kebab(n), ph = phosphor()[k]; if (ph) iconos[n] = { ph }; else if (lucide()[k]) iconos[n] = lucide()[k] }
  const modelos = [...new Set(carpetasModelos(base).flatMap((c) => readdirSync(c).filter((n) => existsSync(join(c, n, 'modelo.js')))))]
  // el personaje: una carpeta con una imagen por pose (<pose>.png y <pose>-abierta.png, o su personaje.json como en Sloth)
  let personaje = null
  if (datos.personaje) {
    const conf = typeof datos.personaje === 'string' ? { carpeta: datos.personaje } : datos.personaje
    const dir = rel(conf.carpeta || 'personaje')
    const poses = {}
    if (existsSync(join(dir, 'personaje.json'))) {
      const pj = leerJson(join(dir, 'personaje.json'))
      for (const [pose, b] of Object.entries(pj.poses || {})) for (const [k, v] of Object.entries(b)) {
        const r = [join(dir, v), join(dir, basename(v))].find(existsSync)
        if (r) (poses[pose] ||= {})[k] = r
      }
    } else if (existsSync(dir)) {
      for (const f of readdirSync(dir).filter((x) => /\.(png|webp|jpe?g)$/i.test(x))) {
        const n = f.replace(/\.[^.]+$/, ''), abierta = /-abierta$/.test(n)
        ;(poses[n.replace(/-abierta$/, '')] ||= {})[abierta ? 'abierta' : 'cerrada'] = join(dir, f)
      }
    }
    personaje = { dir, poses, borde: conf.borde ?? 0 }
  }
  return { archivo, base, datos, palabras, sinVoz, trozosVoz, frases, iconos, modelos, rel, imagenes, personaje }
}

/** Todo lo que falla, de una vez, y los avisos de dirección (lo que hace que se vea bien). */
export function revisar(p) {
  const E = [], A = []
  const { datos } = p
  const sug = (x, l) => { const s = parecida(String(x), l); return s ? ` (¿«${s}»?)` : '' }
  const en = (donde, v, l) => { if (v != null && !l.includes(v)) E.push(`${donde}: «${v}» no existe${sug(v, l)}`) }
  const cosas = datos.cosas || {}
  if (!Object.keys(cosas).length) E.push('no hay "cosas": lo que sale en el mundo (un "icono" de Lucide o un "modelo" de modelos-3d)')
  for (const [id, c] of Object.entries(cosas)) {
    if (!c.icono && !c.modelo && !c.imagen) E.push(`cosa «${id}»: le falta "icono" (de Lucide, como "ShieldCheck"), "modelo" (de modelos-3d) o "imagen" (un PNG sin fondo)`)
    if (c.imagen && !p.imagenes?.[c.imagen]) E.push(`cosa «${id}»: no encuentro la imagen «${c.imagen}» (pon la ruta desde la carpeta de momentos.json, como "../medios/img-….png")`)
    if (c.icono && !p.iconos[c.icono]) E.push(`cosa «${id}»: no hay el ícono «${c.icono}» (Phosphor, en PascalCase)${sug(kebab(c.icono), nombresIconos())}`)
    if (c.modelo && !p.modelos.includes(c.modelo)) E.push(`cosa «${id}»: no hay modelo «${c.modelo}» en modelos-3d${sug(c.modelo, p.modelos)}`)
    if (c.modelo && p.modelos.includes(c.modelo)) {
      const M = leerModelo(p.base, c.modelo)
      for (const x of M?.fallas || []) E.push(`modelo «${c.modelo}»: ${x}`)
      if (M?.props.length) for (const k of Object.keys(c.props || {})) if (!M.props.includes(k) && !(k in (M.ficha.opciones || {}))) A.push(`cosa «${id}»: el modelo «${c.modelo}» no dice que tenga la prop «${k}» (tiene ${M.props.join(', ')})`)
    }
    if (c.color && !VOCAB.colores.includes(c.color) && !/^#[0-9a-f]{6}$/i.test(c.color)) E.push(`cosa «${id}»: el color es uno de ${VOCAB.colores.join(', ')} o #rrggbb`)
  }
  // las escenas, como en Sloth: { "espejo": { "luz": "noche", "fondo": "#0b1f3a" } }
  for (const [n, e] of Object.entries(datos.escenas || {})) {
    if (e?.luz != null && !VOCAB.luces.includes(e.luz)) E.push(`escena «${n}».luz: «${e.luz}» no existe (${VOCAB.luces.join(', ')})`)
    if (e?.fondo != null && !/^#[0-9a-f]{6}$/i.test(e.fondo)) E.push(`escena «${n}».fondo: un color #rrggbb`)
  }
  for (const [id, c] of Object.entries(cosas)) if (c.en != null && !(Array.isArray(c.en) && c.en.length >= 2 && c.en.every((v) => typeof v === 'number'))) E.push(`cosa «${id}».en: [x, z] en metros alrededor del centro de su escena (como [-1.8, 0.2])`)
  if (Object.keys(cosas).length > 5) A.push(`hay ${Object.keys(cosas).length} cosas: cinco como mucho (una escena que se arma, no un objeto por idea)`)
  const momentos = datos.momentos || []
  if (!momentos.length) E.push('no hay "momentos"')
  momentos.forEach((m, i) => {
    const d = `momento ${i + 1}`
    const c = m.camara || {}
    en(`${d}.camara.plano`, c.plano, VOCAB.planos); en(`${d}.camara.angulo`, c.angulo, VOCAB.angulos)
    en(`${d}.camara.lente`, c.lente, VOCAB.lentes); en(`${d}.camara.movimiento`, c.movimiento, VOCAB.movimientos)
    en(`${d}.accion`, m.accion, VOCAB.acciones); en(`${d}.tema`, m.tema, VOCAB.temas)
    if (m.pose != null) { if (!p.personaje) E.push(`${d}: pide la pose «${m.pose}» pero no hay "personaje"`); else en(`${d}.pose`, m.pose, Object.keys(p.personaje.poses)) }
    const id = m.cosa ?? momentos.slice(0, i).reverse().find((x) => x.cosa)?.cosa
    if (m.anima && typeof m.anima === 'object' && id && cosas[id]?.modelo && p.modelos.includes(cosas[id].modelo)) {
      const M = leerModelo(p.base, cosas[id].modelo)
      if (M?.props.length) for (const k of Object.keys(m.anima)) if (!M.props.includes(k)) E.push(`${d}.anima: el modelo «${cosas[id].modelo}» no tiene la prop «${k}»${sug(k, M.props)} (tiene ${M.props.join(', ')})`)
      if (m.accion && m.accion !== 'quieta') A.push(`${d}: mientras el modelo cambia (anima), sin "accion" encima: se pierde el cambio`)
    }
    const tj = m.tarjeta
    if (tj) {
      en(`${d}.tarjeta.tipo`, tj.tipo, TIPOS)
      const falta = (k) => { if (tj[k] == null || tj[k] === '') E.push(`${d}.tarjeta (${tj.tipo}): le falta "${k}"`) }
      if (tj.tipo === 'cifra') falta('valor')
      if (tj.tipo === 'prueba') { falta('fuente'); falta('frase'); if (String(tj.antes ?? '').split(/\s+/).length + String(tj.frase ?? '').split(/\s+/).length + String(tj.despues ?? '').split(/\s+/).length > 13) A.push(`${d}: la prueba pasa de diez palabras; deja solo la frase que importa`) }
      if (tj.tipo === 'imagen') { falta('src'); if (tj.src && !p.imagenes[tj.src]) E.push(`${d}.tarjeta: no encuentro la imagen «${tj.src}» (en la carpeta del proyecto o en img/)`) }
      if (tj.tipo === 'boton') falta('texto')
      if (tj.tipo === 'versus') { falta('a'); falta('b') }
      if (tj.tipo === 'logos' && (!nombresTarjeta(tj.logos).length || nombresTarjeta(tj.logos).length !== tj.logos.length)) E.push(`${d}.tarjeta: "logos" necesita una lista de nombres de archivo`)
      if (tj.tipo === 'iconos' && (![2, 3, 4].includes(nombresTarjeta(tj.iconos).length) || tj.iconos.length !== nombresTarjeta(tj.iconos).length)) E.push(`${d}.tarjeta: "iconos" lleva de dos a cuatro íconos`)
      if (tj.tipo === 'post') { falta('sub'); falta('titulo') }
      if (tj.tipo === 'prueba' && tj.logo && !p.imagenes[tj.logo]) E.push(`${d}.tarjeta: no encuentro el logo «${tj.logo}» (en logos/)`)
      for (const n of [tj.icono, ...(tj.tipo === 'iconos' ? nombresTarjeta(tj.iconos) : [])].filter(Boolean)) if (!p.iconos[n]) E.push(`${d}.tarjeta: no hay el ícono «${n}» (Phosphor, en PascalCase)${sug(kebab(n), nombresIconos())}`)
      if (tj.tipo === 'cifra' && tj.decimales != null && (!Number.isInteger(tj.decimales) || tj.decimales < 0 || tj.decimales > 20)) E.push(`${d}.tarjeta: "decimales" debe ser un entero de 0 a 20`)
      if (tj.tipo === 'cifra' && tj.cuenta != null && !(Array.isArray(tj.cuenta) && tj.cuenta.length === 2 && tj.cuenta.every(Number.isFinite))) E.push(`${d}.tarjeta: "cuenta" es [desde, hasta]`)
    }
  })
  if (datos.contador && !datos.contador.nota) E.push('"contador" necesita "nota" (lo que se cuenta: «golpes», «pueblos enfermos»)')
  if (datos.contador && !momentos.some((m) => typeof m.cuenta === 'number')) A.push('hay "contador" pero ningún momento trae "cuenta": no se va a ver')
  momentos.forEach((m, i) => { if (m.cuenta != null && typeof m.cuenta !== 'number') E.push(`momento ${i + 1}.cuenta: un número`) })
  if (datos.titular) { const n = String(datos.titular).split(/\s+/).filter(Boolean).length; if (n > 5) A.push(`el titular tiene ${n} palabras: de dos a cinco`) }
  else if (p.palabras.length) {
    const n = p.palabras.findIndex((w) => /[.!?¿¡]$/.test(w.texto)) + 1
    if (n <= 0 || n > 10) E.push('la primera frase de la voz pasa de diez palabras: pon "titular" (el gancho, de dos a cinco palabras)')
  }
  if (p.personaje) {
    const poses = Object.keys(p.personaje.poses)
    if (!poses.length) E.push(`"personaje": no hay imágenes en ${p.personaje.dir} (una por pose: normal.png y normal-abierta.png…)`)
    else if (!poses.some((x) => p.personaje.poses[x].cerrada)) E.push('"personaje": cada pose necesita su imagen con la boca cerrada (<pose>.png)')
    const sinBoca = poses.filter((x) => !p.personaje.poses[x].abierta)
    if (poses.length && sinBoca.length === poses.length) A.push('el personaje no tiene ninguna imagen con la boca abierta (<pose>-abierta.png): no va a hablar')
  }
  if (!p.palabras.length) E.push('no hay voz ni guion.md: pon "voz": { "archivo", "palabras" } en momentos.json, o escribe guion.md para probar sin voz')
  // el texto, como en Sloth: lo que carga sentido en negrita y una palabra por frase en la caja; lo demás va fino y
  // gris, así que sin marcas el texto entero se ve apagado
  if (p.base && p.palabras.length && !existsSync(join(p.base, 'subtitulos.txt'))) E.push('falta subtitulos.txt: el guion, una frase por renglón, con *negrita* en lo que carga sentido, [caja] en la palabra que importa de cada frase y {Icono}palabra donde ayude')
  else if (p.frases?.length) {
    const sinNegrita = p.frases.filter((f) => f.p.length >= 3 && !f.p.some((w) => w.k)).length
    const sinCaja = p.frases.filter((f) => f.p.length >= 3 && !f.p.some((w) => w.c)).length
    if (sinNegrita) A.push(`subtitulos.txt: ${sinNegrita} frase${sinNegrita > 1 ? 's' : ''} sin *negrita*: sin marcas va todo fino y gris. Marca lo que carga sentido (de una a tres palabras por frase)`)
    if (sinCaja) A.push(`subtitulos.txt: ${sinCaja} frase${sinCaja > 1 ? 's' : ''} sin [caja]: una por frase, en la palabra que importa`)
  }
  const linea = resolver(datos, p.palabras)
  E.push(...linea.errores)
  A.push(...linea.avisos)
  if (p.base) {
    const [W, H] = TAM[datos.formato || '9:16'] || TAM['9:16']
    const cl = clipsDe(datos, p.base, linea, W, H)
    E.push(...cl.errores); A.push(...cl.avisos)
    E.push(...musicaDe(datos, p.base).errores)
    E.push(...efectosDe(datos, p.base, linea).errores)
  }
  // el logo de la marca va en "cierre" (después de la voz, solo), no como clip mientras se habla
  const ultimo = linea.momentos.at(-1)
  if (ultimo?.datos.clip && !datos.cierre) A.push(`momento ${ultimo.n}: si ese clip es el logo de la marca, ponlo en "cierre": { "clip": "…" } (sale después de la voz, a pantalla completa y sin texto), no como clip mientras se habla`)
  if (!E.length) {
    linea.momentos.forEach((m) => { if (m.t1 - m.t0 > 4.2 && m.n < linea.momentos.length) A.push(`momento ${m.n}: dura ${(m.t1 - m.t0).toFixed(1)} s; ninguno de más de 4 s (pártelo en dos)`) })
    if (!linea.momentos[0]?.datos.cosa) A.push('el primer momento no trae cosa: el primer cuadro (la portada) tiene que enseñar ya lo que sorprende')
    const usos = {}
    for (const m of linea.momentos) if (m.datos.cosa) usos[m.datos.cosa] = (usos[m.datos.cosa] || 0) + 1
    const prota = Object.entries(usos).sort((a, b) => b[1] - a[1])[0]
    if (prota && cosas[prota[0]]?.icono && !Object.values(cosas).some((c) => c.modelo)) A.push(`el protagonista («${prota[0]}») es un ícono: con una pieza central a medida (un modelo que cambia con la historia, con "anima") la escena se arma frente al que mira; sin ella son íconos sueltos`)
    if (prota && cosas[prota[0]]?.modelo && !linea.animas[prota[0]]?.length) A.push(`el protagonista («${prota[0]}») nunca cambia: dale "anima" en los momentos que lo cuentan`)
    if (prota && prota[1] < linea.momentos.length / 3) A.push('ninguna cosa vuelve en un tercio de los momentos: un protagonista que vuelve y cambia entretiene más que un ícono por idea')
  }
  return { errores: [...new Set(E)], avisos: [...new Set(A)], linea }
}

function imprimir(r) {
  if (r.errores.length) { console.log(`✗ ${r.errores.length} cosa${r.errores.length > 1 ? 's' : ''} que arreglar:`); r.errores.forEach((e, i) => console.log(`  ${i + 1}. ${e}`)) }
  if (r.avisos.length) { console.log('Avisos (no frenan):'); r.avisos.forEach((e) => console.log(`  - ${e}`)) }
  if (!r.errores.length) console.log(`✓ momentos.json bien: ${r.linea.momentos.length} momentos, ${r.linea.duracion} s`)
}

function armar(p, linea, { ancho, alto, muestras, carpeta, sinTexto = false }) {
  rmSync(carpeta, { recursive: true, force: true })
  mkdirSync(carpeta, { recursive: true })
  for (const f of readdirSync(MOTOR)) if (/\.js$/.test(f) && statSync(join(MOTOR, f)).isFile()) copyFileSync(join(MOTOR, f), join(carpeta, f))
  for (const f of ['escena.js', 'guion.js', 'linea.js', 'tarjetas.js']) copyFileSync(join(AQUI, f), join(carpeta, f))
  const imagenes = Object.entries(p.imagenes || {}).filter(([, r]) => r)
  if (imagenes.length) mkdirSync(join(carpeta, 'img'), { recursive: true })
  for (const [n, r] of imagenes) copyFileSync(r, join(carpeta, 'img', n.replace(/[\/]/g, '_')))
  copyFileSync(join(MOTOR, 'director', 'linea.js'), join(carpeta, 'director-linea.js'))
  const letra = [join(MOTOR, '..', 'fuentes', 'Figtree[wght].ttf')].find(existsSync)
  if (letra) copyFileSync(letra, join(carpeta, 'figtree.ttf'))
  for (const c of Object.values(p.datos.cosas || {})) {
    if (!c.modelo) continue
    const r = carpetasModelos(p.base).map((d) => join(d, c.modelo, 'modelo.js')).find(existsSync)
    if (r) copyFileSync(r, join(carpeta, `modelo-${c.modelo}.js`))
    // un personaje propio trae sus .glb al lado
    if (r) for (const f of readdirSync(dirname(r))) if (/^modelo(\.\d+)?\.glb$/.test(f)) copyFileSync(join(dirname(r), f), join(carpeta, f.replace(/^modelo/, `modelo-${c.modelo}`)))
  }
  // los clips: su primer cuadro en img/ (la escena lo dibuja en su lugar; el video en movimiento va encima después)
  const clips = p.base ? clipsDe(p.datos, p.base, linea, ancho, alto).clips : []
  if (clips.length) { mkdirSync(join(carpeta, 'img'), { recursive: true }); posters(clips, carpeta) }
  let voz = null
  if ((!sinTexto || p.personaje) && p.datos.voz?.archivo && existsSync(p.rel(p.datos.voz.archivo))) { voz = 'voz' + (extname(p.datos.voz.archivo) || '.wav'); copyFileSync(p.rel(p.datos.voz.archivo), join(carpeta, voz)) }
  // el personaje y su boca (de la voz con boca-de-voz.mjs; sin voz, sílabas al ritmo de las palabras)
  let personaje = null
  if (p.personaje && Object.keys(p.personaje.poses).length) {
    mkdirSync(join(carpeta, 'personaje'), { recursive: true })
    const poses = {}
    for (const [pose, b] of Object.entries(p.personaje.poses)) for (const [k, r] of Object.entries(b)) {
      const n = `${pose}${k === 'abierta' ? '-abierta' : ''}${extname(r)}`
      copyFileSync(r, join(carpeta, 'personaje', n))
      ;(poses[pose] ||= {})[k] = `personaje/${n}`
    }
    personaje = { poses, borde: p.personaje.borde }
  }
  let boca = { fps: 30, valores: [] }
  if (voz) {
    const r = spawnSync(process.execPath, [join(MOTOR, 'boca-de-voz.mjs'), join(carpeta, voz), join(carpeta, 'boca.js')], { encoding: 'utf8' })
    if (r.status === 0 && existsSync(join(carpeta, 'boca.js'))) { const m = /"?valores"?\s*:\s*(\[[^\]]*\])/.exec(readFileSync(join(carpeta, 'boca.js'), 'utf8')); if (m) boca.valores = JSON.parse(m[1]) }
  }
  if (!boca.valores.length) {
    const n = Math.ceil(linea.duracion * 30) + 2
    for (let f = 0; f < n; f++) {
      const t = f / 30, w = p.palabras.find((x) => t >= x.inicio && t < x.fin)
      boca.valores.push(w ? (Math.sin((t - w.inicio) * Math.PI * 2 * 4.2) > -0.3 ? 0.8 : 0.1) : 0)
    }
  }
  // La voz sólo anima la boca. Para el resto basta con los tiempos de las palabras.
  const visual = { ...p.datos }
  if (sinTexto) {
    delete visual.sonidos
    delete visual.musica
    if (!personaje) delete visual.voz
  }
  writeFileSync(join(carpeta, 'datos.js'), `export default ${JSON.stringify({ ...visual, __personaje: personaje, __boca: boca, __palabras: p.palabras, __frases: p.frases, __iconos: p.iconos, __voz: voz, __duracion: linea.duracion, __clips: clipsParaEscena(clips, ancho, alto), __imagenes: Object.keys(p.imagenes || {}).filter((n) => p.imagenes[n]).map((n) => n.replace(/[\/]/g, '_')), __sinTexto: sinTexto })}\n`)
  writeFileSync(join(carpeta, 'index.html'), `<!doctype html>
<html lang="es"><head><meta charset="UTF-8" />
<style>* { margin: 0; padding: 0; } html, body { width: ${ancho}px; height: ${alto}px; overflow: hidden; background: #000; } #lienzo { width: 100%; height: 100%; display: block; }</style>
<script type="importmap">{ "imports": { "three": "${THREE}/build/three.module.js", "three/addons/": "${THREE}/examples/jsm/" } }</script>
</head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${linea.duracion}" data-width="${ancho}" data-height="${alto}">
  <canvas id="lienzo" width="${ancho}" height="${alto}"></canvas>
</div>
<script type="module">
import { crearEscenario, conectarHyperFrames } from './escenario.js'
import * as escena from './escena.js'
const E = crearEscenario(document.getElementById('lienzo'), { ...escena.ACABADO, ancho: ${ancho}, alto: ${alto}, duracion: escena.DURACION, muestras: ${muestras} })
await escena.construir(E)
conectarHyperFrames(E)
window.listo = true
</script>
</body></html>
`)
}

export async function hacer(ruta, op = {}) {
  const t0 = Date.now()
  const paso = (x) => console.log(`[${String(Math.round((Date.now() - t0) / 1000)).padStart(4)} s] ${x}`)
  const p = prepararContexto(ruta)
  const r = revisar(p)
  imprimir(r)
  if (p.sinVoz) console.log('(sin voz: las palabras salen de guion.md a ritmo de voz, solo para probar)')
  if (r.errores.length) return { ok: false }
  if (op.revisa) return { ok: true }
  const linea = r.linea
  const [W, H] = TAM[p.datos.formato || '9:16']
  const carpeta = join(p.base, '.explicativo-3d')
  if (op.previa) {
    paso('armando las imágenes previas…')
    armar(p, linea, { ancho: W / 2, alto: H / 2, muestras: 6, carpeta })
    const salida = join(p.base, 'previas')
    rmSync(salida, { recursive: true, force: true })
    mkdirSync(salida, { recursive: true })
    const tiempos = linea.momentos.map((m) => Math.round(Math.min(m.t1 - 0.05, m.t0 + Math.max(0.5, (m.t1 - m.t0) * 0.65)) * 100) / 100)
    // y el cierre (la fila entera), la última
    tiempos.push(Math.round((linea.duracion - 0.15) * 100) / 100)
    const hechas = await capturar(carpeta, tiempos, salida, W / 2, H / 2, linea.duracion)
    if (!hechas.length) { console.log('✗ no se pudieron sacar las previas'); return { ok: false } }
    if (hechas.length > 1) ffmpeg(['-i', join(salida, 'momento-%02d.png'), '-vf', `scale=300:-1,tile=${Math.min(hechas.length, 6)}x${Math.ceil(hechas.length / 6)}:padding=6:color=white`, '-frames:v', '1', join(salida, 'hoja.jpg')])
    paso(`✓ ${hechas.length} previas en previas/ (una por momento y la última, el cierre; todas juntas en hoja.jpg). Míralas antes del video.`)
    return { ok: true }
  }
  const salida = resolve(op.salida || join(p.base, 'salida', 'video.mp4'))
  mkdirSync(dirname(salida), { recursive: true })
  // Dentro de Recorte, el video lo arma su editor: aquí solo el mundo; lo demás va a sus pistas.
  const recorte = op.sinEditor ? null : recorteArmar(p.base, process.cwd())
  if (recorte && (await recorteVivo(recorte))) {
    const r = await conEditor(p, linea, { W, H, carpeta, salida, recorte, op, paso })
    if (r) return r
    paso('Recorte no responde: el texto, la voz y el cierre los pongo aquí (otro render)…')
  }
  paso(`armando el mundo (${linea.momentos.length} momentos, ${linea.duracion} s, ${W}×${H})…`)
  armar(p, linea, { ancho: W, alto: H, muestras: op.rapido ? 8 : 24, carpeta })
  paso('renderizando (de 1 a 2 minutos por cada 10 s)…')
  const mudo = join(carpeta, 'mudo.mp4')
  if (!hyperframes(['render', carpeta, '--quality', op.rapido ? 'standard' : 'high', '-o', mudo, '--quiet']) || !existsSync(mudo)) { console.log('✗ el render falló'); return { ok: false } }
  paso('el sonido…')
  const G = await import(pathToFileURL(join(carpeta, 'guion.js')).href + `?${Date.now()}`)
  // los efectos: solo los que pidió el agente en los momentos, grabaciones reales de la biblioteca de Recorte (los
  // sintetizados de sonido.js sonaban falsos)
  const { efectos: sonidos } = efectosDe(p.datos, p.base, linea)
  // los clips, en movimiento sobre su primer cuadro
  const { clips } = clipsDe(p.datos, p.base, linea, W, H)
  let video = mudo
  if (clips.length) {
    paso(`los clips (${clips.length})…`)
    video = join(carpeta, 'con-clips.mp4')
    if (!componerClips(mudo, video, clips, W, H)) { console.log('✗ no se pudieron poner los clips (mira el error de arriba)'); return { ok: false } }
  }
  const ok = mezclar({ video, voz: G.VOZ ? join(carpeta, G.VOZ.archivo) : null, efectos: null, sonidos, musica: musicaDe(p.datos, p.base).musica, clips, duracion: G.DURACION, salida })
  if (!ok) { console.log('✗ no se pudo mezclar el sonido'); return { ok: false } }
  paso(`✓ listo: ${salida}`)
  return { ok: true, salida }
}

/**
 * El mundo solo (con sus tarjetas y sus clips, sin el titular ni el texto) y la receta con lo demás, que arma el editor
 * de Recorte. Devuelve null si Recorte dejó de responder (entonces lo hace el motor, como antes).
 */
async function conEditor(p, linea, { W, H, carpeta, salida, recorte, op, paso }) {
  paso(`armando el mundo (${linea.momentos.length} momentos, ${linea.duracion} s, ${W}×${H}; el titular, el texto, la voz y el cierre los pone el editor de Recorte en sus pistas)…`)
  armar(p, linea, { ancho: W, alto: H, muestras: op.rapido ? 8 : 24, carpeta, sinTexto: true })
  const mudo = renderEscena(carpeta, op.rapido ? 'standard' : 'high', hyperframes, paso, op.sinCache)
  if (!mudo) { console.log('✗ el render de la escena falló'); return { ok: false } }
  // los clips de los momentos van en la escena (en movimiento, con su sonido si lo piden); el del cierre, en su pista
  const todos = clipsDe(p.datos, p.base, linea, W, H).clips
  const clips = todos.filter((c) => c.n !== 'cierre')
  const cierre = todos.find((c) => c.n === 'cierre')
  let video = mudo
  if (clips.length) {
    paso(`los clips (${clips.length})…`)
    video = join(carpeta, 'con-clips.mp4')
    if (!componerClips(mudo, video, clips, W, H)) { console.log('✗ no se pudieron poner los clips (mira el error de arriba)'); return { ok: false } }
  }
  const escena = rutaEscena(salida)
  mkdirSync(dirname(escena), { recursive: true })
  const conSonido = clips.some((c) => c.sonido && !c.imagen)
  if (conSonido) {
    if (!mezclar({ video, voz: null, efectos: null, sonidos: [], musica: null, clips, duracion: linea.duracion, salida: escena })) { console.log('✗ no se pudo poner el sonido de los clips'); return { ok: false } }
  } else copyFileSync(video, escena)
  const pal = { ...PALETA, ...(p.datos.paleta || {}) }
  // el texto va en letra oscura donde el fondo es claro (a la mitad del cambio de tema, como en el mundo)
  const claroEn = (t) => { let x = linea.temas[0]; for (const tm of linea.temas) if (tm.t + 0.125 <= t) x = tm; return x?.tema === 'claro' }
  const titular = titularDe(p.palabras, p.datos.titular)
  const fin = linea.cierre ? linea.cierre.t0 : linea.duracion
  const { dir } = bibliotecaSonidos(p.base)
  const sonidos = efectosDe(p.datos, p.base, linea).efectos.map((s) => sonidoReceta(recorte.trabajo, s, dir)).filter(Boolean)
  const musica = musicaDe(p.datos, p.base).musica
  const receta = escribirReceta({
    trabajo: recorte.trabajo, salida, W, H, duracion: linea.duracion, escena, finEscena: fin, escenaConSonido: conSonido,
    voz: p.datos.voz?.archivo && existsSync(p.rel(p.datos.voz.archivo)) ? { ruta: p.rel(p.datos.voz.archivo), en: 0, trozos: p.trozosVoz } : null,
    textoVoz: p.sinVoz ? '' : p.palabras.map((w) => w.texto).join(' '),
    musica,
    sonidos,
    titular: titular ? textoTitular(titular, W, H, pal.luz) : null,
    subtitulos: {
      pieza: 'subtitulos-explicativo',
      valores: { colorTexto: '#ffffff', conCaja: true, sombra: false, colorFrases: true },
      frases: frasesReceta(p.frases, { titularHasta: titular ? titular.hasta + 0.2 : 0, fin, claroEn })
    },
    cierre: cierre ? { ...cierre, fondo: p.datos.cierre?.fondo } : null
  })
  paso('el editor de Recorte arma el video…')
  let ultimo = -10
  const r = await armarEnRecorte(recorte, receta, (pct, texto) => {
    if (pct - ultimo < 10 && pct < 100) return
    ultimo = pct
    console.log(`  armando con el editor: ${pct} %${texto ? ` · ${texto}` : ''}`)
  })
  if (r.sinConexion) return null
  if (!r.ok) { console.log(`✗ el editor de Recorte no pudo armarlo: ${r.error}`); return { ok: false } }
  for (const a of r.avisos || []) console.log(`  aviso: ${a}`)
  paso(`✓ listo: ${salida} (lo armó el editor de Recorte: el titular, el texto, la voz${musica ? ', la música' : ''}${cierre ? ' y el cierre' : ''} van en sus pistas)`)
  return { ok: true, salida, editor: true, receta }
}

/**
 * Para ver un modelo antes de usarlo (la pieza central recién hecha): una hoja con el modelo en cada prop, primero todo
 * en 0 y luego cada prop en 1 (las demás en 0), de tres cuartos y con su tamaño de video. Deja previas/modelo-<id>.jpg.
 */
export async function verModelo(ruta, id) {
  const base = existsSync(join(ruta, 'momentos.json')) || !/\.json$/.test(ruta) ? resolve(ruta) : dirname(resolve(ruta))
  const M = leerModelo(base, id)
  if (!M) { console.log(`✗ no hay modelo «${id}» en modelos-3d (modelos-3d/${id}/modelo.js)`); return { ok: false } }
  if (M.fallas.length) { console.log(`✗ el modelo «${id}»:`); M.fallas.forEach((x) => console.log(`  - ${x}`)); return { ok: false } }
  const est = Object.fromEntries((M.ficha.estados || []).map((e) => [String(e).trim().split(' ')[0], String(e)]))
  const props = M.props.filter((k) => (k in (M.ficha.props || {}) ? typeof M.ficha.props[k] === 'number' : /0 ?(-|a) ?1/.test(est[k] || '')))
  // "base" de la ficha: cómo se ve cada estado (la boca abierta para ver sus dientes)
  const cero = { ...Object.fromEntries(props.map((k) => [k, 0])), ...(M.ficha.base || {}) }
  const pasos = [{ nombre: 'todo en 0', anima: Object.fromEntries(props.map((k) => [k, 0])) }, ...props.filter((k) => !(k in (M.ficha.base || {}))).map((k) => ({ nombre: `${k}: 1`, anima: { ...cero, [k]: 1 } }))]
  const datos = {
    formato: '9:16', tema: 'oscuro',
    cosas: { m: { modelo: id, color: 'protagonista', tam: 1.6 } },
    momentos: pasos.map((x, k) => ({ t: k * 2, cosa: 'm', anima: x.anima, camara: { plano: 'primer', angulo: 'tres-cuartos', movimiento: 'fijo' } })),
  }
  const linea = resolver(datos, [], { duracion: pasos.length * 2 + 0.5 })
  if (linea.errores.length) { linea.errores.forEach((x) => console.log('✗', x)); return { ok: false } }
  const p = { base, datos, palabras: [], frases: [], iconos: {}, imagenes: {}, personaje: null, rel: (r) => (isAbsolute(r) ? r : join(base, r)) }
  const [W, H] = TAM['9:16']
  const carpeta = join(base, '.explicativo-modelo')
  armar(p, linea, { ancho: W / 2, alto: H / 2, muestras: 6, carpeta })
  const salida = join(base, 'previas', `modelo-${id}`)
  rmSync(salida, { recursive: true, force: true })
  mkdirSync(salida, { recursive: true })
  const hechas = await capturar(carpeta, pasos.map((_, k) => k * 2 + 1.6), salida, W / 2, H / 2, linea.duracion)
  if (!hechas.length) { console.log('✗ no se pudo ver el modelo (mira el error de arriba)'); return { ok: false } }
  const hoja = join(base, 'previas', `modelo-${id}.jpg`)
  ffmpeg(['-i', join(salida, 'momento-%02d.png'), '-vf', `scale=300:-1,tile=${Math.min(hechas.length, 6)}x${Math.ceil(hechas.length / 6)}:padding=6:color=white`, '-frames:v', '1', hoja])
  rmSync(carpeta, { recursive: true, force: true })
  console.log(`✓ mira previas/modelo-${id}.jpg; en orden: ${pasos.map((x) => x.nombre).join(' · ')}`)
  if (!props.length) console.log('  (su ficha no dice qué props cambia: ponlas en "props": { "abierto": 0 } para animarlas)')
  return { ok: true, hoja }
}

if (/hacer\.mjs$/.test(process.argv[1] || '') && /explicativo/.test(process.argv[1] || '')) {
  const args = process.argv.slice(2)
  const i = args.indexOf('--salida')
  const j = args.indexOf('--modelo')
  const ruta = args.find((a, k) => !a.startsWith('--') && args[k - 1] !== '--salida' && args[k - 1] !== '--modelo') || '.'
  if (j >= 0) process.exit((await verModelo(ruta, args[j + 1])).ok ? 0 : 1)
  const r = await hacer(ruta, { revisa: args.includes('--revisa'), previa: args.includes('--previa'), rapido: args.includes('--rapido'), sinCache: args.includes('--sin-cache'), sinEditor: args.includes('--sin-editor'), salida: i >= 0 ? args[i + 1] : undefined })
  process.exit(r.ok ? 0 : 1)
}
void basename
