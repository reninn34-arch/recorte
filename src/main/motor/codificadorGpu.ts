import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ConfigCodificador } from '../../shared/motor/codificador'
import { rutaFfmpeg, rutaFfprobe } from '../ffmpeg'
import { abrirPintorMotor } from './videoMotor'

/**
 * Codificar la imagen con la tarjeta gráfica (WebCodecs, dentro de la ventana oculta del motor) en vez de con FFmpeg:
 * FFmpeg solo copia ese H.264 al MP4 y mezcla el sonido. Solo vale si el equipo tiene un codificador de verdad en la
 * tarjeta Y si, probado una vez con unos cuadros de colores conocidos, no cambia el color ni reordena cuadros. Si algo de
 * eso falla, la exportación sigue por el camino de siempre.
 *
 * RECORTE_CODIFICADOR_GPU=no lo apaga; =cpu deja usar también un codificador del procesador (para las pruebas).
 */

/** Bits por píxel y por cuadro de cada calidad (los codificadores de tarjeta piden más que x264 para verse igual). */
const BITS_POR_PIXEL = { alta: 0.18, normal: 0.12, ligera: 0.07 } as const

export function configCodificador(ancho: number, alto: number, fps: number, calidad: keyof typeof BITS_POR_PIXEL = 'normal'): ConfigCodificador {
  return {
    ancho,
    alto,
    fps,
    bitrate: ancho * alto * fps * BITS_POR_PIXEL[calidad],
    // Un cuadro clave cada dos segundos.
    claveCada: Math.max(1, Math.round(fps * 2)),
    soloHardware: (process.env.RECORTE_CODIFICADOR_GPU ?? '').toLowerCase() !== 'cpu'
  }
}

/**
 * Lo que FFmpeg le hace al H.264 al copiarlo al MP4: dice que los datos son BT.709 de rango de TV (así los dejó el pintor)
 * y pone la hora de cada cuadro a `fps` (un H.264 «crudo» no trae horas, y las que FFmpeg se inventa se desordenan en cuanto
 * cambia algo; sin cuadros B, la hora de mostrar y la de decodificar son la misma).
 */
export const bsfH264 = (fps: number): string =>
  `h264_metadata=video_full_range_flag=0:colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:chroma_sample_loc_type=0,setts=ts=N/${fps}/TB`

/** Los colores (Y, U, V) de los cuadros de prueba, alternados. */
const COLORES: [number, number, number][] = [
  [100, 90, 200],
  [180, 150, 100]
]
/** Cuántos cuadros se codifican en la comprobación. */
const CUADROS_PRUEBA = 8
/** Cuánto puede alejarse lo que sale de lo que entró (el codificador comprime: en un color plano son uno o dos puntos). */
const TOLERANCIA = 6

function correr(cmd: string, args: string[]): Promise<Buffer> {
  return new Promise((resolver, rechazar) => {
    const hijo = spawn(cmd, args, { windowsHide: true })
    const partes: Buffer[] = []
    let error = ''
    const reloj = setTimeout(() => hijo.kill(), 60_000)
    hijo.stdout.on('data', (b: Buffer) => partes.push(b))
    hijo.stderr.on('data', (b: Buffer) => (error = (error + b.toString()).slice(-1000)))
    hijo.on('error', (e) => {
      clearTimeout(reloj)
      rechazar(e)
    })
    hijo.on('close', (codigo) => {
      clearTimeout(reloj)
      if (codigo === 0) resolver(Buffer.concat(partes))
      else rechazar(new Error(error.trim() || `terminó con código ${codigo}`))
    })
  })
}

/**
 * Comprueba el H.264 de prueba: de dos a ocho cuadros sin cuadros B (con ellos, FFmpeg no sabría ponerles el tiempo al
 * leer el video «crudo») y con los colores que entraron.
 */
export async function revisarPrueba(datos: Uint8Array, cfg: ConfigCodificador): Promise<string | null> {
  const dir = mkdtempSync(join(tmpdir(), 'recorte-gpu-'))
  try {
    const ruta = join(dir, 'prueba.h264')
    writeFileSync(ruta, datos)
    const info = (await correr(rutaFfprobe(), ['-v', 'error', '-f', 'h264', '-select_streams', 'v:0', '-show_entries', 'frame=pict_type,pix_fmt', '-of', 'csv=p=0', '-i', ruta])).toString().trim().split(/\r?\n/)
    if (info.length !== cfg.claveCada) return `salieron ${info.length} cuadros de ${cfg.claveCada}`
    if (info.some((l) => l.endsWith(',B'))) return 'el codificador usa cuadros B'
    // Se lee con el mismo formato de píxel que dice el flujo (si lo marca de rango completo, sin convertirlo).
    const formato = info[0].split(',')[0] === 'yuvj420p' ? 'yuvj420p' : 'yuv420p'
    const crudo = await correr(rutaFfmpeg(), ['-v', 'error', '-f', 'h264', '-i', ruta, '-f', 'rawvideo', '-pix_fmt', formato, 'pipe:1'])
    const { ancho: w, alto: h } = cfg
    const bytes = (w * h * 3) / 2
    if (crudo.length !== bytes * cfg.claveCada) return 'la imagen salió de otra medida'
    for (let i = 0; i < cfg.claveCada; i++) {
      const base = i * bytes
      const esperado = COLORES[i % COLORES.length]
      const leido = [crudo[base + (h / 2) * w + w / 2], crudo[base + w * h + (h / 4) * (w / 2) + w / 4], crudo[base + w * h + (w * h) / 4 + (h / 4) * (w / 2) + w / 4]]
      if (leido.some((v, k) => Math.abs(v - esperado[k]) > TOLERANCIA)) return `cambia el color (entró ${esperado.join(',')} y salió ${leido.join(',')})`
    }
    return null
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const probados = new Map<string, Promise<boolean>>()

/** Olvida lo probado (las pruebas cambian de codificador entre una exportación y otra). */
export function olvidarPruebasCodificador(): void {
  probados.clear()
}

/**
 * Si este equipo puede codificar con la tarjeta esta medida (se prueba una vez por medida y sesión). Falso si no hay
 * codificador de tarjeta, si no se pudo comprobar o si cambia el color.
 */
export function codificadorGpuListo(cfg: ConfigCodificador): Promise<boolean> {
  const modo = (process.env.RECORTE_CODIFICADOR_GPU ?? '').toLowerCase()
  if (modo === 'no') return Promise.resolve(false)
  if (cfg.ancho % 8 !== 0 || cfg.alto % 2 !== 0) return Promise.resolve(false)
  const clave = `${cfg.ancho}x${cfg.alto}@${cfg.fps}:${cfg.soloHardware}`
  const hecho = probados.get(clave)
  if (hecho) return hecho
  const nuevo = (async () => {
    let pintor
    try {
      pintor = await abrirPintorMotor()
      if (!pintor.probarCodificador) return false
      // Pocos cuadros: a 4K, cientos de cuadros decodificados ocuparían gigas en la memoria de la app.
      const prueba = { ...cfg, claveCada: CUADROS_PRUEBA }
      const r = await pintor.probarCodificador(prueba, COLORES)
      if (!r) return false
      const problema = await revisarPrueba(r.datos, prueba)
      if (problema) {
        console.warn(`[motor] el codificador de la tarjeta no sirve (${r.codec}): ${problema}`)
        return false
      }
      return true
    } catch (error) {
      console.warn('[motor] no pude probar el codificador de la tarjeta:', error)
      return false
    } finally {
      pintor?.cerrar()
    }
  })()
  probados.set(clave, nuevo)
  return nuevo
}
