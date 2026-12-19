import { adornosActivos, finOla, finTrama } from '../../shared/efectosTitulo'
import { spawn } from 'node:child_process'
import { APARECER_S, durSalidaTexto, pasoAnimacion, tiemposPalabras, type LetraTL, type TextoTL } from '../../shared/timeline'
import { rutaFfmpeg } from '../ffmpeg'

/**
 * El motor (fase 2, entrega 3): los rótulos del MP4 pintados con el mismo componente que el monitor (Rotulo, en la
 * página src/renderer/textos.html) en lugar de libass. Cada cuadro con texto se fotografía sobre fondo transparente y
 * todo queda en un video con transparencia que la exportación pone encima, donde iban los rótulos de libass.
 *
 * Quién fotografía se elige desde fuera (`usarFotografoTextos`): en la app, una ventana oculta de Electron
 * (principal/motor.ts); en las pruebas, una página de Chrome.
 */

/** Lo que la página necesita para pintar un cuadro (ver DatosTextos en src/renderer/src/textos.tsx). */
export interface DatosTextos {
  ancho: number
  alto: number
  tiempo: number
  textos: TextoTL[]
  letras?: LetraTL[]
  urlLetras?: Record<string, string>
  marca?: number
}

/** Quien pinta los rótulos de un cuadro y devuelve la imagen (RGBA sin premultiplicar, primera fila arriba). */
export interface FotografoTextos {
  pintar(d: DatosTextos): Promise<Uint8Array>
  cerrar(): void
}

let fabrica: (() => Promise<FotografoTextos>) | null = null

export function usarFotografoTextos(f: (() => Promise<FotografoTextos>) | null): void {
  fabrica = f
}

export function hayFotografoTextos(): boolean {
  return fabrica !== null
}

/** Abre quien pinta los rótulos (el motor de video lo usa para ponerlos en cada cuadro sin video intermedio). */
export function abrirFotografoTextos(): Promise<FotografoTextos> {
  if (!fabrica) throw new Error('El motor de textos no está disponible.')
  return fabrica()
}

/** Sólo se reutiliza el cuadro una vez terminada la entrada, antes de que empiece la salida. */
export function seMueve(t: TextoTL, dt: number): boolean {
  if (t.bucle || t.claves || adornosActivos(t, dt)) return true
  if (t.salida && dt >= t.duracion + (t.cola ?? 0) - durSalidaTexto(t)) return true
  switch (t.animacion) {
    case undefined: return false
    case 'pop': return dt < (t.durEntrada || 0.24)
    case 'ola': return dt < finOla(t)
    case 'trama': return dt < finTrama(t)
    case 'maquina': return dt < pasoAnimacion(t) * t.texto.length + APARECER_S
    case 'palabras': {
      const palabras = tiemposPalabras(t)
      return !palabras.length || dt < palabras[palabras.length - 1].inicio + APARECER_S
    }
    default: return true
  }
}

export interface PedidoTextosMotor {
  /** Los rótulos de esta capa (de abajo arriba). */
  textos: TextoTL[]
  letras?: LetraTL[]
  urlLetras?: Record<string, string>
  ancho: number
  alto: number
  fps: number
  duracion: number
  /** El video con transparencia que se escribe (mkv, FFV1). */
  salida: string
  onProgreso?: (fraccion: number) => void
}

/**
 * Pinta los rótulos cuadro a cuadro en `salida`. Los cuadros sin texto van transparentes sin pintar nada, y mientras
 * los rótulos que se ven no cambian, se repite la última foto.
 */
export async function pintarTextosMotor(p: PedidoTextosMotor): Promise<void> {
  if (!fabrica) throw new Error('El motor de textos no está disponible.')
  const { ancho: W, alto: H, fps } = p
  const textos = p.textos.filter((t) => t.texto.trim())
  const cuadros = Math.max(1, Math.round(p.duracion * fps))
  const vacio = new Uint8Array(W * H * 4)
  const codificador = spawn(
    rutaFfmpeg(),
    [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(fps), '-i', 'pipe:0',
      '-c:v', 'ffv1', '-pix_fmt', 'bgra',
      p.salida
    ],
    { windowsHide: true }
  )
  let errorFfmpeg = ''
  codificador.stderr.on('data', (b: Buffer) => (errorFfmpeg = (errorFfmpeg + b.toString()).slice(-2000)))
  codificador.on('error', e => { errorFfmpeg ||= e.message })
  // Si FFmpeg cierra la tubería, no queda un «drain» pendiente ni una excepción sin manejar.
  codificador.stdin.on('error', e => { errorFfmpeg ||= e.message })
  const cerrado = new Promise<number | null>((r) => codificador.on('close', r))
  const escribir = (datos: Uint8Array) =>
    new Promise<void>((resolver, rechazar) => {
      if (codificador.exitCode !== null || codificador.stdin.destroyed) return rechazar(new Error(errorFfmpeg.trim() || 'FFmpeg se cerró antes de tiempo.'))
      codificador.stdin.write(datos, error => error ? rechazar(error) : resolver())
    })

  let fotografo: FotografoTextos | null = null
  let ultima = null as { clave: string; datos: Uint8Array } | null
  try {
    for (let i = 0; i < cuadros; i++) {
      const t = i / fps
      const visibles = textos.filter((x) => t >= x.inicio && t < x.inicio + x.duracion)
      if (!visibles.length) {
        await escribir(vacio)
      } else {
        // Quietos, los mismos rótulos se ven igual: la misma foto.
        const clave = visibles.some(x => seMueve(x, t - x.inicio)) ? `cuadro:${i}` : JSON.stringify(visibles.map(x => x.id))
        if (ultima?.clave !== clave) {
          fotografo ??= await fabrica()
          const datos = await fotografo.pintar({ ancho: W, alto: H, tiempo: t, textos: visibles, letras: p.letras, urlLetras: p.urlLetras })
          if (datos.length !== W * H * 4) throw new Error('El motor de textos devolvió un cuadro de otro tamaño.')
          ultima = { clave, datos }
        }
        await escribir(ultima.datos)
      }
      p.onProgreso?.((i + 1) / cuadros)
    }
  } catch (error) {
    codificador.kill()
    throw error
  } finally {
    fotografo?.cerrar()
  }
  codificador.stdin.end()
  const codigo = await cerrado
  if (codigo !== 0) throw new Error(errorFfmpeg.trim() || `FFmpeg terminó con código ${codigo}.`)
}
