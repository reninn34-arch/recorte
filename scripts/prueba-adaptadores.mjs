// Prueba los adaptadores de los agentes con salidas reales grabadas (sin gastar créditos):
// que cada uno lance bien su orden (nueva y retomando la sesión) y traduzca su salida.
// npm run prueba:adaptadores
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ADAPTADORES, mcpDeClaude, ordenCodexConRecorte, ordenConRecorte, permitidasClaude, recordarMcpClaude, usarArchivoMcp } from '../src/main/adaptadoresagente.ts'

// El chat del editor: Claude Code con el MCP de Obsicut (por su archivo) y permitido; el modo agente lo deja fuera.
{
  const chat = ordenConRecorte(ADAPTADORES.claude.orden('claude -p', 'C:\\t', 'abc'), 'C:\\datos\\recorte-mcp.json')
  assert.match(chat, /--mcp-config "C:\\datos\\recorte-mcp\.json" --allowedTools "mcp__obsicut Bash /)
  assert.doesNotMatch(chat, /--disallowedTools/)
  assert.match(chat, /--resume abc$/)
  assert.match(ADAPTADORES.claude.orden('claude -p', 'C:\\t'), /--disallowedTools "mcp__recorte"/)
  // Una receta guardada con el nombre de antes también deja pasar el MCP en el chat del editor.
  assert.doesNotMatch(ordenConRecorte('claude -p --allowedTools "Bash" --disallowedTools "mcp__recorte" --verbose', 'C:\\m.json'), /--disallowedTools/)
  console.log('chat del editor: Claude Code con el MCP de Obsicut; el modo agente, sin él ✓')
  // Codex: el MCP por configuración, la contraseña por variable de entorno (no en la orden), nuevo y retomando.
  const url = 'http://127.0.0.1:47116/mcp'
  const mcp = `-c mcp_servers.obsicut.url=${url} -c mcp_servers.obsicut.bearer_token_env_var=RECORTE_MCP_TOKEN`
  assert.ok(ordenCodexConRecorte(ADAPTADORES.codex.orden('codex exec -m gpt-5', 'C:\\t'), url).startsWith(`codex exec ${mcp} -m gpt-5 `))
  assert.ok(ordenCodexConRecorte(ADAPTADORES.codex.orden('codex exec', 'C:\\t', 'abc'), url).startsWith(`codex exec resume ${mcp} `))
  // Y sus llamadas a un MCP salen como pasos que el chat entiende (grabado de Codex 0.167).
  const paso = ADAPTADORES.codex.leer('{"type":"item.started","item":{"id":"item_1","type":"mcp_tool_call","server":"obsicut","tool":"ver_cuadro","arguments":{"segundo":0.8},"status":"in_progress"}}')
  assert.equal(paso.find((e) => e.t === 'linea').texto, 'mcp__obsicut__ver_cuadro: ')
  console.log('chat del editor con Codex: su MCP en la orden y sus pasos ✓')
}

const leer = (agente, lineas) => lineas.flatMap((l) => ADAPTADORES[agente].leer(l))
const de = (evs, t) => evs.filter((e) => e.t === t)

// Claude Code 2: stream-json (grabado de `claude -p --output-format stream-json --verbose`).
{
  const evs = leer('claude', [
    '{"type":"system","subtype":"init","session_id":"92857ce3-f8d4-4a00-a749-f4328960575d"}',
    '{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Bash","input":{"command":"ffprobe entrada/01-a.mp4"}}]},"session_id":"92857ce3-f8d4-4a00-a749-f4328960575d"}',
    '{"type":"result","subtype":"success","is_error":false,"result":"ok","total_cost_usd":0.15,"session_id":"92857ce3-f8d4-4a00-a749-f4328960575d"}'
  ])
  assert.equal(de(evs, 'sesion')[0].id, '92857ce3-f8d4-4a00-a749-f4328960575d')
  assert.match(de(evs, 'linea')[0].texto, /^Bash: ffprobe/)
  assert.deepEqual(de(evs, 'fin')[0], { t: 'fin', ok: true, respuesta: 'ok', costoUsd: 0.15 })
  // Retomar una sesión que no existe: el motivo llega en `errors`.
  const perdida = leer('claude', ['{"type":"result","subtype":"error_during_execution","is_error":true,"errors":["No conversation found with session ID: 0000"]}'])
  assert.equal(de(perdida, 'fin')[0].ok, false)
  assert.match(de(perdida, 'fin')[0].error, /No conversation found/)
  const orden = ADAPTADORES.claude.orden('claude -p --model opus', 'C:\\t', 'abc')
  assert.match(orden, /^claude -p --model opus .*--output-format stream-json --verbose --resume abc$/)
  assert.doesNotMatch(ADAPTADORES.claude.orden('claude -p', 'C:\\t'), /--resume/)
  // Llega con todo lo suyo (Recorte es una extensión): sus skills, internet y sus MCP; el de Recorte no.
  const permitidas = /--allowedTools "([^"]*)"/.exec(orden)[1].split(' ')
  for (const h of ['Skill', 'WebSearch', 'WebFetch', 'TodoWrite', 'Bash', 'Agent']) assert.ok(permitidas.includes(h), `falta ${h}`)
  const dir = mkdtempSync(join(tmpdir(), 'recorte-claude-'))
  try {
    writeFileSync(join(dir, '.claude.json'), JSON.stringify({ mcpServers: { blender: {}, recorte: {}, 'mi-figma': {} } }))
    assert.deepEqual(mcpDeClaude(join(dir, '.claude.json')), ['blender', 'mi-figma'])
    assert.deepEqual(mcpDeClaude(join(dir, 'no-existe.json')), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  // Los de sus plugins se ven al arrancar: se apuntan y desde la vez siguiente también se permiten.
  const init = leer('claude', [JSON.stringify({ type: 'system', subtype: 'init', session_id: 's1', mcp_servers: [{ name: 'plugin:marketing:canva', status: 'connected' }, { name: 'recorte', status: 'connected' }, { name: 'obsicut', status: 'connected' }, { name: 'claude.ai Google Drive', status: 'needs-auth' }] })])
  const vistos = de(init, 'mcp')[0].servidores
  // La versión de Claude Code, para saber cómo cuenta el costo al retomar.
  const conVersion = leer('claude', [JSON.stringify({ type: 'system', subtype: 'init', session_id: 's1', claude_code_version: '2.1.250' })])
  assert.equal(de(conVersion, 'version')[0].version, '2.1.250')
  assert.equal(de(init, 'version').length, 0, 'sin versión, nada')
  assert.deepEqual(vistos, ['plugin:marketing:canva', 'recorte', 'obsicut', 'claude.ai Google Drive'])
  const dir2 = mkdtempSync(join(tmpdir(), 'recorte-mcp-'))
  try {
    usarArchivoMcp(join(dir2, 'mcp-claude.json'))
    recordarMcpClaude(vistos)
    const todas = permitidasClaude()
    assert.ok(todas.includes('mcp__plugin_marketing_canva') && todas.includes('mcp__claude_ai_Google_Drive'), todas.join(' '))
    assert.ok(!todas.some((t) => /recorte|obsicut/i.test(t)), 'el MCP de Obsicut (ni con su nombre viejo) no se permite')
    usarArchivoMcp(join(dir2, 'mcp-claude.json'))
    assert.ok(permitidasClaude().includes('mcp__plugin_marketing_canva'), 'se recuerdan al volver a abrir Recorte')
    assert.match(ADAPTADORES.claude.orden('claude -p', 'C:\\t'), /--allowedTools "[^"]*mcp__plugin_marketing_canva[^"]*" --disallowedTools "mcp__recorte"/)
  } finally {
    rmSync(dir2, { recursive: true, force: true })
  }
  console.log('Claude Code: con sus skills, internet y sus MCP (también los de plugins; sin el de Recorte) ✓')
}

// Codex 0.167: `exec --json` (grabado).
{
  const evs = leer('codex', [
    '{"type":"thread.started","thread_id":"01a1c225-dfae-73a3-9e52-353d7e5ae85f"}',
    '{"type":"turn.started"}',
    '{"type":"item.started","item":{"id":"item_1","type":"command_execution","command":"ffprobe x.mp4","status":"in_progress"}}',
    '{"type":"item.completed","item":{"id":"item_0","type":"agent_message","text":"ok"}}',
    '{"type":"turn.completed","usage":{"input_tokens":17690,"cached_input_tokens":11648,"output_tokens":5}}'
  ])
  assert.equal(de(evs, 'sesion')[0].id, '01a1c225-dfae-73a3-9e52-353d7e5ae85f')
  assert.equal(de(evs, 'respuesta')[0].texto, 'ok')
  assert.match(de(evs, 'linea')[0].texto, /^Bash: ffprobe/)
  assert.equal(de(evs, 'fin')[0].ok, true)
  const fallo = leer('codex', ['{"type":"turn.failed","error":{"message":"usage limit reached"}}'])
  assert.equal(de(fallo, 'fin')[0].ok, false)
  const nueva = ADAPTADORES.codex.orden('codex exec -m gpt-5', 'C:\\t')
  // En Windows, sin sandbox (el suyo rechaza todo comando); en Mac y Linux, con su sandbox.
  const permisos = process.platform === 'win32' ? '--dangerously-bypass-approvals-and-sandbox' : null
  assert.equal(nueva, `codex exec -m gpt-5 --json --skip-git-repo-check ${permisos ?? '-s workspace-write -c sandbox_workspace_write.network_access=true'} -C "C:\\t" -`)
  const retoma = ADAPTADORES.codex.orden('codex exec -m gpt-5', 'C:\\t', 'abc')
  assert.equal(retoma, `codex exec resume -m gpt-5 --json --skip-git-repo-check ${permisos ?? '-c sandbox_mode=workspace-write -c sandbox_workspace_write.network_access=true'} abc -`)
}

// OpenCode 1.19: `run --format json` (grabado) y `-s <id>` para seguir la sesión.
{
  const sid = 'ses_e382decb0ffeUGrGgHT3lVhDjE'
  const evs = leer('opencode', [
    `{"type":"step_start","sessionID":"${sid}","part":{"type":"step-start"}}`,
    `{"type":"tool_use","sessionID":"${sid}","part":{"type":"tool","tool":"write","state":{"status":"completed","input":{"filePath":"C:\\\\t\\\\hola.txt","content":"hola"}}}}`,
    `{"type":"step_finish","sessionID":"${sid}","part":{"reason":"tool-calls","type":"step-finish"}}`,
    `{"type":"text","sessionID":"${sid}","part":{"type":"text","text":"listo"}}`,
    `{"type":"step_finish","sessionID":"${sid}","part":{"reason":"stop","type":"step-finish"}}`
  ])
  assert.equal(de(evs, 'sesion')[0].id, sid)
  assert.equal(de(evs, 'linea')[0].texto, 'Write: hola.txt')
  assert.equal(de(evs, 'respuesta')[0].texto, 'listo')
  // Solo el «stop» termina el turno (los «tool-calls» son pasos intermedios).
  assert.equal(de(evs, 'fin').length, 1)
  assert.deepEqual(de(evs, 'fin')[0], { t: 'fin', ok: true })
  assert.equal(ADAPTADORES.opencode.conSesion, true)
  assert.equal(ADAPTADORES.opencode.orden('opencode run', 'C:\\t'), 'opencode run --format json --auto --dir "C:\\t"')
  assert.equal(ADAPTADORES.opencode.orden('opencode run -m x/y', 'C:\\t', sid), `opencode run -m x/y --format json --auto --dir "C:\\t" -s ${sid}`)
  const fallo = leer('opencode', ['{"type":"error","error":{"name":"APIError","data":{"message":"Rate limit exceeded"}}}'])
  assert.deepEqual(de(fallo, 'fin')[0], { t: 'fin', ok: false, error: 'Rate limit exceeded' })
}

// Los de texto: sin sesión, y Gemini con `-p` bien formado.
{
  assert.equal(ADAPTADORES.kimi.conSesion, false)
  // Kimi Code 2.x rechaza `-p` con `--auto` o `--yolo`: la orden va sin ellos aunque Ajustes los traiga.
  assert.equal(ADAPTADORES.kimi.orden('kimi -p "@{prompt}"', 'C:\\t'), 'kimi -p "@{prompt}"')
  assert.equal(ADAPTADORES.kimi.orden('kimi --yolo -m k2 -p "@{prompt}"', 'C:\\t'), 'kimi -m k2 -p "@{prompt}"')
  assert.equal(ADAPTADORES.gemini.orden('gemini -p -m gemini-2.5-pro', 'C:\\t'), 'gemini -m gemini-2.5-pro --yolo --skip-trust -p "Sigue al pie de la letra las instrucciones de arriba."')
  const evs = leer('kimi', ['Leyendo entrada/', 'Listo.'])
  assert.equal(de(evs, 'respuesta').map((e) => e.texto).join(''), 'Leyendo entrada/\nListo.\n')
}

// El error de un agente que falla: las últimas líneas con algo dicho, no un «^» suelto (lo único que se veía en el chat).
{
  const { colaUtil } = await import('../src/main/adaptadoresagente.ts')
  const errorToml = 'Error: TOML parse error at line 1, column 24\n  |\n1 | model_reasoning_effort=alto\n  |                        ^\n'
  assert.equal(colaUtil(errorToml), 'Error: TOML parse error at line 1, column 24 · 1 | model_reasoning_effort=alto')
  assert.equal(colaUtil('^\n  |\n'), '', 'solo símbolos: nada que decir')
  assert.ok(colaUtil('x'.repeat(900)).length <= 601, 'con tope')
}

console.log('adaptadores: ok')
