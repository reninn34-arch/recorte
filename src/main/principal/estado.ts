import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import type { Progreso } from '../../shared/api'
import { Ajustes } from '../ajustes'
import { Creaciones } from '../creaciones'
import { Proyectos } from '../proyectos'

/**
 * Lo que comparten todas las partes del proceso principal: los proyectos, los ajustes, las creaciones y las
 * carpetas de datos (se crean al arrancar, con `iniciarEstado`), y el progreso de cada creación que va a la ventana.
 */

export let proyectos!: Proyectos
export let ajustes!: Ajustes
export let creaciones!: Creaciones
export let carpetaMuestras!: string

/** Cuándo empezó a trabajar el agente en cada creación: la pantalla cuenta desde ahí, no desde que la abres. */
export const inicioCreacion = new Map<string, number>()
/** El último aviso de cada creación (para que un agente de fuera vea cómo va). */
export const ultimoProgreso = new Map<string, { pct: number; texto: string }>()
export const enviarProgreso = (progreso: Progreso) => {
  if (progreso.fase === 'creacion') ultimoProgreso.set(progreso.id, { pct: progreso.pct, texto: progreso.texto ?? '' })
  const desde = progreso.fase === 'creacion' ? inicioCreacion.get(progreso.id) : undefined
  const evento = desde !== undefined && progreso.desde === undefined ? { ...progreso, desde } : progreso
  for (const ventana of BrowserWindow.getAllWindows()) {
    ventana.webContents.send('progreso', evento)
  }
}

/** Crea lo compartido: una vez, al abrir la app (antes que nada de lo demás). */
export function iniciarEstado(): void {
  proyectos = new Proyectos()
  ajustes = new Ajustes()
  creaciones = new Creaciones()
  carpetaMuestras = join(app.getPath('userData'), 'muestras-voz')
}
