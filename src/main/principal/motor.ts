import { BrowserWindow, ipcMain, type IpcMainEvent } from 'electron'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Escena } from '../../shared/motor/escena'
import type { LutPintor } from '../../shared/motor/pintor'
import type { ConfigCodificador } from '../../shared/motor/codificador'
import { usarPintorMotor, type ImagenRgba, type PintorMotor } from '../motor/videoMotor'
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
  // El codificador de la tarjeta: órdenes con respuesta, y el H.264 que va saliendo (en el mismo canal, para que no se
  // adelante la respuesta final a un trozo).
  const ordenes = new Map<number, { resolver: (v: unknown) => void; rechazar: (e: Error) => void }>()
  let siguienteOrden = 1
  let alTrozo: ((datos: Uint8Array) => void) | null = null
  const alCodificar = (e: IpcMainEvent, tipo: 'trozo' | 'respuesta', ...datos: unknown[]) => {
    if (e.sender !== wc) return
    if (tipo === 'trozo') return alTrozo?.(datos[0] as Uint8Array)
    const [id, ok, valor, error] = datos as [number, boolean, unknown, string | null]
    const o = ordenes.get(id)
    if (!o) return
    ordenes.delete(id)
    if (ok) o.resolver(valor)
    else o.rechazar(new Error(`El codificador de la tarjeta falló: ${error ?? 'sin motivo'}`))
  }
  ipcMain.on('motor:cod', alCodificar)
  // Si el codificador deja de contestar (con la ventana abierta), la orden falla y la exportación sigue por el camino de siempre.
  const ordenar = <T>(tipo: string, ...args: unknown[]) =>
    new Promise<T>((resolver, rechazar) => {
      if (ventana.isDestroyed()) return rechazar(new Error('Se cerró el motor.'))
      const id = siguienteOrden++
      const reloj = setTimeout(() => {
        ordenes.delete(id)
        rechazar(new Error(`El codificador de la tarjeta no contestó (${tipo}).`))
      }, tipo === 'probar' ? 30_000 : 120_000)
      ordenes.set(id, {
        resolver: (v) => {
          clearTimeout(reloj)
          resolver(v as T)
        },
        rechazar: (e) => {
          clearTimeout(reloj)
          rechazar(e)
        }
      })
      wc.send('motor:cod-orden', id, tipo, ...args)
    })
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
  // Desde un archivo y no desde una URL «data:»: WebCodecs (VideoEncoder) solo existe en una página de contexto seguro.
  // En una carpeta nueva y privada (solo de este usuario) y no en una ruta fija de la carpeta temporal compartida.
  const carpeta = mkdtempSync(join(tmpdir(), 'recorte-motor-'))
  const pagina = join(carpeta, 'motor.html')
  writeFileSync(pagina, '<!doctype html><title>motor</title>', 'utf8')
  await ventana.loadFile(pagina)
  await listo
  const cerrar = () => {
    ipcMain.removeListener('motor:cuadro', alRecibir)
    ipcMain.removeListener('motor:cod', alCodificar)
    for (const p of pendientes.values()) p.rechazar(new Error('Se cerró el motor.'))
    pendientes.clear()
    for (const o of ordenes.values()) o.rechazar(new Error('Se cerró el motor.'))
    ordenes.clear()
    rmSync(carpeta, { recursive: true, force: true })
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
    abrirCodificador: (cfg: ConfigCodificador, trozo: (datos: Uint8Array) => void) => {
      alTrozo = trozo
      return ordenar<string | null>('abrir', cfg)
    },
    pintarYCodificar: (escena: Escena, imagenes: Record<string, ImagenRgba>, luts: Record<string, LutPintor>, indice: number) =>
      ordenar<null>('pintar', escena, imagenes, luts, indice).then(() => undefined),
    terminarCodificador: () => ordenar<null>('terminar').then(() => undefined),
    probarCodificador: (cfg: ConfigCodificador, colores: [number, number, number][]) => ordenar<{ codec: string; datos: Uint8Array } | null>('probar', cfg, colores),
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
    webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  })
  ventana.webContents.setFrameRate(60)
  if (process.env.ELECTRON_RENDERER_URL) await ventana.loadURL(`${process.env.ELECTRON_RENDERER_URL}/textos.html`)
  else await ventana.loadFile(join(__dirname, '../renderer/textos.html'))
  const wc = ventana.webContents
  await wc.executeJavaScript(`new Promise((r) => { const ver = () => (window.pintarTextos ? r() : setTimeout(ver, 20)); ver() })`, true)
  let tam = { w: 0, h: 0 }
  return {
    pintar: async (d: DatosTextos) => {
      if (tam.w !== d.ancho || tam.h !== d.alto) {
        ventana.setContentSize(d.ancho, d.alto)
        tam = { w: d.ancho, h: d.alto }
      }
      await wc.executeJavaScript(`window.pintarTextos(${JSON.stringify(d)})`, true)
      // A veces (Windows) la foto falla una vez sin motivo (UnknownVizError): se vuelve a intentar.
      let foto: Electron.NativeImage | null = null
      for (let intento = 1; !foto; intento++) {
        try {
          foto = await wc.capturePage({ x: 0, y: 0, width: d.ancho, height: d.alto })
          if (foto.isEmpty()) throw new Error('La foto de los textos salió vacía.')
        } catch (error) {
          foto = null
          if (intento >= 3) throw error
          await new Promise((r) => setTimeout(r, 50 * intento))
        }
      }
      const t = foto.getSize()
      // En pantallas con escala (125 %, 150 %) la foto sale más grande: se deja del tamaño del video.
      if (t.width !== d.ancho || t.height !== d.alto) foto = foto.resize({ width: d.ancho, height: d.alto, quality: 'best' })
      // BGRA con el color multiplicado por la transparencia: a RGBA sin multiplicar, como lo espera FFmpeg.
      let bgra = foto.toBitmap()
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

export function registrarMotor(): void {
  usarPintorMotor(abrirPintor)
  usarFotografoTextos(abrirFotografo)
}
