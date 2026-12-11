// «Editar con IA» sin Flow de verdad (un Flow de mentira entrega imágenes): Tomas, Capas, Editar con zonas, Recortar,
// Poner en la línea de tiempo, y los errores (sin cuentas, sin derechos, otro modelo, imagen que no existe).
// npm run prueba:editar-imagen
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { herramientasRecorte } from '../src/main/mcprecorte.ts'
import { Proyectos } from '../src/main/proyectos.ts'
import { ponerModelosImagen } from '../src/shared/flow.ts'

const ok = (nombre) => console.log('bien ', nombre)
const dir = mkdtempSync(join(tmpdir(), 'recorte-prueba-editar-imagen-'))
const proyectos = new Proyectos(join(dir, 'proyectos'))
const ff = (...a) => assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', ...a]).status, 0)

const video = join(dir, 'clase.mp4')
ff('-f', 'lavfi', '-i', 'color=c=black:s=320x180:d=4:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video)
const foto = join(dir, 'foto.png')
ff('-f', 'lavfi', '-i', 'testsrc=s=320x180:d=1', '-frames:v', '1', foto)
// Una capa con la mitad transparente (lo que entrega Nano Banana 3) y una opaca (lo que no sirve como capa).
const conAlfa = join(dir, 'alfa.png')
ff('-f', 'lavfi', '-i', 'color=c=red:s=320x180:d=1', '-vf', 'format=rgba,geq=r=255:g=0:b=0:a=if(lt(X\\,160)\\,255\\,0)', '-frames:v', '1', conAlfa)

const id = 'p-prueba'
mkdirSync(proyectos.carpeta(id), { recursive: true })
proyectos.create({
  id,
  name: 'Prueba',
  source: { path: video, name: 'clase.mp4', duration: 4, width: 320, height: 180, fps: 30 },
  brand: { name: 'x', primary: '#ffffff', secondary: '#000000', font: 'Inter' },
  createdAt: 1,
  updatedAt: 1,
  transcription: 'pendiente',
  medios: [{ id: 'm-foto', ruta: foto, nombre: 'foto.png', tipo: 'imagen', duracion: 0, ancho: 320, alto: 180 }]
})

let conectado = true
let derechos = true
let falla = false
const pedidos = []
const flow = {
  conectado: () => conectado,
  derechos: () => derechos,
  generar: async (pedido, carpeta) => {
    pedidos.push(pedido)
    if (falla) throw new Error('Flow no contesta')
    // Las capas de elementos (no el fondo) salen transparentes; todo lo demás, una imagen normal.
    const transparente = /transparente|alfa/i.test(pedido.prompt) && /deja únicamente/.test(pedido.prompt)
    const destino = join(carpeta, `flow-${pedidos.length}.png`)
    writeFileSync(destino, readFileSync(transparente ? conAlfa : foto))
    return { archivo: destino, creditos: 0, correo: 'prueba@ejemplo.com' }
  }
}

const avisos = []
const herramientas = herramientasRecorte({
  proyectos,
  listarCreaciones: () => [],
  agregarRutas: async (pid, rutas) => {
    const p = proyectos.abrir(pid)
    const ids = rutas.map((_, k) => `m-nuevo-${(p.medios ?? []).length + k}`)
    p.medios = [...(p.medios ?? []), ...rutas.map((ruta, k) => ({ id: ids[k], ruta, nombre: `n${k}.png`, tipo: 'imagen', duracion: 0, ancho: 320, alto: 180 }))]
    proyectos.save(p)
    return { project: p, agregados: ids, fallos: [] }
  },
  avisarCambio: (p, quien, conTimeline) => avisos.push({ p, quien, conTimeline }),
  flow
})
const usar = (nombre, args) => {
  const h = herramientas.find((x) => x.nombre === nombre)
  assert.ok(h, `no existe la herramienta ${nombre}`)
  return h.correr({ proyecto: id, ...args }, { cliente: 'prueba' })
}
const nuevosMedios = () => (proyectos.abrir(id).medios ?? []).length

// Los modelos de Flow: con Nano Banana 3 en el menú.
ponerModelosImagen(['Nano Banana 3', 'Nano Banana Pro'])

// --- Tomas
{
  const antes = nuevosMedios()
  pedidos.length = 0
  const r = await usar('tomas_cinematograficas', { medio: 'm-foto' })
  assert.ok(!r.error, r.texto)
  assert.equal(pedidos.length, 4, 'sin pedir nada salen 4 tomas')
  assert.equal(nuevosMedios(), antes + 4)
  assert.match(r.texto, /^Tomas: (m-nuevo-\d+, ){3}m-nuevo-\d+\.$/m)
  assert.match(r.texto, /Entraron 4 de 4/)
  assert.ok(pedidos.every((p) => p.referencias.length === 1 && p.referencias[0] === foto && /misma escena/.test(p.prompt)))
  assert.equal(new Set(pedidos.map((p) => p.prompt)).size, 4, 'cada toma pide un plano distinto')
  ok('Tomas: 4 planos por defecto, cada uno distinto y con la imagen como referencia')
}
{
  pedidos.length = 0
  const r = await usar('tomas_cinematograficas', { medio: 'm-foto', planos: ['cenital', 'desde la canasta mirando hacia abajo'] })
  assert.ok(!r.error, r.texto)
  assert.equal(pedidos.length, 2)
  assert.match(pedidos[0].prompt, /cenital/)
  assert.match(pedidos[1].prompt, /desde la canasta mirando hacia abajo/)
  ok('Tomas: planos elegidos y encuadre escrito a mano')
}
{
  pedidos.length = 0
  const r = await usar('tomas_cinematograficas', { medio: 'm-foto', planos: Array.from({ length: 9 }, (_, i) => `plano ${i}`) })
  assert.ok(!r.error, r.texto)
  assert.equal(pedidos.length, 6, 'nunca más de 6')
  ok('Tomas: tope de 6 planos')
}
{
  falla = true
  const antes = nuevosMedios()
  pedidos.length = 0
  const r = await usar('tomas_cinematograficas', { medio: 'm-foto', planos: ['general', 'detalle'] })
  falla = false
  assert.ok(r.error)
  assert.match(r.texto, /No pude sacar ninguna toma/)
  assert.equal(pedidos.length, 4, 'cada plano se reintenta una vez')
  assert.equal(nuevosMedios(), antes, 'si todo falla no queda nada a medias')
  ok('Tomas: si Flow falla se reintenta una vez y se avisa sin dejar nada a medias')
}

{
  // Un plano que Flow no logra bajar (con un error larguísimo y con códigos de color): el resto entra y el mensaje es honesto.
  const antes = nuevosMedios()
  const generarAntes = flow.generar
  const archivos = []
  flow.generar = async (pedido, carpeta) => {
    if (/contrapicado/.test(pedido.prompt)) throw new Error('\u001b[31mLocator.click: Timeout 15000ms exceeded.\u001b[39m\n' + 'registro técnico '.repeat(500))
    const r = await generarAntes(pedido, carpeta)
    archivos.push(r.archivo)
    return r
  }
  const r = await usar('tomas_cinematograficas', { medio: 'm-foto', planos: ['general', 'contrapicado', 'cenital', 'detalle'] })
  flow.generar = generarAntes
  assert.ok(!r.error, r.texto)
  assert.equal(nuevosMedios(), antes + 3)
  assert.match(r.texto, /Entraron 3 de 4 planos pedidos/)
  assert.match(r.texto, /Sin toma: Contrapicado \(/)
  assert.ok(r.texto.length < 700, 'el mensaje no pega el registro técnico')
  assert.ok(!/\u001b/.test(r.texto), 'sin códigos de color')
  assert.ok(archivos.every((a) => !existsSync(a)), 'cada imagen queda una sola vez en la carpeta del proyecto')
  ok('Tomas: si un plano no baja se dice «Entraron 3 de 4», con el motivo corto y sin duplicar archivos')
}
{
  pedidos.length = 0
  await usar('tomas_cinematograficas', { medio: 'm-foto', planos: ['contrapicado', 'cenital'] })
  assert.match(pedidos[0].prompt, /pegada al suelo/)
  assert.match(pedidos[1].prompt, /90 grados/)
  ok('Tomas: contrapicado y cenital piden un ángulo marcado')
}
{
  pedidos.length = 0
  const largo = 'desde el techo mirando hacia el centro de la cancha con la gente pequeña, ' + 'x'.repeat(200) + ' FIN'
  await usar('tomas_cinematograficas', { medio: 'm-foto', planos: [largo] })
  assert.match(pedidos[0].prompt, /FIN/, 'un encuadre largo llega entero a Flow')
  ok('Tomas: un encuadre largo no se recorta')
}

// --- Capas
{
  pedidos.length = 0
  const r = await usar('separar_en_capas', { medio: 'm-foto', elementos: ['la persona', 'el título'] })
  assert.ok(!r.error, r.texto)
  assert.equal(pedidos.length, 3, 'el fondo y una capa por elemento')
  assert.match(pedidos[0].prompt, /quita la persona, el título/)
  assert.match(r.texto, /Salieron 3/)
  ok('Capas: fondo reconstruido y una capa por elemento')
}
{
  pedidos.length = 0
  const r = await usar('separar_en_capas', { medio: 'm-foto', elementos: ['la persona'], poner: true })
  assert.ok(!r.error, r.texto)
  // El video de prueba dura 4 s: las capas se apilan en Encima, una pista cada una.
  assert.match(r.texto, /Puestas en la línea de tiempo/)
  const tl = proyectos.abrir(id).timeline
  assert.ok((tl?.capas ?? []).length >= 2, 'las capas quedan en la línea de tiempo')
  ok('Capas: «ponerlas en la línea de tiempo» las apila en Encima')
}

// --- Editar (zonas, referencias, errores)
{
  pedidos.length = 0
  const r = await usar('editar_imagen_con_flow', {
    medio: 'm-foto',
    cambio: 'dentro del recuadro rojo: pon una taza azul',
    zonas: [{ x: 0.1, y: 0.1, w: 0.3, h: 0.3, accion: 'editar', texto: 'pon una taza azul', color: '#ff0000' }]
  })
  assert.ok(!r.error, r.texto)
  assert.equal(pedidos[0].referencias.length, 2, 'la imagen y su guía con recuadros')
  assert.match(pedidos[0].prompt, /recuadros de colores/)
  assert.ok(existsSync(pedidos[0].referencias[0]))
  assert.match(r.texto, /^Listo: m-nuevo-\d+/)
  ok('Editar con zonas: manda la imagen y la guía de recuadros')
}
{
  const r = await usar('editar_imagen_con_flow', { medio: 'm-foto', cambio: 'x', referencias: Array.from({ length: 15 }, () => 'm-foto') })
  assert.ok(r.error)
  assert.match(r.texto, /14 referencias/)
  ok('Editar: más de 14 referencias se rechaza')
}
{
  const r = await usar('editar_imagen_con_flow', { medio: 'm-foto', cambio: 'x', modelo: 'Modelo Inventado' })
  assert.ok(r.error)
  assert.match(r.texto, /Modelo desconocido/)
  ok('Editar: un modelo que Flow no tiene se rechaza')
}
{
  const r = await usar('editar_imagen_con_flow', { medio: 'm-foto', cambio: 'recorta', local: 'recortar', caja: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 } })
  assert.ok(!r.error, r.texto)
  assert.match(r.texto, /imagen recortada/)
  const sinCaja = await usar('editar_imagen_con_flow', { medio: 'm-foto', cambio: 'recorta', local: 'recortar' })
  assert.ok(sinCaja.error)
  ok('Recortar: en el equipo, sin Flow, y pide marcar la parte')
}
{
  const r = await usar('editar_imagen_con_flow', { medio: 'm-foto', cambio: 'poner', local: 'poner' })
  assert.ok(!r.error, r.texto)
  assert.match(r.texto, /Puesta en la línea de tiempo/)
  ok('Poner en la línea de tiempo: la imagen entra como capa de Encima')
}

// --- Errores comunes de las tres herramientas
for (const [nombre, extra] of [
  ['tomas_cinematograficas', {}],
  ['separar_en_capas', {}],
  ['editar_imagen_con_flow', { cambio: 'x' }]
]) {
  conectado = false
  let r = await usar(nombre, { medio: 'm-foto', ...extra })
  assert.ok(r.error && /cuentas de Google Flow/.test(r.texto), `${nombre}: sin cuentas`)
  conectado = true
  derechos = false
  r = await usar(nombre, { medio: 'm-foto', ...extra })
  assert.ok(r.error && /derechos/.test(r.texto), `${nombre}: sin derechos`)
  derechos = true
  r = await usar(nombre, { medio: 'no-existe', ...extra })
  assert.ok(r.error && /no es una imagen/.test(r.texto), `${nombre}: imagen que no existe`)
}
ok('Tomas, Capas y Editar: sin cuentas, sin derechos o con una imagen que no existe, avisan y no gastan')

// Sin Nano Banana 3, Tomas y Capas no corren (solo ese modelo da lo que piden).
ponerModelosImagen(['Nano Banana Pro'])
for (const nombre of ['tomas_cinematograficas', 'separar_en_capas']) {
  const r = await usar(nombre, { medio: 'm-foto' })
  assert.ok(r.error && /Nano Banana 3/.test(r.texto), nombre)
}
ponerModelosImagen([])
ok('Tomas y Capas: sin Nano Banana 3 se avisa en vez de generar con otro modelo')
