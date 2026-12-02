import { ipcRenderer } from 'electron'
import type { Escena } from '../shared/motor/escena'
import { Pintor, type ImagenCruda, type LutPintor } from '../shared/motor/pintor'

/**
 * La ventana oculta del motor (principal/motor.ts): recibe una escena y las imágenes de sus fuentes (RGBA o YUV), la
 * pinta con el pintor de la tarjeta gráfica y devuelve el cuadro (en YUV si se pide). No toca la página: todo pasa en
 * un lienzo fuera de pantalla.
 */

let pintor: Pintor | null = null
// Los LUT llegan una sola vez (con el primer cuadro que los usa) y se quedan.
const luts = new Map<string, LutPintor>()

ipcRenderer.on('motor:pintar', (_e, id: number, escena: Escena, imagenes: Record<string, ImagenCruda>, nuevos: Record<string, LutPintor> = {}, yuv = false) => {
  try {
    for (const [k, l] of Object.entries(nuevos)) luts.set(k, l)
    pintor ??= new Pintor(new OffscreenCanvas(escena.ancho, escena.alto))
    ipcRenderer.send('motor:cuadro', id, pintor.pintarCrudas(escena, imagenes, (archivo) => luts.get(archivo) ?? null, yuv), null)
  } catch (error) {
    ipcRenderer.send('motor:cuadro', id, null, error instanceof Error ? error.message : String(error))
  }
})

ipcRenderer.send('motor:listo')
