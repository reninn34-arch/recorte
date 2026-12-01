import { ipcRenderer } from 'electron'
import type { Escena } from '../shared/motor/escena'
import { Pintor } from '../shared/motor/pintor'

/**
 * La ventana oculta del motor (principal/motor.ts): recibe una escena y las imágenes de sus fuentes (RGBA), la pinta
 * con el pintor de la tarjeta gráfica y devuelve el cuadro. No toca la página: todo pasa en un lienzo fuera de pantalla.
 */

interface ImagenRgba {
  ancho: number
  alto: number
  datos: Uint8Array
}

let pintor: Pintor | null = null

ipcRenderer.on('motor:pintar', (_e, id: number, escena: Escena, imagenes: Record<string, ImagenRgba>) => {
  try {
    pintor ??= new Pintor(new OffscreenCanvas(escena.ancho, escena.alto))
    const mapa = new Map<string, ImageData>()
    for (const [k, im] of Object.entries(imagenes)) {
      const bytes = new Uint8ClampedArray(im.datos.buffer as ArrayBuffer, im.datos.byteOffset, im.datos.byteLength)
      mapa.set(k, new ImageData(bytes, im.ancho, im.alto))
    }
    pintor.pintar(escena, (f, t) => mapa.get(`${f}@${t}`) ?? null)
    ipcRenderer.send('motor:cuadro', id, pintor.leer(), null)
  } catch (error) {
    ipcRenderer.send('motor:cuadro', id, null, error instanceof Error ? error.message : String(error))
  }
})

ipcRenderer.send('motor:listo')
