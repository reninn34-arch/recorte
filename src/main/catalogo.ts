import { spawn } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { app } from 'electron'
import { ID_SEGURO, type AgenteId, type ModeloAgente } from '../shared/creacion'
import { alActualizarCatalogoAntigravity } from './antigravity'
import { pathAmpliado, resolverBinario } from './binarios'
import { matarArbol } from './ia'
import { recetaDe } from './recetas'

/**
 * Los modelos de cada agente con sus esfuerzos, tal como los dice el propio agente (así,
 * cuando sale un modelo nuevo, aparece solo):
 * - Claude Code: la petición de control «initialize» por stream-json devuelve sus modelos con
 *   `supportedEffortLevels`. No manda nada al modelo ni gasta.
 * - OpenCode: `opencode models --verbose`, con el precio (0 = gratis) y sus variantes.
 * - Antigravity: las opciones de una sesión ACP (antigravity.ts).
 * - Codex: su propia lista (`~/.codex/models_cache.json`, la que baja Codex), con los niveles.
 * - Kimi: los de tu cuenta que Kimi Code guarda en su `config.toml`.
 * - Gemini CLI: los nombres que trae el paquete instalado (si no se encuentra, los conocidos).
 * Cuando la lista de un agente cambia, se avisa a la interfaz (alCambiarCatalogo), y una
 * elección con un modelo que ya no está vuelve al modelo de siempre (eleccionVigente).
 * Lo recordado se da al instante y, si tiene más de una hora, se vuelve a preguntar de fondo:
 * así un modelo nuevo aparece sin esperar un día. «forzar» pregunta ya.
 */

const UN_DIA = 24 * 60 * 60_000
const ruta = () => join(app.getPath('userData'), 'catalogo-modelos.json')
type Guardado = Partial<Record<AgenteId, { fecha: number; modelos: ModeloAgente[] }>>

// Lo guardado vive en memoria: cada lectura-cambio-escritura es síncrona (no se pierden cambios entre agentes) y el archivo
// se escribe aparte, en orden, sin congelar la ventana.
let memoria: Guardado | null = null
function leer(): Guardado {
  if (memoria) return memoria
  try {
    memoria = existsSync(ruta()) ? (JSON.parse(readFileSync(ruta(), 'utf8')) as Guardado) : {}
  } catch {
    memoria = {}
  }
  return memoria
}
let escribiendo: Promise<void> = Promise.resolve()
function guardarCache(): void {
  // Solo es una caché: si no se puede escribir, se vuelve a preguntar.
  escribiendo = escribiendo.then(() => writeFile(ruta(), JSON.stringify(memoria ?? {}))).catch(() => {})
}

/** Los conocidos de los agentes que no saben listarlos (los flags de modelos.ts). */
const FIJOS = (id: AgenteId): ModeloAgente[] | undefined => recetaDe(id).modelosRespaldo

/** Corre un programa y devuelve su salida (o null si falla o tarda demasiado). */
function salidaDe(orden: string, entrada: string | null, limite: number, hasta?: (s: string) => boolean): Promise<string | null> {
  return new Promise((resolver) => {
    let salida = ''
    let hecho = false
    const hijo = spawn(orden, { shell: true, windowsHide: true, env: { ...process.env, PATH: pathAmpliado() } })
    const fin = (v: string | null) => {
      if (hecho) return
      hecho = true
      clearTimeout(reloj)
      // Con shell, el hijo es la consola: se cierra el árbol entero para no dejar el agente abierto.
      if (hijo.exitCode === null) matarArbol(hijo)
      resolver(v)
    }
    const reloj = setTimeout(() => fin(hasta ? null : salida || null), limite)
    hijo.stdout.on('data', (b: Buffer) => {
      salida += b.toString('utf8')
      if (hasta?.(salida)) fin(salida)
    })
    hijo.on('error', () => fin(null))
    hijo.on('close', (codigo) => fin(codigo === 0 || hasta ? salida || null : null))
    if (entrada !== null) hijo.stdin.write(entrada)
  })
}

/** Lo que dice cada familia de Claude, en español (su descripción viene en inglés). */
const FAMILIAS_CLAUDE: Record<string, string> = {
  fable: 'El más capaz: lo más difícil y largo',
  opus: 'Completo para el día a día y lo complejo',
  sonnet: 'Rápido y eficiente para lo de siempre',
  haiku: 'El más rápido, para lo sencillo'
}

/** «Opus 5.5» → ['opus', 5.5]: la familia y la versión, para saber cuál es la más nueva. */
function familiaYVersion(nombre: string): [string, number] {
  const m = /^([A-Za-z-]+?)[\s-]*(\d+(?:\.\d+)?)/.exec(nombre.trim())
  return m ? [m[1].toLowerCase().replace(/^gpt-?/, 'gpt-'), Number(m[2])] : [nombre.toLowerCase(), 0]
}

/** Marca como «anterior» lo que no es la versión más nueva de su familia. */
function marcarAnteriores(modelos: ModeloAgente[], familiaDe: (m: ModeloAgente) => [string, number] = (m) => familiaYVersion(m.nombre)): ModeloAgente[] {
  const mejor = new Map<string, number>()
  for (const m of modelos) {
    const [f, v] = familiaDe(m)
    mejor.set(f, Math.max(mejor.get(f) ?? 0, v))
  }
  return modelos.map((m) => {
    const [f, v] = familiaDe(m)
    return v < (mejor.get(f) ?? 0) ? { ...m, anterior: true } : m
  })
}

async function modelosClaude(): Promise<ModeloAgente[]> {
  if (!resolverBinario('claude')) return []
  const pedido = JSON.stringify({ type: 'control_request', request_id: 'catalogo', request: { subtype: 'initialize' } }) + '\n'
  // Se espera a la línea entera de la respuesta (puede llegar en varios trozos).
  const salida = await salidaDe('claude -p --strict-mcp-config --input-format stream-json --output-format stream-json --verbose', pedido, 45_000, (s) =>
    /"control_response"[^\n]*\n/.test(s)
  )
  if (!salida) return []
  for (const linea of salida.split(/\r?\n/)) {
    if (!linea.includes('"control_response"')) continue
    try {
      const m = JSON.parse(linea) as { response?: { response?: { models?: Record<string, unknown>[] } } }
      const lista = m.response?.response?.models ?? []
      // «default» dice cuál recomienda Claude (a qué modelo apunta).
      const recomendado = String(lista.find((x) => x.value === 'default')?.resolvedModel ?? '')
      const vistos = new Set<string>()
      const modelos: ModeloAgente[] = []
      for (const x of lista) {
        const id = typeof x.value === 'string' ? x.value : ''
        // «default» es un atajo a otro de la lista; los alias (opus, sonnet…) siguen a la última versión.
        if (!id || id === 'default' || !ID_SEGURO.test(id) || vistos.has(String(x.resolvedModel ?? id))) continue
        vistos.add(String(x.resolvedModel ?? id))
        const esfuerzos = Array.isArray(x.supportedEffortLevels) ? x.supportedEffortLevels.filter((e): e is string => typeof e === 'string' && ID_SEGURO.test(e)) : []
        const nombre = typeof x.displayName === 'string' ? x.displayName : id
        const descripcion = FAMILIAS_CLAUDE[familiaYVersion(nombre)[0]]
        modelos.push({
          id,
          nombre,
          esfuerzos,
          esfuerzoDefecto: esfuerzos.includes('high') ? 'high' : esfuerzos[0],
          ...(descripcion ? { descripcion } : {}),
          ...(recomendado && String(x.resolvedModel ?? id) === recomendado ? { recomendado: true } : {})
        })
      }
      // La más nueva de cada familia arriba; las anteriores, al final.
      return marcarAnteriores(modelos).sort((a, b) => Number(Boolean(a.anterior)) - Number(Boolean(b.anterior)))
    } catch {
      return []
    }
  }
  return []
}

/** Muse Code: `muse exec --list-models`, un id por línea («muse-spark-1.3»). */
export function deListaMuse(salida: string): ModeloAgente[] {
  const ids = [...new Set(salida.split(/\r?\n/).map((l) => l.trim()))].filter((l) => /^muse[\w.-]*$/i.test(l) && ID_SEGURO.test(l))
  // Los de imagen, video y voz no conversan.
  const modelos = ids
    .filter((id) => !/image|video|voice|transcribe/i.test(id))
    .map((id) => ({
      id,
      nombre: id.split('-').map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join(' '),
      esfuerzos: ['low', 'medium', 'high', 'xhigh', 'max'],
      esfuerzoDefecto: 'high'
    }))
  return marcarAnteriores(modelos, (m) => {
    const x = /^(.*?)[ -](\d+(?:\.\d+)?)(.*)$/.exec(m.nombre)
    return x ? [`${x[1]}${x[3]}`.toLowerCase(), Number(x[2])] : [m.nombre.toLowerCase(), 0]
  })
}
async function modelosMuse(): Promise<ModeloAgente[]> {
  if (!resolverBinario('muse')) return []
  const salida = await salidaDe('muse exec --list-models', null, 60_000)
  return salida ? deListaMuse(salida) : []
}

async function modelosOpenCode(): Promise<ModeloAgente[]> {
  if (!resolverBinario('opencode')) return []
  const salida = await salidaDe('opencode models --verbose', null, 60_000)
  if (!salida) return []
  // Cada modelo es una línea «proveedor/modelo» seguida de su JSON.
  const modelos: ModeloAgente[] = []
  const partes = salida.split(/\r?\n(?=[\w.-]+\/[\w.:-]+\r?\n\{)/)
  for (const parte of partes) {
    const salto = parte.indexOf('\n')
    const id = parte.slice(0, salto).trim()
    if (!ID_SEGURO.test(id)) continue
    try {
      const d = JSON.parse(parte.slice(salto + 1)) as { name?: string; status?: string; cost?: { input?: number; output?: number }; variants?: Record<string, unknown> }
      if (d.status && d.status !== 'active') continue
      const gratis = d.cost?.input === 0 && d.cost?.output === 0
      const esfuerzos = Object.keys(d.variants ?? {}).filter((e) => ID_SEGURO.test(e))
      modelos.push({ id, nombre: d.name ?? id, esfuerzos, gratis })
    } catch {
      // Una entrada que no se entiende se salta.
    }
  }
  // Los gratis primero: es lo que OpenCode usa sin saldo.
  return modelos.sort((a, b) => Number(Boolean(b.gratis)) - Number(Boolean(a.gratis)))
}

/** Lo que dice cada modelo de Codex, en español (su descripción viene en inglés). */
const DESCRIPCION_CODEX: [RegExp, string][] = [
  [/fast and affordable model for easier/i, 'Rápido y económico, para lo sencillo'],
  [/fast and affordable agentic coding/i, 'Rápido y económico para programar'],
  [/balanced/i, 'Equilibrado'],
  [/fast and efficient/i, 'Rápido y eficiente'],
  [/most capable|frontier|hardest/i, 'El más capaz']
]

/**
 * Los modelos de Codex: los que Codex ofrece en su selector (`visibility: list`), con sus
 * niveles de razonamiento. Los baja Codex mismo; Obsicut solo los lee (no gasta nada).
 */
function modelosCodex(): ModeloAgente[] {
  try {
    return deCatalogoCodex(readFileSync(join(process.env.CODEX_HOME ?? join(homedir(), '.codex'), 'models_cache.json'), 'utf8'))
  } catch {
    return []
  }
}

/** Los modelos de la lista de Codex (su caché o lo que dice `codex debug models`, con la misma forma). */
export function deCatalogoCodex(texto: string): ModeloAgente[] {
  try {
    const d = JSON.parse(texto) as { models?: Record<string, unknown>[] }
    const modelos: ModeloAgente[] = []
    for (const x of d.models ?? []) {
      const id = typeof x.slug === 'string' ? x.slug : ''
      if (!id || x.visibility !== 'list' || !ID_SEGURO.test(id)) continue
      const niveles = Array.isArray(x.supported_reasoning_levels) ? x.supported_reasoning_levels : []
      const esfuerzos = niveles.map((n) => String((n as { effort?: unknown }).effort ?? '')).filter((e) => ID_SEGURO.test(e))
      const ingles = typeof x.description === 'string' ? x.description : ''
      const descripcion = DESCRIPCION_CODEX.find(([re]) => re.test(ingles))?.[1]
      modelos.push({
        id,
        nombre: typeof x.display_name === 'string' ? x.display_name : id,
        esfuerzos,
        ...(typeof x.default_reasoning_level === 'string' && esfuerzos.includes(x.default_reasoning_level) ? { esfuerzoDefecto: x.default_reasoning_level } : {}),
        ...(descripcion ? { descripcion } : {}),
        ...(/^older/i.test(ingles) ? { anterior: true } : {})
      })
    }
    return modelos
  } catch {
    return []
  }
}

/**
 * Los modelos de Kimi: los que Kimi Code bajó de tu cuenta a su `config.toml` (`[models."…"]`,
 * con su `display_name`). Kimi los pone al día solo; Obsicut solo los lee.
 */
function modelosKimi(): ModeloAgente[] {
  const dirs = [process.env.KIMI_SHARE_DIR, join(homedir(), '.kimi-code'), join(homedir(), '.kimi')].filter((d): d is string => !!d)
  for (const dir of dirs) {
    let texto: string
    try {
      texto = readFileSync(join(dir, 'config.toml'), 'utf8')
    } catch {
      continue
    }
    const defecto = /^\s*default_model\s*=\s*"([^"]+)"/m.exec(texto)?.[1]
    const modelos: ModeloAgente[] = []
    // Cada sección [models."id"] hasta la siguiente sección.
    const re = /^\[models\."([^"]+)"\]\s*$([\s\S]*?)(?=^\[|(?![\s\S]))/gm
    for (let m = re.exec(texto); m; m = re.exec(texto)) {
      const id = m[1]
      if (!ID_SEGURO.test(id)) continue
      const nombre = /^\s*display_name\s*=\s*"([^"]+)"/m.exec(m[2])?.[1] ?? id.split('/').pop() ?? id
      modelos.push({ id, nombre, esfuerzos: [], ...(id === defecto ? { recomendado: true } : {}) })
    }
    // Todos a la vista (sus nombres no siguen una versión clara); el que Kimi usa por defecto, primero.
    if (modelos.length) return modelos.sort((a, b) => Number(Boolean(b.recomendado)) - Number(Boolean(a.recomendado)))
  }
  return FIJOS('kimi') ?? []
}

/** La carpeta del paquete de Gemini CLI, se haya instalado como se haya instalado (por Obsicut, global, en Mac o Windows). */
function raizGemini(): string | null {
  const bin = resolverBinario('gemini')
  if (!bin) return null
  const candidatos: string[] = []
  try {
    // En Mac y Linux el programa es un enlace al paquete: se sube desde el archivo real.
    let d = dirname(realpathSync(bin))
    for (let i = 0; i < 6; i++, d = dirname(d)) candidatos.push(d)
  } catch {
    // Sin enlace: quedan los sitios de siempre.
  }
  candidatos.push(
    join(bin, '..', '..', '@google', 'gemini-cli'), // instalado por Obsicut (node_modules/.bin)
    join(bin, '..', 'node_modules', '@google', 'gemini-cli'), // npm global en Windows
    join(bin, '..', '..', 'lib', 'node_modules', '@google', 'gemini-cli') // npm global en Mac y Linux
  )
  return (
    candidatos.find((d) => {
      try {
        return (JSON.parse(readFileSync(join(d, 'package.json'), 'utf8')) as { name?: string }).name === '@google/gemini-cli'
      } catch {
        return false
      }
    }) ?? null
  )
}

/**
 * Los modelos de Gemini CLI: los que el paquete instalado declara en sus constantes (`DEFAULT_GEMINI_MODEL`,
 * `LATEST_GEMINI_FLASH_MODEL`, `PREVIEW_GEMINI_MODEL`…), así un Gemini nuevo trae su lista. Si no se encuentran, los
 * conocidos.
 */
let geminiRecordado: { cuando: number; modelos: ModeloAgente[] } | null = null
function modelosGemini(forzar = false): ModeloAgente[] {
  // Leer y analizar todo el paquete de Gemini tarda cientos de milisegundos y congela la app: se hace una vez cada 5 minutos
  // (o ya, si el usuario pide volver a preguntar).
  if (!forzar && geminiRecordado && Date.now() - geminiRecordado.cuando < 5 * 60_000) return geminiRecordado.modelos
  const modelos = leerModelosGemini()
  geminiRecordado = { cuando: Date.now(), modelos }
  return modelos
}
function leerModelosGemini(): ModeloAgente[] {
  const raiz = raizGemini()
  if (!raiz) return FIJOS('gemini') ?? []
  const textos: string[] = []
  const viejo = join(raiz, 'node_modules', '@google', 'gemini-cli-core', 'dist', 'src', 'config', 'models.js')
  try {
    textos.push(readFileSync(viejo, 'utf8'))
  } catch {
    // Las versiones nuevas vienen empaquetadas en bundle/.
  }
  try {
    for (const f of readdirSync(join(raiz, 'bundle'))) if (f.endsWith('.js')) textos.push(readFileSync(join(raiz, 'bundle', f), 'utf8'))
  } catch {
    // Sin bundle: lo de arriba.
  }
  const ids = new Set<string>()
  // Primero la lista que el propio programa enseña en su `/model` (los de `modelDefinitions` con `isVisible: true`): así no salen
  // los que solo quedan como constantes por compatibilidad.
  for (const t of textos) {
    for (const m of t.matchAll(/["'](gemini-\d[\w.-]*)["']\s*:\s*\{\s*tier:\s*["'][\w-]+["'],\s*(?:family:\s*["'][\w.-]+["'],\s*)?isPreview:\s*(?:true|false),\s*isVisible:\s*true/g)) {
      const id = m[1]
      if (/embedding|customtools/.test(id) || !ID_SEGURO.test(id)) continue
      ids.add(id)
    }
  }
  if (!ids.size) {
    for (const t of textos) {
      for (const m of t.matchAll(/\b[A-Z0-9_]*GEMINI[A-Z0-9_]*MODEL[A-Z0-9_]*\s*=\s*["'](gemini-\d[\w.-]*)["']/g)) {
        const id = m[1]
        if (/embedding|customtools/.test(id) || !ID_SEGURO.test(id)) continue
        ids.add(id)
      }
    }
  }
  if (!ids.size) return FIJOS('gemini') ?? []
  const nombre = (id: string) =>
    id
      .replace(/^gemini-/, 'Gemini ')
      .replace(/-flash-lite/, ' Flash-Lite')
      .replace(/-flash/, ' Flash')
      .replace(/-pro/, ' Pro')
      .replace(/-preview.*/, ' (preview)')
  const familia = (id: string) => (/-pro/.test(id) ? 0 : /-lite/.test(id) ? 2 : 1)
  const version = (id: string) => Number(/gemini-(\d+(?:\.\d+)?)/.exec(id)?.[1] ?? 0)
  const modelos = [...ids].map((id) => ({ id, nombre: nombre(id), esfuerzos: [] as string[] }))
  // Por familia (Pro, Flash, Flash-Lite) y, dentro, la versión más nueva primero. Anterior: una versión vieja de su familia.
  modelos.sort((a, b) => familia(a.id) - familia(b.id) || version(b.id) - version(a.id))
  const mayor = new Map<number, number>()
  for (const m of modelos) mayor.set(familia(m.id), Math.max(mayor.get(familia(m.id)) ?? 0, version(m.id)))
  return modelos.map((m) => (version(m.id) < (mayor.get(familia(m.id)) ?? 0) ? { ...m, anterior: true } : m))
}

const enCurso = new Map<AgenteId, Promise<ModeloAgente[]>>()

/** Lo último que se le dijo a la interfaz de cada agente, para avisar solo cuando cambia. */
const avisado = new Map<AgenteId, string>()
let alCambiar: ((id: AgenteId, modelos: ModeloAgente[]) => void) | null = null
/** Avisa cuando la lista de modelos de un agente cambia (un modelo nuevo o uno que ya no está). */
export function alCambiarCatalogo(cb: (id: AgenteId, modelos: ModeloAgente[]) => void): void {
  alCambiar = cb
}

alActualizarCatalogoAntigravity((modelos) => {
  if (!modelos.length) return
  const todo = leer()
  todo.antigravity = { fecha: Date.now(), modelos }
  guardarCache()
  anotar('antigravity', modelos)
})
function anotar(id: AgenteId, modelos: ModeloAgente[]): ModeloAgente[] {
  if (!modelos.length) return modelos
  const huella = JSON.stringify(modelos)
  const antes = avisado.get(id)
  avisado.set(id, huella)
  if (antes !== undefined && antes !== huella) alCambiar?.(id, modelos)
  return modelos
}

/** Lo que ya se sabe de un agente, sin preguntarle nada (para revisar una elección al instante). */
export function catalogoRecordado(id: AgenteId, forzar = false): ModeloAgente[] {
  if (id === 'kimi') return modelosKimi()
  if (id === 'gemini') return modelosGemini(forzar)
  if (id === 'codex') return modelosCodex()
  return leer()[id]?.modelos ?? []
}

/** Quita de una elección el modelo (o el esfuerzo) que el agente ya no tiene: así no falla. */
export function eleccionVigente<T extends { agente: AgenteId; modelo?: string; esfuerzo?: string }>(e: T): T {
  if (!e.modelo) return e
  const lista = catalogoRecordado(e.agente)
  if (!lista.length) return e
  const m = lista.find((x) => x.id === e.modelo)
  if (!m) {
    const { modelo: _m, esfuerzo: _e, ...resto } = e
    return resto as T
  }
  if (e.esfuerzo && !m.esfuerzos.includes(e.esfuerzo)) {
    const { esfuerzo: _e, ...resto } = e
    return resto as T
  }
  return e
}

export async function catalogoAgente(id: AgenteId, forzar = false): Promise<ModeloAgente[]> {
  // Kimi, Gemini CLI y Codex guardan su lista al día en archivos locales: se leen cada vez.
  if (id === 'kimi' || id === 'gemini') return anotar(id, catalogoRecordado(id, forzar))
  if (id === 'codex') {
    // Codex guarda su lista al usarse por primera vez; antes de eso (una instalación nueva) se le pide con
    // `codex debug models`, que la da sin mandar nada al modelo.
    const guardados = modelosCodex()
    if (guardados.length) return anotar(id, guardados)
    const codex = resolverBinario('codex')
    const salida = codex ? await salidaDe(`"${codex}" debug models`, null, 30_000) : null
    return anotar(id, salida ? deCatalogoCodex(salida) : [])
  }
  const guardado = leer()[id]
  if (!forzar && guardado?.modelos.length) {
    // Lo recordado al instante; si es de hace más de un día, se pregunta de fondo para la próxima.
    if (Date.now() - guardado.fecha > UN_DIA && !enCurso.has(id)) void catalogoAgente(id, true).catch(() => [])
    if (!avisado.has(id)) avisado.set(id, JSON.stringify(guardado.modelos))
    return guardado.modelos
  }
  const ya = enCurso.get(id)
  if (ya) return ya
  const pedido = (async () => {
    let modelos: ModeloAgente[] = []
    if (id === 'claude') modelos = await modelosClaude()
    else if (id === 'opencode') modelos = await modelosOpenCode()
    else if (id === 'muse') modelos = await modelosMuse()
    else if (id === 'antigravity') modelos = await (await import('./antigravity')).catalogoAntigravity(forzar).catch(() => [])
    if (modelos.length) {
      const todo = leer()
      todo[id] = { fecha: Date.now(), modelos }
      guardarCache()
      if (!avisado.has(id) && guardado?.modelos.length) avisado.set(id, JSON.stringify(guardado.modelos))
      return anotar(id, modelos)
    }
    // Si no se pudo preguntar, lo último que se supo.
    return guardado?.modelos ?? []
  })().finally(() => enCurso.delete(id))
  enCurso.set(id, pedido)
  return pedido
}
