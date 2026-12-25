import { spawn, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { app, shell } from 'electron'
import { pathAmpliado, resolverBinario } from './binarios'
import type { ModeloAgente } from '../shared/creacion'
import { matarArbol, Parado } from './ia'
import { SesionPerdida, SIN_AVANCE, ultimoArchivo } from './turnoagente'

/**
 * Antigravity, el agente de Google, con la cuenta de Google del usuario.
 *
 * Usa el CLI nativo oficial (`antigravity acp --process-per-session`, publicado en el
 * ACP Registry y alojado en Google Cloud Storage) con verificación SHA-256. Obsicut lo
 * descarga en su propia carpeta y habla JSON-RPC 2.0 (ACP):
 *   initialize → authenticate (oauth-personal) → session/new (o session/load) → session/prompt.
 * Al autenticar, el servidor abre el navegador con la página de Google y espera; si no se
 * abre, Obsicut captura el enlace que imprime y lo abre.
 *
 * La sesión de Google vive aislada en `<userData>/antigravity` (`GEMINI_HOME` +
 * `AGY_CLI_FORCE_FILE_TOKEN_STORAGE=1`), sin tocar el Antigravity o Gemini CLI del usuario.
 */

const VERSION_RESPALDO = '1.5.29'
const ARGS_DEFECTO = ['acp', '--process-per-session']
const REGISTRY_URL = 'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json'
const HASH_SHA256 = /^[0-9a-f]{64}$/i
const ORIGEN_GOOGLE = /^https:\/\/(storage\.googleapis\.com\/antigravity-public|dl\.google\.com)\//i

interface PaqueteAcp {
  version: string
  archive: string
  cmd: string
  args: string[]
  sha256: string
}

const PLATAFORMAS_REGISTRO: Record<string, string> = {
  'win32-x64': 'windows-x86_64',
  'win32-arm64': 'windows-aarch64',
  'darwin-arm64': 'darwin-aarch64',
  'darwin-x64': 'darwin-x86_64',
  'linux-x64': 'linux-x86_64',
  'linux-arm64': 'linux-aarch64'
}

/** Respaldo verificado (ACP Registry 1.5.29) por si no se puede consultar el índice en vivo. */
const RESPALDO: Record<string, PaqueteAcp> = {
  'win32-x64': {
    version: VERSION_RESPALDO,
    archive: 'https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.29-4984632496750592/windows-x64/cli_windows_x64.exe',
    cmd: 'cli_windows_x64.exe',
    args: ARGS_DEFECTO,
    sha256: '1e6bc614f11310a6c6e9c6d643d3309f071d7d9f099e7e24c9007f0fea59e88c'
  },
  'win32-arm64': {
    version: VERSION_RESPALDO,
    archive: 'https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.29-4984632496750592/windows-arm/cli_windows_arm64.exe',
    cmd: 'cli_windows_arm64.exe',
    args: ARGS_DEFECTO,
    sha256: 'be5ea15ffb58c82f7f59ee028b0d59bde28e9ef18287671c6325810d4573fb59'
  },
  'darwin-arm64': {
    version: VERSION_RESPALDO,
    archive: 'https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.29-4984632496750592/darwin-arm/cli_mac_arm64.tar.gz',
    cmd: 'antigravity',
    args: ARGS_DEFECTO,
    sha256: '66fd36a9d337ab7328d1c5fc617724c2bc1e4cd42918c4cb59dcaa8e4c26e664'
  },
  'darwin-x64': {
    version: VERSION_RESPALDO,
    archive: 'https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.29-4984632496750592/darwin-x64/cli_mac_x64.tar.gz',
    cmd: 'antigravity',
    args: ARGS_DEFECTO,
    sha256: '3a7daf4897fca675e52cba96a81a94feb8f62d78812b22c27d80621f3acecf5d'
  },
  'linux-x64': {
    version: VERSION_RESPALDO,
    archive: 'https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.29-4984632496750592/linux-x64/cli_linux_x64.tar.gz',
    cmd: 'antigravity',
    args: ARGS_DEFECTO,
    sha256: '617ab53be8c77ad6c496ca9d3d108f569612b82785d639c69c45b0075b263555'
  },
  'linux-arm64': {
    version: VERSION_RESPALDO,
    archive: 'https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.29-4984632496750592/linux-arm/cli_linux_arm64.tar.gz',
    cmd: 'antigravity',
    args: ARGS_DEFECTO,
    sha256: 'b9669b72775e0fe604ae71389b2b4fd34bf4a0dc8ed4edae7806349a677a6a20'
  }
}

const carpeta = () => join(app.getPath('userData'), 'agentes', 'antigravity')
const datos = () => join(app.getPath('userData'), 'antigravity')
const rutaMetaBin = () => join(carpeta(), 'recorte-bin.json')
const rutaCatalogo = () => join(datos(), 'recorte-modelos.json')

/** Lo que escribe el CLI nuevo (o Obsicut tras entrar con él): prueba de que no va a pedir iniciar sesión. */
function candidatosCli(): string[] {
  const d = datos()
  return [
    join(d, 'antigravity-cli', 'antigravity-oauth-token'),
    join(d, 'antigravity-oauth-token'),
    join(d, 'antigravity-cli', 'acp_token.json'),
    join(d, 'oauth_creds.json'),
    join(d, 'sesion-cli.json'),
    // La marca que dejaban la 0.8.12 y la 0.8.13 al entrar con el programa nuevo.
    join(d, 'sesion-activa.json')
  ]
}

// La sesión de antes de actualizar sigue contando: actualizar el programa no desconecta a nadie.
function candidatosToken(): string[] {
  const d = datos()
  return [...candidatosCli(), join(d, 'antigravity-acp', 'acp_token.json')]
}

function tokenValido(ruta: string): number {
  try {
    const st = statSync(ruta)
    return st.isFile() && st.size > 2 ? st.mtimeMs : 0
  } catch {
    return 0
  }
}

export function rutaTokenAntigravity(): string {
  let mejor = ''
  let fecha = 0
  for (const r of candidatosToken()) {
    const m = tokenValido(r)
    if (m > fecha) {
      fecha = m
      mejor = r
    }
  }
  return mejor || candidatosToken()[0]
}

export const conectadoAntigravity = () => candidatosToken().some((r) => tokenValido(r) > 0)

/** El programa instalado ya entró con esta cuenta (o es el anterior, que la tiene). */
const sesionProbada = () => (infoBinario()?.legado ? candidatosToken() : candidatosCli()).some((r) => tokenValido(r) > 0)

/**
 * Para lo que Obsicut hace por su cuenta (calentar, leer el uso, pedir los modelos): solo con una sesión probada,
 * así nunca se abre la página de Google sin que el usuario haya pedido algo.
 */
export async function sesionProbadaAntigravity(): Promise<boolean> {
  await migrarSiLegado()
  return sesionProbada()
}

/** Borra solo las credenciales guardadas dentro del perfil privado de Obsicut (nunca `~/.gemini`). */
export function limpiarCredencialesAntigravity(): void {
  cerrarAntigravity()
  // Otra cuenta puede traer otro modelo por defecto.
  modeloPorDefectoAcp = undefined
  for (const r of candidatosToken()) {
    try {
      rmSync(r, { force: true })
    } catch {
      // Si algún archivo no se puede borrar ahora, el resto igual se limpia.
    }
  }
}

interface InfoBinario {
  exe: string
  args: string[]
  version: string
  legado: boolean
}

function infoBinario(): InfoBinario | null {
  const mock = process.env.RECORTE_ANTIGRAVITY_MOCK?.trim()
  if (mock) return { exe: process.execPath, args: [mock], version: 'mock', legado: false }

  const dir = carpeta()
  // Si una actualización se cortó entre los dos renombrados, la copia anterior sigue siendo la buena.
  if (!existsSync(dir) && existsSync(`${dir}-viejo`)) {
    try {
      renameSync(`${dir}-viejo`, dir)
    } catch {
      // Sin permiso para renombrar ahora: se reintenta en la próxima lectura.
    }
  }
  const metaRuta = rutaMetaBin()
  if (existsSync(metaRuta)) {
    try {
      const m = JSON.parse(readFileSync(metaRuta, 'utf8')) as { version?: unknown; cmd?: unknown; args?: unknown }
      const cmd = typeof m.cmd === 'string' ? basename(m.cmd.replace(/^\.[\\/]/, '')) : ''
      const exe = cmd ? join(dir, cmd) : ''
      if (exe && existsSync(exe)) {
        const args = Array.isArray(m.args) ? m.args.filter((x): x is string => typeof x === 'string') : ARGS_DEFECTO
        return { exe, args: args.length ? args : ARGS_DEFECTO, version: typeof m.version === 'string' && m.version ? m.version : 'instalado', legado: false }
      }
    } catch {
      // Sigue buscando ejecutables en la carpeta.
    }
  }

  for (const nombre of ['cli_windows_x64.exe', 'cli_windows_arm64.exe', 'antigravity.exe', 'antigravity']) {
    const exe = join(dir, nombre)
    if (existsSync(exe)) return { exe, args: ARGS_DEFECTO, version: 'instalado', legado: false }
  }

  const legado = join(dir, process.platform === 'win32' ? 'agy_acp_server.exe' : 'agy_acp_server.par')
  if (existsSync(legado)) return { exe: legado, args: [], version: '1.4.1', legado: true }
  return null
}

export function exeAntigravity(): string | null {
  return infoBinario()?.exe ?? null
}

export function versionAntigravity(): string | null {
  return infoBinario()?.version ?? null
}

async function paqueteParaInstalar(clave: string): Promise<PaqueteAcp> {
  const respaldo = RESPALDO[clave]
  const claveReg = PLATAFORMAS_REGISTRO[clave]
  if (claveReg) {
    try {
      const res = await fetch(REGISTRY_URL, { signal: AbortSignal.timeout(8_000) })
      if (res.ok) {
        const reg = (await res.json()) as { agents?: unknown } | unknown[]
        const lista = Array.isArray(reg) ? reg : Array.isArray((reg as { agents?: unknown }).agents) ? ((reg as { agents: unknown[] }).agents) : []
        const ag = lista.find((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object' && (x as { id?: unknown }).id === 'antigravity-acp'))
        const bin = (ag?.distribution as { binary?: Record<string, Record<string, unknown>> } | undefined)?.binary?.[claveReg]
        const archive = typeof bin?.archive === 'string' ? bin.archive : ''
        const sha256 = typeof bin?.sha256 === 'string' ? bin.sha256.toLowerCase() : ''
        if (ORIGEN_GOOGLE.test(archive) && HASH_SHA256.test(sha256)) {
          const cmdCrudo = typeof bin?.cmd === 'string' && bin.cmd ? bin.cmd : basename(archive)
          const cmd = basename(cmdCrudo.replace(/^\.[\\/]/, '')) || (process.platform === 'win32' ? 'antigravity.exe' : 'antigravity')
          const args = Array.isArray(bin?.args) ? bin.args.filter((x): x is string => typeof x === 'string') : []
          return {
            version: typeof ag?.version === 'string' && ag.version ? ag.version : respaldo?.version ?? VERSION_RESPALDO,
            archive,
            cmd,
            args: args.length ? args : ARGS_DEFECTO,
            sha256
          }
        }
      }
    } catch {
      // Sin red al índice: se usa el paquete verificado de respaldo.
    }
  }
  if (!respaldo) throw new Error(`Antigravity no tiene programa para esta computadora (${clave}).`)
  return respaldo
}

/** Descarga el CLI nativo de Antigravity (ACP) desde Google y verifica su SHA-256. */
export async function instalarAntigravity(): Promise<void> {
  const clave = `${process.platform}-${process.arch}`
  const pkg = await paqueteParaInstalar(clave)
  const res = await fetch(pkg.archive)
  if (!res.ok) throw new Error(`Google respondió ${res.status} al pedir Antigravity.`)
  const bytes = Buffer.from(await res.arrayBuffer())
  if (createHash('sha256').update(bytes).digest('hex').toLowerCase() !== pkg.sha256.toLowerCase()) {
    throw new Error('El archivo descargado no es el que publica Google. Vuelve a intentarlo.')
  }

  cerrarAntigravity()
  if (process.platform === 'win32') await new Promise((r) => setTimeout(r, 400))

  // Se descomprime en una carpeta aparte y solo si salió bien reemplaza a la actual: si falla, lo anterior sigue funcionando.
  const final = carpeta()
  const destino = `${final}-nuevo`
  rmSync(destino, { recursive: true, force: true })
  mkdirSync(destino, { recursive: true })

  const esTarGz = /\.(tar\.gz|tgz)$/i.test(pkg.archive)
  const esZip = /\.zip$/i.test(pkg.archive)
  const nombreCmd = basename(pkg.cmd.replace(/^\.[\\/]/, '')) || (process.platform === 'win32' ? 'antigravity.exe' : 'antigravity')

  if (esTarGz || esZip) {
    const archivo = join(destino, esTarGz ? 'antigravity.tar.gz' : 'antigravity.zip')
    writeFileSync(archivo, bytes)
    try {
      const comando = esTarGz
        ? process.platform === 'win32'
          ? `"${join(process.env.SystemRoot ?? '', 'System32', 'tar.exe')}" -xzf "${archivo}" -C "${destino}"`
          : process.platform === 'darwin'
            ? `/usr/bin/tar -xzf "${archivo}" -C "${destino}"`
            : `tar -xzf "${archivo}" -C "${destino}"`
        : process.platform === 'linux'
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
  } else {
    writeFileSync(join(destino, nombreCmd), bytes)
  }

  const exe = join(destino, nombreCmd)
  if (!existsSync(exe)) {
    rmSync(destino, { recursive: true, force: true })
    throw new Error('Antigravity se descargó pero no encontré su programa.')
  }
  if (process.platform !== 'win32') chmodSync(exe, 0o755)
  writeFileSync(join(destino, 'recorte-bin.json'), JSON.stringify({ version: pkg.version, cmd: nombreCmd, args: pkg.args }, null, 2))
  const viejo = `${final}-viejo`
  rmSync(viejo, { recursive: true, force: true })
  if (existsSync(final)) renameSync(final, viejo)
  try {
    renameSync(destino, final)
  } catch (e) {
    if (existsSync(viejo)) renameSync(viejo, final)
    throw e
  }
  rmSync(viejo, { recursive: true, force: true })
}

let migrando: Promise<void> | null = null
let migracionIntentada = false

async function migrarSiLegado(): Promise<void> {
  if (process.env.RECORTE_ANTIGRAVITY_MOCK) return
  const info = infoBinario()
  if (!info?.legado) return
  if (migrando) return migrando
  if (migracionIntentada) return
  migracionIntentada = true
  migrando = instalarAntigravity()
    .catch(() => {
      // Sin red: se sigue usando el servidor anterior hasta que pueda actualizarse.
    })
    .finally(() => {
      migrando = null
    })
  return migrando
}

/** Las variables de Google del entorno mandarían sobre la cuenta del usuario: fuera. */
const FUERA = /^(GEMINI_API_KEY|GOOGLE_API_KEY|GOOGLE_APPLICATION_CREDENTIALS|GOOGLE_CLOUD_.*|GOOGLE_GENAI_USE_VERTEXAI|GCLOUD_PROJECT|CLOUDSDK_CORE_PROJECT|AGY_ACP_.*|AGY_CLI_.*|GEMINI_HOME|ELECTRON_RUN_AS_NODE)$/i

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

function lanzar(): ChildProcess {
  const info = infoBinario()
  if (!info) throw new Error('Antigravity aún no está descargado.')
  for (const sub of ['antigravity-cli', 'antigravity-acp']) {
    const dir = join(datos(), sub)
    const ajustes = join(dir, 'settings.json')
    if (!existsSync(ajustes)) {
      mkdirSync(dir, { recursive: true })
      writeFileSync(ajustes, JSON.stringify({ auth: { type: 'oauth-personal' } }, null, 2))
    }
  }
  const env: Record<string, string | undefined> = Object.fromEntries(Object.entries(process.env).filter(([k]) => !FUERA.test(k)))
  Object.assign(env, {
    GEMINI_HOME: datos(),
    AGY_CLI_FORCE_FILE_TOKEN_STORAGE: '1',
    AGY_ACP_FORCE_FILE_STORAGE: '1'
  })
  if (info.legado) {
    env.ANTIGRAVITY_HARNESS_PATH = join(carpeta(), process.platform === 'win32' ? 'localharness_external.exe' : 'localharness_external')
  }
  return spawn(info.exe, info.args, { cwd: tmpdir(), env, windowsHide: true, stdio: 'pipe' })
}

/**
 * La cuota de la cuenta, leída en silencio con el propio programa (`antigravity usage --output-format json`): no arranca el
 * servidor ni abre ninguna ventana ni la app de escritorio, y no gasta nada del modelo. null si el programa instalado no tiene
 * ese comando (el anterior, `agy_acp_server`): ahí se usa el `/usage` del servidor.
 */
export function usoAntigravityCli(timeoutMs = 60_000): Promise<string | null> {
  const info = infoBinario()
  if (!info || info.legado || info.version === 'mock') return Promise.resolve(null)
  return new Promise((resolver, rechazar) => {
    const env: Record<string, string | undefined> = Object.fromEntries(Object.entries(process.env).filter(([k]) => !FUERA.test(k)))
    Object.assign(env, { GEMINI_HOME: datos(), AGY_CLI_FORCE_FILE_TOKEN_STORAGE: '1', AGY_ACP_FORCE_FILE_STORAGE: '1', BROWSER: 'none', NO_BROWSER: '1' })
    let hijo: ChildProcess
    try {
      hijo = spawn(info.exe, ['usage', '--output-format', 'json'], { cwd: tmpdir(), env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    } catch (e) {
      return rechazar(e)
    }
    let salida = ''
    let errores = ''
    const reloj = setTimeout(() => {
      matarArbol(hijo)
      rechazar(new Error('Antigravity tardó demasiado en decir su uso.'))
    }, timeoutMs)
    hijo.stdout?.on('data', (d: Buffer) => (salida += d.toString('utf8')))
    hijo.stderr?.on('data', (d: Buffer) => (errores += d.toString('utf8')))
    hijo.on('error', (e) => {
      clearTimeout(reloj)
      rechazar(e)
    })
    hijo.on('close', (codigo) => {
      clearTimeout(reloj)
      // Sin el comando (programa viejo) o sin sesión no hay nada que leer: se distingue para no caer en el servidor.
      if (/unknown (sub)?command|unrecognized command/i.test(`${salida}${errores}`)) return resolver(null)
      if (codigo !== 0 && !salida.trim()) return rechazar(new Error(errores.trim().slice(0, 200) || 'Antigravity no dijo su uso.'))
      resolver(salida)
    })
  })
}

/**
 * Las «manos» de Antigravity en el modo agente: por ACP, el agente le pide al cliente que lea
 * y escriba archivos y que ejecute comandos (terminal/*). Obsicut lo hace SOLO dentro de la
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
      throw new Error(`Obsicut solo deja trabajar dentro de la carpeta del video: ${ruta}`)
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
        const comando = typeof p.command === 'string' ? p.command.trim() : ''
        if (!comando) throw new Error('Falta el comando.')
        const args = Array.isArray(p.args) ? p.args.filter((x): x is string => typeof x === 'string') : []
        // Obsicut es quien trabaja: el agente no debe abrir aplicaciones de escritorio (el IDE de
        // Antigravity, el explorador, el reproductor...): se rechazan los programas más comunes de esa clase. Se rechaza con un aviso que el agente lee.
        if (abreAplicacion(comando, args)) {
          throw new Error('Obsicut no deja abrir aplicaciones de escritorio desde aquí. Trabaja con archivos y con ffmpeg/ffprobe, sin abrir ventanas.')
        }
        const extra = Array.isArray(p.env)
          ? Object.fromEntries(
              (p.env as { name?: unknown; value?: unknown }[])
                .filter((v) => typeof v.name === 'string' && typeof v.value === 'string')
                .map((v) => [v.name as string, v.value as string])
            )
          : {}
        const env = { ...process.env, PATH: pathAmpliado(), ...extra }
        const citar = (x: string) => (/^[\w./:=@%+,-]+$/.test(x) ? x : `"${x.replace(/"/g, '\\"')}"`)
        const linea = args.length ? [comando, ...args.map(citar)].join(' ') : comando
        // Con argumentos separados y un binario directo (no .cmd/.bat en Windows ni comando compuesto),
        // evitar el shell protege comillas, espacios, & y % frente a cmd.exe.
        const bin = args.length ? (existsSync(comando) ? comando : resolverBinario(comando, typeof env.PATH === 'string' ? env.PATH : undefined)) : null
        const esRuta = bin !== null && existsSync(bin)
        const sinShell = args.length > 0 && (process.platform !== 'win32' ? !/\s/.test(comando) || esRuta : esRuta && !/\.(cmd|bat)$/i.test(bin))
        const hijo = sinShell
          ? spawn(bin ?? comando, args, { cwd, shell: false, windowsHide: true, env })
          : spawn(linea, { cwd, shell: true, windowsHide: true, env })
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
        throw new Error('Obsicut no admite esta petición del agente.')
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
        let m: { id?: number; method?: string; params?: Record<string, unknown>; result?: unknown; error?: { message: string } }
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
          if (m.error) p.mal(new Error(m.error.message))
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
      } else {
        throw new Error('Obsicut no admite esta petición del agente.')
      }
    } catch (e) {
      error = { code: -32603, message: e instanceof Error ? e.message : String(e) }
    }
    if (!this.muerto && this.hijo.stdin?.writable) {
      this.hijo.stdin.write(JSON.stringify(error ? { jsonrpc: '2.0', id, error } : { jsonrpc: '2.0', id, result: resultado }) + '\n')
    }
  }

  pedir<T>(metodo: string, params: unknown, timeoutMs: number): Promise<T> {
    return new Promise((resolver, rechazar) => {
      if (this.muerto) return rechazar(new Error('Antigravity se cerró.'))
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

/** Una opción de la sesión ACP (modelo, nivel de pensamiento, modo…). */
interface OpcionAcp {
  id: string
  category?: string
  currentValue?: string
  options?: { value: string; name?: string }[]
}

/** Un servidor de Antigravity arrancado y con la cuenta lista: sirve para varias sesiones seguidas. */
interface ProcesoAcp {
  hijo: ChildProcess
  rpc: Rpc
  imagenes: boolean
  loadSession: boolean
  sesionesAbiertas: Set<string>
  opcionesSesion: Map<string, OpcionAcp[]>
}

interface SesionAcp {
  rpc: Rpc
  hijo: ChildProcess
  sessionId: string
  /** Si el agente acepta imágenes dentro del pedido. */
  imagenes: boolean
  proceso: ProcesoAcp
  opciones: OpcionAcp[]
}

const SIN_EVENTOS: EventosRpc = { alAvisar: () => {}, alTexto: () => {}, alCerrar: () => {} }

/** Lanza el servidor, lo inicializa y entra con la cuenta. */
async function arrancarProceso(alTexto?: (linea: string) => void): Promise<ProcesoAcp> {
  await migrarSiLegado()
  const hijo = lanzar()
  const rpc = new Rpc(hijo, { alAvisar: () => {}, alTexto: alTexto ?? (() => {}), alCerrar: () => {} })
  try {
    const ini = await rpc.pedir<{ agentCapabilities?: { loadSession?: boolean; promptCapabilities?: { image?: boolean } } }>(
      'initialize',
      {
        protocolVersion: 1,
        clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, terminal: true },
        clientInfo: { name: 'obsicut', version: '0.2' }
      },
      180_000
    )
    // Con el token guardado esto vuelve al instante; sin él, abre el navegador y espera.
    await rpc.pedir('authenticate', { methodId: 'oauth-personal' }, 10 * 60_000)
    // Entró con el programa nuevo: desde ahora también vale para lo que se hace sin preguntar.
    const marca = join(datos(), 'sesion-cli.json')
    if (!infoBinario()?.legado && !existsSync(marca)) writeFileSync(marca, JSON.stringify({ fecha: Date.now() }))
    return {
      hijo,
      rpc,
      imagenes: Boolean(ini?.agentCapabilities?.promptCapabilities?.image),
      loadSession: Boolean(ini?.agentCapabilities?.loadSession),
      sesionesAbiertas: new Set(),
      opcionesSesion: new Map()
    }
  } catch (e) {
    matarArbol(hijo)
    throw e
  }
}

/**
 * Antigravity en reserva: al acabar un turno su servidor no se cierra y el siguiente turno
 * reutiliza el mismo proceso (y sus sesiones vivas). Se cierra tras `RESERVA_MS` sin usarse,
 * si falla o se para un turno, y al salir de Obsicut.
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
  if (reserva || !exeAntigravity() || !conectadoAntigravity()) return
  dejarEnReserva(
    sesionProbadaAntigravity()
      .then((probada) => (probada ? arrancarProceso() : null))
      .catch(() => null)
  )
}

/** Cierra el Antigravity que espera en reserva (al salir de Obsicut o al pasar su tiempo). */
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
  return { proceso: await arrancarProceso(), deReserva: false }
}

function buscarOpcion(opciones: OpcionAcp[] | undefined, categoria: string, alias: string[] = []): OpcionAcp | undefined {
  return opciones?.find((o) => o.category === categoria || o.id === categoria || alias.includes(o.id))
}

function extraerOpcionesDeUpdate(params: Record<string, unknown>): OpcionAcp[] | undefined {
  const u = params.update as { sessionUpdate?: string; configOptions?: OpcionAcp[] } | undefined
  if (u?.sessionUpdate !== 'config_option_update') return undefined
  if (Array.isArray(u.configOptions)) return u.configOptions
  if (Array.isArray(params.configOptions)) return params.configOptions as OpcionAcp[]
  return undefined
}

let catalogo: ModeloAgente[] | null = null
/** El modelo que trae la cuenta por defecto (el de una sesión nueva, antes de cambiar nada). */
let modeloPorDefectoAcp: string | undefined
let alActualizarCatalogoCb: ((modelos: ModeloAgente[]) => void) | null = null

/** Avisa al catálogo central si durante una sesión se descubren modelos o esfuerzos actualizados. */
export function alActualizarCatalogoAntigravity(cb: (modelos: ModeloAgente[]) => void): void {
  alActualizarCatalogoCb = cb
}

function guardarYNotificar(siguiente: ModeloAgente[], notificar: boolean) {
  const antes = catalogo ? JSON.stringify(catalogo) : ''
  const ahora = JSON.stringify(siguiente)
  catalogo = siguiente
  if (antes !== ahora) {
    try {
      mkdirSync(datos(), { recursive: true })
      writeFileSync(rutaCatalogo(), ahora)
    } catch {
      // Solo es una caché.
    }
    if (notificar) alActualizarCatalogoCb?.(siguiente)
  }
}

/** Lo que la sesión dijo de sus modelos y niveles, guardado para el selector. */
function guardarCatalogo(opciones?: OpcionAcp[], completo = false, notificar = true) {
  const modelo = buscarOpcion(opciones, 'model', ['model'])
  const nivel = buscarOpcion(opciones, 'thought_level', ['thought_level', 'thinking_level', 'effort'])
  if (!modelo?.options?.length) return
  const esfuerzosActuales = (nivel?.options ?? []).map((n) => n.value)
  const previos = new Map((catalogo ?? []).map((m) => [m.id, m]))
  const nuevosIds = modelo.options.map((v) => v.value).join('\n')
  const previosIds = (catalogo ?? []).map((m) => m.id).join('\n')
  const actualId = modelo.currentValue
  const previoActual = actualId ? (catalogo ?? []).find((m) => m.id === actualId) : undefined
  const mismosEsfuerzos = !previoActual || !esfuerzosActuales.length || previoActual.esfuerzos.join('\n') === esfuerzosActuales.join('\n')
  if (!completo && catalogo?.length && nuevosIds === previosIds && mismosEsfuerzos) return

  const defecto = modelo.currentValue
  const lista: ModeloAgente[] = modelo.options.map((v) => {
    const prev = previos.get(v.value)
    const esActual = Boolean(defecto && v.value === defecto)
    const esfuerzos = esActual && esfuerzosActuales.length ? esfuerzosActuales : (prev?.esfuerzos ?? esfuerzosActuales)
    const esfuerzoDefecto = esActual ? (nivel?.currentValue ?? prev?.esfuerzoDefecto) : (prev?.esfuerzoDefecto ?? nivel?.currentValue)
    return {
      id: v.value,
      nombre: v.name ?? v.value,
      esfuerzos,
      ...(esfuerzoDefecto ? { esfuerzoDefecto } : {}),
      ...(esActual || prev?.recomendado ? { recomendado: true } : {})
    }
  })
  guardarYNotificar(lista, notificar)
}

function actualizarEsfuerzosModelo(modeloId: string, opciones: OpcionAcp[], notificar = true) {
  if (!catalogo?.length) return
  const nivel = buscarOpcion(opciones, 'thought_level', ['thought_level', 'thinking_level', 'effort'])
  if (!nivel) return
  const esfuerzos = (nivel.options ?? []).map((n) => n.value)
  const siguiente = catalogo.map((m) =>
    m.id === modeloId
      ? { ...m, esfuerzos, ...(nivel.currentValue ? { esfuerzoDefecto: nivel.currentValue } : {}) }
      : m
  )
  guardarYNotificar(siguiente, notificar)
}

/** Abre o retoma una sesión en el proceso de Antigravity (conservando `mcp` en reintentos). */
async function abrirSesion(
  eventos: {
    alTexto: (linea: string) => void
    alAvisar: (metodo: string, params: Record<string, unknown>) => void
  },
  manos?: { cwd: string; manos: Manos },
  opciones: { modelo?: string; esfuerzo?: string } = {},
  mcp: { nombre: string; url: string; cabeceras: Record<string, string> }[] = [],
  sesionExistente?: string
): Promise<SesionAcp> {
  const { proceso, deReserva } = await tomarProceso()
  const { rpc, hijo } = proceso
  let cerrado: Error | null = null
  let sessionId = ''
  let opcionesActuales: OpcionAcp[] = []

  rpc.usar(
    {
      alAvisar: (metodo, params) => {
        if (metodo === 'session/update') {
          const nuevas = extraerOpcionesDeUpdate(params)
          if (nuevas?.length) {
            opcionesActuales = nuevas
            if (sessionId) proceso.opcionesSesion.set(sessionId, nuevas)
            guardarCatalogo(nuevas, false)
          }
        }
        eventos.alAvisar(metodo, params)
      },
      alTexto: eventos.alTexto,
      alCerrar: (e) => {
        cerrado = e
      }
    },
    manos?.manos
  )

  const mcpServers = mcp.map((m) => ({
    type: 'http',
    name: m.nombre,
    url: m.url,
    headers: Object.entries(m.cabeceras).map(([name, value]) => ({ name, value }))
  }))

  try {
    if (sesionExistente) {
      if (proceso.sesionesAbiertas.has(sesionExistente)) {
        sessionId = sesionExistente
        opcionesActuales = proceso.opcionesSesion.get(sessionId) ?? []
      } else if (proceso.loadSession) {
        try {
          const cargada = await rpc.pedir<{ configOptions?: OpcionAcp[] }>(
            'session/load',
            { sessionId: sesionExistente, cwd: manos?.cwd ?? tmpdir(), mcpServers },
            60_000
          )
          sessionId = sesionExistente
          proceso.sesionesAbiertas.add(sessionId)
          opcionesActuales = cargada?.configOptions ?? []
          proceso.opcionesSesion.set(sessionId, opcionesActuales)
        } catch {
          rpc.usar(SIN_EVENTOS)
          dejarEnReserva(Promise.resolve(proceso))
          throw new SesionPerdida('La sesión anterior de Antigravity ya no está disponible.')
        }
      } else {
        rpc.usar(SIN_EVENTOS)
        dejarEnReserva(Promise.resolve(proceso))
        throw new SesionPerdida('La sesión anterior de Antigravity se cerró al reiniciar el servidor.')
      }
    } else {
      const s = await rpc.pedir<{ sessionId: string; configOptions?: OpcionAcp[] }>(
        'session/new',
        { cwd: manos?.cwd ?? tmpdir(), mcpServers },
        180_000
      )
      sessionId = s.sessionId
      proceso.sesionesAbiertas.add(sessionId)
      opcionesActuales = s.configOptions ?? []
      proceso.opcionesSesion.set(sessionId, opcionesActuales)
      guardarCatalogo(opcionesActuales, true)
      modeloPorDefectoAcp ??= buscarOpcion(opcionesActuales, 'model', ['model'])?.currentValue
    }

    if (cerrado) throw cerrado

    const pedirConfig = async (configId: string, value: string, etiqueta: string) => {
      try {
        const res = await rpc.pedir<{ configOptions?: OpcionAcp[] }>(
          'session/set_config_option',
          { sessionId, configId, value },
          30_000
        )
        if (res?.configOptions?.length) {
          opcionesActuales = res.configOptions
          proceso.opcionesSesion.set(sessionId, opcionesActuales)
        }
      } catch (e) {
        eventos.alTexto(`No pude ajustar ${etiqueta} (${value}): ${e instanceof Error ? e.message : String(e)}`)
      }
    }

    // «Su modelo de siempre» en una sesión que se retoma: vuelve al de la cuenta, no se queda con el elegido antes.
    const modeloPedido = opciones.modelo ?? (sesionExistente ? modeloPorDefectoAcp : undefined)
    if (modeloPedido) {
      const optModelo = buscarOpcion(opcionesActuales, 'model', ['model'])
      const elegido = optModelo?.options?.find((v) => v.value === modeloPedido || v.name === modeloPedido)
      if (optModelo && elegido) {
        if (optModelo.currentValue !== elegido.value) {
          await pedirConfig(optModelo.id, elegido.value, 'el modelo')
        }
        actualizarEsfuerzosModelo(elegido.value, opcionesActuales)
      }
    }

    if (opciones.esfuerzo) {
      const optNivel = buscarOpcion(opcionesActuales, 'thought_level', ['thought_level', 'thinking_level', 'effort'])
      const alias = opciones.esfuerzo === 'xhigh' ? 'extra' : opciones.esfuerzo === 'extra' ? 'xhigh' : ''
      const elegido = optNivel?.options?.find((v) => v.value === opciones.esfuerzo || (alias && v.value === alias))
      if (optNivel && elegido && optNivel.currentValue !== elegido.value) {
        await pedirConfig(optNivel.id, elegido.value, 'el nivel de pensamiento')
      }
    }

    return { rpc, hijo, sessionId, imagenes: proceso.imagenes, proceso, opciones: opcionesActuales }
  } catch (e) {
    if (e instanceof SesionPerdida) throw e
    matarArbol(hijo)
    // El de reserva pudo quedarse sin cuenta o colgarse mientras esperaba: se prueba con uno nuevo conservando MCP y sesión.
    if (deReserva) return abrirSesion(eventos, manos, opciones, mcp, sesionExistente)
    throw e
  }
}

/**
 * Los modelos de Antigravity con sus niveles de pensamiento. Dependen de la cuenta, así que se
 * preguntan abriendo una sesión en el proceso en reserva (sin mandar nada al modelo: no gasta cuota)
 * y recorriendo sus modelos para conocer los esfuerzos de cada uno.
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
  // Dos peticiones a la vez (el fin del inicio de sesión y la pantalla) comparten la consulta: si no, cada una abriría su proceso.
  catalogoEnCurso ??= consultarCatalogo().finally(() => (catalogoEnCurso = null))
  return catalogoEnCurso
}

let catalogoEnCurso: Promise<ModeloAgente[]> | null = null

async function consultarCatalogo(): Promise<ModeloAgente[]> {
  if (!exeAntigravity() || !(await sesionProbadaAntigravity())) return catalogo ?? []
  const sesion = await abrirSesion({ alTexto: () => {}, alAvisar: () => {} })
  try {
    const optModelo = buscarOpcion(sesion.opciones, 'model', ['model'])
    const lista = optModelo?.options ?? []
    if (optModelo && lista.length > 1 && lista.length <= 10) {
      const inicial = optModelo.currentValue
      for (const m of lista) {
        if (m.value === inicial) continue
        try {
          const res = await sesion.rpc.pedir<{ configOptions?: OpcionAcp[] }>(
            'session/set_config_option',
            { sessionId: sesion.sessionId, configId: optModelo.id, value: m.value },
            5_000
          )
          if (res?.configOptions?.length) {
            sesion.proceso.opcionesSesion.set(sesion.sessionId, res.configOptions)
            actualizarEsfuerzosModelo(m.value, res.configOptions, false)
          }
        } catch {
          // Si un modelo no acepta consultarse ahora, conserva los esfuerzos conocidos.
        }
      }
      if (inicial) {
        const res = await sesion.rpc
          .pedir<{ configOptions?: OpcionAcp[] }>(
            'session/set_config_option',
            { sessionId: sesion.sessionId, configId: optModelo.id, value: inicial },
            5_000
          )
          .catch(() => null)
        if (res?.configOptions?.length) sesion.proceso.opcionesSesion.set(sesion.sessionId, res.configOptions)
      }
    }
    return catalogo ?? []
  } finally {
    if (!sesion.rpc.muerto) {
      sesion.rpc.usar(SIN_EVENTOS)
      dejarEnReserva(Promise.resolve(sesion.proceso))
    } else {
      matarArbol(sesion.hijo)
    }
  }
}

const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }
const SESION_ACP_PERDIDA = /session.*(not found|closed|expired|invalid)|unknown session|no such session/i

/**
 * Modo agente con Antigravity: abre (o retoma) una sesión en `cwd` con «manos» (archivos y terminal,
 * solo ahí), le pasa el pedido (con las imágenes, si las acepta) y devuelve lo que dijo.
 * Lo que va haciendo (sus pasos y cada comando) llega por `onLinea`.
 */
export async function trabajarAntigravity(
  prompt: string,
  cwd: string,
  onLinea: (t: string) => void,
  senal?: AbortSignal,
  timeoutMs = 40 * 60_000,
  imagenes: string[] = [],
  opciones: { modelo?: string; esfuerzo?: string; sesion?: string; alSesion?: (id: string) => void } = {},
  /** Si ya dejó su entrega (resultado.json y el archivo): si se queda callado después, terminó. */
  entregaLista?: () => boolean,
  /** Servidores MCP por HTTP para esta sesión. */
  mcp: { nombre: string; url: string; cabeceras: Record<string, string> }[] = []
): Promise<string> {
  if (senal?.aborted) throw new Parado()
  onLinea(opciones.sesion ? 'Siguiendo la conversación con Antigravity' : 'Arrancando Antigravity (tarda unos segundos)')
  let texto = ''
  let renglon = ''
  let ultimaSenal = Date.now()
  const avance = (t: string) => {
    ultimaSenal = Date.now()
    onLinea(t)
  }
  const manos = new Manos(cwd, avance)
  if (!sesionProbada()) onLinea('Si se abre el navegador, entra con tu cuenta de Google para seguir')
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
    { modelo: opciones.modelo, esfuerzo: opciones.esfuerzo },
    mcp,
    opciones.sesion
  )
  opciones.alSesion?.(sesion.sessionId)
  // Lo que `session/load` reproduce del historial no es la respuesta de este turno.
  texto = ''
  renglon = ''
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
  let limpio = false
  try {
    const fin = await Promise.race([sesion.rpc.pedir('session/prompt', { sessionId: sesion.sessionId, prompt: partes }, tope), parado, vigilado])
    limpio = fin !== 'entregado'
    if (renglon.trim()) onLinea(renglon.trim().slice(0, 200))
    return texto
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    if (opciones.sesion && SESION_ACP_PERDIDA.test(msg)) {
      sesion.proceso.sesionesAbiertas.delete(sesion.sessionId)
      sesion.proceso.opcionesSesion.delete(sesion.sessionId)
      limpio = !sesion.rpc.muerto
      throw new SesionPerdida(msg)
    }
    if (/no contestó «session\/prompt» a tiempo/.test(msg)) {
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
 * Una pregunta de ida y vuelta: reutiliza el servidor en reserva si está listo.
 */
export async function preguntarAntigravity(
  prompt: string,
  timeoutMs = 10 * 60_000,
  senal?: AbortSignal,
  opciones: { modelo?: string; esfuerzo?: string } = {}
): Promise<string> {
  if (senal?.aborted) throw new Parado()
  let texto = ''
  const sesion = await abrirSesion(
    {
      alTexto: () => {},
      alAvisar: (metodo, params) => {
        if (metodo !== 'session/update') return
        const u = params.update as { sessionUpdate?: string; content?: { type?: string; text?: string } } | undefined
        if (u?.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text') texto += u.content.text ?? ''
      }
    },
    undefined,
    opciones
  )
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
  let limpio = false
  try {
    await Promise.race([
      sesion.rpc.pedir(
        'session/prompt',
        { sessionId: sesion.sessionId, prompt: [{ type: 'text', text: prompt }] },
        timeoutMs
      ),
      parado
    ])
    limpio = true
    if (!texto.trim()) throw new Error('Antigravity no dijo nada.')
    return texto
  } finally {
    senal?.removeEventListener('abort', alParar)
    if (limpio && !senal?.aborted && !sesion.rpc.muerto) {
      sesion.rpc.usar(SIN_EVENTOS)
      dejarEnReserva(Promise.resolve(sesion.proceso))
    } else {
      matarArbol(sesion.hijo)
    }
  }
}

/**
 * Conectar la cuenta de Google: arranca el servidor (capturando el enlace OAuth mientras autentica),
 * marca la sesión lista al terminar y deja el servidor preparado en reserva sin fugas de procesos.
 */
export async function loginAntigravity(onUrl: (url: string) => void, reautorizar = false): Promise<{ ok: boolean; error?: string }> {
  if (reautorizar) limpiarCredencialesAntigravity()
  let urlVista = false
  try {
    const proceso = await arrancarProceso((linea) => {
      if (urlVista) return
      const m = /https?:\/\/[^\s"')>\]]+/.exec(linea)
      if (m && /accounts\.google|oauth|auth/i.test(m[0])) {
        urlVista = true
        onUrl(m[0])
        shell.openExternal(m[0]).catch(() => {})
      }
    })
    mkdirSync(datos(), { recursive: true })
    writeFileSync(join(datos(), 'sesion-cli.json'), JSON.stringify({ fecha: Date.now() }))
    dejarEnReserva(Promise.resolve(proceso))
    const final = await catalogoAntigravity(true).catch(() => [] as ModeloAgente[])
    if (final.length) alActualizarCatalogoCb?.(final)
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}
