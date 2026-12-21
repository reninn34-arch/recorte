// Los motores 3D dentro de Recorte: la escena entra al editor como una toma y lo demás (el titular, el texto palabra por
// palabra, la voz, la música, los sonidos y el cierre de la marca) va a sus pistas. Aquí no hay navegador con three.js:
// HyperFrames es uno falso que pinta un color, y los subtítulos animados, un WebM con un cuadro rojo.
// npm run prueba:motor3d-editor
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { armarConEditor, marcaArmado } from '../src/main/armareditor.ts'
import { proyectoDesdeReceta } from '../src/main/recetaeditor.ts'
import { datosServidorArmar, servirGraficos } from '../src/main/servidorgraficos.ts'
import { encajarVoz } from '../src/main/encajevoz.ts'
import { avisoVozLarga, cambiarVoz, encajeDeVoz, frasesSubtitulos, huellaSubtitulos, normalizarVoces } from '../src/shared/timeline.ts'
import * as R from '../python/motor3d/recorte.mjs'
import { frasesDe, palabrasDeTexto } from '../python/motor3d/explicativo/linea.js'

const raiz = resolve(import.meta.dirname, '..')
const dir = mkdtempSync(join(tmpdir(), 'recorte-motor3d-'))
const ff = (...a) => assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', ...a]).status, 0, a.join(' '))
/** El color medio de un recuadro de un cuadro del MP4. */
const color = (mp4, t, x, y, w = 16, h = 16) => [
  ...spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', '-vf', `format=rgb24,crop=${w}:${h}:${x}:${y},scale=1:1:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' }).stdout
]
const leer = (r) => JSON.parse(readFileSync(r, 'utf8'))
try {
  // 1. Lo que el motor le pasa al editor
  const pal = palabrasDeTexto('Mira esto. Un termo que no se enfría nunca. Y lo mejor: sin pilas.')
  const T = R.titularDe(pal)
  assert.deepEqual(T.palabras.map((p) => p.t), ['MIRA', 'ESTO'], 'el titular: la primera frase de la voz, en mayúsculas')
  assert.ok(Math.abs(T.hasta - (pal[1].fin + 10 / 30)) < 1e-9)
  assert.deepEqual(R.titularDe(pal, 'Ojo aquí').palabras.map((p) => p.t), ['OJO', 'AQUÍ'], 'o el que pida el agente')
  assert.equal(R.titularDe(palabrasDeTexto('una dos tres cuatro cinco seis siete ocho nueve diez once doce.')), null, 'sin titular si la primera frase pasa de diez palabras')
  const tv = R.textoTitular(T, 1080, 1920, '#ffb347')
  assert.equal(tv.texto, 'MIRA *ESTO*', 'la última palabra, del color de la luz')
  assert.ok(tv.y < 0.35 && tv.color_clave === '#ffb347' && tv.fuente === 'gruesa' && tv.animacion === 'palabras' && tv.palabras.length === 2, `arriba en vertical, palabra a palabra: ${JSON.stringify(tv)}`)
  assert.ok(R.textoTitular(T, 1920, 1080, '#ffb347').y > 0.65, 'abajo en horizontal')
  assert.ok(R.textoTitular(R.titularDe(pal, 'Esto cambia absolutamente todo para siempre jamás'), 1080, 1920, '#fff').texto.includes('\n'), 'uno largo va en dos renglones')
  const frases = frasesDe(pal, ['Mira *esto.*', 'Un {Coffee}[termo] que no se *enfría* nunca.', 'Y lo mejor: sin pilas.'])
  const tercera = frases[2].p[0].a
  const fr = R.frasesReceta(frases, { titularHasta: T.hasta + 0.2, fin: 6, claroEn: (t) => t >= tercera - 0.1 })
  assert.equal(fr.length, 2, 'mientras se ve el titular, ninguna frase')
  assert.equal(fr[0].texto, 'Un {Coffee}[*termo*] que no se *enfría* nunca.', 'con sus marcas (la caja también en negrita)')
  assert.ok(fr[0].desde >= T.hasta + 0.2 - 0.001 && Math.abs(fr[0].hasta - (tercera - 1 / 30)) < 0.002 && fr[1].hasta === 6)
  assert.equal(fr[0].palabras.length, 7)
  assert.ok(!fr[0].color && fr[1].color === '#111111', 'en un capítulo claro, la frase va en letra oscura')
  assert.equal(R.relativa('/a/b', '/a/b/c/d.mp4'), 'c/d.mp4')
  assert.equal(R.relativa('/a/b', '/a/x.mp4'), null, 'lo de fuera de la carpeta de trabajo no va')
  const bib = join(dir, 'bib')
  assert.deepEqual(R.sonidoReceta('/a/b', { ruta: join(bib, 'golpe.wav'), en: 1.23456, volumen: 0.4 }, bib), { sonido: 'golpe', en: 1.235, volumen: 0.4 }, 'de la biblioteca, por su nombre')
  assert.deepEqual(R.sonidoReceta('/a/b', { ruta: '/a/b/medios/clic.wav', en: 2, volumen: 0.5 }, bib), { archivo: 'medios/clic.wav', en: 2, volumen: 0.5 })
  assert.equal(R.sonidoReceta('/a/b', { ruta: '/otro/clic.wav', en: 2, volumen: 0.5 }, bib), null)
  console.log('el titular, las frases y los sonidos, como los lleva la receta ✓')

  // 2. Una creación con los tres motores, el kit y Recorte escuchando
  const creaciones = join(dir, 'creaciones')
  const trabajo = join(creaciones, 'c1', 'trabajo')
  mkdirSync(join(trabajo, 'kit'), { recursive: true })
  cpSync(join(raiz, 'python', 'motor3d'), join(trabajo, 'motor3d'), { recursive: true })
  cpSync(join(raiz, 'python', 'motor3d', 'cine', 'ejemplo'), join(trabajo, 'cine'), { recursive: true })
  cpSync(join(raiz, 'python', 'motor3d', 'explicativo', 'ejemplo'), join(trabajo, 'explicativo'), { recursive: true })
  cpSync(join(raiz, 'python', 'estilos', 'plastilina'), join(trabajo, 'estilos', 'plastilina'), { recursive: true })
  // HyperFrames falso (el de node_modules/.bin de la carpeta de trabajo va primero): pinta la escena de azul y anota si
  // se le pidió sin texto
  const renders = join(dir, 'renders.log')
  const falso = join(trabajo, 'node_modules', '.bin', 'hyperframes')
  mkdirSync(dirname(falso), { recursive: true })
  writeFileSync(
    falso,
    `#!/usr/bin/env node
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process')
const a = process.argv.slice(2), carpeta = a[1], salida = a[a.indexOf('-o') + 1]
const html = fs.readFileSync(path.join(carpeta, 'index.html'), 'utf8')
const v = (k) => new RegExp('data-' + k + '="([0-9.]+)"').exec(html)[1]
const datos = fs.readFileSync(path.join(carpeta, 'datos.js'), 'utf8')
fs.appendFileSync(${JSON.stringify(renders)}, JSON.stringify({ carpeta: path.basename(carpeta), sinTexto: datos.includes('"__sinTexto":true') }) + '\\n')
const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x3232C8:s=' + v('width') + 'x' + v('height') + ':d=' + v('duration') + ':r=30', '-pix_fmt', 'yuv420p', salida], { stdio: 'inherit' })
process.exit(r.status)
`
  )
  chmodSync(falso, 0o755)
  // En Windows el motor busca el lanzador .cmd de npm, no el archivo con shebang.
  if (process.platform === 'win32') writeFileSync(falso + '.cmd', '@echo off\r\nnode "%~dp0hyperframes" %*\r\n')
  const ultimoRender = () => readFileSync(renders, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).at(-1)
  // Los subtítulos animados (en la app, con la pieza «subtitulos-explicativo» y HyperFrames): un cuadro rojo abajo a la izquierda.
  const animados = []
  const animar = async (carpetaProyecto, tl, ancho, alto) => {
    const { inicio, duracion, frases: fs } = frasesSubtitulos(tl)
    animados.push({ tl, frases: fs })
    const ruta = join(carpetaProyecto, 'media', `subtitulos-${animados.length}.webm`)
    mkdirSync(dirname(ruta), { recursive: true })
    const lado = Math.round(ancho * 0.1)
    ff('-f', 'lavfi', '-i', `color=c=black@0.0:s=${ancho}x${alto}:d=${duracion.toFixed(3)}:r=30,format=yuva420p,drawbox=x=${lado / 2}:y=${Math.round(alto * 0.9)}:w=${lado}:h=${lado}:color=red@1:t=fill:replace=1`, '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', ruta)
    return { ruta, inicio, duracion, huella: huellaSubtitulos(tl) }
  }
  await servirGraficos(creaciones, async () => ({ ancho: 1, alto: 1 }), (pedido, onProgreso) => armarConEditor(pedido, onProgreso, animar))
  const armar = datosServidorArmar()
  writeFileSync(join(trabajo, 'kit', 'rutas.json'), JSON.stringify({ ffmpeg: 'ffmpeg', ffprobe: 'ffprobe', armar }))
  assert.deepEqual(R.recorteArmar(join(trabajo, 'cine')), { ...armar, trabajo }, 'el motor encuentra a Recorte desde su carpeta')
  assert.equal(await R.recorteVivo(armar), true)
  process.env.RECORTE_KIT_PINTA = '1'
  assert.equal(R.recorteArmar(join(trabajo, 'cine')), null, 'cuando Recorte le pide al kit que pinte, el motor no le vuelve a pedir que arme')
  delete process.env.RECORTE_KIT_PINTA
  const muerto = { url: 'http://127.0.0.1:9/armar', token: 'x', trabajo }
  assert.equal(await R.recorteVivo(muerto), false)
  assert.equal((await R.armarEnRecorte(muerto, join(trabajo, 'x.json'))).sinConexion, true, 'sin Recorte, el motor lo hace él')
  const motor = (...args) =>
    new Promise((ok, mal) => {
      const h = spawn(process.execPath, args, { cwd: trabajo, env: { ...process.env } })
      let out = ''
      let err = ''
      h.stdout.on('data', (b) => (out += b))
      h.stderr.on('data', (b) => (err += b))
      h.on('error', mal)
      h.on('close', (codigo) => (codigo === 0 ? ok(out) : mal(new Error(`${args.join(' ')}: ${codigo}\n${out}\n${err}`))))
    })

  // 3. Cine 3D: con voz, música, un sonido y el cierre de la marca (un logo cuadrado sobre su fondo)
  const guion = readFileSync(join(trabajo, 'cine', 'guion.md'), 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).join(' ')
  const palabras = palabrasDeTexto(guion)
  mkdirSync(join(trabajo, 'cine', 'voz'))
  writeFileSync(join(trabajo, 'cine', 'voz', 'palabras.json'), JSON.stringify(palabras))
  ff('-f', 'lavfi', '-i', `sine=f=220:d=${(palabras.at(-1).fin + 0.3).toFixed(2)}`, join(trabajo, 'cine', 'voz', 'voz.wav'))
  mkdirSync(join(trabajo, 'entrada'))
  mkdirSync(join(trabajo, 'medios'))
  ff('-f', 'lavfi', '-i', 'color=c=0x32C832:s=400x400', '-frames:v', '1', join(trabajo, 'entrada', 'logo.png'))
  ff('-f', 'lavfi', '-i', 'sine=f=330:d=30', join(trabajo, 'medios', 'musica.wav'))
  ff('-f', 'lavfi', '-i', 'sine=f=900:d=0.3', join(trabajo, 'medios', 'clic.wav'))
  const cineJson = leer(join(trabajo, 'cine', 'cine.json'))
  writeFileSync(
    join(trabajo, 'cine', 'cine.json'),
    JSON.stringify({
      ...cineJson,
      voz: { archivo: 'voz/voz.wav', palabras: 'voz/palabras.json' },
      musica: 'musica.wav',
      sonidos: [{ archivo: 'clic.wav', en: 2 }],
      cierre: { imagen: 'logo.png', fondo: '#ff00ff', dura: 1.5 },
      texto: { tramos: [{ desde: 0, tema: 'oscuro' }, { desde: palabras[12].inicio, tema: 'claro' }] }
    })
  )
  const outCine = await motor('motor3d/cine/hacer.mjs', 'cine', '--salida', 'salida/cine.mp4')
  assert.match(outCine, /lo armó el editor de Recorte/, outCine)
  assert.match(outCine, /armando con el editor: \d+ %/, 'va diciendo cómo va')
  assert.deepEqual(ultimoRender(), { carpeta: '.cine-3d', sinTexto: true }, 'la escena se renderiza sin el texto')
  const mp4Cine = join(trabajo, 'salida', 'cine.mp4')
  const rutaRecetaCine = join(trabajo, 'salida', 'escenas', 'cine.receta.json')
  const rc = leer(rutaRecetaCine)
  assert.deepEqual(rc.momentos[0], { tipo: 'video', archivo: 'salida/escenas/cine-escena.mp4', desde: 0, hasta: rc.momentos[1].desde }, 'la escena, como una toma')
  assert.ok(existsSync(join(trabajo, rc.momentos[0].archivo)))
  assert.equal(rc.momentos[1].tipo, 'marca')
  assert.equal(rc.momentos[1].archivo, 'entrada/logo.png')
  assert.equal(rc.momentos[1].fondo, '#ff00ff')
  assert.ok(Math.abs(rc.momentos[1].hasta - rc.momentos[1].desde - 1.5) < 0.01 && rc.duracion === rc.momentos[1].hasta, 'el cierre, después de la voz')
  assert.equal(rc.voz[0].archivo, 'cine/voz/voz.wav')
  assert.equal(rc.voz[0].texto, palabras.map((w) => w.texto).join(' '), 'la voz, con lo que dice')
  assert.equal(rc.musica.archivo, 'medios/musica.wav')
  assert.deepEqual(rc.sonidos, [{ archivo: 'medios/clic.wav', en: 2, volumen: 0.45 }])
  assert.equal(rc.textos.length, 1)
  assert.equal(rc.textos[0].texto.replace('\n', ' '), 'POR QUÉ NO SE *ENFRÍA*', 'el titular del gancho (sin signos, como en el motor), como un texto del editor')
  assert.equal(rc.textos[0].color_clave, '#4fb3ff')
  assert.equal(rc.subtitulos.pieza, 'subtitulos-explicativo')
  assert.equal(rc.subtitulos.valores.colorFrases, true)
  assert.ok(rc.subtitulos.frases.length === 4 && rc.subtitulos.frases[0].desde >= rc.textos[0].hasta - 0.001, 'las frases, después del titular')
  assert.ok(rc.subtitulos.frases.some((f) => f.color === '#111111') && rc.subtitulos.frases.some((f) => !f.color), 'las del tramo claro, en letra oscura')

  // En el proyecto del editor: cada cosa en su pista, nada fijo
  const proyecto = join(dir, 'proyecto-cine')
  mkdirSync(proyecto)
  const pc = await proyectoDesdeReceta(rutaRecetaCine, trabajo, proyecto, rc.duracion)
  assert.ok(pc && pc.fijos === 0 && pc.tramosFijos.length === 0, 'ningún tramo fijo')
  const tl = pc.timeline
  assert.equal(tl.clips.length, 2, 'la escena y el fondo del cierre')
  assert.ok(tl.clips[0].mudo && pc.medios.find((m) => m.id === tl.clips[0].fuente)?.ruta.endsWith('cine-escena.mp4'), `la escena (sin sonido propio: el de Cine 3D va en sus pistas): ${JSON.stringify(tl.clips[0])}`)
  assert.ok(tl.capas?.some((c) => pc.medios.find((m) => m.id === c.fuente)?.ruta.endsWith('logo.png') && c.ancho === 1), 'el logo, entero sobre su fondo')
  const titular = tl.textos.find((t) => !t.subtitulo)
  assert.ok(titular && titular.fuente === 'gruesa' && titular.mayusculas && titular.colorClave === '#4fb3ff' && titular.animacion === 'palabras' && titular.tiempos?.length === 5 && titular.posicion === 'arriba' && titular.salida === 'fundido', `el titular: ${JSON.stringify(titular)}`)
  const subs = tl.textos.filter((t) => t.subtitulo)
  assert.equal(subs.length, 4)
  assert.ok(subs.every((t) => t.tiempos?.length && t.y < 0.35), 'las frases con sus palabras, arriba como en el motor')
  assert.deepEqual(tl.subtitulosHF, { pieza: 'subtitulos-explicativo', valores: rc.subtitulos.valores }, 'animadas con la pieza del Explicativo')
  assert.ok(frasesSubtitulos(tl).frases.some((f) => f.col === '#111111'), 'la pieza recibe el color de cada frase')
  assert.equal(tl.voces?.[0]?.texto, rc.voz[0].texto)
  assert.ok(tl.musica && tl.sonidos?.length === 1, 'la música y el sonido, en sus pistas')
  console.log('Cine 3D: la receta y el proyecto del editor (la escena como toma; el titular, el texto, la voz, la música, el sonido y el cierre en sus pistas) ✓')

  // El video que armó el editor
  const marca = marcaArmado(mp4Cine)
  assert.ok(marca && marca.fijos === 0 && marca.receta === rutaRecetaCine, `la marca dice con qué receta se armó: ${JSON.stringify(marca)}`)
  assert.ok(marca.subtitulos && existsSync(marca.subtitulos.ruta) && marca.subtitulos.ruta.startsWith(join(trabajo, 'salida')), 'y deja los subtítulos animados junto al video')
  assert.equal(animados.length, 1, 'los subtítulos se animan una vez')
  const info = JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', mp4Cine], { encoding: 'utf8' }).stdout)
  const v = info.streams.find((s) => s.codec_type === 'video')
  assert.ok(v.width === 1080 && v.height === 1920 && info.streams.some((s) => s.codec_type === 'audio'))
  assert.ok(Math.abs(Number(info.format.duration) - rc.duracion) < 0.15, `dura lo de la receta: ${info.format.duration} / ${rc.duracion}`)
  const tSub = rc.subtitulos.frases[1].desde + 0.3
  const escena = color(mp4Cine, tSub, 532, 1100)
  const rojo = color(mp4Cine, tSub, 120, 1745)
  assert.ok(escena[2] > 150 && escena[0] < 90, `la escena: ${escena}`)
  assert.ok(rojo[0] > 180 && rojo[1] < 80 && rojo[2] < 80, `con los subtítulos animados encima: ${rojo}`)
  const tCierre = rc.momentos[1].hasta - 0.3
  const fondo = color(mp4Cine, tCierre, 8, 8)
  const logo = color(mp4Cine, tCierre, 532, 952)
  assert.ok(fondo[0] > 200 && fondo[1] < 60 && fondo[2] > 200, `el fondo del cierre: ${fondo}`)
  assert.ok(logo[1] > 150 && logo[0] < 90, `el logo: ${logo}`)
  console.log('Cine 3D: el video del editor, con los subtítulos animados y el cierre ✓')

  // Con --sin-editor, el motor lo hace todo él (con el texto en la escena)
  await motor('motor3d/cine/hacer.mjs', 'cine', '--salida', 'salida/cine-solo.mp4', '--sin-editor')
  assert.deepEqual(ultimoRender(), { carpeta: '.cine-3d', sinTexto: false })
  assert.ok(existsSync(join(trabajo, 'salida', 'cine-solo.mp4')) && !marcaArmado(join(trabajo, 'salida', 'cine-solo.mp4')))
  console.log('Cine 3D: con --sin-editor, como antes ✓')

  // 4. Explicativo 3D (el ejemplo: sin voz, con un capítulo claro)
  const outExp = await motor('motor3d/explicativo/hacer.mjs', 'explicativo', '--salida', 'salida/explicativo.mp4')
  assert.match(outExp, /lo armó el editor de Recorte/, outExp)
  assert.deepEqual(ultimoRender(), { carpeta: '.explicativo-3d', sinTexto: true }, 'el mundo se renderiza sin el texto')
  const re = leer(join(trabajo, 'salida', 'escenas', 'explicativo.receta.json'))
  assert.equal(re.momentos.length, 1, 'sin cierre: solo el mundo')
  assert.equal(re.momentos[0].archivo, 'salida/escenas/explicativo-escena.mp4')
  assert.equal(re.voz, undefined, 'sin voz (el ejemplo es para probar)')
  assert.equal(re.textos.length, 1)
  assert.equal(re.textos[0].color_clave, '#ffb347', 'la última palabra del titular, del color de la luz de su paleta')
  assert.ok(re.subtitulos.frases.some((f) => f.color === '#111111') && re.subtitulos.frases.some((f) => !f.color), 'en el capítulo claro, letra oscura')
  assert.equal(re.subtitulos.valores.sombra, false)
  assert.ok(marcaArmado(join(trabajo, 'salida', 'explicativo.mp4'))?.subtitulos, 'con sus subtítulos animados')
  console.log('Explicativo 3D: el mundo como toma; el titular, el texto palabra por palabra y su color por capítulo en el editor ✓')

  const cuantos = () => readFileSync(renders, 'utf8').trim().split('\n').length
  const nRenders = cuantos()
  const momentos = join(trabajo, 'explicativo', 'momentos.json')
  const datos = leer(momentos)
  datos.sonidos = []
  writeFileSync(momentos, JSON.stringify(datos))
  const repetido = await motor('motor3d/explicativo/hacer.mjs', 'explicativo', '--salida', 'salida/repetido.mp4')
  assert.match(repetido, /Reutilicé la escena 3D/)
  assert.equal(cuantos(), nRenders, 'otra salida con las mismas tarjetas no vuelve a renderizar la escena')
  assert.ok(marcaArmado(join(trabajo, 'salida', 'repetido.mp4'))?.receta)
  const tarjeta = datos.momentos.find(m => m.tarjeta?.tipo === 'cifra').tarjeta
  tarjeta.valor = '24'
  writeFileSync(momentos, JSON.stringify(datos))
  await motor('motor3d/explicativo/hacer.mjs', 'explicativo', '--salida', 'salida/otra.mp4')
  assert.equal(cuantos(), nRenders + 1, 'la tarjeta nueva sí exige otro render')
  const { prepararContexto, revisar } = await import('../python/motor3d/explicativo/hacer.mjs')
  tarjeta.decimales = -1
  writeFileSync(momentos, JSON.stringify(datos))
  assert.ok(revisar(prepararContexto(momentos)).errores.some(e => e.includes('decimales')))
  delete tarjeta.decimales
  const iconos = datos.momentos.find(m => m.tarjeta?.tipo === 'iconos').tarjeta
  iconos.iconos = ['House']
  writeFileSync(momentos, JSON.stringify(datos))
  assert.ok(revisar(prepararContexto(momentos)).errores.some(e => e.includes('dos a cuatro')))
  console.log('Explicativo 3D: se reutiliza la escena, se invalida al editar una tarjeta y se validan los iconos ✓')

  // 5. Director (plastilina), con voz: la escena entra con su sonido y la voz va en su pista
  const esc = leer(join(trabajo, 'estilos', 'plastilina', 'ejemplos', 'megalodon.json'))
  mkdirSync(join(trabajo, 'director'))
  ff('-f', 'lavfi', '-i', 'sine=f=220:d=3', join(trabajo, 'director', 'voz.wav'))
  writeFileSync(join(trabajo, 'director', 'escena.json'), JSON.stringify({ ...esc, voz: { archivo: 'voz.wav', desde: 0.5 } }))
  const outDir = await motor('motor3d/director/hacer.mjs', 'director/escena.json', '--salida', 'salida/director.mp4')
  assert.match(outDir, /lo armó el editor de Recorte/, outDir)
  const rd = leer(join(trabajo, 'salida', 'escenas', 'director.receta.json'))
  assert.deepEqual(rd.momentos.map((m) => [m.tipo, m.archivo, m.sonido]), [['video', 'salida/escenas/director-escena.mp4', true]], 'la escena con su sonido')
  assert.deepEqual(rd.voz, [{ archivo: 'director/voz.wav', en: 0.5 }], 'la voz en su pista, en su segundo')
  assert.equal(rd.textos, undefined)
  const proyectoDir = join(dir, 'proyecto-director')
  mkdirSync(proyectoDir)
  const pd = await proyectoDesdeReceta(join(trabajo, 'salida', 'escenas', 'director.receta.json'), trabajo, proyectoDir, rd.duracion)
  assert.ok(pd && !pd.timeline.clips[0].mudo && pd.timeline.voces?.[0]?.inicio === 0.5, `en el editor, la toma suena y la voz entra en su segundo: ${JSON.stringify(pd?.timeline.clips[0])}`)
  assert.ok(existsSync(join(trabajo, 'salida', 'director.mp4')) && existsSync(join(trabajo, 'salida', 'director-poster.jpg')))
  console.log('Director: la escena como toma con su sonido y la voz en su pista ✓')

  // 6. La voz generada por frases: en el editor cada frase es su pieza (con su texto, su voz y su ritmo) y juntas suenan
  // igual que la voz entera; una se vuelve a generar sola, al ritmo del video y dentro de su hueco.
  const pcm = (ruta) => spawnSync('ffmpeg', ['-v', 'error', '-i', ruta, '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], { encoding: 'buffer', maxBuffer: 1e9 }).stdout
  const dice = ['Un termo que no se enfría nunca.', 'Lo probé tres días seguidos,', 'y sigue caliente.']
  mkdirSync(join(trabajo, 'voz'), { recursive: true })
  writeFileSync(join(trabajo, 'voz', 'narracion.txt'), dice.join('\n'))
  const hechas = dice.map((texto, i) => {
    ff('-f', 'lavfi', '-i', `sine=f=${300 + i * 200}:d=${1.5 + i * 0.4}`, '-af', 'adelay=200,apad=pad_dur=0.3', '-ar', '24000', join(trabajo, 'voz', `a1-0${i + 1}.wav`))
    return { texto, archivo: `voz/a1-0${i + 1}.wav`, duracion: 2 + i * 0.4 }
  })
  writeFileSync(join(trabajo, 'voz', 'respuesta-a1.json'), JSON.stringify({ ok: true, voz: 'Charon', frases: hechas }))
  writeFileSync(join(trabajo, 'voz', '.frases.json'), JSON.stringify(Object.fromEntries(hechas.map((x) => [x.texto, { ...x, voz: 'Charon' }]))))
  const porFrases = async (motorDe, args, nombre, juntaEn, ritmo) => {
    await motor(motorDe, ...args, '--salida', `salida/${nombre}.mp4`)
    const ruta = join(trabajo, 'salida', 'escenas', `${nombre}.receta.json`)
    const r = leer(ruta)
    assert.deepEqual(r.voz.map((x) => [x.texto, x.origen, x.ritmo]), hechas.map((x) => [x.texto, x.archivo, ritmo]), `${nombre}: una pieza por frase`)
    const entera = pcm(join(trabajo, juntaEn))
    assert.ok(Buffer.concat(r.voz.map((x) => pcm(join(trabajo, x.archivo)))).equals(entera), `${nombre}: las frases seguidas son la misma voz, muestra por muestra`)
    r.voz.forEach((x, i) => assert.equal(Math.round((x.en - r.voz[0].en) * 48000) * 2, r.voz.slice(0, i).reduce((n, y) => n + pcm(join(trabajo, y.archivo)).length, 0), `${nombre}: la frase ${i + 1}, en su segundo`))
    const carpeta = join(dir, `proyecto-${nombre}`)
    mkdirSync(carpeta)
    const p = await proyectoDesdeReceta(ruta, trabajo, carpeta, r.duracion)
    assert.deepEqual(p.timeline.voces.map((x) => [x.texto, x.voz, x.ritmo]), dice.map((x) => [x, 'Charon', ritmo]), `${nombre}: en el editor, cada frase con su texto y su voz`)
    return p.timeline
  }
  const datosCine = leer(join(trabajo, 'cine', 'cine.json'))
  writeFileSync(join(trabajo, 'cine', 'cine.json'), JSON.stringify({ ...datosCine, voz: { frases: '../voz/narracion.txt' }, texto: undefined }))
  writeFileSync(join(trabajo, 'cine', 'subtitulos.txt'), dice.join('\n'))
  const conFrases = await porFrases('motor3d/cine/hacer.mjs', ['cine'], 'cine-frases', 'cine/voz/voz-explicativo.wav', 1.12)
  const exp = leer(momentos)
  writeFileSync(momentos, JSON.stringify({ ...exp, voz: { frases: '../voz/narracion.txt' }, titular: 'Ojo aquí', momentos: [{ ...exp.momentos[0], palabra: 'Un termo', tarjeta: undefined }, { ...exp.momentos[0], palabra: 'Lo probé', tarjeta: undefined }] }))
  writeFileSync(join(trabajo, 'explicativo', 'subtitulos.txt'), dice.join('\n'))
  await porFrases('motor3d/explicativo/hacer.mjs', ['explicativo'], 'explicativo-frases', 'explicativo/voz/voz-explicativo.wav', 1.12)
  writeFileSync(join(trabajo, 'director', 'escena.json'), JSON.stringify({ ...esc, voz: { frases: '../voz/narracion.txt', desde: 0.5 } }))
  await porFrases('motor3d/director/hacer.mjs', ['director/escena.json'], 'director-frases', 'director/voz/voz-explicativo.wav', 1)

  const [f1, f2, f3] = conFrases.voces
  const encaje = encajeDeVoz(conFrases, f2.id)
  assert.ok(encaje.ritmo === 1.12 && Math.abs(encaje.hueco - (f3.inicio - f2.inicio)) < 0.001)
  const nueva = async (d, e) => {
    const ruta = join(dir, 'proyecto-cine-frases', 'media', 'voz-nueva.wav')
    ff('-f', 'lavfi', '-i', `sine=f=500:d=${d}`, '-af', 'adelay=300,apad=pad_dur=0.4', '-ar', '24000', ruta)
    return encajarVoz(ruta, e)
  }
  const igual = await nueva(1.9, encaje)
  assert.ok(Math.abs(igual.duracion - 1.93 / 1.12) < 0.08 && igual.sobra === 0, `sin sus silencios y al ritmo del video: ${JSON.stringify(igual)}`)
  const justa = await nueva(encaje.hueco * 1.18, encaje)
  assert.ok(justa.duracion <= encaje.hueco + 0.05, `algo más larga: un poco más rápida y cabe (${justa.duracion} en ${encaje.hueco})`)
  const larga = await nueva(encaje.hueco * 2, encaje)
  assert.ok(larga.sobra > 0.3 && /se monta con lo que sigue/.test(avisoVozLarga(larga.sobra)), 'la que no cabe se avisa, no se acelera de más')
  assert.equal(avisoVozLarga(0), undefined)
  const rehecha = cambiarVoz(conFrases, f2.id, { archivo: 'media/voz-nueva.wav', duracion: igual.duracion, texto: 'Lo probé tres dí-as', voz: 'Charon' })
  assert.deepEqual([rehecha.voces[0], rehecha.voces[2]], [f1, f3], 'rehacer una frase no toca las demás')
  assert.ok(rehecha.voces[1].inicio === f2.inicio && rehecha.voces[1].ritmo === 1.12, 'se queda en su segundo y recuerda su ritmo')
  assert.equal(encajeDeVoz({ ...conFrases, voces: normalizarVoces([{ ...f2, ritmo: undefined }], 9) }, f2.id), undefined, 'fuera de los videos 3D, como siempre')
  console.log('la voz generada llega por frases en los tres motores, suena igual y se rehace una sola a su ritmo ✓')

  // Si Recorte no responde, el motor lo mezcla él
  writeFileSync(join(trabajo, 'kit', 'rutas.json'), JSON.stringify({ armar: { url: 'http://127.0.0.1:9/armar', token: 'x' } }))
  const solo = await motor('motor3d/director/hacer.mjs', 'director/escena.json', '--salida', 'salida/director-solo.mp4')
  assert.doesNotMatch(solo, /editor de Recorte/)
  assert.ok(existsSync(join(trabajo, 'salida', 'director-solo.mp4')) && !marcaArmado(join(trabajo, 'salida', 'director-solo.mp4')))
  console.log('sin Recorte, el motor lo hace todo él ✓')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
process.exit(0)
