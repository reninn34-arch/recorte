// El video del agente lo dibuja el editor: `python kit/kit.py armar` le pasa la receta a Recorte (POST /armar), que la
// convierte en el proyecto del editor y la exporta con su motor. Solo lo que el editor no sabe armar lo pinta el kit
// (sin textos, solo esos segundos). Sin Recorte, el kit lo pinta él como antes. npm run prueba:armar-editor
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { armarConEditor, marcaArmado } from '../src/main/armareditor.ts'
import { datosServidorArmar, datosServidorEstilos, servirGraficos } from '../src/main/servidorgraficos.ts'
import { aprenderRecursos, catalogoAgente, huellaEntrega, sugerirRecursos } from '../src/main/recursos.ts'

const raiz = resolve(import.meta.dirname, '..')
const dir = mkdtempSync(join(tmpdir(), 'recorte-armar-'))
process.env.RECORTE_USERDATA = dir
const ff = (...a) => assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', ...a]).status, 0, a.join(' '))
const python = process.env.RECORTE_PYTHON || (spawnSync('python3', ['--version']).status === 0 ? 'python3' : 'python')
/** El color medio de un recuadro de un cuadro del MP4. */
const color = (mp4, t, x, y, w = 16, h = 16) => [
  ...spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', '-vf', `format=rgb24,crop=${w}:${h}:${x}:${y},scale=1:1:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' }).stdout
]
try {
  // La carpeta de creaciones con una creación: su trabajo con el kit, fotos y un video corto.
  const trabajo = join(dir, 'creaciones', 'c1', 'trabajo')
  mkdirSync(join(trabajo, 'entrada'), { recursive: true })
  cpSync(join(raiz, 'python', 'kit'), join(trabajo, 'kit'), { recursive: true })
  ff('-f', 'lavfi', '-i', 'color=c=0xC83232:s=800x600', '-frames:v', '1', join(trabajo, 'entrada', 'roja.jpg'))
  ff('-f', 'lavfi', '-i', 'color=c=0x3232C8:s=600x900', '-frames:v', '1', join(trabajo, 'entrada', 'azul.jpg'))
  // Un video de 0,08 s: el editor no lo arma (es menos de un tramo mínimo) y lo pinta el kit.
  ff('-f', 'lavfi', '-i', 'color=c=0x32C832:s=320x240:d=0.08:r=25', '-pix_fmt', 'yuv420p', join(trabajo, 'entrada', 'verde.mp4'))
  writeFileSync(
    join(trabajo, 'receta.json'),
    JSON.stringify({
      ancho: 360, alto: 640, fps: 25, duracion: 4.5, fondo: '#101010', transicion: 0,
      salida: 'salida/final.mp4',
      momentos: [
        { tipo: 'foto', archivo: 'entrada/roja.jpg', desde: 0, hasta: 1.5, acercar: false, rotulo: 'Hola' },
        { tipo: 'video', archivo: 'entrada/verde.mp4', desde: 1.5, hasta: 3 },
        { tipo: 'foto', archivo: 'entrada/azul.jpg', desde: 3, hasta: 4.5, acercar: false }
      ]
    })
  )

  // Recorte escucha (como en la app) y deja su dirección en rutas.json del kit.
  await servirGraficos(join(dir, 'creaciones'), async () => ({ ancho: 1, alto: 1 }), (pedido, onProgreso) => armarConEditor(pedido, onProgreso), undefined, { sugerir: sugerirRecursos })
  const armar = datosServidorArmar()
  assert.ok(armar?.url.endsWith('/armar'), 'el servidor da su dirección de armar')
  const rutas = (extra) => writeFileSync(join(trabajo, 'kit', 'rutas.json'), JSON.stringify({ ffmpeg: 'ffmpeg', ffprobe: 'ffprobe', ...extra }))
  rutas({ armar })
  // El kit corre aparte (sin bloquear: el servidor de Recorte está en este mismo proceso).
  const kit = (...args) => ejecutarKit('armar', 'receta.json', ...args)
  const ejecutarKit = (...args) =>
    new Promise((ok, mal) => {
      const h = spawn(python, ['kit/kit.py', ...args], { cwd: trabajo, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } })
      let out = ''
      let err = ''
      h.stdout.on('data', (b) => (out += b))
      h.stderr.on('data', (b) => (err += b))
      h.on('error', mal)
      h.on('close', (codigo) => {
        if (codigo !== 0) return mal(new Error(`kit armar ${args.join(' ')}: ${codigo}\n${err}\n${out}`))
        ok({ json: JSON.parse(out.trim().split('\n').pop()), log: err })
      })
    })

  // Unos fotogramas de prueba, del editor.
  const p = await kit('--prueba', '0.5,3.5')
  assert.equal(p.json.motor, 'editor de Recorte', `los fotogramas los dibuja el editor: ${JSON.stringify(p.json)}`)
  assert.deepEqual(p.json.pruebas.map(r => r.replaceAll('\\', '/')), ['revision/prueba-00.50.jpg', 'revision/prueba-03.50.jpg'])
  assert.ok(p.json.pruebas.every((x) => existsSync(join(trabajo, x))))
  const enPrueba = color(join(trabajo, 'revision', 'prueba-03.50.jpg'), 0, 172, 20)
  assert.ok(enPrueba[2] > 150 && enPrueba[0] < 90, `en 3,5 s, la foto azul llena el cuadro (arriba no hay franja): ${enPrueba}`)

  // El video entero.
  const v = await kit()
  assert.equal(v.json.motor, 'editor de Recorte', `el video lo dibuja el editor: ${JSON.stringify(v.json)}`)
  assert.equal(v.json.salida.replaceAll('\\', '/'), 'salida/final.mp4')
  assert.equal(v.json.tramos_del_kit, 1, 'el tramo del video que el editor no arma lo pinta el kit')
  assert.match(v.log, /armando con el editor: \d+ %/, 'va diciendo cómo va')
  assert.ok(existsSync(join(trabajo, v.json.hoja)), 'y deja su hoja de revisión')
  const ultimo = JSON.parse(readFileSync(join(trabajo, 'salida', '.ultimo-render.json'), 'utf8'))
  assert.ok(ultimo.salida.replaceAll('\\', '/') === 'salida/final.mp4' && !ultimo.huella, `kit.py donde encuentra el video del editor: ${JSON.stringify(ultimo)}`)
  assert.ok(Math.abs(v.json.duracion - 4.5) < 0.1 && v.json.ancho === 360 && v.json.alto === 640, `duración y tamaño de la receta: ${JSON.stringify(v.json)}`)
  const mp4 = join(trabajo, 'salida', 'final.mp4')
  const rojo = color(mp4, 0.5, 172, 20)
  const verde = color(mp4, 2.2, 172, 300)
  const azul = color(mp4, 3.6, 172, 20)
  assert.ok(rojo[0] > 150 && rojo[2] < 90, `la foto roja llena el cuadro (sin franja arriba): ${rojo}`)
  assert.ok(verde[1] > 150 && verde[0] < 90, `el tramo que pintó el kit (el video verde, quieto): ${verde}`)
  assert.ok(azul[2] > 150 && azul[0] < 90, `la foto azul: ${azul}`)
  const negro = color(mp4, 4.48, 172, 300)
  assert.ok(Math.max(...negro) < 60, `el fundido a negro del final del kit: ${negro}`)
  // La marca del armado: la entrega sabe que el video ya es el del editor y dónde están los tramos sin textos.
  const marca = marcaArmado(mp4)
  assert.ok(marca && marca.fijos === 1 && marca.editables >= 2 && existsSync(marca.piezas), `la marca del armado: ${JSON.stringify(marca)}`)
  const piezaVerde = color(marca.piezas, 2.2, 172, 300)
  const piezaNegra = color(marca.piezas, 0.5, 172, 300)
  assert.ok(piezaVerde[1] > 150 && Math.max(...piezaNegra) < 30, `los tramos del kit: solo ese, lo demás en negro: ${piezaVerde} ${piezaNegra}`)
  // Si el MP4 cambia (lo volvió a pintar otro), la marca ya no vale.
  writeFileSync(join(trabajo, 'salida', 'otro.mp4'), readFileSync(mp4).subarray(0, 1000))
  assert.equal(marcaArmado(join(trabajo, 'salida', 'otro.mp4')), null)
  console.log(`armar con el editor: fotogramas de prueba y video del editor, con el tramo que no sabe armar pintado por el kit (${v.log.match(/armando con el editor/g).length} avisos de progreso) ✓`)

  rutas({ armar, estilos: datosServidorEstilos(), turno: 'replica' })
  const analizar = async archivo => {
    const inicio = performance.now()
    const { json } = await ejecutarKit('analizar', archivo, '--referencia')
    console.log('Análisis local', Math.round(performance.now() - inicio), 'ms', json.reutilizado ? 'reutilizado' : 'nuevo')
    return json
  }
  const { biblioteca } = await analizar(mp4)
  assert.equal((await analizar(mp4)).reutilizado, true)
  assert.match(biblioteca.referencia, /^[a-f0-9]{64}$/)
  const receta = join(trabajo, 'bandas.json')
  const datos = {
    ancho: 360, alto: 640, fps: 25, duracion: 2, fundido_final: 0, salida: 'salida/bandas.mp4',
    momentos: [{ tipo: 'foto', archivo: 'entrada/roja.jpg', desde: 0, hasta: 2 }],
    textos: [{ texto: 'Prueba', desde: 0, hasta: 2 }],
    biblioteca: { textos: { 1: 'cine-apertura' }, insertar: [{ id: 'bandas-cine', inicio: 0, duracion: 2 }] }
  }
  writeFileSync(receta, JSON.stringify(datos))
  const armado = await ejecutarKit('armar', 'bandas.json')
  assert.equal(JSON.parse(readFileSync(receta, 'utf8')).biblioteca.referencia, biblioteca.referencia)
  const cine = { salida: join(trabajo, armado.json.salida) }
  const idEntrega = await huellaEntrega(cine.salida)
  assert.equal(catalogoAgente().referencias[idEntrega].apariciones, 1)
  for (const y of [20, 606]) {
    assert.ok(color(cine.salida, 0, 172, y)[0] > 110, 'empieza sin banda')
    assert.ok(color(cine.salida, 1, 172, y)[0] < 25, 'banda negra')
    const fin = color(cine.salida, 1.92, 172, y)
    assert.ok(fin[0] > 110, 'se retira la banda ' + y + ' ' + fin + ' centro ' + color(cine.salida, 1.92, 172, 210))
  }
  const { proyectoDesdeReceta } = await import('../src/main/recetaeditor.ts')
  const nuevo = join(dir, 'otro-chat')
  mkdirSync(nuevo)
  cpSync(join(trabajo, 'entrada'), join(nuevo, 'entrada'), { recursive: true })
  const otra = join(nuevo, 'otra.json')
  writeFileSync(otra, JSON.stringify({ ...datos, biblioteca, textos: [{ texto: 'Nuevo título', desde: 0, hasta: 1 }] }))
  const segundo = await proyectoDesdeReceta(otra, nuevo, nuevo, 2)
  assert.equal(segundo.timeline.capas.filter(c => c.fuente === 'r-bandas-cine').length, 2)
  assert.equal(segundo.timeline.textos[0].texto, 'Nuevo título')
  assert.equal(segundo.timeline.textos[0].animacion, 'juntar')
  assert.equal(segundo.timeline.textos[0].claves.tamano.at(-1).f, 1)
  console.log('Bandas en MP4 y efecto de referencia en otro chat ✓')
  writeFileSync(otra, JSON.stringify({ ...datos, biblioteca: { referencia: idEntrega, aplicar: true, objetos: false } }))
  const soloTexto = await proyectoDesdeReceta(otra, nuevo, nuevo, 2)
  assert.equal(soloTexto.timeline.textos[0].animacion, 'juntar')
  assert.ok(!soloTexto.timeline.capas?.length)
  const variante = join(trabajo, 'variante.mp4')
  ff('-i', mp4, '-vf', 'hflip', '-an', variante)
  const similar = await analizar(variante)
  assert.notEqual(similar.biblioteca.referencia, biblioteca.referencia)
  assert.ok(similar.sugerencias?.[0]?.titulo, JSON.stringify(similar))
  assert.deepEqual(sugerirRecursos({ ...similar.resumen, formato: '1:1' }), [])
  assert.deepEqual(sugerirRecursos({ ...similar.resumen, cortes_por_minuto: 500 }), [])
  writeFileSync(otra, JSON.stringify({ ...datos, biblioteca: similar.biblioteca }))
  const sinCambios = await proyectoDesdeReceta(otra, nuevo, nuevo, 2)
  assert.equal(sinCambios.timeline.textos[0].animacion, undefined)
  console.log('La referencia parecida sugiere el estilo sin imponerlo ✓')
  const prisma = join(trabajo, 'recursos', 'prisma')
  mkdirSync(prisma, { recursive: true })
  const ruta = join(prisma, 'disco.jpg')
  cpSync(join(trabajo, 'entrada', 'roja.jpg'), ruta)
  const disco = { id: 'disco', tipo: 'imagen', nombre: 'Disco', ruta, ancho: 64, alto: 64, conAudio: false, duracion: 0 }
  const original = { ...segundo.timeline, capas: segundo.timeline.capas.map(c => ({ ...c, fuente: disco.id })) }
  const guardar = [{ nombre: 'Pórtico', etiquetas: ['arquitectura'], capas: [1, 2], textos: [1] }]
  for (let i = 0; i < 2; i++) aprenderRecursos(original, [disco], trabajo, trabajo, { guardar })
  const guardadas = catalogoAgente().recursos.filter(r => r.nombre === 'Pórtico')
  assert.equal(guardadas.length, 1)
  assert.equal(guardadas[0].capas, 2)
  writeFileSync(otra, JSON.stringify({ ...datos, textos: [], biblioteca: { insertar: [{ id: guardadas[0].id, inicio: 0, rotulos: ['Museo'] }] } }))
  const tercero = await proyectoDesdeReceta(otra, nuevo, nuevo, 2)
  assert.equal(tercero.timeline.textos[0].texto, 'Museo')
  assert.equal(tercero.timeline.textos[0].animacion, 'juntar')
  assert.equal(tercero.timeline.capas.length, 2)
  assert.equal(original.textos[0].texto, 'Nuevo título')
  aprenderRecursos(original, [disco], trabajo, trabajo)
  assert.ok(catalogoAgente().recursos.some(r => r.nombre === 'prisma' && r.capas === 2))
  writeFileSync(otra, JSON.stringify({ ...datos, biblioteca: undefined }))
  assert.ok(!(await proyectoDesdeReceta(otra, nuevo, nuevo, 2)).timeline.capas?.length)
  console.log('Composición original en otro chat, texto nuevo y uso opcional ✓')

  // Sin Recorte (no contesta), el kit lo pinta él como antes.
  rutas({ armar: { url: 'http://127.0.0.1:9/armar', token: 'x' } })
  const solo = await kit('--todo')
  assert.equal(solo.json.motor, undefined, 'lo pintó el kit')
  assert.match(solo.log, /Recorte no responde/, 'y lo dice')
  assert.ok(existsSync(mp4))
  console.log('sin Recorte, el kit pinta el video él mismo ✓')

  // Una receta fuera de la carpeta de creaciones no se arma.
  const fuera = await fetch(armar.url, { method: 'POST', headers: { authorization: `Bearer ${armar.token}` }, body: JSON.stringify({ receta: join(dir, 'receta.json'), base: dir }) })
  assert.equal(fuera.status, 400)
  const sinClave = await fetch(armar.url, { method: 'POST', body: '{}' })
  assert.equal(sinClave.status, 401)
  console.log('armar: solo dentro de la carpeta de creaciones y con la contraseña ✓')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
process.exit(0)
