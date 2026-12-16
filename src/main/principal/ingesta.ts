import { dialog, ipcMain } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import type { IngestaResultado } from '../../shared/api'
import type { Project } from '../../shared/types'
import { crearMiniatura, crearProxy, probeVideo } from '../ffmpeg'
import { ajustes, enviarProgreso, proyectos } from './estado'
import { MARCA_POR_DEFECTO } from '../../shared/timeline/subtitulosEstilo'

/** Un proyecto nuevo a partir de un video (el de «Nuevo proyecto» o el que entrega una creación). */

// Importar un video: lo usa «Nuevo proyecto» y «Abrir en el editor» de una creación.
export const ingerir = async (ruta: unknown, nombreDado?: string): Promise<IngestaResultado> => {
  if (typeof ruta !== 'string' || !existsSync(ruta)) {
    throw new Error('No encuentro ese archivo.')
  }

  const info = await probeVideo(ruta)
  const id = randomUUID()
  const nombre = nombreDado?.trim() || basename(ruta, extname(ruta)).replace(/[_-]+/g, ' ').trim() || 'Clase'
  const carpeta = proyectos.carpeta(id)
  const marcaGuardada = (await ajustes.preferencias()).marca

  const proyecto: Project = {
    id,
    name: nombre,
    source: {
      path: ruta,
      name: basename(ruta),
      duration: info.duration,
      width: info.width,
      height: info.height,
      fps: info.fps
    },
    // Tu marca (Ajustes de marca) si la guardaste; si no, la de siempre.
    brand: marcaGuardada
      ? { name: marcaGuardada.name || nombre, primary: marcaGuardada.primary, secondary: marcaGuardada.secondary, font: marcaGuardada.font, ...(marcaGuardada.logo && existsSync(marcaGuardada.logo) ? { logo: marcaGuardada.logo } : {}) }
      : { name: nombre, primary: MARCA_POR_DEFECTO.primary, secondary: MARCA_POR_DEFECTO.secondary, font: 'Inter' },
    createdAt: Date.now(),
    updatedAt: Date.now(),
    transcription: 'pendiente'
  }

  proyectos.create(proyecto)
  enviarProgreso({ id, fase: 'ingesta', pct: 0.05, texto: 'Leyendo el video' })

  try {
    await crearMiniatura(
      ruta,
      join(carpeta, 'miniatura.jpg'),
      Math.min(2, Math.max(0, info.duration / 2))
    )
    proyecto.thumbnail = 'miniatura.jpg'
    proyectos.save(proyecto)
    enviarProgreso({ id, fase: 'ingesta', pct: 0.25, texto: 'Miniatura lista' })
  } catch {
    // Sin miniatura, la interfaz usa su degradado.
  }

  // El proxy se genera en segundo plano: importar no debe esperar a un video de dos horas.
  if (info.height > 720 && info.duration > 30) {
    void crearProxy(ruta, join(carpeta, 'proxy.mp4'), info.duration, (pct) => {
      enviarProgreso({ id, fase: 'ingesta', pct: 0.25 + pct * 0.75, texto: 'Generando proxy' })
    })
      .then(() => {
        const actual = proyectos.get(id)
        if (!actual) return
        actual.proxy = 'proxy.mp4'
        proyectos.save(actual)
        enviarProgreso({ id, fase: 'ingesta', pct: 1, texto: 'Proxy listo' })
      })
      .catch(() => {
        enviarProgreso({ id, fase: 'ingesta', pct: 1, texto: 'Sin proxy; se usará el original' })
      })
  } else {
    enviarProgreso({ id, fase: 'ingesta', pct: 1, texto: 'Video listo' })
  }

  return {
    project: proyecto,
    videoUrl: `recorte-media://${id}/fuente`,
    thumbnailUrl: proyecto.thumbnail ? `recorte-media://${id}/${proyecto.thumbnail}` : undefined
  }
}

/** Sus canales de la interfaz (y lo que arranca con ellos): una vez, al abrir la app. */
export function registrarIngesta(): void {
  ipcMain.handle('dialog:open-video', async () => {
    const resultado = await dialog.showOpenDialog({
      title: 'Elegir una clase o webinar',
      properties: ['openFile'],
      filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v'] }]
    })
    return resultado.canceled ? null : resultado.filePaths[0]
  })
  ipcMain.handle('proyecto:crear', (_evento, ruta: unknown) => ingerir(ruta))
}
