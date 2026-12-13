// Pruebas integrales de la conexión Antigravity ACP sin red ni cuenta de Google (usando un servidor ACP simulado):
// modelos con espacios y esfuerzos dinámicos, reserva única, seguridad sin Manos, terminal segura en Windows,
// conservación de MCP al caer la reserva, continuidad de sesión, login OAuth, errores traducidos y cierre limpio.
// npm run prueba:antigravity-acp
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'recorte-agy-acp-'))
const userData = join(dir, 'userdata')
const trabajo = join(dir, 'trabajo')
const chatDir = join(dir, 'chat')
const estadoMock = join(dir, 'mock-estado.json')
const registroMock = join(dir, 'mock-registro.jsonl')
const scriptMock = join(dir, 'mock-acp.mjs')
mkdirSync(userData, { recursive: true })
mkdirSync(trabajo, { recursive: true })
mkdirSync(chatDir, { recursive: true })

process.env.RECORTE_USERDATA = userData
process.env.RECORTE_ANTIGRAVITY_MOCK = scriptMock
process.env.RECORTE_MOCK_ESTADO = estadoMock
process.env.RECORTE_MOCK_REGISTRO = registroMock

writeFileSync(
  scriptMock,
  `import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import readline from 'node:readline'

const estadoPath = process.env.RECORTE_MOCK_ESTADO
const regPath = process.env.RECORTE_MOCK_REGISTRO
const leerEstado = () => {
  try { return JSON.parse(readFileSync(estadoPath, 'utf8')) } catch { return {} }
}
const escribirEstado = (e) => writeFileSync(estadoPath, JSON.stringify(e))
const log = (ev) => appendFileSync(regPath, JSON.stringify({ pid: process.pid, ...ev }) + '\\n')
const enviar = (obj) => process.stdout.write(JSON.stringify(obj) + '\\n')

log({ tipo: 'arranque', geminiHome: process.env.GEMINI_HOME, fileStorage: process.env.AGY_CLI_FORCE_FILE_TOKEN_STORAGE })

let modelo = 'Gemini 4 Carbon (Medium)'
let esfuerzo = 'medium'
let sesiones = 0
let esperandoCliente = new Map()
let seqCliente = 0

const opcionesPara = (mod, esf) => {
  const niveles = mod === 'Gemini 4 Neon (XHigh)'
    ? [{ value: 'high', name: 'Alto' }, { value: 'extra', name: 'Muy alto' }, { value: 'max', name: 'Máximo' }]
    : [{ value: 'low', name: 'Bajo' }, { value: 'medium', name: 'Medio' }, { value: 'high', name: 'Alto' }]
  const actual = niveles.some((x) => x.value === esf) ? esf : niveles[0].value
  return [
    {
      id: 'model',
      category: 'model',
      currentValue: mod,
      options: [
        { value: 'Gemini 4 Carbon (Medium)', name: 'Gemini 4 Carbon (Medium)' },
        { value: 'Gemini 4 Neon (XHigh)', name: 'Gemini 4 Neon (XHigh)' }
      ]
    },
    {
      id: 'thought_level',
      category: 'thought_level',
      currentValue: actual,
      options: niveles
    }
  ]
}

const pedirCliente = (method, params) => new Promise((resolve, reject) => {
  const id = ++seqCliente
  esperandoCliente.set(id, { resolve, reject })
  enviar({ jsonrpc: '2.0', id, method, params })
})

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })
rl.on('line', async (linea) => {
  try {
  if (!linea.trim()) return
  const m = JSON.parse(linea)
  if (m.id !== undefined && !m.method) {
    const p = esperandoCliente.get(m.id)
    if (p) {
      esperandoCliente.delete(m.id)
      if (m.error) p.reject(new Error(m.error.message))
      else p.resolve(m.result)
    }
    return
  }
  log({ tipo: 'rpc', method: m.method, params: m.params })
  const id = m.id
  if (m.method === 'initialize') {
    return enviar({ jsonrpc: '2.0', id, result: { protocolVersion: 1, agentCapabilities: { loadSession: false, promptCapabilities: { image: false } } } })
  }
  if (m.method === 'authenticate') {
    const est = leerEstado()
    if (est.emitirOauth) {
      process.stdout.write('Abre esta url: https://accounts.google.com/o/oauth2/v2/auth?client_id=prueba-recorte\\n')
      await new Promise((r) => setTimeout(r, 80))
      const cliDir = join(process.env.GEMINI_HOME, 'antigravity-cli')
      mkdirSync(cliDir, { recursive: true })
      writeFileSync(join(cliDir, 'antigravity-oauth-token'), JSON.stringify({ access_token: 'tok-prueba' }))
      est.emitirOauth = false
      escribirEstado(est)
    }
    return enviar({ jsonrpc: '2.0', id, result: {} })
  }
  if (m.method === 'session/new') {
    const est = leerEstado()
    if (est.caerEnNewUnaVez) {
      est.caerEnNewUnaVez = false
      escribirEstado(est)
      process.exit(1)
    }
    const sid = \`sess_\${process.pid}_\${++sesiones}\`
    est.ultimoMcp = m.params?.mcpServers ?? []
    escribirEstado(est)
    return enviar({ jsonrpc: '2.0', id, result: { sessionId: sid, configOptions: opcionesPara(modelo, esfuerzo) } })
  }
  if (m.method === 'session/set_config_option') {
    if (m.params.configId === 'model') {
      modelo = m.params.value
      const opts = opcionesPara(modelo, esfuerzo)
      esfuerzo = opts[1].currentValue
      enviar({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: m.params.sessionId, update: { sessionUpdate: 'config_option_update', configOptions: opts } } })
      return enviar({ jsonrpc: '2.0', id, result: { configOptions: opts } })
    }
    if (m.params.configId === 'thought_level') {
      esfuerzo = m.params.value
      return enviar({ jsonrpc: '2.0', id, result: { configOptions: opcionesPara(modelo, esfuerzo) } })
    }
    return enviar({ jsonrpc: '2.0', id, result: { configOptions: opcionesPara(modelo, esfuerzo) } })
  }
  if (m.method === 'session/prompt') {
    const texto = m.params?.prompt?.[0]?.text ?? ''
    const est = leerEstado()
    if (est.forzar401) {
      est.forzar401 = false
      escribirEstado(est)
      return enviar({ jsonrpc: '2.0', id, error: { code: -32001, message: '401 Unauthorized: oauth session expired' } })
    }
    if (texto.includes('PROBAR_FS_SIN_MANOS')) {
      let rechazo = false
      try {
        await pedirCliente('fs/read_text_file', { path: process.env.RECORTE_MOCK_ESTADO })
      } catch {
        rechazo = true
      }
      enviar({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: m.params.sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: rechazo ? 'BLOQUEADO' : 'FILTRADO' } } } })
      return enviar({ jsonrpc: '2.0', id, result: {} })
    }
    if (texto.includes('PROBAR_TERMINAL_ARGS')) {
      const { terminalId } = await pedirCliente('terminal/create', {
        command: process.execPath,
        args: ['-e', 'process.stdout.write(process.argv[1])', 'hola "mundo" & %PATH%']
      })
      await pedirCliente('terminal/wait_for_exit', { terminalId })
      const out = await pedirCliente('terminal/output', { terminalId })
      await pedirCliente('terminal/release', { terminalId })
      enviar({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: m.params.sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: out.output } } } })
      return enviar({ jsonrpc: '2.0', id, result: {} })
    }
    if (texto.includes('PROBAR_MCP_REAL')) {
      const mcp = (est.ultimoMcp ?? [])[0]
      const resp = JSON.stringify({ mensaje: \`mcp:\${mcp?.name ?? 'none'}:\${mcp?.type ?? 'none'};mod:\${modelo};esf:\${esfuerzo}\`, propuestas: ['Seguir'] })
      enviar({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: m.params.sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: resp } } } })
      return enviar({ jsonrpc: '2.0', id, result: {} })
    }
    const resp = JSON.stringify({ mensaje: \`sid:\${m.params.sessionId};mod:\${modelo};esf:\${esfuerzo};len:\${texto.length}\` })
    enviar({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: m.params.sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: resp } } } })
    return enviar({ jsonrpc: '2.0', id, result: {} })
  }
  } catch (err) {
    log({ tipo: 'mock_err', err: String(err?.stack ?? err) })
    process.exit(1)
  }
})
`,
  'utf8'
)

const leerRegistro = () =>
  readFileSync(registroMock, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))

const setEstado = (patch) => {
  let prev = {}
  try { prev = JSON.parse(readFileSync(estadoMock, 'utf8')) } catch {}
  writeFileSync(estadoMock, JSON.stringify({ ...prev, ...patch }))
}
const getEstado = () => JSON.parse(readFileSync(estadoMock, 'utf8'))

try {
  const { ID_MODELO_ACP, ID_SEGURO } = await import('../src/shared/creacion.ts')
  const { comandoConEleccion, opcionesAntigravity } = await import('../src/main/modelos.ts')
  const { agenteConHerramientas } = await import('../src/main/turnoagente.ts')
  const { conectarAgente, desconectarAgente, estadoAgentes } = await import('../src/main/agentes.ts')
  const {
    catalogoAntigravity,
    cerrarAntigravity,
    conectadoAntigravity,
    preguntarAntigravity,
    trabajarAntigravity
  } = await import('../src/main/antigravity.ts')
  const { alCambiarCatalogo, catalogoAgente } = await import('../src/main/catalogo.ts')
  const { avisarSesionCaida } = await import('../src/main/ia.ts')
  const { turnoChatHerramientas } = await import('../src/main/chatherramientas.ts')

  // 1. IDs de modelo con espacios y paréntesis + conSesion: true
  const orden = comandoConEleccion('antigravity:acp', 'antigravity', { modelo: 'Gemini 4 Neon (XHigh)', esfuerzo: 'xhigh' })
  assert.deepEqual(opcionesAntigravity(orden), { modelo: 'Gemini 4 Neon (XHigh)', esfuerzo: 'xhigh' })
  assert.equal(ID_SEGURO.test('Gemini 4 Neon (XHigh)'), false)
  assert.equal(ID_MODELO_ACP.test('Gemini 4 Neon (XHigh)'), true)
  assert.deepEqual(agenteConHerramientas('antigravity:acp'), { agente: 'antigravity', conSesion: true })
  console.log('1. Modelos con espacios/paréntesis y conSesion: true validados ✓')

  // 2. Login OAuth captura URL, guarda credenciales aisladas y desconectar/reautorizar funciona
  setEstado({ emitirOauth: true })
  const rLogin = await conectarAgente('antigravity')
  assert.equal(rLogin.pendiente, true, `Se esperaba pendiente con URL: ${JSON.stringify(rLogin)}`)
  assert.match(rLogin.aviso, /https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?client_id=prueba-recorte/)
  for (let i = 0; i < 30 && !conectadoAntigravity(); i++) await new Promise((r) => setTimeout(r, 50))
  assert.equal(conectadoAntigravity(), true)
  const arranquesTrasLogin = leerRegistro().filter((x) => x.tipo === 'arranque')
  assert.equal(arranquesTrasLogin.length, 1, 'login + catálogo inicial reutilizan el mismo proceso sin doble arranque')
  assert.equal(arranquesTrasLogin[0].fileStorage, '1', 'usa AGY_CLI_FORCE_FILE_TOKEN_STORAGE=1')
  console.log('2. Login OAuth captura URL y guarda almacenamiento aislado en GEMINI_HOME ✓')

  // 3. Catálogo dinámico descubre esfuerzos distintos por modelo y reutiliza proceso en reserva
  const cambios = []
  alCambiarCatalogo((id, m) => cambios.push([id, m]))
  const modelos = await catalogoAntigravity(true)
  assert.equal(modelos.length, 2)
  const carbon = modelos.find((m) => m.id === 'Gemini 4 Carbon (Medium)')
  const neon = modelos.find((m) => m.id === 'Gemini 4 Neon (XHigh)')
  assert.deepEqual(carbon?.esfuerzos, ['low', 'medium', 'high'])
  assert.deepEqual(neon?.esfuerzos, ['high', 'extra', 'max'])
  assert.equal(carbon?.recomendado, true)
  assert.equal(leerRegistro().filter((x) => x.tipo === 'arranque').length, 1, 'catalogoAntigravity reutilizó la reserva')
  console.log('3. Catálogo descubre esfuerzos reales por modelo sin arrancar otro proceso ✓')

  // 4. Seguridad sin Manos (rechaza fs/read_text_file) y reutilización en preguntarAntigravity
  const respSegura = await preguntarAntigravity('PROBAR_FS_SIN_MANOS', 10_000, undefined, opcionesAntigravity(orden))
  assert.equal(respSegura, 'BLOQUEADO')
  assert.equal(leerRegistro().filter((x) => x.tipo === 'arranque').length, 1, 'preguntarAntigravity reutilizó la reserva')
  console.log('4. Modo texto rechaza fs/read_text_file y reutiliza la reserva ✓')

  // 5. Terminal segura con args complejos (comillas, espacios, &)
  const respTerm = await trabajarAntigravity('PROBAR_TERMINAL_ARGS', trabajo, () => {}, undefined, 10_000)
  assert.equal(respTerm, 'hola "mundo" & %PATH%')
  console.log('5. Manos terminal/create preserva comillas, espacios y & sin shell ✓')

  // 6. Reintento cuando cae la reserva conserva MCP HTTP y aplica modelo/esfuerzo actualizado (xhigh -> extra)
  const mcpConfig = { url: 'http://127.0.0.1:47110/mcp', contrasena: 'secreto-mcp-1234567890123456' }
  const proyecto = {
    id: 'p1',
    name: 'Demo',
    createdAt: 1,
    updatedAt: 1,
    source: { path: 'a.mp4', name: 'a.mp4', duration: 10, width: 1080, height: 1920, fps: 30 },
    brand: { name: 'Demo', primary: '#c9f26a', secondary: '#ffffff' },
    transcription: 'pendiente'
  }
  {
    setEstado({ caerEnNewUnaVez: true })
    const t1 = await turnoChatHerramientas({
      agente: 'antigravity',
      proyecto,
      historial: [],
      peticion: 'PROBAR_MCP_REAL',
      base: orden,
      mcp: mcpConfig,
      carpeta: chatDir
    })
    assert.equal(t1.ok, true, `turno 1 falló: ${t1.error}`)
    assert.equal(t1.mensaje, 'mcp:recorte:http;mod:Gemini 4 Neon (XHigh);esf:extra')
    const mcpRecibido = getEstado().ultimoMcp?.[0]
    assert.deepEqual(mcpRecibido, {
      type: 'http',
      name: 'recorte',
      url: mcpConfig.url,
      headers: [{ name: 'Authorization', value: `Bearer ${mcpConfig.contrasena}` }]
    })
    console.log('6. Reintento de reserva conserva MCP HTTP y aplica xhigh → extra ✓')

    // 7. Continuidad de sesión en el 2.º turno (prompt delta corto) y recuperación vía SesionPerdida si muere el proceso
    const t2 = await turnoChatHerramientas({
      agente: 'antigravity',
      proyecto,
      historial: [{ id: 'u1', rol: 'usuario', texto: 'hola', fecha: 1 }],
      peticion: 'SEGUNDO_TURNO',
      base: orden,
      mcp: mcpConfig,
      carpeta: chatDir
    })
    assert.equal(t2.ok, true)
    const ses1 = /^sid:([^;]+)/.exec(t2.mensaje)?.[1]
    const lenDelta = Number(/len:(\d+)/.exec(t2.mensaje)?.[1])
    assert.ok(lenDelta < 500, `el 2.º turno debe mandar solo el delta, no todo el manual (envió ${lenDelta} chars)`)

    // Si el proceso se cierra y vuelve a arrancar, la sesión se recupera automáticamente con el prompt completo
    cerrarAntigravity()
    await new Promise((r) => setTimeout(r, 150))
    const t3 = await turnoChatHerramientas({
      agente: 'antigravity',
      proyecto,
      historial: [{ id: 'u1', rol: 'usuario', texto: 'hola', fecha: 1 }],
      peticion: 'TERCER_TURNO_TRAS_REINICIO',
      base: orden,
      mcp: mcpConfig,
      carpeta: chatDir
    })
    assert.equal(t3.ok, true)
    const ses3 = /^sid:([^;]+)/.exec(t3.mensaje)?.[1]
    const lenCompleto = Number(/len:(\d+)/.exec(t3.mensaje)?.[1])
    assert.notEqual(ses3, ses1, 'tras reiniciar el servidor abre una sesión nueva')
    assert.ok(lenCompleto > 1000, 'tras SesionPerdida reenvía las instrucciones completas')
    console.log('7. Continuidad de sessionId y recuperación limpia tras SesionPerdida ✓')

    // 8. Error de autenticación en turnoChatHerramientas dispara avisarSesionCaida y traduce el fallo
    let caidaNotificada = false
    avisarSesionCaida(() => { caidaNotificada = true })
    setEstado({ forzar401: true })
    const tErr = await turnoChatHerramientas({
      agente: 'antigravity',
      proyecto,
      historial: [],
      peticion: 'FALLAR_401',
      base: orden,
      mcp: mcpConfig,
      carpeta: chatDir
    })
    assert.equal(tErr.ok, false)
    assert.equal(caidaNotificada, true)
    assert.match(tErr.error, /caducó|Conectar/i)
    console.log('8. Errores OAuth en chat traducidos y avisan sesión caída ✓')
  }

  // 9. Desconectar y reconectar con reautorización limpia
  await desconectarAgente('antigravity')
  let ag = (await estadoAgentes()).find((a) => a.id === 'antigravity')
  assert.equal(ag?.conectado, false)
  setEstado({ emitirOauth: true })
  const rReauth = await conectarAgente('antigravity')
  assert.equal(rReauth.pendiente, true)
  assert.match(rReauth.aviso, /https:\/\/accounts\.google\.com/)
  for (let i = 0; i < 30; i++) {
    ag = (await estadoAgentes()).find((a) => a.id === 'antigravity')
    if (ag?.conectado) break
    await new Promise((r) => setTimeout(r, 50))
  }
  assert.equal(ag?.conectado, true)
  const cat = await catalogoAgente('antigravity')
  assert.equal(cat.length, 2)
  console.log('9. Desconectar + reautorizar y sincronización de catálogo ✓')

  // 10. Al actualizar, la sesión de antes sigue contando y nada entra por su cuenta con ella
  {
    const { calentarAntigravity, limpiarCredencialesAntigravity } = await import('../src/main/antigravity.ts')
    // Que termine lo que dejó andando la parte 9 antes de borrar la sesión.
    await new Promise((r) => setTimeout(r, 3000))
    limpiarCredencialesAntigravity()
    await new Promise((r) => setTimeout(r, 200))
    assert.equal(conectadoAntigravity(), false)
    const vieja = join(userData, 'antigravity', 'antigravity-acp')
    mkdirSync(vieja, { recursive: true })
    writeFileSync(join(vieja, 'acp_token.json'), '{"token":"de-antes"}')
    assert.equal(conectadoAntigravity(), true, 'la sesión anterior sigue contando')
    const antes = leerRegistro().filter((x) => x.method === 'authenticate').length
    calentarAntigravity()
    await catalogoAntigravity(true)
    await new Promise((r) => setTimeout(r, 500))
    assert.equal(leerRegistro().filter((x) => x.method === 'authenticate').length, antes, 'no entra sin que se pida algo')
    // En cuanto el usuario pide algo y entra, ya queda probada.
    await preguntarAntigravity('hola', 10_000)
    assert.equal(existsSync(join(userData, 'antigravity', 'sesion-cli.json')), true)
    console.log('10. La sesión de antes sigue contando y solo entra cuando se le pide algo ✓')
  }

  cerrarAntigravity()
  await new Promise((r) => setTimeout(r, 200))
  console.log('prueba antigravity-acp: ok')
} catch (e) {
  console.error(e)
  try { console.error('REGISTRO:', readFileSync(registroMock, 'utf8')) } catch {}
  process.exitCode = 1
} finally {
  const { cerrarAntigravity } = await import('../src/main/antigravity.ts').catch(() => ({ cerrarAntigravity: () => {} }))
  cerrarAntigravity()
  await new Promise((r) => setTimeout(r, 200))
  rmSync(dir, { recursive: true, force: true })
  process.exit(process.exitCode ?? 0)
}
