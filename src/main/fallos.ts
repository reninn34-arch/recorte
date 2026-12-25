import { app } from 'electron'
import { readFileSync } from 'node:fs'
import { arch, cpus, release, totalmem, userInfo } from 'node:os'
import { join } from 'node:path'
import { armarInforme, enlaceCorreo, sinDatosPrivados, type Fallo, type InformeFallos, type OrigenFallo } from '../shared/fallos'
import { guardar } from './disco'

/**
 * El registro de fallos: los últimos, en `fallos.json`, dentro de la carpeta de Obsicut. Se guardan ya sin datos privados y
 * no salen del equipo: la persona los copia o los guarda si quiere reportarlos (Ajustes → Acerca de).
 */

const MAXIMO = 40
const archivo = () => join(app.getPath('userData'), 'fallos.json')

const usuario = (() => {
  try {
    return userInfo().username
  } catch {
    return ''
  }
})()

export function leerFallos(): Fallo[] {
  try {
    const d = JSON.parse(readFileSync(archivo(), 'utf8')) as unknown
    return Array.isArray(d) ? (d.filter((f) => f && typeof (f as Fallo).mensaje === 'string' && typeof (f as Fallo).cuando === 'number') as Fallo[]) : []
  } catch {
    return []
  }
}

/** Anota un fallo. Nunca lanza: anotar no puede causar otro fallo. */
export function anotarFallo(origen: OrigenFallo, error: unknown, extra = ''): void {
  try {
    const mensaje = error instanceof Error ? `${error.name}: ${error.message}` : typeof error === 'string' ? error : JSON.stringify(error) ?? String(error)
    const pila = error instanceof Error ? (error.stack ?? '').split('\n').filter((l) => /^\s*at /.test(l)).slice(0, 12).join('\n') : ''
    const limpio = (t: string, max: number) => sinDatosPrivados(t.slice(0, 20_000), usuario).slice(0, max)
    const nuevo: Fallo = { cuando: Date.now(), version: app.getVersion(), origen, mensaje: limpio(mensaje, 600) }
    const detalle = limpio([pila, extra].filter(Boolean).join('\n'), 3000)
    if (detalle) nuevo.detalle = detalle
    const lista = leerFallos()
    const ultimo = lista[0]
    // el mismo fallo en bucle no llena el registro
    if (ultimo && ultimo.origen === nuevo.origen && ultimo.mensaje === nuevo.mensaje && ultimo.version === nuevo.version) {
      lista[0] = { ...nuevo, veces: (ultimo.veces ?? 1) + 1 }
    } else lista.unshift(nuevo)
    guardar(archivo(), JSON.stringify(lista.slice(0, MAXIMO), null, 1))
  } catch {
    /* sin disco no hay registro */
  }
}

export function informeFallos(nota = ''): InformeFallos {
  const fallos = leerFallos()
  const equipo = [
    `Obsicut ${app.getVersion()}${app.isPackaged ? '' : ' (desarrollo)'}`,
    `${process.platform === 'win32' ? 'Windows' : process.platform === 'darwin' ? 'macOS' : process.platform} ${release()} · ${arch()}`,
    `${cpus().length} hilos · ${Math.round(totalmem() / 1e9)} GB de memoria`
  ]
  return { texto: armarInforme(fallos.slice(0, 15), equipo, sinDatosPrivados(nota.slice(0, 2000), usuario)), cuantos: fallos.length }
}

export const correoFallos = (nota = ''): string => enlaceCorreo(app.getVersion(), sinDatosPrivados(nota.slice(0, 2000), usuario))

export function borrarFallos(): void {
  guardar(archivo(), '[]')
}
