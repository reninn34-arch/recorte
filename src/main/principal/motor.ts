import { BrowserWindow, ipcMain, type IpcMainEvent } from 'electron'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Escena } from '../../shared/motor/escena'
import type { LutPintor } from '../../shared/motor/pintor'
import { usarPintorMotor, type ImagenRgba, type PintorMotor } from '../motor/videoMotor'
import { usarVentanaRapida, type VentanaRapida } from '../motor/exportadorRapido'
import { usarFotografoTextos, type DatosTextos, type FotografoTextos } from '../motor/textosMotor'

/**
 * El pintor del motor en la app: una ventana oculta con WebGL2 (su preload es src/preload/motor.ts). Cada exportación
 * con el motor abre la suya y la cierra al acabar.
 */

async function abrirPintor(): Promise<PintorMotor> {
  const ventana = new BrowserWindow({
    show: false,
    width: 64,
    height: 64,
    webPreferences: { preload: join(__dirname, '../preload/motor.js'), sandbox: false, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  })
  const wc = ventana.webContents
  const pendientes = new Map<number, { resolver: (c: Uint8Array) => void; rechazar: (e: Error) => void }>()
  let siguiente = 1
  const alRecibir = (e: IpcMainEvent, id: number, cuadro: Uint8Array | null, error: string | null) => {
    if (e.sender !== wc) return
    const p = pendientes.get(id)
    if (!p) return
    pendientes.delete(id)
    if (cuadro) p.resolver(cuadro)
    else p.rechazar(new Error(`El motor no pudo pintar: ${error ?? 'sin motivo'}`))
  }
  ipcMain.on('motor:cuadro', alRecibir)
  const listo = new Promise<void>((resolver, rechazar) => {
    const alListo = (e: IpcMainEvent) => {
      if (e.sender !== wc) return
      ipcMain.removeListener('motor:listo', alListo)
      resolver()
    }
    ipcMain.on('motor:listo', alListo)
    setTimeout(() => {
      ipcMain.removeListener('motor:listo', alListo)
      rechazar(new Error('La ventana del motor no arrancó.'))
    }, 20_000)
  })
  await ventana.loadURL('data:text/html;charset=utf-8,<!doctype html><title>motor</title>')
  await listo
  const cerrar = () => {
    ipcMain.removeListener('motor:cuadro', alRecibir)
    for (const p of pendientes.values()) p.rechazar(new Error('Se cerró el motor.'))
    pendientes.clear()
    if (!ventana.isDestroyed()) ventana.destroy()
  }
  ventana.on('closed', () => cerrar())
  return {
    pintar: (escena: Escena, imagenes: Record<string, ImagenRgba>, luts?: Record<string, LutPintor>, yuv?: boolean) =>
      new Promise<Uint8Array>((resolver, rechazar) => {
        if (ventana.isDestroyed()) return rechazar(new Error('Se cerró el motor.'))
        const id = siguiente++
        pendientes.set(id, { resolver, rechazar })
        wc.send('motor:pintar', id, escena, imagenes, luts ?? {}, yuv ?? false)
      }),
    cerrar
  }
}

/**
 * Los rótulos del motor: una ventana oculta (fuera de pantalla, transparente) con la página textos.html, que los pinta
 * con el mismo componente que el monitor; cada cuadro se fotografía.
 */
async function abrirFotografo(): Promise<FotografoTextos> {
  const ventana = new BrowserWindow({
    show: false,
    width: 640,
    height: 360,
    transparent: true,
    frame: false,
    backgroundColor: '#00000000',
    // Electron comparte el zoom por origen. La escala de la interfaz movería la marca de control del cuadro.
    webPreferences: { partition: 'motor-textos', offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  })
  const wc = ventana.webContents
  try {
    wc.setFrameRate(60)
    if (process.env.ELECTRON_RENDERER_URL) await ventana.loadURL(`${process.env.ELECTRON_RENDERER_URL}/textos.html`)
    else await ventana.loadFile(join(__dirname, '../renderer/textos.html'))
    await wc.executeJavaScript(`new Promise((r, fallo) => {
      const limite = Date.now() + 15000
      const ver = () => window.pintarTextos ? r() : Date.now() > limite ? fallo(new Error('No inició el motor de títulos.')) : setTimeout(ver, 20)
      ver()
    })`, true)
  } catch (error) {
    if (!ventana.isDestroyed()) ventana.destroy()
    throw error
  }
  let ultimasFuentes = ''
  let tam = { w: 0, h: 0 }
  let marcas = 0
  return {
    pintar: async (d: DatosTextos) => {
      if (tam.w !== d.ancho || tam.h !== d.alto) {
        ventana.setContentSize(d.ancho, d.alto)
        tam = { w: d.ancho, h: d.alto }
      }
      // Con la tarjeta ocupada, la foto puede traer todavía el cuadro anterior: la marca de la esquina lo dice.
      const marca = (marcas = (marcas + 1) % 36)
      // La sesión aislada no tiene acceso al protocolo de proyectos. Enviar cada juego de fuentes una sola vez,
      // también para el proyecto temporal del agente, que vive fuera de la biblioteca de proyectos.
      const fuentes = JSON.stringify(d.urlLetras ?? {})
      if (fuentes !== ultimasFuentes) {
        const urls: Record<string, string> = {}
        for (const [archivo, ruta] of Object.entries(d.urlLetras ?? {})) {
          const tipo = archivo.toLowerCase().endsWith('.otf') ? 'otf' : 'ttf'
          urls[archivo] = `data:font/${tipo};base64,${(await readFile(ruta)).toString('base64')}`
        }
        await wc.executeJavaScript(`window.fuentesMotor = ${JSON.stringify(urls)}; void 0`, true)
        ultimasFuentes = fuentes
      }
      await wc.executeJavaScript(`window.pintarTextos({...${JSON.stringify({ ...d, urlLetras: undefined, marca })}, urlLetras:window.fuentesMotor})`, true)
      let foto: Electron.NativeImage | null = null
      let bgra: Buffer = Buffer.alloc(0)
      const esquina = ((d.alto - 4) * d.ancho + d.ancho - 4) * 4
      for (let intento = 1; !foto; intento++) {
        try {
          // A veces (Windows) la foto falla una vez sin motivo (UnknownVizError): se vuelve a intentar.
          foto = await wc.capturePage({ x: 0, y: 0, width: d.ancho, height: d.alto })
          if (foto.isEmpty()) throw new Error('La foto de los textos salió vacía.')
          const t = foto.getSize()
          // En pantallas con escala (125 %, 150 %) la foto sale más grande: se deja del tamaño del video.
          if (t.width !== d.ancho || t.height !== d.alto) foto = foto.resize({ width: d.ancho, height: d.alto, quality: 'best' })
          bgra = foto.toBitmap()
          if (bgra.length !== d.ancho * d.alto * 4) throw new Error('La captura del título tiene otra resolución.')
          if (Math.abs(bgra[esquina + 2] - (marca % 6) * 51) > 20 || Math.abs(bgra[esquina + 1] - Math.floor(marca / 6) * 51) > 20 || bgra[esquina] < 235)
            throw new Error('La foto de los textos no es de este cuadro.')
        } catch (error) {
          foto = null
          if (intento >= 8) throw error
          await new Promise((r) => setTimeout(r, 8 * intento))
        }
      }
      for (let y = d.alto - 8; y < d.alto; y++) bgra.fill(0, (y * d.ancho + d.ancho - 8) * 4, (y + 1) * d.ancho * 4)
      // BGRA con el color multiplicado por la transparencia: a RGBA sin multiplicar, como lo espera FFmpeg.
      if (bgra.byteOffset % 4) bgra = Buffer.from(bgra)
      const rgba = new Uint8Array(d.ancho * d.alto * 4)
      // Casi todo el cuadro va transparente: se salta de cuatro en cuatro bytes de una vez.
      const px = new Uint32Array(bgra.buffer, bgra.byteOffset, d.ancho * d.alto)
      for (let j = 0; j < px.length; j++) {
        if (!px[j]) continue
        const i = j * 4
        const a = bgra[i + 3]
        if (!a) continue
        const k = 255 / a
        rgba[i] = Math.min(255, Math.round(bgra[i + 2] * k))
        rgba[i + 1] = Math.min(255, Math.round(bgra[i + 1] * k))
        rgba[i + 2] = Math.min(255, Math.round(bgra[i] * k))
        rgba[i + 3] = a
      }
      return rgba
    },
    cerrar: () => {
      if (!ventana.isDestroyed()) ventana.destroy()
    }
  }
}

/** La ventana oculta de la exportación rápida (preload/rapida.ts): una por exportación. */
const ventanaRapida: VentanaRapida = {
  async exportar(pedido, rotulos, onAvance, corte) {
    const ventana = new BrowserWindow({
      show: false,
      width: 64,
      height: 64,
      webPreferences: { preload: join(__dirname, '../preload/rapida.js'), sandbox: false, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
    })
    const wc = ventana.webContents
    let alListo: (e: IpcMainEvent) => void = () => {}
    let alFin: (e: IpcMainEvent, error: string | null) => void = () => {}
    let alAvance: (e: IpcMainEvent, x: number) => void = () => {}
    let reloj: NodeJS.Timeout | undefined
    try {
      const listo = new Promise<void>((resolver, rechazar) => {
        alListo = (e) => {
          if (e.sender === wc) resolver()
        }
        ipcMain.on('rapida:listo', alListo)
        setTimeout(() => rechazar(new Error('La ventana de la exportación rápida no arrancó.')), 20_000)
      })
      listo.catch(() => {})
      wc.ipc.handle('rapida:rotulos', (_e, i: number) => rotulos(i))
      // Una página de la app (no «data:»): sin un origen seguro no hay WebCodecs.
      if (process.env.ELECTRON_RENDERER_URL) await ventana.loadURL(`${process.env.ELECTRON_RENDERER_URL}/textos.html`)
      else await ventana.loadFile(join(__dirname, '../renderer/textos.html'))
      await listo
      await new Promise<void>((resolver, rechazar) => {
        // Si la tarjeta se queda callada medio minuto, se da por colgada y se exporta como siempre.
        const vigilar = () => {
          clearTimeout(reloj)
          reloj = setTimeout(() => rechazar(new Error('La exportación rápida dejó de avanzar.')), 30_000)
        }
        alFin = (e, error) => {
          if (e.sender !== wc) return
          if (error) rechazar(new Error(error))
          else resolver()
        }
        alAvance = (e, x) => {
          if (e.sender !== wc) return
          vigilar()
          onAvance(x)
        }
        ipcMain.on('rapida:fin', alFin)
        ipcMain.on('rapida:avance', alAvance)
        wc.once('render-process-gone', () => rechazar(new Error('Se cerró la ventana de la exportación rápida.')))
        vigilar()
        if (corte?.aborted) return rechazar(new Error('Detenida.'))
        corte?.addEventListener('abort', () => rechazar(new Error('Detenida.')), { once: true })
        wc.send('rapida:exportar', pedido)
      })
    } finally {
      clearTimeout(reloj)
      ipcMain.removeListener('rapida:listo', alListo)
      ipcMain.removeListener('rapida:fin', alFin)
      ipcMain.removeListener('rapida:avance', alAvance)
      if (!ventana.isDestroyed()) ventana.destroy()
    }
  }
}

export function registrarMotor(): void {
  usarVentanaRapida(ventanaRapida)
  usarPintorMotor(abrirPintor)
  usarFotografoTextos(abrirFotografo)
}
