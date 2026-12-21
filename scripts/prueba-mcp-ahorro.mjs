// El ahorro del MCP: el manual de editar_timeline va por temas (ayuda_operaciones), una herramienta no cambia nada sin haber
// leído el tema de sus operaciones, y ver_proyecto deja pedir solo una parte. Mide además lo que pesan las definiciones.
import assert from 'node:assert/strict'
import { armarPrompt, temasRetoque } from '../src/main/chat.ts'
import { herramientasDelTurno, herramientasRecorte } from '../src/main/mcprecorte.ts'
import { operacionesDelManual, TEMAS_OPS, TEMAS_VALIDOS, textoTema } from '../src/shared/manualops.ts'

const ok = async (nombre, f) => { await f(); console.log('bien ', nombre) }
let guardados = 0
const proyecto = {
  id: 'p1', name: 'Prueba', source: { duration: 10, width: 1080, height: 1920, name: 'a.mp4', path: '/tmp/a.mp4' },
  medios: [], transcript: [{ start: 0, end: 4, text: 'Hola a todos', words: [] }], updatedAt: 0, brand: { primary: '#fff', secondary: '#000' }
}
const ctx = {
  proyectos: { abrir: () => proyecto, get: () => proyecto, list: () => [proyecto], save: () => { guardados++ }, guardarCambioAgente() { this.save() }, carpeta: () => '/tmp' },
  avisarCambio: () => {}
}
const herramientas = herramientasRecorte(ctx)
const h = (nombre) => herramientas.find((x) => x.nombre === nombre)
const sesion = { id: 's', cliente: 'prueba' }
const peso = (t) => (t.descripcion + JSON.stringify(t.esquema)).length

await ok('todas las operaciones del manual tienen su tema (menos crear_pieza, que es del chat)', () => {
  const todas = new Set(TEMAS_OPS.flatMap((t) => t.ops))
  for (const op of operacionesDelManual()) if (op !== 'crear_pieza') assert.ok(todas.has(op), `la operación ${op} no está en ningún tema`)
  for (const t of TEMAS_VALIDOS) assert.ok(textoTema(t)?.length > 200, `el tema ${t} está vacío`)
  assert.ok(textoTema('audio').includes('Las voces son de Gemini'), 'el audio lleva la nota de las voces')
  assert.ok(textoTema('audio').includes('anadir_sonido'))
  assert.ok(!TEMAS_VALIDOS.some((t) => textoTema(t).includes('"op":"crear_pieza"')), 'crear_pieza no sale por MCP')
})
await ok('las definiciones pesan mucho menos que antes (62.000 caracteres)', () => {
  const total = herramientas.reduce((n, t) => n + peso(t), 0)
  console.log(`      definiciones: ${herramientas.length} herramientas, ${total} caracteres (~${Math.round(total / 3.6)} tokens); editar_timeline ${peso(h('editar_timeline'))}`)
  assert.ok(peso(h('editar_timeline')) < 4000)
  // Tope subido de 36.000 a 37.000 al sumar separar_en_capas (herramienta nueva, 0.8.0): sigue siendo ~40 % menos que antes.
  // Y de 37.000 a 38.000 al sumar resolución, fps y códec a exportar (0.8.6).
  // Y de 38.000 a 41.000 al sumar ver_trabajo, varios audios de una vez (ahorra una llamada por audio), escena_3d y personajes_3d.
  // Y de 41.000 a 43.500 al sumar blender (crear en 3D) y los escenarios y otros formatos en personajes_3d.
  // Y de 43.500 a 45.500 al sumar crear_3d (modelos y videos 3D desde cero con Three.js).
  // Y de 45.500 a 48.500 al sumar las marionetas en crear_3d y el segundo plano de los clips de Flow (sus llamadas se cortaban).
  assert.ok(total < 48500)
})
await ok('sin leer el tema, editar_timeline no cambia nada si algo está mal escrito y devuelve el tema', async () => {
  const mal = [{ op: 'anadir_texto', inicio: 1, duracion: 2, texto: 'Hola', letra_inventada: 3 }]
  const r = await h('editar_timeline').correr({ proyecto: 'p1', operaciones: mal }, sesion)
  assert.ok(r.texto.includes('No cambié nada'), r.texto.slice(0, 200))
  assert.ok(r.texto.includes('anadir_texto') && r.texto.includes('TEMA «texto»'))
  assert.equal(guardados, 0)
  // ya cuenta como leído: bien escrita, se aplica
  const r2 = await h('editar_timeline').correr({ proyecto: 'p1', operaciones: [{ op: 'anadir_texto', inicio: 1, duracion: 2, texto: 'Hola' }] }, sesion)
  assert.ok(r2.texto.includes('Hecho') && !r2.texto.includes('Lo apliqué, pero lee'), r2.texto)
  assert.equal(guardados, 1)
})
await ok('bien escrita, se aplica a la primera aunque no haya leído el tema, y se le dice qué leer', async () => {
  const s3 = { id: 's3', cliente: 'otro' }
  const r = await h('editar_timeline').correr({ proyecto: 'p1', operaciones: [{ op: 'anadir_texto', inicio: 3, duracion: 1, texto: 'Chao' }] }, s3)
  assert.ok(r.texto.includes('Hecho') && r.texto.includes('Lo apliqué, pero lee «texto»'), r.texto)
  assert.equal(guardados, 2)
})
await ok('ayuda_operaciones marca los temas como leídos', async () => {
  const s2 = { id: 's2', cliente: 'otro' }
  const r = await h('ayuda_operaciones').correr({ temas: ['audio', 'cortes'] }, s2)
  assert.ok(r.texto.includes('TEMA «audio»') && r.texto.includes('TEMA «cortes»'))
  const e = await h('editar_timeline').correr({ proyecto: 'p1', operaciones: [{ op: 'musica', volumen: 0.3 }, { op: 'dividir', en: 2 }] }, s2)
  assert.ok(!e.texto.includes('No cambié nada: aún no leíste'), e.texto.slice(0, 150))
  assert.equal((await h('ayuda_operaciones').correr({ temas: ['nada'] }, s2)).error, true)
})
await ok('ver_proyecto: solo la parte pedida', async () => {
  const todo = (await h('ver_proyecto').correr({ proyecto: 'p1' }, sesion)).texto
  const clips = (await h('ver_proyecto').correr({ proyecto: 'p1', secciones: ['clips'] }, sesion)).texto
  assert.ok(todo.includes('Hola a todos'))
  assert.ok(clips.includes('Clips') && !clips.includes('Hola a todos') && !clips.includes('Textos'))
  assert.ok(clips.length < todo.length)
})
await ok('crear_animacion: las variables mal hechas se rechazan antes de guardar', async () => {
  const { validarVariables, textoFijoVisible } = await import('../src/shared/piezas.ts')
  assert.equal(textoFijoVisible('<style>.a{color:red}</style><div id="p-c"><div data-var-text="texto"></div></div><script>tl.set(1)</script>'), null)
  assert.equal(textoFijoVisible('<div id="p-c"><span>Oferta hoy</span></div>'), 'Oferta hoy')
  assert.equal(textoFijoVisible('<div data-var-text="t">Hola mundo</div>'), null)
  assert.throws(() => validarVariables([null]), /no es un objeto/)
  assert.throws(() => validarVariables([{ id: '../../x', tipo: 'imagen', defecto: 'marca' }]), /id/)
  assert.throws(() => validarVariables([{ id: 'logo', tipo: 'imagen', defecto: '/etc/passwd' }]), /solo puede valer/)
  assert.throws(() => validarVariables([{ id: 'a', tipo: 'texto' }, { id: 'a', tipo: 'texto' }]), /repetida/)
  assert.throws(() => validarVariables([{ id: 'a', tipo: 'raro' }]), /tipo/)
  assert.throws(() => validarVariables([{ id: 'o', tipo: 'opcion', opciones: [{ valor: 'x'.repeat(81) }] }]), /80 caracteres/)
  assert.equal(validarVariables([{ id: 'o', tipo: 'opcion', defecto: 'zz', opciones: [{ valor: 'a' }, { valor: 'b' }] }])[0].defecto, 'a')
  const v = validarVariables([{ id: 'texto', tipo: 'texto', nombre: 'Título', defecto: 'Hola' }, { id: 'logo', tipo: 'imagen', defecto: 'marca' }])
  assert.equal(v.length, 2)
  assert.equal(v[1].defecto, 'marca')
})
await ok('ver_proyecto: un salto de línea dentro de un texto no parte la sección', async () => {
  const { describirTimelineParaAgente } = await import('../src/shared/chat.ts')
  const { normalizarTimeline } = await import('../src/shared/timeline.ts')
  const tl = normalizarTimeline({ clips: [{ id: 'c1', fuente: 'principal', entrada: 0, salida: 10 }], textos: [] }, 10, {})
  tl.voces = [{ id: 'v1', inicio: 1, duracion: 2, texto: 'Hola\nAdiós', archivo: 'a.wav' }]
  const sonido = describirTimelineParaAgente(tl, [], 10, 40_000, {}, { compacto: true, secciones: ['sonido'] })
  const voz = describirTimelineParaAgente(tl, [], 10, 40_000, {}, { compacto: true, secciones: ['voz'] })
  assert.ok(sonido.includes('Adiós'), 'la narración con salto de línea sigue entera en «sonido»')
  assert.ok(!/Adiós/.test(voz), 'no cae en la sección de voz')
})

await ok('el turno carga sólo los generadores habilitados, incluso si se retoma la sesión', async () => {
  const editor = herramientasRecorte(ctx, { proyecto: 'p1' })
  const sin = herramientasDelTurno(editor, {})
  const conImagen = herramientasDelTurno(editor, { flow: { imagenes: true } })
  const conTodo = herramientasDelTurno(editor, { vozElegida: 'Kore', flow: { imagenes: true, videos: true } })
  assert.equal(conTodo.length, editor.length)
  assert.ok(!sin.some(h => ['generar_con_flow', 'probar_voz', 'animar_con_camara', 'editar_video_con_flow', 'editar_imagen_con_flow', 'separar_en_capas'].includes(h.nombre)))
  const generar = conImagen.find(h => h.nombre === 'generar_con_flow')
  assert.deepEqual(generar.esquema.properties.tipo.enum, ['imagen'])
  assert.ok((await generar.correr({ tipo: 'video' }, sesion)).error)
  const editar = sin.find(h => h.nombre === 'editar_timeline')
  const r = await editar.correr({ proyecto: 'p1', operaciones: [{ op: 'anadir_voz', texto: 'Hola', inicio: 0 }] }, sesion)
  assert.ok(r.error && r.texto.includes('desactivada'))
  assert.ok((await editar.correr({ proyecto: 'p1', operaciones: [{ op: 'cambiar_voz', voz_n: 1, texto: 'Otra' }] }, sesion)).error)
  console.log('herramientas por turno:', editor.length, '→', sin.length, 'caracteres:', JSON.stringify(editor).length, '→', JSON.stringify(sin).length)
})
await ok('un retoque de audio conserva el contrato, montaje y referencias conservan el contexto completo', () => {
  const prompt = texto => armarPrompt(proyecto, { clips: [], textos: [] }, [], texto).sistema
  const todo = prompt('Edita todo el video al ritmo de la referencia')
  const corto = prompt('Baja un poco la música mientras hablo')
  assert.ok(corto.length < todo.length * 0.6)
  assert.ok(corto.includes('cambiar_voz') && corto.includes('pista') && corto.includes('operaciones'))
  assert.ok(prompt('corrige el subtítulo del comienzo').includes('cambiar_texto'))
  for (const t of ['elige las mejores tomas con música', 'cambia el texto y el sonido', 'hazlo igual', 'diseña los títulos', 'mejora la luz y la música', 'crea una pieza con música', 'añade una capa sobre el texto']) assert.equal(temasRetoque(t), null)
  console.log('manual de chat de texto, caracteres:', todo.length, '→', corto.length)
})
