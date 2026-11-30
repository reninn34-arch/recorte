#!/usr/bin/env node
// La tarjeta «Cine 3D»: el agente programa su escena 3D a medida (escena.js, con el kit de piezas.js si le sirve) y esto
// pone lo que en Recorte ya está resuelto: la voz al ritmo, el texto del Explicativo (titular y palabra por palabra),
// el cierre de la marca después de la voz, la mezcla (sin música ni efectos si no los pide) y el render con HyperFrames.
//
//   node motor3d/cine/hacer.mjs <carpeta> --revisa                     todo lo que falla, de una vez
//   node motor3d/cine/hacer.mjs <carpeta> --previa                     previas/ (un cuadro cada 2 s, o los de "previas")
//   node motor3d/cine/hacer.mjs <carpeta> --salida salida/video.mp4    el video con su sonido
//
// En la carpeta: cine.json, escena.js (export async function construir(E, D) y, si quiere, ACABADO) y subtitulos.txt.
//
// Dentro de Recorte, el video lo arma su editor (recorte.mjs): aquí se renderiza solo la escena, y el titular, el texto
// palabra por palabra, la voz, la música, los sonidos y el cierre de la marca van a sus pistas, editables. --sin-editor
// (o si Recorte no responde) lo hace todo aquí, como antes.
import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { capturar, ffmpeg, hyperframes } from '../director/hacer.mjs'
import { frasesDe, leerPalabras, palabrasDeTexto } from '../explicativo/linea.js'
import { iconosDe, juntarVoz } from '../explicativo/hacer.mjs'
import { bibliotecaSonidos, buscar, clipsDe, componerClips, mezclar, musicaDe, posters } from '../explicativo/medios.mjs'
import { armarEnRecorte, escribirReceta, frasesReceta, recorteArmar, recorteVivo, rutaEscena, sonidoReceta, textoTitular, titularDe } from '../recorte.mjs'

const AQUI = import.meta.dirname
const MOTOR = resolve(AQUI, '..')
const THREE = 'https://cdn.jsdelivr.net/npm/three@0.181.2'
const TAM = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080], '4:3': [1440, 1080] }
const leerJson = (r) => JSON.parse(readFileSync(r, 'utf8').replace(/^﻿/, ''))

/** Lee el proyecto: cine.json, la voz (y sus palabras), las frases del texto, sus íconos, la duración y el cierre. */
export function preparar(ruta) {
  const base = resolve(existsSync(join(ruta, 'cine.json')) ? ruta : dirname(ruta))
  const archivo = join(base, 'cine.json')
  const errores = [], avisos = []
  if (!existsSync(archivo)) return { base, errores: ['falta cine.json (formato, voz, titular, texto… ver motor3d/cine/LEEME.md)'], avisos }
  let datos
  try { datos = leerJson(archivo) } catch (e) { return { base, errores: [`cine.json no es JSON válido: ${e.message}`], avisos } }
  const rel = (r) => (isAbsolute(r) ? r : join(base, r))
  // la voz: por frases (kit.py voz, al ritmo del estilo como en el Explicativo) o un archivo con sus palabras
  let palabras = [], sinVoz = false
  if (datos.voz?.frases && !datos.voz.archivo) {
    const lineas = existsSync(rel(datos.voz.frases)) ? readFileSync(rel(datos.voz.frases), 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : []
    const memoria = [rel('voz/.frases.json'), join(base, '..', 'voz', '.frases.json'), join(process.cwd(), 'voz', '.frases.json')].find(existsSync)
    const hechas = memoria ? leerJson(memoria) : {}
    const raiz = memoria ? dirname(dirname(memoria)) : base
    const piezas = lineas.map((l) => hechas[l]).filter((x) => x?.archivo)
    if (piezas.length === lineas.length && piezas.length) {
      const r = juntarVoz(lineas, piezas.map((x) => (isAbsolute(x.archivo) ? x.archivo : join(raiz, x.archivo))), join(base, 'voz'), Number(datos.voz.velocidad ?? 1.12))
      if (r) { palabras = r.palabras; datos.voz = { ...datos.voz, archivo: r.archivo } }
    } else errores.push(`"voz": faltan frases generadas de ${datos.voz.frases} (corre \`python kit/kit.py voz ${datos.voz.frases}\`)`)
  }
  if (!palabras.length && datos.voz?.palabras && existsSync(rel(datos.voz.palabras))) palabras = leerPalabras(leerJson(rel(datos.voz.palabras)))
  if (datos.voz?.archivo && !existsSync(rel(datos.voz.archivo))) errores.push(`"voz": no encuentro ${datos.voz.archivo}`)
  if (!palabras.length && existsSync(join(base, 'guion.md'))) {
    palabras = palabrasDeTexto(readFileSync(join(base, 'guion.md'), 'utf8').split(/\r?\n/).filter((l) => l.trim() && !/^#/.test(l.trim())).join(' '))
    sinVoz = true
  }
  const renglones = existsSync(join(base, 'subtitulos.txt')) ? readFileSync(join(base, 'subtitulos.txt'), 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')) : null
  const frases = palabras.length ? frasesDe(palabras, renglones) : []
  const iconos = iconosDe([...new Set(frases.flatMap((f) => f.p.map((w) => w.i)).filter(Boolean))])
  // la duración: hasta que termina la voz (o la que diga cine.json) y, después, el cierre de la marca
  const finVoz = palabras.length ? palabras.at(-1).fin + 0.6 : 0
  const durCierre = datos.cierre ? Math.min(8, Math.max(1, Number(datos.cierre.dura) || 3)) : 0
  const sinCierre = Math.round((Number(datos.duracion) || finVoz || 6) * 100) / 100
  const duracion = Math.round((sinCierre + durCierre) * 100) / 100
  const cierre = durCierre ? { t0: sinCierre, t1: duracion } : null
  return { base, archivo, datos, palabras, sinVoz, frases, iconos, duracion, cierre, rel, errores, avisos, renglones }
}

/** Todo lo que falla, de una vez, y los avisos (lo que hace que se vea bien). */
export function revisar(p) {
  const E = [...p.errores], A = [...p.avisos]
  if (!p.datos) return { errores: E, avisos: A }
  const { datos, base } = p
  if (datos.formato && !TAM[datos.formato]) E.push(`"formato": uno de ${Object.keys(TAM).join(', ')}`)
  const escena = join(base, 'escena.js')
  if (!existsSync(escena)) E.push('falta escena.js: export async function construir(E, D) { … } (el mundo, la cámara y lo que pasa en cada segundo)')
  else {
    const s = readFileSync(escena, 'utf8')
    if (!/export\s+(async\s+)?function\s+construir\b/.test(s)) E.push('escena.js no exporta construir(E, D)')
    if (/E\.encima\s*\(/.test(s)) A.push('escena.js dibuja con E.encima: el texto lo pone Recorte encima (titular y palabra por palabra); tu E.encima va debajo de él, solo para gráficos (no subtítulos propios)')
    if (/\bfillText\s*\(/.test(s) && /subt[ií]tul/i.test(s)) A.push('escena.js parece dibujar subtítulos propios: no hace falta, el texto lo pone Recorte')
  }
  if (!p.palabras.length) E.push('no hay voz ni guion.md: pon "voz": { "frases" } o { "archivo", "palabras" } en cine.json, o guion.md para probar')
  if (p.palabras.length && !p.renglones) E.push('falta subtitulos.txt: el guion, una frase por renglón, con *negrita*, [caja] y {Icono}palabra, como en el Explicativo')
  else if (p.frases.length) {
    const sinNegrita = p.frases.filter((f) => f.p.length >= 3 && !f.p.some((w) => w.k || w.c)).length
    if (sinNegrita) A.push(`subtitulos.txt: ${sinNegrita} frase${sinNegrita > 1 ? 's' : ''} sin *negrita* ni [caja]: sin marcas va todo fino y gris`)
  }
  if (datos.titular && String(datos.titular).split(/\s+/).filter(Boolean).length > 6) A.push('el titular pasa de seis palabras: el gancho, de dos a cinco')
  if (datos.musica) E.push(...musicaDe(datos, base).errores)
  for (const [i, s] of (datos.sonidos || []).entries()) {
    const { dir, ids } = bibliotecaSonidos(base)
    if (s.sonido && (!dir || !ids.includes(s.sonido))) E.push(`sonidos[${i}]: la biblioteca no tiene «${s.sonido}» (\`python kit/kit.py sonidos\`)`)
    if (s.archivo && !buscar(base, s.archivo)) E.push(`sonidos[${i}]: no encuentro «${s.archivo}»`)
    if (typeof s.en !== 'number') E.push(`sonidos[${i}]: "en" (el segundo)`)
  }
  if (p.cierre) E.push(...clipsDe({ cierre: datos.cierre }, base, { momentos: [], cierre: p.cierre }, 1080, 1920).errores)
  return { errores: [...new Set(E)], avisos: [...new Set(A)] }
}

function imprimir(r, p) {
  if (r.errores.length) { console.log(`✗ ${r.errores.length} cosa${r.errores.length > 1 ? 's' : ''} que arreglar:`); r.errores.forEach((e, i) => console.log(`  ${i + 1}. ${e}`)) }
  if (r.avisos.length) { console.log('Avisos (no frenan):'); r.avisos.forEach((e) => console.log(`  - ${e}`)) }
  if (!r.errores.length) console.log(`✓ cine.json bien: ${p.duracion} s${p.cierre ? ` (con ${(p.cierre.t1 - p.cierre.t0).toFixed(1)} s de cierre)` : ''}, ${p.frases.length} frases`)
}

/** Arma la composición: el motor, el kit, el texto, la escena del agente (con sus .js y sus carpetas) y los datos. */
function armar(p, { ancho, alto, muestras, carpeta, clips, sinTexto = false }) {
  rmSync(carpeta, { recursive: true, force: true })
  mkdirSync(carpeta, { recursive: true })
  for (const f of readdirSync(MOTOR)) if (/\.js$/.test(f) && statSync(join(MOTOR, f)).isFile()) copyFileSync(join(MOTOR, f), join(carpeta, f))
  for (const f of ['piezas.js', 'texto.js']) copyFileSync(join(AQUI, f), join(carpeta, f))
  // lo del agente: sus .js y sus carpetas de recursos (texturas, img, modelos-3d…)
  for (const f of readdirSync(p.base)) {
    const r = join(p.base, f)
    if (/^(\.|previas$|salida$|voz$|revision$)/.test(f)) continue
    if (statSync(r).isFile() && /\.(js|png|jpe?g|webp|hdr|glb|json)$/i.test(f) && f !== 'cine.json') copyFileSync(r, join(carpeta, f))
    else if (statSync(r).isDirectory()) cpSync(r, join(carpeta, f), { recursive: true })
  }
  for (const d of [join(p.base, '..', 'modelos-3d')]) if (existsSync(d) && !existsSync(join(carpeta, 'modelos-3d'))) cpSync(d, join(carpeta, 'modelos-3d'), { recursive: true })
  const letra = join(MOTOR, '..', 'fuentes', 'Figtree[wght].ttf')
  if (existsSync(letra)) copyFileSync(letra, join(carpeta, 'figtree.ttf'))
  if (clips?.length) { mkdirSync(join(carpeta, 'img'), { recursive: true }); posters(clips, carpeta) }
  const D = { ...p.datos, duracion: p.duracion, __palabras: p.palabras, __frases: p.frases, __iconos: p.iconos, __cierre: p.cierre, __clips: (clips || []).map((c) => ({ img: c.img, t0: c.t0 })), __sinTexto: sinTexto }
  writeFileSync(join(carpeta, 'datos.js'), `export default ${JSON.stringify(D)}\n`)
  writeFileSync(join(carpeta, 'index.html'), `<!doctype html>
<html lang="es"><head><meta charset="UTF-8" />
<style>* { margin: 0; padding: 0; } html, body { width: ${ancho}px; height: ${alto}px; overflow: hidden; background: #000; } #lienzo { width: 100%; height: 100%; display: block; }</style>
<script type="importmap">{ "imports": { "three": "${THREE}/build/three.module.js", "three/addons/": "${THREE}/examples/jsm/" } }</script>
</head><body>
<div id="root" data-composition-id="main" data-no-timeline data-start="0" data-duration="${p.duracion}" data-width="${ancho}" data-height="${alto}">
  <canvas id="lienzo" width="${ancho}" height="${alto}"></canvas>
</div>
<script type="module">
import { crearEscenario, conectarHyperFrames, U } from './escenario.js'
import * as escena from './escena.js'
import { crearTexto } from './texto.js'
import DATOS from './datos.js'
// lo que le llega a la escena: los datos y cuándo se dice algo (el segundo de una frase de la voz, la vez que diga)
const norm = (s) => String(s).normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().replace(/[^a-z0-9ñ ]/g, ' ').split(/\\s+/).filter(Boolean)
const PAL = (DATOS.__palabras || []).map((w) => ({ ...w, n: norm(w.texto).join('') }))
const D = { ...DATOS, palabras: DATOS.__palabras, cierre: DATOS.__cierre, cuando(frase, vez = 1) {
  const b = norm(frase); let vistas = 0
  for (let i = 0; i + b.length <= PAL.length; i++) if (b.every((x, k) => PAL[i + k].n === x || (x.length >= 4 && PAL[i + k].n.startsWith(x))) && ++vistas >= vez) return PAL[i].inicio
  console.error('cuando: la voz no dice «' + frase + '»'); return 0
} }
const E = crearEscenario(document.getElementById('lienzo'), { tono: 'neutro', exposicion: 1, brillo: 0.12, umbral: 1.1, vineta: 0.12, grano: 0.006, obturador: 0.5, fov: 38, ...(escena.ACABADO || {}), ancho: ${ancho}, alto: ${alto}, duracion: ${p.duracion}, muestras: ${muestras} })
// el texto va encima de lo que la escena dibuje en 2D
const propias = []
const encima = E.encima
E.encima = (fn) => propias.push(fn)
await escena.construir(E, D)
// dentro de Recorte el texto va en las pistas de su editor: aquí, solo la banda de detrás (si la hay)
const texto = await crearTexto({ U, DATOS, soloBanda: Boolean(DATOS.__sinTexto) })
// el cierre: después de la voz, solo la marca, a pantalla completa (el video del logo lo pone ffmpeg encima)
const fotos = {}
for (const c of DATOS.__clips || []) { const im = new Image(); im.src = './img/' + c.img; await im.decode().then(() => (fotos[c.img] = im)).catch(() => {}) }
encima((ctx, t, W, H) => {
  if (DATOS.__cierre && !DATOS.__sinTexto && t >= DATOS.__cierre.t0) {
    ctx.fillStyle = (DATOS.cierre && DATOS.cierre.fondo) || '#000'; ctx.fillRect(0, 0, W, H)
    const im = fotos['clip-cierre.png']; if (im) { const k = Math.max(W / im.naturalWidth, H / im.naturalHeight); ctx.drawImage(im, (W - im.naturalWidth * k) / 2, (H - im.naturalHeight * k) / 2, im.naturalWidth * k, im.naturalHeight * k) }
    return
  }
  for (const f of propias) f(ctx, t, W, H)
  texto(ctx, t, W, H)
})
conectarHyperFrames(E)
window.listo = true
</script>
</body></html>
`)
}

export async function hacer(ruta, op = {}) {
  const t0 = Date.now()
  const paso = (x) => console.log(`[${String(Math.round((Date.now() - t0) / 1000)).padStart(4)} s] ${x}`)
  const p = preparar(ruta)
  const r = revisar(p)
  imprimir(r, p)
  if (p.sinVoz) console.log('(sin voz: las palabras salen de guion.md a ritmo de voz, solo para probar)')
  if (r.errores.length) return { ok: false }
  if (op.revisa) return { ok: true }
  const [W, H] = TAM[p.datos.formato || '9:16']
  const { clips } = p.cierre ? clipsDe({ cierre: p.datos.cierre }, p.base, { momentos: [], cierre: p.cierre }, W, H) : { clips: [] }
  const carpeta = join(p.base, '.cine-3d')
  if (op.previa) {
    paso('armando las imágenes previas…')
    armar(p, { ancho: W / 2, alto: H / 2, muestras: 6, carpeta, clips })
    const salida = join(p.base, 'previas')
    rmSync(salida, { recursive: true, force: true })
    mkdirSync(salida, { recursive: true })
    const tiempos = Array.isArray(p.datos.previas) && p.datos.previas.length ? p.datos.previas : Array.from({ length: Math.ceil(p.duracion / 2) }, (_, i) => Math.min(p.duracion - 0.1, i * 2 + 0.6))
    const hechas = await capturar(carpeta, tiempos, salida, W / 2, H / 2, p.duracion)
    if (!hechas.length) { console.log('✗ no se pudieron sacar las previas (mira el error de arriba)'); return { ok: false } }
    if (hechas.length > 1) ffmpeg(['-i', join(salida, 'momento-%02d.png'), '-vf', `scale=300:-1,tile=${Math.min(hechas.length, 6)}x${Math.ceil(hechas.length / 6)}:padding=6:color=white`, '-frames:v', '1', join(salida, 'hoja.jpg')])
    paso(`✓ ${hechas.length} previas en previas/ (en ${tiempos.map((x) => x.toFixed(1)).join(', ')} s; todas en hoja.jpg). Míralas antes del video.`)
    return { ok: true }
  }
  const salida = resolve(op.salida || join(p.base, 'salida', 'video.mp4'))
  mkdirSync(dirname(salida), { recursive: true })
  // Dentro de Recorte, el video lo arma su editor: aquí solo la escena; lo demás va a sus pistas.
  const recorte = op.sinEditor ? null : recorteArmar(p.base, process.cwd())
  if (recorte && (await recorteVivo(recorte))) {
    const r = await conEditor(p, { W, H, carpeta, salida, recorte, op, paso, clips })
    if (r) return r
    paso('Recorte no responde: el texto, la voz y el cierre los pongo aquí (otro render)…')
  }
  paso(`armando la escena (${p.duracion} s, ${W}×${H})…`)
  armar(p, { ancho: W, alto: H, muestras: op.rapido ? 8 : Number(p.datos.muestras) || 24, carpeta, clips })
  paso('renderizando (de 1 a 3 minutos por cada 10 s)…')
  const mudo = join(carpeta, 'mudo.mp4')
  if (!hyperframes(['render', carpeta, '--quality', op.rapido ? 'standard' : 'high', '-o', mudo, '--quiet']) || !existsSync(mudo)) { console.log('✗ el render falló (mira el error de arriba)'); return { ok: false } }
  let video = mudo
  if (clips.length) { video = join(carpeta, 'con-cierre.mp4'); if (!componerClips(mudo, video, clips, W, H)) { console.log('✗ no se pudo poner el cierre'); return { ok: false } } }
  paso('el sonido…')
  // solo lo que se pide: sin música ni efectos si cine.json no los trae
  const { dir } = bibliotecaSonidos(p.base)
  const sonidos = (p.datos.sonidos || []).map((s) => ({ ruta: s.archivo ? buscar(p.base, s.archivo) : join(dir, `${s.sonido}.wav`), en: s.en, volumen: Math.min(1, Math.max(0.05, Number(s.volumen ?? 0.45))) })).filter((s) => s.ruta && existsSync(s.ruta))
  const ok = mezclar({ video, voz: p.datos.voz?.archivo ? p.rel(p.datos.voz.archivo) : null, efectos: null, sonidos, musica: p.datos.musica ? musicaDe(p.datos, p.base).musica : null, clips, duracion: p.duracion, salida })
  if (!ok) { console.log('✗ no se pudo mezclar el sonido'); return { ok: false } }
  paso(`✓ listo: ${salida}`)
  return { ok: true, salida }
}

/**
 * La escena sola (sin el texto ni el cierre) y la receta con lo demás, que arma el editor de Recorte. Devuelve null si
 * Recorte dejó de responder (entonces lo hace el motor, como antes).
 */
async function conEditor(p, { W, H, carpeta, salida, recorte, op, paso, clips }) {
  paso(`armando la escena (${p.duracion} s, ${W}×${H}; el texto, la voz y el cierre los pone el editor de Recorte en sus pistas)…`)
  armar(p, { ancho: W, alto: H, muestras: op.rapido ? 8 : Number(p.datos.muestras) || 24, carpeta, clips: [], sinTexto: true })
  paso('renderizando la escena (de 1 a 3 minutos por cada 10 s)…')
  const mudo = join(carpeta, 'mudo.mp4')
  if (!hyperframes(['render', carpeta, '--quality', op.rapido ? 'standard' : 'high', '-o', mudo, '--quiet']) || !existsSync(mudo)) { console.log('✗ el render falló (mira el error de arriba)'); return { ok: false } }
  const escena = rutaEscena(salida)
  mkdirSync(dirname(escena), { recursive: true })
  copyFileSync(mudo, escena)
  const conf = p.datos.texto || {}
  const tramos = Array.isArray(conf.tramos) && conf.tramos.length ? conf.tramos.slice().sort((a, b) => a.desde - b.desde) : [{ desde: 0, tema: conf.tema || 'oscuro' }]
  const claroEn = (t) => { let x = tramos[0]; for (const tr of tramos) if (tr.desde <= t) x = tr; return x.tema === 'claro' }
  const titular = p.datos.titular === false ? null : titularDe(p.palabras, p.datos.titular)
  const fin = p.cierre ? p.cierre.t0 : p.duracion
  const cierre = clips.find((c) => c.n === 'cierre')
  const { dir } = bibliotecaSonidos(p.base)
  const sonidos = (p.datos.sonidos || [])
    .map((s) => ({ ruta: s.archivo ? buscar(p.base, s.archivo) : dir && join(dir, `${s.sonido}.wav`), en: s.en, volumen: Math.min(1, Math.max(0.05, Number(s.volumen ?? 0.45))) }))
    .filter((s) => s.ruta && existsSync(s.ruta))
    .map((s) => sonidoReceta(recorte.trabajo, s, dir))
    .filter(Boolean)
  const receta = escribirReceta({
    trabajo: recorte.trabajo, salida, W, H, duracion: p.duracion, escena, finEscena: fin,
    voz: p.datos.voz?.archivo ? { ruta: p.rel(p.datos.voz.archivo), en: 0 } : null,
    textoVoz: p.sinVoz ? '' : p.palabras.map((w) => w.texto).join(' '),
    musica: p.datos.musica ? musicaDe(p.datos, p.base).musica : null,
    sonidos,
    titular: titular ? textoTitular(titular, W, H, p.datos.luz || '#4fb3ff') : null,
    subtitulos: {
      pieza: 'subtitulos-explicativo',
      valores: { colorTexto: '#ffffff', conCaja: true, sombra: !conf.banda && conf.sombra !== false, colorFrases: true },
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
  paso(`✓ listo: ${salida} (lo armó el editor de Recorte: el titular, el texto, la voz${p.datos.musica ? ', la música' : ''}${p.cierre ? ' y el cierre' : ''} van en sus pistas)`)
  return { ok: true, salida, editor: true, receta }
}

if (/hacer\.mjs$/.test(process.argv[1] || '') && /cine/.test(process.argv[1] || '')) {
  const args = process.argv.slice(2)
  const i = args.indexOf('--salida')
  const ruta = args.find((a, k) => !a.startsWith('--') && args[k - 1] !== '--salida') || '.'
  const r = await hacer(ruta, { revisa: args.includes('--revisa'), previa: args.includes('--previa'), rapido: args.includes('--rapido'), sinEditor: args.includes('--sin-editor'), salida: i >= 0 ? args[i + 1] : undefined })
  process.exit(r.ok ? 0 : 1)
}
void spawnSync
