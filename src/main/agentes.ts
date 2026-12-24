import { exec, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { app, shell } from 'electron'
import type { ConexionResultado, EstadoAgente } from '../shared/api'
import { anadirCarpetaBinarios, pathAmpliado, resolverBinario } from './binarios'
import { guardar } from './disco'
import { recetaDe } from './recetas'
import { descargarHerramienta, PUEDE_BAJAR } from './herramientas'
import { apartarConfigDanada, sanearConfigCodex } from './configcodex'
import {
  cerrarAntigravity,
  conectadoAntigravity,
  exeAntigravity,
  instalarAntigravity,
  loginAntigravity,
  rutaTokenAntigravity,
  versionAntigravity
} from './antigravity'

/**
 * Detección y conexión de agentes CLI (los "planes" del usuario).
 *
 * Conectar un plan es un botón, sin comandos ni terminales a mano:
 * 1. Si el programa del agente no está, Obsicut lo baja de npm a su propia carpeta
 *    (`<userData>/agentes`), sin tocar las instalaciones globales del usuario.
 * 2. Si ya hay sesión iniciada (su archivo de credenciales existe), está listo.
 * 3. Si no, lanza el inicio de sesión del propio agente: Kimi y Codex abren el
 *    navegador y terminan solos; Claude Code y Gemini CLI inician sesión en su
 *    primera ejecución, así que se abre su ventana y la interfaz espera a que
 *    aparezcan las credenciales.
 */

type Login = 'navegador' | 'ventana'

interface DefAgente {
  id: EstadoAgente['id']
  nombre: string
  binario: string
  comando: string
  paquete: string
  /** Archivo o carpeta que solo existe con sesión iniciada. */
  credenciales: string
  login: Login
  /** Argumentos del inicio de sesión en modo `navegador`. */
  argsLogin?: string[]
  /** Antigravity no es un CLI de texto: habla ACP y se descarga de Google. */
  acp?: boolean
}

/** Los agentes, tal como los dice la receta vigente (la que trae la app o la que bajó): se arma cada vez, así una receta nueva vale al instante. */
function agentesDef(): DefAgente[] {
  return (['claude', 'codex', 'gemini', 'kimi', 'opencode', 'antigravity', 'muse'] as const).map((id) => {
    const r = recetaDe(id)
    return {
      id,
      nombre: r.nombre,
      binario: r.binario,
      comando: r.comando,
      paquete: r.paquete,
      credenciales: r.credenciales.length ? join(homedir(), ...r.credenciales) : '', // Antigravity: se calcula con `conectadoAntigravity`
      login: r.login,
      ...(r.argsLogin ? { argsLogin: r.argsLogin } : {}),
      ...(id === 'antigravity' ? { acp: true } : {})
    }
  })
}

/** Donde Obsicut instala los agentes que baja él mismo. */
function carpetaAgentes(): string {
  return join(app.getPath('userData'), 'agentes')
}

/** Muse Code no está en npm: su instalador lo deja en esta carpeta de Obsicut. */
const carpetaMuse = () => join(carpetaAgentes(), 'muse')

/** Lo llama el arranque: los agentes que bajó Obsicut se encuentran como los globales. */
export function prepararAgentes(): void {
  anadirCarpetaBinarios(join(carpetaAgentes(), 'node_modules', '.bin'))
  anadirCarpetaBinarios(carpetaMuse())
}

const entorno = () => ({ ...process.env, PATH: pathAmpliado() })

function versionResponde(binario: string): Promise<boolean> {
  return new Promise((resolver) => {
    exec(`${binario} --version`, { timeout: 15000, windowsHide: true, env: entorno() }, (error) => resolver(!error))
  })
}

/** La versión instalada de cada agente (para Ajustes; corre `--version`, tarda unos segundos). */
export async function versionesAgentes(): Promise<Record<string, string | null>> {
  const pares = await Promise.all(
    agentesDef().map(
      (agente) =>
        new Promise<[string, string | null]>((resolver) => {
          if (agente.acp) return resolver([agente.id, versionAntigravity()])
          if (!resolverBinario(agente.binario)) return resolver([agente.id, null])
          exec(`${agente.binario} --version`, { timeout: 20000, windowsHide: true, env: entorno() }, (error, stdout, stderr) => {
            const v = /\d+\.\d+(?:\.\d+)?/.exec(`${stdout} ${stderr}`)
            resolver([agente.id, error && !v ? null : (v?.[0] ?? 'instalado')])
          })
        })
    )
  )
  return Object.fromEntries(pares)
}

/** Los agentes que, además de la suscripción, aceptan pagar por uso con una llave de API. */
// Gemini CLI ya no funciona con la cuenta personal de Google (Google lo pasó a Antigravity): solo con llave.
export const VARIABLE_LLAVE: Partial<Record<EstadoAgente['id'], string>> = { claude: 'ANTHROPIC_API_KEY', gemini: 'GEMINI_API_KEY' }

/** Qué agente corre una orden (por su binario o su comando). */
export function agenteDeOrden(orden: string): EstadoAgente['id'] | null {
  const limpia = orden.trim()
  const a = agentesDef().find((x) => limpia === x.comando || limpia.startsWith(`${x.comando} `) || limpia.startsWith(`${x.binario} `) || limpia === x.binario)
  return a?.id ?? null
}

/**
 * Las sesiones que se cayeron mientras trabajaban (el agente respondió «no autenticado»), con
 * cuándo: el agente cuenta como desconectado hasta que sus credenciales cambien (al reconectar).
 */
const caidas = new Map<EstadoAgente['id'], number>()

function cambioDesde(ruta: string): number {
  try {
    return statSync(ruta).mtimeMs
  } catch {
    return 0
  }
}

/** La sesión de un agente se cayó: deja de contar como conectado hasta que vuelva a iniciarla. */
export function marcarSesionCaida(id: EstadoAgente['id']): void {
  caidas.set(id, Date.now())
  if (id === 'antigravity') cerrarAntigravity()
}

/**
 * Desconecta el agente de Obsicut: deja de contar como conectado (hasta que se vuelva a
 * conectar desde Inicio) sin tocar sus archivos de sesión. Esas credenciales son del
 * usuario y las usa fuera de Obsicut (su terminal, su editor): borrarlas le cerraría la
 * sesión de Claude Code, Codex o Gemini en todo el equipo.
 */
export async function desconectarAgente(id: unknown): Promise<ConexionResultado> {
  const agente = agentesDef().find((a) => a.id === id)
  if (!agente) return { ok: false, error: 'Agente desconocido.' }
  const lista = leerDesconectados()
  lista[agente.id] = Date.now()
  guardarDesconectados(lista)
  return { ok: true }
}

/**
 * Los que el usuario desconectó a mano, con cuándo. Se guarda en disco: sigue desconectado
 * aunque se cierre Obsicut, hasta que vuelva a autorizarlo (sus credenciales se reescriben
 * después de esa hora). Volver a «Conectar» abre siempre la autorización del agente.
 */
const rutaDesconectados = () => join(app.getPath('userData'), 'desconectados.json')
let desconectadosCache: Record<string, number> | null = null
function leerDesconectados(): Record<string, number> {
  if (desconectadosCache) return desconectadosCache
  try {
    desconectadosCache = JSON.parse(readFileSync(rutaDesconectados(), 'utf8')) as Record<string, number>
  } catch {
    desconectadosCache = {}
  }
  return desconectadosCache
}
function guardarDesconectados(lista: Record<string, number>): void {
  desconectadosCache = lista
  try {
    guardar(rutaDesconectados(), JSON.stringify(lista, null, 2))
  } catch {
    // Si no se puede guardar, vale hasta cerrar la app.
  }
}

/** Tiene sesión de verdad: no basta con que exista el archivo (al cerrar sesión queda vacío). */
function sesionIniciada(agente: DefAgente): boolean {
  if (agente.acp) return conectadoAntigravity()
  if (!existsSync(agente.credenciales)) return false
  if (agente.id === 'claude') {
    try {
      const o = (JSON.parse(readFileSync(agente.credenciales, 'utf8')) as { claudeAiOauth?: Record<string, unknown> }).claudeAiOauth
      const texto = (v: unknown) => typeof v === 'string' && v.length > 0
      if (!o || !texto(o.accessToken)) return false
      const vence = typeof o.expiresAt === 'number' ? o.expiresAt : 0
      // Con refreshToken se renueva solo; sin él, vale mientras no venza.
      if (!texto(o.refreshToken) && vence > 0 && vence < Date.now()) return false
    } catch {
      return false
    }
  }
  return true
}

function conectadoAhora(agente: DefAgente): boolean {
  if (!sesionIniciada(agente)) return false
  const ruta = agente.acp ? rutaTokenAntigravity() : agente.credenciales
  const desconectado = leerDesconectados()[agente.id]
  if (desconectado !== undefined) {
    // Lo desconectó a mano: vuelve a contar cuando lo autoriza de nuevo (sus credenciales cambian).
    if (cambioDesde(ruta) <= desconectado) return false
    const { [agente.id]: _fuera, ...resto } = leerDesconectados()
    guardarDesconectados(resto)
  }
  const caida = caidas.get(agente.id)
  if (caida === undefined) return true
  // Si sus credenciales se reescribieron después del fallo, volvió a iniciar sesión.
  if (cambioDesde(ruta) > caida) {
    caidas.delete(agente.id)
    return true
  }
  return false
}

/** Muse cuenta como conectado: con sesión y sin desconectar en Obsicut (lo usan también sus videos e imágenes). */
export function conectadoMuse(): boolean {
  const muse = agentesDef().find((a) => a.id === 'muse')
  return Boolean(muse && conectadoAhora(muse))
}

export async function estadoAgentes(): Promise<EstadoAgente[]> {
  return Promise.all(
    agentesDef().map(async (agente) => ({
      id: agente.id,
      nombre: agente.nombre,
      // Buscar el ejecutable es instantáneo; correr `--version` de cuatro agentes tardaba segundos.
      instalado: agente.acp ? exeAntigravity() !== null : resolverBinario(agente.binario) !== null,
      conectado: conectadoAhora(agente),
      comando: agente.comando,
      instalar: agente.acp ? 'Se descarga de Google' : agente.id === 'muse' ? 'Se descarga de Meta' : `npm i -g ${agente.paquete}`
    }))
  )
}

/** Corre un comando con shell y devuelve el código y lo último que dijo. */
/** Corre una orden y devuelve su salida: los últimos `guardar` caracteres (lo que hace falta para un error; más para leerla). */
export function correr(orden: string, limite: number, guardar = 2000, extra: Record<string, string> = {}): Promise<{ codigo: number | null; salida: string }> {
  return new Promise((resolver) => {
    let salida = ''
    let hecho = false
    const hijo = spawn(orden, { shell: true, windowsHide: true, env: { ...entorno(), ...extra } })
    const reloj = setTimeout(() => {
      if (hecho) return
      hijo.kill()
      resolver({ codigo: null, salida: 'Tardó demasiado.' })
    }, limite)
    hijo.stdout.on('data', (b: Buffer) => (salida = (salida + b.toString('utf8')).slice(-guardar)))
    hijo.stderr.on('data', (b: Buffer) => (salida = (salida + b.toString('utf8')).slice(-guardar)))
    hijo.on('error', (e) => {
      hecho = true
      clearTimeout(reloj)
      resolver({ codigo: -1, salida: e.message })
    })
    hijo.on('close', (codigo) => {
      hecho = true
      clearTimeout(reloj)
      resolver({ codigo, salida })
    })
  })
}

/** Muse Code, con el instalador oficial de Meta, en la carpeta de Obsicut y sin tocar el PATH del usuario. */
async function instalarMuse(agente: DefAgente): Promise<ConexionResultado> {
  const destino = carpetaMuse()
  mkdirSync(destino, { recursive: true })
  const orden =
    process.platform === 'win32'
      ? 'powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://dev.meta.ai/install.ps1 | iex"'
      : 'curl -fsSL https://dev.meta.ai/install.sh | bash'
  const r = await correr(orden, 10 * 60_000, 2000, { MUSE_INSTALL_DIR: destino, MUSE_NO_MODIFY_PATH: '1' })
  if (r.codigo !== 0 || !(await versionResponde(agente.binario))) {
    return { ok: false, error: `No pude instalar ${agente.nombre}: ${r.salida.trim().slice(-300) || 'el instalador de Meta falló.'}` }
  }
  return { ok: true }
}

async function instalar(agente: DefAgente): Promise<ConexionResultado> {
  if (agente.id === 'muse') return instalarMuse(agente)
  // Sin npm, Obsicut baja Node.js por su cuenta (como en Ajustes → Herramientas), sin instalar nada en el sistema.
  if (!(await versionResponde('npm')) && PUEDE_BAJAR) {
    try {
      await descargarHerramienta('node', () => {})
    } catch {
      // Sin conexión o sin permiso: abajo se explica cómo hacerlo a mano.
    }
  }
  if (!(await versionResponde('npm'))) {
    return {
      ok: false,
      error: `Para instalar ${agente.nombre} hace falta Node.js (incluye npm). Instálalo desde nodejs.org y vuelve a intentarlo.`
    }
  }
  const destino = carpetaAgentes()
  mkdirSync(destino, { recursive: true })
  const r = await correr(`npm install --no-audit --no-fund --prefix "${destino}" ${agente.paquete}@latest`, 10 * 60_000)
  if (r.codigo !== 0 || !(await versionResponde(agente.binario))) {
    return { ok: false, error: `No pude instalar ${agente.nombre}: ${r.salida.trim().slice(-300) || 'npm falló.'}` }
  }
  return { ok: true }
}

/** Abre una ventana de terminal con el agente para que el usuario inicie sesión. */
function abrirVentana(agente: DefAgente): boolean {
  const orden = `${agente.binario} ${(agente.argsLogin ?? []).join(' ')}`.trim()
  try {
    if (process.platform === 'win32') {
      spawn(`start "Obsicut - conectar ${agente.nombre}" cmd /k ${orden}`, {
        shell: true,
        detached: true,
        windowsHide: false,
        env: entorno(),
        stdio: 'ignore'
      }).unref()
      return true
    }
    if (process.platform === 'darwin') {
      // La Terminal abre su propio shell, sin el PATH de Obsicut: se le pasa (Node y los agentes que bajó Obsicut están ahí).
      const conPath = `export PATH='${pathAmpliado().replace(/'/g, "'\\''")}'; ${orden}`
      // Dentro del texto de AppleScript, las barras invertidas y las comillas van escapadas.
      const applescript = conPath.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
      spawn('osascript', ['-e', `tell application "Terminal" to do script "${applescript}"`, '-e', 'tell application "Terminal" to activate'], {
        detached: true,
        stdio: 'ignore'
      }).unref()
      return true
    }
    spawn('x-terminal-emulator', ['-e', ...orden.split(' ')], { detached: true, stdio: 'ignore', env: entorno() }).unref()
    return true
  } catch {
    return false
  }
}

const enCurso = new Set<string>()

/** Logins de navegador en marcha: el proceso sigue vivo hasta que aparecen las credenciales. */
const loginesAbiertos = new Set<string>()

/** La URL de autorización suele llevar auth, oauth, login o accounts en la dirección. */
function urlDeAcceso(salida: string): string | null {
  const urls = salida.match(/https?:\/\/[^\s"'<>)\]]+/g) ?? []
  return urls.find((u) => /auth|oauth|login|accounts\.|device/i.test(u)) ?? null
}

/**
 * Inicia sesión con el navegador: lanza el login del agente y vigila lo que imprime.
 * Con la salida canalizada (sin terminal) muchos agentes NO abren el navegador
 * solos: en cuanto aparece la URL de autorización la abrimos nosotros y avisamos
 * a la interfaz, que espera a que aparezcan las credenciales. El proceso del login
 * queda vivo hasta completarse (máx. 10 min).
 */
/** Antes de usar Codex: aparta su configuración si está dañada (ver configcodex.ts). */
export function sanearCodex(): Promise<string | null> {
  return sanearConfigCodex((orden) => correr(orden, 20_000, 4000)).catch(() => null)
}

function loginNavegador(agente: DefAgente, reintento = false): Promise<ConexionResultado> {
  return new Promise((resolver) => {
    if (loginesAbiertos.has(agente.id)) {
      resolver({ ok: false, pendiente: true, aviso: `La autorización de ${agente.nombre} ya está en marcha.` })
      return
    }
    loginesAbiertos.add(agente.id)
    const hijo = spawn(`${agente.binario} ${(agente.argsLogin ?? []).join(' ')}`, {
      shell: true,
      windowsHide: true,
      env: entorno()
    })

    let salida = ''
    let avisado = false
    const anunciar = (r: ConexionResultado) => {
      if (avisado) return
      avisado = true
      resolver(r)
    }
    const terminar = () => {
      clearInterval(vigia)
      clearTimeout(reloj)
      clearTimeout(relojAviso)
      if (!hijo.killed) hijo.kill()
      loginesAbiertos.delete(agente.id)
    }

    // Si el agente no imprime URL es porque abrió el navegador él mismo: avisamos igual.
    const relojAviso = setTimeout(
      () => anunciar({ ok: false, pendiente: true, aviso: `Autoriza ${agente.nombre} en la página que se abrió en tu navegador.` }),
      12_000
    )
    const reloj = setTimeout(terminar, 10 * 60_000)
    const vigia = setInterval(() => {
      if (conectadoAhora(agente)) {
        terminar()
        anunciar({ ok: true })
      }
    }, 1000)

    const verSalida = (b: Buffer) => {
      salida = (salida + b.toString('utf8')).slice(-4000)
      const url = urlDeAcceso(salida)
      if (!url) return
      shell.openExternal(url).catch(() => {})
      anunciar({
        ok: false,
        pendiente: true,
        aviso: `Se abrió tu navegador para autorizar ${agente.nombre}. Si no se abrió, pega esta dirección: ${url}`
      })
    }
    hijo.stdout.on('data', verSalida)
    hijo.stderr.on('data', verSalida)
    hijo.on('error', (e) => {
      terminar()
      anunciar({ ok: false, error: `No pude lanzar el login de ${agente.nombre}: ${e.message}` })
    })
    hijo.on('close', () => {
      if (conectadoAhora(agente)) {
        terminar()
        anunciar({ ok: true })
      } else if (!avisado) {
        terminar()
        // Si lo que lo frenó es su configuración dañada, se aparta y se reintenta una vez.
        const apartada = agente.id === 'codex' && !reintento ? apartarConfigDanada(salida) : null
        if (apartada) {
          avisado = true
          void loginNavegador(agente, true).then((r) => resolver({ ...r, aviso: r.aviso ? `${apartada} ${r.aviso}` : apartada }))
          return
        }
        anunciar({ ok: false, error: salida.trim().slice(-300) || 'El inicio de sesión no se completó.' })
      }
    })
  })
}

export async function conectarAgente(id: unknown): Promise<ConexionResultado> {
  const agente = agentesDef().find((a) => a.id === id)
  if (!agente) return { ok: false, error: 'Agente desconocido.' }
  if (enCurso.has(agente.id)) return { ok: false, pendiente: true, aviso: `Ya se está conectando ${agente.nombre}.` }
  // Lo desconectó a mano (o se le cayó la sesión): se abre su autorización aunque haya un
  // archivo de sesión. Solo cuenta como conectado cuando autoriza otra vez.
  const reautorizar = leerDesconectados()[agente.id] !== undefined || caidas.has(agente.id)

  if (agente.acp) {
    enCurso.add(agente.id)
    try {
      if (!exeAntigravity()) {
        await instalarAntigravity()
      }
      if (!reautorizar && conectadoAhora(agente)) {
        enCurso.delete(agente.id)
        return { ok: true }
      }
      // La autorización sigue en el navegador; esperamos un poco por si ya terminó o devolvió la URL.
      let aviso = `Se abrió tu navegador para autorizar ${agente.nombre} con tu cuenta de Google.`
      let avisarUrl: ((url: string) => void) | null = null
      const urlLista = new Promise<string>((r) => {
        avisarUrl = r
      })
      const login = loginAntigravity((url) => {
        aviso = `Se abrió tu navegador para autorizar ${agente.nombre}. Si no se abrió, pega esta dirección: ${url}`
        avisarUrl?.(url)
      }, reautorizar).finally(() => enCurso.delete(agente.id))
      const res = await Promise.race([
        login.then((r) => ({ tipo: 'fin' as const, r })),
        urlLista.then(() => ({ tipo: 'url' as const })),
        new Promise<{ tipo: 'espera' }>((r) => setTimeout(() => r({ tipo: 'espera' }), 2500))
      ])
      if (res.tipo === 'fin') return res.r
      return { ok: false, pendiente: true, aviso }
    } catch (e) {
      enCurso.delete(agente.id)
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  }

  enCurso.add(agente.id)
  try {
    if (!(await versionResponde(agente.binario))) {
      const instalado = await instalar(agente)
      if (!instalado.ok) return instalado
    }
    // Una configuración de Codex dañada (por otro programa o a mano) no lo deja ni conectar.
    const avisoConfig = agente.id === 'codex' ? await sanearCodex() : null
    const conAviso = (r: ConexionResultado): ConexionResultado =>
      avisoConfig ? { ...r, aviso: r.aviso ? `${avisoConfig} ${r.aviso}` : avisoConfig } : r
    if (!reautorizar && conectadoAhora(agente)) return conAviso({ ok: true })

    if (agente.login === 'navegador') return conAviso(await loginNavegador(agente))

    if (!abrirVentana(agente)) {
      return { ok: false, error: `No pude abrir la ventana de ${agente.nombre}. Ábrelo una vez con «${agente.binario}» para iniciar sesión.` }
    }
    return {
      ok: false,
      pendiente: true,
      aviso: `Se abrió una ventana para autorizar ${agente.nombre} con tu plan: sigue los pasos en tu navegador. Obsicut lo detecta solo.`
    }
  } finally {
    enCurso.delete(agente.id)
  }
}
