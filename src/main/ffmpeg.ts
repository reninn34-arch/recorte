import { execFile, spawn, spawnSync } from 'node:child_process'
import { promisify } from 'node:util'
import { statSync } from 'node:fs'

const exec = promisify(execFile)

export interface VideoInfo {
  duration: number
  width: number
  height: number
  fps: number
  hasAudio: boolean
  /** El códec del video (h264, hevc, prores…). */
  codec?: string
  /** Tiene transparencia (un webm con alfa, ProRes 4444…): una copia en MP4 la perdería. */
  alfa?: boolean
}

export const rutaFfmpeg = (): string => process.env.RECORTE_FFMPEG ?? 'ffmpeg'
export const rutaFfprobe = (): string => process.env.RECORTE_FFPROBE ?? 'ffprobe'

/**
 * Las transiciones de `xfade` que trae el FFmpeg de este equipo (las de tapar y destapar llegaron en la 7.0). Se
 * mira una vez; si no se puede saber, se dan por buenas.
 */
let transicionesXfade: Set<string> | null | undefined
export function hayTransicionXfade(nombre: string): boolean {
  if (transicionesXfade === undefined) {
    try {
      const r = spawnSync(rutaFfmpeg(), ['-hide_banner', '-h', 'filter=xfade'], { encoding: 'utf8', windowsHide: true, timeout: 15000 })
      const nombres = [...(r.stdout ?? '').matchAll(/^\s{4,}([a-z]+)\s+-?\d+\s/gm)].map((m) => m[1])
      transicionesXfade = nombres.length ? new Set(nombres) : null
    } catch {
      transicionesXfade = null
    }
  }
  return transicionesXfade === null || transicionesXfade.has(nombre)
}

/**
 * Si `setparams` de este FFmpeg sabe poner dónde va el color en 4:2:0 (`chroma_location`; el de Ubuntu 6.x no). Se
 * mira una vez; si no se puede saber, se da por que no.
 */
let conUbicacionColor: boolean | undefined
export function haySetparamsUbicacionColor(): boolean {
  if (conUbicacionColor === undefined) {
    try {
      const r = spawnSync(rutaFfmpeg(), ['-hide_banner', '-h', 'filter=setparams'], { encoding: 'utf8', windowsHide: true, timeout: 15000 })
      conUbicacionColor = /chroma_location/.test(r.stdout ?? '')
    } catch {
      conUbicacionColor = false
    }
  }
  return conUbicacionColor
}

/**
 * El codificador H.264 de este equipo: el de la tarjeta gráfica (NVIDIA NVENC, AMD AMF o Intel Quick Sync) si de verdad
 * codifica (se prueba una vez por sesión con un video corto), o libx264 (el procesador). RECORTE_CODIFICADOR=cpu lo fuerza.
 */
let codificador: Promise<string> | null = null
export function codificadorH264(): Promise<string> {
  if (codificador) return codificador
  if ((process.env.RECORTE_CODIFICADOR ?? '').toLowerCase() === 'cpu') return (codificador = Promise.resolve('libx264'))
  codificador = (async () => {
    for (const nombre of ['h264_nvenc', 'h264_amf', 'h264_qsv']) {
      const ok = await new Promise<boolean>((resolver) => {
        const p = spawn(
          rutaFfmpeg(),
          ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1080x1920:d=0.3:r=30', '-pix_fmt', 'yuv420p', ...argsH264(nombre, 20), '-f', 'null', '-'],
          { windowsHide: true }
        )
        const reloj = setTimeout(() => p.kill(), 30_000)
        p.on('error', () => resolver(false))
        p.on('close', (codigo) => {
          clearTimeout(reloj)
          resolver(codigo === 0)
        })
      })
      if (ok) return nombre
    }
    return 'libx264'
  })()
  return codificador
}

/** Los argumentos de cada codificador, con una calidad parecida a libx264 con ese `crf` (preset veryfast). */
/** El filtro que deja el video en BT.709 (rango de TV) y las etiquetas que lo dicen en el archivo. */
export const A_BT709 = 'scale=out_color_matrix=bt709:out_range=tv'
export const ETIQUETAS_BT709 = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv']

const colores = new Map<string, string>()
/**
 * El filtro que va antes que los demás al leer un video HD que no dice su matriz de color (muchos hechos con IA): FFmpeg
 * lo tomaría por BT.601 y al pasarlo a BT.709 le cambiaría el color; los reproductores y el monitor lo ven en BT.709.
 */
export function colorSinEtiqueta(ruta: string): string {
  let clave: string
  try {
    const e = statSync(ruta)
    clave = `${ruta}|${e.size}|${e.mtimeMs}`
  } catch {
    return ''
  }
  let filtro = colores.get(clave)
  if (filtro === undefined) {
    const r = spawnSync(rutaFfprobe(), ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,pix_fmt,color_space', '-of', 'json', ruta], { encoding: 'utf8', windowsHide: true, timeout: 15000 })
    let s: { width?: number; height?: number; pix_fmt?: string; color_space?: string } | undefined
    try {
      s = JSON.parse(r.stdout).streams?.[0]
    } catch {
      s = undefined
    }
    const hd = Math.min(s?.width ?? 0, s?.height ?? 0) >= 720
    filtro = s && hd && /^yuv/.test(s.pix_fmt ?? '') && (!s.color_space || s.color_space === 'unknown') ? 'setparams=colorspace=bt709,' : ''
    colores.set(clave, filtro)
  }
  return filtro
}

export function argsH264(nombre: string, crf: number): string[] {
  if (nombre === 'h264_nvenc') return ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', String(crf + 2), '-b:v', '0']
  if (nombre === 'h264_amf') return ['-c:v', 'h264_amf', '-quality', 'quality', '-rc', 'cqp', '-qp_i', String(crf), '-qp_p', String(crf + 2), '-qp_b', String(crf + 4)]
  if (nombre === 'h264_qsv') return ['-c:v', 'h264_qsv', '-global_quality', String(crf + 2)]
  return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf)]
}

/** El codificador H.265 (HEVC): el de la tarjeta gráfica si de verdad codifica, o libx265 (el procesador). */
let codificador265: Promise<string> | null = null
export function codificadorH265(): Promise<string> {
  if (codificador265) return codificador265
  if ((process.env.RECORTE_CODIFICADOR ?? '').toLowerCase() === 'cpu') return (codificador265 = Promise.resolve('libx265'))
  codificador265 = (async () => {
    for (const nombre of ['hevc_nvenc', 'hevc_amf', 'hevc_qsv']) {
      const ok = await new Promise<boolean>((resolver) => {
        const p = spawn(rutaFfmpeg(), ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1080x1920:d=0.3:r=30', '-pix_fmt', 'yuv420p', ...argsH265(nombre, 24), '-f', 'null', '-'], { windowsHide: true })
        const reloj = setTimeout(() => p.kill(), 30_000)
        p.on('error', () => resolver(false))
        p.on('close', (codigo) => {
          clearTimeout(reloj)
          resolver(codigo === 0)
        })
      })
      if (ok) return nombre
    }
    return 'libx265'
  })()
  return codificador265
}

/** Los argumentos de cada codificador H.265, con una calidad parecida a libx265 con ese `crf`. */
export function argsH265(nombre: string, crf: number): string[] {
  if (nombre === 'hevc_nvenc') return ['-c:v', 'hevc_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', String(crf + 2), '-b:v', '0']
  if (nombre === 'hevc_amf') return ['-c:v', 'hevc_amf', '-quality', 'quality', '-rc', 'cqp', '-qp_i', String(crf), '-qp_p', String(crf + 2)]
  if (nombre === 'hevc_qsv') return ['-c:v', 'hevc_qsv', '-global_quality', String(crf + 2)]
  return ['-c:v', 'libx265', '-preset', 'veryfast', '-crf', String(crf + 2), '-x265-params', 'log-level=error']
}

function fpsDe(cadena?: string): number {
  if (!cadena) return 0
  const [num, den] = cadena.split('/').map(Number)
  if (!num) return 0
  const fps = den ? num / den : num
  return Math.round(fps * 100) / 100
}

/** VP8/VP9 con alfa lo marca con la etiqueta ALPHA_MODE (ffprobe lo muestra como yuv420p); los demás, con su formato de píxel. */
function tieneAlfa(video: { pix_fmt?: string; tags?: Record<string, string> }): boolean {
  const etiqueta = Object.entries(video.tags ?? {}).find(([k]) => k.toLowerCase() === 'alpha_mode')?.[1]
  if (etiqueta === '1') return true
  return /^(yuva|rgba|bgra|argb|abgr|gbrap|ya)/.test(video.pix_fmt ?? '')
}

const sondeados = new Map<string, Promise<VideoInfo>>()

/** Lo que dice ffprobe de un archivo; el mismo archivo (misma fecha y tamaño) no se pregunta dos veces. */
export function probeVideo(ruta: string): Promise<VideoInfo> {
  let clave = ruta
  try {
    const s = statSync(ruta)
    clave = `${ruta}|${s.mtimeMs}|${s.size}`
  } catch {
    return sondear(ruta)
  }
  let hecho = sondeados.get(clave)
  if (!hecho) {
    hecho = sondear(ruta)
    sondeados.set(clave, hecho)
    hecho.catch(() => sondeados.delete(clave))
    if (sondeados.size > 500) sondeados.delete(sondeados.keys().next().value!)
  }
  return hecho
}

async function sondear(ruta: string): Promise<VideoInfo> {
  const { stdout } = await exec(
    rutaFfprobe(),
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', ruta],
    { maxBuffer: 16 * 1024 * 1024 }
  )

  const datos = JSON.parse(stdout) as {
    format?: { duration?: string }
    streams?: Array<{
      codec_type?: string
      width?: number
      height?: number
      avg_frame_rate?: string
      r_frame_rate?: string
      duration?: string
      codec_name?: string
      pix_fmt?: string
      tags?: Record<string, string>
      side_data_list?: Array<{ rotation?: number }>
    }>
  }

  const video = datos.streams?.find((s) => s.codec_type === 'video')
  if (!video) throw new Error('El archivo no tiene pista de video.')

  const rotacion = Math.abs(Number(video.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0))
  const girado = rotacion === 90 || rotacion === 270

  return {
    duration: Number(datos.format?.duration ?? video.duration ?? 0),
    width: Number(girado ? video.height : video.width ?? 0),
    height: Number(girado ? video.width : video.height ?? 0),
    fps: fpsDe(video.avg_frame_rate ?? video.r_frame_rate),
    hasAudio: datos.streams?.some((s) => s.codec_type === 'audio') ?? false,
    codec: video.codec_name,
    alfa: tieneAlfa(video)
  }
}

/** Duración de cualquier audio o video, en segundos (0 si no se puede leer). */
export async function duracionMedio(ruta: string): Promise<number> {
  try {
    const { stdout } = await exec(rutaFfprobe(), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', ruta], {
      timeout: 30_000
    })
    const d = Number(stdout.trim())
    return Number.isFinite(d) ? d : 0
  } catch {
    return 0
  }
}

export async function crearMiniatura(ruta: string, salida: string, segundo: number): Promise<void> {
  await exec(
    rutaFfmpeg(),
    [
      '-y',
      '-ss', String(Math.max(0, segundo)),
      '-i', ruta,
      '-frames:v', '1',
      '-vf', 'scale=640:-2',
      '-q:v', '3',
      salida
    ],
    { maxBuffer: 4 * 1024 * 1024 }
  )
}

/** Genera un proxy 720p para que la vista previa no cargue el original de 4K. */
export function crearProxy(
  ruta: string,
  salida: string,
  duracion: number,
  onProgreso: (pct: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const hijo = spawn(
      rutaFfmpeg(),
      [
        '-y',
        '-i', ruta,
        '-vf', "scale=-2:'min(720,ih)'",
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '26',
        // Un fotograma clave por segundo: la timeline salta entre cortes y
        // buscar en el proxy debe ser casi instantáneo.
        '-g', '30',
        '-keyint_min', '30',
        '-c:a', 'aac',
        '-b:a', '96k',
        '-movflags', '+faststart',
        salida
      ],
      { windowsHide: true }
    )

    let cola = ''
    let error = ''

    hijo.stderr.on('data', (buf) => {
      const texto = buf.toString()
      cola = (cola + texto).slice(-4000)
      if (duracion > 0) {
        const tiempos = [...cola.matchAll(/time=(\d+):(\d+):(\d+\.\d+)/g)]
        const ultimo = tiempos.at(-1)
        if (ultimo) {
          const seg = Number(ultimo[1]) * 3600 + Number(ultimo[2]) * 60 + Number(ultimo[3])
          onProgreso(Math.min(seg / duracion, 0.99))
        }
      }
      if (texto.includes('Error')) error = texto
    })

    hijo.on('error', reject)
    hijo.on('close', (codigo) => {
      if (codigo === 0) resolve()
      else reject(new Error(error.trim() || `FFmpeg terminó con código ${codigo}.`))
    })
  })
}


/**
 * Ejecuta FFmpeg sin bloquear la app: como spawnSync, pero la ventana sigue respondiendo mientras trabaja.
 * (spawnSync en el proceso principal congela todas las ventanas hasta que termina.)
 */
export function ffmpegAsync(
  argumentos: string[],
  opciones: { timeout?: number; cwd?: string; windowsHide?: boolean; encoding?: string } = {}
): Promise<{ status: number | null; stdout: Buffer; stderr: string }> {
  return new Promise((resolver) => {
    const hijo = spawn(rutaFfmpeg(), argumentos, { windowsHide: true, cwd: opciones.cwd })
    const salida: Buffer[] = []
    let fallo = ''
    hijo.stdout.on('data', (b: Buffer) => salida.push(b))
    hijo.stderr.on('data', (b: Buffer) => (fallo = (fallo + b.toString()).slice(-8000)))
    const reloj = opciones.timeout ? setTimeout(() => hijo.kill(), opciones.timeout) : null
    hijo.on('error', (e) => {
      if (reloj) clearTimeout(reloj)
      resolver({ status: null, stdout: Buffer.concat(salida), stderr: String(e) })
    })
    hijo.on('close', (codigo) => {
      if (reloj) clearTimeout(reloj)
      resolver({ status: codigo, stdout: Buffer.concat(salida), stderr: fallo })
    })
  })
}
