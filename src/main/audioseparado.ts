import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { separarAudio, type Timeline } from '../shared/timeline'
import type { Project } from '../shared/types'
import { duracionMedio, ffmpegAsync, rutaFfprobe } from './ffmpeg'

type Flujo = { tags?: { title?: string; handler_name?: string }; disposition?: { default?: number } }

/** Un archivo por flujo de audio, nunca uno por canal de estéreo. Un solo proceso decodifica todos. */
export async function separarFlujos(p: Project, tl: Timeline, numero: number, carpeta: string) {
  const clip = tl.clips[numero - 1]
  if (!clip) throw new Error('No existe ese clip.')
  if (tl.pistas?.video?.bloqueada || tl.pistas?.sonidos?.bloqueada) throw new Error('Desbloquea las pistas de vídeo y sonidos.')
  if (tl.sonidos?.some(s => s.deClip === clip.id)) throw new Error('El audio de este clip ya está separado. Usa cambiar_sonido.')
  if (clip.rampa) throw new Error('La rampa de velocidad requiere separar el audio antes de aplicarla.')
  const medio = p.medios?.find(m => m.id === clip.fuente && m.tipo === 'video')
  const ruta = clip.fuente === 'principal' ? p.source.path : medio?.ruta
  if (!ruta) throw new Error('Solo se separa el sonido de un vídeo.')
  const { stdout } = await promisify(execFile)(rutaFfprobe(), [
    '-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index:stream_tags=title,handler_name:stream_disposition=default', '-of', 'json', ruta
  ], { windowsHide: true, timeout: 30_000 })
  const flujos: Flujo[] = JSON.parse(stdout).streams ?? []
  if (!flujos.length) return { timeline: tl, nota: 'El clip no contiene audio.' }
  if (flujos.length > 32) throw new Error('Hay más de 32 flujos de audio. Importa los archivos individuales con poner_audio.')
  const activa = Math.max(0, flujos.findIndex(f => f.disposition?.default))
  const media = join(carpeta, 'media')
  mkdirSync(media, { recursive: true })
  const archivos = flujos.map(() => `audio-${randomUUID()}.flac`)
  const filtros = ['aresample=48000:async=1:first_pts=0']
  for (let v = clip.velocidad ?? 1; Math.abs(v - 1) > 0.001 && v > 0 && Number.isFinite(v);) {
    const paso = Math.max(0.5, Math.min(2, v))
    filtros.push(`atempo=${paso}`)
    v /= paso
  }
  try {
    const r = await ffmpegAsync(['-v', 'error', '-nostdin', '-ss', String(clip.entrada), '-t', String(clip.salida - clip.entrada), '-i', ruta,
      ...archivos.flatMap((nombre, i) => ['-map', `0:a:${i}`, '-af', filtros.join(','), '-ac', '2', '-c:a', 'flac', '-compression_level', '1', join(media, nombre)])
    ], { timeout: 300_000 })
    if (r.status !== 0) throw new Error('FFmpeg no pudo extraer todas las pistas de audio.')
    let timeline = tl
    for (const [i, archivo] of archivos.entries()) {
      const duracion = await duracionMedio(join(media, archivo))
      if (!(duracion > 0)) throw new Error('Hay una pista sin audio utilizable en este tramo.')
      const tags = flujos[i].tags
      const etiqueta = tags?.title || (tags?.handler_name !== 'SoundHandler' && tags?.handler_name) || medio?.nombre || p.name
      const nombre = `Audio ${i + 1} · ${etiqueta}`
      timeline = separarAudio(timeline, clip.id, `media/${archivo}`, nombre, duracion)
      // Una pista puede ser la mezcla de referencia. Mantener la escucha original hasta que el usuario elija.
      if (i !== activa || clip.mudo) {
        timeline = { ...timeline, sonidos: timeline.sonidos?.map(s => s.archivo === `media/${archivo}` ? { ...s, volumen: 0 } : s) }
      }
    }
    const nota = flujos.length === 1
      ? 'Separé el audio del vídeo en una pieza. El archivo tiene un solo flujo. Para ajustar voz, música y efectos por separado necesito sus originales.'
      : `Separé ${flujos.length} flujos en pistas independientes. Para conservar la escucha original solo está activo el flujo ${activa + 1}. Ajusta los niveles con cambiar_sonido.`
    return { timeline, nota: clip.mudo ? 'El clip estaba silenciado. Las pistas siguen a volumen cero.' : nota }
  } catch (e) {
    for (const archivo of archivos) rmSync(join(media, archivo), { force: true })
    throw e
  }
}
