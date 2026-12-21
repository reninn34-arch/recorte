// Un video de un estilo 3D desde escena.json, con un solo comando. El agente solo escribe escena.json (qué pasa en
// cada momento); esto hace lo demás: lo revisa, arma la composición con el motor y el kit del estilo, saca las
// imágenes previas o renderiza el video y le pone el sonido (y la voz, si la hay).
//
//   node motor3d/director/hacer.mjs escena.json --revisa          solo revisa (un segundo)
//   node motor3d/director/hacer.mjs escena.json --previa          una imagen por momento en previas/ (un minuto)
//   node motor3d/director/hacer.mjs escena.json [--salida salida/video.mp4] [--rapido]   el video con sonido
//
// Dentro de Recorte, el video lo arma su editor (../recorte.mjs): la escena entra como una toma con su sonido (los
// efectos y la música) y la voz va en su pista, editable. --sin-editor (o si Recorte no responde) lo mezcla todo aquí.
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, extname, isAbsolute, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createServer } from 'node:http'
import { leerPalabras, resolver } from './linea.js'
import { imprimir, revisar } from './revisar.mjs'
import { abrirPagina, playwright, THREE } from '../navegador.mjs'
import { vozDeFrases } from '../explicativo/hacer.mjs'
import { armarEnRecorte, escribirReceta, recorteArmar, recorteVivo, rutaEscena } from '../recorte.mjs'

const DIRECTOR = import.meta.dirname
const MOTOR = resolve(DIRECTOR, '..')
const HYPERFRAMES = 'hyperframes@0.8.206'
const TAM = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080] }

const leerJson = (ruta) => JSON.parse(readFileSync(ruta, 'utf8').replace(/^﻿/, ''))

/** La carpeta del estilo con su director (kit.js + director.json): en la carpeta de trabajo del agente o junto al motor. */
function carpetaEstilo(estilo, base) {
  if (!estilo || !/^[a-z0-9-]+$/.test(estilo)) return null
  const candidatas = [
    join(base, 'habilidades', `estilo-${estilo}`),
    join(process.cwd(), 'habilidades', `estilo-${estilo}`),
    join(MOTOR, '..', 'habilidades', `estilo-${estilo}`),
    join(MOTOR, '..', 'estilos', estilo),
  ]
  return candidatas.find((c) => existsSync(join(c, 'kit.js')) && existsSync(join(c, 'director.json'))) ?? null
}

/** Dónde están los modelos 3D de la biblioteca (modelos-3d/<id>/modelo.js). */
function carpetasModelos(base) {
  return [join(base, 'modelos-3d'), join(process.cwd(), 'modelos-3d'), process.env.RECORTE_MODELOS, join(MOTOR, '..', 'modelos-3d')].filter((c) => c && existsSync(c))
}
function rutaModelo(id, base) {
  for (const c of carpetasModelos(base)) if (existsSync(join(c, id, 'modelo.js'))) return join(c, id, 'modelo.js')
  return null
}

/** Los personajes propios de la biblioteca (los que tienen esqueleto y animaciones): { id: su ficha }. */
function leerPersonajes(base, ids) {
  const P = {}
  for (const id of ids) {
    try {
      const f = leerJson(join(dirname(rutaModelo(id, base)), 'ficha.json'))
      if (f.tipo === 'personaje') P[id] = { nombre: f.nombre, descripcion: f.descripcion, acciones: f.acciones || {} }
    } catch { /* sin ficha, es un modelo como los demás */ }
  }
  return P
}

/** Los escenarios propios de la biblioteca (el .glb de todo un lugar), como ambientes: { id: { descripcion, fondo, propio } }. */
function leerEscenarios(base, ids) {
  const A = {}
  for (const id of ids) {
    try {
      const f = leerJson(join(dirname(rutaModelo(id, base)), 'ficha.json'))
      if (f.tipo === 'escenario') A[id] = { descripcion: `${f.nombre}. ${f.descripcion}`, fondo: f.cielo || '#cfe4f5', luz: { color: '#fffaf2', relleno: 0.7, cielo: '#f3f7ff', suelo: '#a8a39b' }, propio: id }
    } catch { /* sin ficha, es un modelo como los demás */ }
  }
  return A
}

/** Los objetos ya hechos (director/hechos/) y los ambientes (director/ambientes/): { id: json }. */
const leerCarpeta = (dir) => Object.fromEntries(existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => [f.slice(0, -5), leerJson(join(dir, f))]) : [])

/** Lee escena.json y todo lo que el revisor necesita saber (las palabras de la voz, el estilo, los modelos). */
export function prepararContexto(ruta) {
  const archivo = resolve(ruta), base = dirname(archivo)
  const datos = leerJson(archivo)
  const rel = (r) => (isAbsolute(r) ? r : join(base, r))
  let palabras = [], trozosVoz = null
  // la voz que genera Recorte, por frases (sin acelerar, salvo que pida "velocidad"); en el editor cada frase va suelta
  if (datos.voz?.frases && !datos.voz.archivo) {
    const r = vozDeFrases(datos.voz, base, 1)
    if (!r) throw new Error(`"voz": faltan frases generadas de ${datos.voz.frases} (corre \`python kit/kit.py voz ${datos.voz.frases}\`)`)
    palabras = r.palabras
    trozosVoz = r.trozos
    datos.voz = { ...datos.voz, archivo: r.archivo }
  } else if (datos.voz?.palabras) {
    try { palabras = leerPalabras(leerJson(rel(datos.voz.palabras))) } catch (e) { palabras = [] }
  }
  const estilo = carpetaEstilo(datos.estilo, base)
  const modelos = [...new Set(carpetasModelos(base).flatMap((c) => readdirSync(c).filter((n) => existsSync(join(c, n, 'modelo.js')))))]
  const personajes = leerPersonajes(base, modelos)
  datos.__personajes = personajes
  const ctx = {
    palabras,
    personajes,
    estiloEncontrado: datos.estilo ? Boolean(estilo) : undefined,
    conf: estilo ? leerJson(join(estilo, 'director.json')) : {},
    modelos,
    hechos: leerCarpeta(join(DIRECTOR, 'hechos')),
    ambientes: { ...leerEscenarios(base, modelos), ...leerCarpeta(join(DIRECTOR, 'ambientes')) },
    existe: (r) => existsSync(rel(r)),
  }
  return { archivo, base, datos, ctx, estilo, rel, trozosVoz }
}

export function hyperframes(args, silencio = true) {
  const local = [join(process.cwd(), 'node_modules', '.bin'), join(MOTOR, '..', '..', 'node_modules', '.bin')].map((d) => join(d, process.platform === 'win32' ? 'hyperframes.cmd' : 'hyperframes')).find(existsSync)
  const cmd = local ? [local] : ['npx', '--yes', HYPERFRAMES]
  const todo = [...cmd.slice(1), ...args]
  const op = { stdio: ['ignore', silencio ? 'ignore' : 'inherit', 'inherit'] }
  const r = process.platform === 'win32'
    ? spawnSync([cmd[0], ...todo].map((x) => (/[\s"&]/.test(x) ? `"${x}"` : x)).join(' '), { ...op, shell: true })
    : spawnSync(cmd[0], todo, op)
  return r.status === 0
}
export const ffmpeg = (args) => spawnSync(process.env.FFMPEG || 'ffmpeg', ['-v', 'error', '-y', ...args], { stdio: ['ignore', 'ignore', 'inherit'] }).status === 0

/** La composición: index.html, el motor, el director, el kit del estilo y los datos, todo en una carpeta. */
function armar(p, linea, { ancho, alto, muestras, carpeta }) {
  const { datos, ctx, estilo, rel, base } = p
  rmSync(carpeta, { recursive: true, force: true })
  mkdirSync(carpeta, { recursive: true })
  const copiarJs = (de, filtro = () => true) => { for (const f of readdirSync(de)) if (statSync(join(de, f)).isFile() && /\.js$/.test(f) && filtro(f)) copyFileSync(join(de, f), join(carpeta, f)) }
  copiarJs(MOTOR)
  if (existsSync(join(MOTOR, 'package.json'))) copyFileSync(join(MOTOR, 'package.json'), join(carpeta, 'package.json'))
  // del estilo: su kit y sus piezas (material.js…), no su escena de referencia
  copiarJs(estilo, (f) => f !== 'escena.js' && f !== 'guion.js')
  for (const f of ['escena.js', 'guion.js', 'linea.js', 'esculpir.js']) copyFileSync(join(DIRECTOR, f), join(carpeta, f))
  const copiarModelo = (id) => {
    const ruta = rutaModelo(id, base)
    copyFileSync(ruta, join(carpeta, `modelo-${id}.js`))
    // un personaje trae sus archivos al lado: modelo.glb y sus animaciones aparte
    for (const f of readdirSync(dirname(ruta))) if (/^modelo(\.\d+)?\.glb$/.test(f)) copyFileSync(join(dirname(ruta), f), join(carpeta, f.replace(/^modelo/, `modelo-${id}`)))
  }
  const lugar = ctx.ambientes[datos.ambiente ?? datos.direccion?.ambiente]?.propio
  if (lugar) copiarModelo(lugar)
  for (const o of datos.objetos || []) {
    if (o.modelo) copiarModelo(o.modelo)
    if (o.libre) copyFileSync(rel(o.libre), join(carpeta, `libre-${o.id}.js`))
  }
  if (datos.voz?.archivo) copyFileSync(rel(datos.voz.archivo), join(carpeta, 'voz' + (extname(datos.voz.archivo) || '.wav')))
  writeFileSync(join(carpeta, 'datos.js'), `export default ${JSON.stringify({ ...datos, __palabras: ctx.palabras, __hechos: ctx.hechos, __ambientes: ctx.ambientes })}\n`)
  writeFileSync(join(carpeta, 'estilo-director.js'), `export default ${JSON.stringify(ctx.conf)}\n`)
  writeFileSync(join(carpeta, 'index.html'), `<!doctype html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=${ancho}, height=${alto}" />
<style>* { margin: 0; padding: 0; } html, body { width: ${ancho}px; height: ${alto}px; overflow: hidden; background: #000; } #lienzo { width: 100%; height: 100%; display: block; }</style>
<script type="importmap">{ "imports": { "three": "${THREE}/build/three.module.js", "three/addons/": "${THREE}/examples/jsm/" } }</script>
</head>
<body>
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
</body>
</html>
`)
}

/**
 * Una imagen por cada tiempo, como momento-01.png, momento-02.png… Con playwright-core a mano (Recorte lo trae) abre la
 * composición y dibuja cada segundo: unos segundos. Si no está, renderiza un video liviano y saca los cuadros.
 */
export async function capturar(carpeta, tiempos, salida, W, H, duracion, medidas = []) {
  const nombre = (i) => join(salida, `momento-${String(i + 1).padStart(2, '0')}.png`)
  const pw = playwright([process.cwd(), join(MOTOR, '..', '..'), process.env.RECORTE_MODULOS])
  if (pw) {
    const srv = createServer((req, res) => {
      const ruta = join(carpeta, decodeURIComponent(new URL(req.url, 'http://x').pathname))
      if (!ruta.startsWith(carpeta) || !existsSync(ruta) || !statSync(ruta).isFile()) { res.writeHead(404); return res.end() }
      res.writeHead(200, { 'content-type': { '.js': 'text/javascript', '.html': 'text/html' }[extname(ruta)] || 'application/octet-stream' })
      res.end(readFileSync(ruta))
    }).listen(0)
    let nav = null
    try {
      nav = await abrirPagina(pw, { ancho: W, alto: H })
      if (nav) {
        const pag = nav.pagina
        pag.on('pageerror', (e) => console.log('[error en la escena]', e.message))
        pag.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) console.log('[error en la escena]', m.text()) })
        await pag.goto(`http://127.0.0.1:${srv.address().port}/index.html`)
        await pag.waitForFunction(() => window.listo === true, null, { timeout: 120000 })
        for (const [i, t] of tiempos.entries()) {
          await pag.evaluate((t) => window.verEn(t), t)
          await pag.locator('canvas').screenshot({ path: nombre(i) })
          medidas[i] = await pag.evaluate(() => globalThis.__director?.medir?.() ?? []).catch(() => [])
        }
        medidas.avisos = await pag.evaluate(() => globalThis.__director?.avisos ?? []).catch(() => [])
        return tiempos.map((_, i) => nombre(i))
      }
    } catch (e) {
      console.log('[previa]', String(e.message || e).split(String.fromCharCode(10))[0])
    } finally {
      await nav?.cerrar()
      srv.close()
      srv.closeAllConnections()
    }
  }
  // sin navegador a mano: un video liviano con HyperFrames y un cuadro por tiempo
  const video = join(carpeta, 'previa.mp4')
  if (!hyperframes(['render', carpeta, '--quality', 'draft', '-o', video, '--quiet']) || !existsSync(video)) return []
  return tiempos.filter((t, i) => ffmpeg(['-ss', String(Math.min(t, duracion - 0.05)), '-i', video, '-frames:v', '1', nombre(i)])).map((_, i) => nombre(i))
}

/** El momento de cada imagen previa: cuando lo que entra ya se asentó. */
const tiempoPrevia = (m) => Math.round(Math.min(m.t1 - 0.05, m.t0 + Math.max(0.6, (m.t1 - m.t0) * 0.6)) * 100) / 100

export async function hacer(ruta, op = {}) {
  const inicio = Date.now()
  const paso = (txt) => console.log(`[${String(Math.round((Date.now() - inicio) / 1000)).padStart(4)} s] ${txt}`)
  const p = prepararContexto(ruta)
  const r = revisar(p.datos, p.ctx)
  imprimir(r)
  if (r.errores.length) return { ok: false }
  if (op.revisa) return { ok: true }
  const linea = resolver(p.datos, p.ctx.palabras)
  const [W, H] = TAM[p.datos.formato || '9:16']
  const carpeta = join(p.base, '.escena-3d')

  if (op.previa) {
    paso('armando las imágenes previas…')
    armar(p, linea, { ancho: Math.round(W / 2), alto: Math.round(H / 2), muestras: 8, carpeta })
    const salida = join(p.base, 'previas')
    rmSync(salida, { recursive: true, force: true })
    const tiempos = linea.momentos.map(tiempoPrevia)
    mkdirSync(salida, { recursive: true })
    const medidas = []
    const hechas = await capturar(carpeta, tiempos, salida, Math.round(W / 2), Math.round(H / 2), linea.duracion, medidas)
    if (!hechas.length) { console.log('✗ no se pudieron sacar las imágenes previas (mira el error de arriba)'); return { ok: false } }
    // el director de arte: lo que actúa en cada momento tiene que verse grande y entero
    const notas = []
    linea.momentos.forEach((m, i) => {
      const med = medidas[i]
      if (!med?.length) return
      const actuan = new Set([...[m.datos.hace ?? []].flat().map((a) => a?.quien), ...[m.datos.camara?.mira ?? []].flat()].filter(Boolean))
      for (const x of med) if (actuan.has(x.id) && x.fuera > 0.3) notas.push(`momento ${m.n}: «${x.id}» queda cortado (${Math.round(x.fuera * 100)} % fuera del cuadro). Aléjate o muévelo`)
      const vistos = med.filter((x) => actuan.has(x.id))
      // lo chico al lado de lo grande está bien (un pez junto a un megalodón); lo que no puede ser es que todo lo que
      // actúa se vea chico
      const mayor = vistos.reduce((a, x) => (x.area > a.area ? x : a), { area: 0 })
      if (vistos.length && mayor.area < 0.06 && !['general', 'todo'].includes(m.datos.camara?.plano)) notas.push(`momento ${m.n}: lo que pasa se ve chico («${mayor.id}», ${Math.round(mayor.area * 100)} % del cuadro). Acércate (plano "cerca", "mira" a lo que actúa) o dale más "tam"`)
      if (actuan.size && !vistos.length) notas.push(`momento ${m.n}: no se ve nada de lo que actúa (${[...actuan].join(', ')})`)
    })
    notas.push(...(medidas.avisos ?? []))
    if (notas.length) { console.log('Director de arte (míralo en las previas y arréglalo en escena.json):'); notas.forEach((n) => console.log(`  - ${n}`)) }
    else if (medidas.some((x) => x?.length)) console.log('Director de arte: lo que actúa se ve grande y entero en cada momento ✓')
    writeFileSync(join(salida, 'arte.txt'), notas.join(String.fromCharCode(10)) + String.fromCharCode(10))
    if (hechas.length > 1) {
      const col = Math.min(hechas.length, p.datos.formato === '16:9' ? 3 : 5), fil = Math.ceil(hechas.length / col)
      ffmpeg(['-i', join(salida, 'momento-%02d.png'), '-vf', `scale=360:-1,tile=${col}x${fil}:padding=6:color=white`, '-frames:v', '1', join(salida, 'hoja.jpg')])
    }
    paso(`✓ ${hechas.length} imágenes previas en ${relative(process.cwd(), salida) || salida} (momento-01.png…${existsSync(join(salida, 'hoja.jpg')) ? ', todas juntas en hoja.jpg' : ''}). Míralas antes del video.`)
    return { ok: true, previas: salida }
  }

  const salida = resolve(op.salida || join(p.base, 'salida', 'video.mp4'))
  mkdirSync(dirname(salida), { recursive: true })
  paso(`armando la escena (${linea.momentos.length} momentos, ${linea.duracion} s, ${W}×${H})…`)
  armar(p, linea, { ancho: W, alto: H, muestras: op.rapido ? 10 : 32, carpeta })
  paso('renderizando la imagen (de 1 a 2 minutos por cada 10 s)…')
  const mudo = join(carpeta, 'mudo.mp4')
  if (!hyperframes(['render', carpeta, '--quality', op.rapido ? 'standard' : 'high', '-o', mudo, '--quiet']) || !existsSync(mudo)) { console.log('✗ el render falló (mira el error de arriba)'); return { ok: false } }
  paso('el sonido…')
  const G = await import(pathToFileURL(join(carpeta, 'guion.js')).href + `?${Date.now()}`)
  // grabaciones reales de la biblioteca de Recorte (nada sintetizado): solo los efectos que piden los momentos y la música
  const { sonidoReal } = await import(pathToFileURL(join(MOTOR, 'sonido-real.mjs')).href)
  const efectos = join(carpeta, 'efectos.wav')
  await sonidoReal(G, { conVoz: Boolean(G.VOZ), salida: efectos, desde: p.base })
  // Dentro de Recorte, el video lo arma su editor: la escena (con sus efectos y su música) es una toma y la voz va en su pista.
  const recorte = op.sinEditor ? null : recorteArmar(p.base, process.cwd())
  if (recorte && (await recorteVivo(recorte))) {
    const r = await conEditor(p, { W, H, mudo, efectos, G, salida, recorte, paso })
    if (r) return r
    paso('Recorte no responde: la voz la mezclo aquí…')
  }
  let ok
  if (G.VOZ) {
    const ms = Math.round((G.VOZ.desde ?? 0) * 1000)
    const filtro = `[1:a]adelay=${ms}|${ms},apad=whole_dur=${G.DURACION},loudnorm=I=-17:TP=-2,asplit=2[v1][v2];[2:a]loudnorm=I=-26:TP=-4:LRA=20[fx0];[fx0][v1]sidechaincompress=threshold=0.05:ratio=3:attack=10:release=250[fx];[v2][fx]amix=inputs=2:normalize=0:duration=longest,loudnorm=I=-16:TP=-1.5:LRA=11[a]`
    ok = ffmpeg(['-i', mudo, '-i', join(carpeta, G.VOZ.archivo), '-i', efectos, '-filter_complex', filtro, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', salida])
  } else ok = ffmpeg(['-i', mudo, '-i', efectos, '-af', 'loudnorm=I=-15:TP=-1.5:LRA=11', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', salida])
  if (!ok) { console.log('✗ no se pudo mezclar el sonido (¿está ffmpeg?)'); return { ok: false } }
  // el póster: un cuadro con todo armado
  ffmpeg(['-ss', String(G.POSTER), '-i', salida, '-frames:v', '1', '-q:v', '3', salida.replace(/\.mp4$/i, '') + '-poster.jpg'])
  paso(`✓ listo: ${salida}`)
  return { ok: true, salida }
}

/**
 * La escena con su sonido (los efectos y la música, sin la voz) como una toma, y la receta con la voz en su pista, que
 * arma el editor de Recorte. Devuelve null si Recorte dejó de responder (entonces se mezcla aquí, como antes).
 */
async function conEditor(p, { W, H, mudo, efectos, G, salida, recorte, paso }) {
  const escena = rutaEscena(salida)
  mkdirSync(dirname(escena), { recursive: true })
  if (!ffmpeg(['-i', mudo, '-i', efectos, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', escena])) { console.log('✗ no se pudo poner el sonido de la escena (¿está ffmpeg?)'); return { ok: false } }
  const receta = escribirReceta({
    trabajo: recorte.trabajo, salida, W, H, duracion: G.DURACION, escena, finEscena: G.DURACION, escenaConSonido: true,
    voz: G.VOZ ? { ruta: p.rel(p.datos.voz.archivo), en: G.VOZ.desde, trozos: p.trozosVoz } : null,
    textoVoz: p.ctx.palabras.map((w) => w.texto).join(' ')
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
  ffmpeg(['-ss', String(G.POSTER), '-i', salida, '-frames:v', '1', '-q:v', '3', salida.replace(/\.mp4$/i, '') + '-poster.jpg'])
  paso(`✓ listo: ${salida} (lo armó el editor de Recorte: la escena es una toma${G.VOZ ? ' y la voz va en su pista' : ''})`)
  return { ok: true, salida, editor: true, receta }
}

if (/hacer\.mjs$/.test(process.argv[1] || '') && /director/.test(process.argv[1] || '')) {
  const args = process.argv.slice(2)
  if (args.includes('--hechos')) {
    // lo que ya está hecho y bien terminado: úsalo antes de armar algo parecido
    console.log('Objetos hechos ("hecho": "<id>"; sus colores se cambian con "colores"):')
    for (const [id, H] of Object.entries(leerCarpeta(join(DIRECTOR, 'hechos')))) console.log(`- ${id}: ${H.descripcion} Colores: ${Object.keys(H.colores || {}).join(', ')}.`)
    console.log('')
    console.log('Ambientes ("ambiente": "<id>"):')
    for (const [id, A] of Object.entries(leerCarpeta(join(DIRECTOR, 'ambientes')))) console.log(`- ${id}: ${A.descripcion}`)
    const ids = [...new Set(carpetasModelos(process.cwd()).flatMap((c) => readdirSync(c).filter((n) => existsSync(join(c, n, 'modelo.js')))))]
    for (const [id, A] of Object.entries(leerEscenarios(process.cwd(), ids))) console.log(`- ${id}: ${A.descripcion} (propio)`)
    const propios = Object.entries(leerPersonajes(process.cwd(), ids))
    if (propios.length) {
      console.log('')
      console.log('Personajes propios ("modelo": "<id>"), con lo que saben hacer además de ir, girar, aparecer y salir:')
      for (const [id, P] of propios) console.log(`- ${id}: ${P.nombre}. Acciones: ${Object.keys(P.acciones).join(', ') || 'ninguna (solo se mueve entero)'}.`)
    }
    process.exit(0)
  }
  const ruta = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--salida')
  if (!ruta) {
    console.log('uso: node motor3d/director/hacer.mjs escena.json [--revisa | --previa | --salida salida/video.mp4] [--rapido] [--sin-editor]')
    process.exit(1)
  }
  const i = args.indexOf('--salida')
  const r = await hacer(ruta, { revisa: args.includes('--revisa'), previa: args.includes('--previa'), rapido: args.includes('--rapido'), sinEditor: args.includes('--sin-editor'), salida: i >= 0 ? args[i + 1] : undefined })
  process.exit(r.ok ? 0 : 1)
}
