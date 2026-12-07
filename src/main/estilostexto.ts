import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { movimientoDeTexto, pintaDeTexto } from '../shared/timeline'
import type { EstiloTextoGuardado } from '../shared/api'
import { guardar } from './disco'

/**
 * Los estilos de texto que guarda el usuario («Guardar como mi estilo», como el «Save as preset» de CapCut), para
 * todos sus proyectos. Viven en `<userData>/estilos-texto.json`: la pinta (letra, colores, caja, borde, sombra) y, si la trae, el
 * movimiento (cómo entra, cómo sale, su bucle). Con ambos es una plantilla completa: un clic y el texto queda igual.
 */

const MAX = 60
const archivo = () => join(app.getPath('userData'), 'estilos-texto.json')

function limpiar(x: unknown): EstiloTextoGuardado | null {
  if (!x || typeof x !== 'object') return null
  const e = x as Partial<EstiloTextoGuardado>
  if (typeof e.id !== 'string' || typeof e.nombre !== 'string') return null
  const movimiento = e.movimiento ? movimientoDeTexto(e.movimiento as object) : undefined
  return {
    id: e.id.slice(0, 60),
    nombre: e.nombre.trim().slice(0, 40) || 'Mi estilo',
    pinta: pintaDeTexto((e.pinta ?? {}) as object),
    ...(movimiento && Object.keys(movimiento).length ? { movimiento } : {})
  }
}

export function leerEstilosTexto(): EstiloTextoGuardado[] {
  try {
    if (!existsSync(archivo())) return []
    const d = JSON.parse(readFileSync(archivo(), 'utf8')) as unknown
    return Array.isArray(d) ? d.map(limpiar).filter((x): x is EstiloTextoGuardado => x !== null).slice(0, MAX) : []
  } catch {
    // Un archivo roto no debe parar la app: sin estilos guardados.
    return []
  }
}

/** Guarda la pinta de un texto como estilo nuevo (el más reciente, primero). */
export function guardarEstiloTexto(nombre: string, pinta: unknown, movimiento?: unknown): EstiloTextoGuardado[] {
  const nuevo = limpiar({ id: randomUUID(), nombre, pinta, movimiento })
  if (!nuevo) return leerEstilosTexto()
  const lista = [nuevo, ...leerEstilosTexto()].slice(0, MAX)
  guardar(archivo(), JSON.stringify(lista, null, 2))
  return lista
}

/** La plantilla con ese id (o, si no, con ese nombre sin distinguir mayúsculas). */
export function buscarEstiloTexto(clave: string): EstiloTextoGuardado | undefined {
  const lista = leerEstilosTexto()
  return lista.find((x) => x.id === clave) ?? lista.find((x) => x.nombre.toLowerCase() === clave.trim().toLowerCase())
}

export function borrarEstiloTexto(id: string): EstiloTextoGuardado[] {
  const lista = leerEstilosTexto().filter((x) => x.id !== id)
  guardar(archivo(), JSON.stringify(lista, null, 2))
  return lista
}
