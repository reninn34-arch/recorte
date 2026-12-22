// El servidor MCP de Recorte sin abrir la app: contraseña, protocolo y que editar_timeline
// cambie el proyecto en disco y avise a la interfaz. npm run prueba:mcp
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ServidorMcp } from '../src/main/mcp.ts'
import { herramientasRecorte } from '../src/main/mcprecorte.ts'
import { Proyectos } from '../src/main/proyectos.ts'
import { timelineInicial } from '../src/shared/timeline/crear.ts'

const dir = mkdtempSync(join(tmpdir(), 'recorte-prueba-mcp-'))
process.env.RECORTE_USERDATA = dir
const proyectos = new Proyectos(join(dir, 'proyectos'))
const video = join(dir, 'clase.mp4')
spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=320x180:d=4:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video])
const id = 'p-prueba'
mkdirSync(proyectos.carpeta(id), { recursive: true })
proyectos.create({
  id,
  name: 'Clase de prueba',
  source: { path: video, name: 'clase.mp4', duration: 4, width: 320, height: 180, fps: 30 },
  brand: { name: 'x', primary: '#ffffff', secondary: '#000000', font: 'Inter' },
  createdAt: 1,
  updatedAt: 1,
  transcription: 'pendiente'
})

const avisos = []
const creadas = new Map()
const ocupadas = new Set()
const turnos = []
let vocesGeneradas = 0
const recortes = []
const pedidosFlow = []
const animadas = []
const contexto = {
  proyectos,
  listarCreaciones: () => [],
  ingerir: async ruta => {
    const project = { id: 'multiaudio', name: 'Multiaudio', source: { path: ruta, name: 'camara.mp4', duration: 4, fps: 30, width: 320, height: 180 }, brand: {} }
    proyectos.create(project)
    return { project }
  },
  // Lo que llega de Flow entra a la biblioteca como un medio más (un video, para el clip «para recortar»).
  agregarRutas: async (pid, rutas) => {
    const p = proyectos.abrir(pid)
    const ids = rutas.map((_, k) => `m-flow-${(p.medios ?? []).length + k}`)
    p.medios = [...(p.medios ?? []), ...rutas.map((ruta, k) => ({ id: ids[k], ruta, nombre: 'clip-flow.mp4', tipo: 'video', duracion: 8 }))]
    proyectos.save(p)
    return { project: p, agregados: ids, fallos: [] }
  },
  transcribir: async () => ({ ok: false }),
  exportar: async () => ({ ok: false }),
  copiarSonido: async () => ({ archivo: 'media/pop.wav', duracion: 0.14, nombre: 'Pop' }),
  avisarCambio: (p, quien, conTimeline) => avisos.push({ p, quien, conTimeline }),
  abrirEnApp: () => {},
  animarImagen: async (pid, medio, tipo) => {
    animadas.push([medio, tipo])
    const p = proyectos.abrir(pid)
    p.medios = [...(p.medios ?? []), { id: 'm-anim', ruta: video, nombre: 'logo-ondear.webm', tipo: 'video', duracion: 4 }]
    proyectos.save(p)
    return { project: p, medio: 'm-anim' }
  },
  quitarFondo: async (pid, medio) => {
    recortes.push(medio)
    const p = proyectos.abrir(pid)
    p.medios = [...(p.medios ?? []), { id: 'm-recorte', ruta: video, nombre: 'logo-sin-fondo.png', tipo: 'imagen', duracion: 0 }]
    proyectos.save(p)
    return { project: p, medio: 'm-recorte' }
  },
  // Piezas animadas de mentira: «animar» agrega un video a la biblioteca.
  piezas: {
    listar: () => [{ id: 'titulo-impacto', nombre: 'Título que golpea', para: 'abrir', categoria: 'Títulos', duracion: { defecto: 2.6, min: 1.6, max: 8 }, capa: { x: 0.5, y: 0.5, ancho: 1 }, vars: [{ id: 'texto', tipo: 'texto', nombre: 'Título', defecto: 'Hola' }] }],
    animar: async (pid, pieza, valores, duracion) => {
      const p = proyectos.abrir(pid)
      const mid = `m-pieza-${(p.medios ?? []).length}`
      p.medios = [...(p.medios ?? []), { id: mid, ruta: video, nombre: `${pieza}.webm`, tipo: 'video', duracion: Math.min(duracion, 3.5) }]
      proyectos.save(p)
      return { project: p, medio: mid, duracion: Math.min(duracion, 3.5) }
    }
  },
  // Crear por MCP (6.3), con una creación y una voz de mentira.
  creaciones: {
    nueva: async (pet) => {
      const c = { id: 'c-prueba', nombre: pet.peticion.slice(0, 40), fase: 'plan', formato: pet.formato, mensajes: [], version: 0, vozElegida: pet.vozElegida, flow: pet.flow, directo: pet.directo, tareas: pet.tareas }
      creadas.set(c.id, c)
      return c
    },
    get: (cid) => creadas.get(cid) ?? null,
    carpeta: (cid) => join(dir, 'creaciones', cid),
    guardar: (c) => creadas.set(c.id, c)
  },
  trabajando: (cid) => (ocupadas.has(cid) ? { desde: Date.now(), pct: 0.3, texto: 'Mirando tus archivos' } : null),
  charlar: (cid, texto) => {
    turnos.push({ cid, texto, que: 'charla' })
    ocupadas.add(cid)
  },
  hacer: (cid, texto) => turnos.push({ cid, texto, que: 'hacer' }),
  seguir: () => {},
  parar: (cid) => ocupadas.delete(cid),
  alEditor: async () => assert.fail('no se usa'),
  abrirCreacionEnApp: () => {},
  voz: {
    conectada: async () => true,
    porDefecto: async () => 'Kore',
    generar: async () => assert.fail('no se usa'),
    carpetaMuestras: join(dir, 'muestras'),
    duracion: async () => 1,
    delChat: async (_id, _tl, ops) => {
      vocesGeneradas++
      for (const o of ops) if (o.op === 'anadir_voz') o.audio = { archivo: 'media/voz-1.wav', duracion: 1.2, voz: 'Kore', texto: o.texto }
      return []
    }
  },
  flow: {
    conectado: () => true,
    derechos: () => true,
    generar: async (pedido, carpeta) => {
      pedidosFlow.push(pedido)
      const archivo = join(carpeta, 'clip-flow.mp4')
      writeFileSync(archivo, 'x')
      return { archivo, creditos: 20, correo: 'prueba@ejemplo.com' }
    },
    // Un clip que se cortó (se cerró el navegador): recuperar_de_flow lo trae sin pedirlo otra vez.
    pendientes: (carpeta) => cortados.filter((x) => x.carpeta === carpeta),
    recuperar: async (pid) => {
      const x = cortados.find((c) => c.id === pid)
      cortados.splice(cortados.indexOf(x), 1)
      const archivo = join(x.carpeta, 'recuperado.mp4')
      writeFileSync(archivo, 'x')
      return { archivo, creditos: 20, correo: 'prueba@ejemplo.com' }
    }
  }
}
const cortados = []
const herramientas = herramientasRecorte(contexto)
const servidor = new ServidorMcp(herramientas, 'secreto-de-prueba-0123456789', { nombre: 'recorte', version: '0', instrucciones: 'x' })
const puerto = await servidor.iniciar(47900 + Math.floor(Math.random() * 50))
const url = `http://127.0.0.1:${puerto}/mcp`
let sid = null
let k = 0
async function rpc(method, params, extra = {}) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secreto-de-prueba-0123456789', ...(sid ? { 'Mcp-Session-Id': sid } : {}), ...extra },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++k, method, params })
  })
  sid = r.headers.get('mcp-session-id') ?? sid
  return { estado: r.status, cuerpo: r.status === 200 ? await r.json() : null }
}
const llamar = async (name, args) => (await rpc('tools/call', { name, arguments: args })).cuerpo.result

try {
  assert.equal((await rpc('ping', {}, { Authorization: 'Bearer otra' })).estado, 401, 'sin la contraseña, nada')
  // fetch no deja cambiar el Host: va con http.request.
  const conHost = await new Promise((ok) => {
    const q = request({ host: '127.0.0.1', port: puerto, path: '/mcp', method: 'POST', headers: { Host: 'evil.example', Authorization: 'Bearer secreto-de-prueba-0123456789' } }, (res) => {
      res.resume()
      ok(res.statusCode)
    })
    q.end('{}')
  })
  assert.equal(conHost, 403, 'solo nombres locales')
  assert.equal((await rpc('ping', {}, { Origin: 'https://evil.example' })).estado, 403, 'ninguna página web')
  const ini = await rpc('initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'claude-code' } })
  assert.equal(ini.cuerpo.result.protocolVersion, '2025-06-18')
  assert.ok(sid, 'da una sesión')
  const nombres = (await rpc('tools/list', {})).cuerpo.result.tools.map((t) => t.name)
  for (const n of ['listar_proyectos', 'ver_proyecto', 'ver_cuadro', 'editar_timeline', 'agregar_medios', 'exportar']) assert.ok(nombres.includes(n), n)

  assert.match((await llamar('listar_proyectos', {})).content[0].text, /Clase de prueba · id p-prueba/)
  proyectos.create({ ...proyectos.get(id), id: 'otro', name: 'Otro proyecto' })
  const turno = servidor.temporal(herramientasRecorte(contexto, { proyecto: id }))
  const cabecera = { Authorization: 'Bearer ' + turno.contrasena }
  const limitado = async (name, args) => (await rpc('tools/call', { name, arguments: args }, cabecera)).cuerpo.result
  const delChat = (await rpc('tools/list', {}, cabecera)).cuerpo.result.tools.map(t => t.name)
  assert.ok(delChat.includes('editar_timeline') && !delChat.includes('listar_proyectos') && !delChat.includes('crear_proyecto'))
  assert.match((await limitado('ver_proyecto', { proyecto: id })).content[0].text, /Clase de prueba/)
  assert.ok((await limitado('ver_proyecto', { proyecto: 'otro' })).isError)
  assert.ok((await limitado('editar_timeline', { proyecto: 'otro', operaciones: [{ op: 'anadir_texto', texto: 'mal' }] })).isError)
  assert.equal(proyectos.get('otro').timeline, undefined)
  turno.revocar()
  assert.equal((await rpc('ping', {}, cabecera)).estado, 401)
  console.log('Clave temporal limitada al proyecto y revocada al terminar ✓')
  const cuadro = await llamar('ver_cuadro', { proyecto: id, segundo: 1 })
  assert.ok(cuadro.content.some(c => c.type === 'image' && c.mimeType === 'image/jpeg'), cuadro.content[0].text)
  // Justo al final (antes decía que la timeline estaba vacía).
  for (const segundo of [3.98, 4, 99]) {
    const ultimo = await llamar('ver_cuadro', { proyecto: id, segundo })
    assert.ok(ultimo.content.some(c => c.type === 'image'), ultimo.content[0].text)
    assert.match(ultimo.content[0].text, /Último cuadro/)
  }
  const hoja = await llamar('revisar_video', { proyecto: id, cuadros: 7 })
  assert.ok(hoja.content.some(c => c.type === 'image' && c.mimeType === 'image/jpeg'), hoja.content[0].text)
  assert.match(hoja.content[0].text, /Tramos en negro: 0\.0–4\.0 s/)
  assert.match(hoja.content[0].text, /Imagen quieta: 0\.0 s/)
  // El manual va por temas: sin haber leído el tema, una operación con datos que no existen no cambia nada y devuelve el tema.
  const sinLeer = await llamar('editar_timeline', { proyecto: 'clase de prueba', operaciones: [{ op: 'anadir_texto', inicio: 0.5, texto: 'Hola', letra_inventada: 3 }] })
  assert.match(sinLeer.content[0].text, /No cambié nada/)
  assert.equal(proyectos.get(id).timeline?.textos?.length ?? 0, 0, 'sin leer el tema no se aplicó')
  // Bien escrita, se aplica a la primera aunque no haya leído su tema, y se le dice qué leer.
  const aLaPrimera = await llamar('editar_timeline', { proyecto: 'clase de prueba', operaciones: [{ op: 'anadir_sonido', sonido: 'pop', inicio: 1 }] })
  assert.match(aLaPrimera.content[0].text, /Lo apliqué, pero lee/)
  assert.equal(proyectos.get(id).timeline.sonidos.length, 1, 'bien escrita se aplicó')
  assert.match((await llamar('ayuda_operaciones', { temas: ['todo'] })).content[0].text, /TEMA «audio»/)
  const r = await llamar('editar_timeline', {
    proyecto: 'clase de prueba',
    operaciones: [
      { op: 'anadir_texto', inicio: 0.5, texto: 'Hola' },
      { op: 'cambiar_texto', texto_n: 1, x: 0.3, y: 0.2 },
      { op: 'anadir_sonido', sonido: 'pop', inicio: 1 },
      { op: 'filtros', grano: 0.3, vineta: 0.6 }
    ]
  })
  assert.ok(!r.isError, r.content[0].text)
  const p = proyectos.get(id)
  assert.equal(p.timeline.textos[0].texto, 'Hola')
  assert.equal(p.timeline.textos[0].x, 0.3)
  assert.equal(p.timeline.sonidos[0].nombre, 'Pop')
  assert.deepEqual(p.timeline.filtros, { grano: 0.3, vineta: 0.6 }, 'los filtros por chat o MCP')
  assert.deepEqual([avisos.length, avisos.at(-1).quien, avisos.at(-1).conTimeline], [2, 'claude-code', true], 'avisa a la interfaz quién y que cambió la timeline (una vez por llamada)')
  const plantilla = (accion, args = {}) => llamar('plantilla_texto', { accion, proyecto: id, ...args })
  assert.match((await plantilla('ver')).content[0].text, /cine-apertura/)
  assert.ok((await plantilla('borrar', { plantilla: 'cine-apertura' })).isError)
  const aplicar = (nombre) => plantilla('aplicar', { plantilla: nombre, textos: [1] })
  const cine = await aplicar('cine-apertura')
  assert.ok(!cine.isError, cine.content[0].text)
  const titulo = proyectos.get(id).timeline.textos[0]
  assert.equal(titulo.claves.tamano.at(-1).f, titulo.duracion)
  assert.equal(titulo.animacion, 'juntar')
  assert.ok(!(await plantilla('guardar', { desde_texto: 1, nombre: 'Mi apertura' })).isError)
  const original = proyectos.get(id)
  const destino = { ...p.timeline.textos[0], texto: 'Otro', duracion: 1.25, claves: { giro: [{ f: 0, v: 8 }] } }
  const cambiarDestino = (t) => proyectos.save({ ...original, timeline: { ...original.timeline, textos: [t] } })
  cambiarDestino({ ...destino, bloqueado: true })
  assert.ok((await aplicar('Mi apertura')).isError)
  cambiarDestino(destino)
  assert.ok(!(await aplicar('Mi apertura')).isError)
  const editado = proyectos.get(id).timeline.textos[0]
  assert.equal(editado.texto, 'Otro')
  assert.equal(editado.claves.tamano.at(-1).f, 1.25)
  assert.equal(editado.claves.giro[0].v, 8)
  assert.equal(editado.x, 0.3)
  const visual = (accion, args = {}) => llamar('biblioteca_visual', { accion, proyecto: id, ...args })
  assert.match((await visual('ver')).content[0].text, /bandas-cine/)
  const bandas = await visual('insertar', { recurso: 'bandas-cine', inicio: 0, duracion: 1 })
  assert.ok(!bandas.isError, bandas.content[0].text)
  const cs = proyectos.get(id).timeline.capas
  assert.equal(cs.at(-1).claves.y.length, 4)
  const indices = [cs.length-1, cs.length]
  assert.ok((await visual('cuadricula', { capas: indices, columnas: 2 })).isError, 'no pisar movimientos de las bandas')
  const comp = await visual('guardar', { nombre: 'Créditos', etiquetas: ['geométrico'], capas: indices, textos: [1] })
  assert.match((await visual('ver', { buscar: 'geometrico' })).content[0].text, /Créditos/)
  assert.doesNotMatch((await visual('ver', { buscar: 'acuarela' })).content[0].text, /Créditos/)
  assert.ok(!comp.isError, comp.content[0].text)
  assert.ok(!(await visual('guardar_estilo', { capas: [cs.length], nombre: 'Banda' })).isError)
  assert.ok(!(await visual('aplicar_estilo', { capas: indices, recurso: 'Ventana flotante' })).isError)
  const ponerComp = await visual('insertar', { recurso: comp.content[0].text, inicio: 0, rotulos: ['Dirección'] })
  assert.ok(!ponerComp.isError, ponerComp.content[0].text)
  const copia = proyectos.get(id).timeline
  assert.equal(copia.textos[0].texto, 'Otro')
  assert.equal(copia.textos.at(-1).texto, 'Dirección')
  assert.equal(copia.capas.length, cs.length + 2)
  assert.notEqual(copia.capas.at(-1).id, cs.at(-1).id)
  assert.equal(copia.capas.at(-1).claves.y.length, 4)
  proyectos.save({ ...proyectos.get(id), timeline: p.timeline, medios: p.medios })
  await llamar('ver_proyecto', { proyecto: id })
  console.log('Plantillas de texto guardadas, curvas adaptadas y bloqueo respetado ✓')
  // La voz nueva gasta: primero el costo y un código; con el código, se genera y entra.
  const opsVoz = [{ op: 'anadir_voz', inicio: 1, texto: 'hola' }]
  const previo = proyectos.get(id)
  proyectos.save({ ...previo, timeline: { ...previo.timeline, pistas: { voz: { bloqueada: true } } } })
  const bloqueada = await llamar('editar_timeline', { proyecto: id, operaciones: opsVoz })
  assert.match(bloqueada.content[0].text, /voz está bloqueada/)
  assert.equal(vocesGeneradas, 0)
  proyectos.save(previo)
  const voz = await llamar('editar_timeline', { proyecto: id, operaciones: opsVoz })
  const codigo = voz.content[0].text.match(/"confirmacion": "([0-9A-F]+)"/)?.[1]
  assert.ok(codigo, voz.content[0].text)
  assert.equal(vocesGeneradas, 0, 'sin confirmar no gasta')
  const otro = await llamar('editar_timeline', { proyecto: id, operaciones: [{ op: 'anadir_voz', inicio: 1, texto: 'otra cosa' }], confirmacion: codigo })
  assert.match(otro.content[0].text, /Esto gasta/, 'el código vale solo para ese pedido')
  const conCodigo = await llamar('editar_timeline', { proyecto: id, operaciones: opsVoz, confirmacion: codigo })
  assert.ok(!conCodigo.isError, conCodigo.content[0].text)
  assert.equal(vocesGeneradas, 1)
  assert.equal(proyectos.get(id).timeline.voces.at(-1).texto, 'hola')
  const repetido = await llamar('editar_timeline', { proyecto: id, operaciones: opsVoz, confirmacion: codigo })
  assert.match(repetido.content[0].text, /Esto gasta/, 'un código se usa una sola vez')

  // Un clip «para recortar» por MCP: pide el costo, se pide sobre verde croma en el formato del video y le quita el verde.
  const clipPedido = { proyecto: id, tipo: 'video', prompt: 'Un astronauta que saluda', para_recortar: true }
  const sinOk = await llamar('generar_con_flow', clipPedido)
  const codigoClip = sinOk.content[0].text.match(/"confirmacion": "([0-9A-F]+)"/)?.[1]
  assert.ok(codigoClip && pedidosFlow.length === 0, 'el clip gasta: primero el costo')
  // Un clip tarda minutos: vuelve enseguida con el número de trabajo y ver_trabajo da el resultado (hay agentes que cortan
  // las llamadas largas; en un Mac se perdió un clip así).
  const enFondo = await llamar('generar_con_flow', { ...clipPedido, confirmacion: codigoClip })
  assert.ok(!enFondo.isError, enFondo.content[0].text)
  const tClip = enFondo.content[0].text.match(/trabajo (t-[0-9a-f]+)/)?.[1]
  assert.ok(tClip, `un clip va de fondo: ${enFondo.content[0].text}`)
  const clip = await llamar('ver_trabajo', { proyecto: id, trabajo: tClip, esperar: 20 })
  assert.match(clip.content[0].text, /LISTO/, clip.content[0].text)
  assert.match(pedidosFlow[0].prompt, /verde croma/, 'el clip se pide sobre verde')
  assert.notEqual(pedidosFlow[0].formato, '1:1', 'el clip va en el formato del video, no cuadrado')
  assert.equal(recortes.at(-1), clip.content[0].text.match(/Listo: (m-flow-\d+)/)?.[1], 'al clip generado se le quita el fondo')
  assert.match(clip.content[0].text, /Sin fondo: m-recorte/)
  recortes.length = 0
  // Con segundo_plano false espera ahí mismo; una imagen siempre espera.
  const clipOtro = { ...clipPedido, prompt: 'Otro astronauta' }
  const codigo2 = (await llamar('generar_con_flow', clipOtro)).content[0].text.match(/"confirmacion": "([0-9A-F]+)"/)?.[1]
  assert.match((await llamar('generar_con_flow', { ...clipOtro, confirmacion: codigo2, segundo_plano: false })).content[0].text, /^Listo: m-flow/, 'segundo_plano false espera')
  assert.match((await llamar('generar_con_flow', { proyecto: id, tipo: 'imagen', prompt: 'Una manzana' })).content[0].text, /^Listo: m-flow/, 'una imagen espera')
  recortes.length = 0
  // Lo cortado se lista y se trae de Flow sin volver a generar.
  const carpetaFlow = join(contexto.proyectos.carpeta(id), 'flow')
  assert.match((await llamar('recuperar_de_flow', { proyecto: id })).content[0].text, /No hay pedidos de Flow cortados/)
  cortados.push({ id: 'p1', tipo: 'video', prompt: 'Un astronauta', desde: 1, carpeta: carpetaFlow })
  assert.match((await llamar('recuperar_de_flow', { proyecto: id })).content[0].text, /p1 · video «Un astronauta»/)
  const antesRec = pedidosFlow.length
  const rec = (await llamar('recuperar_de_flow', { proyecto: id, pedido: 'p1' })).content[0].text.match(/trabajo (t-[0-9a-f]+)/)?.[1]
  assert.match((await llamar('ver_trabajo', { proyecto: id, trabajo: rec, esperar: 20 })).content[0].text, /LISTO.*recuperado de Flow sin gastar/)
  assert.equal(pedidosFlow.length, antesRec, 'recuperar no vuelve a pedir nada a Flow')
  assert.match((await llamar('recuperar_de_flow', { proyecto: id, pedido: 'p1' })).content[0].text, /No hay un pedido cortado/)

  // Animar una imagen con movimiento de cámara: pide el costo, con el código manda la imagen como referencia y el
  // movimiento sale en el pedido. «ver_efectos» lista los efectos listos.
  const conImagen = proyectos.get(id)
  conImagen.medios = [...(conImagen.medios ?? []), { id: 'm-foto', ruta: video, nombre: 'consultorio.png', tipo: 'imagen', duracion: 0 }]
  proyectos.save(conImagen)
  assert.ok(nombres.includes('animar_con_camara') && nombres.includes('ver_efectos') && nombres.includes('crear_efecto'))
  const camPedido = { proyecto: id, medio: 'm-foto', movimiento: 'orbita', velocidad: 'lenta', escena: 'la doctora sonríe' }
  const antesCam = pedidosFlow.length
  const camSin = await llamar('animar_con_camara', camPedido)
  const codigoCam = camSin.content[0].text.match(/"confirmacion": "([0-9A-F]+)"/)?.[1]
  assert.ok(codigoCam && pedidosFlow.length === antesCam, 'la cámara gasta: primero el costo')
  assert.ok((await llamar('animar_con_camara', { ...camPedido, movimiento: 'volar' })).isError, 'movimiento desconocido')
  const camFondo = await llamar('animar_con_camara', { ...camPedido, confirmacion: codigoCam })
  assert.ok(!camFondo.isError, camFondo.content[0].text)
  const tCam = camFondo.content[0].text.match(/trabajo (t-[0-9a-f]+)/)?.[1]
  assert.ok(tCam, `la cámara va de fondo: ${camFondo.content[0].text}`)
  const cam = await llamar('ver_trabajo', { proyecto: id, trabajo: tCam, esperar: 20 })
  assert.match(cam.content[0].text, /LISTO/, cam.content[0].text)
  const pCam = pedidosFlow.at(-1)
  assert.deepEqual([pCam.tipo, pCam.referencias, /orbits/.test(pCam.prompt), /very slow/.test(pCam.prompt), /la doctora sonríe/.test(pCam.prompt)], ['video', [video], true, true, true])
  assert.ok((await llamar('animar_con_camara', { proyecto: id, medio: 'principal' })).isError, 'solo una imagen de la biblioteca')
  const efectos = await llamar('ver_efectos', {})
  assert.match(efectos.content[0].text, /explosion · Explosión \(Drama\)/)

  // Editar un video por tramos: el tramo que sigue a otro ya editado lleva su último cuadro de referencia (si no, cada tramo
  // sale distinto: otra luz, otro collar), y siempre se pide que no ponga textos ni marcas de agua.
  const largo = join(dir, 'largo.mp4')
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=320x180:d=8:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', largo])
  mkdirSync(proyectos.carpeta('p-omni'), { recursive: true })
  proyectos.create({
    id: 'p-omni', name: 'Por tramos', source: { path: largo, name: 'largo.mp4', duration: 8, width: 320, height: 180, fps: 30 },
    brand: { name: 'x', primary: '#ffffff', secondary: '#000000', font: 'Inter' }, createdAt: 1, updatedAt: 1, transcription: 'pendiente',
    medios: [{ id: 'm-tramo1', ruta: largo, nombre: 'tramo1.mp4', tipo: 'video', duracion: 8 }],
    timeline: { ...timelineInicial(8), capas: [{ id: 'capa-t1', fuente: 'm-tramo1', inicio: 0, duracion: 4, x: 0.5, y: 0.5, ancho: 1, pista: 1 }] }
  })
  const omni = { proyecto: 'p-omni', clip: 1, desde: 4, hasta: 8, cambio: 'el perro por un gato' }
  const codigoOmni = (await llamar('editar_video_con_flow', omni)).content[0].text.match(/"confirmacion": "([0-9A-F]+)"/)?.[1]
  assert.ok(codigoOmni, 'editar video gasta: primero el costo')
  const tOmni = (await llamar('editar_video_con_flow', { ...omni, confirmacion: codigoOmni })).content[0].text.match(/trabajo (t-[0-9a-f]+)/)?.[1]
  const rOmni = await llamar('ver_trabajo', { proyecto: 'p-omni', trabajo: tOmni, esperar: 30 })
  assert.match(rOmni.content[0].text, /LISTO[\s\S]*último cuadro del tramo anterior/, rOmni.content[0].text)
  const pOmni = pedidosFlow.at(-1)
  assert.equal(pOmni.referencias?.length, 1, 'el último cuadro del tramo anterior va de referencia')
  assert.match(pOmni.referencias[0], /tramo-anterior\.png$/)
  assert.match(pOmni.prompt, /last frame of the previous shot/)
  assert.match(pOmni.prompt, /watermarks/)

  // Crear: con voz pide permiso; con el código empieza la charla del plan y vuelve al momento.
  for (const n of ['crear_video', 'ver_creacion', 'hablar_con_agente', 'hacer_video', 'parar_agente', 'pasar_al_editor', 'ver_voces', 'probar_voz', 'generar_con_flow']) {
    assert.ok(nombres.includes(n), n)
  }
  const pedido = { peticion: 'Un video sobre el cuidado de los dientes', formato: 'vertical', voz: 'charon' }
  const sinPermiso = await llamar('crear_video', pedido)
  const cc = sinPermiso.content[0].text.match(/"confirmacion": "([0-9A-F]+)"/)?.[1]
  assert.ok(cc && creadas.size === 0, 'sin confirmar no crea nada')
  const creada = await llamar('crear_video', { ...pedido, confirmacion: cc })
  assert.match(creada.content[0].text, /id c-prueba/)
  assert.equal(creadas.get('c-prueba').vozElegida, 'Charon', 'la voz se reconoce sin importar mayúsculas')
  assert.deepEqual(turnos[0], { cid: 'c-prueba', texto: undefined, que: 'charla' })
  assert.match((await llamar('ver_creacion', { creacion: 'c-prueba' })).content[0].text, /TRABAJANDO.*Mirando tus archivos/)
  assert.equal((await llamar('hablar_con_agente', { creacion: 'c-prueba', mensaje: 'Más corto' })).isError, true, 'no se le habla mientras trabaja')
  ocupadas.delete('c-prueba')
  creadas.get('c-prueba').agente = { registro: [], rondas: 0, plan: { entendi: 'Un video de dientes', pasos: ['Guion', 'Voz', 'Montaje'], preguntas: [] } }
  assert.match((await llamar('ver_creacion', { creacion: 'c-prueba' })).content[0].text, /\[ \] 2\. Voz/)
  // Ya aceptó el gasto de esta creación: hablar y «Hazlo» no vuelven a pedirlo.
  assert.ok(!(await llamar('hablar_con_agente', { creacion: 'c-prueba', mensaje: 'Más corto' })).isError)
  ocupadas.delete('c-prueba')
  const hazlo = await llamar('hacer_video', { creacion: 'c-prueba' })
  assert.match(hazlo.content[0].text, /haciendo el video/)
  // El gasto aceptado queda guardado con la creación: tras reiniciar Recorte no se vuelve a pedir en cada versión.
  assert.ok(creadas.get('c-prueba').gastoAceptado, 'el permiso aceptado se guarda con la creación')
  assert.deepEqual(turnos.map((t) => t.que), ['charla', 'charla', 'hacer'])
  // Sin voz conectada y con una voz desconocida, no hace nada.
  assert.equal((await llamar('crear_video', { peticion: 'x', voz: 'Nadie' })).isError, true)
  assert.match((await llamar('ver_voces', {})).content[0].text, /Charon: Informativa/)
  const sinFondo = await llamar('quitar_fondo', { proyecto: id, medio: 'm-logo' })
  assert.ok(!sinFondo.isError && /m-recorte/.test(sinFondo.content[0].text), sinFondo.content[0].text)
  assert.deepEqual(recortes, ['m-logo'])
  // Animar la imagen de una capa (sin créditos) y devolverla quieta.
  const conCapa = proyectos.get(id)
  conCapa.medios = [...(conCapa.medios ?? []), { id: 'm-logo', ruta: video, nombre: 'logo.png', tipo: 'imagen', duracion: 0 }]
  conCapa.timeline = { ...conCapa.timeline, capas: [{ id: 'k1', fuente: 'm-logo', inicio: 0, duracion: 2, x: 0.5, y: 0.5, ancho: 0.3 }] }
  delete conCapa.timelinePendiente
  proyectos.save(conCapa)
  const an = await llamar('animar_capa', { proyecto: id, capa: 1, tipo: 'ondear' })
  assert.ok(!an.isError, an.content[0].text)
  const capaAnim = proyectos.get(id).timeline.capas[0]
  assert.deepEqual([capaAnim.fuente, capaAnim.animada?.tipo, capaAnim.animada?.base, animadas[0]], ['m-anim', 'ondear', 'm-logo', ['m-logo', 'ondear']])
  await llamar('animar_capa', { proyecto: id, capa: 1, tipo: 'quieta' })
  const quieta = proyectos.get(id).timeline.capas[0]
  assert.deepEqual([quieta.fuente, quieta.animada, Math.round(quieta.ancho * 100) / 100], ['m-logo', undefined, 0.3], 'vuelve a la imagen quieta, a su tamaño')
  // Lo pendiente no sustituye lo que la persona está editando.
  const conPendiente = proyectos.get(id)
  conPendiente.timelinePendiente = { ...conPendiente.timeline, textos: [] }
  proyectos.save(conPendiente)
  assert.match((await llamar('ver_proyecto', { proyecto: id })).content[0].text, /Hola/)
  assert.deepEqual(proyectos.get(id).timelinePendiente.textos, [])
  const mal = await llamar('ver_proyecto', { proyecto: 'no existe' })
  assert.equal(mal.isError, true)
  // Crear eligiendo agente, modelo y esfuerzo.
  const conModelo = await llamar('crear_video', { peticion: 'Un video corto de la tienda', agente: 'claude', modelo: 'opus', esfuerzo: 'medium' })
  assert.ok(!conModelo.isError, conModelo.content[0].text)
  assert.match(conModelo.content[0].text, /claude · opus · esfuerzo medium/)
  assert.deepEqual(creadas.get('c-prueba').tareas?.video, { agente: 'claude', modelo: 'opus', esfuerzo: 'medium' })
  assert.equal((await llamar('crear_video', { peticion: 'x', modelo: 'opus' })).isError, true, 'modelo sin agente: no')
  // Música de la biblioteca y voz grabada por el usuario (limpia).
  assert.match((await llamar('poner_audio', { proyecto: id, tipo: 'musica' })).content[0].text, /calma-lofi-relajado/)
  const mus = await llamar('poner_audio', { proyecto: id, tipo: 'musica', pista: 'calma-lofi-relajado', volumen: 0.3 })
  assert.ok(!mus.isError, mus.content[0].text)
  assert.equal(proyectos.get(id).timeline.musica?.volumen, 0.3)
  const grabada = join(dir, 'grabada.wav')
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', "aevalsrc='0.2*sin(2*PI*200*t)*between(t,0.5,1.5)':s=48000:d=2.5", grabada])
  const vocesAntes = proyectos.get(id).timeline.voces?.length ?? 0
  const vz = await llamar('poner_audio', { proyecto: id, tipo: 'voz', ruta: grabada, inicio: 0.2, texto: 'hola' })
  assert.ok(!vz.isError, vz.content[0].text)
  const voces = proyectos.get(id).timeline.voces
  assert.equal(voces.length, vocesAntes + 1)
  const nuevaVoz = voces.find((x) => x.texto === 'hola')
  assert.ok(nuevaVoz && nuevaVoz.duracion < 1.4, `sin los silencios de los extremos: ${nuevaVoz?.duracion}`)
  const rev = await llamar('revisar_audio', { proyecto: id })
  assert.ok(!rev.isError, rev.content[0].text)
  // Piezas animadas: la lista, ponerla con anadir_pieza y desde editar_timeline.
  assert.match((await llamar('anadir_pieza', { proyecto: id })).content[0].text, /titulo-impacto · Título que golpea/)
  const capasAntes = proyectos.get(id).timeline.capas?.length ?? 0
  const pz = await llamar('anadir_pieza', { proyecto: id, pieza: 'titulo-impacto', inicio: 0.5, valores: { texto: 'Bienvenidos', inventado: 'x' } })
  assert.ok(!pz.isError, pz.content[0].text)
  const capaPz = proyectos.get(id).timeline.capas.find((c) => c.pieza)
  assert.deepEqual([proyectos.get(id).timeline.capas.length, capaPz.pieza], [capasAntes + 1, { id: 'titulo-impacto', valores: { texto: 'Bienvenidos' } }])
  const porOp = await llamar('editar_timeline', { proyecto: id, operaciones: [{ op: 'anadir_pieza', pieza: 'titulo-impacto', inicio: 1, valores: { texto: 'Otra' } }] })
  assert.match(porOp.content[0].text, /Puse la animación «titulo-impacto»/)
  assert.equal(proyectos.get(id).timeline.capas.filter((c) => c.pieza).length, 2)
  await llamar('ver_proyecto', { proyecto: id })
  const actual = proyectos.abrir(id)
  const manual = proyectos.guardarEdicion({ ...actual, timeline: { ...actual.timeline, filtros: { vineta: 0.4 } } })
  const tardia = await llamar('editar_timeline', { proyecto: id, operaciones: [{ op: 'anadir_texto', inicio: 0, texto: 'Tardío' }] })
  assert.ok(tardia.isError)
  assert.match(tardia.content[0].text, /ver_proyecto/)
  assert.deepEqual(proyectos.get(id).timeline, manual.timeline)
  const vista = await llamar('ver_proyecto', { proyecto: id, secciones: ['textos'] })
  assert.match(vista.content[0].text, /entrega por revisar/)
  console.log('La respuesta atrasada respeta los cambios manuales ✓')
  // Audio embebido y componentes sueltos. Nunca confundir un efecto con la música.
  const camara = join(dir, 'camara.mp4')
  const f = spawnSync('ffmpeg', ['-v', 'error', '-i', video, ...[440, 660, 880].flatMap(hz => ['-f', 'lavfi', '-i', `sine=f=${hz}:d=4`]),
    '-map', '0:v', '-map', '1:a', '-map', '2:a', '-map', '3:a', '-c:v', 'copy', '-c:a', 'aac', camara])
  assert.equal(f.status, 0, f.stderr.toString())
  const creado = await llamar('crear_proyecto', { ruta: camara })
  assert.match(creado.content[0].text, /Separé 3 flujos/)
  const proyecto = 'multiaudio'
  const audio = () => new Proyectos(join(dir, 'proyectos')).abrir(proyecto).timeline
  const primero = audio()
  assert.equal(primero.clips[0].mudo, true)
  assert.deepEqual(primero.sonidos.map(s => [s.pista ?? 1, s.volumen]), [[1, 1], [2, 0], [3, 0]])
  for (const [i, sonido] of primero.sonidos.entries()) {
    const pcm = spawnSync('ffmpeg', ['-v', 'error', '-i', join(proyectos.carpeta(proyecto), sonido.archivo), '-ss', '0.5', '-t', '1', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'])
    assert.equal(pcm.status, 0)
    let cruces = 0
    for (let k = 2; k < pcm.stdout.length; k += 2) if (pcm.stdout.readInt16LE(k - 2) <= 0 && pcm.stdout.readInt16LE(k) > 0) cruces++
    assert.ok(Math.abs(cruces - [440, 660, 880][i]) < 3, String(cruces))
  }
  assert.ok((await llamar('separar_audio', { proyecto, clip: 1 })).isError)
  const poner = (tipo, inicio) => llamar('poner_audio', { proyecto, tipo, inicio, ruta: grabada, limpiar: false })
  for (const tipo of ['musica', 'voz', 'sonido', 'sonido']) {
    const r = await poner(tipo, 0.2)
    assert.ok(!r.isError, r.content[0].text)
  }
  const antes = audio()
  assert.ok((await poner('desconocido', 0)).isError)
  assert.ok((await poner('musica', 0)).isError)
  assert.ok((await poner('sonido', 5)).isError)
  assert.deepEqual(audio(), antes)
  assert.equal(antes.musica.tramos[0].inicio, 0.2)
  assert.deepEqual(antes.sonidos.slice(3).map(s => s.pista), [4, 5])
  const cambio = await llamar('editar_timeline', { proyecto, operaciones: [
    { op: 'cambiar_sonido', sonido_n: 4, inicio: 1.2 }, { op: 'cambiar_sonido', sonido_n: 5, volumen: 0.17 },
    { op: 'musica', inicio: 0.5, duracion: 2, desde: 0.1 }
  ] })
  assert.ok(!cambio.isError, cambio.content[0].text)
  const despues = audio()
  assert.deepEqual(despues.voces, antes.voces)
  assert.deepEqual(despues.sonidos.slice(0, 3), primero.sonidos)
  assert.equal(despues.sonidos.find(s => s.id === antes.sonidos[3].id).inicio, 1.2)
  assert.equal(despues.sonidos.find(s => s.id === antes.sonidos[4].id).volumen, 0.17)
  assert.deepEqual(despues.musica.tramos, [{ id: 'musica', inicio: 0.5, duracion: 2, desde: 0.1 }])
  assert.deepEqual(proyectos.abrir(proyecto).antesDelAgente, antes)
  console.log('MCP: 3 flujos distintos, voz, música y efectos editables tras reabrir ✓')
  console.log('prueba mcp: ok')
} finally {
  servidor.detener()
  rmSync(dir, { recursive: true, force: true })
}
