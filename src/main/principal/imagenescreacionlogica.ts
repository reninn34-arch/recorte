import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { COSTO_CLIP, type Creacion } from '../../shared/creacion'
import type { CambioImagen, ImagenCreacion } from '../../shared/imagenescreacion'
import { guardar } from '../disco'

/** Lo que se lee y se guarda del pliegue «Imágenes» sin tocar Flow ni la interfaz (para poder probarlo solo). */
const IMAGEN = /\.(png|jpe?g|webp)$/i

export function leerCambios(carpeta: string): Record<string, CambioImagen> {
  try {
    return JSON.parse(readFileSync(join(carpeta, 'imagenes-creacion.json'), 'utf8')) as Record<string, CambioImagen>
  } catch {
    return {}
  }
}
export const guardarCambios = (carpeta: string, c: Record<string, CambioImagen>) => guardar(join(carpeta, 'imagenes-creacion.json'), JSON.stringify(c, null, 2))

interface PedidoMedio {
  id: string
  tipo: 'imagen' | 'clip'
  prompt: string
  referencias: string[]
  archivo?: string
  hora: number
}

/** Lo que pidió el agente a Recorte (pedido-*.json) y lo que salió (respuesta-*.json), en el orden en que se pidió. */
function pedidosDe(trabajo: string): PedidoMedio[] {
  const dir = join(trabajo, 'medios')
  let nombres: string[]
  try {
    nombres = readdirSync(dir)
  } catch {
    return []
  }
  const salida: PedidoMedio[] = []
  for (const n of nombres) {
    const id = /^pedido-([\w-]{1,40})\.json$/.exec(n)?.[1]
    if (!id) continue
    try {
      const p = JSON.parse(readFileSync(join(dir, n), 'utf8').replace(/^﻿/, '')) as { tipo?: unknown; prompt?: unknown; referencias?: unknown }
      const r = JSON.parse(readFileSync(join(dir, `respuesta-${id}.json`), 'utf8').replace(/^﻿/, '')) as { ok?: boolean; archivo?: unknown }
      if (!r.ok || typeof r.archivo !== 'string' || !existsSync(join(trabajo, r.archivo))) continue
      salida.push({
        id,
        tipo: p.tipo === 'clip' ? 'clip' : 'imagen',
        prompt: typeof p.prompt === 'string' ? p.prompt : '',
        referencias: (Array.isArray(p.referencias) ? p.referencias : []).filter((x): x is string => typeof x === 'string'),
        archivo: r.archivo,
        hora: statSync(join(dir, n)).mtimeMs
      })
    } catch {
      // Un pedido a medias o sin respuesta todavía: no cuenta.
    }
  }
  return salida.sort((a, b) => a.hora - b.hora)
}

/** Las referencias vienen como el agente las escribió (`medios/x.png`, a veces con `./` o ruta completa): se comparan por nombre. */
const mismoArchivo = (a: string, b: string) => basename(a.replace(/\\/g, '/')) === basename(b.replace(/\\/g, '/'))

export function imagenesDe(c: Pick<Creacion, 'flow'>, carpeta: string): ImagenCreacion[] {
  const trabajo = join(carpeta, 'trabajo')
  const pedidos = pedidosDe(trabajo)
  const cambios = leerCambios(carpeta)
  const clips = pedidos.filter((p) => p.tipo === 'clip')
  const modeloVideo = c.flow?.modeloVideo
  const costoClip = modeloVideo ? COSTO_CLIP[modeloVideo] : undefined
  return pedidos
    .filter((p) => p.tipo === 'imagen' && p.archivo && IMAGEN.test(p.archivo))
    .map((p, i): ImagenCreacion => {
      const id = p.archivo as string
      const cambio = cambios[id]
      // El clip que parte de esta imagen: el último pedido de clip que la usa como referencia.
      const clip = [...clips].reverse().find((k) => k.referencias.some((r) => mismoArchivo(r, id)))
      const versiones = cambio?.versiones?.length ? cambio.versiones.filter((v) => existsSync(join(trabajo, v))) : [id]
      const actual = cambio && versiones.includes(cambio.actual) ? cambio.actual : (versiones.at(-1) ?? id)
      const clipNuevo = cambio?.clipNuevo && existsSync(join(trabajo, cambio.clipNuevo)) ? cambio.clipNuevo : undefined
      // Lo que el video ya usa (tras ponerlo) frente a lo vigente: lo que difiere falta por poner.
      const imagenPendiente = actual !== (cambio?.puestoImagen ?? id)
      const clipPendiente = Boolean(clipNuevo) && clipNuevo !== cambio?.puestoClip
      return {
        id,
        actual,
        versiones,
        prompt: p.prompt.slice(0, 600),
        toma: i + 1,
        ...(clip?.archivo ? { clip: { archivo: clip.archivo, prompt: clip.prompt.slice(0, 600) } } : {}),
        ...(clipNuevo ? { clipNuevo } : {}),
        estado: clipPendiente ? 'clip-listo' : imagenPendiente ? 'cambiada' : cambio?.puestoImagen || cambio?.puestoClip ? 'puesta' : 'aprobada',
        ...(clip && costoClip ? { costoClip } : {})
      }
    })
}

