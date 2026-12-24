import { readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, win32 } from 'node:path'
import type { AgenteId } from '../shared/creacion'
import { recetaDe } from './recetas'
import type { PermisosPorSistema } from './recetabase'

/** El nombre del archivo de una ruta de Windows o de Mac (las dos barras valen, sea cual sea el equipo). */
const basename = (ruta: string): string => win32.basename(ruta)

/**
 * Los adaptadores de cada agente: cómo se lanza un turno (nuevo o retomando la sesión) y cómo
 * se traduce lo que imprime a `EventoAgente`. Sin Electron ni procesos: se prueba solo.
 * Formatos comprobados con Claude Code 2 (stream-json) y Codex 0.167 (`exec --json`).
 */

export type EventoAgente =
  /** Lo que va contando o haciendo (una línea para el registro). */
  | { t: 'linea'; texto: string }
  /** El id de la conversación, para retomarla en el turno siguiente. */
  | { t: 'sesion'; id: string }
  /** Un trozo de su respuesta final (los agentes sin evento final la van soltando). */
  | { t: 'respuesta'; texto: string }
  /**
   * Un texto entero que dijo durante el turno (no solo el último). Si escribe su respuesta y después usa otra
   * herramienta, el texto final ya no la trae: con estos se encuentra igual.
   */
  | { t: 'dicho'; texto: string }
  /** Terminó el turno. */
  | { t: 'fin'; ok: boolean; respuesta?: string; error?: string; costoUsd?: number; contexto?: number }
  /** Cuánto lleva usado de su plan (Claude Code lo cuenta en cada turno). */
  | { t: 'uso'; info: unknown }
  /** Los servidores MCP que el agente anunció al arrancar (Claude Code, también los de sus plugins). */
  | { t: 'mcp'; servidores: string[] }
  /** La versión del agente que anunció al arrancar (Claude Code: de ella depende cómo cuenta el costo al retomar). */
  | { t: 'version'; version: string }

export interface Adaptador {
  /** Con sesión: si el turno puede retomar una conversación anterior. */
  conSesion: boolean
  /** La orden del turno: nueva o retomando `sesion`. */
  orden(base: string, cwd: string, sesion?: string): string
  /** Una línea de su salida estándar, en eventos. */
  leer(linea: string): EventoAgente[]
  /** Lo que escribe por stderr también es avance (Codex, Kimi y Gemini cuentan ahí lo que hacen). */
  stderrEsAvance: boolean
}

/**
 * Lo que sirve para entender un fallo: las últimas líneas con algo dicho (sin las que son solo símbolos, como la «^» que
 * señala una columna en un error, que sola no dice nada), hasta 600 caracteres. Antes se cortaban los últimos 300 y a
 * veces solo quedaba esa «^».
 */
export function colaUtil(texto: string): string {
  const lineas = texto
    .replace(/\x1b\[[0-9;]*m/g, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /[\p{L}\p{N}]/u.test(l))
  let fuera = ''
  for (let i = lineas.length - 1; i >= 0 && fuera.length < 600; i--) fuera = fuera ? `${lineas[i]} · ${fuera}` : lineas[i]
  return fuera.length > 600 ? `…${fuera.slice(-600)}` : fuera
}

/** Rellena las marcas de una plantilla de la receta. {cwd} y {sesion} van al final y tal cual (una carpeta con dos espacios no se toca). */
export function llenarOrden(plantilla: string, v: { base: string; cwd?: string; sesion?: string; resto?: string; permisos?: string; permitidas?: string }): string {
  const ya = plantilla
    .replace(/\{base\}/g, () => v.base)
    .replace(/\{resto\}/g, () => v.resto ?? '')
    .replace(/\{permisos\}/g, () => v.permisos ?? '')
    .replace(/\{permitidas\}/g, () => v.permitidas ?? '')
    .replace(/ {2,}/g, ' ')
    .trim()
  return ya.replace(/\{cwd\}/g, () => v.cwd ?? '').replace(/\{sesion\}/g, () => v.sesion ?? '')
}

/** El comando base sin lo que la receta pide quitar (flags que el agente ya no admite). */
const sinQuitados = (agente: AgenteId, base: string): string => (recetaDe(agente).orden.quitar ?? []).reduce((b, r) => b.replace(new RegExp(r, 'g'), ''), base.trim())
const segunSistema = (p: PermisosPorSistema | undefined): string => (p ? (process.platform === 'win32' ? p.win32 : p.otro) : '')

const corto = (t: string, n = 160) => t.replace(/\s+/g, ' ').trim().slice(0, n)

const json = (linea: string): Record<string, unknown> | null => {
  const l = linea.trim()
  if (!l.startsWith('{')) return null
  try {
    return JSON.parse(l) as Record<string, unknown>
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Claude Code: `-p --output-format stream-json --verbose`, `--resume <id>`.
// ---------------------------------------------------------------------------

/** Una línea legible de un evento de Claude Code (herramienta o texto). */
function lineaDeClaude(ev: Record<string, unknown>): string | null {
  const contenido = ((ev.message as { content?: unknown[] } | undefined)?.content ?? []) as Record<string, unknown>[]
  for (const parte of contenido) {
    if (parte.type === 'tool_use') {
      const e = (parte.input ?? {}) as Record<string, unknown>
      const detalle =
        typeof e.description === 'string'
          ? e.description
          : typeof e.command === 'string'
            ? e.command
            : typeof e.file_path === 'string'
              ? basename(e.file_path)
              : typeof e.pattern === 'string'
                ? e.pattern
                : ''
      return `${String(parte.name)}: ${corto(String(detalle))}`
    }
    if (parte.type === 'text' && typeof parte.text === 'string' && parte.text.trim()) return corto(parte.text, 200)
  }
  return null
}

/**
 * Las herramientas de Claude Code en Obsicut: TODAS las suyas, no un recorte. Obsicut es una extensión: el agente llega
 * con sus skills, internet y los MCP que el usuario tenga conectados (Blender…); el manual solo lo enfoca en el video.
 * Fuera queda el MCP de Obsicut, para que no lance otro video desde dentro de un video.
 */
export const HERRAMIENTAS_CLAUDE = ['Bash', 'Read', 'Write', 'Edit', 'MultiEdit', 'Glob', 'Grep', 'Task', 'Agent', 'Skill', 'WebSearch', 'WebFetch', 'TodoWrite', 'NotebookEdit', 'ToolSearch']

/** Los MCP que el usuario tiene en Claude Code (`~/.claude.json`, los de su usuario), sin el de Obsicut. */
export function mcpDeClaude(config = join(process.env.CLAUDE_CONFIG_DIR || homedir(), '.claude.json')): string[] {
  try {
    const datos = JSON.parse(readFileSync(config, 'utf8')) as { mcpServers?: Record<string, unknown> }
    return Object.keys(datos.mcpServers ?? {}).filter((n) => /^[\w-]+$/.test(n) && !esRecorte(n))
  } catch {
    return []
  }
}

/** El prefijo de las herramientas de un servidor MCP en Claude Code («plugin:marketing:ahrefs» → mcp__plugin_marketing_ahrefs). */
export const prefijoMcp = (servidor: string): string => `mcp__${servidor.replace(/[^\w-]/g, '_')}`
/** El MCP de Obsicut (se llamaba «recorte»: así sigue en configuraciones viejas). */
const esRecorte = (servidor: string): boolean => /^(obsicut|recorte)$/i.test(servidor.trim())

/**
 * Los MCP de los plugins de Claude Code no están en su configuración: solo se saben cuando arranca y los anuncia. Obsicut
 * los apunta (en sus datos) y desde la vez siguiente también los permite.
 */
let archivoMcpVistos: string | null = null
let mcpVistos: string[] = []
export function usarArchivoMcp(ruta: string): void {
  archivoMcpVistos = ruta
  try {
    const lista = JSON.parse(readFileSync(ruta, 'utf8'))
    mcpVistos = Array.isArray(lista) ? lista.filter((x): x is string => typeof x === 'string') : []
  } catch {
    mcpVistos = []
  }
}
export function recordarMcpClaude(servidores: string[]): void {
  const nuevos = [...new Set(servidores.filter((n) => n && !esRecorte(n)))].sort()
  if (nuevos.join('|') === mcpVistos.join('|')) return
  mcpVistos = nuevos
  if (archivoMcpVistos) {
    try {
      writeFileSync(archivoMcpVistos, JSON.stringify(nuevos))
    } catch {
      // Sin apuntarlos, la próxima vez solo van los de la configuración.
    }
  }
}

/** Lo que se le permite a Claude Code: sus herramientas y TODOS sus MCP (los de su configuración y los vistos), menos Obsicut. */
export function permitidasClaude(): string[] {
  const mcp = [...new Set([...mcpDeClaude(), ...mcpVistos].filter((n) => !esRecorte(n)).map(prefijoMcp))]
  return [...HERRAMIENTAS_CLAUDE, ...mcp]
}

/** La orden de Claude Code para el chat del editor: con el MCP de Obsicut (que el modo agente deja fuera) por su archivo. */
export function ordenConRecorte(comando: string, archivoMcp: string): string {
  return comando
    .replace(/ --disallowedTools "mcp__(?:obsicut|recorte)(?: mcp__(?:obsicut|recorte))?"/, '')
    .replace('--allowedTools "', `--mcp-config "${archivoMcp}" --allowedTools "mcp__obsicut `)
}

/**
 * La orden de Codex para el chat del editor: el MCP de Obsicut por configuración (`-c`), con la contraseña en la variable
 * RECORTE_MCP_TOKEN. Los valores van sin comillas: Codex toma como texto lo que no es TOML (así no hay que escaparlos).
 */
export function ordenCodexConRecorte(comando: string, url: string): string {
  const mcp = `-c mcp_servers.obsicut.url=${url} -c mcp_servers.obsicut.bearer_token_env_var=RECORTE_MCP_TOKEN`
  return comando.replace(/^(\S*codex(?:\.cmd)?\s+exec(?:\s+resume)?)(?=\s|$)/, `$1 ${mcp}`)
}

const CLAUDE: Adaptador = {
  conSesion: true,
  stderrEsAvance: false,
  orden(base, _cwd, sesion) {
    const o = recetaDe('claude').orden
    const plantilla = sesion && o.retomar ? o.retomar : o.nueva
    return llenarOrden(plantilla, { base, permitidas: permitidasClaude().join(' '), sesion })
  },
  leer(linea) {
    const ev = json(linea)
    if (!ev) return linea.trim() ? [{ t: 'linea', texto: corto(linea, 200) }] : []
    const fuera: EventoAgente[] = []
    if (typeof ev.session_id === 'string' && ev.session_id) fuera.push({ t: 'sesion', id: ev.session_id })
    if (ev.type === 'system' && ev.subtype === 'init' && typeof ev.claude_code_version === 'string' && ev.claude_code_version) {
      fuera.push({ t: 'version', version: ev.claude_code_version })
    }
    if (ev.type === 'system' && ev.subtype === 'init' && Array.isArray(ev.mcp_servers)) {
      const servidores = (ev.mcp_servers as { name?: unknown }[]).map((m) => (typeof m?.name === 'string' ? m.name : '')).filter(Boolean)
      if (servidores.length) fuera.push({ t: 'mcp', servidores })
    }
    if (ev.type === 'result') {
      const res = typeof ev.result === 'string' ? ev.result : ''
      const costoUsd = typeof ev.total_cost_usd === 'number' ? ev.total_cost_usd : undefined
      // Los fallos de ejecución («No conversation found with session ID…») llegan en `errors`.
      const errores = Array.isArray(ev.errors) ? ev.errors.map(String).join(' ') : ''
      const fallo = ev.is_error === true || String(ev.subtype ?? '').startsWith('error')
      // Claude marca los fallos (sesión caducada, límite del plan…) con is_error en el evento final.
      // Lo que ocupa la conversación: la entrada de su última llamada.
      const ultima = (ev.usage as { iterations?: Record<string, unknown>[] } | undefined)?.iterations?.at(-1)
      const contexto = ultima ? ['input_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens'].reduce((s, k) => s + (Number(ultima[k]) || 0), 0) : 0
      fuera.push(fallo ? { t: 'fin', ok: false, error: [res, errores].filter(Boolean).join(' ') || 'El agente terminó con un error.', costoUsd } : { t: 'fin', ok: true, respuesta: res, costoUsd, ...(contexto ? { contexto } : {}) })
    } else if (ev.type === 'rate_limit_event') {
      fuera.push({ t: 'uso', info: ev.rate_limit_info })
    } else if (ev.type === 'assistant') {
      const l = lineaDeClaude(ev)
      if (l) fuera.push({ t: 'linea', texto: l })
      const contenido = ((ev.message as { content?: unknown[] } | undefined)?.content ?? []) as Record<string, unknown>[]
      for (const parte of contenido) {
        if (parte.type === 'text' && typeof parte.text === 'string' && parte.text.trim()) fuera.push({ t: 'dicho', texto: parte.text })
      }
    }
    return fuera
  }
}

// ---------------------------------------------------------------------------
// Codex: `exec --json` (JSONL) y `exec resume <id>`. En Mac y Linux, con su sandbox (solo
// escribe en la carpeta donde se lanza). En Windows su sandbox rechaza TODO comando, hasta leer
// un archivo («blocked by policy»): ahí va sin sandbox, como Claude Code (el usuario lo eligió el
// 2026-11-10; el manual le pide no salir de su carpeta).
// ---------------------------------------------------------------------------

export const SIN_SANDBOX_CODEX = process.platform === 'win32'

const CODEX: Adaptador = {
  conSesion: true,
  stderrEsAvance: false,
  orden(base, cwd, sesion) {
    const o = recetaDe('codex').orden
    const b = sinQuitados('codex', base)
    if (!sesion || !o.retomar) return llenarOrden(o.nueva, { base: b, cwd, permisos: segunSistema(o.permisos) })
    // El modelo elegido (`-m`) se conserva: va en lo que sigue al «codex exec» del comando.
    const resto = b.replace(/^codex\s+exec\b/, '').trim()
    return llenarOrden(o.retomar, { base: b, cwd, sesion, resto, permisos: segunSistema(o.permisosRetomar) })
  },
  leer(linea) {
    const ev = json(linea)
    if (!ev) return linea.trim() ? [{ t: 'linea', texto: corto(linea) }] : []
    const tipo = String(ev.type ?? '')
    const item = (ev.item ?? {}) as Record<string, unknown>
    const deItem = String(item.type ?? item.item_type ?? '')
    if (tipo === 'thread.started' && typeof ev.thread_id === 'string') return [{ t: 'sesion', id: ev.thread_id }]
    if (tipo === 'turn.completed') return [{ t: 'fin', ok: true }]
    if (tipo === 'turn.failed') {
      const e = (ev.error ?? {}) as Record<string, unknown>
      return [{ t: 'fin', ok: false, error: String(e.message ?? 'Codex no pudo terminar el turno.') }]
    }
    if (tipo === 'error') return [{ t: 'linea', texto: `Aviso de Codex: ${corto(String(ev.message ?? ''))}` }]
    if (tipo === 'item.started' && deItem === 'command_execution') return [{ t: 'linea', texto: `Bash: ${corto(String(item.command ?? ''))}` }]
    // Una herramienta de un MCP (las de Obsicut en el chat del editor): «mcp__obsicut__ver_cuadro: …», como Claude.
    if (tipo === 'item.started' && deItem === 'mcp_tool_call') return [{ t: 'linea', texto: `mcp__${String(item.server ?? '')}__${String(item.tool ?? '')}: ` }]
    if (tipo === 'item.started' && deItem === 'web_search') return [{ t: 'linea', texto: `WebSearch: ${corto(String(item.query ?? ''))}` }]
    if (tipo === 'item.completed') {
      if (deItem === 'agent_message' && typeof item.text === 'string') {
        return [
          { t: 'respuesta', texto: item.text },
          { t: 'dicho', texto: item.text },
          { t: 'linea', texto: corto(item.text, 200) }
        ]
      }
      if (deItem === 'file_change') {
        const cambios = Array.isArray(item.changes) ? (item.changes as { path?: unknown }[]).map((c) => basename(String(c.path ?? ''))).filter(Boolean) : []
        return [{ t: 'linea', texto: `Edit: ${corto(cambios.join(', ') || 'archivos')}` }]
      }
      if (deItem === 'reasoning' && typeof item.text === 'string') return [{ t: 'linea', texto: corto(item.text) }]
    }
    return []
  }
}

// ---------------------------------------------------------------------------
// OpenCode: `run --format json` (eventos JSON) y `-s <id>` para seguir la sesión. Grabado de
// OpenCode 1.19: step_start, tool_use (part.tool + part.state.input), text (part.text) y
// step_finish (part.reason: "tool-calls" entre pasos, "stop" al terminar el turno).
// ---------------------------------------------------------------------------

const OPENCODE: Adaptador = {
  conSesion: true,
  stderrEsAvance: false,
  orden(base, cwd, sesion) {
    const o = recetaDe('opencode').orden
    return llenarOrden(sesion && o.retomar ? o.retomar : o.nueva, { base, cwd, sesion })
  },
  leer(linea) {
    const ev = json(linea)
    if (!ev) return linea.trim() ? [{ t: 'linea', texto: corto(linea.replace(/\x1b\[[0-9;]*m/g, ''), 200) }] : []
    const fuera: EventoAgente[] = []
    if (typeof ev.sessionID === 'string' && ev.sessionID) fuera.push({ t: 'sesion', id: ev.sessionID })
    const parte = (ev.part ?? {}) as Record<string, unknown>
    if (ev.type === 'tool_use') {
      const e = ((parte.state as { input?: unknown } | undefined)?.input ?? {}) as Record<string, unknown>
      const detalle =
        typeof e.description === 'string'
          ? e.description
          : typeof e.command === 'string'
            ? e.command
            : typeof e.filePath === 'string'
              ? basename(e.filePath)
              : typeof e.pattern === 'string'
                ? e.pattern
                : ''
      const herramienta = String(parte.tool ?? 'herramienta')
      fuera.push({ t: 'linea', texto: `${herramienta.charAt(0).toUpperCase()}${herramienta.slice(1)}: ${corto(detalle)}` })
    } else if (ev.type === 'text' && typeof parte.text === 'string' && parte.text.trim()) {
      fuera.push({ t: 'respuesta', texto: parte.text }, { t: 'dicho', texto: parte.text }, { t: 'linea', texto: corto(parte.text, 200) })
    } else if (ev.type === 'step_finish' && parte.reason === 'stop') {
      fuera.push({ t: 'fin', ok: true })
    } else if (ev.type === 'error') {
      const e = (ev.error ?? {}) as Record<string, unknown>
      const mensaje = (e.data as { message?: unknown } | undefined)?.message ?? e.message ?? e.name ?? 'OpenCode no pudo terminar el turno.'
      fuera.push({ t: 'fin', ok: false, error: String(mensaje) })
    }
    return fuera
  }
}

// ---------------------------------------------------------------------------
// Los demás (Kimi, Gemini CLI): texto. Sin sesión ni evento final: el turno acaba
// cuando sale el proceso o cuando ya dejó su entrega y se calló.
// ---------------------------------------------------------------------------

const texto = (agente: AgenteId): Adaptador => ({
  conSesion: false,
  stderrEsAvance: true,
  orden: (base, cwd) => llenarOrden(recetaDe(agente).orden.nueva, { base: sinQuitados(agente, base), cwd, permisos: segunSistema(recetaDe(agente).orden.permisos) }),
  leer(linea) {
    const ev = json(linea)
    // Algunos agentes imprimen JSON aunque no se les pida: el de Claude se entiende igual.
    if (ev && ev.type === 'result' && typeof ev.result === 'string') return [{ t: 'fin', ok: ev.is_error !== true, respuesta: ev.result }]
    const t = linea.replace(/\x1b\[[0-9;]*m/g, '')
    return t.trim() ? [{ t: 'respuesta', texto: `${t}\n` }, { t: 'linea', texto: corto(t, 200) }] : [{ t: 'respuesta', texto: '\n' }]
  }
})

// Kimi Code 2.x ya no deja combinar `-p` con `--auto` ni con `--yolo` («Cannot combine --prompt with --auto»): con
// `-p` trabaja solo, sin preguntar. Se quita el que traiga la orden de Ajustes (las de versiones anteriores lo llevaban).
const KIMI = texto('kimi')
// `-p` lleva valor: sin él, el siguiente flag (`-m`, `--yolo`) se toma como el prompt. El
// pedido llega por stdin y `-p` se le suma al final (así lo documenta `gemini --help`).
// `--skip-trust`: en una carpeta nueva, Gemini no la trata como «no confiable» (que le quita herramientas).
const GEMINI = texto('gemini')
// Muse Code (`muse exec`): imprime su respuesta en texto. También tiene `--json` y `--session-id`, pero Meta no documenta
// los nombres de sus eventos: cuando se graben de verdad, aquí va su adaptador con sesión.
const MUSE = texto('muse')

export const ADAPTADORES: Record<string, Adaptador> = { claude: CLAUDE, codex: CODEX, kimi: KIMI, opencode: OPENCODE, gemini: GEMINI, muse: MUSE }
