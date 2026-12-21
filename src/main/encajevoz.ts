import { existsSync, renameSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import type { EncajeVoz } from '../shared/timeline'
import { ejecutar } from './crear'
import { duracionMedio } from './ffmpeg'
import { resolverBinario } from './binarios'

/** Lo más que se acelera una frase sobre el ritmo del video para que quepa: más que eso, se oye apurada. */
const MAS_RAPIDA = 1.12

/**
 * Deja una frase recién generada como las de los videos 3D: sin silencio en las orillas y a su mismo ritmo. Si aun así no
 * cabe antes de la siguiente, un poco más rápida. Devuelve lo que dura y lo que le sobra (0 si cupo).
 */
export async function encajarVoz(ruta: string, { ritmo, hueco }: EncajeVoz): Promise<{ duracion: number; sobra: number }> {
  const ffmpeg = resolverBinario('ffmpeg') ?? 'ffmpeg'
  const quita = 'silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.03'
  const temporal = ruta.replace(/\.wav$/i, '') + '-encaje.wav'
  const pasar = async (filtro: string) => {
    const r = await ejecutar([`"${ffmpeg}"`, '-y', '-v', 'error', '-i', `"${ruta}"`, '-af', filtro, '-ar', '48000', '-c:a', 'pcm_s16le', `"${temporal}"`], dirname(ruta), 60_000)
    if (r.codigo !== 0 || !existsSync(temporal)) throw new Error('no pude ajustar la voz a la velocidad del video')
    rmSync(ruta, { force: true })
    renameSync(temporal, ruta)
    return duracionMedio(ruta)
  }
  const limpia = await pasar(`aresample=48000,${quita},areverse,${quita},areverse`)
  const tempo = Math.min(Math.max(ritmo, limpia / hueco), ritmo * MAS_RAPIDA)
  const duracion = Math.abs(tempo - 1) > 0.005 ? await pasar(`atempo=${tempo.toFixed(4)}`) : limpia
  return { duracion, sobra: Math.max(0, duracion - hueco) }
}
