import type { Zona } from './editarimagen'
import type { MensajeChat, OperacionTL } from './chat'
import type { Gustos, SenalGusto } from './gustos'

/** Una habilidad del agente tal como se ve en Ajustes. */
export interface HabilidadVista {
  id: string
  nombre: string
  cuando: string
  origen: 'recorte' | 'usuario'
  aprendido: string[]
}
import type { LetraTL, MusicaTL, Timeline, LutClip, MovimientoTexto, PintaTexto } from './timeline'

/** Un estilo de texto guardado por el usuario o por el agente (una plantilla): su nombre, su pinta y, si la trae, su movimiento. */
export interface EstiloTextoGuardado {
  id: string
  nombre: string
  pinta: PintaTexto
  movimiento?: MovimientoTexto
}

/** Una letra de la biblioteca del usuario (traída de Google Fonts, para todos sus proyectos). */
export interface LetraBibliotecaVista {
  id: string
  nombre: string
}
import type { Grafico } from './grafico'
import type { ProblemaAudio } from './audio'
import type { PiezaAnimada, ValoresPieza } from './piezas'
import type { EstadoModelos3d, Modelo3dVista } from './modelos3d'
import type { AjustesCreacion, Creacion, EstiloPropio, MensajeCreacion, ModeloAgente, PeticionCreacion, EleccionTarea } from './creacion'
import type { EstadoFlow, PedidoFlow, ResultadoFlow } from './flow'
import type { Efecto, EfectoPropio } from './efectos'
import type { AjustesIA, Project, TranscriptSegment } from './types'
import type { CajaEspacio } from './espacio'
import type { InformeFallos } from './fallos'
import type { EspacioLiberable, QueLiberar } from './espaciodisco'
import type { GastoHabitual } from './gastohabitual'

/** Una pista de la música libre que trae Obsicut. */
export interface PistaIncluida {
  id: string
  titulo: string
  animo: string
  estilo: string
  duracion: number
}

export interface OpcionesExport {
  formato: 'original' | 'vertical'
  subtitulos: boolean
  /** Solo un tramo de la timeline (la entrada y la salida del editor), en segundos. */
  desde?: number
  hasta?: number
  /** El lado corto del video: el del material, 480, 720 o 1080 (solo achican), o 2K (1440) y 4K (2160), que también agrandan. */
  resolucion?: 'original' | '480' | '720' | '1080' | '1440' | '2160'
  /** El nombre del archivo (sin la extensión); sin esto, uno armado con el del proyecto. */
  nombre?: string
  /** La carpeta donde dejar el archivo (la que elige el usuario); sin esto, la de sus videos. */
  carpeta?: string
  /** Cuadros por segundo de la salida; sin esto, los del material. */
  fps?: 24 | 25 | 30 | 50 | 60
  /** H.264 (el de siempre, lo lee todo) o H.265 (la misma calidad en un archivo bastante más liviano). */
  codec?: 'h264' | 'h265'
  /** Alta (archivo grande), normal o ligera (para mandar rápido). */
  calidad?: 'alta' | 'normal' | 'ligera'
  /** Deja el volumen a la medida de las redes (−14 LUFS). */
  normalizar?: boolean
  /** Solo el sonido de la mezcla final, en WAV (sin pérdida) o MP3 (liviano): sin video. */
  soloAudio?: 'wav' | 'mp3'
  /** Un trabajo de fondo (la vista previa del monitor): FFmpeg con la prioridad más baja, para no frenar el equipo. */
  segundoPlano?: boolean
  /**
   * Pinta la imagen con el motor (la tarjeta gráfica): el video, los rótulos y las capas que sabe pintar igual que el
   * MP4; lo demás, o si el motor falla, va por FFmpeg como siempre. Va apagado salvo que se pida (en el panel de
   * exportar): hoy exporta más lento que FFmpeg solo.
   */
  motor?: boolean
  /**
   * Exportación rápida: la tarjeta gráfica decodifica, pinta y codifica la imagen. Si la edición lleva algo que no sabe
   * hacer, o falla, se exporta como siempre.
   */
  rapida?: boolean
}

export interface EstadoAgente {
  id: 'kimi' | 'claude' | 'codex' | 'gemini' | 'opencode' | 'antigravity' | 'muse'
  nombre: string
  instalado: boolean
  conectado: boolean | null
  comando: string
  instalar: string
  /** Si además de la suscripción acepta una llave de API (Claude Code). */
  admiteLlave?: boolean
  pago?: 'suscripcion' | 'llave'
  tieneLlave?: boolean
}

export interface Herramienta {
  id: string
  nombre: string
  descripcion: string
  estado: 'ok' | 'falta' | 'opcional'
  version: string | null
  /** Qué falta, en una línea. */
  detalle?: string
  /** Se instala con un botón desde Ajustes. */
  instalable?: boolean
  /** Se baja con un botón a la carpeta de Obsicut (FFmpeg, Python, Node.js). */
  descargable?: boolean
  /** Si no, la página donde se descarga. */
  ayuda?: string
}

export interface EstadoSistema {
  procesador: string
  hilos: number
  memoria: number
  gpu: string | null
  disco: { libre: number; total: number } | null
  uso: { proyectos: number; creaciones: number; agentes: number }
  herramientas: Herramienta[]
}

/** Lo que mide el kit en este equipo (Ajustes › Tu equipo › Medir velocidad). */
export interface MedidaRender {
  /** Segundos por cuadro de prueba, en un núcleo. */
  por_cuadro: number
  /** Cuadros que dibuja a la vez (núcleos libres, según la memoria). */
  hilos: number
  /** El codificador H.264: h264_amf, h264_nvenc, h264_qsv o libx264 (el procesador). */
  codificador: string
  /** Si los modelos de IA (recortes, esqueleto, profundidad) van con la tarjeta gráfica. */
  modelos_gpu: boolean
  /** Lo que tardaría un documental de 50 s con escenas 3D y personajes animados, en minutos. */
  minutos_documental: number
  memoria_libre_gb: number
}

/** Tu marca, para todos los proyectos: los nuevos empiezan con ella, y un proyecto puede tomarla o guardarla. */
export interface MarcaGlobal {
  name: string
  primary: string
  secondary: string
  font: string
  /** Un PNG, JPG o WebP copiado a la carpeta de datos de la app (así no se pierde si mueves el original). */
  logo?: string
}

export interface Preferencias {
  avisoNotificacion: boolean
  avisoSonido: boolean
  novedadesVistas?: string
  /** Crear con IA: tras el plan, empezar sin esperar el «Hazlo» si el agente no tiene preguntas. */
  crearDirecto?: boolean
  /** Modo equipo (Beta): director + especialistas + revisor (ver shared/equipo.ts). */
  modoEquipo?: boolean
  preferirSonnet?: boolean
  evitarReintentos?: boolean
  /** Los agentes pueden crear en 3D con el Blender del equipo. Corre sus scripts: apagado hasta que el usuario lo encienda. */
  blender?: boolean
  /** Equipo lento: el monitor usa copias de 720p de todo lo que pase de ese tamaño (el MP4 sale del original). */
  equipoLento?: boolean
  /** Atajos de teclado cambiados: la tecla de siempre de una acción → la nueva (ver shared/atajos.ts). */
  atajos?: Record<string, string>
  /** La guía de primer uso ya se vio (o se cerró). */
  guiaVista?: boolean
  /** Tu marca para todos los proyectos (null la borra al guardar). */
  marca?: MarcaGlobal | null
}

/** Un proveedor que trabaja solo con su llave de API (endpoint compatible con OpenAI). */
export interface ProveedorApi {
  id: 'gemini-api' | 'deepseek' | 'grok'
  nombre: string
  baseUrl: string
  /** Modelo por defecto; se puede cambiar en Ajustes. */
  modelo: string
  /** Dónde se consigue la llave. */
  donde: string
  dondeTexto: string
  plan: string
}

export const PROVEEDORES_API: ProveedorApi[] = [
  {
    id: 'gemini-api',
    nombre: 'Gemini · AI Studio',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    modelo: 'gemini-2.5-flash',
    donde: 'https://aistudio.google.com/apikey',
    dondeTexto: 'aistudio.google.com/apikey',
    plan: 'Tu llave de AI Studio · gratis con límites · también genera las voces'
  },
  {
    id: 'deepseek',
    nombre: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    modelo: 'deepseek-chat',
    donde: 'https://platform.deepseek.com/api_keys',
    dondeTexto: 'platform.deepseek.com',
    plan: 'Tu llave de DeepSeek · se cobra por uso, del saldo de tu cuenta'
  },
  {
    id: 'grok',
    nombre: 'Grok · xAI',
    baseUrl: 'https://api.x.ai/v1',
    modelo: 'grok-4',
    donde: 'https://console.x.ai',
    dondeTexto: 'console.x.ai',
    plan: 'Tu llave de xAI · se cobra por uso'
  }
]

/** Qué receta de los agentes se usa: 0 es la que trae la app. */
export interface EstadoRecetas {
  serie: number
  nota?: string
  /** Cuándo se miró por última vez (ms). */
  revisado?: number
  aviso?: string
}

export interface ConexionResultado {
  ok: boolean
  error?: string
  aviso?: string
  /** El inicio de sesión sigue en otra ventana: la interfaz espera las credenciales. */
  pendiente?: boolean
}

/** La voz con la cuenta de Google (AI Studio abierto en el navegador del usuario, manejado por la app). */
export interface EstadoVozGoogle {
  correo: string | null
  conectando: boolean
  /** El programa del navegador con que se entra (null si no hay ninguno que sirva). */
  navegador: string | null
  /** Su nombre (Chrome, Edge, Brave…) y si es el predeterminado del usuario. */
  nombreNavegador?: string
  predeterminado?: boolean
  /** El predeterminado no se puede usar (Firefox, Safari): cuál es. */
  noCompatible?: string
  error?: string
}

export type FaseProgreso = 'ingesta' | 'transcripcion' | 'render' | 'exportar' | 'creacion' | 'subtitulos' | 'persona'

export interface EstadoActualizacion {
  /**
   * desarrollo: no es la app instalada; al-dia: no hay nada nuevo; lista: bajada, falta reiniciar;
   * manual: hay una versión nueva pero en este equipo se baja a mano (el Mac, mientras la app no esté firmada por Apple).
   */
  fase: 'nada' | 'desarrollo' | 'buscando' | 'al-dia' | 'bajando' | 'lista' | 'manual' | 'error'
  /** La versión que corre ahora. */
  version: string
  /** La versión nueva, si hay. */
  nueva?: string
  pct?: number
  revisado?: number
  error?: string
  /** El resumen de la versión nueva (de las notas del release). */
  notas?: string
}

export interface Progreso {
  id: string
  fase: FaseProgreso
  pct: number
  texto?: string
  /** Creaciones: cuándo empezó este paso (ms), para que el reloj no vuelva a cero al salir y entrar. */
  desde?: number
  /** Modo agente: lo último que hizo el agente, en vivo. */
  registro?: string[]
  /** Modo agente: en qué paso del plan va (1 = el primero). */
  paso?: number
  /** Modo agente: los pasos del plan mientras se hace (llegan antes de que la creación se refresque). */
  pasos?: string[]
}

export interface IngestaResultado {
  project: Project
  videoUrl: string
  thumbnailUrl?: string
}

export interface TranscripcionResultado {
  ok: boolean
  error?: string
  project?: Project
  transcript?: TranscriptSegment[]
}

export interface OpcionesEditable {
  formato: 'original' | 'vertical'
  /** Incluir los subtítulos de lo que se dice en el video de textos. */
  subtitulos: boolean
  carpeta?: string
  nombre?: string
}

export interface ResultadoEditable {
  ok: boolean
  error?: string
  /** La carpeta con el XML, los textos, el .srt y el LEEME. */
  carpeta?: string
  xml?: string
  /** Lo que no pasa al otro editor, para revisarlo allá. */
  avisos?: string[]
}

export interface RenderResultado {
  ok: boolean
  error?: string
  project?: Project
  output?: string
  cover?: string
}

export interface TurnoChat {
  ok: boolean
  mensaje: string
  operaciones: OperacionTL[]
  error?: string
  /** El usuario lo paró: no respondió nada ni cambió nada. */
  parado?: boolean
  /** Siguientes pasos que propone el agente. */
  propuestas?: string[]
  /** Gustos nuevos que aprendió en este turno. */
  aprendido?: string[]
}

/** Una ventana de uso de un plan (las 5 horas, la semana, el mes): cuánto se usó (0 a 1) y cuándo se renueva (ms). */
export interface VentanaUso {
  nombre: string
  usado: number
  renueva?: number
}

/** Cuánto le queda a algo con cuota: un agente, la voz de Google, los créditos de Flow. */
export interface ServicioUso {
  id: string
  nombre: string
  ventanas: VentanaUso[]
  /** Los créditos que quedan (Flow). */
  creditos?: number
  /** Una línea más: el plan, las frases de hoy, que no informa su uso… */
  nota?: string
  /** Con qué cuenta trabaja (un agente puede estar en otra cuenta que la que usas en su app). */
  cuenta?: string
  /** Cuándo se leyó (ms). */
  leido?: number
  /** Se quedó sin cuota hasta entonces (ms). */
  agotadoHasta?: number
  nivel: 'ok' | 'alto' | 'agotado' | 'sin-datos'
  /** Cuántos turnos trabajó desde Obsicut (hoy y en 7 días): para los que no informan su uso. */
  actividad?: { hoy: number; semana: number }
  /** Se puede volver a leer con «Actualizar» (Claude: una consulta mínima; Flow: abre sus páginas). */
  actualizable?: boolean
}

export interface EstadoUso {
  servicios: ServicioUso[]
  /** Los que se están leyendo ahora de fondo (Claude: su consulta puede tardar hasta 90 s); mientras, se ve el último dato. */
  leyendo?: string[]
  /** Un aviso que no frena nada (p. ej. no se pudo guardar el uso en el disco). */
  aviso?: string
}

/** El servidor MCP de Obsicut (para que un agente de fuera maneje la app). */
export interface EstadoMcp {
  activo: boolean
  url: string
  contrasena: string
  error?: string
  claudeInstalado: boolean
  /** Claude Code ya lo tiene registrado con esta dirección y contraseña. */
  claudeConectado: boolean
  /** La configuración para otros agentes (formato `mcpServers`). */
  configJson: string
}

export interface RecorteApi {
  openVideo: () => Promise<string | null>
  crearProyecto: (ruta: string) => Promise<IngestaResultado>
  listarProyectos: () => Promise<Project[]>
  abrirProyecto: (id: string) => Promise<Project | null>
  guardarProyecto: (project: Project) => Promise<number>
  guardarAlCerrar: (project: Project, origen?: 'chat') => { revision?: number; error?: string }
  decidirEntrega: (project: Project, decision: import('./revision').DecisionEntrega) => Promise<Project>
  /** Manda el proyecto a la Papelera (el video original no se toca). */
  borrarProyecto: (id: string) => Promise<boolean>
  borrarCreacion: (id: string) => Promise<boolean>
  /** Abre el selector y agrega varios videos o imágenes a la biblioteca del proyecto. */
  agregarMedios: (id: string) => Promise<{ project: Project; agregados: string[]; fallos: string[] } | null>
  /** Quita el fondo liso de una imagen de la biblioteca: devuelve el proyecto con el recorte (un medio nuevo) y su id. */
  quitarFondo: (id: string, medio: string) => Promise<{ project: Project; medio: string }>
  /** Anima una imagen recortada (respirar, balanceo, ondear, flotar, humo): devuelve la animación (un medio nuevo). */
  animarImagen: (id: string, medio: string, tipo: string) => Promise<{ project: Project; medio: string; escala: number; avisos?: string[] }>
  /** Estabiliza el tramo de un video que usa un clip: la toma estable entra a la biblioteca (empieza en `desde` de la original). */
  estabilizar: (id: string, fuente: string, desde: number, hasta: number) => Promise<{ project: Project; medio: string; desde: number }>
  /** Guarda el cuadro del cabezal (con todo lo de encima) como PNG en la carpeta de videos del proyecto. */
  exportarCuadro: (id: string, timeline: unknown, segundo: number) => Promise<{ ok: boolean; archivo?: string; error?: string }>
  /** Sigue una zona de un video desde el segundo `en` (su centro en cada momento, en fracciones del cuadro). */
  /** Dónde están las caras entre `desde` y `hasta` (segundos de la timeline), en fracciones del cuadro. */
  carasEnTramo: (id: string, timeline: Timeline, desde: number, hasta: number) => Promise<{ caras: CajaEspacio[]; muestras: number; pedidas: number }>
  seguirZona: (
    id: string,
    fuente: string,
    pedido: { desde: number; hasta: number; en: number; x: number; y: number; ancho: number; alto: number }
  ) => Promise<{ recorrido: { f: number; x: number; y: number }[]; perdido: number }>
  /** Sigue una superficie plana desde el segundo `en`: sus cuatro esquinas en cada momento (en fracciones del cuadro). */
  pegarSuperficie: (id: string, fuente: string, pedido: { desde: number; hasta: number; en: number; esquinas: [number, number][] }) => Promise<{ recorrido: { f: number; c: [number, number][] }[]; perdido: number }>
  /** Anida varios clips seguidos: los renderiza en un video de la biblioteca (para ponerlo como un solo clip). */
  anidar: (id: string, clips: unknown[]) => Promise<{ project: Project; medio: string; duracion: number }>
  /** Multicámara: cuánto está corrida cada toma respecto de la primera, por su sonido (y cuánto se parecen, 0 a 1). */
  sincronizar: (id: string, fuentes: string[]) => Promise<{ fuente: string; desfase: number; confianza: number }[]>
  /** Saca el sonido de un tramo de un video a la carpeta del proyecto (para separarlo del clip). */
  /** El sonido de un tramo de un video como archivo aparte (con `velocidad`, a la velocidad del clip). */
  extraerAudio: (id: string, fuente: string, desde: number, hasta: number, velocidad?: number) => Promise<{ archivo: string; duracion: number; nombre: string }>
  /** Saca el cuadro de un video (en ese segundo de su fuente) a la biblioteca como imagen, para congelarlo. */
  congelarCuadro: (id: string, fuente: string, segundo: number) => Promise<{ project: Project; medio: string }>
  /** La ruta en el disco de un archivo soltado o pegado (de Windows). */
  rutaDeArchivo: (archivo: File) => string | null
  /** Importa archivos soltados o pegados: videos y fotos a la biblioteca, audios a la carpeta del proyecto. */
  importarRutas: (
    id: string,
    rutas: string[]
  ) => Promise<{ project: Project; agregados: string[]; audios: { archivo: string; nombre: string; duracion: number }[]; fallos: string[] }>
  /** Los picos del audio de una fuente (50 por segundo, 0 a 1) para dibujar su onda; null si no tiene sonido. */
  ondaDe: (id: string, fuente: string) => Promise<number[] | null>
  /** Quita un medio del proyecto y sus clips de la timeline (el archivo no se toca). */
  quitarMedio: (id: string, medio: string, revision: number) => Promise<Project>
  transcribir: (id: string) => Promise<TranscripcionResultado>
  cargarAjustes: () => Promise<AjustesIA>
  /** `clave` undefined conserva la actual; '' la borra. */
  guardarAjustes: (ajustes: Omit<AjustesIA, 'tieneClave' | 'claveCifrada'>, clave?: string) => Promise<AjustesIA>
  agentesEstado: () => Promise<EstadoAgente[]>
  /** Se está empezando a escribir un pedido: que el agente vaya arrancando. */
  agentesCalentar: (eleccion?: EleccionTarea) => Promise<void>
  /** Los modelos del agente con sus esfuerzos, tal como los dice el agente (se recuerdan un día). */
  agentesModelos: (id: string, forzar?: boolean) => Promise<ModeloAgente[]>
  /** Cuando un agente suma o quita modelos (se revisa al abrir y cada hora). */
  onModelosCambiaron: (cb: (id: string, modelos: ModeloAgente[]) => void) => () => void
  agentesConectar: (id: string) => Promise<ConexionResultado>
  agentesDesconectar: (id: string) => Promise<ConexionResultado>
  agentesDesactivar: () => Promise<AjustesIA>
  /** La versión instalada de cada agente (corre `--version`: tarda unos segundos). */
  agentesVersiones: () => Promise<Record<string, string | null>>
  /** Las recetas de los agentes (comandos, flags, niveles) que se bajan solas, sin versión nueva de la app. */
  recetasEstado: () => Promise<EstadoRecetas>
  recetasBuscar: () => Promise<EstadoRecetas>
  onRecetasCambiaron: (cb: (estado: EstadoRecetas) => void) => () => void
  /** Pagar con la suscripción o con una llave de API (`llave` vacía la borra). */
  agentesPago: (id: string, cambio: { pago?: 'suscripcion' | 'llave'; llave?: string }) => Promise<EstadoAgente[]>
  sistemaEstado: () => Promise<EstadoSistema>
  /** Mide cuánto tardaría este equipo en renderizar un video del agente (unos segundos). */
  sistemaMedirRender: () => Promise<MedidaRender>
  sistemaInstalar: (id: string) => Promise<{ ok: boolean; error?: string }>
  sistemaAbrirDatos: () => Promise<void>
  /** Dónde quedan tus videos: la carpeta elegida (o la propuesta) y si ya la elegiste. */
  carpetaEstado: () => Promise<{ ruta: string; elegida: boolean }>
  /** Abre el selector de carpetas; null si se cancela. */
  carpetaElegir: () => Promise<{ ruta: string; elegida: boolean } | null>
  carpetaUsarPropuesta: () => Promise<{ ruta: string; elegida: boolean }>
  carpetaAbrir: (ruta?: string) => Promise<void>
  /** Google Flow: cuentas, créditos y los dos interruptores de Ajustes. */
  flowEstado: () => Promise<EstadoFlow>
  flowAjustes: (cambio: { aportar?: boolean; derechos?: boolean }) => Promise<EstadoFlow>
  flowAgregarCuenta: () => Promise<EstadoFlow>
  flowQuitarCuenta: (correo: string) => Promise<EstadoFlow>
  flowAbrir: (correo: string) => Promise<void>
  flowLeerSaldos: () => Promise<EstadoFlow>
  /** Efectos para clips y movimientos de cámara para imágenes (Flow). Todo lo que gasta lo pide la interfaz antes. */
  efectosListar: () => Promise<{ listos: Efecto[]; propios: EfectoPropio[]; vistas: string[]; vistasFaltan: number; costoVista: number; modeloVista: string }>
  efectosGuardar: (efecto: Partial<EfectoPropio> & { nombre: string; cambio: string }) => Promise<EfectoPropio>
  efectosBorrar: (id: string) => Promise<void>
  /** Aplica un efecto a un clip de la timeline: el resultado queda encima del clip. Devuelve el aviso para el usuario. */
  efectosAplicar: (proyecto: string, clip: string, efecto: string, tramo?: { desde?: number; hasta?: number; modelo?: string }) => Promise<string>
  /** Convierte una imagen de la biblioteca en un clip con movimiento de cámara. */
  efectosEditarImagen: (proyecto: string, medio: string, ajustes: { zonas?: Zona[]; extraer?: boolean; cambio: string; conservar?: string; sinFondo?: boolean; guias?: string[]; modelo?: string }) => Promise<string>
  /** Recorta una imagen (queda como una nueva) o la pone en la línea de tiempo, sin Flow. */
  efectosImagenLocal: (proyecto: string, medio: string, accion: 'recortar' | 'poner', caja?: { x: number; y: number; w: number; h: number }) => Promise<string>
  /** Quita el fondo de una imagen de la biblioteca (en el equipo): queda como una imagen nueva. */
  efectosQuitarFondo: (proyecto: string, medio: string) => Promise<string>
  /** Separa una imagen en capas transparentes (y su fondo); con `poner`, las apila en la línea de tiempo. */
  efectosSepararCapas: (proyecto: string, medio: string, ajustes: { elementos?: string; poner?: boolean }) => Promise<string>
  efectosTomas: (proyecto: string, medio: string, ajustes: { planos?: string }) => Promise<string>
  efectosCamara: (proyecto: string, medio: string, ajustes: { movimiento: string; velocidad: string; escena?: string; modelo?: string }) => Promise<string>
  /** Hace el video de vista previa de los efectos listos que faltan. */
  efectosGenerarVistas: () => Promise<{ listas: number; faltaban: number; error?: string }>
  /** Genera una imagen o un video en Flow; lo deja en la carpeta del proyecto o la creación. */
  flowGenerar: (destino: { creacion?: string; proyecto?: string }, pedido: PedidoFlow) => Promise<ResultadoFlow & { relativo: string }>
  /** Elige un logo (PNG, JPG o WebP) y lo copia a la carpeta de datos de la app; devuelve su ruta, o null si se cancela. */
  marcaElegirLogo: () => Promise<string | null>
  preferenciasCargar: () => Promise<Preferencias>
  preferenciasGuardar: (cambio: Partial<Preferencias>) => Promise<Preferencias>
  /** Exporta la timeline tal como se ve en el monitor. */
  /** Deja hecha de fondo la exportación de esta edición (con `opciones` null, para). */
  prepararExportacion: (id: string, timeline: Timeline | null, opciones: OpcionesExport | null) => Promise<void>
  exportarTimeline: (id: string, timeline: Timeline, opciones: OpcionesExport) => Promise<RenderResultado>
  /** Abre el selector de carpetas para el destino de la exportación (null si se cancela). */
  exportarElegirCarpeta: (inicial?: string) => Promise<string | null>
  abrirExportacion: (id: string) => Promise<boolean>
  /** El proyecto editable para Premiere y DaVinci Resolve (XML, textos con transparencia, .srt y LEEME). */
  exportarEditable: (id: string, timeline: Timeline, opciones: OpcionesEditable) => Promise<ResultadoEditable>
  /** Abre la carpeta del último proyecto editable de ese proyecto. */
  abrirCarpetaEditable: (id: string) => Promise<boolean>
  /** Elige un audio, lo copia a `media/` del proyecto y devuelve la pista lista para la timeline. */
  /** Genera una frase de narración con una voz de Gemini y la deja en el proyecto (sin agente). */
  vozFrase: (id: string, pedido: { texto: string; voz?: string; encaje?: { ritmo: number; hueco: number } }) => Promise<{ archivo: string; duracion: number; texto: string; voz: string; sobra?: number }>
  /** Una frase grabada con tu voz en el editor (el audio del micrófono): queda en el proyecto. */
  vozGrabada: (id: string, datos: Uint8Array, texto: string) => Promise<{ archivo: string; duracion: number; texto: string }>
  /** La URL de la muestra de una voz de Gemini (la genera la primera vez). */
  vozMuestra: (voz: string) => Promise<string>
  /** La música libre que trae Obsicut. */
  musicaIncluida: () => Promise<PistaIncluida[]>
  /** Sin `pista`, la elige la persona en su equipo; con ella, una de las que trae Obsicut. */
  importarMusica: (id: string, pista?: string) => Promise<{ ok: boolean; musica?: MusicaTL; error?: string } | null>
  /** Un LUT 3D (.cube) elegido por el usuario, copiado al proyecto. */
  importarLut: (id: string) => Promise<{ ok: boolean; lut?: LutClip; error?: string } | null>
  /** Copia un efecto de sonido al proyecto: uno incluido (su id) o, sin id, uno que elija el usuario. */
  /** Cuánto le queda a cada agente y servicio con cuota (lo que ya se sabe, sin gastar). */
  usoEstado: () => Promise<EstadoUso>
  /** Lo que suele tardar y gastar un video nuevo con ese agente; null si aún no hay con qué saberlo. */
  gastoHabitual: (agente?: string) => Promise<GastoHabitual | null>
  /** Cuánto espacio se puede liberar en las creaciones (no toca nada). */
  espacioMedir: () => Promise<EspacioLiberable>
  /** Quita las copias repetidas, o manda a la papelera las versiones viejas. */
  espacioLiberar: (que: QueLiberar) => Promise<{ archivos: number; bytes: number; fallos: number }>
  /** Vuelve a leer el uso de uno (Claude: una consulta mínima con el modelo más barato; Flow: sus créditos). */
  usoActualizar: (id: string) => Promise<EstadoUso>
  mcpEstado: () => Promise<EstadoMcp>
  mcpConectarClaude: () => Promise<{ ok: boolean; error?: string }>
  mcpNuevaContrasena: () => Promise<EstadoMcp>
  /** Un agente cambió un proyecto por MCP (la interfaz lo recoge). Devuelve cómo dejar de escuchar. */
  onProyectoExterno: (cb: (e: { proyecto: Project; quien: string; conTimeline: boolean }) => void) => () => void
  /** Lo que va haciendo el agente del chat del editor cuando trabaja con herramientas («ver_cuadro: …»). */
  onChatPaso: (cb: (e: { id: string; texto: string }) => void) => () => void
  /** Un agente pidió mostrar un proyecto en el editor. */
  onAbrirProyecto: (cb: (id: string) => void) => () => void
  /** Un agente de fuera (MCP) pide enseñar una creación con su chat. */
  onAbrirCreacion: (cb: (id: string) => void) => () => void
  /** Los sonidos que el agente creó con IA (la biblioteca propia). */
  sonidosPropios: () => Promise<{ id: string; nombre: string; tipo: string; para: string; duracion: number }[]>
  /** El paquete de sonidos (miles, en `python/sonidos-paquetes/`): sus categorías y la búsqueda por palabras y/o categoría. */
  sonidosPaqueteCategorias: () => Promise<{ categoria: string; cantidad: number }[]>
  sonidosPaqueteBuscar: (texto: string, categoria: string) => Promise<{ total: number; sonidos: { id: string; nombre: string; categoria: string; sub?: string; duracion: number }[] }>
  ponerSonido: (id: string, incluido?: string) => Promise<{ ok: boolean; sonido?: { archivo: string; nombre: string; duracion: number }; error?: string } | null>
  /** Crear con IA: videos desde cero, sin material importado. */
  elegirAdjuntos: () => Promise<string[]>
  /** Una carpeta de material: el agente recibe todas sus fotos y videos. */
  elegirCarpeta: () => Promise<string | null>
  creacionesListar: () => Promise<Creacion[]>
  creacionAbrir: (id: string) => Promise<Creacion | null>
  /** Las creaciones en las que el agente trabaja ahora, con cuándo empezó (ms). */
  creacionEnCurso: () => Promise<Record<string, number>>
  creacionNueva: (peticion: PeticionCreacion) => Promise<Creacion>
  /** Modo agente: el agente mira los archivos y propone un plan (o pregunta). */
  agentePlan: (id: string, pedido?: string) => Promise<Creacion>
  /** Modo agente: hace (o cambia) el video con herramientas, se comprueba y entrega. */
  agenteHacer: (id: string, pedido?: string) => Promise<Creacion>
  /** Sigue una creación que se quedó sin uso del plan a mitad, desde donde iba (con el agente que esté elegido). */
  agenteSeguir: (id: string) => Promise<Creacion>
  /** Lo que se cambia en la caja del chat a mitad de la creación; vale desde el siguiente turno. */
  creacionAjustar: (id: string, cambios: AjustesCreacion) => Promise<Creacion>
  /** Más fotos, videos o carpetas para el agente (desde el «+» del chat). */
  creacionAdjuntar: (id: string, rutas: string[], sinMensaje?: boolean) => Promise<Creacion>
  /** Deja en la conversación los mensajes de un cambio rápido sobre la timeline. */
  creacionAnotar: (id: string, mensajes: Partial<MensajeCreacion>[]) => Promise<Creacion>
  /** «Así está bien»: la versión n es la buena (si no es la vigente, vuelve a ella). */
  creacionAprobar: (id: string, n: number) => Promise<Creacion>
  /** Vuelve a la versión n: su video y su receta pasan a ser los vigentes. */
  creacionVolver: (id: string, n: number) => Promise<Creacion>
  /** Un video nuevo con el estilo de esta creación (su versión aprobada, o la n). */
  creacionOtroAsi: (id: string, peticion: string, n?: number) => Promise<Creacion>
  /** «Mis estilos»: los estilos guardados desde videos que salieron bien. */
  estilosPropios: () => Promise<EstiloPropio[]>
  guardarEstiloPropio: (id: string, nombre: string, n?: number) => Promise<EstiloPropio>
  borrarEstiloPropio: (id: string) => Promise<EstiloPropio[]>
  /** Lleva el MP4 al editor como un proyecto con su timeline. */
  creacionAlEditor: (id: string) => Promise<Project>
  /** La voz: clave de AI Studio (nunca vuelve a la interfaz), voz elegida y cuenta de Google. */
  vozEstado: () => Promise<{ tieneClave: boolean; vozGemini?: string; delAgente?: boolean; google?: EstadoVozGoogle }>
  vozGuardar: (cambio: { clave?: string; vozGemini?: string }) => Promise<{ tieneClave: boolean; vozGemini?: string }>
  /** Entrar con la cuenta de Google para la voz (abre Edge; el login lo hace la persona). */
  vozGoogleConectar: () => Promise<EstadoVozGoogle>
  vozGoogleDesconectar: () => Promise<EstadoVozGoogle>
  /** Un turno del chat: el agente responde y propone operaciones sobre la timeline. */
  chatAgente: (
    id: string,
    timeline: Timeline,
    historial: MensajeChat[],
    peticion: string,
    referencia?: string,
    ajustes?: import('./creacion').AjustesCreacion
  ) => Promise<TurnoChat>
  /** Añade a la biblioteca del proyecto estos archivos o carpetas (el «+» de la caja del chat del editor). */
  agregarRutasProyecto: (id: string, rutas: string[]) => Promise<{ agregados: string[]; fallos: string[] } | null>
  /** Dónde está el usuario en el editor de ese proyecto (el cabezal y lo elegido), para el agente. */
  editorDonde: (id: string, texto: string) => Promise<void>
  /** Las habilidades del agente (las de Obsicut y las del usuario) con lo que aprendió cada una. */
  habilidades: () => Promise<HabilidadVista[]>
  /** Añade una habilidad desde un .md o una carpeta (abre el diálogo); null si se canceló. */
  habilidadAnadir: (carpeta: boolean) => Promise<{ ok: boolean; id?: string; error?: string } | null>
  habilidadOlvidarLeccion: (id: string, leccion: string) => Promise<HabilidadVista[]>
  /** Abre la carpeta de las habilidades del usuario (para ponerlas o cambiarlas a mano). */
  habilidadesAbrirCarpeta: () => Promise<void>
  /** La sección «Estilos»: el catálogo (lo añadido primero, en su orden). */
  estilosCatalogo: () => Promise<import('./estilos').EstiloCatalogo[]>
  /** Añade un estilo a las tarjetas de debajo de la caja (al final). */
  estiloAnadir: (id: string) => Promise<import('./estilos').EstiloCatalogo[]>
  estiloQuitar: (id: string) => Promise<import('./estilos').EstiloCatalogo[]>
  /** Un estilo propio, contado con palabras o pegando un prompt; queda añadido. */
  estiloCrear: (datos: { nombre: string; descripcion: string; grupo?: string }) => Promise<{ id?: string; error?: string; catalogo: import('./estilos').EstiloCatalogo[] }>
  /** Borra un estilo que creó el usuario. */
  estiloBorrar: (id: string) => Promise<import('./estilos').EstiloCatalogo[]>
  /** El criterio que la app aprendió del usuario (se ve y se borra en Ajustes). */
  gustos: () => Promise<Gustos>
  gustoAgregar: (texto: string) => Promise<Gustos>
  gustoQuitar: (id: string) => Promise<Gustos>
  gustosActivar: (activo: boolean) => Promise<Gustos>
  gustosOlvidar: () => Promise<Gustos>
  /** Lo que hizo el usuario con una propuesta del agente (el agente lo lee para aprender). */
  gustoSenal: (tipo: SenalGusto['tipo'], detalle: string) => Promise<void>
  /** Los estilos de texto guardados por el usuario, para todos sus proyectos. */
  bibliotecaVisual: (pedido: import('./recursos').PedidoBiblioteca) => Promise<import('./recursos').CatalogoRecursos>
  estilosTexto: () => Promise<EstiloTextoGuardado[]>
  estiloTextoGuardar: (nombre: string, pinta: PintaTexto, movimiento?: MovimientoTexto, proyecto?: string) => Promise<EstiloTextoGuardado[]>
  /** Las letras de la biblioteca del usuario (Google Fonts), y copiar una al proyecto: devuelve su ficha para `timeline.letras`. */
  letrasBiblioteca: () => Promise<LetraBibliotecaVista[]>
  importarLetras: () => Promise<{ agregadas: LetraBibliotecaVista[]; fallos: number }>
  letraBibliotecaEnProyecto: (proyecto: string, letra: string) => Promise<LetraTL | null>
  estiloTextoBorrar: (id: string) => Promise<EstiloTextoGuardado[]>
  /** Para al agente del chat de ese proyecto (puede haber consumo ya realizado). */
  pararAgente: (id: string) => Promise<boolean>
  /** Para lo que el agente esté haciendo en esa creación (guion, Flow, render). */
  creacionParar: (id: string) => Promise<boolean>
  /** Si se pueden hacer imágenes con la cuenta de ChatGPT (Codex instalado y con sesión). */
  /** Muse Code (Meta): si puede generar videos e imágenes con el plan del usuario. */
  museEstado: () => Promise<{ instalado: boolean; conectado: boolean }>
  chatgptEstado: () => Promise<{ instalado: boolean; conectado: boolean; conCuenta: boolean }>
  /** Anota un fallo de la interfaz en el registro (sin datos privados; no sale del equipo). */
  falloAnotar: (f: { origen: 'interfaz' | 'pantalla'; mensaje: string; detalle?: string }) => void
  /** Si la ventana acaba de volver de una caída, lo que hay que decir (una sola vez). */
  falloAlVolver: () => Promise<string | null>
  onFalloAviso: (cb: (texto: string) => void) => () => void
  /** El informe tal como se compartiría, con lo que la persona escribió. */
  fallosInforme: (nota?: string) => Promise<InformeFallos>
  fallosCopiar: (nota?: string) => Promise<void>
  /** Copia el informe y abre el programa de correo con el mensaje empezado. */
  fallosCorreo: (nota?: string) => Promise<void>
  fallosGuardar: (nota?: string) => Promise<boolean>
  fallosBorrar: () => Promise<void>
  /** Actualizaciones desde GitHub Releases (solo en la app instalada). */
  actualizacionEstado: () => Promise<EstadoActualizacion>
  actualizacionBuscar: () => Promise<EstadoActualizacion>
  /** Cierra, instala la versión ya bajada y vuelve a abrir Obsicut. */
  actualizacionInstalar: () => Promise<void>
  onActualizacion: (cb: (e: EstadoActualizacion) => void) => () => void
  /** La vista previa renderizada del monitor: cuáles de estos tramos ya tienen su video. */
  vistaExistentes: (id: string, claves: string[]) => Promise<string[]>
  /** Renderiza en segundo plano los tramos pesados que faltan, empezando por el del cabezal. */
  vistaPreparar: (id: string, timeline: Timeline, desde: number, cerca?: boolean) => Promise<void>
  /** Deja de empezar tramos nuevos (se está reproduciendo). */
  vistaPausar: (id: string) => Promise<void>
  /** El cuadro fijo del monitor en pausa para lo que no se pinta en vivo (el color por zonas): su clave y su archivo. */
  vistaCuadro: (id: string, timeline: Timeline, t: number) => Promise<{ clave: string; archivo: string } | null>
  /** El último cuadro del clip que sale en la transición del clip `indice` (quieto debajo, como en el MP4). */
  vistaSalida: (id: string, timeline: Timeline, indice: number) => Promise<{ clave: string; archivo: string } | null>
  /** El cuadro de un momento, con todo lo de encima, para la portada (queda en `portada/` del proyecto). */
  portadaCuadro: (id: string, timeline: Timeline, segundo: number) => Promise<{ ok: boolean; archivo?: string; error?: string }>
  /** Guarda la portada ya compuesta (un PNG en data URL) y devuelve su archivo en el proyecto. */
  portadaGuardar: (id: string, datos: string) => Promise<{ ok: boolean; archivo?: string; error?: string }>
  /** Elige una imagen de una carpeta del usuario y la copia a `portada/` del proyecto (sin pasar por la biblioteca). */
  portadaImportar: (id: string) => Promise<{ ok: boolean; archivo?: string; nombre?: string; error?: string }>
  /** Cuadros pequeños a lo largo del video, para elegir el momento de la portada. */
  portadaTira: (id: string, timeline: Timeline, cuantos: number) => Promise<{ ok: boolean; cuadros: { t: number; archivo: string }[] }>
  onVistaLista: (cb: (e: { id: string; clave: string }) => void) => () => void
  /** Progreso de una herramienta que se baja o se instala desde Ajustes. */
  onHerramienta: (cb: (p: { id: string; pct: number; texto: string }) => void) => () => void
  /** La sesión de un agente se cayó mientras trabajaba: hay que volver a conectarlo. */
  onSesionCaida: (cb: (id: EstadoAgente['id']) => void) => () => void
  /** Las palabras de cada audio de voz con sus segundos (lo transcribe la primera vez). */
  palabrasDeVoces: (id: string, archivos: string[]) => Promise<Record<string, { texto: string; inicio: number; fin: number }[]>>
  /** Los personajes y escenarios 3D propios, y si los agentes pueden usar Blender. */
  modelos3dEstado: () => Promise<EstadoModelos3d>
  modelos3dTraer: (pedido: { ruta: string; nombre: string; tipo: 'personaje' | 'escenario'; frente?: number; reemplazar?: boolean }) => Promise<Modelo3dVista>
  modelos3dBorrar: (id: string) => Promise<boolean>
  /** Las piezas animadas (títulos, rótulos, cierres…) que se pueden poner. */
  listarPiezas: () => Promise<PiezaAnimada[]>
  /** Crea (o cambia, con `base`) una animación con el agente conectado; tarda minutos. Queda en «Mis animaciones». */
  crearPieza: (id: string, peticion: string, referencias: string[], base?: string) => Promise<PiezaAnimada>
  pararPieza: () => Promise<boolean>
  borrarPieza: (pieza: string) => Promise<boolean>
  onPiezasProgreso: (cb: (texto: string) => void) => () => void
  /** Anima una pieza con sus datos y la agrega a la biblioteca: devuelve su medio para ponerlo como capa. */
  animarPieza: (id: string, pieza: string, valores: ValoresPieza, duracion: number) => Promise<{ project: Project; medio: string; duracion: number }>
  /** Dibuja un gráfico editable a un PNG de la biblioteca: el medio y el ancho de capa que le toca a su tamaño de diseño. */
  dibujarGrafico: (id: string, grafico: Grafico, letras?: LetraTL[]) => Promise<{ project: Project; medio: string; ancho: number; grafico: Grafico }>
  /** La biblioteca de estilos de gráfico (para todos los proyectos): verla, guardar el gráfico de una capa, nombrarlo y borrarlo. */
  estilosGrafico: () => Promise<import('./estilografico').EstiloGraficoVista[]>
  estiloGraficoGuardar: (
    id: string,
    grafico: Grafico,
    datos: { nombre?: string; para?: string; letras?: LetraTL[]; capa?: Pick<import('./timeline').CapaTL, 'y' | 'ancho' | 'duracion' | 'entrada' | 'salida' | 'durEntrada' | 'durSalida'> }
  ) => Promise<{ estilo: import('./estilografico').EstiloGrafico; lista: import('./estilografico').EstiloGraficoVista[] }>
  estiloGraficoRenombrar: (estilo: string, nombre: string, para?: string) => Promise<import('./estilografico').EstiloGraficoVista[]>
  estiloGraficoBorrar: (estilo: string) => Promise<import('./estilografico').EstiloGraficoVista[]>
  /** Pone un estilo en el proyecto: lo dibuja con su marca y devuelve el medio, las letras nuevas y cómo va la capa. */
  estiloGraficoPoner: (
    id: string,
    estilo: string,
    textos?: string[],
    letras?: LetraTL[]
  ) => Promise<{ project: Project; medio: string; ancho: number; grafico: Grafico; letras: LetraTL[]; capa?: import('./estilografico').MovimientoEstilo; nombre: string }>
  /** Separa del fondo a la persona de un clip: el recorte (un medio con transparencia) y dónde va como capa. */
  recortarObjeto: (id: string, timeline: Timeline, clip: string) => Promise<{ project: Project; medio: string; inicio: number; duracion: number; clip: string }>
  cambiarCielo: (id: string, timeline: Timeline, clip: string, cielo: string) => Promise<{ project: Project; medio: string; inicio: number; duracion: number; clip: string }>
  borrarObjeto: (id: string, timeline: Timeline, clip: string) => Promise<{ project: Project; medio: string; inicio: number; duracion: number; clip: string }>
  recortarPersona: (id: string, timeline: Timeline, clip: string) => Promise<{ project: Project; medio: string; inicio: number; duracion: number; clip: string }>
  /** Anima los subtítulos con su estilo de HyperFrames (con lo que dicen ahora los textos): la timeline al día. */
  animarSubtitulos: (id: string, timeline: Timeline) => Promise<{ project: Project; timeline: Timeline }>
  /** Revisa el audio de la edición: lo que suena mal y cómo arreglarlo. */
  revisarAudio: (id: string, timeline: Timeline) => Promise<ProblemaAudio[]>
  /** Procesa el audio de una frase de voz (bajar respiraciones o limpiarla) y da el archivo nuevo. */
  arreglarVoz: (id: string, archivo: string, accion: 'respiraciones' | 'limpiar', ventanas?: [number, number][]) => Promise<{ archivo: string; duracion: number }>
  /** El tamaño de la interfaz: automático (según la ventana) o fijo. */
  interfazEstado: () => Promise<{ automatica: boolean; escala: number }>
  /** Fija el tamaño (0.7 a 2.2) o lo vuelve automático (null). */
  interfazEscala: (valor: number | null) => Promise<{ automatica: boolean; escala: number }>
  onInterfaz: (cb: (e: { automatica: boolean; escala: number }) => void) => () => void
  onProgreso: (cb: (p: Progreso) => void) => () => void
  platform: string
}
