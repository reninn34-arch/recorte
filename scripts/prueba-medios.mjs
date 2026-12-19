// Prueba el pedido de imágenes y clips del agente sin gastar créditos: el kit deja el pedido,
// Recorte (mediosagente.ts) lo atiende con generadores falsos en lugar de Flow y ChatGPT, y se
// comprueban los límites (sin elegir, máximo de clips) y que las referencias no salgan de la carpeta.
// npm run prueba:medios
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { atenderMedios, mediosConectados } from '../src/main/mediosagente.ts'

const elegido = { imagenes: true, videos: true, modeloImagen: 'ChatGPT Imágenes' }
assert.deepEqual(mediosConectados(elegido, { flow: true, chatgpt: false }), { ...elegido, imagenes: false })
assert.deepEqual(mediosConectados(elegido, { flow: false, chatgpt: true }), { ...elegido, videos: false })
assert.deepEqual(mediosConectados({ imagenes: true, videos: true }, { flow: false, chatgpt: true }), { imagenes: false, videos: false })

const raiz = resolve(import.meta.dirname, '..')
const python = process.platform === 'win32' ? 'python' : 'python3'
const dir = mkdtempSync(join(tmpdir(), 'recorte-medios-'))
mkdirSync(join(dir, 'kit'))
mkdirSync(join(dir, 'entrada'))
copyFileSync(join(raiz, 'python', 'kit', 'kit.py'), join(dir, 'kit', 'kit.py'))
spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=400x400', '-frames:v', '1', join(dir, 'entrada', 'foto.jpg')])

/** Corre una orden del kit y devuelve su código, su JSON y su error. */
function kit(args) {
  return new Promise((ok) => {
    const h = spawn(python, ['kit/kit.py', ...args], { cwd: dir })
    let o = ''
    let e = ''
    h.stdout.on('data', (b) => (o += b))
    h.stderr.on('data', (b) => (e += b))
    h.on('close', (codigo) => ok({ codigo, r: o.trim() ? JSON.parse(o.trim().split('\n').at(-1)) : null, error: e.trim() }))
  })
}

const pedidos = []
const falsos = {
  conectado: () => true,
  // Las imágenes nunca preguntan: elegir el modelo ya es el permiso.
  confirmar: async (detalle) => { assert.ok(detalle.tope, 'solo los clips piden permiso'); return true },
  flow: async (pedido, carpeta) => {
    pedidos.push(pedido)
    const archivo = join(carpeta, `bajado-${pedidos.length}${pedido.tipo === 'video' ? '.mp4' : '.png'}`)
    spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=64x64:d=1', ...(pedido.tipo === 'video' ? [] : ['-frames:v', '1']), archivo])
    return { archivo, creditos: pedido.tipo === 'video' ? 10 : 0, correo: 'prueba' }
  },
  chatgpt: async (_pedido, carpeta, nombre) => {
    const archivo = join(carpeta, `${nombre}.png`)
    spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=64x64', '-frames:v', '1', archivo])
    return archivo
  }
}
const lineas = []

try {
  // 1. Con Flow para imágenes y clips.
  let parar = atenderMedios(dir, { imagenes: true, videos: true, modeloImagen: 'Nano Banana 2.1', modeloVideo: 'Veo 3.1 - Lite' }, '9:16', falsos, (l) => lineas.push(l))
  const img = await kit(['imagen', 'una taza de café humeante sobre una mesa de madera, luz de mañana', '--ref', 'entrada/foto.jpg', '--ref', '../fuera.jpg'])
  assert.equal(img.codigo, 0, img.error)
  assert.match(img.r.archivo, /^medios\/img-\w+\.png$/)
  assert.ok(existsSync(join(dir, img.r.archivo)), 'la imagen está en medios/')
  assert.equal(pedidos[0].tipo, 'imagen')
  assert.equal(pedidos[0].formato, '9:16')
  assert.equal(pedidos[0].modelo, 'Nano Banana 2.1')
  assert.equal(pedidos[0].referencias.length, 1, 'solo la referencia de dentro de la carpeta')
  console.log(`imagen con Flow y su referencia: ${img.r.archivo} ✓`)

  const clips = await Promise.all([1, 2, 3, 4].map((i) => kit(['clip', `toma ${i} de la cafetería`])))
  assert.equal(clips.filter((c) => c.codigo === 0).length, 3, 'tres clips como mucho por ronda')
  const negado = clips.find((c) => c.codigo !== 0)
  assert.match(negado.error, /Ya pediste 3 clips/)
  assert.ok(pedidos.filter((p) => p.tipo === 'video').every((p) => p.tope >= 20), 'cada clip lleva su tope de costo')
  console.log('clips: 3 a la vez y el cuarto se niega (gastan créditos) ✓')
  parar()

  // 1b. Tomas, editar imagen, cámara y efecto: el kit arma el pedido; Recorte lo atiende con las mismas cuentas.
  parar = atenderMedios(dir, { imagenes: true, videos: true, modeloImagen: 'Nano Banana 3', modeloVideo: 'Veo 3.1 - Lite' }, '9:16', falsos, (l) => lineas.push(l))
  const antes = pedidos.length
  const t = await kit(['tomas', 'entrada/foto.jpg', '--planos', 'cenital, desde la canasta'])
  assert.equal(t.codigo, 0, t.error)
  assert.equal(t.r.medios.length, 2, 'una imagen por plano')
  assert.ok(t.r.medios.every((m) => m.archivo && existsSync(join(dir, m.archivo))), 'cada toma baja a medios/')
  const nuevos = pedidos.slice(antes)
  assert.ok(nuevos.some((p) => /cenital verdadera/.test(p.prompt)) && nuevos.some((p) => /desde la canasta/.test(p.prompt)))
  assert.ok(nuevos.every((p) => p.tipo === 'imagen' && p.referencias.length === 1 && /misma escena/.test(p.prompt)))
  const e = await kit(['editar-imagen', 'entrada/foto.jpg', 'ponle un saco azul'])
  assert.equal(e.codigo, 0, e.error)
  assert.match(pedidos.at(-1).prompt, /Edita la primera imagen: ponle un saco azul\. Conserva todo lo demás exactamente igual/)
  const c = await kit(['clip', 'ella camina hacia la puerta', '--ref', 'entrada/foto.jpg', '--camara', 'orbita', '--velocidad', 'lenta'])
  assert.equal(c.codigo, 0, c.error)
  assert.match(pedidos.at(-1).prompt, /orbits around the subject in a smooth arc, very slow and gentle\. In the scene: ella camina/)
  assert.equal(pedidos.at(-1).referencias.length, 1)
  const sinRef = await kit(['clip', 'algo', '--camara', 'acercar'])
  assert.notEqual(sinRef.codigo, 0)
  assert.match(sinRef.error, /--camara anima una imagen/)
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=128x128:d=2', '-pix_fmt', 'yuv420p', join(dir, 'entrada', 'v.mp4')])
  const ef = await kit(['clip', 'cielo de tormenta', '--efecto', '--video', 'entrada/v.mp4'])
  assert.equal(ef.codigo, 0, ef.error)
  assert.equal(pedidos.at(-1).modelo, 'Omni 1.2 Flash')
  assert.match(pedidos.at(-1).prompt, /^Edit this video\. Change: cielo de tormenta\./)
  assert.ok(pedidos.at(-1).video && pedidos.at(-1).tope > 0, 'el trozo a editar va como video, con su tope por segundo')
  const inexistente = await kit(['editar-imagen', 'entrada/no-existe.jpg', 'ponle un bigote'])
  assert.notEqual(inexistente.codigo, 0, 'sin imagen de origen válida no se genera nada')
  assert.match(inexistente.error, /no hay ninguna válida/)
  console.log('tomas, editar imagen, cámara y efecto de video ✓')
  parar()

  // 2. Imágenes con ChatGPT y sin clips elegidos.
  parar = atenderMedios(dir, { imagenes: true, videos: false, modeloImagen: 'ChatGPT Imágenes' }, '16:9', falsos, (l) => lineas.push(l))
  const gpt = await kit(['imagen', 'un logo minimalista'])
  assert.equal(gpt.codigo, 0, gpt.error)
  assert.equal(gpt.r.hecho, 'ChatGPT Imágenes')
  assert.ok(existsSync(join(dir, gpt.r.archivo)))
  const sinClip = await kit(['clip', 'algo'])
  assert.notEqual(sinClip.codigo, 0)
  assert.match(sinClip.error, /no eligió generar clips/)
  const sinOrigen = await kit(['editar-imagen', 'entrada/foto.jpg', 'ponle un sombrero rojo'])
  assert.notEqual(sinOrigen.codigo, 0, 'editar una imagen con ChatGPT se niega: no recibe la imagen de origen')
  assert.match(sinOrigen.error, /ChatGPT Imágenes no la recibe/)
  console.log('imagen con ChatGPT; clip sin elegirlo: se niega y lo explica ✓')
  parar()

  // 3. Sin nada elegido.
  parar = atenderMedios(dir, undefined, '9:16', falsos, () => {})
  const nada = await kit(['imagen', 'algo'])
  assert.notEqual(nada.codigo, 0)
  assert.match(nada.error, /no eligió generar imágenes/)
  console.log('sin imágenes elegidas: se niega y lo explica ✓')
  parar()

  // 4. Varias a la vez con `kit.py medios`: se piden juntas, Flow las hace en paralelo, se recogen después.
  let consultas = 0
  const previosAlRechazo = pedidos.length
  parar = atenderMedios(dir, { imagenes: true, videos: true }, '9:16', {
    ...falsos, confirmar: async detalle => { consultas++; assert.ok(detalle.tope); return false }
  }, () => {})
  const denegado = await kit(['clip', 'una ola'])
  assert.match(denegado.error, /Sin autorización/)
  assert.notEqual((await kit(['clip', 'otra ola'])).codigo, 0)
  assert.equal(consultas, 1)
  assert.equal(pedidos.length, previosAlRechazo)
  // Rechazar un clip no frena las imágenes, que salen sin preguntar.
  assert.equal((await kit(['imagen', 'otra ola'])).codigo, 0)
  assert.equal(consultas, 1)
  assert.equal(pedidos.length, previosAlRechazo + 1)
  parar()
  // Sin la cuenta conectada no se pide nada ni se pregunta.
  parar = atenderMedios(dir, { imagenes: true, videos: true }, '9:16', {
    ...falsos, conectado: () => false, confirmar: async () => { consultas++; return true }
  }, () => {})
  assert.match((await kit(['imagen', 'una ola sin cuenta'])).error, /Sin conexión/)
  assert.match((await kit(['clip', 'una ola sin cuenta'])).error, /Sin conexión/)
  assert.equal(consultas, 1)
  assert.equal(pedidos.length, previosAlRechazo + 1)
  parar()
  const lentos = {
    ...falsos,
    flow: async (pedido, carpeta) => {
      await new Promise((r) => setTimeout(r, 3000))
      return falsos.flow(pedido, carpeta)
    }
  }
  parar = atenderMedios(dir, { imagenes: true, videos: false, modeloImagen: 'Nano Banana 2.1' }, '9:16', lentos, () => {})
  const lista = join(dir, 'lista.json')
  const { writeFileSync } = await import('node:fs')
  writeFileSync(lista, JSON.stringify([1, 2, 3, 4, 5].map((i) => ({ nombre: `escena${i}`, tipo: 'imagen', prompt: `escena ${i} de la cafetería` }))))
  const t0 = Date.now()
  const encargo = await kit(['medios', 'lista.json', '--sin-esperar'])
  assert.equal(encargo.codigo, 0, encargo.error)
  assert.equal(encargo.r.pedidos, 5)
  const demoraPedido = Date.now() - t0
  console.log(`kit.py medios --sin-esperar devolvió el control en ${demoraPedido} ms`)
  assert.ok(demoraPedido < 2500, 'con --sin-esperar vuelve al momento')
  const recogida = await kit(['medios', 'lista.json'])
  const tardo = Date.now() - t0
  assert.equal(recogida.codigo, 0, recogida.error)
  assert.ok(recogida.r.ok, JSON.stringify(recogida.r))
  assert.deepEqual(recogida.r.medios.map((m) => m.nombre), ['escena1', 'escena2', 'escena3', 'escena4', 'escena5'])
  assert.ok(recogida.r.medios.every((m) => existsSync(join(dir, m.archivo))), 'cada una con su archivo')
  // 5 de 3 s cada una: en paralelo, unos 3-6 s; de una en una serían 15.
  assert.ok(tardo < 11_000, `en paralelo (tardó ${tardo} ms)`)
  const otraVez = await kit(['medios', 'lista.json'])
  assert.ok(otraVez.r.medios.every((m) => m.reutilizado), 'lo ya generado no se pide dos veces')
  console.log(`kit.py medios: 5 imágenes juntas en ${(tardo / 1000).toFixed(1)} s (de una en una, 15 s) y no se repiten ✓`)
  parar()

  assert.ok(lineas.some((l) => /^Imagen 1/.test(l)) && lineas.some((l) => /^Clip 3/.test(l)), 'el chat ve lo que se genera')
  console.log('prueba medios: ok')
} catch (error) {
  console.error(`prueba medios: error · ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
} finally {
  rmSync(dir, { recursive: true, force: true })
  process.exit(process.exitCode ?? 0)
}
