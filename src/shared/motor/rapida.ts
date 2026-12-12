import type { Timeline } from '../timeline'
import type { LutPintor } from './pintor'

/**
 * Lo que la exportación rápida pasa de la app (main/motor/exportadorRapido.ts) a su ventana oculta
 * (preload/rapida.ts), que decodifica, pinta y codifica sin sacar los cuadros de la tarjeta gráfica.
 */

/** Un video que decodifica la tarjeta: su flujo H.264 o HEVC en crudo (Annex B) y, por cuadro, cuándo va y si es clave. */
export interface FlujoRapido {
  archivo: string
  codec: 'h264' | 'hevc'
  /** El código del codec para WebCodecs (avc1.PPCCLL, hev1…). */
  codigo: string
  /** Cuánto hay que girar cada cuadro para verlo derecho (grados a favor del reloj): los videos de celular. */
  giro?: 90 | 180 | 270
  /** En orden de decodificación: el segundo en que se ve y si es un cuadro clave. */
  cuadros: { t: number; clave: boolean }[]
}

export interface FuenteRapida {
  ruta: string
  tipo: 'video' | 'imagen'
  ancho: number
  alto: number
  fps: number
  duracion?: number
  /** Cómo se lee un video: con la tarjeta (flujo) o, si ella no puede (WebM con transparencia, 10 bits…), con FFmpeg. */
  flujo?: FlujoRapido
  /** El tamaño al que lee FFmpeg (videos sin flujo e imágenes). */
  lectura: { w: number; h: number }
  /** Una imagen fija ya leída (RGBA). */
  datos?: Uint8Array
}

export interface PedidoRapido {
  timeline: Timeline
  fuentes: Record<string, FuenteRapida>
  ancho: number
  alto: number
  fps: number
  formato: 'original' | 'vertical'
  capas: boolean
  luts: Record<string, LutPintor>
  /** Hay rótulos: se piden a la app en cada cuadro que los lleva. */
  conTextos: boolean
  /** La calidad del codificador (QP de H.264: menos es mejor). */
  qp: number
  ffmpeg: string
  /** El H.264 en crudo que escribe. */
  salida: string
  /** Preparado por tramos: solo estos cuadros, cada tramo en su archivo y empezando en un cuadro clave. */
  tramos?: { desde: number; hasta: number; salida: string; final: string }[]
}
