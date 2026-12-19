import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, copyFileSync, writeFileSync, renameSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { app } from 'electron'
import { chromium, type Browser, type Page } from 'playwright-core'
import { limpiarVozAgotada } from './uso'
import { carpetaPerfil, edgeExe, navegadorGoogle, perfilDeLaVoz } from './edgeperfil'

/**
 * La voz de Gemini con la cuenta de Google del usuario, sin llave de API: se genera
 * en la página «Generate speech» de AI Studio, como la generaría él a mano, con la
 * cuota gratis de la página.
 *
 * Google no deja iniciar sesión dentro de una app, así que la entrada es en el Edge
 * del sistema con un perfil propio de Obsicut (`<userData>/voz/perfil`), y el trabajo
 * (leer la cuenta, generar) se hace en ese mismo Edge sin ventana, por CDP con
 * playwright-core. La sesión vive solo en ese perfil: ningún agente la ve.
 */

const PUERTO = 9336
const URL_VOZ = 'https://aistudio.google.com/generate-speech'
const ENTRAR = `https://accounts.google.com/ServiceLogin?continue=${encodeURIComponent(URL_VOZ)}`
/** La primera vez, AI Studio manda a aceptar sus términos antes de dejar generar. */
const BIENVENIDA = /^https:\/\/aistudio\.google\.com\/(onboarding|welcome)\b/

export interface EstadoVozGoogle {
  correo: string | null
  conectando: boolean
  navegador: string | null
  /** Con qué navegador se entra (Chrome, Edge, Brave…) y si es el predeterminado del usuario. */
  nombreNavegador?: string
  predeterminado?: boolean
  /** El predeterminado no se puede usar (Firefox, Safari): cuál es. */
  noCompatible?: string
  error?: string
}

const carpeta = () => join(app.getPath('userData'), 'voz')
const perfil = () => carpetaPerfil(join(carpeta(), 'perfil'))
/** El nombre del navegador con que se entra (el predeterminado del usuario, o Edge o Chrome). */
const navegador = () => navegadorGoogle()?.nombre ?? 'el navegador'
const archivoCuenta = () => join(carpeta(), 'cuenta.json')

let correo: string | null = null
let conectando = false
let error: string | undefined
try {
  correo = JSON.parse(readFileSync(archivoCuenta(), 'utf8')).correo ?? null
} catch {
  // Aún no se conectó.
}

function guardarCuenta() {
  mkdirSync(carpeta(), { recursive: true })
  writeFileSync(archivoCuenta(), JSON.stringify({ correo }, null, 2))
}

export function estadoVozGoogle(): EstadoVozGoogle {
  const nav = navegadorGoogle()
  return {
    correo,
    conectando,
    navegador: edgeExe(),
    ...(nav ? { nombreNavegador: nav.nombre, predeterminado: nav.predeterminado, ...(nav.noCompatible ? { noCompatible: nav.noCompatible } : {}) } : {}),
    ...(error ? { error } : {})
  }
}

export { edgeExe }

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const responde = () => fetch(`http://127.0.0.1:${PUERTO}/json/version`).then((r) => r.ok, () => false)

/** Pestañas del Edge del perfil, por su URL. */
async function pestanas(): Promise<{ type: string; url: string }[]> {
  const r = await fetch(`http://127.0.0.1:${PUERTO}/json/list`)
  return r.ok ? ((await r.json()) as { type: string; url: string }[]) : []
}
const conVentana = () => pestanas().then((l) => l.some((t) => t.type === 'page'), () => false)
const enAIStudio = () =>
  pestanas().then(
    (l) => l.some((t) => t.type === 'page' && t.url.startsWith('https://aistudio.google.com/') && !BIENVENIDA.test(t.url)),
    () => false
  )

/** Abre el Edge del perfil: con ventana para entrar con Google, sin ventana para trabajar. */
async function lanzarEdge(ventana: boolean): Promise<void> {
  if (await responde()) return
  const exe = edgeExe()
  if (!exe) throw new Error('No encuentro un navegador que Obsicut pueda usar para entrar con Google (Chrome, Edge, Brave, Vivaldi u Opera).')
  mkdirSync(perfil(), { recursive: true })
  const args = [
    `--remote-debugging-port=${PUERTO}`,
    `--user-data-dir=${perfil()}`,
    '--no-first-run',
    '--no-default-browser-check',
    ...(ventana ? [ENTRAR] : ['--headless=new', '--mute-audio', '--disable-blink-features=AutomationControlled', '--window-size=1366,900', 'about:blank'])
  ]
  spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: !ventana }).unref()
  for (let i = 0; i < 40 && !(await responde()); i++) await espera(500)
  if (!(await responde())) throw new Error(`${navegador()} no respondió al abrirlo.`)
}

/** Conecta playwright al Edge del perfil (lo abre sin ventana si hace falta). */
async function abrirEdge(): Promise<Browser> {
  await lanzarEdge(false)
  return chromium.connectOverCDP(`http://127.0.0.1:${PUERTO}`, { timeout: 15_000 })
}

/** Cierra el Edge del perfil entero (la sesión queda en el perfil). */
async function cerrarEdge(): Promise<void> {
  try {
    const b = await chromium.connectOverCDP(`http://127.0.0.1:${PUERTO}`, { timeout: 15_000 })
    // Con tope: un Edge que ya se está cerrando puede no contestar nunca.
    await Promise.race([(await b.newBrowserCDPSession()).send('Browser.close'), espera(5_000)])
  } catch {
    // Ya estaba cerrado.
  }
  for (let i = 0; i < 20 && (await responde()); i++) await espera(250)
}

/** ¿El perfil tiene sesión de Google? La cookie SAPISID lo delata. */
async function sesionEnEdge(): Promise<boolean> {
  try {
    const b = await chromium.connectOverCDP(`http://127.0.0.1:${PUERTO}`, { timeout: 15_000 })
    try {
      const { cookies } = await (await b.newBrowserCDPSession()).send('Storage.getCookies')
      return (cookies as { name: string; domain: string }[]).some(
        (c) => c.name === 'SAPISID' && c.domain.replace(/^\./, '') === 'google.com'
      )
    } finally {
      await b.close()
    }
  } catch {
    return false
  }
}

/** El correo de la cuenta, del botón de cuenta de AI Studio («Cuenta de Google: Nombre (correo)»). */
async function correoDe(page: Page): Promise<string | null> {
  const etiqueta = await page
    .locator('button[aria-label*="@"]')
    .first()
    .getAttribute('aria-label', { timeout: 15_000 })
    .catch(() => null)
  return etiqueta?.match(/\(([^()\s]+@[^()\s]+)\)/)?.[1] ?? null
}

/**
 * El navegador sin ventana se presenta como «HeadlessChrome», y Google puede responder 403 a ese nombre aunque la cuenta
 * esté bien: se le pone el nombre normal del navegador.
 */
async function sinRastroDeSinVentana(page: Page): Promise<void> {
  try {
    const ua = await page.evaluate(() => navigator.userAgent)
    if (!/Headless/i.test(ua)) return
    const cdp = await page.context().newCDPSession(page)
    const version = ua.match(/Chrome\/([\d.]+)/)?.[1] ?? ''
    const mayor = version.split('.')[0]
    const plataforma = /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'macOS' : 'Linux'
    await cdp.send('Emulation.setUserAgentOverride', {
      userAgent: ua.replace(/Headless/gi, ''),
      // Las pistas «sec-ch-ua» también dicen «HeadlessChrome»: se ponen las normales.
      ...(mayor
        ? {
            userAgentMetadata: {
              brands: [{ brand: 'Chromium', version: mayor }, { brand: 'Google Chrome', version: mayor }, { brand: 'Not.A/Brand', version: '99' }],
              fullVersion: version,
              platform: plataforma,
              platformVersion: '',
              architecture: 'x86',
              model: '',
              mobile: false
            }
          }
        : {})
    })
  } catch {
    // Sin el ajuste se intenta igual.
  }
}

/** Deja una página de AI Studio con diálogo nuevo y devuelve su caja de texto. */
async function abrirDialogo(page: Page) {
  await page.goto(URL_VOZ, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {})
  if (BIENVENIDA.test(page.url())) {
    throw new Error('AI Studio pide aceptar sus términos la primera vez: pulsa «Conectar con Google» y acéptalos en la ventana que se abre.')
  }
  if (page.url().startsWith('https://accounts.google.com/')) {
    // La sesión guardada ya no vale (cambió la contraseña, se cerró en otro sitio): la cuenta deja de contar como
    // conectada, para que la app ofrezca volver a entrar en vez de quedarse a medias.
    if (correo) {
      correo = null
      guardarCuenta()
    }
    throw new SesionPerdida()
  }
  const visto = await correoDe(page)
  if (visto && visto !== correo) {
    correo = visto
    guardarCuenta()
  }
  const caja = page.locator('textarea[aria-label="Speech block text"]').first()
  if (!(await caja.isVisible().catch(() => false))) {
    await page.getByText('Create new dialog', { exact: true }).first().click({ timeout: 30_000 })
  }
  await caja.waitFor({ timeout: 20_000 })
  return caja
}

/** Google pide volver a entrar: la sesión del perfil ya no vale. */
class SesionPerdida extends Error {
  constructor() {
    super('La sesión de Google se perdió (¿cambiaste la contraseña?). Vuelve a conectar tu cuenta.')
  }
}

/**
 * Borra la sesión de Google de la voz: cierra el navegador y quita el perfil entero de Obsicut. Borrar solo las cookies
 * no bastaba: Chrome, con la cuenta guardada en el perfil, las vuelve a crear unos segundos después.
 */
async function borrarSesion(): Promise<void> {
  await cerrarEdge()
  const ruta = perfil()
  try {
    rmSync(ruta, { recursive: true, force: true, maxRetries: 20, retryDelay: 300 })
  } catch {
    // Algún archivo sigue en uso: se aparta la carpeta, y el próximo ingreso empieza con una nueva.
    renameSync(ruta, `${ruta}-viejo-${Date.now()}`)
  }
}

const hablante = (page: Page) => page.locator('button:has-text("Speaker 1")').first()

/** Pone la voz `nombre` en el panel del hablante (la busca por su nombre). */
async function ponerVoz(page: Page, nombre: string): Promise<void> {
  const puesta = (await hablante(page).innerText()).match(/Speaker 1\s*-\s*(\S+)/)?.[1] ?? ''
  if (puesta.toLowerCase() === nombre.toLowerCase()) return
  await hablante(page).click()
  const panel = page.locator('.cdk-overlay-pane').filter({ hasText: 'Speaker settings' }).last()
  await panel.waitFor({ timeout: 15_000 })
  try {
    await panel.locator('input[aria-label="Search voices"]').fill(nombre)
    const seguro = nombre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    await panel.locator('button[aria-label]').filter({ hasText: new RegExp(`^\\s*${seguro}\\b`, 'i') }).first().click({ timeout: 15_000 })
    await page.waitForTimeout(500)
  } finally {
    await page.keyboard.press('Escape').catch(() => {})
  }
}

/**
 * Genera el WAV en AI Studio con la cuenta conectada: pega el texto, pone la voz,
 * Run, espera a que el audio termine de llegar y lo baja a `salida`.
 */
/** En el Edge compartido del perfil, en su propia pestaña: Flow puede estar generando a la vez en otra. */
export function generarVozGoogle(texto: string, voz: string, salida: string): Promise<void> {
  const perfilVoz = perfilDeLaVoz()
  return perfilVoz.enEdge((b) => generarVozGoogleYa(b, perfilVoz.enDescarga, texto, voz, salida))
}

async function generarVozGoogleYa(
  b: Browser,
  enDescarga: <T>(fn: () => Promise<T>) => Promise<T>,
  texto: string,
  voz: string,
  salida: string
): Promise<void> {
  if (!correo) throw new Error('Conecta tu cuenta de Google para generar la voz sin llave.')
  // Cada frase baja a su propia carpeta: si Edge aún escribe una descarga anterior, no se pisan (antes, la carpeta
  // compartida no se podía borrar —«directorio no vacío»— y la frase fallaba entera).
  const descargas = join(carpeta(), 'descargas')
  limpiarDescargasViejas(descargas)
  const bajada = join(descargas, randomUUID().slice(0, 8))
  const page = await b.contexts()[0].newPage()
  try {
    await sinRastroDeSinVentana(page)
    const caja = await abrirDialogo(page)
    await ponerVoz(page, voz)
    await caja.fill(texto)
    mkdirSync(bajada, { recursive: true })

    const respuesta = page.waitForResponse((r) => r.url().includes('MakerSuiteService/GenerateContent'), { timeout: 15 * 60_000 })
    await page.locator('button:has-text("Run")').last().click()
    const r = await respuesta
    if (r.status() !== 200) {
      // Solo el 429 es de cuota: con otro número, decirlo confundía («se acabó» sin haberla usado).
      const cuerpo = r.status() === 429 ? '' : await r.text().then((t) => t.replace(/\s+/g, ' ').slice(0, 200), () => '')
      const consejo = r.status() === 429 ? 'Si es la cuota del día, prueba mañana o usa la llave de AI Studio.' : 'No es la cuota: prueba otra vez y, si sigue, sal y vuelve a conectar la cuenta en Ajustes → Voz, o pega una llave de AI Studio.'
      throw new Error(`AI Studio no generó la voz (${r.status()}). ${consejo}${cuerpo ? ` Google dijo: ${cuerpo}` : ''}`)
    }
    const corte = await r.finished()
    if (corte) throw new Error('AI Studio cortó la voz a medias. Inténtalo una vez más.')

    // El botón Download sale antes de que el audio esté completo: se repite hasta que baje.
    // AI Studio sale en el idioma de la cuenta: en español el botón dice «Descargar».
    const bajar = page.getByRole('button', { name: /Download|Descargar/i }).first()
    await bajar.waitFor({ timeout: 120_000 })
    // La carpeta de descargas es de todo el navegador: en su turno, para no pisar a Flow.
    const wav = await enDescarga(async () => {
      const cdp = await b.newBrowserCDPSession()
      try {
        await cdp.send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: bajada, eventsEnabled: true })
        let w: string | null = null
        for (let i = 0; i < 10 && !w; i++) {
          await page.mouse.move(5, 5)
          await bajar.click({ force: true })
          for (let k = 0; k < 20 && !w; k++) {
            await espera(300)
            w = await descargaCompleta(bajada)
          }
        }
        return w
      } finally {
        await cdp.detach().catch(() => {})
      }
    })
    if (!wav) throw new Error('El WAV de AI Studio no bajó.')
    mkdirSync(dirname(salida), { recursive: true })
    copyFileSync(wav, salida)
  } finally {
    try {
      rmSync(bajada, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    } catch {
      // Si Edge aún la tiene abierta, se borra en la próxima frase (limpiarDescargasViejas).
    }
    await page.close().catch(() => {})
  }
}

/**
 * Un WAV ya bajado del todo: no el temporal de Edge (.crdownload) y con el tamaño quieto entre dos miradas (si sigue
 * creciendo, aún se está escribiendo).
 */
async function descargaCompleta(carpeta: string): Promise<string | null> {
  const lista = (): { ruta: string; tam: number }[] => {
    try {
      return readdirSync(carpeta)
        .filter((f) => !/\.(crdownload|tmp|partial)$/i.test(f))
        .map((f) => ({ ruta: join(carpeta, f), tam: statSync(join(carpeta, f)).size }))
        .filter((x) => x.tam > 44)
    } catch {
      return []
    }
  }
  const antes = lista()
  if (!antes.length) return null
  await espera(250)
  const ahora = lista()
  const quieto = antes.find((a) => ahora.some((x) => x.ruta === a.ruta && x.tam === a.tam))
  return quieto?.ruta ?? null
}

/** Borra las carpetas de descarga de frases de hace más de una hora (las que Edge no dejó borrar). */
function limpiarDescargasViejas(descargas: string): void {
  try {
    for (const n of readdirSync(descargas)) {
      const ruta = join(descargas, n)
      try {
        if (Date.now() - statSync(ruta).mtimeMs > 3_600_000) rmSync(ruta, { recursive: true, force: true })
      } catch {
        // En uso: la próxima vez.
      }
    }
  } catch {
    // Aún no existe.
  }
}

/**
 * Conecta la cuenta de Google: abre el Edge del perfil con la página de entrada y
 * espera (hasta 10 min) a que la pestaña llegue a AI Studio con sesión. Se cierra
 * solo al conseguirlo; si cierras la ventana antes, se cancela.
 */
export async function conectarVozGoogle(): Promise<EstadoVozGoogle> {
  if (conectando) return estadoVozGoogle()
  return perfilDeLaVoz().enTurno(conectarVozGoogleYa)
}

async function conectarVozGoogleYa(): Promise<EstadoVozGoogle> {
  if (conectando) return estadoVozGoogle()
  limpiarVozAgotada()
  if (!edgeExe()) {
    error = 'No encuentro un navegador que Obsicut pueda usar para entrar con Google (Chrome, Edge, Brave, Vivaldi u Opera).'
    return estadoVozGoogle()
  }
  conectando = true
  error = undefined
  try {
    // Si el perfil ya tiene la sesión, basta con leer la cuenta.
    await lanzarEdge(false)
    let limpiar = false
    if (await sesionEnEdge()) {
      let fallo: unknown = null
      const b = await abrirEdge()
      try {
        const page = await b.contexts()[0].newPage()
        await abrirDialogo(page)
      } catch (e) {
        fallo = e
      } finally {
        await b.close()
      }
      if (!fallo && correo) {
        await cerrarEdge()
        return estadoVozGoogle()
      }
      // La sesión guardada ya no sirve (contraseña cambiada, sesión cerrada en otro equipo, otra cuenta): se borra y se
      // entra de nuevo con la ventana. Si solo faltaban los términos de AI Studio, la sesión se queda y la ventana
      // sirve para aceptarlos.
      if (!(fallo instanceof Error && /términos/.test(fallo.message))) {
        await borrarSesion()
        limpiar = true
      }
    }
    // Sin una sesión que sirva, la cuenta de antes ya no cuenta como conectada (hasta que se entre de nuevo).
    if (correo) {
      correo = null
      guardarCuenta()
    }
    await cerrarEdge()
    await lanzarEdge(true)
    // Por si Edge no llegó a guardar el borrado: en la ventana ya abierta se borra otra vez y se vuelve a la entrada.
    if (limpiar) {
      // Con un tope: si el usuario cierra la ventana a mitad, no se queda esperando.
      const otraVez = (async () => {
        const b = await chromium.connectOverCDP(`http://127.0.0.1:${PUERTO}`, { timeout: 15_000 })
        try {
          await (await b.newBrowserCDPSession()).send('Storage.clearCookies')
          const pagina = b.contexts()[0]?.pages()[0]
          await pagina?.goto(ENTRAR, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => {})
        } finally {
          void b.close().catch(() => {})
        }
      })().catch(() => {})
      await Promise.race([otraVez, espera(35_000)])
    }
    // Google pone la sesión al llegar a AI Studio; se piden unos segundos seguidos ahí.
    let sesion = false
    for (let i = 0, seguidas = 0; i < 400 && !sesion; i++) {
      await espera(1500)
      if (!(await conVentana())) break
      seguidas = (await enAIStudio()) && (await sesionEnEdge()) ? seguidas + 1 : 0
      sesion = seguidas >= 3
    }
    if (!sesion) throw new Error(`No entraste con Google en la ventana de ${navegador()}. Vuelve a intentarlo.`)
    const b = await abrirEdge().catch(() => null)
    if (b) {
      try {
        const page = await b.contexts()[0].newPage()
        await abrirDialogo(page)
      } finally {
        await b.close()
      }
    }
    await cerrarEdge()
    if (!correo) throw new Error('AI Studio no abrió con tu cuenta de Google.')
    return estadoVozGoogle()
  } catch (e) {
    error = e instanceof Error ? e.message : String(e)
    await cerrarEdge().catch(() => {})
    return estadoVozGoogle()
  } finally {
    conectando = false
  }
}

/** El correo de la cuenta de la voz (para Flow, que genera con ella). */
export const correoVozGoogle = (): string | null => correo

/**
 * Desconecta la cuenta: la olvida y cierra su sesión en el perfil de Edge, así la próxima vez se puede entrar con
 * otra cuenta (o con la misma y su contraseña nueva) desde cero.
 */
export async function desconectarVozGoogle(): Promise<EstadoVozGoogle> {
  correo = null
  error = undefined
  guardarCuenta()
  limpiarVozAgotada()
  if (!edgeExe()) return estadoVozGoogle()
  await perfilDeLaVoz()
    .enTurno(borrarSesion)
    .catch(() => {
      error = 'No pude cerrar la sesión del todo. Cierra Obsicut, vuelve a abrirlo y pulsa «Salir» otra vez.'
    })
  return estadoVozGoogle()
}

// `homedir` queda referenciado para futuras rutas de perfil en Mac/Linux.
void homedir
