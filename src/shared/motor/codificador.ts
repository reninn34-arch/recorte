/**
 * El codificador de video de la tarjeta gráfica (WebCodecs), para el motor: recibe cada cuadro ya pintado en YUV 4:2:0
 * (BT.709, rango de TV: lo que da `Pintor.leerYuv`) y entrega H.264 «Annex B» por trozos. FFmpeg ya no codifica la
 * imagen: solo la copia al MP4 junto con el sonido.
 *
 * Va en un archivo aparte, sin importar nada, para que lo usen igual la ventana oculta de la app (preload/motor.ts) y las
 * pruebas (una página de Chrome).
 */

export interface ConfigCodificador {
  ancho: number
  alto: number
  fps: number
  /** Bits por segundo. */
  bitrate: number
  /** Cada cuántos cuadros va uno clave (un punto de corte para los reproductores). */
  claveCada: number
  /** Solo si el equipo tiene un codificador de verdad en la tarjeta (de lo contrario, el procesador iría más lento que x264). */
  soloHardware: boolean
}

/** Los niveles de H.264 (byte del código del codec), de menor a mayor: [nivel, macrobloques por cuadro, por segundo]. */
const NIVELES: [number, number, number][] = [
  [0x1e, 1620, 40500],
  [0x1f, 3600, 108000],
  [0x20, 5120, 216000],
  [0x28, 8192, 245760],
  [0x2a, 8704, 522240],
  [0x32, 22080, 589824],
  [0x33, 36864, 983040],
  [0x34, 36864, 2073600],
  [0x3c, 139264, 4177920],
  [0x3d, 139264, 8355840],
  [0x3e, 139264, 16711680]
]

/** El nivel de H.264 más bajo que aguanta esa medida y esos cuadros por segundo. */
export function nivelH264(ancho: number, alto: number, fps: number): number {
  const mb = Math.ceil(ancho / 16) * Math.ceil(alto / 16)
  return (NIVELES.find(([, fs, ps]) => mb <= fs && mb * fps <= ps) ?? NIVELES[NIVELES.length - 1])[0]
}

/** Los codecs a probar, del mejor al más sencillo (algunas tarjetas no hacen High): perfil High, Main y Constrained Baseline. */
export function codecsH264(ancho: number, alto: number, fps: number): string[] {
  const nivel = nivelH264(ancho, alto, fps).toString(16).padStart(2, '0')
  return [`avc1.6400${nivel}`, `avc1.4d00${nivel}`, `avc1.4200${nivel}`]
}

function aWebCodecs(c: ConfigCodificador, codec: string): VideoEncoderConfig {
  return {
    codec,
    width: c.ancho,
    height: c.alto,
    bitrate: Math.round(c.bitrate),
    framerate: c.fps,
    bitrateMode: 'variable',
    latencyMode: 'quality',
    hardwareAcceleration: c.soloHardware ? 'prefer-hardware' : 'no-preference',
    avc: { format: 'annexb' },
    alpha: 'discard'
  }
}

/** El primer codec que este equipo sabe codificar con esa configuración, o null si ninguno (o no hay WebCodecs). */
export async function elegirCodec(c: ConfigCodificador): Promise<string | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null
  for (const codec of codecsH264(c.ancho, c.alto, c.fps)) {
    try {
      const r = await VideoEncoder.isConfigSupported(aWebCodecs(c, codec))
      if (r.supported) return codec
    } catch {
      // Pasa al siguiente.
    }
  }
  return null
}

/** Cuántos cuadros esperan en el codificador antes de parar a que se vacíe (la tarjeta sigue ocupada mientras tanto). */
const COLA_MAX = 6

export class CodificadorGpu {
  private enc: VideoEncoder | null = null
  private error: Error | null = null
  private cfg: ConfigCodificador | null = null
  private readonly alTrozo: (datos: Uint8Array) => void

  constructor(alTrozo: (datos: Uint8Array) => void) {
    this.alTrozo = alTrozo
  }

  /** Abre el codificador; devuelve el codec que usa, o null si el equipo no puede. */
  async abrir(c: ConfigCodificador): Promise<string | null> {
    const codec = await elegirCodec(c)
    if (!codec) return null
    this.cfg = c
    this.enc = new VideoEncoder({
      output: (trozo) => {
        const datos = new Uint8Array(trozo.byteLength)
        trozo.copyTo(datos)
        this.alTrozo(datos)
      },
      error: (e) => {
        this.error = e instanceof Error ? e : new Error(String(e))
      }
    })
    this.enc.configure(aWebCodecs(c, codec))
    return codec
  }

  /** Codifica el cuadro `indice` (YUV 4:2:0 BT.709 de rango de TV: los planos Y, U y V seguidos, primera fila arriba). */
  async codificar(yuv: Uint8Array, indice: number): Promise<void> {
    const enc = this.enc
    const c = this.cfg
    if (!enc || !c) throw new Error('El codificador no está abierto.')
    if (this.error) throw this.error
    if (yuv.length !== (c.ancho * c.alto * 3) / 2) throw new Error('El cuadro no es del tamaño del codificador.')
    // Si el codificador va atrasado, se espera: el cuadro de más ocuparía memoria sin adelantar nada.
    while (enc.encodeQueueSize > COLA_MAX) {
      await new Promise<void>((r) => enc.addEventListener('dequeue', () => r(), { once: true }))
      if (this.error) throw this.error
    }
    const frame = new VideoFrame(yuv, {
      format: 'I420',
      codedWidth: c.ancho,
      codedHeight: c.alto,
      timestamp: Math.round((indice * 1_000_000) / c.fps),
      duration: Math.round(1_000_000 / c.fps),
      // Los datos ya están en BT.709 de rango de TV: así no hay conversión de color en el camino.
      colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false }
    })
    try {
      enc.encode(frame, { keyFrame: indice % c.claveCada === 0 })
    } finally {
      frame.close()
    }
  }

  /** Espera a que salgan todos los cuadros que quedaban dentro. */
  async terminar(): Promise<void> {
    if (!this.enc) return
    await this.enc.flush()
    if (this.error) throw this.error
  }

  cerrar(): void {
    try {
      if (this.enc && this.enc.state !== 'closed') this.enc.close()
    } catch {
      // Ya cerrado.
    }
    this.enc = null
  }
}

/** Un cuadro plano de un color YUV (para probar el codificador sin pintar nada). */
export function cuadroPlano(ancho: number, alto: number, y: number, u: number, v: number): Uint8Array {
  const datos = new Uint8Array((ancho * alto * 3) / 2)
  datos.fill(y, 0, ancho * alto)
  datos.fill(u, ancho * alto, ancho * alto + (ancho * alto) / 4)
  datos.fill(v, ancho * alto + (ancho * alto) / 4)
  return datos
}
