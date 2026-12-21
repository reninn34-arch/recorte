import { ipcMain } from 'electron'
import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { EstadoModelos3d, Modelo3dVista } from '../../shared/modelos3d'
import { buscarBlender } from '../blender'
import { borrarModelo3d, listarModelos3d, type Modelo3dPropio } from '../personajes3d'
import { traerModelo3d } from '../taller3d'
import { ajustes } from './estado'

/** El panel «3D» del editor: los personajes y escenarios propios, y si los agentes pueden usar Blender. */

function vistaDe(m: Modelo3dPropio): Modelo3dVista {
  const vista = join(m.carpeta, 'vista.jpg')
  return {
    id: m.id,
    tipo: m.tipo,
    nombre: m.nombre,
    descripcion: m.descripcion,
    acciones: m.tipo === 'personaje' ? Object.keys(m.acciones) : [],
    // la fecha: al reemplazarlo, la interfaz no se queda con la imagen vieja
    ...(existsSync(vista) ? { vista: `recorte-media://modelos3d/${m.id}.jpg?v=${Math.round(statSync(vista).mtimeMs)}` } : {})
  }
}

async function estado(): Promise<EstadoModelos3d> {
  const b = buscarBlender()
  return { modelos: listarModelos3d().map(vistaDe), blender: b ? { version: b.version } : null, permitido: (await ajustes.preferencias()).blender === true }
}

export function registrarModelos3d(): void {
  ipcMain.handle('modelos3d:estado', () => estado())
  ipcMain.handle('modelos3d:traer', async (_evento, pedido: unknown) => {
    const p = (pedido ?? {}) as { ruta?: unknown; nombre?: unknown; tipo?: unknown; frente?: unknown; reemplazar?: unknown }
    if (typeof p.ruta !== 'string' || typeof p.nombre !== 'string') throw new Error('Elige un archivo y ponle un nombre.')
    const r = await traerModelo3d({
      ruta: p.ruta,
      nombre: p.nombre,
      tipo: p.tipo === 'escenario' ? 'escenario' : 'personaje',
      ...(typeof p.frente === 'number' ? { frente: p.frente } : {}),
      reemplazar: p.reemplazar === true
    })
    r.limpiar()
    return vistaDe(r.modelo)
  })
  ipcMain.handle('modelos3d:borrar', (_evento, id: unknown) => typeof id === 'string' && borrarModelo3d(id))
}
