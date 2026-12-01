import { BrowserWindow, ipcMain, type IpcMainEvent } from 'electron'
import { join } from 'node:path'
import type { Escena } from '../../shared/motor/escena'
import { usarPintorMotor, type ImagenRgba, type PintorMotor } from '../motor/videoMotor'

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
    pintar: (escena: Escena, imagenes: Record<string, ImagenRgba>) =>
      new Promise<Uint8Array>((resolver, rechazar) => {
        if (ventana.isDestroyed()) return rechazar(new Error('Se cerró el motor.'))
        const id = siguiente++
        pendientes.set(id, { resolver, rechazar })
        wc.send('motor:pintar', id, escena, imagenes)
      }),
    cerrar
  }
}

export function registrarMotor(): void {
  usarPintorMotor(abrirPintor)
}
