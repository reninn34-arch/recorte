import { spawn, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { app, shell } from 'electron'
import { pathAmpliado } from './binarios'
import type { ModeloAgente } from '../shared/creacion'
import { matarArbol, Parado } from './ia'
import { SIN_AVANCE, ultimoArchivo } from './turnoagente'

/**
 * Antigravity, el agente de Google, con la cuenta de Google del usuario.
 *
 * Google publica un servidor ACP (Agent Client Protocol: JSON-RPC 2.0, un mensaje
 * por línea, por stdin/stdout). Recorte lo descarga de dl.google.com con su huella
 * sha256, lo instala en su propia carpeta y habla con él:
 *   initialize → authenticate (oauth-personal) → session/new → session/prompt.
 * Al autenticar, el servidor abre él mismo el navegador con la página de Google y
 * espera; si no se abre, Recorte captura el enlace que imprime y lo abre.
 *
 * La sesión de Google vive en `<userData>/antigravity` (GEMINI_HOME), sin tocar
 * el Antigravity o el Gemini CLI que el usuario tenga instalados.
 */

const VERSION = '1.4.1'
/** Los zips que publica Google, con su huella para no correr otra cosa. */
const ZIPS: Record<string, { url: string; sha256: string }> = {
  'win32-x64': { url: `windows/agy-acp-server-${VERSION}-windows-x86_64.zip`, sha256: '5f5b7d0328df17c128b2be338d4567b0d24e56ace8196e88794fec37d1372554' },
  'win32-arm64': { url: `windows/agy-acp-server-${VERSION}-windows-arm64.zip`, sha256: '24c52bbc12aae20f55eb53d373669412d95a9c44fd59be4ea4e355918b91fbf7' },
  'darwin-arm64': { url: `macos/agy-acp-server-${VERSION}-darwin-arm64.zip`, sha256: 'f9bdd68291ae78c38d2141e63bc86b84e6cc7b9f60f71652c68435a7943deb17' },
  'darwin-x64': { url: `macos/agy-acp-server-${VERSION}-darwin-x86_64.zip`, sha256: '27e31f096874704f14167b07ef9e84cc77134615ee41d024f7b1c957add85307' },
  'linux-x64': { url: `linux/agy-acp-server-${VERSION}-linux-x86_64.zip`, sha256: '2e37012ceb2a5c7fc7309b6e6596234fb637ee3c62a5199f65d4cbe777871384' },
  'linux-arm64': { url: `linux/agy-acp-server-${VERSION}-linux-arm64.zip`, sha256: '609336a1c97545487e3ddd55dbd153dc0f40f4e6534486cc1c5f4c0ebb85c2da' }
}

const carpeta = () => join(app.getPath('userData'), 'agentes', 'antigravity')
const datos = () => join(app.getPath('userData'), 'antigravity')
const rutaToken = () => join(datos(), 'antigravity-acp', 'acp_token.json')
export const rutaTokenAntigravity = rutaToken

export function exeAntigravity(): string | null {
  const exe = join(carpeta(), process.platform === 'win32' ? 'agy_acp_server.exe' : 'agy_acp_server.par')
  return existsSync(exe) ? exe : null
}

export const conectadoAntigravity = () => existsSync(rutaToken())

/** Descarga el servidor ACP de Google y lo deja listo (unos 230 MB). */
export async function instalarAntigravity(): Promise<void> {
  const clave = `${process.platform}-${process.arch}`
  const zip = ZIPS[clave]
  if (!zip) throw new Error(`Antigravity no tiene programa para esta computadora (${clave}).`)
  const res = await fetch(`https://dl.google.com/agy-extensions/releases/${zip.url}`)
  if (!res.ok) throw new Error(`Google respondió ${res.status} al pedir Antigravity.`)
  const bytes = Buffer.from(await res.arrayBuffer())
  if (createHash('sha256').update(bytes).digest('hex') !== zip.sha256) {
    throw new Error('El archivo descargado no es el que publica Google. Vuelve a intentarlo.')
  }
  const destino = carpeta()
  rmSync(destino, { recursive: true, force: true })
  mkdirSync(destino, { recursive: true })
  const archivo = join(destino, 'antigravity.zip')
  writeFileSync(archivo, bytes)
  try {
    // En Windows, su tar (abre zips); en Mac, ditto (el del sistema, conserva los permisos); en Linux, unzip.
    const comando =
      process.platform === 'linux'
        ? `unzip -o -q "${archivo}" -d "${destino}"`
        : process.platform === 'darwin'
          ? `/usr/bin/ditto -x -k "${archivo}" "${destino}"`
          : `"${join(process.env.SystemRoot ?? '', 'System32', 'tar.exe')}" -xf "${archivo}" -C "${destino}"`
    await new Promise<void>((resolver, rechazar) => {
      const hijo = spawn(comando, { shell: true, windowsHide: true })
      hijo.on('error', rechazar)
      hijo.on('close', (c) => (c === 0 ? resolver() : rechazar(new Error(`No pude descomprimir Antigravity (código ${c}).`))))
    })
  } finally {
    rmSync(archivo, { force: true })
  }
  if (!exeAntigravity()) throw new Error('Antigravity se descargó pero no encontré su programa.')
  // Fuera de Windows, sus programas tienen que poder ejecutarse.
  if (process.platform !== 'win32') {
    for (const f of ['agy_acp_server.par', 'localharness_external']) {
      const ruta = join(destino, f)
      if (existsSync(ruta)) chmodSync(ruta, 0o755)
    }
  }
}

/** Las variables de Google del entorno mandarían sobre la cuenta del usuario: fuera. */
const FUERA = /^(GEMINI_API_KEY|GOOGLE_API_KEY|GOOGLE_APPLICATION_CREDENTIALS|GOOGLE_CLOUD_.*|GOOGLE_GENAI_USE_VERTEXAI|GCLOUD_PROJECT|CLOUDSDK_CORE_PROJECT|AGY_ACP_.*|GEMINI_HOME|ELECTRON_RUN_AS_NODE)$/i

/** Comandos que abren una aplicación de escritorio (el IDE de Antigravity, visores...) en vez de trabajar en segundo plano. */
function abreAplicacion(comando: string, args: string[]): boolean {
  const ABRE = /^(antigravity|agy|code|cursor|windsurf|open|xdg-open|gio|start|explorer|notepad|vlc|mpv|ffplay)(\.(exe|cmd|bat))?$/i
  const nombre = (x: string) => basename(x.replace(/^["']|["']$/g, '')).trim()
  const lineaAbre = (linea: string) =>
    linea.split(/[;&|]+/).some((t) => {
      const primero = t.trim().split(/\s+/)[0] ?? ''
      return primero !== '' && ABRE.test(nombre(primero))
    })
  if (ABRE.test(nombre(comando))) return true
  // Un intérprete que recibe la orden como argumento (sh -c "open x", cmd /c start x, powershell -Command ...).
  if (/^(sh|bash|zsh|cmd|powershell|pwsh)(\.exe)?$/i.test(nombre(comando))) {
    return args.some((a) => lineaAbre(a.replace(/^start\s/i, 'start ')))
  }
  // Comando compuesto en una sola línea: mirar el primer programa y los que van tras ; & |.
  return !args.length && lineaAbre(comando)
}

/** Falta el programa que ya se usaba (una actualización lo cambió por otro): con la sesión de antes, se vuelve a bajar solo. */
export const reparableAntigravity = () => !exeAntigravity() && conectadoAntigravity() && existsSync(carpeta())

let reparando: Promise<void> | null = null
async function repararSiFalta(): Promise<void> {
  if (!reparableAntigravity()) return
  reparando ??= instalarAntigravity()
    .then(() => {
      // Los nombres de modelos que guardó el otro programa no sirven para este.
      catalogo = null
      rmSync(rutaCatalogo(), { force: true })
    })
    .finally(() => (reparando = null))
  await reparando
}

function lanzar(): ChildProcess {
  const exe = exeAntigravity()
  if (!exe) throw new Error('Antigravity aún no está descargado.')
  const ajustes = join(datos(), 'antigravity-acp', 'settings.json')
  if (!existsSync(ajustes)) {
    mkdirSync(join(datos(), 'antigravity-acp'), { recursive: true })
    writeFileSync(ajustes, JSON.stringify({ auth: { type: 'oauth-personal' } }, null, 2))
  }
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !FUERA.test(k)))
  Object.assign(env, {
    GEMINI_HOME: datos(),
    AGY_ACP_FORCE_FILE_STORAGE: '1',
    ANTIGRAVITY_HARNESS_PATH: join(carpeta(), process.platform === 'win32' ? 'localharness_external.exe' : 'localharness_external')
  })
  return spawn(exe, [], { cwd: tmpdir(), env, windowsHide: true, stdio: 'pipe' })
}

/**
 * Las «manos» de Antigravity en el modo agente: por ACP, el agente le pide al cliente que lea
 * y escriba archivos y que ejecute comandos (terminal/*). Recorte lo hace SOLO dentro de la
 * carpeta de trabajo de la creación (`raiz`): cualquier ruta fuera se rechaza.
 * Métodos según https://agentclientprotocol.com/protocol/file-system y /terminals.
 */
interface Terminal {
  hijo: ChildProcess
  salida: string
  truncada: boolean
  limite: number
  fin?: { exitCode: number | null; signal: string | null }
  esperas: ((r: { exitCode: number | null; signal: string | null }) => void)[]
}

export class Manos {
  private terminales = new Map<string, Terminal>()
  private siguiente = 0
  private raiz: string
  private onLinea: (t: string) => void

  constructor(raiz: string, onLinea: (t: string) => void) {
    this.raiz = resolve(raiz)
    this.onLinea = onLinea
  }

  /** La ruta, si está dentro de la carpeta de trabajo; si no, error. */
  private dentro(ruta: unknown): string {
    if (typeof ruta !== 'string' || !ruta) throw new Error('Falta la ruta.')
    const r = resolve(this.raiz, ruta)
    const a = process.platform === 'win32' ? r.toLowerCase() : r
    const b = process.platform === 'win32' ? this.raiz.toLowerCase() : this.raiz
    if (a !== b && !a.startsWith(b.endsWith('\\') || b.endsWith('/') ? b : b + (process.platform === 'win32' ? '\\' : '/'))) {
      throw new Error(`Recorte solo deja trabajar dentro de la carpeta del video: ${ruta}`)
    }
    return r
  }

  atiende(metodo: string): boolean {
    return metodo === 'fs/read_text_file' || metodo === 'fs/write_text_file' || metodo.startsWith('terminal/')
  }

  async contestar(metodo: string, p: Record<string, unknown>): Promise<unknown> {
    switch (metodo) {
      case 'fs/read_text_file': {
        const texto = readFileSync(this.dentro(p.path), 'utf8')
        const linea = typeof p.line === 'number' ? Math.max(1, p.line) : 1
        const limite = typeof p.limit === 'number' ? p.limit : undefined
        if (linea === 1 && limite === undefined) return { content: texto }
        const lineas = texto.split('\n')
        return { content: lineas.slice(linea - 1, limite ? linea - 1 + limite : undefined).join('\n') }
      }
      case 'fs/write_text_file': {
        const ruta = this.dentro(p.path)
        mkdirSync(dirname(ruta), { recursive: true })
        writeFileSync(ruta, typeof p.content === 'string' ? p.content : '', 'utf8')
        this.onLinea(`Escribe: ${ruta.slice(this.raiz.length + 1)}`)
        return {}
      }
      case 'terminal/create': {
        const cwd = this.dentro(typeof p.cwd === 'string' && p.cwd ? p.cwd : this.raiz)
        const comando = typeof p.command === 'string' ? p.command : ''
        if (!comando) throw new Error('Falta el comando.')
        const args = Array.isArray(p.args) ? p.args.filter((x): x is string => typeof x === 'string') : []
        if (abreAplicacion(comando, args)) {
          throw new Error('Recorte no deja abrir aplicaciones de escritorio desde aquí. Trabaja con archivos y con ffmpeg/ffprobe, sin abrir ventanas.')
        }
        // Con shell, como en una terminal (deja usar .cmd y comandos compuestos); los
        // argumentos con espacios o símbolos van entre comillas.
        const citar = (x: string) => (/^[\w./:=@%+,-]+$/.test(x) ? x : `"${x.replace(/"/g, '\\"')}"`)
        const linea = [comando, ...args.map(citar)].join(' ')
        const extra = Array.isArray(p.env)
          ? Object.fromEntries(
              (p.env as { name?: unknown; value?: unknown }[])
                .filter((v) => typeof v.name === 'string' && typeof v.value === 'string')
                .map((v) => [v.name as string, v.value as string])
            )
          : {}
        const hijo = spawn(linea, { cwd, shell: true, windowsHide: true, env: { ...process.env, PATH: pathAmpliado(), ...extra } })
        const id = `term_${++this.siguiente}`
        const t: Terminal = { hijo, salida: '', truncada: false, limite: typeof p.outputByteLimit === 'number' ? p.outputByteLimit : 1_000_000, esperas: [] }
        const anadir = (b: Buffer) => {
          t.salida += b.toString('utf8')
          if (Buffer.byteLength(t.salida) > t.limite) {
            t.salida = t.salida.slice(-Math.floor(t.limite / 2))
            t.truncada = true
          }
        }
        hijo.stdout?.on('data', anadir)
        hijo.stderr?.on('data', anadir)
        const cerrar = (exitCode: number | null, signal: string | null) => {
          if (t.fin) return
          t.fin = { exitCode, signal }
          for (const r of t.esperas) r(t.fin)
          t.esperas = []
        }
        hijo.on('error', (e) => {
          anadir(Buffer.from(String(e.message)))
          cerrar(1, null)
        })
        hijo.on('exit', (c, s) => setTimeout(() => cerrar(c, s), 1000))
        hijo.on('close', (c, s) => cerrar(c, s))
        this.terminales.set(id, t)
        this.onLinea(`Terminal: ${linea.slice(0, 160)}`)
        return { terminalId: id }
      }
      case 'terminal/output': {
        const t = this.terminal(p.terminalId)
        return { output: t.salida, truncated: t.truncada, ...(t.fin ? { exitStatus: t.fin } : {}) }
      }
      case 'terminal/wait_for_exit': {
        const t = this.terminal(p.terminalId)
        if (t.fin) return t.fin
        return new Promise((r) => t.esperas.push(r))
      }
      case 'terminal/kill': {
        const t = this.terminal(p.terminalId)
        if (!t.fin) matarArbol(t.hijo)
        return {}
      }
      case 'terminal/release': {
        const t = this.terminal(p.terminalId)
        if (!t.fin) matarArbol(t.hijo)
        this.terminales.delete(String(p.terminalId))
        return {}
      }
      default:
        throw new Error('Recorte no admite esta petición del agente.')
    }
  }

  private terminal(id: unknown): Terminal {
    const t = this.terminales.get(String(id))
    if (!t) throw new Error('Esa terminal no existe.')
    return t
  }

  /** Al cerrar la sesión: nada queda corriendo. */
  cerrarTodo(): void {
    for (const t of this.terminales.values()) if (!t.fin) matarArbol(t.hijo)
    this.terminales.clear()
  }
}

/** JSON-RPC por líneas: lo mínimo para hablar ACP. */
interface EventosRpc {
  alAvisar: (metodo: string, params: Record<string, unknown>) => void
  alTexto: (linea: string) => void
  alCerrar: (error: Error) => void
}

class Rpc {
  private siguiente = 0
  private pendientes = new Map<number, { ok: (v: unknown) => void; mal: (e: Error) => void }>()
  private resto = ''
  private hijo: ChildProcess
  private manos?: Manos
  private eventos: EventosRpc

  constructor(hijo: ChildProcess, eventos: EventosRpc, manos?: Manos) {
    this.hijo = hijo
    this.manos = manos
    this.eventos = eventos
    const proxy: EventosRpc = {
      alAvisar: (m, p) => this.eventos.alAvisar(m, p),
      alTexto: (l) => this.eventos.alTexto(l),
      alCerrar: (e) => this.eventos.alCerrar(e)
    }
    this.escuchar(proxy)
  }

  /** Otro turno en el mismo proceso: sus avisos y sus «manos» (su carpeta). */
  usar(eventos: EventosRpc, manos?: Manos): void {
    this.eventos = eventos
    this.manos = manos
  }

  private escuchar(eventos: EventosRpc) {
    const hijo = this.hijo
    hijo.stdout!.setEncoding('utf8')
    hijo.stdout!.on('data', (trozo: string) => {
      this.resto += trozo
      let i
      while ((i = this.resto.indexOf('\n')) >= 0) {
        const linea = this.resto.slice(0, i).replace(/\r$/, '')
        this.resto = this.resto.slice(i + 1)
        if (!linea.trim()) continue
        let m: { id?: number; method?: string; params?: Record<string, unknown>; result?: unknown; error?: { message: string; data?: unknown } }
        try {
          m = JSON.parse(linea)
        } catch {
          eventos.alTexto(linea.trim())
          continue
        }
        if (m.method && m.id !== undefined) void this.contestar(m.id, m.method, m.params ?? {})
        else if (m.method) eventos.alAvisar(m.method, m.params ?? {})
        else if (typeof m.id === 'number') {
          const p = this.pendientes.get(m.id)
          if (!p) continue
          this.pendientes.delete(m.id)
          if (m.error) {
            // Con el detalle que dé el servidor (p. ej. «modelo no disponible»): sin él el error era un genérico.
            const d = m.error.data
            const detalle = typeof d === 'string' ? d : d && typeof d === 'object' && typeof (d as { message?: unknown }).message === 'string' ? (d as { message: string }).message : ''
            p.mal(new Error(detalle && !m.error.message.includes(detalle) ? `${m.error.message}: ${detalle}` : m.error.message))
          }
          else p.ok(m.result)
        }
      }
    })
    hijo.stderr!.setEncoding('utf8')
    hijo.stderr!.on('data', (trozo: string) => {
      for (const linea of trozo.split('\n')) if (linea.trim()) eventos.alTexto(linea.trim())
    })
    const caido = (e: Error) => {
      this.muerto = true
      // Lo que esperaba respuesta ya no la tendrá.
      for (const p of this.pendientes.values()) p.mal(e)
      this.pendientes.clear()
      eventos.alCerrar(e)
    }
    hijo.on('error', caido)
    hijo.on('exit', (c) => caido(new Error(`Antigravity se cerró (código ${c}).`)))
  }

  /** El proceso se cerró o falló: ya no sirve para otro turno. */
  muerto = false

  private async contestar(id: number, metodo: string, params: Record<string, unknown>) {
    let resultado: unknown
    let error: { code: number; message: string } | undefined
    try {
      if (this.manos?.atiende(metodo)) {
        resultado = await this.manos.contestar(metodo, params)
      } else if (metodo === 'session/request_permission') {
        const ops = (params.options ?? []) as { optionId: string; kind: string }[]
        const elegida = ops.find((o) => o.kind === 'allow_once') ?? ops.find((o) => o.kind === 'allow_always')
        resultado = elegida
          ? { outcome: { outcome: 'selected', optionId: elegida.optionId } }
          : { outcome: { outcome: 'cancelled' } }
      } else if (metodo === 'fs/read_text_file' && typeof params.path === 'string') {
        resultado = { content: readFileSync(params.path, 'utf8') }
      } else {
        throw new Error('Recorte no admite esta petición del agente.')
      }
    } catch (e) {
      error = { code: -32603, message: e instanceof Error ? e.message : String(e) }
    }
    this.hijo.stdin!.write(JSON.stringify(error ? { jsonrpc: '2.0', id, error } : { jsonrpc: '2.0', id, result: resultado }) + '\n')
  }

  pedir<T>(metodo: string, params: unknown, timeoutMs: number): Promise<T> {
    return new Promise((resolver, rechazar) => {
      const id = ++this.siguiente
      const reloj = setTimeout(() => {
        this.pendientes.delete(id)
        rechazar(new Error(`Antigravity no contestó «${metodo}» a tiempo.`))
      }, timeoutMs)
      this.pendientes.set(id, {
        ok: (v) => {
          clearTimeout(reloj)
          resolver(v as T)
        },
        mal: (e) => {
          clearTimeout(reloj)
          rechazar(e)
        }
      })
      this.hijo.stdin!.write(JSON.stringify({ jsonrpc: '2.0', id, method: metodo, params }) + '\n')
    })
  }
}

interface SesionAcp {
  rpc: Rpc
  hijo: ChildProcess
  sessionId: string
  /** Si el agente acepta imágenes dentro del pedido. */
  imagenes: boolean
  proceso: ProcesoAcp
}

/** Un servidor de Antigravity arrancado y con la cuenta lista: sirve para varias sesiones seguidas. */
interface ProcesoAcp {
  hijo: ChildProcess
  rpc: Rpc
  imagenes: boolean
}

const SIN_EVENTOS: EventosRpc = { alAvisar: () => {}, alTexto: () => {}, alCerrar: () => {} }

/** Lanza el servidor, lo inicializa y entra con la cuenta. Es lo lento (unos 30 s): desempaca mucho al arrancar. */
async function arrancarProceso(conManos: boolean): Promise<ProcesoAcp> {
  await repararSiFalta()
  const hijo = lanzar()
  const rpc = new Rpc(hijo, SIN_EVENTOS)
  try {
    const ini = await rpc.pedir<{ agentCapabilities?: { promptCapabilities?: { image?: boolean } } }>(
      'initialize',
      {
        protocolVersion: 1,
        clientCapabilities: conManos
          ? { fs: { readTextFile: true, writeTextFile: true }, terminal: true }
          : { fs: { readTextFile: true, writeTextFile: false }, terminal: false },
        clientInfo: { name: 'recorte', version: '0.1' }
      },
      180_000
    )
    // Con el token guardado esto vuelve al instante; sin él, abre el navegador y espera.
    await rpc.pedir('authenticate', { methodId: 'oauth-personal' }, 10 * 60_000)
    return { hijo, rpc, imagenes: Boolean(ini?.agentCapabilities?.promptCapabilities?.image) }
  } catch (e) {
    matarArbol(hijo)
    throw e
  }
}

/**
 * Antigravity en reserva para el modo agente: al acabar un turno su servidor no se cierra y el
 * siguiente turno solo abre una sesión nueva en él (unos 4 s en vez de 30). Se cierra tras
 * `RESERVA_MS` sin usarse, si falla o se para un turno, y al salir de Recorte.
 */
const RESERVA_MS = 15 * 60_000
let reserva: Promise<ProcesoAcp | null> | null = null
let relojReserva: ReturnType<typeof setTimeout> | undefined

function dejarEnReserva(p: Promise<ProcesoAcp | null>) {
  cerrarAntigravity()
  reserva = p
  relojReserva = setTimeout(cerrarAntigravity, RESERVA_MS)
}

/** Arranca Antigravity por adelantado (si no hay uno esperando), para que el próximo turno no espere. */
export function calentarAntigravity(): void {
  if (reserva || !(exeAntigravity() || reparableAntigravity()) || !conectadoAntigravity()) return
  dejarEnReserva(arrancarProceso(true).catch(() => null))
}

/** Cierra el Antigravity que espera en reserva (al salir de Recorte o al pasar su tiempo). */
export function cerrarAntigravity(): void {
  if (relojReserva) clearTimeout(relojReserva)
  relojReserva = undefined
  const r = reserva
  reserva = null
  void r?.then((p) => p && matarArbol(p.hijo))
}

/** El de la reserva si sigue vivo; si no, uno nuevo. */
async function tomarProceso(): Promise<{ proceso: ProcesoAcp; deReserva: boolean }> {
  if (relojReserva) clearTimeout(relojReserva)
  relojReserva = undefined
  const r = reserva
  reserva = null
  const p = r ? await r : null
  if (p && !p.rpc.muerto) return { proceso: p, deReserva: true }
  return { proceso: await arrancarProceso(true), deReserva: false }
}

/** Abre una sesión: en el modo agente, en el Antigravity de reserva (o uno nuevo); si no, en uno solo para ella. */
async function abrirSesion(
  eventos: {
    alTexto: (linea: string) => void
    alAvisar: (metodo: string, params: Record<string, unknown>) => void
  },
  /** Modo agente: trabaja en esta carpeta, con permiso para escribir y terminal (solo ahí). */
  manos?: { cwd: string; manos: Manos },
  /** El modelo y el nivel de pensamiento elegidos (si no, los de la cuenta). */
  opciones: { modelo?: string; esfuerzo?: string } = {},
  /** Servidores MCP por HTTP para esta sesión (el chat del editor le da el de Recorte). */
  mcp: { nombre: string; url: string; cabeceras: Record<string, string> }[] = []
): Promise<SesionAcp> {
  const { proceso, deReserva } = manos ? await tomarProceso() : { proceso: await arrancarProceso(false), deReserva: false }
  const { rpc, hijo } = proceso
  let cerrado: Error | null = null
  rpc.usar(
    {
      alAvisar: eventos.alAvisar,
      alTexto: eventos.alTexto,
      alCerrar: (e) => {
        cerrado = e
      }
    },
    manos?.manos
  )
  try {
    const s = await rpc.pedir<{ sessionId: string; configOptions?: OpcionAcp[] }>('session/new',
      {
        cwd: manos?.cwd ?? tmpdir(),
        mcpServers: mcp.map((m) => ({ type: 'http', name: m.nombre, url: m.url, headers: Object.entries(m.cabeceras).map(([name, value]) => ({ name, value })) }))
      },
      180_000
    )
    if (cerrado) throw cerrado
    guardarCatalogo(s.configOptions)
    // El modelo y el nivel de pensamiento elegidos, con las opciones que dio la sesión (ACP).
    // Cada modelo tiene sus propios niveles: tras cambiar de modelo se usan las opciones que devuelve el servidor
    // (no las del modelo de antes), y un nivel que el modelo no admite se deja en el suyo en vez de fallar.
    let opcionesSesion = s.configOptions
    const elegir = async (categoria: string, valor?: string) => {
      const o = opcionesSesion?.find((x) => x.category === categoria || x.id === categoria)
      if (!valor || !o || !o.options?.some((v) => v.value === valor) || o.currentValue === valor) return
      const r = await rpc
        .pedir<{ configOptions?: OpcionAcp[] } | null>('session/set_config_option', { sessionId: s.sessionId, configId: o.id, value: valor }, 30_000)
        .catch((e) => {
          // La cuenta no aceptó este modelo o nivel: se avisa para que quien llama pruebe con los de la cuenta.
          const msg = e instanceof Error ? e.message : String(e)
          // Tiempo agotado o proceso caído no son un rechazo de la cuenta: se propagan tal cual, sin cambiar de modelo.
          if (/no contestó|cerr|closed|EPIPE|exit/i.test(msg)) throw e
          throw new ErrorDeSeleccion(msg)
        })
      if (r?.configOptions?.length) opcionesSesion = r.configOptions
    }
    await elegir('model', opciones.modelo)
    await elegir('thought_level', opciones.esfuerzo)
    return { rpc, hijo, sessionId: s.sessionId, imagenes: proceso.imagenes, proceso }
  } catch (e) {
    matarArbol(hijo)
    // El de reserva pudo quedarse sin cuenta o colgarse mientras esperaba: se prueba con uno nuevo.
    if (deReserva) return abrirSesion(eventos, manos, opciones, mcp)
    throw e
  }
}

/** La sesión rechazó el modelo o el nivel de pensamiento elegidos (antes de mandar nada). */
class ErrorDeSeleccion extends Error {}

/** Una opción de la sesión ACP (modelo, nivel de pensamiento, modo…). */
interface OpcionAcp {
  id: string
  category?: string
  currentValue?: string
  options?: { value: string; name?: string }[]
}

let catalogo: ModeloAgente[] | null = null
const rutaCatalogo = () => join(datos(), 'recorte-modelos.json')

/** Lo que la sesión dijo de sus modelos y niveles, guardado para el selector. */
function guardarCatalogo(opciones?: OpcionAcp[]) {
  const modelo = opciones?.find((o) => o.category === 'model' || o.id === 'model')
  const nivel = opciones?.find((o) => o.category === 'thought_level')
  if (!modelo?.options?.length) return
  const esfuerzos = (nivel?.options ?? []).map((n) => n.value)
  catalogo = modelo.options.map((v) => ({ id: v.value, nombre: v.name ?? v.value, esfuerzos, esfuerzoDefecto: nivel?.currentValue }))
  try {
    writeFileSync(rutaCatalogo(), JSON.stringify(catalogo))
  } catch {
    // Solo es una caché.
  }
}

/**
 * Los modelos de Antigravity con sus niveles de pensamiento. Dependen de la cuenta, así que se
 * preguntan abriendo una sesión (sin mandar nada: no gasta cuota) y se recuerdan.
 */
export async function catalogoAntigravity(forzar = false): Promise<ModeloAgente[]> {
  if (!forzar && catalogo) return catalogo
  if (!forzar && existsSync(rutaCatalogo())) {
    try {
      catalogo = JSON.parse(readFileSync(rutaCatalogo(), 'utf8')) as ModeloAgente[]
      return catalogo
    } catch {
      // Se vuelve a preguntar.
    }
  }
  if (!exeAntigravity() || !conectadoAntigravity()) return []
  const sesion = await abrirSesion({ alTexto: () => {}, alAvisar: () => {} })
  matarArbol(sesion.hijo)
  return catalogo ?? []
}

const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }

/**
 * Modo agente con Antigravity: abre una sesión en `cwd` con «manos» (archivos y terminal,
 * solo ahí), le pasa el pedido (con las imágenes, si las acepta) y devuelve lo que dijo.
 * Lo que va haciendo (sus pasos y cada comando) llega por `onLinea`.
 */
async function trabajarAntigravityUna(
  prompt: string,
  cwd: string,
  onLinea: (t: string) => void,
  senal?: AbortSignal,
  timeoutMs = 40 * 60_000,
  imagenes: string[] = [],
  opciones: { modelo?: string; esfuerzo?: string } = {},
  /** Si ya dejó su entrega (resultado.json y el archivo): si se queda callado después, terminó. */
  entregaLista?: () => boolean,
  /** Servidores MCP por HTTP para esta sesión. */
  mcp: { nombre: string; url: string; cabeceras: Record<string, string> }[] = []
): Promise<string> {
  if (senal?.aborted) throw new Parado()
  onLinea('Arrancando Antigravity (tarda unos segundos)')
  let texto = ''
  // Lo que escribe, línea a línea, también va al chat: así se ve lo que cuenta y se marcan los pasos («PASO 2: …»).
  let renglon = ''
  let ultimaSenal = Date.now()
  const avance = (t: string) => {
    ultimaSenal = Date.now()
    onLinea(t)
  }
  const manos = new Manos(cwd, avance)
  const sesion = await abrirSesion(
    {
      alTexto: () => {},
      alAvisar: (metodo, params) => {
        if (metodo !== 'session/update') return
        ultimaSenal = Date.now()
        const u = params.update as { sessionUpdate?: string; content?: { type?: string; text?: string }; title?: string } | undefined
        if (u?.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text') {
          const trozo = u.content.text ?? ''
          texto += trozo
          renglon += trozo
          const lineas = renglon.split(/\r?\n/)
          renglon = lineas.pop() ?? ''
          for (const l of lineas) if (l.trim()) avance(l.trim().slice(0, 200))
        } else if (u?.sessionUpdate === 'tool_call' && typeof u.title === 'string') avance(u.title.slice(0, 160))
      }
    },
    { cwd, manos },
    opciones,
    mcp
  )
  if (senal?.aborted) {
    matarArbol(sesion.hijo)
    throw new Parado()
  }
  const partes: unknown[] = [{ type: 'text', text: prompt }]
  if (sesion.imagenes) {
    for (const ruta of imagenes.slice(0, 6)) {
      const mime = MIME[extname(ruta).toLowerCase()]
      if (!mime || !existsSync(ruta)) continue
      partes.push({ type: 'image', mimeType: mime, data: readFileSync(ruta).toString('base64') })
    }
  }
  let alParar = () => {}
  const parado = new Promise<never>((_, mal) => {
    alParar = () => {
      manos.cerrarTodo()
      matarArbol(sesion.hijo)
      mal(new Parado())
    }
    if (senal?.aborted) alParar()
    else senal?.addEventListener('abort', alParar, { once: true })
  })
  parado.catch(() => {})
  // Como con los demás agentes: un trabajo largo (un video entero, con clips e imágenes que tardan) no se corta por reloj
  // mientras avance; solo tras SIN_AVANCE sin decir nada ni crear archivos, o pasado el tope de seguridad. Antes tenía
  // 40 min fijos y un video con clips se cortaba justo al final. Y si ya dejó su entrega pero no cierra el turno (se queda
  // colgado al final), terminó.
  const largo = timeoutMs >= 30 * 60_000
  const tope = largo ? Math.max(timeoutMs * 3, 2 * 60 * 60_000) : timeoutMs
  let vigia: ReturnType<typeof setInterval> | null = null
  const vigilado = new Promise<'entregado'>((ok, mal) => {
    vigia = setInterval(() => {
      const callado = Date.now() - ultimaSenal
      if (entregaLista?.() && callado > 90_000) ok('entregado')
      else if (largo && Date.now() - Math.max(ultimaSenal, ultimoArchivo(cwd)) > SIN_AVANCE) {
        mal(new Error(`Antigravity lleva ${Math.round(SIN_AVANCE / 60_000)} min sin avanzar (sin decir nada ni crear archivos).`))
      }
    }, 15_000)
  })
  vigilado.catch(() => {})
  // Solo si el turno acabó por sí mismo, el servidor queda en reserva para el siguiente.
  let limpio = false
  try {
    const fin = await Promise.race([sesion.rpc.pedir('session/prompt', { sessionId: sesion.sessionId, prompt: partes }, tope), parado, vigilado])
    limpio = fin !== 'entregado'
    if (renglon.trim()) onLinea(renglon.trim().slice(0, 200))
    return texto
  } catch (e) {
    if (e instanceof Error && /no contestó «session\/prompt» a tiempo/.test(e.message)) {
      throw new Error(`Antigravity lleva ${Math.round(tope / 60_000)} min trabajando: lo paré por si se quedó dando vueltas.`)
    }
    throw e
  } finally {
    if (vigia) clearInterval(vigia)
    senal?.removeEventListener('abort', alParar)
    manos.cerrarTodo()
    if (limpio && !senal?.aborted && !sesion.rpc.muerto) {
      sesion.rpc.usar(SIN_EVENTOS)
      dejarEnReserva(Promise.resolve(sesion.proceso))
    } else {
      matarArbol(sesion.hijo)
    }
  }
}

/**
 * Como `trabajarAntigravityUna`, pero si el modelo o el nivel elegidos los rechaza la cuenta (con Google, Claude y
 * Orchestrator se rechazan) y todavía no hizo nada, lo repite una vez con el modelo que la cuenta trae por defecto,
 * avisando, en vez de quedarse en el error.
 */
export async function trabajarAntigravity(
  prompt: string,
  cwd: string,
  onLinea: (t: string) => void,
  senal?: AbortSignal,
  timeoutMs = 40 * 60_000,
  imagenes: string[] = [],
  opciones: { modelo?: string; esfuerzo?: string } = {},
  entregaLista?: () => boolean,
  mcp: { nombre: string; url: string; cabeceras: Record<string, string> }[] = []
): Promise<string> {
  try {
    return await trabajarAntigravityUna(prompt, cwd, onLinea, senal, timeoutMs, imagenes, opciones, entregaLista, mcp)
  } catch (e) {
    // Solo se repite si el rechazo fue al elegir (antes de mandar el pedido): después, el MCP pudo ya editar el proyecto y repetirlo lo aplicaría dos veces.
    const antes = e instanceof ErrorDeSeleccion
    if (!(opciones.modelo || opciones.esfuerzo) || senal?.aborted || e instanceof Parado || !antes) throw e
    onLinea('La cuenta no aceptó ese modelo; sigo con el que trae por defecto.')
    return trabajarAntigravityUna(prompt, cwd, onLinea, senal, timeoutMs, imagenes, {}, entregaLista, mcp)
  }
}

/**
 * Una pregunta de ida y vuelta: abre el servidor, pregunta y cierra.
 * Arrancar Antigravity desempaca mucho y tarda (~40 s); se paga en cada llamada.
 */
export async function preguntarAntigravity(
  prompt: string,
  timeoutMs = 10 * 60_000,
  senal?: AbortSignal,
  opciones: { modelo?: string; esfuerzo?: string } = {}
): Promise<string> {
  const avance = { hubo: false }
  try {
    return await preguntarAntigravityUna(prompt, timeoutMs, senal, opciones, avance)
  } catch (e) {
    const antes = e instanceof ErrorDeSeleccion
    if (!(opciones.modelo || opciones.esfuerzo) || senal?.aborted || e instanceof Parado || !antes) throw e
    return preguntarAntigravityUna(prompt, timeoutMs, senal, {}, avance)
  }
}

async function preguntarAntigravityUna(
  prompt: string,
  timeoutMs: number,
  senal: AbortSignal | undefined,
  opciones: { modelo?: string; esfuerzo?: string },
  avance: { hubo: boolean }
): Promise<string> {
  if (senal?.aborted) throw new Parado()
  let texto = ''
  const sesion = await abrirSesion({
    alTexto: () => {},
    alAvisar: (metodo, params) => {
      if (metodo !== 'session/update') return
      const u = params.update as { sessionUpdate?: string; content?: { type?: string; text?: string } } | undefined
      if (u?.sessionUpdate) avance.hubo = true
      if (u?.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text') texto += u.content.text ?? ''
    }
  }, undefined, opciones)
  let alParar = () => {}
  const parado = new Promise<never>((_, mal) => {
    alParar = () => {
      matarArbol(sesion.hijo)
      mal(new Parado())
    }
    if (senal?.aborted) alParar()
    else senal?.addEventListener('abort', alParar, { once: true })
  })
  parado.catch(() => {})
  try {
    await Promise.race([
      sesion.rpc.pedir(
        'session/prompt',
        { sessionId: sesion.sessionId, prompt: [{ type: 'text', text: prompt }] },
        timeoutMs
      ),
      parado
    ])
    if (!texto.trim()) throw new Error('Antigravity no dijo nada.')
    return texto
  } finally {
    senal?.removeEventListener('abort', alParar)
    matarArbol(sesion.hijo)
  }
}

/**
 * Conectar la cuenta de Google: abre el servidor, que abre el navegador con la
 * página de Google (si no, abrimos nosotros el enlace que imprime) y espera la
 * autorización. Devuelve `pendiente` en cuanto hay enlace; el token se detecta
 * solo después (`conectadoAntigravity`).
 */
export async function loginAntigravity(onUrl: (url: string) => void): Promise<{ ok: boolean; error?: string }> {
  let urlVista = false
  try {
    await abrirSesion({
      alAvisar: () => {},
      alTexto: (linea) => {
        if (urlVista) return
        const m = /https?:\/\/[^\s"')>\]]+/.exec(linea)
        if (m && /accounts\.google|oauth|auth/i.test(m[0])) {
          urlVista = true
          onUrl(m[0])
          shell.openExternal(m[0]).catch(() => {})
        }
      }
    })
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}
