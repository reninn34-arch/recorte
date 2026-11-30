/**
 * La ficha de estilo de «Copiar un estilo», del modo guiado de antes: lo que el agente vio en
 * un video de referencia. Ya no se genera; queda en las creaciones viejas que la tienen, y
 * «Mis estilos» la guarda junto al estilo (`estilo.json`) para que el agente la lea.
 */

/** Los tipos de recurso que una referencia puede usar y Recorte sabe valorar. */
export type TipoRecurso =
  | 'material'
  | 'motion'
  | 'subtitulos'
  | 'recorte'
  | 'imagen_generada'
  | 'clip_generado'
  | 'voz'
  | 'musica'

export interface RecursoEstilo {
  tipo: TipoRecurso
  cuantos: number
  descripcion: string
}

/** La ficha de estilo (`analisis/estilo.json`): lo que el agente vio en la referencia. */
export interface FichaEstilo {
  subtitulos: {
    lleva: boolean
    posicion?: string
    tamano?: string
    color?: string
    /** Palabra por palabra o por frase. */
    modo?: 'palabra' | 'frase'
    mayusculas?: boolean
  }
  tipografia?: string
  /** Con qué frecuencia hay zooms o punch-ins. */
  zooms?: 'ninguno' | 'pocos' | 'frecuentes'
  /** Qué B-roll usa y con qué frecuencia. */
  broll?: string
  /** Si recorta a la persona (sin fondo). */
  recortesPersona?: boolean
  /** Los textos en pantalla: qué dicen y cómo entran. */
  textos?: string
  /** Qué motion graphics lleva. */
  motion?: string
  transiciones?: 'corte' | 'fundido' | 'mixtas'
  /** Música y efectos de sonido. */
  musica?: string
  /** Qué pasa en los primeros 3 segundos. */
  gancho?: string
  /** Ritmo de corte deseado (segundos por plano). Si no, manda lo medido en la referencia. */
  ritmoSegundos?: number
  /** Una frase: el estilo en resumen. */
  resumen: string
  recursos: RecursoEstilo[]
  /** El agente no vio imágenes: la ficha sale solo de lo medido. */
  aproximada?: boolean
  /** Por qué es aproximada, en palabras del usuario (sin agente, el agente falló…). */
  nota?: string
}
