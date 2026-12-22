import { spawn } from 'node:child_process'
import { statSync } from 'node:fs'
import { rutaFfmpeg, rutaFfprobe } from './ffmpeg'

/**
 * Cómo quedó un archivo exportado: lo que dura, su tamaño, y el volumen y el pico de su sonido ya comprimido. Sin esto,
 * un agente tenía que medirlo por fuera para saber si el resultado estaba bien.
 */
export interface MedidaExportado {
  duracion?: number
  ancho?: number
  alto?: number
  fps?: number
  mb: number
  /** Volumen integrado (LUFS) y pico real (dB). Sin sonido o en silencio, no están. */
  lufs?: number
  pico?: number
}

function correr(programa: string, args: string[]): Promise<{ codigo: number | null; salida: string; error: string }> {
  return new Promise((listo) => {
    const hijo = spawn(programa, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let salida = ''
    let error = ''
    hijo.stdout.on('data', (b) => (salida += b.toString()))
    // De la medición solo hace falta el resumen del final.
    hijo.stderr.on('data', (b) => (error = (error + b.toString()).slice(-6000)))
    hijo.on('error', () => listo({ codigo: -1, salida, error }))
    hijo.on('close', (codigo) => listo({ codigo, salida, error }))
  })
}

const numero = (x: unknown): number | undefined => (x !== undefined && x !== '' && Number.isFinite(Number(x)) ? Number(x) : undefined)

export async function medirExportado(ruta: string): Promise<MedidaExportado> {
  const [datos, sonido] = await Promise.all([
    correr(rutaFfprobe(), ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height,avg_frame_rate', '-of', 'json', ruta]),
    correr(rutaFfmpeg(), ['-hide_banner', '-nostats', '-i', ruta, '-map', '0:a:0', '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'])
  ])
  const medida: MedidaExportado = { mb: statSync(ruta).size / 1e6 }
  try {
    const x = JSON.parse(datos.salida) as { format?: { duration?: string }; streams?: { codec_type?: string; width?: number; height?: number; avg_frame_rate?: string }[] }
    const v = x.streams?.find((s) => s.codec_type === 'video')
    const [a, b] = (v?.avg_frame_rate ?? '').split('/').map(Number)
    medida.duracion = numero(x.format?.duration)
    medida.ancho = v?.width
    medida.alto = v?.height
    medida.fps = a && b ? a / b : undefined
  } catch {
    // Sin ffprobe, solo el tamaño.
  }
  if (sonido.codigo === 0) {
    medida.lufs = numero(/I:\s+(-?[\d.]+) LUFS/.exec(sonido.error)?.[1])
    medida.pico = numero(/Peak:\s+(-?[\d.]+) dBFS/.exec(sonido.error)?.[1])
  }
  return medida
}

/** La medida en una línea, con un aviso si el sonido se pasa de 0 dB. */
export function textoExportado(m: MedidaExportado): string {
  const partes = [
    m.duracion !== undefined ? `${m.duracion.toFixed(2)} s` : '',
    m.ancho && m.alto ? `${m.ancho}×${m.alto}` : '',
    m.fps ? `${Math.round(m.fps * 100) / 100} cuadros por segundo` : '',
    `${m.mb < 10 ? m.mb.toFixed(1) : Math.round(m.mb)} MB`,
    m.lufs !== undefined && m.lufs > -69 ? `volumen ${m.lufs.toFixed(1)} LUFS${m.pico !== undefined ? `, pico ${m.pico.toFixed(1)} dB` : ''}` : 'sin sonido'
  ].filter(Boolean)
  return `${partes.join(' · ')}.${m.pico !== undefined && m.pico > 0 ? ' Ojo: el sonido pasa de 0 dB y puede distorsionar; exporta con "normalizar": true o baja el volumen de la música o de los sonidos.' : ''}`
}
