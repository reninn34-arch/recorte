import type { MensajeChat } from './chat'
import type { AjustesCreacion } from './creacion'
import type { Timeline } from './timeline'

/** Un video o una imagen que el usuario agregó al proyecto; sus clips lo nombran por `id`. */
export interface MedioProyecto {
  id: string
  /** Ruta absoluta del archivo original (no se copia). */
  ruta: string
  nombre: string
  tipo: 'video' | 'imagen'
  /** Segundos; en una imagen, lo más que puede durar su clip. */
  duracion: number
  ancho: number
  alto: number
  conAudio: boolean
  /** Miniatura dentro de la carpeta del proyecto (`medios/<id>.jpg`). */
  miniatura?: string
  /**
   * Una copia liviana (720p) para el monitor, dentro de la carpeta del proyecto (`medios/<id>-proxy.mp4`). La exportación
   * sigue usando el original. Vacío: ya se revisó y no hace falta (un video chico, de un códec que el monitor lee bien).
   */
  proxy?: string
  /**
   * Hecho por una herramienta y no por la cámara del usuario: 'ia', un clip que generó la IA (Flow). No se puede
   * editar por dentro (es video); la línea de tiempo lo marca «generado» para que se sepa.
   */
  generado?: 'ia'
}

export type TranscriptionStatus = 'pendiente' | 'transcribiendo' | 'lista' | 'error'

export interface SourceVideo {
  path: string
  name: string
  duration: number
  width: number
  height: number
  fps: number
  thumbnail?: string
}

export interface Word {
  text: string
  start: number
  end: number
}

export interface TranscriptSegment {
  id: string
  start: number
  end: number
  text: string
  words: Word[]
}

export interface BrandKit {
  name: string
  primary: string
  secondary: string
  font: string
  logo?: string
}

export interface Project {
  id: string
  name: string
  /** Solo al abrir desde una conversación: por qué se abrió sin la versión nueva (no se guarda). */
  avisoEditor?: string
  source: SourceVideo
  transcript?: TranscriptSegment[]
  brand: BrandKit
  createdAt: number
  updatedAt: number
  transcription: TranscriptionStatus
  transcriptionError?: string
  language?: string
  proxy?: string
  thumbnail?: string
  /** La edición viva: lo que se ve en el monitor y lo que se exporta. */
  timeline?: Timeline
  /** Cambia cuando se guarda una edición distinta, no al completar un proxy. */
  revisionEdicion?: number
  /** Entrega en revisión. Ni el monitor ni los agentes la usan antes de aceptarla. */
  timelinePendiente?: Timeline
  entregaPendiente?: { id: string; version: number; salida: string; aviso?: string; base?: Timeline }
  /** Última edición anterior a una intervención del agente, incluso tras reiniciar. */
  antesDelAgente?: Timeline
  revisionAgente?: number
  /** Al deshacer o rehacer, la referencia para el próximo agente sigue la versión visible. */
  cambioEntrega?: {
    anterior: { salida?: string; aviso?: string }
    aceptada: { salida?: string; aviso?: string; huella: string }
  }
  /** La entrega sobre la que realmente se hicieron los retoques. */
  salidaAceptada?: string
  avisoEntrega?: string
  /** Más videos e imágenes del proyecto, además del principal (la biblioteca de Medios). */
  medios?: MedioProyecto[]
  /** Referencias retiradas de la biblioteca que aún puede necesitar Deshacer. */
  mediosRetirados?: MedioProyecto[]
  /** Último MP4 exportado desde la timeline. */
  timelineSalida?: string
  /** La conversación con el agente que edita este proyecto. */
  chat?: MensajeChat[]
  /**
   * Lo elegido en la caja de su chat, como en una conversación: quién edita (agente, modelo y esfuerzo), si puede
   * generar imágenes y clips con Flow, la voz que narra y si pregunta antes.
   */
  chatAjustes?: AjustesCreacion
}

/**
 * Ajustes del análisis con IA. La clave nunca viaja a la interfaz:
 * se guarda cifrada en el proceso principal y solo se expone `tieneClave`.
 */
export interface AjustesIA {
  activa: boolean
  /** 'api': endpoint compatible con OpenAI. 'cli': tu plan vía un agente local (Claude Code, Kimi CLI…). */
  proveedor: 'api' | 'cli'
  /** Comando del agente CLI en modo 'cli' (el prompt se envía por stdin). Ej.: `claude -p`. */
  comandoCli: string
  baseUrl: string
  modelo: string
  tieneClave: boolean
  claveCifrada: boolean
}
