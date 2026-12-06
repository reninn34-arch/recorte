import { app } from 'electron'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { EFECTOS_LISTOS, ID_EFECTO, limpiarEfectoPropio, type EfectoPropio } from '../shared/efectos'
import { guardar } from './disco'
import { rutaFfmpeg } from './ffmpeg'

/**
 * Los efectos del usuario («Mis efectos») y las vistas previas de todos: un video corto por efecto.
 * Todo vive en `<userData>/efectos/`: `propios.json` y `vistas/<id>.mp4`. Los efectos son solo texto;
 * las vistas se hacen una vez (generadas en Flow, o con el primer clip real donde se probó el efecto).
 */

const exec = promisify(execFile)

const raiz = (): string => join(app.getPath('userData'), 'efectos')
export const carpetaVistas = (): string => join(raiz(), 'vistas')
const archivo = (): string => join(raiz(), 'propios.json')

export function listarEfectosPropios(): EfectoPropio[] {
  try {
    const d = JSON.parse(readFileSync(archivo(), 'utf8')) as unknown
    if (!Array.isArray(d)) return []
    const vistos: string[] = []
    const salida: EfectoPropio[] = []
    for (const x of d) {
      const e = limpiarEfectoPropio(x, vistos, typeof (x as EfectoPropio)?.creado === 'number' ? (x as EfectoPropio).creado : 0)
      if (e && !vistos.includes(e.id)) {
        vistos.push(e.id)
        salida.push(e)
      }
    }
    return salida
  } catch {
    return []
  }
}

function escribir(lista: EfectoPropio[]): void {
  mkdirSync(raiz(), { recursive: true })
  guardar(archivo(), JSON.stringify(lista, null, 2))
}

/** Crea o actualiza (si trae el id de uno propio). Un id de efecto listo nunca se pisa: se guarda como copia nueva. */
export function guardarEfectoPropio(entrada: unknown): EfectoPropio {
  const lista = listarEfectosPropios()
  const listos = EFECTOS_LISTOS.map((e) => e.id)
  const id = typeof (entrada as { id?: unknown })?.id === 'string' ? (entrada as { id: string }).id : ''
  const existente = lista.find((e) => e.id === id)
  const usados = [...lista.map((e) => e.id), ...listos].filter((x) => x !== existente?.id)
  const nuevo = limpiarEfectoPropio(existente ? entrada : { ...(entrada as object), id: undefined }, usados)
  if (!nuevo) throw new Error('Un efecto necesita un nombre y qué debe hacer.')
  if (existente) nuevo.creado = existente.creado
  // Si cambió lo que hace el efecto, su vista previa (de lo que hacía antes) ya no vale: se quita (con solo el nombre, se conserva).
  if (existente && (existente.cambio !== nuevo.cambio || (existente.conservar ?? '') !== (nuevo.conservar ?? ''))) rmSync(join(carpetaVistas(), `${existente.id}.mp4`), { force: true })
  const siguiente = existente ? lista.map((e) => (e.id === existente.id ? nuevo : e)) : [...lista, nuevo]
  escribir(siguiente)
  return nuevo
}

export function borrarEfectoPropio(id: string): void {
  if (!ID_EFECTO.test(id)) return
  escribir(listarEfectosPropios().filter((e) => e.id !== id))
  rmSync(join(carpetaVistas(), `${id}.mp4`), { force: true })
}

/** Los ids que ya tienen su video de vista previa. */
export function vistasHechas(): string[] {
  try {
    return readdirSync(carpetaVistas())
      .filter((f) => /\.mp4$/.test(f))
      .map((f) => f.replace(/\.mp4$/, ''))
      .filter((id) => ID_EFECTO.test(id))
  } catch {
    return []
  }
}

/** Deja una vista corta (hasta 4 s, sin sonido, chica) de un video como la vista previa de un efecto. */
/** Lo que hace un efecto propio (sin el nombre): si cambia mientras se convierte su vista, esa vista ya no vale. */
export const firmaDe = (id: string): string | null => {
  const e = listarEfectosPropios().find((x) => x.id === id)
  return e ? JSON.stringify([e.cambio, e.conservar ?? '']) : null
}

/** `firma`: lo que hacía el efecto cuando se pidió el video (de `firmaDe`); si ya es otra al terminar, la vista se descarta. */
export async function guardarVista(id: string, video: string, desde = 0, firma: string | null = firmaDe(id)): Promise<boolean> {
  if (!ID_EFECTO.test(id) || !existsSync(video)) return false
  const destino = join(carpetaVistas(), `${id}.mp4`)
  // Un temporal propio de cada llamada: dos conversiones del mismo efecto a la vez no se pisan.
  const temporal = `${destino}.${process.pid}.${randomUUID().slice(0, 8)}.tmp.mp4`
  try {
    mkdirSync(carpetaVistas(), { recursive: true })
    // Asíncrono: no deja sin atender la ventana mientras FFmpeg convierte.
    await exec(
      rutaFfmpeg(),
      ['-v', 'error', '-y', '-ss', Math.max(0, desde).toFixed(2), '-i', video, '-t', '4', '-an', '-vf', "scale='if(gt(iw,ih),480,-2)':'if(gt(iw,ih),-2,480)'", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', temporal],
      { windowsHide: true, timeout: 120_000 }
    )
    if (!existsSync(temporal)) return false
    // Si el efecto cambió mientras se convertía, esta vista es de lo que hacía antes: se descarta.
    if (firmaDe(id) !== firma) {
      rmSync(temporal, { force: true })
      return false
    }
    renameSync(temporal, destino)
    return true
  } catch {
    rmSync(temporal, { force: true })
    return false
  }
}
