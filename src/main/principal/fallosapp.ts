import { app, BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron'
import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CORREO_FALLOS } from '../../shared/fallos'
import { anotarFallo, borrarFallos, correoFallos, informeFallos } from '../fallos'

/**
 * Qué hace Obsicut cuando algo falla: lo anota, sigue abierto si puede y, si la ventana muere, la vuelve a levantar.
 */

let listo = false
let ultimoAviso = 0
/** Lo que se le dice a la persona cuando la ventana vuelve. */
let alVolver: string | null = null
/** La ventana que ya preguntó: no se apilan preguntas. */
let preguntando = false

const marca = () => join(app.getPath('userData'), 'abierto.marca')

/** Lo antes posible, apenas se sabe la carpeta de datos: los errores del proceso principal. */
export function vigilarPrograma(): void {
  // Sin terminal que lea (se cerró, o la lanzó otro programa que ya no está), escribir en ella falla: no es un fallo de
  // Obsicut, y anotarlo escribiendo otra vez daría vueltas sin fin.
  for (const salida of [process.stdout, process.stderr]) salida?.on?.('error', () => {})
  process.on('uncaughtException', (error) => {
    if ((error as NodeJS.ErrnoException)?.code === 'EPIPE') return
    anotarFallo('programa', error)
    console.error(error)
    if (!listo) return void setTimeout(() => !listo && void noAbrio(error), 8000)
    // Se sigue: cerrar perdería un video a medias. Se avisa, sin repetir en cada error.
    if (Date.now() - ultimoAviso < 5 * 60_000) return
    ultimoAviso = Date.now()
    for (const v of BrowserWindow.getAllWindows()) if (!v.isDestroyed()) v.webContents.send('fallos:aviso', 'Algo falló por dentro. Puedes seguir; si algo no responde, cierra y abre Obsicut. Para reportarlo: Ajustes → Acerca de.')
  })
  process.on('unhandledRejection', (razon) => {
    anotarFallo('programa', razon)
    console.error(razon)
  })
}

let avisado = false
/** Falló antes de tener ventana (se espera un poco: puede ser algo suelto que no la impide). Sin esto, Obsicut quedaría abierto sin verse. */
export async function noAbrio(error: unknown): Promise<void> {
  if (avisado) return
  avisado = true
  await app.whenReady()
  const r = await dialog.showMessageBox({
    type: 'error',
    title: 'Obsicut',
    message: 'Obsicut no pudo abrir',
    detail: `Tus proyectos siguen guardados. Prueba a abrirlo otra vez; si se repite, copia el informe y mándalo a ${CORREO_FALLOS}.\n\n${error instanceof Error ? error.message : String(error)}`.slice(0, 900),
    buttons: ['Copiar informe y cerrar', 'Cerrar'],
    defaultId: 0,
    cancelId: 1,
    noLink: true
  })
  if (r.response === 0) clipboard.writeText(informeFallos().texto)
  app.exit(1)
}

/** La ventana ya está: desde aquí un error interno no cierra el programa. */
export function programaListo(): void {
  listo = true
  if (existsSync(marca())) anotarFallo('cierre', 'La vez anterior Obsicut no se cerró bien (se cerró solo, se forzó el cierre o se apagó el equipo).')
  try {
    writeFileSync(marca(), String(process.pid))
  } catch {
    /* sin marca: solo no se sabrá si se cerró de golpe */
  }
  app.on('will-quit', () => rmSync(marca(), { force: true }))
}

/** Vigila la ventana de Obsicut: si su proceso muere, la recarga; si se traba, pregunta. */
export function vigilarVentana(ventana: BrowserWindow): void {
  let caidas: number[] = []
  let espera: AbortController | null = null

  ventana.webContents.on('render-process-gone', (_evento, d) => {
    if (d.reason === 'clean-exit' || ventana.isDestroyed()) return
    espera?.abort()
    anotarFallo('ventana', `La ventana se cerró sola (${d.reason}, código ${d.exitCode})`)
    const ahora = Date.now()
    caidas = [...caidas.filter((t) => ahora - t < 2 * 60_000), ahora]
    // Dos veces se levanta sola. A la tercera en dos minutos se pregunta: recargar en bucle no arregla nada.
    if (caidas.length < 3) {
      alVolver = d.reason === 'oom' ? 'Obsicut se quedó sin memoria y volvió a abrir la ventana. Tu edición está guardada.' : 'La ventana falló y la volví a abrir. Tu edición está guardada.'
      ventana.webContents.reload()
      return
    }
    void preguntarCaida(ventana, () => {
      caidas = []
      ventana.webContents.reload()
    })
  })

  ventana.on('unresponsive', () => {
    if (preguntando || ventana.isDestroyed()) return
    preguntando = true
    anotarFallo('ventana', 'La ventana dejó de responder')
    const control = new AbortController()
    espera = control
    void dialog
      .showMessageBox(ventana, {
        type: 'warning',
        title: 'Obsicut',
        message: 'Obsicut no responde',
        detail: 'Puede estar terminando algo pesado. Si esperas, seguirá donde estaba. Si reinicias la ventana, se pierde lo del último segundo; lo demás está guardado.',
        buttons: ['Esperar', 'Reiniciar la ventana'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
        signal: control.signal
      })
      .then((r) => {
        if (r.response === 1 && !control.signal.aborted && !ventana.isDestroyed()) ventana.webContents.forcefullyCrashRenderer()
      })
      .catch(() => {})
      .finally(() => {
        preguntando = false
        if (espera === control) espera = null
      })
  })
  // Si vuelve a responder mientras se pregunta, la pregunta se quita sola.
  ventana.on('responsive', () => espera?.abort())
}

async function preguntarCaida(ventana: BrowserWindow, volver: () => void): Promise<void> {
  const r = await dialog.showMessageBox(ventana, {
    type: 'error',
    title: 'Obsicut',
    message: 'La ventana falló varias veces seguidas',
    detail: 'Tu edición está guardada. Puedes intentarlo otra vez o copiar el informe y mandarlo a ' + CORREO_FALLOS + '.',
    buttons: ['Intentar otra vez', 'Copiar informe y cerrar'],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  })
  if (ventana.isDestroyed()) return
  if (r.response === 0) return volver()
  clipboard.writeText(informeFallos().texto)
  app.quit()
}

/** Sus canales de la interfaz. */
export function registrarFallos(): void {
  // La interfaz podría repetir un error en cada cuadro: como mucho 30 por minuto.
  let minuto = 0
  let cuenta = 0
  ipcMain.on('fallos:anotar', (_evento, dato: unknown) => {
    const d = (dato ?? {}) as { origen?: unknown; mensaje?: unknown; detalle?: unknown }
    if (typeof d.mensaje !== 'string') return
    const m = Math.floor(Date.now() / 60_000)
    if (m !== minuto) {
      minuto = m
      cuenta = 0
    }
    if (++cuenta > 30) return
    anotarFallo(d.origen === 'pantalla' ? 'pantalla' : 'interfaz', d.mensaje.slice(0, 4000), typeof d.detalle === 'string' ? d.detalle.slice(0, 8000) : '')
  })
  ipcMain.handle('fallos:alVolver', () => {
    const t = alVolver
    alVolver = null
    return t
  })
  const nota = (n: unknown) => (typeof n === 'string' ? n : '')
  ipcMain.handle('fallos:informe', (_evento, n: unknown) => informeFallos(nota(n)))
  ipcMain.handle('fallos:copiar', (_evento, n: unknown) => clipboard.writeText(informeFallos(nota(n)).texto))
  ipcMain.handle('fallos:correo', async (_evento, n: unknown) => {
    clipboard.writeText(informeFallos(nota(n)).texto)
    await shell.openExternal(correoFallos(nota(n)))
  })
  ipcMain.handle('fallos:guardar', async (evento, n: unknown) => {
    const opciones = { title: 'Guardar el informe', defaultPath: join(app.getPath('downloads'), `informe-obsicut-${new Date().toISOString().slice(0, 10)}.txt`), filters: [{ name: 'Texto', extensions: ['txt'] }] }
    const v = BrowserWindow.fromWebContents(evento.sender)
    const r = v ? await dialog.showSaveDialog(v, opciones) : await dialog.showSaveDialog(opciones)
    if (r.canceled || !r.filePath) return false
    writeFileSync(r.filePath, informeFallos(nota(n)).texto)
    return true
  })
  ipcMain.handle('fallos:borrar', () => borrarFallos())
}
