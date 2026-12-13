import { ipcMain } from 'electron'
import { randomUUID } from 'node:crypto'
import { renameSync } from 'node:fs'
import { extname, join } from 'node:path'
import { COSTO_CLIP, type Creacion } from '../../shared/creacion'
import { pedidoDeImagen, type HerramientaImagen } from '../../shared/editarimagen'
import { modeloImagenPrecision } from '../../shared/flow'
import { pedidoDePoner, type ImagenCreacion } from '../../shared/imagenescreacion'
import { estadoFlow, pedirFlow } from '../flow'
import { creaciones } from './estado'
import { guardarCambios, imagenesDe as leerImagenes, leerCambios } from './imagenescreacionlogica'

/**
 * El pliegue «Imágenes» del chat de crear video: lista lo que se generó para el video (imágenes y el clip que parte de
 * cada una), rehace UNA imagen con Nano Banana 3 (las mismas órdenes de «Editar con IA») y rehace solo su clip.
 * Poner lo nuevo en el video lo hace el agente como un cambio más (ver `pedidoDePoner`): así el video nuevo entra al
 * historial de versiones y se puede volver al anterior.
 */

const trabajoDe = (id: string) => join(creaciones.carpeta(id), 'trabajo')
const imagenesDe = (c: Creacion): ImagenCreacion[] => leerImagenes(c, creaciones.carpeta(c.id))

const formatoDe = (c: Creacion) => (c.formato === 'horizontal' ? '16:9' : '9:16')

/** Lo mismo que hace «Editar con IA»: una orden en palabras a Nano Banana 3, con la imagen vigente de referencia. */
async function cambiarImagen(c: Creacion, id: string, ajustes: { herramienta?: HerramientaImagen; cambio?: string; objeto?: string; nuevo?: string; color?: string; estilo?: string }) {
  const lista = imagenesDe(c)
  const img = lista.find((x) => x.id === id)
  if (!img) throw new Error('Esa imagen ya no está en este video.')
  if (!estadoFlow().cuentas.length) throw new Error('Cambiar una imagen necesita una cuenta de Google Flow conectada (Ajustes, Google Flow).')
  const herramienta: HerramientaImagen = ajustes.herramienta ?? 'editar'
  const pedido = pedidoDeImagen(herramienta, {
    cambio: String(ajustes.cambio ?? ''),
    objeto: String(ajustes.objeto ?? ''),
    nuevo: String(ajustes.nuevo ?? ''),
    color: String(ajustes.color ?? ''),
    estilo: String(ajustes.estilo ?? '')
  })
  if (!pedido) throw new Error('Escribe qué quieres cambiar en la imagen.')
  const trabajo = trabajoDe(c.id)
  const dir = join(trabajo, 'medios')
  const orden =
    `Edita la primera imagen: ${pedido}. Conserva todo lo demás exactamente igual (mismo encuadre, mismas personas con el mismo rostro, ` +
    'mismos colores y la misma luz) y entrega la imagen completa en el mismo lienzo, sin texto ni marcas de agua que no estuvieran.'
  const r = await pedirFlow(
    { tipo: 'imagen', prompt: orden.slice(0, 2000), formato: formatoDe(c), modelo: modeloImagenPrecision(), referencias: [join(trabajo, img.actual)] },
    dir
  )
  const nombre = `img-ed-${randomUUID().slice(0, 8)}${extname(r.archivo) || '.png'}`
  renameSync(r.archivo, join(dir, nombre))
  const nueva = `medios/${nombre}`
  const cambios = leerCambios(creaciones.carpeta(c.id))
  const previo = cambios[id]
  // Una imagen nueva deja sin efecto el clip rehecho antes con la anterior (lo ya puesto en el video se recuerda).
  cambios[id] = {
    versiones: [...(previo?.versiones?.length ? previo.versiones : [id]), nueva],
    actual: nueva,
    ...(previo?.puestoImagen ? { puestoImagen: previo.puestoImagen } : {}),
    ...(previo?.puestoClip ? { puestoClip: previo.puestoClip } : {})
  }
  guardarCambios(creaciones.carpeta(c.id), cambios)
  return imagenesDe(c)
}

/** Rehace solo el clip de esa imagen, con la imagen vigente como cuadro de partida. */
async function rehacerClip(c: Creacion, id: string) {
  const img = imagenesDe(c).find((x) => x.id === id)
  if (!img) throw new Error('Esa imagen ya no está en este video.')
  if (!img.clip) throw new Error('Esta imagen no tiene un clip de Flow: se pone la imagen nueva en el video sin rehacer ningún clip.')
  if (!c.flow?.videos || !c.flow.modeloVideo) throw new Error('Los clips de Flow no están activados en este video (Opciones, Clips).')
  const trabajo = trabajoDe(c.id)
  const dir = join(trabajo, 'medios')
  const modelo = c.flow.modeloVideo
  const r = await pedirFlow(
    { tipo: 'video', prompt: img.clip.prompt, formato: formatoDe(c), modelo, tope: Math.max(20, COSTO_CLIP[modelo] ?? 0), referencias: [join(trabajo, img.actual)] },
    dir
  )
  // Sin el prefijo «clip-»: el contador de clips del agente solo cuenta los suyos.
  const nombre = `reclip-${randomUUID().slice(0, 8)}${extname(r.archivo) || '.mp4'}`
  renameSync(r.archivo, join(dir, nombre))
  const cambios = leerCambios(creaciones.carpeta(c.id))
  const previo = cambios[id] ?? { versiones: [id], actual: id }
  cambios[id] = { ...previo, clipNuevo: `medios/${nombre}` }
  guardarCambios(creaciones.carpeta(c.id), cambios)
  return imagenesDe(c)
}

/** Elige qué versión de la imagen manda (volver a una anterior). */
function elegirVersion(c: Creacion, id: string, version: string) {
  const img = imagenesDe(c).find((x) => x.id === id)
  if (!img || !img.versiones.includes(version)) throw new Error('Esa versión ya no existe.')
  const cambios = leerCambios(creaciones.carpeta(c.id))
  const previo = cambios[id] ?? { versiones: img.versiones, actual: id }
  cambios[id] = { ...previo, actual: version }
  delete cambios[id].clipNuevo
  guardarCambios(creaciones.carpeta(c.id), cambios)
  return imagenesDe(c)
}

/**
 * El pedido para el agente con todo lo cambiado y aún sin poner en el video. `vigente` es lo que el video usa ahora
 * (después de poner algo, lo vigente pasa a ser lo nuevo).
 */
function pedidoPendiente(c: Creacion): { texto: string; ids: string[] } | null {
  const cambios = leerCambios(creaciones.carpeta(c.id))
  const pendientes = imagenesDe(c).filter((i) => i.estado === 'cambiada' || i.estado === 'clip-listo')
  if (!pendientes.length) return null
  const texto = pedidoDePoner(
    pendientes.map((i) => {
      // Lo que el video usa ahora: la versión que ya se puso, o la original.
      const usada = cambios[i.id]?.puestoImagen ?? i.id
      return {
        ...(i.actual !== usada ? { imagen: [usada, i.actual] as [string, string] } : {}),
        ...(i.clip && i.clipNuevo ? { clip: [cambios[i.id]?.puestoClip ?? i.clip.archivo, i.clipNuevo] as [string, string] } : {})
      }
    })
  )
  return { texto, ids: pendientes.map((i) => i.id) }
}

function marcarPuestas(c: Creacion, ids: string[]) {
  const cambios = leerCambios(creaciones.carpeta(c.id))
  const lista = imagenesDe(c)
  for (const id of ids) {
    const i = lista.find((x) => x.id === id)
    if (!i || !cambios[id]) continue
    cambios[id] = { ...cambios[id], puestoImagen: i.actual, ...(i.clipNuevo ? { puestoClip: i.clipNuevo } : {}) }
  }
  guardarCambios(creaciones.carpeta(c.id), cambios)
  return imagenesDe(c)
}

const creacion = (id: unknown): Creacion => {
  const c = typeof id === 'string' ? creaciones.get(id) : null
  if (!c) throw new Error('Esa creación ya no existe.')
  return c
}

export function registrarImagenesCreacion(): void {
  ipcMain.handle('creacion:imagenes', (_e, id: unknown) => imagenesDe(creacion(id)))
  ipcMain.handle('creacion:imagen-cambiar', (_e, id: unknown, imagen: unknown, ajustes: unknown) => {
    if (typeof imagen !== 'string') throw new Error('Pedido inválido.')
    return cambiarImagen(creacion(id), imagen, (ajustes ?? {}) as Parameters<typeof cambiarImagen>[2])
  })
  ipcMain.handle('creacion:imagen-clip', (_e, id: unknown, imagen: unknown) => {
    if (typeof imagen !== 'string') throw new Error('Pedido inválido.')
    return rehacerClip(creacion(id), imagen)
  })
  ipcMain.handle('creacion:imagen-version', (_e, id: unknown, imagen: unknown, version: unknown) => {
    if (typeof imagen !== 'string' || typeof version !== 'string') throw new Error('Pedido inválido.')
    return elegirVersion(creacion(id), imagen, version)
  })
  /** El texto con el que el agente pone en el video lo cambiado (null si no hay nada pendiente). */
  ipcMain.handle('creacion:imagen-pedido', (_e, id: unknown) => pedidoPendiente(creacion(id)))
  ipcMain.handle('creacion:imagen-puestas', (_e, id: unknown, ids: unknown) => marcarPuestas(creacion(id), Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : []))
}

