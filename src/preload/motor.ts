import { ipcRenderer } from 'electron'
import type { Escena } from '../shared/motor/escena'
import { Pintor, type ImagenCruda, type LutPintor } from '../shared/motor/pintor'
import { CodificadorGpu, cuadroPlano, type ConfigCodificador } from '../shared/motor/codificador'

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

/**
 * El codificador de la tarjeta (WebCodecs): la misma ventana pinta cada cuadro, lo pasa a YUV y lo codifica aquí mismo;
 * a la app solo vuelve el H.264 ya hecho (trozos por `motor:cod`). Las órdenes se atienden de una en una, en su orden.
 */
let codificador: CodificadorGpu | null = null
let fila: Promise<void> = Promise.resolve()

const aTrozo = (datos: Uint8Array) => ipcRenderer.send('motor:cod', 'trozo', datos)

async function atender(tipo: string, args: unknown[]): Promise<unknown> {
  if (tipo === 'abrir') {
    codificador?.cerrar()
    codificador = new CodificadorGpu(aTrozo)
    return codificador.abrir(args[0] as ConfigCodificador)
  }
  if (tipo === 'pintar') {
    const [escena, imagenes, nuevos, indice] = args as [Escena, Record<string, ImagenCruda>, Record<string, LutPintor>, number]
    if (!codificador) throw new Error('El codificador no está abierto.')
    for (const [k, l] of Object.entries(nuevos)) luts.set(k, l)
    pintor ??= new Pintor(new OffscreenCanvas(escena.ancho, escena.alto))
    // En YUV (BT.709, rango de TV): lo que el codificador espera, y la tarjeta ya hizo la conversión.
    await codificador.codificar(pintor.pintarCrudas(escena, imagenes, (archivo) => luts.get(archivo) ?? null, true), indice)
    return null
  }
  if (tipo === 'terminar') {
    await codificador?.terminar()
    codificador?.cerrar()
    codificador = null
    return null
  }
  if (tipo === 'probar') {
    // Unos cuadros de colores conocidos, para que la app compruebe que el codificador no los cambia.
    const [cfg, colores] = args as [ConfigCodificador, [number, number, number][]]
    const trozos: Uint8Array[] = []
    const prueba = new CodificadorGpu((d) => trozos.push(d))
    try {
      const codec = await prueba.abrir(cfg)
      if (!codec) return null
      for (let i = 0; i < cfg.claveCada; i++) await prueba.codificar(cuadroPlano(cfg.ancho, cfg.alto, ...colores[i % colores.length]), i)
      await prueba.terminar()
      const datos = new Uint8Array(trozos.reduce((t, x) => t + x.length, 0))
      let en = 0
      for (const t of trozos) {
        datos.set(t, en)
        en += t.length
      }
      return { codec, datos }
    } finally {
      prueba.cerrar()
    }
  }
  throw new Error(`Orden desconocida: ${tipo}`)
}

ipcRenderer.on('motor:cod-orden', (_e, id: number, tipo: string, ...args: unknown[]) => {
  fila = fila.then(async () => {
    try {
      ipcRenderer.send('motor:cod', 'respuesta', id, true, await atender(tipo, args), null)
    } catch (error) {
      ipcRenderer.send('motor:cod', 'respuesta', id, false, null, error instanceof Error ? error.message : String(error))
    }
  })
})

ipcRenderer.send('motor:listo')
