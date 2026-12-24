/**
 * Una creación: un video hecho con IA desde una conversación con el agente (ver modoagente.ts).
 *   plan  → el agente mira tus archivos y propone cómo lo hará (o pregunta);
 *   video → lo hace con herramientas, lo comprueba y lo entrega;
 *   listo → hay video; se cambia hablando con el agente o se abre en el editor,
 *           donde cada recurso queda suelto en su pista.
 * Las fases estilo, guion y voz (y los campos guion, voz, ficha…) son del modo guiado de
 * antes, que se quitó: solo aparecen en creaciones viejas.
 */

import type { FichaEstilo } from './estilo'
import type { EstadoModoAgente, PlanAgente, ResultadoAgente } from './modoagente'
import type { GastoEntrega } from './equipo'

export type FormatoCreacion = 'vertical' | 'horizontal'
export type FaseCreacion = 'plan' | 'estilo' | 'guion' | 'voz' | 'video' | 'listo'
/** agente: el agente trabaja con herramientas (ver modoagente.ts). guiado: el guion → voz → video de antes (solo creaciones viejas). */
export type ModoCreacion = 'guiado' | 'agente'

/** Los agentes que Obsicut sabe conectar. */
export type AgenteId = 'kimi' | 'claude' | 'codex' | 'gemini' | 'opencode' | 'antigravity' | 'muse'
/** Cuánto modelo poner en una tarea: rápido cuesta menos, máximo piensa más. */
export type NivelModelo = 'rapido' | 'equilibrado' | 'maximo'
/** Elección para una tarea: qué agente la hace y con qué nivel. */
export interface EleccionTarea {
  agente: AgenteId
  /** Lo de antes (rápido/equilibrado/máximo): se sigue entendiendo si no hay `modelo`. */
  nivel?: NivelModelo
  /** El modelo concreto, del catálogo del agente (p. ej. «opus», «opencode/big-pickle»). */
  modelo?: string
  /** Cuánto piensa (low, medium, high, xhigh, max…), si el modelo lo admite. */
  esfuerzo?: string
}

/** Un modelo que ofrece un agente, tal como lo dice el propio agente. */
export interface ModeloAgente {
  id: string
  nombre: string
  /** Los esfuerzos que admite (vacío: no se elige). */
  esfuerzos: string[]
  esfuerzoDefecto?: string
  /** No gasta saldo (OpenCode). */
  gratis?: boolean
  /** Para qué sirve, en una línea. */
  descripcion?: string
  /** El que el agente recomienda (el suyo por defecto). */
  recomendado?: boolean
  /** Una versión anterior de una familia que ya tiene otra más nueva: va en «Anteriores». */
  anterior?: boolean
}

/** Lo que el usuario lee de cada esfuerzo. */
export const NOMBRE_ESFUERZO: Record<string, string> = {
  none: 'Sin pensar',
  minimal: 'Mínimo',
  low: 'Bajo',
  medium: 'Medio',
  high: 'Alto',
  extra: 'Muy alto',
  xhigh: 'Muy alto',
  max: 'Máximo',
  ultra: 'Ultra'
}

/** Solo letras, números y . - _ / : (va en la línea de comandos del agente). */
export const ID_SEGURO = /^[\w.\-/:]{1,120}$/
/** IDs de modelo/esfuerzo para Antigravity ACP (se envían por JSON-RPC, nunca al shell: admiten espacios, paréntesis y +). */
export const ID_MODELO_ACP = /^[\w.\-/: ()+]{1,120}$/
/**
 * Quién hace cada paso de la creación. Vacío (optimizado): el agente activo
 * hace todo con su modelo por defecto.
 */
export interface TareasCreacion {
  guion?: EleccionTarea
  video?: EleccionTarea
}

export interface EscenaGuion {
  /** Lo que se lee en pantalla (corto). */
  texto: string
  /** Lo que se dice en voz: la narración de la escena. */
  narracion?: string
  /** Lo que se ve: tipografía, forma, foto adjunta… */
  visual: string
  /** Imagen a generar en Google Flow para esta escena (la descripción). */
  imagen?: string
  /** Clip de video a generar con Veo para esta escena (la descripción). */
  clip?: string
  /** Lo que ya generó Flow para la escena, dentro de la composición (`media/…`). */
  medio?: { archivo: string; tipo: 'imagen' | 'video' }
  duracion: number
}

export interface GuionCreacion {
  titulo: string
  escenas: EscenaGuion[]
}

export interface AdjuntoCreacion {
  /** Ruta dentro de la composición (`media/<archivo>`). */
  archivo: string
  nombre: string
  /** «audio»: una narración grabada (solo en modo agente): el video se arma sobre ella. */
  tipo: 'imagen' | 'video' | 'audio'
  /** Lo que dura, si es video (segundos). */
  duracion?: number
}

export interface MensajeCreacion {
  /** Respuesta local sobre el proyecto, sin una nueva entrega de video. */
  ajusteLocal?: boolean
  id: string
  rol: 'usuario' | 'agente'
  texto: string
  fecha: number
  error?: boolean
  /** Siguientes pasos que propone el agente (botones). */
  propuestas?: string[]
  /** Lo que el agente comprobó antes de entregar (una línea por punto, se dibuja como lista). */
  comprobado?: string[]
  /** Los pasos que se cumplieron para esta entrega. */
  pasos?: string[]
  /** Gustos que aprendió en este paso. */
  aprendido?: string[]
  /** El plan tal como quedó en este turno de la charla (se dibuja con sus pasos y «Hazlo»). */
  plan?: PlanAgente
  /**
   * Un cambio rápido sobre la timeline del editor (sin rehacer el video): lo que se cambió y
   * lo que no se pudo. Lo hace el chat del editor con operaciones; se deshace con Ctrl+Z.
   */
  cambios?: string[]
  fallos?: string[]
  /** Imágenes y clips que el agente generó en este turno (rutas dentro de la creación). */
  medios?: string[]
  /** Lo que tardó y costó esta entrega (de `trabajo/equipo/medicion.jsonl`). */
  gasto?: GastoEntrega
}

export interface VozCreacion {
  origen: 'gemini' | 'propia'
  /** Relativa a la composición (`media/voz.wav`). */
  archivo: string
  /** Nombre de la voz de Gemini, si es generada. */
  vozGemini?: string
  duracion: number
  /** En qué segundo de la voz empieza cada escena (alineado con la transcripción). */
  inicios: number[]
  /** La narración exacta que se grabó o generó. Si el guion cambia, esta voz queda vieja. */
  texto?: string
  /** El guion cambió después de crear la voz: hay que rehacerla antes de usarla. */
  desactualizada?: boolean
}

/** Las 30 voces de Gemini TTS; las descripciones son nuestras, para elegir de un vistazo. */
/** Lo que dice la muestra de cada voz (la misma en la caja y por MCP: se genera una vez). */
export const textoMuestra = (voz: string): string => `Hola, soy ${voz}. Así sonaría la narración de tu video con mi voz.`

export const VOCES_GEMINI: { id: string; descripcion: string }[] = [
  { id: 'Zephyr', descripcion: 'Brillante' },
  { id: 'Puck', descripcion: 'Animada' },
  { id: 'Charon', descripcion: 'Informativa' },
  { id: 'Kore', descripcion: 'Firme' },
  { id: 'Fenrir', descripcion: 'Entusiasta' },
  { id: 'Leda', descripcion: 'Juvenil' },
  { id: 'Orus', descripcion: 'Segura' },
  { id: 'Aoede', descripcion: 'Ligera' },
  { id: 'Callirrhoe', descripcion: 'Serena' },
  { id: 'Autonoe', descripcion: 'Natural' },
  { id: 'Enceladus', descripcion: 'Grave' },
  { id: 'Iapetus', descripcion: 'Clara' },
  { id: 'Umbriel', descripcion: 'Profunda' },
  { id: 'Algieba', descripcion: 'Cálida' },
  { id: 'Despina', descripcion: 'Dulce' },
  { id: 'Erinome', descripcion: 'Suave' },
  { id: 'Algenib', descripcion: 'Directa' },
  { id: 'Rasalgethi', descripcion: 'Expresiva' },
  { id: 'Laomedeia', descripcion: 'Fresca' },
  { id: 'Achernar', descripcion: 'Amable' },
  { id: 'Alnilam', descripcion: 'Rotunda' },
  { id: 'Schedar', descripcion: 'Pausada' },
  { id: 'Gacrux', descripcion: 'Madura' },
  { id: 'Pulcherrima', descripcion: 'Elegante' },
  { id: 'Achird', descripcion: 'Amigable' },
  { id: 'Zubenelgenubi', descripcion: 'Relajada' },
  { id: 'Vindemiatrix', descripcion: 'Reflexiva' },
  { id: 'Sadachbia', descripcion: 'Viva' },
  { id: 'Sadaltager', descripcion: 'Sabia' },
  { id: 'Sulafat', descripcion: 'Cercana' }
]

export interface Creacion {
  id: string
  nombre: string
  peticion: string
  estilo: string
  formato: FormatoCreacion
  /** Duración objetivo en segundos. */
  duracion: number
  adjuntos: AdjuntoCreacion[]
  fase: FaseCreacion
  /** Cómo se hace: guiado (por defecto en las viejas) o con el agente trabajando con herramientas. */
  modo?: ModoCreacion
  /** El estado del modo agente: plan, registro y resultado. */
  agente?: EstadoModoAgente
  /** Modo agente: la voz de Gemini que el usuario eligió para narrar (sin ella, sin narración). */
  vozElegida?: string
  /** El gasto que el usuario ya aceptó para esta creación (voz, clips): mientras no cambie, no se vuelve a preguntar. */
  gastoAceptado?: string
  /** Modo agente: tras el plan, si no hay preguntas, se hace sin esperar el «Hazlo». */
  directo?: boolean
  /** Video de referencia cuyo estilo se copia (copiado a `analisis/`; no entra en el video). */
  referencia?: { archivo: string; nombre: string }
  /** La ficha de estilo que salió de la referencia (también en `analisis/estilo.json`). */
  ficha?: FichaEstilo
  guion?: GuionCreacion
  voz?: VozCreacion
  mensajes: MensajeCreacion[]
  /** MP4 más reciente, relativo a la carpeta de la creación (`salidas/…`). */
  salida?: string
  /** Portada del MP4 (`salidas/…jpg`). */
  portada?: string
  /** Cuántas veces se renderizó. */
  version: number
  /** Quién hace el guion y el video, si el usuario lo eligió (modo avanzado). */
  tareas?: TareasCreacion
  flow?: FlowCreacion
  /** La versión del video que ya lleva la voz montada (sin rediseñar). */
  vozMontada?: number
  /** Dónde quedó la copia del último video en la carpeta del usuario. */
  copia?: string
  /** Qué MP4 se llevó al editor la última vez: si cambia, se abre uno nuevo. */
  editorSalida?: string
  /** Proyecto del editor creado a partir de esta creación. */
  proyectoEditor?: string
  /** Cada video que entregó el agente (v1, v2…), para volver a uno o aprobarlo. */
  versiones?: VersionCreacion[]
  /** La versión que el usuario dio por buena («Así está bien»): de ella parten los cambios y «Otro video así». */
  aprobada?: number
  /** El estilo del que parte este video (otro video tuyo o uno de «Mis estilos»), en `trabajo/base-estilo/`. */
  base?: BaseEstilo
  /**
   * La conversación a la que pertenece: la creación con la que empezó («Otro video así» dentro de una conversación
   * hace otro video en ella, con el mismo estilo). Sin él, la conversación es solo esta creación.
   */
  hilo?: string
  createdAt: number
  updatedAt: number
}

/** Un video que entregó el agente. */
export interface VersionCreacion {
  n: number
  /** El video (`salidas/agente-vN.mp4`). */
  archivo: string
  fecha: number
  /** Lo que el usuario pidió para llegar a esta versión (en la primera, nada). */
  pedido?: string
  resultado?: ResultadoAgente
}

/** De dónde copia el estilo un video: de otra creación (su versión aprobada) o de «Mis estilos». */
export interface BaseEstilo {
  nombre: string
  origen: 'creacion' | 'propio'
  id: string
  version?: number
}

/** Un estilo propio guardado desde un video que salió bien («Mis estilos»). */
export interface EstiloPropio {
  id: string
  nombre: string
  /** De qué trataba el video del que salió (para la tarjeta). */
  descripcion: string
  formato: FormatoCreacion
  /** El tipo de video de la creación de la que salió. */
  estilo: string
  creado: number
  /** Una imagen del video (`muestra.jpg` en su carpeta), si la hay. */
  muestra?: boolean
  desde?: { creacion: string; version: number }
}

export interface PeticionCreacion {
  peticion: string
  /** Partir del estilo de otro video tuyo o de uno de «Mis estilos». */
  base?: { creacion?: string; version?: number; propio?: string }
  estilo: string
  formato: FormatoCreacion
  duracion: number
  /** Rutas absolutas elegidas por el usuario; se copian a la creación. */
  adjuntos: string[]
  /** Toda creación nueva es del agente: el modo guiado se quitó (queda en las creaciones viejas). */
  modo?: 'agente'
  /** Quién hace cada paso (modo avanzado); sin esto manda el agente activo. */
  tareas?: TareasCreacion
  /** Imágenes (gratis) y clips de Veo (gastan créditos) generados en Google Flow. */
  flow?: FlowCreacion
  /** La voz de Gemini que narra, elegida en la caja (sin esto, el video va sin narración). */
  vozElegida?: string
  /** Hacerlo directo: tras el plan, si el agente no tiene preguntas, empieza sin esperar el «Hazlo». */
  directo?: boolean
}

/** Lo que se puede cambiar de la caja a mitad de una creación (null = quitarlo). */
export interface AjustesCreacion {
  vozElegida?: string | null
  directo?: boolean
  flow?: FlowCreacion | null
  tareas?: TareasCreacion | null
}

export interface FlowCreacion {
  imagenes: boolean
  videos: boolean
  /** El modelo de Flow para las imágenes y para los clips (si no, el primero de cada lista). */
  modeloImagen?: string
  modeloVideo?: string
}

/** El nombre del modelo que usa cada agente en cada nivel (lo que ve el usuario). */
export const MODELOS_AGENTE: Record<AgenteId, Partial<Record<NivelModelo, string>>> = {
  claude: { rapido: 'Haiku', equilibrado: 'Sonnet', maximo: 'Opus' },
  kimi: { rapido: 'K2.7 Highspeed', equilibrado: 'K2.8', maximo: 'K3.1 Pro' },
  gemini: { rapido: '2.5 Flash', maximo: '2.5 Pro' },
  codex: {},
  opencode: {},
  antigravity: {},
  muse: {}
}

/** Lo que cuesta un clip de 8 s en cada modelo de video de Flow (créditos, visto en Flow). */
export const COSTO_CLIP: Record<string, number> = {
  'Veo 3.1 - Lite': 10,
  // 720p y 10 s, lo que Flow pone por defecto (visto en Flow: 60 puntos por dos clips).
  'Omni 1.2 Flash': 30,
  'Veo 3.1 - Fast': 20,
  'Veo 3.1 - Quality': 100,
  'Omni 1.1 Flash': 6,
  // Sin créditos: gasta el cupo del plan de Muse Code.
  'Muse Video 2': 0
}

/** Lo más que se generan con Veo por video, y lo más que cuesta cada clip. */
export const MAX_CLIPS_VEO = 3
export const TOPE_CLIP_VEO = 20

export const DURACIONES = [15, 30, 60, 90]
