import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { PistaIncluida } from '../shared/api'
import { rutaScriptPython } from './transcribir'

/** La música libre que trae Obsicut (`python/musica/`, CC0), para elegirla a mano en el editor. */

let cache: PistaIncluida[] | null = null

export function musicaIncluida(): PistaIncluida[] {
  if (cache) return cache
  try {
    const crudo = JSON.parse(readFileSync(rutaScriptPython(join('musica', 'catalogo.json')), 'utf8')) as Record<string, unknown>[]
    cache = crudo
      .filter((x) => typeof x?.archivo === 'string' && /^[a-z0-9][a-z0-9-]*\.mp3$/.test(x.archivo) && typeof x.titulo === 'string')
      .map((x) => ({
        id: (x.archivo as string).slice(0, -4),
        titulo: x.titulo as string,
        animo: String(x.animo ?? ''),
        estilo: String(x.estilo ?? '').replace(/^clásica .*/, 'clásica').replace(/^moderna .*/, 'electrónica o ambiental'),
        duracion: Number(x.duracion) || 0
      }))
  } catch {
    return [] // sin la biblioteca, el editor solo ofrece la música del equipo
  }
  return cache
}

/** El audio de una pista por su id; null si no está en el catálogo o falta el archivo. */
export function rutaMusicaIncluida(id: string): { ruta: string; titulo: string } | null {
  const x = musicaIncluida().find((m) => m.id === id)
  if (!x) return null
  const ruta = rutaScriptPython(join('musica', `${x.id}.mp3`))
  return existsSync(ruta) ? { ruta, titulo: x.titulo } : null
}
