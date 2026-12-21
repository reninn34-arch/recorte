import { randomBytes } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import {
  anadirSonido, anadirVoz, cambiarTramoMusica, DURACION_MINIMA, duracionTimeline, MAX_FUNDIDO_SONIDO, ponerMusica, type Timeline, VOLUMEN_MUSICA, VOLUMEN_SONIDO
} from '../shared/timeline'
import { duracionMedio, ffmpegAsync } from './ffmpeg'
import { rutaSonidoPorId } from './sonidosia'

/**
 * Poner audios en la timeline (voz, música, efectos y ambientes): uno o muchos de una vez. Primero se comprueban todos, luego se
 * preparan los archivos y al final entran juntos: si uno está mal no se pone ninguno, y todo se deshace con un solo Ctrl+Z.
 */

export const MAX_AUDIOS = 100

export interface PiezaAudio {
  tipo: 'musica' | 'voz' | 'sonido'
  origen: string
  nombre: string
  inicio: number
  texto: string
  limpiar: boolean
  volumen?: number
  ducking: boolean
  desde: number
  duracion?: number
  repetir: boolean
  entra: number
  sale: number
}

const AUDIO = /\.(mp3|wav|m4a|aac|ogg|opus|flac)$/i
const CAMPOS = ['tipo', 'ruta', 'sonido', 'pista', 'inicio', 'reemplazar', 'texto', 'limpiar', 'volumen', 'ducking', 'desde', 'duracion', 'repetir', 'entra', 'sale']

/** Revisa un pedido de audio contra la timeline. Lanza un error que dice qué está mal. */
export function leerPiezaAudio(x: Record<string, unknown>, tl: Timeline, pistaDeMusica: (nombre: string) => string | null): PiezaAudio {
  const tipo = x.tipo
  if (tipo !== 'voz' && tipo !== 'musica' && tipo !== 'sonido') throw new Error('Indica el tipo de audio: voz, musica o sonido.')
  const sobran = Object.keys(x).filter((k) => !CAMPOS.includes(k) && k !== 'proyecto')
  if (sobran.length) throw new Error(`No conozco ${sobran.map((k) => `"${k.slice(0, 40)}"`).join(', ')}. Los datos son: ${CAMPOS.join(', ')}.`)
  const numero = (k: string, min: number, max: number): number | undefined => {
    const v = x[k]
    if (v === undefined || v === null) return undefined
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new Error(`"${k}" debe ser un número de ${min} a ${max}.`)
    return v
  }
  let origen = typeof x.ruta === 'string' ? x.ruta.trim() : ''
  let nombre = origen ? basename(origen) : ''
  if (!origen && tipo === 'musica' && typeof x.pista === 'string' && x.pista.trim()) {
    const r = pistaDeMusica(x.pista.trim().replace(/\.mp3$/i, ''))
    if (!r) throw new Error(`No hay una pista «${x.pista}». Llama sin "pista" para ver la lista.`)
    origen = r
    nombre = basename(r)
  }
  if (!origen && typeof x.sonido === 'string' && x.sonido.trim()) {
    if (tipo !== 'sonido') throw new Error('"sonido" (un id de la biblioteca) es para tipo «sonido».')
    const s = rutaSonidoPorId(x.sonido.trim())
    if (!s) throw new Error(`No existe el sonido «${x.sonido}». Búscalo con buscar_sonidos.`)
    origen = s.ruta
    nombre = s.nombre
  }
  if (!origen || !existsSync(origen) || !AUDIO.test(origen)) throw new Error('No encuentro ese audio (mp3, wav, m4a, aac, ogg, opus o flac).')
  if (tl.pistas?.[tipo === 'sonido' ? 'sonidos' : tipo]?.bloqueada) throw new Error('La pista de audio está bloqueada.')
  if (tipo === 'musica' && tl.musica && x.reemplazar !== true) {
    throw new Error('Ya hay música. Para otro archivo independiente usa tipo «sonido». Para sustituir la base con permiso del usuario, indica reemplazar: true.')
  }
  const inicio = x.inicio ?? 0
  if (typeof inicio !== 'number' || !Number.isFinite(inicio) || inicio < 0 || inicio > duracionTimeline(tl) - DURACION_MINIMA) {
    throw new Error('El inicio del audio debe estar dentro del video.')
  }
  for (const k of ['desde', 'duracion', 'repetir', 'entra', 'sale']) {
    if (x[k] !== undefined && tipo !== 'sonido') throw new Error(`"${k}" es para tipo «sonido» (efectos y ambientes).`)
  }
  const duracion = numero('duracion', DURACION_MINIMA, 36_000)
  return {
    tipo,
    origen,
    nombre,
    inicio,
    texto: typeof x.texto === 'string' ? x.texto.trim().slice(0, 2000) : '',
    limpiar: tipo === 'voz' && x.limpiar !== false,
    volumen: numero('volumen', 0, tipo === 'musica' ? 1 : 1.5),
    ducking: x.ducking !== false,
    desde: numero('desde', 0, 36_000) ?? 0,
    // Lo que pasa del final del video no se prepara.
    ...(duracion !== undefined ? { duracion: Math.min(duracion, duracionTimeline(tl) - inicio) } : {}),
    repetir: x.repetir === true,
    entra: numero('entra', 0, MAX_FUNDIDO_SONIDO) ?? 0,
    sale: numero('sale', 0, MAX_FUNDIDO_SONIDO) ?? 0
  }
}

// Ruido fuera antes de comprimir (si no, la compresión lo sube), voz clara sin cambiar su timbre, nivel de redes
// y sin los silencios de los extremos.
const LIMPIEZA = [
  'aformat=channel_layouts=mono',
  'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08',
  'areverse',
  'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.25',
  'areverse',
  'highpass=f=85',
  'afftdn=nr=20:nf=-45:tn=1',
  'equalizer=f=220:t=q:w=1.2:g=-2',
  'equalizer=f=3000:t=q:w=1:g=2',
  'deesser=i=0.25',
  'acompressor=threshold=-20dB:ratio=2:attack=15:release=200:makeup=1',
  'loudnorm=I=-16:TP=-1.5:LRA=9:linear=true'
].join(',')

export interface AudioListo {
  pieza: PiezaAudio
  archivo: string
  duracion: number
}

/** Copia (o limpia) los audios a `media/` del proyecto. El mismo archivo usado varias veces se copia una sola. */
export async function prepararAudios(carpetaProyecto: string, piezas: PiezaAudio[], avisar?: (pct: number, texto?: string) => void): Promise<{ listos: AudioListo[]; deshacer: () => void }> {
  const media = join(carpetaProyecto, 'media')
  mkdirSync(media, { recursive: true })
  const creados: string[] = []
  const deshacer = () => creados.forEach((r) => rmSync(r, { force: true }))
  const hechos = new Map<string, { archivo: string; duracion: number }>()
  const listos: AudioListo[] = []
  try {
    for (const [i, p] of piezas.entries()) {
      // Un ambiente más largo que su archivo se repite hasta llenar lo que pide.
      const bucle = p.repetir && p.duracion !== undefined ? Math.ceil((p.desde + p.duracion) * 1000) / 1000 : 0
      const clave = JSON.stringify([p.origen, p.limpiar, bucle])
      let a = hechos.get(clave)
      if (!a) {
        const base = basename(p.origen, extname(p.origen)).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || p.tipo
        const nombre = `${p.tipo}-${base}-${randomBytes(8).toString('hex')}${p.limpiar || bucle ? '.wav' : extname(p.origen).toLowerCase()}`
        const destino = join(media, nombre)
        creados.push(destino)
        if (p.limpiar || bucle) {
          const r = await ffmpegAsync(
            ['-v', 'error', '-y', ...(bucle ? ['-stream_loop', '-1'] : []), '-i', p.origen, ...(bucle ? ['-t', String(bucle)] : ['-af', LIMPIEZA]), '-ar', '48000', destino],
            { timeout: 120_000 }
          )
          if (r.status !== 0 || !existsSync(destino)) throw new Error(`No pude ${bucle ? 'repetir el sonido' : 'limpiar la voz'} «${p.nombre}»: ${String(r.stderr ?? '').slice(0, 300)}`)
        } else copyFileSync(p.origen, destino)
        const duracion = await duracionMedio(destino)
        if (!(duracion > 0)) throw new Error(`No pude leer «${p.nombre}».`)
        a = { archivo: `media/${nombre}`, duracion }
        hechos.set(clave, a)
      }
      if (p.desde > a.duracion - DURACION_MINIMA) throw new Error(`«${p.nombre}» dura ${a.duracion.toFixed(1)} s: "desde" queda después de su final.`)
      listos.push({ pieza: p, ...a })
      avisar?.((i + 1) / piezas.length, `${i + 1} de ${piezas.length} audios`)
    }
  } catch (e) {
    deshacer()
    throw e
  }
  return { listos, deshacer }
}

/** Pone en la timeline un audio ya preparado. Lanza un error si no cabe. */
export function aplicarAudio(tl: Timeline, { pieza: p, archivo, duracion }: AudioListo): { timeline: Timeline; hecho: string } {
  let nueva: Timeline
  let hecho: string
  if (p.tipo === 'musica') {
    const volumen = p.volumen ?? VOLUMEN_MUSICA
    nueva = ponerMusica(tl, { archivo, nombre: p.nombre, volumen, ducking: p.ducking })
    if (p.inicio > 0) nueva = cambiarTramoMusica(nueva, 'musica', { inicio: p.inicio })
    hecho = `Puse la música «${p.nombre}» (volumen ${Math.round(volumen * 100)} %${p.ducking ? ', baja cuando hay voz' : ''}).`
  } else if (p.tipo === 'sonido') {
    const dura = Math.min(p.duracion ?? Infinity, duracion - p.desde)
    const r = anadirSonido(tl, {
      archivo,
      nombre: p.nombre,
      inicio: p.inicio,
      duracion: dura,
      largo: duracion,
      volumen: p.volumen ?? VOLUMEN_SONIDO,
      ...(p.desde ? { desde: p.desde } : {}),
      ...(p.entra ? { entra: p.entra } : {}),
      ...(p.sale ? { sale: p.sale } : {})
    })
    nueva = r.timeline
    const s = nueva.sonidos?.find((x) => x.id === r.id)
    const corto = p.duracion !== undefined && p.duracion - dura > 0.05 ? ` Dura menos de lo que pediste (${dura.toFixed(1)} s): con "repetir": true llena todo el tramo.` : ''
    hecho = `Puse el sonido «${p.nombre}» en ${p.inicio.toFixed(2)} s, pista ${s?.pista ?? 1}.${corto}`
  } else {
    nueva = anadirVoz(tl, { inicio: p.inicio, duracion: Math.round(duracion * 1000) / 1000, archivo, texto: p.texto, volumen: p.volumen ?? 1 }).timeline
    hecho = `Puse la voz grabada en ${p.inicio.toFixed(2)}–${(p.inicio + duracion).toFixed(2)} s${p.limpiar ? ' (limpia: sin ruido, clara y nivelada, sin silencios en los extremos)' : ''}.`
  }
  if (nueva === tl) throw new Error(`«${p.nombre}» no cabe en el video.`)
  return { timeline: nueva, hecho }
}
