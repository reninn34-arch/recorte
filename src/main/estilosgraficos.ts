import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { limpiarEstiloGrafico, MAX_ESTILOS_GRAFICO, type EstiloGrafico, type MovimientoEstilo } from '../shared/estilografico'
import type { Grafico } from '../shared/grafico'
import { guardar } from './disco'

/**
 * La biblioteca de estilos de gráfico del usuario (ver shared/estilografico.ts), para todos sus proyectos. Vive en
 * `<userData>/estilos-graficos.json`, con la vista previa de cada uno en `<userData>/estilos-graficos/<id>.png`.
 */

const archivo = () => join(app.getPath('userData'), 'estilos-graficos.json')
export const carpetaVistasEstilos = () => join(app.getPath('userData'), 'estilos-graficos')
export const vistaDeEstilo = (id: string) => join(carpetaVistasEstilos(), `${id}.png`)

export function leerEstilosGrafico(): EstiloGrafico[] {
  try {
    if (!existsSync(archivo())) return []
    const d = JSON.parse(readFileSync(archivo(), 'utf8')) as unknown
    return Array.isArray(d) ? d.map(limpiarEstiloGrafico).filter((x): x is EstiloGrafico => x !== null).slice(0, MAX_ESTILOS_GRAFICO) : []
  } catch {
    // Un archivo roto no debe parar la app: sin estilos guardados.
    return []
  }
}

/** Guarda un gráfico como estilo nuevo (el más reciente, primero). Devuelve el nuevo y la lista, o null si no sirve. */
export function guardarEstiloGrafico(datos: {
  nombre: string
  para?: string
  grafico: Grafico
  marca?: { primary?: string; secondary?: string }
  capa?: MovimientoEstilo
}): { estilo: EstiloGrafico; lista: EstiloGrafico[] } | null {
  const estilo = limpiarEstiloGrafico({ ...datos, id: `estilo-${randomUUID().slice(0, 8)}`, creado: Date.now() })
  if (!estilo) return null
  const antes = leerEstilosGrafico()
  const lista = [estilo, ...antes].slice(0, MAX_ESTILOS_GRAFICO)
  // Los que se caen de la lista se llevan su vista previa.
  for (const e of antes.slice(MAX_ESTILOS_GRAFICO - 1)) rmSync(vistaDeEstilo(e.id), { force: true })
  mkdirSync(carpetaVistasEstilos(), { recursive: true })
  guardar(archivo(), JSON.stringify(lista, null, 2))
  return { estilo, lista }
}

/** Le pone nombre y para qué sirve a un estilo ya guardado. */
export function renombrarEstiloGrafico(id: string, nombre: string, para?: string): EstiloGrafico[] {
  const lista = leerEstilosGrafico().map((e) => (e.id === id ? (limpiarEstiloGrafico({ ...e, nombre, para: para ?? e.para }) ?? e) : e))
  guardar(archivo(), JSON.stringify(lista, null, 2))
  return lista
}

export function borrarEstiloGrafico(id: string): EstiloGrafico[] {
  const lista = leerEstilosGrafico().filter((x) => x.id !== id)
  guardar(archivo(), JSON.stringify(lista, null, 2))
  if (/^[\w-]{1,60}$/.test(id)) rmSync(vistaDeEstilo(id), { force: true })
  return lista
}
