import { app } from 'electron'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { EFECTOS_LISTOS, ID_EFECTO, limpiarEfectoPropio, type EfectoPropio } from '../shared/efectos'
import { guardar } from './disco'
import { rutaFfmpeg } from './ffmpeg'

/**
 * Los efectos del usuario («Mis efectos») y las vistas previas de todos: un video corto por efecto.
 * Todo vive en `<userData>/efectos/`: `propios.json` y `vistas/<id>.mp4`. Los efectos son solo texto;
 * las vistas se hacen una vez (generadas en Flow, o con el primer clip real donde se probó el efecto).
 */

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
export function guardarVista(id: string, video: string, desde = 0): boolean {
  if (!ID_EFECTO.test(id) || !existsSync(video)) return false
  mkdirSync(carpetaVistas(), { recursive: true })
  const destino = join(carpetaVistas(), `${id}.mp4`)
  const temporal = `${destino}.${process.pid}.tmp.mp4`
  const r = spawnSync(
    rutaFfmpeg(),
    ['-v', 'error', '-y', '-ss', Math.max(0, desde).toFixed(2), '-i', video, '-t', '4', '-an', '-vf', "scale='if(gt(iw,ih),480,-2)':'if(gt(iw,ih),-2,480)'", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', temporal],
    { encoding: 'utf8', windowsHide: true, timeout: 120_000 }
  )
  if (r.status !== 0 || !existsSync(temporal)) {
    rmSync(temporal, { force: true })
    return false
  }
  renameSync(temporal, destino)
  return true
}
