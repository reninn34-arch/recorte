import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { FlujoRapido, FuenteRapida, PedidoRapido } from '../../shared/motor/rapida'
import { escenaEn } from '../../shared/motor/escena'
import { duracionTimeline, filtrosEn, tramos } from '../../shared/timeline'
import { rutaFfmpeg, rutaFfprobe } from '../ffmpeg'
import { RotulosRapidos } from './rotulosRapidos'
import { leerImagen, tamLectura, type PedidoVideoMotor } from './videoMotor'

/**
 * La exportación rápida, del lado de la app: prepara las fuentes (el flujo de cada video para que lo decodifique la
 * tarjeta, las imágenes y los rótulos) y se lo pasa a la ventana oculta (preload/rapida.ts), que deja la imagen en
 * H.264 en crudo. El sonido lo hace FFmpeg como siempre (exportar.ts) y al final solo se juntan, sin recodificar.
 */

export interface VentanaRapida {
  exportar(p: PedidoRapido, rotulos: (indice: number) => Promise<unknown>, onAvance: (x: number) => void, corte?: AbortSignal): Promise<void>
}

let ventana: VentanaRapida | null = null

export function usarVentanaRapida(v: VentanaRapida | null): void {
  ventana = v
}

export function hayExportadorRapido(): boolean {
  return ventana !== null
}

const exec = promisify(execFile)

/** Prepara el flujo de un video para la tarjeta; null si ella no puede con él (se leerá con FFmpeg). */
async function prepararFlujo(ruta: string, archivo: string, signal?: AbortSignal): Promise<FlujoRapido | null> {
  const { stdout } = await exec(
    rutaFfprobe(),
    ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,profile,level,pix_fmt,field_order,color_space,color_range:stream_side_data=rotation:packet=pts_time,flags', '-of', 'json', ruta],
    { maxBuffer: 256 * 1024 * 1024, windowsHide: true, signal }
  )
  const datos = JSON.parse(stdout) as {
    streams?: { codec_name?: string; profile?: string; level?: number; pix_fmt?: string; field_order?: string; color_space?: string; color_range?: string; side_data_list?: { rotation?: number }[] }[]
    packets?: { pts_time?: string; flags?: string }[]
  }
  const s = datos.streams?.[0]
  const paquetes = datos.packets ?? []
  if (!s || !paquetes.length) return null
  const codec = s.codec_name === 'h264' ? 'h264' : s.codec_name === 'hevc' ? 'hevc' : null
  if (!codec || s.pix_fmt !== 'yuv420p' || s.color_range === 'pc') return null
  if (s.field_order && s.field_order !== 'progressive' && s.field_order !== 'unknown') return null
  if (s.color_space && !['bt709', 'unknown', 'smpte170m', 'bt470bg'].includes(s.color_space)) return null
  if (s.side_data_list?.some((d) => Math.abs(Number(d.rotation ?? 0)) > 0)) return null
  // Con cuadros que el archivo manda descartar (cortes sin recodificar), la cuenta no cuadraría.
  if (paquetes.some((p) => p.pts_time === undefined || p.flags?.includes('D'))) return null
  const base = Math.min(...paquetes.map((p) => Number(p.pts_time)))
  const perfil = s.profile?.includes('Baseline') ? '42' : s.profile === 'Main' ? '4d' : '64'
  const codigo = codec === 'h264' ? `avc1.${perfil}00${(s.level && s.level > 0 ? s.level : 52).toString(16).padStart(2, '0')}` : 'hev1.1.6.L153.B0'
  await exec(rutaFfmpeg(), ['-v', 'error', '-y', '-i', ruta, '-map', '0:v:0', '-c', 'copy', '-bsf:v', `${codec}_mp4toannexb,${codec}_metadata=aud=insert`, '-f', codec, archivo], { windowsHide: true, signal })
  return { archivo, codec, codigo, cuadros: paquetes.map((p) => ({ t: Number(p.pts_time) - base, clave: Boolean(p.flags?.includes('K')) })) }
}

type PedidoImagen = Omit<PedidoVideoMotor, 'salida' | 'onProgreso' | 'yuv' | 'debajo'>

interface Tramo {
  desde: number
  hasta: number
  archivo: string
  fuentes: Set<string>
}

/**
 * La imagen partida en tramos de 2 s, cada uno con el nombre de lo que se ve en él: si nada de eso cambió, su archivo
 * ya está hecho y no se vuelve a pintar.
 */
async function partirEnTramos(p: PedidoImagen, qp: number, guardados: string, corte?: AbortSignal): Promise<Tramo[]> {
  const { ancho: W, alto: H, fps } = p
  const cuadros = Math.max(1, Math.round(duracionTimeline(p.timeline) * fps))
  const medidas = Object.fromEntries(Object.entries(p.fuentes).map(([k, f]) => [k, { w: f.ancho, h: f.alto }]))
  const duraciones = Object.fromEntries(Object.entries(p.fuentes).flatMap(([k, f]) => (f.tipo === 'video' && f.duracion ? [[k, f.duracion]] : [])))
  const archivos = new Map<string, string>()
  const sello = (id: string): string => {
    let s = archivos.get(id)
    if (s === undefined) {
      const f = p.fuentes[id]
      const e = f ? statSync(f.ruta) : null
      archivos.set(id, (s = e ? `${f.ruta}:${e.size}:${e.mtimeMs}` : id))
    }
    return s
  }
  const textos = [...(p.textos?.debajo ?? []), ...(p.textos?.encima ?? [])]
  const salida: Tramo[] = []
  for (let desde = 0; desde < cuadros; desde += fps * 2) {
    const hasta = Math.min(cuadros, desde + fps * 2)
    // Entre tramo y tramo, que la app atienda lo suyo.
    await new Promise(setImmediate)
    corte?.throwIfAborted()
    const fuentes = new Set<string>()
    const h = createHash('sha1').update(JSON.stringify([1, W, H, fps, qp, desde, hasta, p.formato, p.luts, p.textos?.letras]))
    for (let i = desde; i < hasta; i++) {
      const t = i / fps
      const escena = escenaEn(p.timeline, t, { ancho: W, alto: H, formato: p.formato, medidas, fps, ...(p.capas ? { capas: { duraciones } } : {}) })
      for (const x of [...escena.pinturas, ...escena.capas]) fuentes.add(x.fuente)
      h.update(JSON.stringify([escena, filtrosEn(p.timeline, t)?.vineta ?? 0]))
    }
    for (const id of [...fuentes].sort()) h.update(sello(id))
    h.update(JSON.stringify(textos.filter((x) => x.texto.trim() && x.inicio < hasta / fps && x.inicio + x.duracion > desde / fps)))
    salida.push({ desde, hasta, archivo: join(guardados, `${h.digest('hex')}.h264`), fuentes })
  }
  return salida
}

/** Pinta y codifica toda la imagen en `salida` (H.264 Annex B). `trabajo` es una carpeta para sus archivos. */
export async function videoRapido(p: PedidoImagen, qp: number, trabajo: string, salida: string, onProgreso: (x: number) => void, guardados?: string, corte?: AbortSignal): Promise<string[] | void> {
  if (!ventana) throw new Error('La exportación rápida no está disponible.')
  const { ancho: W, alto: H, fps } = p
  mkdirSync(trabajo, { recursive: true })
  let partes: Tramo[] | null = null
  let faltan: Tramo[] = []
  if (guardados) {
    mkdirSync(guardados, { recursive: true })
    partes = await partirEnTramos(p, qp, guardados, corte)
    faltan = partes.filter((x) => !existsSync(x.archivo))
  }
  // Con todo hecho: se borran los tramos que ya no son de esta edición y, si se exporta, se unen.
  const terminar = (): string[] => {
    const sirven = new Set(partes!.map((x) => x.archivo))
    for (const f of readdirSync(guardados!)) if (/\.(h264|tmp)$/.test(f) && !sirven.has(join(guardados!, f))) rmSync(join(guardados!, f), { force: true })
    // Sin unirlos en un archivo: ffmpeg los lee uno tras otro (se ahorra escribir y volver a leer todo el video).
    return partes!.map((x) => x.archivo)
  }
  if (partes && !faltan.length) return terminar()
  const usadas = new Set(tramos(p.timeline).map((t) => t.clip.fuente))
  if (p.capas) for (const c of p.timeline.capas ?? []) usadas.add(c.fuente)
  // Solo se prepara lo que sale en los tramos que faltan.
  if (partes) {
    const hacen = new Set(faltan.flatMap((x) => [...x.fuentes]))
    for (const id of usadas) if (!hacen.has(id)) usadas.delete(id)
  }
  const fuentes: Record<string, FuenteRapida> = {}
  const ids = [...usadas].filter((id) => p.fuentes[id])
  let k = 0
  // De cuatro en cuatro: con cientos de imágenes, de una en una tardaría más que la propia exportación.
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (k < ids.length) {
        // Si mientras tanto se pide exportar, la preparación se deja aquí.
        corte?.throwIfAborted()
        const n = k++
        const id = ids[n]
        const f = p.fuentes[id]
        const lectura = tamLectura(f, W, H)
        const r: FuenteRapida = { ...f, lectura }
        if (f.tipo === 'imagen') r.datos = await leerImagen(f, lectura)
        else r.flujo = (await prepararFlujo(f.ruta, join(trabajo, `v${n}.bin`), corte)) ?? undefined
        fuentes[id] = r
      }
    })
  )
  corte?.throwIfAborted()
  const textos = p.textos && (p.textos.debajo?.length || p.textos.encima?.length) ? p.textos : null
  const rotulos = textos ? new RotulosRapidos(textos, W, H) : null
  const pedirRotulos = (i: number) => rotulos!.cuadro(i, i / fps)
  try {
    await ventana.exportar(
      { timeline: p.timeline, fuentes, ancho: W, alto: H, fps, formato: p.formato, capas: Boolean(p.capas), luts: p.luts ?? {}, conTextos: Boolean(textos), qp, ffmpeg: rutaFfmpeg(), salida, ...(partes ? { tramos: faltan.map((x) => ({ desde: x.desde, hasta: x.hasta, salida: `${x.archivo}.tmp`, final: x.archivo })) } : {}) },
      pedirRotulos,
      onProgreso,
      corte
    )
  } finally {
    rotulos?.cerrar()
  }
  if (partes) return terminar()
}

/** Junta la imagen (H.264 en crudo) con el sonido ya mezclado, sin recodificar nada. */
export function juntar(video: string | string[], audio: string | null, salida: string, fps: number): Promise<void> {
  return new Promise((resolver, rechazar) => {
    const hijo = spawn(
      rutaFfmpeg(),
      [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'h264', '-framerate', String(fps), '-i', typeof video === 'string' ? video : 'pipe:0',
        ...(audio ? ['-i', audio] : []),
        '-map', '0:v', ...(audio ? ['-map', '1:a'] : []),
        '-c', 'copy',
        '-bsf:v', 'h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0',
        '-movflags', '+faststart', salida
      ],
      { windowsHide: true }
    )
    let error = ''
    hijo.stderr.on('data', (b: Buffer) => (error = (error + b.toString()).slice(-2000)))
    hijo.on('error', rechazar)
    let leyendo: ReturnType<typeof createReadStream> | null = null
    let cerrado = false
    hijo.on('close', (c) => {
      // Si ffmpeg se fue antes de leerlo todo, el tramo que iba no se queda abierto.
      cerrado = true
      leyendo?.destroy()
      if (c === 0) resolver()
      else rechazar(new Error(error.trim() || `FFmpeg terminó con código ${c}.`))
    })
    if (typeof video !== 'string') {
      // Los tramos, uno detrás de otro por la entrada de ffmpeg.
      hijo.stdin.on('error', () => {})
      const siguiente = (i: number): void => {
        if (cerrado) return
        if (i >= video.length) return void hijo.stdin.end()
        const lectura = createReadStream(video[i])
        leyendo = lectura
        lectura.on('error', (e) => {
          hijo.kill()
          rechazar(e)
        })
        lectura.on('end', () => siguiente(i + 1))
        lectura.pipe(hijo.stdin, { end: false })
      }
      siguiente(0)
    }
  })
}

export function borrarTrabajo(carpeta: string): void {
  try {
    rmSync(carpeta, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  } catch {
    // Si Windows aún tiene un archivo abierto, se borra la próxima vez.
  }
}
