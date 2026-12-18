import { app, BrowserWindow } from 'electron'
import electronUpdater from 'electron-updater'
import { appendFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { bajarConHuella, huellaEnYml, paqueteDe, prepararDesdeDmg, reemplazarAlSalir, problemaInstalacion } from './actualizarmac'
import type { EstadoActualizacion } from '../shared/api'

/**
 * Actualizaciones desde GitHub Releases (electron-updater). Al abrir la app, y cada
 * cuatro horas, mira si hay una versión publicada más nueva; si la hay, la baja en
 * segundo plano y avisa al usuario para que reinicie y la instale (si no, se instala
 * sola al cerrar). Solo en la app instalada: en desarrollo no hay nada que actualizar.
 *
 * Para publicar una versión: `npm version patch` y `git push --follow-tags`; el workflow
 * compila el instalador y crea el release (ver docs/ARQUITECTURA.md).
 */

const { autoUpdater } = electronUpdater
const CADA = 4 * 60 * 60_000
/**
 * En Mac, sin la firma de Apple el actualizador de siempre no puede: Obsicut baja el .dmg él mismo y, al reiniciar, cambia
 * la app (ver actualizarmac.ts). Si no se puede (una carpeta sin permiso), avisa y la versión nueva se baja a mano.
 */
const ES_MAC = process.platform === 'darwin'
const API_ULTIMA = 'https://api.github.com/repos/reninn34-arch/recorte/releases/latest'
/** Los archivos de cada versión (latest.yml, el instalador): responden aunque la página de GitHub falle. */
const ARCHIVOS = 'https://github.com/reninn34-arch/recorte/releases'
/** Tras un fallo de GitHub o de la red, se vuelve a mirar a los 10 minutos (no a las 4 horas). */
const REINTENTO = 10 * 60_000
let reintento: ReturnType<typeof setTimeout> | null = null
/** El resumen de las notas que dio la API (el latest.yml no las trae). */
let notasApi: string | undefined
type Release = { tag_name?: string; body?: string; assets?: { name: string; browser_download_url?: string }[] }
const carpetaBajada = () => join(app.getPath('userData'), 'actualizacion')
/** El .dmg ya bajado y comprobado de la versión nueva (Mac). */
let dmgListo: string | null = null

let estado: EstadoActualizacion = { fase: 'nada', version: app.getVersion() }

/** El error del actualizador, en palabras del usuario. */
function explicar(e: unknown): string {
  const t = e instanceof Error ? e.message : String(e)
  if (t === PUBLICANDO_MAC) return 'la versión para Mac sigue en publicación. Volveré a buscarla en diez minutos'
  if (sinRed(t)) return 'sin conexión a internet; lo vuelvo a intentar solo en unos minutos'
  if (pasajero(t)) return 'GitHub no responde ahora mismo; lo vuelvo a intentar solo en unos minutos'
  if (/\b404\b/.test(t)) return 'todavía no hay versiones publicadas'
  return t.split(String.fromCharCode(10))[0].slice(0, 200)
}

function sinRed(t: string): boolean {
  return /ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ECONNRESET|EAI_AGAIN|fetch failed|terminated|timed out|socket hang up|net::/i.test(t)
}

const PUBLICANDO_MAC = 'Publicación de Mac en curso'
function pasajero(t: string): boolean {
  return t === PUBLICANDO_MAC || sinRed(t) || /\b(5\d\d|429)\b/.test(t)
}

/** Si el fallo es pasajero (GitHub a veces da 502/504 un momento), espera un poco y prueba otra vez. */
async function conReintento(hacer: () => Promise<void>): Promise<void> {
  try {
    await hacer()
  } catch (e) {
    if (!pasajero(e instanceof Error ? e.message : String(e))) throw e
    await new Promise((ok) => setTimeout(ok, 5_000))
    await hacer()
  }
}

/** La última versión publicada, según la API de GitHub (no según su página, que a veces falla con 504). */
async function ultimaVersion(): Promise<Release> {
  const r = await fetch(API_ULTIMA, { signal: AbortSignal.timeout(30_000), headers: { 'User-Agent': `Recorte/${app.getVersion()}`, Accept: 'application/vnd.github+json' } })
  if (!r.ok) throw new Error(`GitHub respondió ${r.status}`)
  return (await r.json()) as Release
}

/**
 * Windows: electron-updater, pero leyendo los archivos de la versión publicada en vez de la página «latest» de GitHub
 * (que da 504 cuando GitHub anda mal, aunque los archivos respondan). Si la API tampoco contesta, los toma de
 * `latest/download`, que lleva a los de la última versión.
 */
async function revisarWindows(): Promise<void> {
  let carpeta = `${ARCHIVOS}/latest/download`
  try {
    const rel = await ultimaVersion()
    if (rel.tag_name) {
      carpeta = `${ARCHIVOS}/download/${rel.tag_name}`
      notasApi = resumenNotas(rel.body)
    }
  } catch {
    // Sin la API: se queda con latest/download.
  }
  autoUpdater.setFeedURL({ provider: 'generic', url: carpeta })
  await autoUpdater.checkForUpdates()
}

/** Avisa del fallo y, si es pasajero, vuelve a mirar en unos minutos. */
function fallo(e: unknown): void {
  avisar({ fase: 'error', error: explicar(e) })
  if (ES_MAC && pasajero(e instanceof Error ? e.message : String(e))) registrarMac(explicar(e))
  if (reintento || !pasajero(e instanceof Error ? e.message : String(e))) return
  reintento = setTimeout(() => {
    reintento = null
    void buscarActualizacion()
  }, REINTENTO)
}

/** La primera frase de las notas del release (vienen en HTML o Markdown). */
function resumenNotas(notas: unknown): string | undefined {
  const texto = (Array.isArray(notas) ? notas.map((n) => (n as { note?: string }).note ?? '').join(' ') : typeof notas === 'string' ? notas : '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[*_`#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!texto) return undefined
  const frase = texto.split(/(?<=[.!?])\s/)[0]
  return frase.slice(0, 180)
}

function avisar(cambio: Partial<EstadoActualizacion>): void {
  estado = { ...estado, ...cambio }
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send('actualizacion', estado)
}

export function estadoActualizacion(): EstadoActualizacion {
  return estado
}

export async function buscarActualizacion(): Promise<EstadoActualizacion> {
  if (!app.isPackaged) {
    avisar({ fase: 'desarrollo' })
    return estado
  }
  if (estado.fase === 'bajando' || estado.fase === 'lista' || estado.fase === 'buscando') return estado
  try {
    avisar({ fase: 'buscando', error: undefined })
    await conReintento(ES_MAC ? revisarMac : revisarWindows)
  } catch (e) {
    fallo(e)
  }
  return estado
}

/** «1.2.10» es más nueva que «1.2.9» (número a número). */
export function esMasNueva(nueva: string, actual: string): boolean {
  const a = nueva.replace(/^v/, '').split('.').map((x) => Number.parseInt(x, 10) || 0)
  const b = actual.replace(/^v/, '').split('.').map((x) => Number.parseInt(x, 10) || 0)
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0)
  return false
}

function manual(error: string): void {
  avisar({ fase: 'manual', error })
  registrarMac(error)
}

function registrarMac(error: string): void {
  try {
    // Solo mensajes propios, sin rutas, URL ni datos del proyecto.
    appendFileSync(join(app.getPath('userData'), 'actualizaciones.log'), `${new Date().toISOString()} ${estado.version} -> ${estado.nueva ?? '?'} ${error}\n`)
  } catch { /* El aviso sigue disponible aunque el disco esté lleno. */ }
}

async function revisarMac(): Promise<void> {
  const rel = await ultimaVersion()
  const nueva = (rel.tag_name ?? '').replace(/^v/, '')
  // El .dmg de esta Mac (chip Apple o Intel) y el latest-mac.yml con su huella: los de Mac se suben un rato después que
  // el de Windows, y hasta que estén no hay nada que ofrecer.
  const arq = process.arch === 'arm64' ? 'arm64' : 'x64'
  const assets = (rel.assets ?? []) as { name: string; browser_download_url?: string }[]
  // Desde la 0.9.0 el .dmg se llama Obsicut-Mac-…; las versiones anteriores lo publicaban como Recorte-Mac-….
  const dmg = assets.find((x) => x.name === `Obsicut-Mac-${arq}.dmg`) ?? assets.find((x) => x.name === `Recorte-Mac-${arq}.dmg`)
  const nombre = dmg?.name ?? `Obsicut-Mac-${arq}.dmg`
  const yml = (rel.assets ?? []).find((x) => x.name === 'latest-mac.yml') as { name: string; browser_download_url?: string } | undefined
  if (!nueva || !esMasNueva(nueva, app.getVersion())) {
    avisar({ fase: 'al-dia', revisado: Date.now() })
    return
  }
  const notas = resumenNotas(rel.body)
  const paquete = paqueteDe(app.getPath('exe'))
  avisar({ nueva, notas })
  if (!dmg?.browser_download_url || !yml?.browser_download_url) {
    // Windows se publica antes que Mac. No ofrecer una descarga incompleta.
    throw new Error(PUBLICANDO_MAC)
  }
  const problema = problemaInstalacion(paquete)
  if (problema) return manual(problema)
  // Se baja sola y, comprobada, queda lista para «Reiniciar y actualizar» (como en Windows).
  try {
    const respuesta = await fetch(yml.browser_download_url, { signal: AbortSignal.timeout(30_000), headers: { 'User-Agent': 'Obsicut' } })
    if (!respuesta.ok) throw new Error(`GitHub respondió ${respuesta.status}`)
    const textoYml = await respuesta.text()
    const huella = huellaEnYml(textoYml, nombre)
    if (!huella) throw new Error('El release no trae la huella del .dmg.')
    mkdirSync(carpetaBajada(), { recursive: true })
    const destino = join(carpetaBajada(), `Obsicut-Mac-${nueva}.dmg`)
    if (dmgListo !== destino || !existsSync(destino)) {
      avisar({ fase: 'bajando', nueva, pct: 0, notas })
      let ultimo = 0
      await bajarConHuella(dmg.browser_download_url, destino, huella, (p) => {
        const pct = Math.round(p * 100)
        if (pct !== ultimo) avisar({ fase: 'bajando', pct: (ultimo = pct) })
      })
      dmgListo = destino
    }
    avisar({ fase: 'lista', nueva, pct: 100, notas })
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : String(e)
    if (pasajero(mensaje)) throw e
    manual(/huella/.test(mensaje) ? 'No se pudo comprobar la integridad de la descarga. Se detuvo la instalación.'
      : /ENOSPC/.test(mensaje) ? 'Libera espacio en el disco y vuelve a intentarlo.'
      : /EACCES|EPERM/.test(mensaje) ? 'No hay permiso para guardar la descarga.'
      : 'No se pudo descargar la actualización. Comprueba la conexión y vuelve a intentarlo.')
  }
}

/** Mac: saca la app del .dmg, deja el cambio preparado para cuando Obsicut se cierre y se cierra. */
let instalando = false
async function instalarEnMac(): Promise<void> {
  if (instalando) return
  instalando = true
  const paquete = paqueteDe(app.getPath('exe'))
  try {
    if (!dmgListo || !existsSync(dmgListo) || !paquete) throw new Error('No hay versión bajada.')
    const nueva = await prepararDesdeDmg(dmgListo, paquete)
    reemplazarAlSalir(paquete, nueva, process.pid)
    app.quit()
  } catch (e) {
    instalando = false
    dmgListo = null
    const mensaje = e instanceof Error ? e.message : ''
    manual(/firma/.test(mensaje) ? 'La firma de la actualización no es válida. Se conservó tu versión.'
      : /copiar/.test(mensaje) ? 'No se pudo copiar Obsicut. Revisa el espacio y los permisos de Aplicaciones.'
      : 'No se pudo abrir o preparar el instalador. Vuelve a descargarlo con Reintentar.')
  }
}

/** Mac: borra los .dmg de versiones que ya no son nuevas (la que se instaló, o una anterior). */
function limpiarBajadas(): void {
  try {
    for (const f of readdirSync(carpetaBajada())) {
      const v = /^(?:Obsicut|Recorte)-Mac-(.+).dmg$/.exec(f)?.[1]
      if (!v || !esMasNueva(v, app.getVersion())) rmSync(join(carpetaBajada(), f), { force: true })
    }
  } catch {
    // Sin carpeta: nada que limpiar.
  }
}

export function instalarActualizacion(): void {
  if (estado.fase !== 'lista') return
  if (ES_MAC) {
    void instalarEnMac()
    return
  }
  // Cierra y abre el instalador en silencio; al terminar, vuelve a abrir Obsicut.
  setImmediate(() => autoUpdater.quitAndInstall(true, true))
}

export function prepararActualizaciones(): void {
  if (!app.isPackaged) return
  if (ES_MAC) {
    limpiarBajadas()
    setTimeout(() => void buscarActualizacion(), 8_000)
    setInterval(() => void buscarActualizacion(), CADA)
    return
  }
  autoUpdater.autoDownload = !ES_MAC
  autoUpdater.autoInstallOnAppQuit = !ES_MAC
  autoUpdater.on('update-available', (info) => avisar({ fase: 'bajando', nueva: info.version, pct: 0, notas: resumenNotas(info.releaseNotes) ?? notasApi }))
  autoUpdater.on('update-not-available', () => avisar({ fase: 'al-dia', revisado: Date.now() }))
  autoUpdater.on('download-progress', (p) => avisar({ fase: 'bajando', pct: Math.round(p.percent) }))
  autoUpdater.on('update-downloaded', (info) =>
    avisar({ fase: 'lista', nueva: info.version, pct: 100, notas: resumenNotas(info.releaseNotes) ?? notasApi ?? estado.notas })
  )
  // El error de la búsqueda ya lo trata buscarActualizacion; aquí llegan los de la descarga.
  autoUpdater.on('error', (e) => {
    if (estado.fase !== 'buscando') fallo(e)
  })
  setTimeout(() => void buscarActualizacion(), 8_000)
  setInterval(() => void buscarActualizacion(), CADA)
}
