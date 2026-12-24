import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { basename, isAbsolute, join, relative, resolve } from 'node:path'
import type { Creacion } from '../../shared/creacion'
import type { PedidoFlow } from '../../shared/flow'
import { buscarActualizacion, estadoActualizacion, instalarActualizacion } from '../actualizar'
import { carpetaPorDefecto, copiarAVideos, migrarCarpetaVideos } from '../carpetas'
import { ejecutar } from '../crear'
import { abrirFlow, agregarCuentaFlow, ajustesFlow, estadoFlow, leerSaldosFlow, pedirFlow, quitarCuentaFlow } from '../flow'
import { conectadoMuse } from '../agentes'
import { estadoChatGPT } from '../imagenchatgpt'
import { estadoMuse } from '../muse'
import { estadoSistema, instalarHerramienta } from '../sistema'
import { buscarPython, rutaScriptPython } from '../transcribir'
import { ajustes, creaciones, proyectos } from './estado'

/** Los ajustes: Flow, la carpeta de los videos, el sistema, las preferencias y las actualizaciones. */

// ===== Dónde quedan los videos del usuario =====
/** Al abrir: la carpeta de videos por defecto pasa de «Recorte» a «Obsicut» (y la ruta guardada se pone al día). */
export async function migrarVideos(): Promise<void> {
  if (app.commandLine.hasSwitch('user-data-dir')) return
  try {
    const nueva = migrarCarpetaVideos(await ajustes.carpetaVideos())
    if (nueva) await ajustes.guardarCarpetaVideos(nueva)
  } catch {
    /* sin migrar: sigue la carpeta de antes */
  }
}
export const carpetaVideos = async () => (await ajustes.carpetaVideos()) ?? carpetaPorDefecto()
const estadoCarpeta = async () => ({ ruta: await carpetaVideos(), elegida: (await ajustes.carpetaVideos()) !== null })
/** Copia el MP4 de una creación a la carpeta del usuario y lo dice en el mensaje. */
export const copiarCreacion = async (c: Creacion): Promise<string | null> => {
  if (!c.salida) return null
  try {
    const destino = copiarAVideos(await carpetaVideos(), c.guion?.titulo ?? c.nombre, join(creaciones.carpeta(c.id), c.salida), `${c.guion?.titulo ?? c.nombre} v${c.version}.mp4`)
    c.copia = destino
    return destino
  } catch {
    return null
  }
}

/** Sus canales de la interfaz (y lo que arranca con ellos): una vez, al abrir la app. */
export function registrarAjustesApp(): void {
  ipcMain.handle('flow:estado', () => estadoFlow())
  ipcMain.handle('flow:ajustes', (_evento, cambio: unknown) => ajustesFlow((cambio ?? {}) as { aportar?: boolean; derechos?: boolean }))
  ipcMain.handle('flow:agregar', () => agregarCuentaFlow())
  ipcMain.handle('flow:quitar', (_evento, correo: unknown) => (typeof correo === 'string' ? quitarCuentaFlow(correo) : estadoFlow()))
  ipcMain.handle('flow:abrir', (_evento, correo: unknown) => (typeof correo === 'string' ? abrirFlow(correo) : undefined))
  ipcMain.handle('flow:saldos', () => leerSaldosFlow())
  ipcMain.handle('flow:generar', async (_evento, destino: unknown, pedido: unknown) => {
    const d = (destino ?? {}) as { creacion?: unknown; proyecto?: unknown }
    const p = (pedido ?? {}) as Partial<PedidoFlow>
    if ((p.tipo !== 'imagen' && p.tipo !== 'video') || typeof p.prompt !== 'string' || !p.prompt.trim()) {
      throw new Error('Pedido de Flow inválido.')
    }
    // Lo generado vive dentro del proyecto o de la creación, para que el editor y la composición lo usen.
    const carpetaBase =
      typeof d.creacion === 'string' ? join(creaciones.carpeta(d.creacion), 'composicion') : typeof d.proyecto === 'string' ? proyectos.carpeta(d.proyecto) : null
    if (!carpetaBase) throw new Error('Falta dónde guardar lo generado.')
    const r = await pedirFlow(
      {
        tipo: p.tipo,
        prompt: p.prompt.slice(0, 2000),
        formato: typeof p.formato === 'string' ? p.formato : '9:16',
        ...(typeof p.modelo === 'string' ? { modelo: p.modelo } : {}),
        ...(typeof p.tope === 'number' ? { tope: Math.max(0, Math.min(200, p.tope)) } : {}),
        ...(Array.isArray(p.referencias) ? { referencias: p.referencias.filter((x): x is string => typeof x === 'string') } : {})
      },
      join(carpetaBase, 'media')
    )
    return { ...r, relativo: `media/${basename(r.archivo)}` }
  })
  ipcMain.handle('carpeta:estado', () => estadoCarpeta())
  ipcMain.handle('carpeta:elegir', async () => {
    const r = await dialog.showOpenDialog({
      title: 'Elige dónde guardar tus videos',
      defaultPath: await carpetaVideos(),
      properties: ['openDirectory', 'createDirectory', 'promptToCreate']
    })
    if (r.canceled || !r.filePaths[0]) return null
    mkdirSync(r.filePaths[0], { recursive: true })
    await ajustes.guardarCarpetaVideos(r.filePaths[0])
    return estadoCarpeta()
  })
  ipcMain.handle('carpeta:propuesta', async () => {
    mkdirSync(carpetaPorDefecto(), { recursive: true })
    await ajustes.guardarCarpetaVideos(carpetaPorDefecto())
    return estadoCarpeta()
  })
  ipcMain.handle('carpeta:abrir', async (_evento, ruta: unknown) => {
    const base = await carpetaVideos()
    mkdirSync(base, { recursive: true })
    // Solo abre la carpeta de videos o algo dentro de ella.
    const dentro = typeof ruta === 'string' && (() => { const r = relative(resolve(base), resolve(ruta)); return r === '' || (!r.startsWith('..') && !isAbsolute(r)) })()
    const objetivo = dentro ? (ruta as string) : base
    if (existsSync(objetivo) && !statSync(objetivo).isDirectory()) shell.showItemInFolder(objetivo)
    else await shell.openPath(objetivo)
  })
  ipcMain.handle('sistema:estado', () => estadoSistema())
  // Cuánto tardaría este equipo en un video del agente: el kit dibuja unos cuadros de prueba (unos segundos).
  ipcMain.handle('sistema:medir-render', async () => {
    const py = await buscarPython()
    const kit = rutaScriptPython(join('kit', 'kit.py'))
    if (!py || !existsSync(kit)) throw new Error('Hace falta Python para medirlo (instálalo justo arriba).')
    const cita = (x: string) => (/[\s"]/.test(x) ? `"${x}"` : x)
    const r = await ejecutar([[py.cmd, ...py.args].map(cita).join(' '), cita(kit), 'medir'], app.getPath('temp'), 180_000)
    const linea = r.salida.trim().split(/\r?\n/).filter((l) => l.startsWith('{')).pop()
    if (r.codigo !== 0 || !linea) throw new Error(r.salida.trim().split(/\r?\n/).pop() || 'No pude medirlo.')
    return JSON.parse(linea)
  })
  ipcMain.handle('sistema:abrir-datos', async () => {
    await shell.openPath(app.getPath('userData'))
  })
  ipcMain.handle('sistema:instalar', (_evento, id: unknown) =>
    typeof id === 'string'
      ? instalarHerramienta(id, (pct, texto) => {
          for (const w of BrowserWindow.getAllWindows()) w.webContents.send('herramienta', { id, pct, texto })
        })
      : { ok: false, error: 'Herramienta desconocida.' }
  )
  ipcMain.handle('preferencias:cargar', () => ajustes.preferencias())
  ipcMain.handle('preferencias:guardar', (_evento, cambio: unknown) => ajustes.guardarPreferencias((cambio ?? {}) as object))

  ipcMain.handle('muse:estado', () => estadoMuse(conectadoMuse()))
  ipcMain.handle('chatgpt:estado', () => estadoChatGPT())
  ipcMain.handle('actualizacion:estado', () => estadoActualizacion())
  ipcMain.handle('actualizacion:buscar', () => buscarActualizacion())
  ipcMain.handle('actualizacion:instalar', () => instalarActualizacion())
}
