import { spawn, type ChildProcess } from 'node:child_process'
import { unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathAmpliado } from './binarios'

/**
 * Hablar con un LLM externo. Dos caminos:
 * - API de chat compatible con OpenAI (Kimi, OpenAI, Ollama, LM Studio…), con clave.
 * - Agente CLI local (Claude Code, Kimi Code CLI…), con la suscripción del usuario.
 *
 * La clave la pasa el proceso principal; este módulo no la lee del disco ni la expone.
 * Si el modelo responde mal, lanza Error y el llamador decide qué hacer.
 */

export interface ConfigIA {
  baseUrl: string
  modelo: string
  clave: string
}

export function extraerJson(texto: string): unknown {
  // Prueba cada «{» o «[» en orden: el texto de alrededor puede traer corchetes que no son JSON
  // (un enlace en Markdown, «[nota]»…) y no por eso hay que rendirse.
  let primerError: unknown = null
  for (let i = texto.search(/[[{]/); i !== -1; ) {
    try {
      return jsonDesde(texto, i)
    } catch (e) {
      primerError ??= e
    }
    const siguiente = texto.slice(i + 1).search(/[[{]/)
    i = siguiente === -1 ? -1 : i + 1 + siguiente
  }
  throw primerError ?? new Error('La respuesta no contiene JSON.')
}

function jsonDesde(texto: string, inicio: number): unknown {
  // Recorre respetando cadenas para encontrar el cierre que empareja.
  const apertura = texto[inicio]
  const cierre = apertura === '{' ? '}' : ']'
  let profundidad = 0
  let enCadena = false
  let escapado = false
  for (let i = inicio; i < texto.length; i++) {
    const c = texto[i]
    if (enCadena) {
      if (escapado) escapado = false
      else if (c === '\\') escapado = true
      else if (c === '"') enCadena = false
      continue
    }
    if (c === '"') enCadena = true
    else if (c === apertura) profundidad++
    else if (c === cierre) {
      profundidad--
      if (profundidad === 0) return JSON.parse(texto.slice(inicio, i + 1))
    }
  }
  throw new Error('El JSON de la respuesta está incompleto.')
}

// ---------------------------------------------------------------------------
// Transporte: una sola implementación por camino, compartida por clips y receta
// ---------------------------------------------------------------------------

/**
 * Pregunta a un agente CLI local (Claude Code, Kimi Code CLI, Codex, Gemini…).
 * El prompt va por stdin para no topar con el límite de la línea de comandos de
 * Windows; la respuesta se lee de stdout. No toca claves API ni facturación por uso.
 *
 * El comando lo escribe el usuario en Ajustes (por defecto `claude -p`). Debe ser
 * un modo no interactivo que lea el prompt de stdin y escriba la respuesta en stdout.
 * Si el comando contiene `{prompt}`, el prompt se escribe en un archivo temporal y la
 * marca se sustituye por su ruta — para agentes como Kimi (`kimi -p "@{prompt}"`) que
 * toman el prompt como argumento en vez de por stdin.
 */
/** Variables extra para el proceso de un agente (p. ej. ANTHROPIC_API_KEY si paga con llave). */
let entornoAgentes: (orden: string) => Promise<Record<string, string>> = async () => ({})
export function definirEntornoAgentes(fn: (orden: string) => Promise<Record<string, string>>): void {
  entornoAgentes = fn
}
/** Las variables extra de un agente (las usa también el modo agente, que lo lanza aparte). */
export function entornoParaAgente(orden: string): Promise<Record<string, string>> {
  return entornoAgentes(orden).catch(() => ({}))
}

// ---------------------------------------------------------------------------
// Parar al agente: cada trabajo largo tiene su clave («chat:<proyecto>»,
// «creacion:<id>») y su señal. Parar corta el proceso del agente (con todo lo que
// lanzó) o la petición a la API: deja de gastar en ese mismo instante.
// ---------------------------------------------------------------------------

/** El fallo de un agente en palabras del usuario (sesión caducada, límite del plan…). */
const SESION_CAIDA = /authenticat|oauth|session expired|not logged in|unauthori[sz]ed|\b401\b|credential|please run \/?login|invalid api key/i

/** Quien quiera enterarse de que la sesión de un agente se cayó (index.ts: marca y refresca Inicio). */
let alCaerSesion: ((orden: string) => void) | null = null
export function avisarSesionCaida(cb: (orden: string) => void): void {
  alCaerSesion = cb
}

/** Como explicarFallo, pero sabiendo qué agente falló: si fue la sesión, lo avisa para reconectar. */
export function falloDeAgente(orden: string, texto: string): string {
  if (!rechazoPorPolitica(texto) && SESION_CAIDA.test(texto)) alCaerSesion?.(orden)
  return explicarFallo(texto)
}

export function explicarFallo(texto: string): string {
  const rechazo = rechazoPorPolitica(texto)
  if (rechazo) return rechazo
  if (/no longer supported for Gemini Code Assist|migrate to the Antigravity|IneligibleTier|Please set an Auth method/i.test(texto)) {
    return 'Google ya no deja usar Gemini CLI con la cuenta personal de Google (lo pasó a Antigravity). Usa Antigravity, que es de Google y entra con tu misma cuenta, o paga Gemini CLI con tu clave de AI Studio (la de Ajustes → Voz sirve).'
  }
  if (SESION_CAIDA.test(texto)) {
    return 'La sesión de tu agente caducó o se cerró. Vuelve a conectarlo en Inicio (botón «Conectar») e inténtalo otra vez.'
  }
  if (/rate.?limit|usage limit|quota|\b429\b|too many requests|limit reached/i.test(texto)) {
    // El detalle va al final: trae cuándo se renueva y Obsicut lo usa para seguir solo a esa hora.
    return `Tu agente llegó al límite de uso de su plan por ahora. Espera un rato o usa otro agente. (${texto.replace(/\s+/g, ' ').trim().slice(0, 240)})`
  }
  return texto
}

/**
 * Si el proveedor no dejó ni empezar porque su filtro de contenido rechazó el pedido (p. ej.
 * Antigravity/Google: «The prompt could not be submitted… Generative AI Prohibited Use policy»),
 * lo dice en claro y qué probar. Si no, null.
 */
export function rechazoPorPolitica(texto: string): string | null {
  if (!/prohibited use policy|could not be submitted|sensitive words|content (policy|filter)|safety (filter|policy|system)|usage polic(y|ies)|violat\w* .{0,40}polic/i.test(texto)) return null
  return 'El filtro de contenido de tu agente rechazó el pedido antes de empezar (no llegó a mirar tus archivos). ' +
    'Suele pasar con fotos de cuerpo o con palabras sobre la cara o la piel de una persona. ' +
    'Prueba a describirlo de forma más neutra (por ejemplo «que no se reconozca a la persona» en vez de hablar de su cara o su cuerpo) ' +
    'o usa otro agente (Claude Code, Codex o Kimi) para este video.'
}

export class Parado extends Error {
  constructor() {
    super('Lo paraste.')
    this.name = 'Parado'
  }
}
export const esParado = (e: unknown): boolean => e instanceof Error && e.name === 'Parado'

const trabajos = new Map<string, AbortController>()

export function empezarTrabajo(clave: string): AbortSignal {
  trabajos.get(clave)?.abort()
  const c = new AbortController()
  trabajos.set(clave, c)
  return c.signal
}
export function pararTrabajo(clave: string): boolean {
  const c = trabajos.get(clave)
  if (!c) return false
  c.abort()
  return true
}
export function terminarTrabajo(clave: string, senal: AbortSignal): void {
  if (trabajos.get(clave)?.signal === senal) trabajos.delete(clave)
}

/** Mata un proceso y sus hijos (con `shell: true` en Windows, `kill` solo mata el cmd). */
export function matarArbol(hijo: ChildProcess): void {
  if (hijo.exitCode !== null || hijo.pid === undefined) return
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(hijo.pid), '/T', '/F'], { windowsHide: true }).on('error', () => hijo.kill())
  } else {
    hijo.kill('SIGTERM')
  }
}

export async function preguntarAgente(
  prompt: string,
  comando: string,
  timeoutMs = 300_000,
  senal?: AbortSignal
): Promise<string> {
  if (senal?.aborted) throw new Parado()
  let orden = comando.trim()
  if (!orden) throw new Error('Falta el comando del agente. Revísalo en Ajustes.')
  // Marca interna: Antigravity no es un CLI de texto; se habla ACP con su servidor.
  if (orden.startsWith('antigravity:acp')) {
    const [{ preguntarAntigravity }, { opcionesAntigravity }] = await Promise.all([import('./antigravity'), import('./modelos')])
    try {
      return await preguntarAntigravity(prompt, timeoutMs, senal, opcionesAntigravity(orden))
    } catch (e) {
      if (esParado(e)) throw e
      throw new Error(falloDeAgente(orden, e instanceof Error ? e.message : String(e)))
    }
  }

  let archivoPrompt: string | null = null
  if (orden.includes('{prompt}')) {
    archivoPrompt = join(tmpdir(), `recorte-prompt-${Date.now()}.txt`)
    writeFileSync(archivoPrompt, prompt, 'utf8')
    orden = orden.replaceAll('{prompt}', `"${archivoPrompt}"`)
  }

  const extra = await entornoAgentes(orden).catch(() => ({}))
  return new Promise<string>((resolver, rechazar) => {
    const limpiar = () => {
      if (archivoPrompt) {
        try {
          unlinkSync(archivoPrompt)
        } catch {
          // El temporal se limpia solo con el tiempo; no es grave.
        }
      }
    }
    const hijo = spawn(orden, {
      windowsHide: true,
      shell: true,
      env: { ...process.env, ...extra, PATH: pathAmpliado() }
    })
    let texto = ''
    let error = ''
    let cerrado = false
    const temporizador = setTimeout(() => {
      if (!cerrado) {
        matarArbol(hijo)
        limpiar()
        rechazar(new Error(`El agente tardó demasiado (${Math.round(timeoutMs / 1000)} s): ${orden}`))
      }
    }, timeoutMs)
    const alParar = () => {
      if (cerrado) return
      cerrado = true
      clearTimeout(temporizador)
      matarArbol(hijo)
      limpiar()
      rechazar(new Parado())
    }
    senal?.addEventListener('abort', alParar, { once: true })

    hijo.stdout.on('data', (b: Buffer) => (texto += b.toString('utf8')))
    hijo.stderr.on('data', (b: Buffer) => (error += b.toString('utf8')))
    hijo.on('error', () => {
      clearTimeout(temporizador)
      limpiar()
      rechazar(
        new Error(
          `No pude lanzar «${orden}». Comprueba que el agente está instalado y que has iniciado sesión en él.`
        )
      )
    })
    // Si el agente deja un proceso de fondo con su salida abierta, 'close' no llega hasta que
    // ese proceso acaba: al salir el agente se espera un respiro y se da por terminado.
    hijo.on('exit', (codigo) => setTimeout(() => terminar(codigo), 1500))
    hijo.on('close', (codigo) => terminar(codigo))
    const terminar = (codigo: number | null) => {
      senal?.removeEventListener('abort', alParar)
      if (cerrado) return
      cerrado = true
      clearTimeout(temporizador)
      limpiar()
      if (codigo === 0 && texto.trim()) resolver(texto)
      else {
        // Lo que dijo el agente al fallar (o lo último que imprimió), y qué se lanzó: sin eso
        // «terminó con código 1» no sirve para saber qué pasó.
        const dijo = (error.trim() || texto.trim()).slice(-300)
        rechazar(new Error(dijo ? falloDeAgente(orden, dijo) : `El agente («${orden.slice(0, 80)}») terminó con código ${codigo} sin decir nada.`))
      }
    }
    if (archivoPrompt) {
      hijo.stdin.end()
    } else {
      hijo.stdin.write(prompt, 'utf8')
      hijo.stdin.end()
    }
  })
}

/** Pregunta a una API de chat compatible con OpenAI. Timeout de 120 s. Con `imagenes`
 *  (rutas absolutas a JPG/PNG) manda contenido multimodal con `image_url` en base64. */
export async function preguntarApi(
  promptSistema: string,
  promptUsuario: string,
  config: ConfigIA,
  senal?: AbortSignal,
  imagenes?: string[]
): Promise<string> {
  if (senal?.aborted) throw new Parado()
  const base = config.baseUrl.replace(/\/+$/, '')
  const controlador = new AbortController()
  const temporizador = setTimeout(() => controlador.abort(), 120_000)
  const alParar = () => controlador.abort()
  senal?.addEventListener('abort', alParar, { once: true })

  // Contenido del usuario: texto solo, o texto + imágenes (modelos con visión).
  let contenidoUsuario: unknown = promptUsuario
  if (imagenes?.length) {
    const partes: unknown[] = [{ type: 'text', text: promptUsuario }]
    const { readFileSync } = await import('node:fs')
    for (const ruta of imagenes.slice(0, 8)) {
      try {
        const b64 = readFileSync(ruta).toString('base64')
        const tipo = /\.png$/i.test(ruta) ? 'image/png' : /\.webp$/i.test(ruta) ? 'image/webp' : 'image/jpeg'
        partes.push({ type: 'image_url', image_url: { url: `data:${tipo};base64,${b64}` } })
      } catch {
        // Si una imagen no se puede leer, va sin ella.
      }
    }
    if (partes.length > 1) contenidoUsuario = partes
  }

  try {
    const respuesta = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      signal: controlador.signal,
      headers: {
        'Content-Type': 'application/json',
        // Identificación honesta: algunos planes (p. ej. Kimi Code) filtran por cliente.
        'User-Agent': 'Recorte/0.1.0',
        Authorization: `Bearer ${config.clave}`
      },
      body: JSON.stringify({
        model: config.modelo,
        temperature: 0.4,
        messages: [
          { role: 'system', content: promptSistema },
          { role: 'user', content: contenidoUsuario }
        ]
      })
    })

    if (!respuesta.ok) {
      const detalle = (await respuesta.text()).slice(0, 300)
      throw new Error(`El proveedor respondió ${respuesta.status}: ${detalle}`)
    }

    const datos = (await respuesta.json()) as {
      choices?: { message?: { content?: string } }[]
    }
    const contenido = datos.choices?.[0]?.message?.content
    if (!contenido) throw new Error('La respuesta del modelo vino vacía.')
    return contenido
  } catch (error) {
    if (senal?.aborted) throw new Parado()
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('El modelo tardó demasiado (120 s). Prueba con un modelo más rápido.')
    }
    throw error
  } finally {
    clearTimeout(temporizador)
    senal?.removeEventListener('abort', alParar)
  }
}
