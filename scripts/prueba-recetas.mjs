// Prueba las recetas de los agentes: la que trae la app, la publicada (firmada), que una receta bajada se use al
// instante sin versión nueva, y que una falsa, vieja o con trampas no entre. Sin red ni cuentas.
// npm run prueba:recetas
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const carpeta = mkdtempSync(join(tmpdir(), 'recetas-'))
process.env.RECORTE_USERDATA = carpeta
const R = await import('../src/main/recetas.ts')
const { RECETA_BASE } = await import('../src/main/recetabase.ts')
const { ADAPTADORES } = await import('../src/main/adaptadoresagente.ts')
const { comandoConEleccion, comandoConNivel } = await import('../src/main/modelos.ts')
const { buscarRecetas, cargarRecetasGuardadas } = await import('../src/main/recetasred.ts')

const publicada = readFileSync('recetas/agentes.json')
const firmaPublicada = readFileSync('recetas/agentes.json.firma', 'utf8')
const copia = () => JSON.parse(publicada.toString('utf8'))
try {
  // 1. La publicada es de la clave de Obsicut y vale; tocarle una letra la tumba; otra clave no sirve.
  assert.ok(R.firmaValida(publicada, firmaPublicada), 'la receta publicada debe estar firmada con la clave de la app')
  assert.ok(!R.firmaValida(Buffer.concat([publicada, Buffer.from(' ')]), firmaPublicada))
  const ajena = generateKeyPairSync('ed25519')
  assert.ok(!R.firmaValida(publicada, sign(null, publicada, ajena.privateKey).toString('base64')))
  assert.ok(!R.firmaValida(publicada, 'no-es-una-firma'))
  assert.equal(R.validarReceta(copia()).ok, true)
  console.log('firma: la publicada vale; alterada o de otra clave, no ✓')

  // 2. La incluida en la app es la misma que la publicada hasta hoy (agentes y uso).
  const v = R.validarReceta(copia())
  // Muse Code (0.9.18) aún no está en la publicada: la app usa la suya.
  const { muse, ...publicados } = RECETA_BASE.agentes
  assert.equal(R.recetaDe('muse').binario, 'muse')
  assert.deepEqual(v.receta.agentes, publicados)
  assert.deepEqual(v.receta.uso, RECETA_BASE.uso)
  console.log('la receta incluida y la publicada coinciden ✓')

  // 3. Una receta nueva cambia lo que se lanza al instante (sin versión nueva): flag de esfuerzo de Claude y de Codex.
  assert.match(comandoConEleccion('claude -p', 'claude', { modelo: 'opus', esfuerzo: 'high' }), /--model opus --effort high$/)
  const nueva = copia()
  nueva.serie = 2
  nueva.nota = 'prueba'
  nueva.agentes.claude.flagEsfuerzo = '--thinking {v}'
  nueva.agentes.claude.niveles.rapido = '--model haiku-9'
  nueva.agentes.claude.orden.nueva = nueva.agentes.claude.orden.nueva.replace('--verbose', '--verbose --nuevo')
  nueva.uso.ventanasClaude.nueva_ventana = 'mes'
  const ok = R.validarReceta(nueva)
  assert.equal(ok.ok, true)
  assert.deepEqual(R.aplicarReceta(ok.receta, '0.9.1'), { ok: true })
  assert.match(comandoConEleccion('claude -p', 'claude', { modelo: 'opus', esfuerzo: 'high' }), /--model opus --thinking high$/)
  assert.match(comandoConNivel('claude -p', 'claude', 'rapido'), /--model haiku-9$/)
  assert.match(ADAPTADORES.claude.orden('claude -p', 'C:\\t'), /--verbose --nuevo$/)
  assert.equal(R.recetaVigente().uso.ventanasClaude.nueva_ventana, 'mes')
  assert.equal(R.estadoRecetas().serie, 2)
  // Lo que la nueva no trae, sigue como venía: Codex no cambió.
  assert.deepEqual(R.recetaDe('codex'), RECETA_BASE.agentes.codex)
  console.log('una receta nueva se usa al instante: flags, niveles, orden y ventanas ✓')

  // 4. No se vuelve atrás: la misma serie o una más vieja no entra; y una que pide una app más nueva, tampoco.
  assert.equal(R.aplicarReceta(ok.receta, '0.9.1').ok, false)
  const vieja = copia()
  vieja.serie = 1
  assert.equal(R.aplicarReceta(R.validarReceta(vieja).receta, '0.9.1').ok, false)
  const exigente = copia()
  exigente.serie = 3
  exigente.minApp = '1.0.0'
  assert.equal(R.aplicarReceta(R.validarReceta(exigente).receta, '0.9.1').ok, false)
  assert.equal(R.aplicarReceta(R.validarReceta(exigente).receta, '1.0.0').ok, true)
  R.olvidarRecetaBajada()
  assert.equal(R.estadoRecetas().serie, 0)
  assert.equal(comandoConEleccion('claude -p', 'claude', { modelo: 'opus', esfuerzo: 'high' }), 'claude -p --model opus --effort high')
  console.log('no se vuelve a una vieja; pedir una app más nueva se respeta; la incluida siempre queda de respaldo ✓')

  // 5. Con firma buena, una receta con trampas igual se rechaza (la firma no basta).
  const trampas = {
    'encadenar comandos': (r) => (r.agentes.claude.orden.nueva = '{base} ; calc'),
    'tubería': (r) => (r.agentes.codex.orden.nueva = '{base} | sh'),
    'sustitución': (r) => (r.agentes.gemini.orden.nueva = '{base} $(calc)'),
    'marca desconocida': (r) => (r.agentes.kimi.orden.nueva = '{base} {secreto}'),
    'comando de otro programa': (r) => (r.agentes.claude.comando = 'calc -p'),
    'binario con ruta': (r) => (r.agentes.claude.binario = '../calc'),
    'credenciales fuera de la carpeta': (r) => (r.agentes.claude.credenciales = ['..', 'x']),
    'paquete raro': (r) => (r.agentes.claude.paquete = 'x; calc'),
    'antigravity con otro comando': (r) => (r.agentes.antigravity.comando = 'calc'),
    'flag sin valor': (r) => (r.agentes.claude.flagModelo = '--model'),
    'flag con encadenado': (r) => (r.agentes.claude.flagModelo = '--model {v}; calc'),
    'expresión rota': (r) => (r.agentes.kimi.orden.quitar = ['(']),
    'consulta de uso ajena': (r) => (r.uso.consultaClaude = 'calc'),
    'consulta de uso con encadenado': (r) => (r.uso.consultaClaude = 'claude -p "ok" ; calc'),
    'serie cero': (r) => (r.serie = 0),
    'formato nuevo': (r) => (r.formato = 2),
    'login desconocido': (r) => (r.agentes.codex.login = 'otro')
  }
  for (const [nombre, tocar] of Object.entries(trampas)) {
    const r = copia()
    tocar(r)
    assert.equal(R.validarReceta(r).ok, false, `debía rechazar: ${nombre}`)
  }
  assert.equal(R.validarReceta(null).ok, false)
  assert.equal(R.validarReceta([]).ok, false)
  // Un agente que esta versión no conoce se ignora (la receta puede traer uno de una versión futura).
  const futura = copia()
  futura.agentes.nuevo = { lo: 'que sea' }
  assert.equal(R.validarReceta(futura).ok, true)
  assert.equal(R.validarReceta(futura).receta.agentes.nuevo, undefined)
  console.log(`${Object.keys(trampas).length} trampas con firma buena: ninguna entra ✓`)

  // 6. Codex en Windows y en Mac: el sandbox sale de la receta según el sistema.
  const plataforma = process.platform
  for (const [sistema, esperado] of [['win32', '--dangerously-bypass-approvals-and-sandbox'], ['darwin', '-s workspace-write -c sandbox_workspace_write.network_access=true']]) {
    Object.defineProperty(process, 'platform', { value: sistema })
    assert.ok(ADAPTADORES.codex.orden('codex exec', 'C:\\t').includes(` ${esperado} -C "C:\\t" -`), sistema)
    assert.match(ADAPTADORES.codex.orden('codex exec -m x', 'C:\\t', 'abc'), sistema === 'win32' ? /^codex exec resume -m x --json --skip-git-repo-check --dangerously-bypass-approvals-and-sandbox abc -$/ : /^codex exec resume -m x --json --skip-git-repo-check -c sandbox_mode=workspace-write -c sandbox_workspace_write\.network_access=true abc -$/)
  }
  Object.defineProperty(process, 'platform', { value: plataforma })
  console.log('Codex: sandbox según el sistema, desde la receta ✓')

  // 7. Bajarla: con la publicada de este repositorio como si viniera de la red; sin red, se queda con la incluida y lo dice.
  const fetchOriginal = globalThis.fetch
  globalThis.fetch = async (url) => {
    const archivo = String(url).endsWith('.firma') ? Buffer.from(firmaPublicada) : publicada
    return { ok: true, status: 200, arrayBuffer: async () => archivo.buffer.slice(archivo.byteOffset, archivo.byteOffset + archivo.byteLength) }
  }
  const estado = await buscarRecetas()
  assert.equal(estado.serie, 1)
  assert.ok(estado.revisado)
  assert.equal(estado.aviso, undefined)
  // Lo guardado se vuelve a comprobar al arrancar.
  R.olvidarRecetaBajada()
  cargarRecetasGuardadas()
  assert.equal(R.estadoRecetas().serie, 1)
  // Una receta con la firma cambiada no se guarda ni se usa.
  R.olvidarRecetaBajada()
  globalThis.fetch = async (url) => {
    const archivo = String(url).endsWith('.firma') ? Buffer.from(firmaPublicada) : Buffer.from(JSON.stringify({ ...copia(), serie: 9 }))
    return { ok: true, status: 200, arrayBuffer: async () => archivo.buffer.slice(archivo.byteOffset, archivo.byteOffset + archivo.byteLength) }
  }
  const falsa = await buscarRecetas()
  assert.equal(falsa.serie, 0)
  assert.match(falsa.aviso, /firma/)
  globalThis.fetch = async () => {
    throw new Error('sin red')
  }
  const sinRed = await buscarRecetas()
  assert.equal(sinRed.serie, 0)
  assert.match(sinRed.aviso, /sin conexión/)
  globalThis.fetch = fetchOriginal
  console.log('bajar: la buena entra y se guarda; la falsa y la falta de red dejan la incluida y lo dicen ✓')
  console.log('prueba recetas: ok')
} finally {
  rmSync(carpeta, { recursive: true, force: true })
}
