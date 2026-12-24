import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, extname, join } from 'node:path'
import { aplicarOperaciones, describirTimelineParaAgente, datosIgnorados, SECCIONES_TIMELINE, usaVozNueva, validarOperaciones, type OperacionTL, type SeccionTimeline } from '../shared/chat'
import { estiloDelProyecto } from '../shared/timeline/subtitulosEstilo'
import { guardarEstiloDeVideo } from './estiloscatalogo'
import { ESTILOS_SUBTITULO, subtitulosDesdeVoz, type PalabraVoz } from '../shared/timeline/subtitulos'
import { indiceTemas, temaDeOp, textoTema, TEMAS_VALIDOS } from '../shared/manualops'
import type { EstadoUso, OpcionesExport, RenderResultado, TranscripcionResultado } from '../shared/api'
import { COLORES_ZONA, limpiarZonas, type Zona } from '../shared/editarimagen'
import { anchoQueCabe, elementosDe, formatoParecido, pedidoDeElemento, pedidoDeFondo } from '../shared/capasimagen'
import { pedidoDeToma, planosDe } from '../shared/tomasimagen'
import { MAX_DURACION_S, TOPE_PETICION, capitulosDe, duracionPedida, esLargo, maxClipsDe } from '../shared/modoagente'
import { COSTO_CLIP, ID_SEGURO, textoMuestra, VOCES_GEMINI, type AjustesCreacion, type Creacion, type PeticionCreacion } from '../shared/creacion'
import { esMuse, limitesEditarVideo, MAX_REFERENCIAS_MUSE, MODELO_MUSE_IMAGEN, MODELO_MUSE_VIDEO, proveedorDe, MAX_EDITAR_VIDEO_S, MIN_EDITAR_VIDEO_S, esNanoBanana3, MAX_REFERENCIAS_IMAGEN, MODELO_EDITAR_VIDEO, modeloImagenPrecision, modelosImagenActuales, modelosVideoVigentes, PARA_TRANSPARENTE, PUNTOS_POR_SEGUNDO_OMNI, type PedidoFlow, type ResultadoFlow } from '../shared/flow'
import { frasesSubtitulos, subtitulosAlDia, VOLUMEN_MUSICA, VOLUMEN_SONIDO, DURACION_MINIMA, anadirSonido, cambiarTramoMusica, cambiarATramo, cambiarZonas, FUENTE_NEGRO, ponerLut, ubicar, zonaEn, tramos, velocidadDe, anadirCapa, anadirVoz, ANIMAR_CAPA, anclaDe, BUCLES_CAPA, cambiarCapa, duracionesDeMedios, duracionTimeline, pedidoSuperficie, pegarConEsquinas, escalaAnimada, conSubtitulosAnimados, normalizarTimeline, ponerMusica, timelineInicial, ventanaTimeline, esIdLetra, LETRAS_LIBRES, movimientoDeTexto, pintaDeTexto, ponerPlantillaTexto, type LetraTL, type TipoSonido, type Timeline, type TipoAnimar } from '../shared/timeline'
import type { Project } from '../shared/types'
import { prepararGraficos, type Grafico } from '../shared/grafico'
import { ESTILOS, estiloPorId } from '../shared/estilos'
import { textoBuscarSonidos } from './buscarsonidos'
import { aplicarAudio, leerPiezaAudio, MAX_AUDIOS, prepararAudios, type PiezaAudio } from './poneraudio'
import { guiaEscena, hacerEscena, type QueHacer } from './escena3d'
import { pedirABlender, SIN_PERMISO_BLENDER, slugBlender } from './pedirblender'
import { crear3d, leerPedido3d, slug3d } from './crear3d'
import { idAnimacion, listarModelos3d, textoPersonajes, traerEscenario, traerPersonaje } from './personajes3d'
import { traerModelo3d } from './taller3d'
import { textoTrabajo, trabajos, type AvisarProgreso } from './trabajos'
import { buscarSonidosIA, crearSonidoIA, estadoActualIA, oirSonidoIA, textoSonidosDisponibles } from './sonidosia'

/** Lo que se añade a un pedido de imagen o clip «para recortar» (lo mismo que PARA_RECORTAR del kit). */
const PARA_RECORTAR =
  ' Aislado sobre un fondo verde croma liso y uniforme (#00B140), sin degradados, sin sombras ni suelo en el fondo, el sujeto entero dentro del encuadre con un poco de margen, sin texto.'
/** ¿Es un PNG con canal de transparencia? (el tipo de color 4 o 6 de su cabecera) */
function tienePngAlfa(ruta: string): boolean {
  try {
    const b = readFileSync(ruta)
    return b.length > 26 && b.readUInt32BE(0) === 0x89504e47 && (b[25] === 4 || b[25] === 6)
  } catch {
    return false
  }
}

/** ¿Se ve algo (aunque sea tenue) y hay huecos transparentes en un PNG? Se mira su canal alfa en pequeño. */
function tieneContenido(ruta: string): boolean {
  const r = spawnSync(rutaFfmpeg(), ['-v', 'error', '-i', ruta, '-vf', 'alphaextract,scale=96:96', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { windowsHide: true })
  if (r.status !== 0) return true
  const alfa = r.stdout as Buffer
  return alfa.some((a) => a > 8) && alfa.some((a) => a < 250)
}

/** La imagen con las zonas marcadas, para que Nano Banana sepa cuál es cada una. */
function guiaDeZonas(ruta: string, zonas: Zona[], carpeta: string): string {
  const destino = join(carpeta, `guia-${randomBytes(4).toString('hex')}.png`)
  const cajas = zonas
    .map((z, i) => `drawbox=x=iw*${z.x}:y=ih*${z.y}:w=iw*${z.w}:h=ih*${z.h}:color=0x${COLORES_ZONA[i].hex.slice(1)}:t=max(4\\,iw/150)`)
    .join(',')
  const r = spawnSync(rutaFfmpeg(), ['-v', 'error', '-i', ruta, '-vf', cajas, '-frames:v', '1', destino], { windowsHide: true })
  if (r.status !== 0 || !existsSync(destino)) throw new Error('No pude marcar las zonas en la imagen.')
  return destino
}

/** Las fotos de la biblioteca que se mandan a Flow como referencia: sus rutas, o el motivo por el que no se puede. */
function rutasDeReferencias(p: Project, ids: unknown): { rutas: string[] } | { error: string } {
  const lista = Array.isArray(ids) ? ids.map((x) => String(x)).filter(Boolean) : []
  if (lista.length > MAX_REFERENCIAS_IMAGEN) return { error: `Flow admite ${MAX_REFERENCIAS_IMAGEN} referencias como mucho; mandaste ${lista.length}.` }
  const rutas: string[] = []
  for (const id of lista) {
    const m = p.medios?.find((x) => x.id === id)
    if (!m || m.tipo !== 'imagen') return { error: `«${id}» no es una imagen de la biblioteca (ver_proyecto).` }
    if (!existsSync(m.ruta)) return { error: `No encuentro el archivo de «${id}».` }
    rutas.push(m.ruta)
  }
  return { rutas }
}

import { EFECTOS_LISTOS, MOVIMIENTOS_CAMARA, VELOCIDADES_CAMARA, pedidoDeEfecto, promptCamara, type Efecto } from '../shared/efectos'
import { borrarEfectoPropio, firmaDe, guardarEfectoPropio, guardarVista, listarEfectosPropios, vistasHechas } from './efectospropios'
import { analisisGuardado, analizarVideo, type VideoAnalizado } from './analizarvideo'
import { exportarTimeline } from './exportar'
import { medirExportado, textoExportado } from './medirexportado'
import { agregarABiblioteca, buscarGoogle, letraDeBibliotecaParaProyecto, listarBiblioteca, traerGoogle } from './bibliotecaletras'
import { borrarEstiloTexto, buscarEstiloTexto, guardarEstiloTexto, leerEstilosTexto } from './estilostexto'
import { catalogo, guardarCapa, guardarPiezas, prepararRecurso, seleccionar, sugerirRecursos } from './recursos'
import { buscarRecursos, cuadriculaCapas, estiloEnCapas, estilosCapaIncluidos, insertarPiezas } from '../shared/recursos'
import { plantillaDeCapa } from '../shared/timeline'
import { EFECTOS_TEXTO } from '../shared/timeline'
import { separarFlujos } from './audioseparado'
import { crearMiniatura, crearProxy, duracionMedio, ffmpegAsync, probeVideo, rutaFfmpeg } from './ffmpeg'
import { rutaScriptPython } from './transcribir'
import { arreglarVoz, revisarAudio } from './revisaraudio'
import { NOMBRE_PROBLEMA } from '../shared/audio'
import type { PiezaAnimada, ValoresPieza } from '../shared/piezas'
import type { HerramientaMcp, ResultadoHerramienta, SesionMcp } from './mcp'
import type { Proyectos } from './proyectos'

/**
 * Las herramientas MCP de Obsicut (fase 6.2): ver y editar proyectos desde un agente de fuera.
 * Lo que el agente cambia queda en la timeline, editable a mano y con Ctrl+Z en el editor.
 * Lo que gasta créditos (voz nueva, Flow) no está aquí todavía (6.3, con confirmación).
 */

export interface ContextoMcp {
  proyectos: Proyectos
  /** Cuánto le queda a cada agente y servicio con cuota (lo que ya se sabe, sin gastar). */
  uso?: () => Promise<EstadoUso>
  /** El usuario dejó que los agentes corran scripts en su Blender (Ajustes). Sin esto, no. */
  blenderPermitido?: () => Promise<boolean>
  listarCreaciones: () => Creacion[]
  ingerir: (ruta: string) => Promise<{ project: Project }>
  agregarRutas: (id: string, rutas: string[]) => Promise<{ project: Project; agregados: string[]; fallos: string[] }>
  transcribir: (id: string) => Promise<TranscripcionResultado>
  exportar: (id: string, timeline: Timeline, opciones: OpcionesExport, avisar?: AvisarProgreso) => Promise<RenderResultado>
  /** Copia un efecto de sonido incluido al proyecto. */
  copiarSonido: (id: string, sonido: string) => Promise<{ archivo: string; duracion: number; nombre: string } | null>
  /** El proyecto cambió por fuera: la interfaz lo recoge (si está abierto, como un paso de deshacer). */
  avisarCambio: (proyecto: Project, quien: string, conTimeline?: boolean) => void
  /** Dónde está el usuario en el editor de ese proyecto (el cabezal y lo elegido), si lo tiene abierto. */
  donde?: (id: string) => string | undefined
  /** Trae la ventana de Obsicut al frente con el proyecto abierto en el editor. */
  abrirEnApp: (id: string) => void
  /** Dibuja un gráfico editable a un PNG de la biblioteca: su medio y el ancho de capa a su tamaño de diseño. */
  dibujarGrafico?: (id: string, grafico: Grafico, letras?: LetraTL[]) => Promise<{ project: Project; medio: string; ancho: number; grafico: Grafico }>
  /** Un estilo de la biblioteca de estilos de gráfico, con la marca y las imágenes del proyecto (op "anadir_grafico" con "estilo"). */
  estiloGrafico?: (id: string, letras?: LetraTL[]) => Parameters<typeof prepararGraficos>[4]
  /** Las herramientas de un clip que corren en el equipo: congelar un cuadro, estabilizar, seguir una zona y cargar un LUT. */
  clip?: {
    /** El cuadro de un video en un segundo de su fuente, como imagen de la biblioteca. */
    congelar: (id: string, fuente: string, segundo: number) => Promise<{ project: Project; medio: string }>
    /** El tramo de un video estabilizado, como video nuevo de la biblioteca (`desde`: dónde empieza dentro del original). */
    estabilizar: (id: string, fuente: string, desde: number, hasta: number) => Promise<{ project: Project; medio: string; desde: number }>
    /** Sigue una zona por el tramo: su centro en cada momento (y qué parte del tramo la perdió, de 0 a 1). */
    seguirZona: (id: string, fuente: string, pedido: { desde: number; hasta: number; en: number; x: number; y: number; ancho: number; alto: number }) => Promise<{ recorrido: { f: number; x: number; y: number }[]; perdido: number }>
    /** Sigue una superficie plana por el tramo: sus cuatro esquinas en cada momento (y qué parte del tramo la perdió). */
    pegarSuperficie?: (id: string, fuente: string, pedido: { desde: number; hasta: number; en: number; esquinas: [number, number][] }) => Promise<{ recorrido: { f: number; c: [number, number][] }[]; perdido: number }>
    /** Copia un LUT .cube al proyecto. */
    cargarLut: (id: string, ruta: string) => { ok: true; lut: { archivo: string; nombre: string; intensidad: number } } | { ok: false; error: string }
  }
  /** Quita el fondo liso de una imagen de la biblioteca y la agrega como medio nuevo. */
  quitarFondo: (id: string, medio: string) => Promise<{ project: Project; medio: string }>
  /** Las piezas animadas (HyperFrames) y animar una con sus datos: devuelve su medio para ponerla como capa. */
  /** Separa del fondo a la persona de un clip (tal como se ve): el medio del recorte y lo que dura. */
  /** Las palabras de cada audio de voz con su segundo (se escucha la primera vez). */
  palabrasDeVoces?: (id: string, archivos: string[]) => Promise<Record<string, PalabraVoz[]>>
  persona?: (id: string, tl: Timeline, clip: string) => Promise<{ medio: string; duracion: number }>
  /** Recorta un objeto de un clip (rotoscopia por clic): el medio del recorte y lo que dura. */
  recortarObjeto?: (id: string, tl: Timeline, clip: string, zona: { x: number; y: number; ancho: number; alto: number }) => Promise<{ medio: string; duracion: number }>
  /** Cambia el cielo de un clip (tal como se ve): el medio del clip con el cielo nuevo y lo que dura. */
  cambiarCielo?: (id: string, tl: Timeline, clip: string, cielo: string) => Promise<{ medio: string; duracion: number }>
  /** Borra un objeto de un clip (tal como se ve): el medio del clip sin él y lo que dura. */
  borrarObjeto?: (id: string, tl: Timeline, clip: string, zona: { x: number; y: number; ancho: number; alto: number }, hasta?: { x: number; y: number; ancho: number; alto: number }) => Promise<{ medio: string; duracion: number }>
  /** Si los subtítulos animados quedaron atrás, los vuelve a animar (y guarda la timeline al día). */
  subtitulos?: (id: string, tl: Timeline, avisar?: AvisarProgreso) => Promise<Timeline>
  piezas?: {
    listar: () => PiezaAnimada[]
    animar: (id: string, pieza: string, valores: ValoresPieza, duracion: number) => Promise<{ project: Project; medio: string; duracion: number }>
  }
  /** Animaciones y gráficos libres: el agente escribe la pieza (HTML/CSS/SVG/GSAP) y Obsicut la dibuja y se la muestra. */
  taller?: {
    guia: () => string
    crear: (id: string, entrada: { id?: string; html: string; ficha: unknown }) => Promise<{ id: string; nombre: string; hoja: Buffer }>
  }
  /** Anima una imagen de la biblioteca (respirar, balanceo, ondear, flotar, humo): la animación como medio nuevo. */
  animarImagen: (id: string, medio: string, tipo: string) => Promise<{ project: Project; medio: string; escala: number; avisos?: string[] }>
  // ===== Crear por MCP (6.3) =====
  creaciones: {
    nueva: (p: PeticionCreacion) => Promise<Creacion>
    get: (id: string) => Creacion | null
    carpeta: (id: string) => string
    /** Guarda la creación (para recordar el gasto que el usuario ya aceptó). */
    guardar?: (c: Creacion) => void
  }
  /** Si el agente de la creación está trabajando: desde cuándo y su último aviso. */
  trabajando: (id: string) => { desde: number; pct?: number; texto?: string } | null
  /** Un turno de la charla del plan (con «Hazlo directo», sigue con el video). Empieza y vuelve ya. */
  charlar: (id: string, texto?: string) => void
  /** «Hazlo» (o un cambio sobre lo hecho). Empieza y vuelve ya. */
  hacer: (id: string, texto?: string) => void
  /** Sigue una creación en pausa por el límite de uso. */
  seguir: (id: string) => void
  parar: (id: string) => boolean
  /** El proyecto del editor de una creación con video. */
  alEditor: (id: string) => Promise<Project>
  abrirCreacionEnApp: (id: string) => void
  voz: {
    conectada: () => Promise<boolean>
    porDefecto: () => Promise<string>
    generar: (texto: string, voz: string, salida: string) => Promise<void>
    carpetaMuestras: string
    duracion: (ruta: string) => Promise<number>
    /** Genera el audio de las operaciones de voz (les pone `audio`); devuelve lo que falló. */
    delChat: (id: string, tl: Timeline, ops: OperacionTL[]) => Promise<string[]>
  }
  flow: {
    conectado: () => boolean
    derechos: () => boolean
    generar: (pedido: PedidoFlow, carpeta: string) => Promise<ResultadoFlow>
    /** Muse (Meta) conectado: sus modelos se piden por el mismo `generar`. */
    muse?: () => boolean
    /** Lo que Flow empezó y se cortó (se cerró el navegador o la app), de una carpeta. */
    pendientes?: (carpeta: string) => { id: string; tipo: 'imagen' | 'video'; prompt: string; desde: number }[]
    recuperar?: (id: string) => Promise<ResultadoFlow>
  }
}

export const INSTRUCCIONES_MCP = `Obsicut es un editor de video de escritorio que está abierto en el equipo del usuario.
Con estas herramientas ves y editas sus proyectos: lo que cambias aparece al momento en su editor,
y el usuario lo puede retocar a mano o deshacerlo con Ctrl+Z. Empieza con listar_proyectos y
ver_proyecto; usa ver_cuadro para mirar cómo queda un momento antes y después de cambiarlo.
Para editar con editar_timeline, lee antes los temas que vas a usar con ayuda_operaciones (una vez; sin leerlos no cambia nada).
Con ver_proyecto pide solo la parte que necesitas volver a mirar («secciones»). Para retoques puntuales comprueba con ver_cuadro solo los instantes afectados. Para entregar o cambiar el montaje global usa revisar_video y corrige los fallos. Si Obsicut no trae lo que hace falta (una animación o un gráfico propio), créalo con crear_animacion.
Textos bonitos: 55 letras libres incluidas (buscar_letra), cualquier letra libre de Google Fonts con traer_letra (queda en su biblioteca) y plantillas de estilo completo con plantilla_texto.
Lo que el usuario pida manda siempre sobre cualquier consejo de estilo (ayuda_operaciones, tema «estilo»).
Mantén el audio editable. Usa poner_audio por archivo (voz, musica o sonido) y editar_timeline para mover cada pieza. Nunca importes una mezcla como sustituto de los originales. Si partes de un MP4 ya mezclado, pide las pistas originales. Exportar escribe un MP4 (o solo el audio) en su carpeta de Videos, con las opciones del panel de exportar. Habla con el usuario en español.
Para planear un montaje nuevo o si pide «edítalo como este video», usa analizar_video: separa
el video en tomas y dice cómo es cada una (cámara, encuadre, origen, fallos, ritmo de la música).

Para un video nuevo hecho por el agente de Obsicut: crear_video, luego ver_creacion hasta que deje de
trabajar (tarda minutos; espera entre consultas), contesta lo que pregunte con hablar_con_agente y,
cuando el plan esté bien, hacer_video. Al terminar, pasar_al_editor da el proyecto para retocarlo.
Lo que gasta créditos o cuota (voz nueva, clips de Flow) devuelve primero cuánto cuesta y un código:
díselo al usuario con el costo y, solo si acepta, repite la llamada con ese "confirmacion".
Los clips y videos de Flow (generar_con_flow con video, animar_con_camara, editar_video_con_flow) tardan minutos:
vuelven enseguida con un número de trabajo; consulta ver_trabajo (con "esperar") hasta que diga listo y te dé
el id. No los pidas otra vez (gastaría de nuevo) ni cierres Obsicut; si se cortó, recuperar_de_flow (sin preguntar).`

/** La entrega pendiente sólo pasa a ser editable cuando el usuario la acepta. */
function timelineDe(p: Project): Timeline {
  const base = p.timeline ?? timelineInicial(p.source.duration)
  return normalizarTimeline(base, p.source.duration, duracionesDeMedios(p.medios))
}

function nombresDe(p: Project): Record<string, string> {
  return Object.fromEntries((p.medios ?? []).map((m) => [m.id, `${m.tipo === 'imagen' ? 'imagen' : 'video'} «${m.nombre}»`]))
}

/**
 * Una copia más liviana de una imagen (hasta `ancho` px de ancho, JPG 85 %) al lado de la original, para mandarla al agente.
 * Si ya es chica o no se puede achicar, la misma. Se guarda: la próxima vez no se rehace.
 */
function imagenLiviana(ruta: string, ancho: number): string {
  try {
    if (statSync(ruta).size < 180_000) return ruta
    const chica = ruta.replace(/\.jpe?g$/i, `.${ancho}.jpg`)
    if (chica === ruta) return ruta
    if (!existsSync(chica) || statSync(chica).mtimeMs < statSync(ruta).mtimeMs) {
      spawnSync(rutaFfmpeg(), ['-v', 'error', '-y', '-i', ruta, '-vf', `scale='min(${ancho},iw)':-2`, '-q:v', '4', chica])
    }
    return existsSync(chica) && statSync(chica).size < statSync(ruta).size ? chica : ruta
  } catch {
    return ruta
  }
}

/** ¿Tiene subtítulos animados que van atrás de lo que dice el editor? */
const subtitulosPorDibujar = (tl: Timeline, p: Project): boolean =>
  Boolean(tl.subtitulosHF) && !subtitulosAlDia(tl, p.brand) && frasesSubtitulos(tl).frases.length > 0

const ok = (texto: string): ResultadoHerramienta => ({ texto })
/** Lo que se le pide a Flow tarda minutos y hay agentes que cortan la llamada antes: un video va de fondo (vuelve
 * enseguida con el número de trabajo, `ver_trabajo` dice cómo va y qué dejó). `segundo_plano: false` lo espera. */
const segundoPlanoArg = { type: 'boolean', description: 'De fondo (ver_trabajo). Con video, por defecto sí.' }
const SI_SE_CORTA_FLOW = 'Si Flow ya lo había empezado, tráelo con recuperar_de_flow sin preguntarle al usuario. No lo pidas otra vez: gastaría de nuevo.'
async function quizaDeFondo(fondo: boolean, proyecto: string, nombre: string, hacer: () => Promise<ResultadoHerramienta>): Promise<ResultadoHerramienta> {
  if (!fondo) return hacer()
  const t = trabajos.empezar(proyecto, nombre, async () => {
    const r = await hacer()
    if (r.error) throw new Error(r.texto)
    return r.texto
  }, { siSeCorta: SI_SE_CORTA_FLOW })
  return ok(`Pedido a Google Flow: sigue de fondo (trabajo ${t.id}) y tarda unos minutos; el resultado queda en la biblioteca del proyecto. ` +
    `Mira cómo va con ver_trabajo ("trabajo": "${t.id}", "esperar": 50) hasta que diga listo o fallo. No lo pidas otra vez (gastaría de nuevo) ni cierres Obsicut ni su Chrome mientras tanto.`)
}
const fallo = (texto: string): ResultadoHerramienta => ({ texto, error: true })

/** El uso de cada cosa con cuota, en texto para un agente. */
export function textoUso(e: EstadoUso): string {
  const fecha = (ms: number) => new Date(ms).toLocaleString('es', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const nivel = { ok: 'bien', alto: 'queda poco', agotado: 'AGOTADO', 'sin-datos': 'sin datos' } as const
  if (!e.servicios.length) return 'No hay agentes ni servicios con cuota conectados.'
  return e.servicios
    .map((s) => {
      const ventanas = s.ventanas.map((v) => `${v.nombre}: ${Math.round(v.usado * 100)} % usado${v.renueva ? ` (se renueva ${fecha(v.renueva)})` : ''}`)
      const partes = [
        ...ventanas,
        ...(s.agotadoHasta ? [`sin cuota hasta ${fecha(s.agotadoHasta)}`] : []),
        ...(s.nota ? [s.nota] : []),
        ...(s.leido ? [`leído ${fecha(s.leido)}`] : [])
      ]
      return `- ${s.nombre}${s.cuenta ? ` (cuenta ${s.cuenta})` : ''} [${nivel[s.nivel]}]: ${partes.join(' · ') || 'sin datos'}`
    })
    .join('\n')
}
const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/** El motivo de un fallo en una línea: sin códigos de color ni el registro técnico de la herramienta que falló. */
const motivoCorto = (e: unknown): string =>
  String(e instanceof Error ? e.message : e)
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b\[[0-9;]*m/g, '')
    .split('\n')[0]
    .trim()
    .slice(0, 160)

/** Deja el archivo que bajó Flow con el nombre de la capa o la toma (se mueve, no se copia: cada imagen queda una vez). */
const ponerNombre = (origen: string, destino: string): void => {
  try {
    renameSync(origen, destino)
  } catch {
    copyFileSync(origen, destino)
    rmSync(origen, { force: true })
  }
}

/**
 * `interna`: las pide la propia ventana de Obsicut (el usuario ya vio el costo y apretó el botón), no un agente de fuera:
 * no hace falta el código de confirmación. El servidor MCP nunca la usa.
 */
/** Se crea para cada clave temporal. Nunca reutiliza los permisos del mensaje anterior. */
export function herramientasDelTurno(herramientas: HerramientaMcp[], opciones: AjustesCreacion): HerramientaMcp[] {
  const imagen = opciones.flow?.imagenes === true
  const video = opciones.flow?.videos === true
  const voz = Boolean(opciones.vozElegida)
  const omitir = new Set<string>()
  if (!voz) omitir.add('probar_voz').add('ver_voces')
  if (!imagen) omitir.add('editar_imagen_con_flow').add('separar_en_capas').add('tomas_cinematograficas')
  if (!video) omitir.add('editar_video_con_flow').add('animar_con_camara').add('ver_efectos')
  if (!imagen && !video) omitir.add('generar_con_flow').add('recuperar_de_flow')
  return herramientas.filter(h => !omitir.has(h.nombre)).map(h => {
    if (h.nombre === 'editar_timeline' && !voz) {
      return { ...h, correr: async (args, sesion, avisar) => {
        if (validarOperaciones(args.operaciones).some(usaVozNueva)) return fallo('La generación de voz está desactivada en este chat. No apliqué el lote.')
        return h.correr(args, sesion, avisar)
      } }
    }
    if (h.nombre === 'generar_con_flow' && imagen !== video) {
      const tipo = imagen ? 'imagen' : 'video'
      const propiedades = h.esquema.properties as Record<string, unknown>
      return { ...h, esquema: { ...h.esquema, properties: { ...propiedades, tipo: { type: 'string', enum: [tipo] } } },
        correr: async (args, sesion, avisar) => args.tipo === tipo ? h.correr(args, sesion, avisar) : fallo(`Sólo está habilitada la generación de ${tipo} en este turno.`) }
    }
    return h
  })
}

export function herramientasRecorte(ctx: ContextoMcp, opciones: { interna?: boolean; proyecto?: string } = {}): HerramientaMcp[] {
  /** Busca un proyecto por id o por nombre (sin distinguir mayúsculas). */
  const buscar = (dado: unknown): Project => {
    const q = texto(dado)
    if (!q) throw new Error('Falta «proyecto» (su id o su nombre; míralos con listar_proyectos).')
    if (opciones.proyecto && q !== opciones.proyecto) throw new Error('Este turno sólo puede editar el proyecto abierto.')
    const porId = /^[\w-]+$/.test(q) ? ctx.proyectos.abrir(q) : null
    if (porId) return porId
    if (opciones.proyecto) throw new Error('El proyecto del turno ya no está disponible.')
    const lista = ctx.proyectos.list()
    const igual = lista.filter((p) => p.name.toLowerCase() === q.toLowerCase())
    const parecidos = igual.length ? igual : lista.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()))
    if (parecidos.length === 1) return ctx.proyectos.abrir(parecidos[0].id)!
    if (parecidos.length > 1) throw new Error(`Hay ${parecidos.length} proyectos que se llaman así: ${parecidos.map((p) => `${p.name} (${p.id})`).join(', ')}. Usa su id.`)
    throw new Error(`No hay ningún proyecto «${q}». Míralos con listar_proyectos.`)
  }

  /** Con qué voz se narró cada proyecto: así una serie o una marca sigue con la misma sin buscarla. */
  const vocesDeProyectos = (): string[] => {
    const usos = new Map<string, string[]>()
    for (const p of ctx.proyectos.list().slice(0, 80)) {
      const cuenta = new Map<string, number>()
      for (const v of timelineDe(p).voces ?? []) if (v.voz) cuenta.set(v.voz, (cuenta.get(v.voz) ?? 0) + 1)
      const voz = [...cuenta].sort((a, b) => b[1] - a[1])[0]?.[0]
      if (voz) usos.set(voz, [...(usos.get(voz) ?? []), p.name])
    }
    if (!usos.size) return []
    return ['Ya usadas en tus proyectos (la de una serie o marca, sigue con ella):', ...[...usos].map(([v, ps]) => `- ${v}: ${ps.slice(0, 8).map((n) => `«${n}»`).join(', ')}${ps.length > 8 ? ` y ${ps.length - 8} más` : ''}`)]
  }

  const vistas = new WeakMap<SesionMcp, Map<string, number>>()
  const recordar = (sesion: SesionMcp, p: Project) => {
    const mapa = vistas.get(sesion) ?? new Map<string, number>()
    mapa.set(p.id, p.revisionEdicion ?? 0)
    vistas.set(sesion, mapa)
  }
  const comprobar = (sesion: SesionMcp, p: Project) => {
    const revision = vistas.get(sesion)?.get(p.id)
    if (revision !== undefined && revision !== (p.revisionEdicion ?? 0)) {
      throw new Error('Cambió la edición. Usa ver_proyecto para revisar los cambios antes de volver a editar.')
    }
  }
  const guardarEdicion = (actual: Project, p: Project, sesion: SesionMcp) => {
    comprobar(sesion, p)
    // Si los subtítulos animados terminaron de dibujarse mientras tanto, este cambio no los deja atrás otra vez.
    const tl = actual.timeline
    const enDisco = ctx.proyectos.get(p.id)?.timeline?.subtitulosHF
    if (tl?.subtitulosHF && enDisco && !subtitulosAlDia(tl, p.brand) && subtitulosAlDia({ ...tl, subtitulosHF: enDisco }, p.brand)) {
      actual.timeline = { ...tl, subtitulosHF: enDisco }
    }
    ctx.proyectos.guardarCambioAgente(actual, p)
    recordar(sesion, actual)
    ctx.avisarCambio(actual, sesion.cliente, true)
  }

  const proyectoArg = { type: 'string', description: 'ID o nombre.' }
  /** Las escenas 3D que se están haciendo (su carpeta): de una en una. */
  const enEscena = new Set<string>()
  /** Los datos de un audio en poner_audio (uno suelto o cada uno de "piezas"). */
  const AUDIO_ARGS = {
    tipo: { type: 'string', enum: ['musica', 'voz', 'sonido'], description: 'musica: la base; voz: narración; sonido: efectos, ambientes y otras pistas.' },
    ruta: { type: 'string', description: 'Ruta completa del audio.' },
    sonido: { type: 'string', description: 'En vez de ruta: id de la biblioteca (buscar_sonidos).' },
    pista: { type: 'string', description: 'En vez de ruta: música de la biblioteca.' },
    inicio: { type: 'number', description: 'Segundo donde empieza (0).' },
    volumen: { type: 'number', description: `Música 0–1 (${VOLUMEN_MUSICA}). Voz y sonido 0–1.5 (1 y ${VOLUMEN_SONIDO}).` },
    texto: { type: 'string', description: 'Voz: lo que dice.' },
    limpiar: { type: 'boolean', description: 'Voz: sin ruido y nivelada (true).' },
    ducking: { type: 'boolean', description: 'Música: baja sola con voz (true).' },
    reemplazar: { type: 'boolean', description: 'Música: cambia la que hay, con permiso del usuario.' },
    desde: { type: 'number', description: 'Sonido: segundo del archivo donde empieza.' },
    duracion: { type: 'number', description: 'Sonido: segundos que suena.' },
    repetir: { type: 'boolean', description: 'Sonido: se repite hasta llenar "duracion".' },
    entra: { type: 'number', description: 'Sonido: segundos que tarda en subir (0–5).' },
    sale: { type: 'number', description: 'Sonido: segundos que tarda en apagarse (0–5).' }
  }
  /**
   * Los subtítulos animados se vuelven a dibujar solos cuando el agente para de editar: esperar el render en cada cambio
   * hacía que una corrección de un segundo tardara minutos.
   */
  const animarDeFondo = (id: string) => {
    if (!ctx.subtitulos) return
    trabajos.subtitulos(id, async (aviso) => {
      const p = ctx.proyectos.abrir(id)
      if (p?.timeline) await ctx.subtitulos!(id, timelineDe(p), aviso)
    })
  }

  /**
   * Los temas del manual de editar_timeline que cada agente ya leyó. Se recuerdan por cliente durante una hora (un agente que
   * retoma su conversación abre otra sesión MCP: no hace falta que vuelva a leer lo que ya leyó).
   */
  const leidos = new Map<string, Map<string, number>>()
  const HORA = 60 * 60_000
  const temasLeidos = (sesion: SesionMcp): Map<string, number> => {
    let m = leidos.get(sesion.cliente)
    if (!m) leidos.set(sesion.cliente, (m = new Map()))
    for (const [t, cuando] of m) if (Date.now() - cuando > HORA) m.delete(t)
    return m
  }
  const marcarLeidos = (sesion: SesionMcp, temas: string[]): void => {
    const m = temasLeidos(sesion)
    for (const t of temas) m.set(t, Date.now())
  }
  /** Los temas que necesitan las operaciones que mandó y todavía no leyó (las desconocidas las rechaza la validación). */
  const temasSinLeer = (sesion: SesionMcp, operaciones: unknown): string[] => {
    if (opciones.interna || !Array.isArray(operaciones)) return []
    const leidosYa = temasLeidos(sesion)
    const faltan = new Set<string>()
    for (const o of operaciones) {
      const tema = o && typeof o === 'object' ? temaDeOp(String((o as { op?: unknown }).op ?? '')) : undefined
      if (tema && !leidosYa.has(tema)) faltan.add(tema)
    }
    return [...faltan]
  }

  /**
   * Lo que gasta créditos o cuota pide permiso: la primera llamada devuelve el costo y un código;
   * solo la segunda, con el mismo pedido y ese código, lo hace. Así el agente tiene que preguntar.
   */
  const pendientes = new Map<string, { clave: string; expira: number }>()
  const confirmado = (clave: string, args: Record<string, unknown>): boolean => {
    if (opciones.interna) return true
    const codigo = texto(args.confirmacion).toUpperCase()
    const p = codigo ? pendientes.get(codigo) : undefined
    if (!p || p.clave !== clave || p.expira < Date.now()) return false
    pendientes.delete(codigo)
    return true
  }
  const pedirPermiso = (clave: string, gasto: string): ResultadoHerramienta => {
    for (const [k, v] of pendientes) if (v.expira < Date.now()) pendientes.delete(k)
    const codigo = randomBytes(3).toString('hex').toUpperCase()
    pendientes.set(codigo, { clave, expira: Date.now() + 30 * 60_000 })
    return ok(
      `Esto gasta: ${gasto}\nTodavía no hice nada. Pregúntale al usuario si está de acuerdo (dile el costo). ` +
        `Si dice que sí, vuelve a llamar a esta herramienta con lo mismo y "confirmacion": "${codigo}" (vale 30 minutos).`
    )
  }
  /** Las creaciones cuyo gasto (voz, clips) el usuario ya aceptó mientras la app sigue abierta. */
  const autorizadas = new Set<string>()
  const gastoDeCreacion = (c: Pick<Creacion, 'vozElegida' | 'flow' | 'duracion'>): string => {
    const partes: string[] = []
    if (c.vozElegida) partes.push(`la narración con la voz ${c.vozElegida} de Gemini (usa la cuota de tu cuenta de voz)`)
    if (c.flow?.videos) {
      const modelo = c.flow.modeloVideo ?? modelosVideoVigentes()[0]
      const costo = COSTO_CLIP[modelo] ?? 20
      // El mismo tope que aplica Obsicut al hacer el video (los clips del plan, hasta este máximo); un video largo se
      // hace por capítulos y cada uno puede pedir sus clips, así que sube con la duración.
      const tope = maxClipsDe(c.duracion)
      if (esMuse(modelo)) partes.push(`hasta ${tope} clips de ${modelo} (gastan el cupo de su plan de Muse; el plan dirá cuántos)`)
      else partes.push(`hasta ${tope} clips de ${modelo} en Google Flow (${costo} créditos cada uno, hasta ${costo * tope}; el plan dirá cuántos)`)
    }
    // Un video largo gasta sobre todo el uso del plan del agente (un turno por capítulo), aunque no use Flow ni voz.
    if (esLargo(c.duracion)) {
      const n = capitulosDe(c.duracion)
      partes.push(`un video largo de ${Math.round(c.duracion / 60)} min: ${n} capítulos, uno tras otro (estimado, sin medir: de 10 a 30 min de trabajo del agente por capítulo, o sea de ${Math.round((n * 10) / 60)} a ${Math.round((n * 30) / 60)} h) con mucho uso del plan de tu agente; se junta solo al final`)
    }
    return partes.join(' y ')
  }
  const buscarCreacion = (dado: unknown): Creacion => {
    const q = texto(dado)
    if (!q) throw new Error('Falta «creacion» (su id; míralo con listar_proyectos).')
    const porId = /^[\w-]+$/.test(q) ? ctx.creaciones.get(q) : null
    if (porId) return porId
    const parecidos = ctx.listarCreaciones().filter((c) => c.nombre.toLowerCase().includes(q.toLowerCase()))
    if (parecidos.length === 1) return parecidos[0]
    if (parecidos.length > 1) throw new Error(`Hay ${parecidos.length} creaciones que se llaman así: ${parecidos.map((c) => `${c.nombre} (${c.id})`).join(', ')}. Usa su id.`)
    throw new Error(`No hay ninguna creación «${q}». Míralas con listar_proyectos.`)
  }
  const creacionArg = { type: 'string', description: 'El id de la creación (sale en listar_proyectos y al crearla).' }
  const confirmacionArg = { type: 'string', description: 'El código que te dio la primera llamada, solo si el usuario aceptó el gasto.' }
  /** Cómo va una creación, en texto: la conversación reciente, el plan y si sigue trabajando. */
  const describirCreacion = (c: Creacion, mensajes = 8): string => {
    const t = ctx.trabajando(c.id)
    const flow = c.flow ? [c.flow.imagenes ? 'imágenes' : '', c.flow.videos ? `clips (${c.flow.modeloVideo ?? modelosVideoVigentes()[0]})` : ''].filter(Boolean).join(' y ') : 'no'
    const lineas = [
      `Creación «${c.nombre}» (id ${c.id}) · ${c.formato} · fase ${c.fase}${c.version ? ` · versión ${c.version}` : ''}.`,
      `Voz: ${c.vozElegida ?? 'sin narración'}. Flow: ${flow}. ${c.directo ? 'Hazlo directo.' : 'Pregúntame antes.'}`
    ]
    if (t) {
      const min = Math.max(0, Math.round((Date.now() - t.desde) / 60_000))
      lineas.push(`TRABAJANDO desde hace ${min} min${t.texto ? `: ${t.texto}` : ''}${typeof t.pct === 'number' ? ` (${Math.round(t.pct * 100)} %)` : ''}. Vuelve a mirar en un par de minutos.`)
    } else if (c.agente?.pausa) {
      lineas.push(`EN PAUSA: se acabó el uso del plan del agente${c.agente.pausa.reanudar ? `; sigue solo el ${new Date(c.agente.pausa.reanudar).toLocaleString('es')}` : ''}. Con hacer_video y "seguir": true continúa ya.`)
    } else {
      lineas.push('Esperando al usuario.')
    }
    const plan = c.agente?.plan
    if (plan?.pasos.length) {
      lineas.push('', `Plan: ${plan.entendi}`)
      plan.pasos.forEach((p, i) => lineas.push(`  ${i < (c.agente?.paso ?? 0) ? '[x]' : '[ ]'} ${i + 1}. ${p}`))
      if (plan.preguntas.length && c.fase === 'plan') lineas.push(`  Preguntas: ${plan.preguntas.join(' ')}`)
    }
    const recientes = c.mensajes.slice(-mensajes)
    if (recientes.length) {
      lineas.push('', `Conversación (últimos ${recientes.length} de ${c.mensajes.length}):`)
      for (const m of recientes) {
        lineas.push(`- ${m.rol === 'usuario' ? 'Usuario' : 'Agente'}${m.error ? ' (error)' : ''}: ${m.texto.slice(0, 1500)}`)
        if (m.propuestas?.length) lineas.push(`  Opciones que propone: ${m.propuestas.map((x) => `«${x}»`).join(', ')}`)
        if (m.medios?.length) lineas.push(`  Generó: ${m.medios.map((x) => join(ctx.creaciones.carpeta(c.id), x)).join(', ')}`)
      }
    }
    if (c.salida) {
      lineas.push('', `Video: ${c.copia ?? join(ctx.creaciones.carpeta(c.id), c.salida)}${c.proyectoEditor ? ` · proyecto del editor ${c.proyectoEditor}` : ' · aún sin proyecto del editor (pasar_al_editor)'}.`)
    }
    return lineas.join('\n')
  }

  /** Los efectos que hay: los listos y los que el usuario creó. */
  const todosLosEfectos = (): Efecto[] => [...EFECTOS_LISTOS, ...listarEfectosPropios().map(({ id, nombre, categoria, descripcion, cambio, conservar }) => ({ id, nombre, categoria, descripcion, cambio, conservar }))]

  const herramientas: HerramientaMcp[] = [
    {
      nombre: 'listar_proyectos',
      descripcion: 'Los proyectos del editor (id, nombre, duración, si está transcrito, último MP4) y las creaciones del agente de Obsicut.',
      esquema: { type: 'object', properties: {} },
      soloLee: true,
      correr: async () => {
        const lineas = ['Proyectos (el más reciente primero):']
        for (const p of ctx.proyectos.list().slice(0, 60)) {
          const tl = timelineDe(p)
          lineas.push(
            `- ${p.name} · id ${p.id} · ${duracionTimeline(tl).toFixed(1)} s en la timeline · ${p.medios?.length ?? 0} medios · ` +
              `${p.transcription === 'lista' ? 'transcrito' : 'sin transcribir'}${p.timelineSalida ? ` · último MP4: ${p.timelineSalida}` : ''}`
          )
        }
        const creaciones = ctx.listarCreaciones().slice(0, 30)
        if (creaciones.length) {
          lineas.push('', 'Creaciones del agente de Obsicut (míralas con ver_creacion; para retocarlas a mano, pasar_al_editor da su proyecto):')
          for (const c of creaciones) {
            lineas.push(`- ${c.nombre} · id ${c.id} · ${ctx.trabajando(c.id) ? 'trabajando' : c.fase}${c.salida ? ' · con video' : ''}${c.proyectoEditor ? ` · proyecto ${c.proyectoEditor}` : ''}`)
          }
        }
        return ok(lineas.join('\n'))
      }
    },
    {
      nombre: 'ver_uso',
      descripcion:
        'Cuánto le queda a cada agente (Claude Code, Codex…) de su plan, a la voz de Google por hoy y a los créditos de Flow, ' +
        'con cuándo se renueva cada uno. Míralo antes de pedir un video largo o voz nueva.',
      esquema: { type: 'object', properties: {} },
      soloLee: true,
      correr: async () => {
        if (!ctx.uso) return fallo('Esta versión de Obsicut no lee el uso.')
        return ok(textoUso(await ctx.uso()))
      }
    },
    {
      nombre: 'ver_proyecto',
      descripcion:
        'Todo lo que tiene un proyecto: sus pistas (clips, rótulos, capas encima, narración, sonidos, música) con sus tiempos, ' +
        'los medios de su biblioteca con su id y lo que se dice en el video (si está transcrito).',
      esquema: {
        type: 'object',
        properties: {
          proyecto: proyectoArg,
          secciones: {
            type: 'array',
            items: { type: 'string', enum: SECCIONES_TIMELINE },
            description:
              'Solo esas partes (clips, textos, capas, sonido, medios, voz). Sin ella, todo. Para volver a mirar lo que cambiaste, pide solo esa parte (así no relees la transcripción); ' +
              'con «capas» ves el diseño completo de los gráficos.'
          }
        },
        required: ['proyecto']
      },
      soloLee: true,
      correr: async (args, sesion) => {
        const p = buscar(args.proyecto)
        recordar(sesion, p)
        const tl = timelineDe(p)
        const secciones = Array.isArray(args.secciones) ? (args.secciones.filter((x) => SECCIONES_TIMELINE.includes(x as SeccionTimeline)) as SeccionTimeline[]) : []
        const cabeza = [
          `Proyecto «${p.name}» (id ${p.id}). Video principal: ${p.source.name}, ${p.source.width}×${p.source.height}.`,
          `Edición vigente, revisión ${p.revisionEdicion ?? 0}.`,
          ...(p.timelinePendiente ? ['Hay una entrega por revisar. Editas la versión vigente.'] : []),
          ...(p.avisoEntrega ? [p.avisoEntrega] : []),
        ]
        const detalles = secciones.length ? [] : [
          p.medios?.length ? `Biblioteca: ${p.medios.map((m) => `${m.id} = ${m.tipo} «${m.nombre}»${m.tipo === 'video' ? ` (${m.duracion.toFixed(1)} s)` : ''}`).join('; ')}.` : 'Biblioteca: solo el video principal.',
          p.timelineSalida ? `Último MP4 exportado: ${p.timelineSalida}` : 'Aún no se ha exportado.',
          ...(ctx.donde?.(p.id) ? [`Dónde está el usuario en el editor ahora: ${ctx.donde(p.id)}. Si dice «esto», «aquí» o «este clip», es eso.`] : []),
        ]
        // La primera vista va completa pero sin el JSON entero de cada gráfico; con «secciones» solo lo pedido (y «capas» completo).
        const cuerpo = describirTimelineParaAgente(tl, p.transcript, p.source.duration, 40_000, nombresDe(p), {
          compacto: !secciones.includes('capas'),
          ...(secciones.length ? { secciones } : {})
        })
        return ok([...cabeza, ...detalles, cuerpo].join('\n'))
      }
    },
    {
      nombre: 'ver_cuadro',
      descripcion:
        'Comprueba un retoque en un fotograma de la exportación con capas, rótulos y color.',
      esquema: {
        type: 'object',
        properties: { proyecto: proyectoArg, segundo: { type: 'number', description: 'Segundo de la timeline.' } },
        required: ['proyecto', 'segundo']
      },
      soloLee: true,
      correr: async (args) => {
        const p = buscar(args.proyecto)
        const tl = timelineDe(p)
        const total = duracionTimeline(tl)
        const t = typeof args.segundo === 'number' ? Math.max(0, Math.min(args.segundo, total)) : 0
        // Al final no queda tramo que exportar desde ese segundo: se sacan los últimos cuadros y se mira el último.
        const alFinal = t > total - 0.12
        const tmp = mkdtempSync(join(tmpdir(), 'recorte-cuadro-'))
        try {
          // Si los subtítulos animados van atrás y en este segundo hay uno, se ve como texto simple: se dice, para que no lo corrija.
          const atras = subtitulosPorDibujar(tl, p) && tl.textos.some((x) => x.subtitulo && !x.oculto && t >= x.inicio - 0.05 && t <= x.inicio + x.duracion)
          const ventana = ventanaTimeline(conSubtitulosAnimados(tl), alFinal ? Math.max(0, total - 0.3) : t, alFinal ? total : Math.min(total, t + 0.4))
          const r = await exportarTimeline(p, ventana, ctx.proyectos.carpeta(p.id), { formato: 'original', subtitulos: false, vista: alFinal ? 'ultimo-chat' : 'fotograma-chat' }, () => {}, tmp)
          if (!r.ok || !r.output) return fallo(r.error ?? 'No pude sacar el cuadro.')
          const jpg = r.output
          if (!existsSync(jpg)) return fallo('No pude sacar el cuadro.')
          return { texto: `${alFinal ? 'Último cuadro del video' : `Cuadro del segundo ${t.toFixed(2)}`} de ${total.toFixed(1)}.${atras ? ' El subtítulo sale aquí como texto simple porque su animación está por volver a dibujarse (ver_trabajo); en el MP4 sale animado.' : ''}`, imagen: { datos: readFileSync(jpg).toString('base64'), tipo: 'image/jpeg' } }
        } finally {
          rmSync(tmp, { recursive: true, force: true })
        }
      }
    },
    {
      nombre: 'revisar_video',
      descripcion:
        'Revisión visual final o global sin créditos. Devuelve cuadros en orden, tiempos y avisos de negro o congelación. Para retoques usa ver_cuadro. Para audio, revisar_audio.',
      esquema: {
        type: 'object',
        properties: {
          proyecto: proyectoArg,
          cuadros: { type: 'number', description: 'Cuántos cuadros (6 a 16; por defecto, uno cada ~4 s, entre 8 y 12).' }
        },
        required: ['proyecto']
      },
      soloLee: true,
      correr: async (args) => {
        const p = buscar(args.proyecto)
        const tl = timelineDe(p)
        const total = duracionTimeline(tl)
        if (total < 0.5) return fallo('La timeline está vacía.')
        const n = Math.max(6, Math.min(16, Math.round(typeof args.cuadros === 'number' ? args.cuadros : Math.max(8, Math.min(12, total / 4)))))
        const tmp = mkdtempSync(join(tmpdir(), 'recorte-revision-'))
        try {
          // Los subtítulos animados al día, como en la exportación de verdad (si no, la revisión mostraría texto plano).
          const alDia = ctx.subtitulos && tl.subtitulosHF ? await ctx.subtitulos(p.id, tl).catch(() => tl) : tl
          // Si se animaron subtítulos, el medio nuevo está en la biblioteca guardada: se vuelve a abrir el proyecto para verlo.
          const pAlDia = alDia === tl ? p : (ctx.proyectos.abrir(p.id) ?? p)
          let log = ''
          const r = await exportarTimeline(pAlDia, conSubtitulosAnimados(alDia), ctx.proyectos.carpeta(p.id), {
            formato: 'original', subtitulos: false, resolucion: '720',
            vista: { cuadros: n, alAnalizar: (s) => { log = s } }
          }, () => {}, tmp)
          if (!r.ok || !r.output) return fallo(r.error ?? 'No pude revisar el video.')
          const paso = total / n
          const hoja = r.output
          const negros = [...log.matchAll(/black_start:([\d.]+)\s+black_end:([\d.]+)/g)].map((m) => `${Number(m[1]).toFixed(1)}–${Number(m[2]).toFixed(1)} s`)
          // freezedetect da la duración solo cuando la imagen vuelve a cambiar: un congelado que llega hasta el final no la trae.
          const iniciosQuieto = [...log.matchAll(/freeze_start:\s*([\d.]+)/g)].map((m) => Number(m[1]))
          const duracionesQuieto = [...log.matchAll(/freeze_duration:\s*([\d.]+)/g)].map((m) => Number(m[1]))
          const quietos = iniciosQuieto.map((ini, k) => `${ini.toFixed(1)} s (${(duracionesQuieto[k] ?? total - ini).toFixed(1)} s)`)
          const tiempos = Array.from({ length: n }, (_, i) => ((i + 0.5) * paso).toFixed(1)).join(', ')
          return {
            texto:
              `Revisión de «${p.name}» (${total.toFixed(1)} s). Los ${n} cuadros, en orden, son de los segundos: ${tiempos}.\n` +
              `Tramos en negro: ${negros.length ? negros.join(', ') : 'ninguno'}.\n` +
              `Imagen quieta: ${quietos.length ? `${quietos.slice(0, 8).join(', ')} (si no es a propósito, como una foto fija, es un fallo)` : 'ninguna'}.\n` +
              'Mira los cuadros: texto cortado o tapando algo, logos o capas fuera de sitio, color que salta entre clips. Si algo está mal, corrígelo y vuelve a revisar solo si el cambio fue grande.',
            imagen: { datos: readFileSync(hoja).toString('base64'), tipo: 'image/jpeg' }
          }
        } finally {
          rmSync(tmp, { recursive: true, force: true })
        }
      }
    },
    {
      nombre: 'analizar_video',
      descripcion:
        'Un video toma por toma, en el equipo y sin gastar: dónde corta y cuánto dura cada toma, el movimiento de cámara ' +
        '(fija, acercar, paneo, cámara en mano), el encuadre, de dónde sale la imagen (grabada, gráfico o pantalla, foto con ' +
        'movimiento), luz y color, si hay texto encima, fallos (oscura, borrosa, tiembla), el tempo de la música y si los cortes ' +
        'caen en el golpe. Con un medio del proyecto sirve para escoger sus mejores tomas; con «archivo» (un video de ' +
        'referencia del usuario) para editar «como ese»: copia su forma (ritmo, cámara, texto, música) y di antes qué copias ' +
        'tal cual y qué adaptas. Devuelve el resumen, una línea por toma y una hoja con un fotograma de cada toma.',
      esquema: {
        type: 'object',
        properties: {
          proyecto: proyectoArg,
          medio: { type: 'string', description: 'Con «proyecto»: el id de un video de su biblioteca (ver_proyecto); sin él, el video principal.' },
          archivo: { type: 'string', description: 'O la ruta completa de cualquier video del equipo (p. ej. una referencia que trajo el usuario).' }
        }
      },
      soloLee: true,
      correr: async (args) => {
        let ruta: string
        let salida: string
        const archivo = texto(args.archivo)
        if (archivo) {
          if (!existsSync(archivo)) return fallo(`No existe: ${archivo}`)
          ruta = archivo
          const nombre = basename(archivo, extname(archivo)).replace(/[^\w.-]+/g, '-').slice(0, 60) || 'video'
          salida = join(tmpdir(), 'recorte-analisis', `${nombre}-${randomBytes(3).toString('hex')}`)
          // El mismo archivo otra vez: la misma carpeta (no se repite el análisis).
          const previa = join(tmpdir(), 'recorte-analisis')
          const igual = existsSync(previa) ? readdirSync(previa).find((d) => d.replace(/-[0-9a-f]{6}$/, '') === nombre) : undefined
          if (igual && analisisGuardado(ruta, join(previa, igual))) salida = join(previa, igual)
        } else {
          const p = buscar(args.proyecto)
          const id = texto(args.medio)
          const m = id ? p.medios?.find((x) => x.id === id) : undefined
          if (id && !m) return fallo(`El proyecto no tiene el medio «${id}» (míralos con ver_proyecto).`)
          if (m && m.tipo !== 'video') return fallo('Ese medio es una imagen: solo se analizan videos.')
          ruta = m ? m.ruta : p.source.path
          salida = join(ctx.proyectos.carpeta(p.id), 'analisis', m ? m.id : 'principal')
        }
        let a: VideoAnalizado
        try {
          a = await analizarVideo(ruta, salida)
        } catch (e) {
          return fallo(e instanceof Error ? e.message : String(e))
        }
        // Las imágenes que van con el texto: todo el video de un vistazo, el texto de cerca cuadro a cuadro (su letra,
        // su color y cómo se anima) y el cierre. Una foto por toma no basta: dentro de una toma pasan cosas.
        const vistas: { que: string; ruta: string }[] = []
        const vistazo = join(a.carpeta, 'vistazo.jpg')
        if (existsSync(vistazo)) vistas.push({ que: 'todo el video, cuadro a cuadro', ruta: vistazo })
        else {
          // Análisis de antes: la hoja con un fotograma por toma (las 24 primeras).
          const n = Math.min(24, a.tomas.length)
          const jpg = join(a.carpeta, 'hoja-tomas.jpg')
          if (n && !existsSync(jpg)) {
            const columnas = Math.min(6, n)
            await ffmpegAsync(['-v', 'error', '-y', '-start_number', '1', '-i', join(a.carpeta, 'tomas', 'toma-%02d.jpg'), '-frames:v', '1',
              '-vf', `scale=180:-2,pad=iw+4:ih+4:2:2:white,tile=${columnas}x${Math.ceil(n / columnas)}`, '-q:v', '5', jpg])
          }
          if (existsSync(jpg)) vistas.push({ que: 'un fotograma por toma', ruta: jpg })
        }
        const conTexto = (a.tomas as { n: number; texto_de_cerca?: { tira?: string } }[]).find((t) => t.texto_de_cerca?.tira)
        if (conTexto?.texto_de_cerca?.tira) {
          const tira = join(a.carpeta, conTexto.texto_de_cerca.tira)
          if (existsSync(tira)) vistas.push({ que: `el texto de la toma ${conTexto.n} de cerca, cuadro a cuadro (de arriba abajo)`, ruta: tira })
        }
        const cierre = join(a.carpeta, 'cierre.jpg')
        if (existsSync(cierre)) vistas.push({ que: 'el cierre, cuadro a cuadro', ruta: cierre })
        const opciones = sugerirRecursos(a.resumen)
        const cuerpo =
          (opciones.length ? 'Estilos similares. Verifica el texto y el movimiento antes de aplicar con plantilla_texto o biblioteca_visual. ' + JSON.stringify(opciones) + '\n' : '') +
          `${a.md.split('## Para seguir')[0].trim()}\n\n${a.tomasMd.trim()}\n\n` +
          (vistas.length ? `Las imágenes, en orden: ${vistas.map((v, i) => `${i + 1}) ${v.que}`).join('; ')}. ` : '') +
          `Todo está en ${a.carpeta} (tomas/toma-NN.jpg, -tira.jpg, -texto.jpg, cierre.jpg). Lo marcado «míralo» o «pista» ` +
          'confírmalo en las imágenes. Para copiar un video: su letra (gruesa o fina, redonda o recta), sus colores, su sombra o ' +
          'su falta de sombra, cómo entra y se anima cada cosa y su cierre (logo, usuario, llamada a la acción); no quites el ' +
          'cierre sin preguntarle al usuario.'
        // Cada imagen ocupa en el historial del agente y se relee en cada paso: las grandes se achican (el texto sigue legible).
        const [primera, ...resto] = vistas.map((v) => ({ datos: readFileSync(imagenLiviana(v.ruta, 1280)).toString('base64'), tipo: 'image/jpeg' as const }))
        return primera ? { texto: cuerpo, imagen: primera, imagenes: resto } : ok(cuerpo)
      }
    },
    {
      nombre: 'ayuda_operaciones',
      descripcion:
        'El manual de editar_timeline, por temas: cortes, imagen, texto, audio, capas, ia (y «estilo»: consejos de base para editar con gusto). ' +
        'Pide de una vez los que vas a usar. Léelos una vez: valen para el resto de la conversación.',
      esquema: {
        type: 'object',
        properties: {
          temas: { type: 'array', items: { type: 'string', enum: [...TEMAS_VALIDOS, 'todo'] }, description: 'Los temas que quieres leer (o «todo»).' }
        },
        required: ['temas']
      },
      soloLee: true,
      correr: async (args, sesion) => {
        const pedidos = Array.isArray(args.temas) ? args.temas.map((t) => String(t)) : []
        const temas = pedidos.includes('todo') ? TEMAS_VALIDOS : [...new Set(pedidos.filter((t) => TEMAS_VALIDOS.includes(t)))]
        if (!temas.length) return fallo(`Dime qué temas: ${TEMAS_VALIDOS.join(', ')} (o «todo»).`)
        marcarLeidos(sesion, temas)
        return ok(temas.map((t) => textoTema(t)).join('\n\n'))
      }
    },
    {
      nombre: 'editar_timeline',
      descripcion:
        'Aplica un lote en segundos, deshacible con Ctrl+Z. Usa los números de ver_proyecto. Lee primero ayuda_operaciones (p. ej. {"temas":["texto","audio"]}). Si falta un tema se devuelve sin editar.\n' +
        indiceTemas() +
        '\n\nLa voz nueva (cambiar_voz con "texto" o "voz", anadir_voz) se genera con Gemini y gasta cuota: la primera llamada ' +
        'devuelve el costo y un código; repítela con "confirmacion" si el usuario acepta. Las voces están en ver_voces.',
      esquema: {
        type: 'object',
        properties: {
          proyecto: proyectoArg,
          operaciones: { type: 'array', items: { type: 'object' }, description: 'Las operaciones, por ejemplo [{"op":"anadir_texto","inicio":1.5,"texto":"Hola"}].' },
          confirmacion: confirmacionArg
        },
        required: ['proyecto', 'operaciones']
      },
      correr: async (args, sesion) => {
        const p = buscar(args.proyecto)
        comprobar(sesion, p)
        // Sin haber leído el tema de una operación no se aplica nada: se le da el tema (así no adivina los campos).
        const faltan = temasSinLeer(sesion, args.operaciones)
        // Si todo lo que mandó se entiende sin dejar nada fuera, se aplica igual a la primera (y se le dice qué leer después).
        const bienEscrito = Array.isArray(args.operaciones) && args.operaciones.length > 0 && validarOperaciones(args.operaciones).length === args.operaciones.length && !datosIgnorados(args.operaciones).length
        const notaTemas = faltan.length && bienEscrito ? `(Lo apliqué, pero lee ${faltan.map((t) => `«${t}»`).join(' y ')} en ayuda_operaciones: hay campos que no usaste.)` : ''
        if (faltan.length && bienEscrito) marcarLeidos(sesion, faltan)
        else if (faltan.length) {
          marcarLeidos(sesion, faltan)
          return ok(
            `No cambié nada: aún no leíste ${faltan.length === 1 ? 'el tema' : 'los temas'} ${faltan.map((t) => `«${t}»`).join(' y ')} de las operaciones que mandaste. ` +
              `Aquí está; repite la llamada con lo mismo (ya cuenta como leído).\n\n${faltan.map((t) => textoTema(t)).join('\n\n')}`
          )
        }
        const ops = validarOperaciones(args.operaciones)
        if (!ops.length) return fallo(`No entendí ninguna operación. Revisa el formato en ayuda_operaciones.${datosIgnorados(args.operaciones).map((x) => `\n- ${x}`).join('')}`)
        const conVoz = ops.filter(usaVozNueva)
        let fallosVoz: string[] = []
        if (conVoz.length) {
          if (timelineDe(p).pistas?.voz?.bloqueada) return fallo('La pista de voz está bloqueada. Desbloquéala antes de generar audio.')
          if (!(await ctx.voz.conectada())) return fallo('No hay voz conectada: el usuario tiene que conectar su cuenta de Google o su llave de AI Studio en Ajustes → Voz.')
          const clave = `voz:${p.id}:${JSON.stringify(args.operaciones)}`
          if (!confirmado(clave, args)) {
            const caracteres = conVoz.reduce((n, o) => n + ('texto' in o && typeof o.texto === 'string' ? o.texto.length : 80), 0)
            return pedirPermiso(clave, `${conVoz.length === 1 ? 'una frase' : `${conVoz.length} frases`} de voz nueva con Gemini (unos ${caracteres} caracteres de la cuota de tu cuenta de voz).`)
          }
          fallosVoz = await ctx.voz.delChat(p.id, timelineDe(p), ops as OperacionTL[])
        }
        // Los efectos de sonido incluidos se copian al proyecto antes de aplicar.
        for (const o of ops as OperacionTL[]) {
          if (o.op !== 'anadir_sonido') continue
          const s = await ctx.copiarSonido(p.id, o.sonido)
          if (s) o.audio = s
        }
        // La persona de un clip se separa del fondo antes de aplicar (el recorte queda en la biblioteca).
        let falloPersona = ''
        for (const o of ops as OperacionTL[]) {
          if (o.op !== 'recortar_persona' || !ctx.persona) continue
          try {
            const base = timelineDe(p)
            const clip = base.clips[Math.round(o.clip) - 1]
            if (!clip) continue
            const r = await ctx.persona(p.id, base, clip.id)
            o.medio = r.medio
            o.clipId = clip.id
            o.duracionReal = r.duracion
          } catch (e) {
            falloPersona = e instanceof Error ? e.message : String(e)
          }
        }
        // El objeto que se pidió recortar de un clip: se hace antes de aplicar (queda en la biblioteca).
        for (const o of ops as OperacionTL[]) {
          if (o.op !== 'rotoscopiar' || !ctx.recortarObjeto) continue
          try {
            const base = timelineDe(p)
            const clip = base.clips[Math.round(o.clip) - 1]
            if (!clip) continue
            const r = await ctx.recortarObjeto(p.id, base, clip.id, { x: o.x, y: o.y, ancho: o.ancho, alto: o.alto })
            o.medio = r.medio
            o.clipId = clip.id
            o.duracionReal = r.duracion
          } catch (e) {
            falloPersona = e instanceof Error ? e.message : String(e)
          }
        }
        // El cielo que se pidió cambiar en un clip: se hace antes de aplicar (queda en la biblioteca).
        for (const o of ops as OperacionTL[]) {
          if (o.op !== 'cambiar_cielo' || !ctx.cambiarCielo) continue
          try {
            const base = timelineDe(p)
            const clip = base.clips[Math.round(o.clip) - 1]
            if (!clip) continue
            const r = await ctx.cambiarCielo(p.id, base, clip.id, o.cielo)
            o.medio = r.medio
            o.clipId = clip.id
            o.duracionReal = r.duracion
          } catch (e) {
            falloPersona = e instanceof Error ? e.message : String(e)
          }
        }
        // El objeto que se pidió borrar de un clip: se rellena antes de aplicar (queda en la biblioteca).
        for (const o of ops as OperacionTL[]) {
          if (o.op !== 'borrar_objeto' || !ctx.borrarObjeto) continue
          try {
            const base = timelineDe(p)
            const clip = base.clips[Math.round(o.clip) - 1]
            if (!clip) continue
            const r = await ctx.borrarObjeto(p.id, base, clip.id, { x: o.x, y: o.y, ancho: o.ancho, alto: o.alto }, o.hasta_x !== undefined && o.hasta_y !== undefined ? { x: o.hasta_x, y: o.hasta_y, ancho: o.ancho, alto: o.alto } : undefined)
            o.medio = r.medio
            o.clipId = clip.id
            o.duracionReal = r.duracion
          } catch (e) {
            falloPersona = e instanceof Error ? e.message : String(e)
          }
        }
        // Las piezas animadas se animan antes de aplicar (quedan en la biblioteca).
        for (const o of ops as OperacionTL[]) {
          if (o.op !== 'anadir_pieza' || !ctx.piezas) continue
          try {
            const pz = ctx.piezas.listar().find((x) => x.id === o.pieza)
            const r = await ctx.piezas.animar(p.id, o.pieza, o.valores ?? {}, o.duracion ?? pz?.duracion.defecto ?? 3)
            o.medio = r.medio
            o.duracionReal = r.duracion
          } catch {
            // Sin medio, la operación avisa que no se pudo.
          }
        }
        // Los gráficos editables que pone o cambia: se dibujan antes de aplicar (quedan en la biblioteca).
        if (ctx.dibujarGrafico && (ops as OperacionTL[]).some((o) => o.op === 'anadir_grafico' || o.op === 'cambiar_grafico')) {
          const dibujar = ctx.dibujarGrafico
          const tlBase = timelineDe(p)
          const fallos = await prepararGraficos(
            ops as OperacionTL[],
            tlBase,
            (g, extra) => dibujar(p.id, g, [...(tlBase.letras ?? []), ...(extra ?? [])]),
            (m) => ctx.proyectos.get(p.id)?.medios?.find((x) => x.id === m)?.ancho,
            ctx.estiloGrafico?.(p.id, tlBase.letras)
          )
          if (fallos.length) falloPersona = [falloPersona, ...fallos].filter(Boolean).join(' ')
          const fresco = ctx.proyectos.get(p.id)
          if (fresco) p.medios = fresco.medios
        }
        let antes = timelineDe(p)
        let letraCopiada = false
        let falloFuente = ''
        // Una letra de la biblioteca del usuario ("letra-…") que el proyecto aún no tiene se copia al proyecto antes de usarla:
        // el monitor y el MP4 solo la encuentran en `timeline.letras`. Si no está en la biblioteca, no se guarda un id que no se aplica.
        for (const o of ops as OperacionTL[]) {
          const f = (o as { fuente?: unknown }).fuente
          if ((o.op !== 'anadir_texto' && o.op !== 'cambiar_texto') || typeof f !== 'string' || !esIdLetra(f) || (antes.letras ?? []).some((l) => l.id === f)) continue
          const letra = letraDeBibliotecaParaProyecto(ctx.proyectos.carpeta(p.id), f)
          if (letra) {
            antes = { ...antes, letras: [...(antes.letras ?? []), letra] }
            letraCopiada = true
          } else {
            delete (o as { fuente?: unknown }).fuente
            falloFuente = [falloFuente, `La letra ${f} no está en la biblioteca ni en el proyecto: bájala con traer_letra (con "proyecto") y vuelve a pedirla.`].filter(Boolean).join(' ')
          }
        }
        const r = aplicarOperaciones(antes, ops, { duracionFuente: p.source.duration, transcript: p.transcript, medios: duracionesDeMedios(p.medios), ...estiloDelProyecto(p) })
        // La letra copiada se guarda aunque las operaciones no cambien nada: si no, se pierde y el monitor no la encuentra.
        if (letraCopiada || (r.timeline !== antes && r.cambios.length)) {
          const actual = ctx.proyectos.get(p.id)!
          actual.timeline = r.cambios.length ? r.timeline : antes
          actual.updatedAt = Date.now()
          guardarEdicion(actual, p, sesion)
        }
        let notaSubs = ''
        if (ctx.subtitulos && r.cambios.length && subtitulosPorDibujar(r.timeline, p)) {
          animarDeFondo(p.id)
          notaSubs = 'Los subtítulos animados se vuelven a dibujar solos de fondo: sigue editando, no hace falta esperar (cómo van: ver_trabajo). Al exportar salen al día.'
        }
        // Lo que se descartó del pedido: sin decirlo, un «Hecho» parece que se aplicó entero.
        const ignorados = datosIgnorados(args.operaciones)
        const partes = [
          r.cambios.length ? `Hecho: ${r.cambios.join('; ')}.` : 'No cambió nada.',
          notaSubs,
          r.fallos.length ? `No se pudo: ${r.fallos.join(' ')}${falloPersona ? ` (${falloPersona})` : ''}` : '',
          falloFuente,
          ignorados.length ? `OJO, esto de tu pedido no se aplicó: ${ignorados.join('; ')}. Revisa los nombres en ayuda_operaciones.` : '',
          fallosVoz.length ? `Voz que no salió: ${fallosVoz.join(' ')}` : '',
          `La timeline dura ahora ${duracionTimeline(r.timeline).toFixed(1)} s.`
        ]
        return { texto: [...partes, notaTemas].filter(Boolean).join('\n'), ...(r.cambios.length === 0 && r.fallos.length ? { error: true } : {}) }
      }
    },
    {
      nombre: 'agregar_medios',
      descripcion:
        'Importa videos e imágenes locales. Usa los ID devueltos en editar_timeline: clips con anadir_clip (sin unirlos antes) o capas con anadir_capa.',
      esquema: {
        type: 'object',
        properties: { proyecto: proyectoArg, rutas: { type: 'array', items: { type: 'string' }, description: 'Rutas completas de los archivos (mp4, mov, mkv, webm, m4v, jpg, png, webp).' } },
        required: ['proyecto', 'rutas']
      },
      correr: async (args, sesion) => {
        const p = buscar(args.proyecto)
        const rutas = (Array.isArray(args.rutas) ? args.rutas : []).filter((r): r is string => typeof r === 'string' && r.trim() !== '').map((r) => r.trim())
        const malas = rutas.filter((r) => !existsSync(r) || !/\.(mp4|mov|mkv|webm|m4v|jpe?g|png|webp)$/i.test(r))
        const buenas = rutas.filter((r) => !malas.includes(r))
        if (!buenas.length) return fallo(malas.length ? `No encuentro (o no es video ni imagen): ${malas.join(', ')}` : 'Faltan las rutas.')
        const r = await ctx.agregarRutas(p.id, buenas)
        ctx.avisarCambio(r.project, sesion.cliente)
        const nuevos = (r.project.medios ?? []).filter((m) => r.agregados.includes(m.id))
        return ok(
          [
            nuevos.length ? `Agregados: ${nuevos.map((m) => `${m.id} = ${m.tipo} «${m.nombre}»${m.tipo === 'video' && m.duracion ? ` (${m.duracion.toFixed(2)} s)` : ''}`).join('; ')}.` : 'No agregué nada.',
            [...malas, ...r.fallos].length ? `No pude: ${[...malas, ...r.fallos].join(', ')}.` : ''
          ]
            .filter(Boolean)
            .join('\n')
        )
      }
    },
    {
      nombre: 'separar_audio',
      descripcion: 'Desvincula el audio de un clip y deja cada flujo en una pista de sonidos editable. El clip queda mudo. Una mezcla en un único flujo requiere los archivos originales para editar sus componentes.',
      esquema: { type: 'object', properties: { proyecto: proyectoArg, clip: { type: 'integer', minimum: 1 } }, required: ['proyecto', 'clip'] },
      correr: async (args, sesion) => {
        const p = buscar(args.proyecto)
        comprobar(sesion, p)
        if (typeof args.clip !== 'number' || !Number.isInteger(args.clip)) return fallo('Indica el número de clip.')
        const antes = timelineDe(p)
        const r = await separarFlujos(p, antes, args.clip, ctx.proyectos.carpeta(p.id))
        if (r.timeline === antes) return fallo(r.nota)
        guardarEdicion({ ...ctx.proyectos.get(p.id)!, timeline: r.timeline, updatedAt: Date.now() }, p, sesion)
        return ok(r.nota)
      }
    },
    {
      nombre: 'poner_audio',
      descripcion:
        'Pone audios editables. Si son varios, mándalos juntos en "piezas": entran de una vez y, si uno está mal, no entra ninguno. ' +
        'tipo musica sin ruta ni pista lista la biblioteca. Un ambiente es un sonido con "repetir", "duracion", "entra" y "sale". Limpiar la voz quita silencios de los extremos: para conservar sincronía usa limpiar:false.',
      esquema: {
        type: 'object',
        properties: {
          proyecto: proyectoArg,
          ...AUDIO_ARGS,
          piezas: { type: 'array', items: { type: 'object' }, description: `Hasta ${MAX_AUDIOS} audios, cada uno con esos datos: [{"tipo":"sonido","sonido":"pop","inicio":1.2}].` }
        },
        required: ['proyecto']
      },
      correr: async (args, sesion, avisar) => {
        const p = buscar(args.proyecto)
        const carpetaMusica = rutaScriptPython('musica')
        const biblioteca = (): { archivo: string; titulo?: string; animo?: string; estilo?: string; duracion?: number }[] => {
          try {
            const c = JSON.parse(readFileSync(join(carpetaMusica, 'catalogo.json'), 'utf8'))
            return Array.isArray(c) ? c : (c.pistas ?? [])
          } catch {
            return []
          }
        }
        const varias = Array.isArray(args.piezas)
        if (!varias && args.tipo === 'musica' && !texto(args.ruta) && !texto(args.pista)) {
          const lista = biblioteca()
          return ok(
            lista.length
              ? `Música libre de Obsicut (usa "pista" con el nombre):\n${lista.map((x) => `- ${x.archivo.replace(/\.mp3$/, '')}: ${x.titulo ?? ''} (${x.animo ?? ''}, ${x.estilo ?? ''}, ${Math.round(x.duracion ?? 0)} s)`).join('\n')}`
              : 'No encuentro la biblioteca de música de Obsicut.'
          )
        }
        const pedidas = (varias ? (args.piezas as unknown[]) : [args]) as Record<string, unknown>[]
        if (!pedidas.length) return fallo('"piezas" está vacío.')
        if (pedidas.length > MAX_AUDIOS) return fallo(`Caben ${MAX_AUDIOS} audios por llamada y mandaste ${pedidas.length}. No puse ninguno.`)
        comprobar(sesion, p)
        const antes = timelineDe(p)
        const pista = (nombre: string) => {
          const x = biblioteca().find((m) => m.archivo.replace(/\.mp3$/, '') === nombre)
          return x ? join(carpetaMusica, x.archivo) : null
        }
        const piezas: PiezaAudio[] = []
        const mal: string[] = []
        pedidas.forEach((x, i) => {
          try {
            if (!x || typeof x !== 'object') throw new Error('No es un audio.')
            piezas.push(leerPiezaAudio(x, antes, pista))
          } catch (e) {
            mal.push(`${varias ? `Pieza ${i + 1}: ` : ''}${e instanceof Error ? e.message : String(e)}`)
          }
        })
        if (piezas.filter((x) => x.tipo === 'musica').length > 1) mal.push('Solo puede ir una música por llamada; las demás, como tipo «sonido».')
        if (mal.length) return fallo(`${mal.slice(0, 12).join('\n')}${mal.length > 12 ? `\n… y ${mal.length - 12} más.` : ''}${varias ? '\nNo puse ninguno.' : ''}`)
        const { listos, deshacer } = await prepararAudios(ctx.proyectos.carpeta(p.id), piezas, varias ? avisar : undefined)
        let tl = antes
        const hechos: string[] = []
        try {
          for (const a of listos) {
            const r = aplicarAudio(tl, a)
            tl = r.timeline
            hechos.push(r.hecho)
          }
          const actual = ctx.proyectos.get(p.id)!
          guardarEdicion({ ...actual, timeline: tl, updatedAt: Date.now() }, p, sesion)
        } catch (e) {
          deshacer()
          throw e
        }
        return ok(`${varias ? `Puse ${hechos.length} audios:\n` : ''}${hechos.join('\n')}\nLa timeline dura ${duracionTimeline(tl).toFixed(1)} s.`)
      }
    },
    {
      nombre: 'anadir_pieza',
      descripcion:
        'Pone una PIEZA ANIMADA (diseño en movimiento hecho con HyperFrames, con los colores y el logo de la marca del proyecto) ' +
        'como capa en el segundo "inicio": títulos que golpean, rótulos inferiores, llamados a la acción con botón, datos que cuentan, ' +
        'frases con píldora, barridos de marca entre escenas, destellos, sellos de oferta, listas con checks y cierres con logo. ' +
        'Sin "pieza", lista las que hay con sus datos. "valores" cambia sus datos (textos, colores #rrggbb o "marca"/"marca2", ' +
        '"si" true/false, imágenes por id de la biblioteca o "marca" para el logo). Tarda unos segundos (la primera vez, más). ' +
        'Úsalas con criterio: un título al empezar o al cambiar de tema, un rótulo al presentar a alguien, el llamado a la acción ' +
        'antes del final, el cierre con logo al final, un barrido justo sobre un corte (centrado en el corte).',
      esquema: {
        type: 'object',
        properties: {
          proyecto: proyectoArg,
          pieza: { type: 'string', description: 'El id de la pieza (sin él, la lista).' },
          inicio: { type: 'number', description: 'Segundo de la timeline donde empieza.' },
          duracion: { type: 'number', description: 'Lo que dura (cada pieza tiene su mínimo y máximo).' },
          valores: { type: 'object', description: 'Sus datos: {"texto":"…","color":"marca",…}.' }
        },
        required: ['proyecto']
      },
      correr: async (args, sesion) => {
        if (!ctx.piezas) return fallo('Las piezas animadas no están disponibles aquí.')
        const p = buscar(args.proyecto)
        const lista = ctx.piezas.listar()
        const id = texto(args.pieza)
        if (!id) {
          return ok(
            `Piezas animadas (usa "pieza" con el id):\n` +
              lista
                .map((x) => `- ${x.id} · ${x.nombre} (${x.categoria}, ${x.duracion.defecto} s; ${x.duracion.min}–${x.duracion.max}): ${x.para}\n  datos: ${x.vars.map((y) => `${y.id} (${y.tipo}, «${y.nombre}», por defecto ${JSON.stringify(y.defecto)})`).join('; ')}`)
                .join('\n')
          )
        }
        const pieza = lista.find((x) => x.id === id)
        if (!pieza) return fallo(`No existe la pieza «${id}». Llama sin "pieza" para ver la lista.`)
        const valores: ValoresPieza = {}
        if (args.valores && typeof args.valores === 'object') {
          for (const [k, v] of Object.entries(args.valores as Record<string, unknown>)) {
            if (pieza.vars.some((x) => x.id === k) && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')) valores[k] = typeof v === 'string' ? v.slice(0, 500) : v
          }
        }
        const tl0 = timelineDe(p)
        const total = duracionTimeline(tl0)
        const inicio = typeof args.inicio === 'number' ? Math.max(0, Math.min(args.inicio, Math.max(0, total - 0.2))) : 0
        const duracion = typeof args.duracion === 'number' ? args.duracion : pieza.duracion.defecto
        const r = await ctx.piezas.animar(p.id, pieza.id, valores, duracion)
        const actual = ctx.proyectos.get(p.id)!
        const tl = timelineDe(actual)
        const medios = { principal: actual.source.duration, ...duracionesDeMedios(actual.medios) }
        const hecho = anadirCapa(tl, { fuente: r.medio, inicio, duracion: r.duracion, x: pieza.capa.x, y: pieza.capa.y, ancho: pieza.capa.ancho, pista: 3, pieza: { id: pieza.id, valores } }, medios)
        if (hecho.timeline === tl) return fallo('No cupo ahí: ese segundo está después del final del video.')
        actual.timeline = hecho.timeline
        actual.updatedAt = Date.now()
        guardarEdicion(actual, p, sesion)
        return ok(`Puse «${pieza.nombre}» en ${inicio.toFixed(2)}–${(inicio + r.duracion).toFixed(2)} s como capa (pista 3 de Encima). Mírala con ver_cuadro.`)
      }
    },
    {
      nombre: 'crear_animacion',
      descripcion:
        'Diseña con código una animación o un gráfico que Obsicut no trae (HTML + CSS + SVG + GSAP, fondo transparente) y la guarda en «Mis animaciones» ' +
        'para ponerla con anadir_pieza. La escribes tú: no gasta créditos ni otra cuota. Sin "html", devuelve la guía (las reglas para que salga bien). ' +
        'Con "html" y "ficha", la dibuja y devuelve 8 cuadros para que la mires y corrijas (vuelve a llamar con el mismo "id"). ' +
        'Úsala cuando ninguna pieza de anadir_pieza ni gráfico editable sirve, o cuando el usuario pide algo distinto o propio.',
      esquema: {
        type: 'object',
        properties: {
          proyecto: proyectoArg,
          html: { type: 'string', description: 'El fragmento de la pieza (<style>, elementos y un <script> con la línea de tiempo «tl» de GSAP). Mira la guía.' },
          ficha: { type: 'object', description: 'Su ficha: {"nombre","para","duracion":{"defecto","min","max"},"capa":{"x","y","ancho"},"vars":[…]}.' },
          id: { type: 'string', description: 'El id de una animación tuya ya creada, para cambiarla (sin él, se crea una nueva).' }
        },
        required: ['proyecto']
      },
      correr: async (args) => {
        if (!ctx.taller) return fallo('Crear animaciones no está disponible aquí.')
        const p = buscar(args.proyecto)
        const html = texto(args.html)
        if (!html) return ok(ctx.taller.guia())
        try {
          const r = await ctx.taller.crear(p.id, { id: texto(args.id) || undefined, html, ficha: args.ficha })
          return {
            texto:
              `Animación «${r.nombre}» guardada (id ${r.id}). La imagen son 8 cuadros de principio a fin sobre un fondo gris (de izquierda a derecha y de arriba abajo). ` +
              'Mírala: si algo no está bien, corrígelo y vuelve a llamar con este "id". Cuando esté bien, ponla con anadir_pieza (pieza = ese id).',
            imagen: { datos: r.hoja.toString('base64'), tipo: 'image/jpeg' }
          }
        } catch (e) {
          return fallo(e instanceof Error ? e.message : String(e))
        }
      }
    },
    {
      nombre: 'revisar_audio',
      descripcion:
        'Escucha el audio de la edición y dice lo que suena mal: un corte que se come una palabra (suena a que la persona se ahoga), ' +
        'un corte seco que hace clic, frases de voz que empiezan o acaban cortadas, respiraciones fuertes, ruido de fondo, silencios ' +
        'largos y saturación, cada cosa con su segundo. Con "arreglar": true arregla todo lo que tiene arreglo (alarga o adelanta el ' +
        'borde del clip hasta que la palabra termine, suaviza los cortes, baja las respiraciones, limpia la voz). Úsala antes de exportar.',
      esquema: { type: 'object', properties: { proyecto: proyectoArg, arreglar: { type: 'boolean', description: 'Arreglar lo que se pueda (un paso que se deshace con Ctrl+Z).' } }, required: ['proyecto'] },
      correr: async (args, sesion) => {
        const p = buscar(args.proyecto)
        const carpeta = ctx.proyectos.carpeta(p.id)
        let tl = timelineDe(p)
        const problemas = await revisarAudio(p, tl, carpeta)
        if (!problemas.length) return ok('El audio suena bien: ningún corte se come una palabra y no hay ruido ni respiraciones fuertes.')
        const lista = problemas.map((x) => `- [${NOMBRE_PROBLEMA[x.tipo]}] ${x.texto}${x.arreglo ? ` (arreglo: ${x.etiqueta})` : ''}`).join('\n')
        if (args.arreglar !== true) return ok(`Lo que suena mal:\n${lista}\nCon "arreglar": true se arregla lo que tiene arreglo.`)
        let hechos = 0
        for (const x of [...problemas].filter((y) => y.arreglo).sort((a, b) => b.t - a.t)) {
          const a = x.arreglo!
          if (a.tipo === 'ops') {
            const r = aplicarOperaciones(tl, a.ops, { duracionFuente: p.source.duration, transcript: p.transcript, medios: duracionesDeMedios(p.medios), ...estiloDelProyecto(p) })
            if (r.cambios.length) (tl = r.timeline), hechos++
          } else {
            const v = tl.voces?.find((y) => y.id === a.voz)
            // Una frase dividida o recortada se arregla en su archivo entero: rehacerla rompería sus pedazos.
            if (!v || v.desde !== undefined || v.largo !== undefined) continue
            const r = await arreglarVoz(carpeta, v.archivo, a.accion, a.ventanas)
            tl = { ...tl, voces: tl.voces!.map((y) => (y.id === v.id ? { ...y, archivo: r.archivo, duracion: r.duracion } : y)) }
            hechos++
          }
        }
        if (hechos) {
          const actual = ctx.proyectos.get(p.id)!
          actual.timeline = tl
          actual.updatedAt = Date.now()
          guardarEdicion(actual, p, sesion)
        }
        const quedan = await revisarAudio(ctx.proyectos.get(p.id)!, tl, carpeta)
        return ok(
          `Lo que sonaba mal:\n${lista}\nArreglé ${hechos}. ` +
            (quedan.length ? `Queda (sin arreglo automático o para mirar):\n${quedan.map((x) => `- [${NOMBRE_PROBLEMA[x.tipo]}] ${x.texto}`).join('\n')}` : 'Ahora suena bien.')
        )
      }
    },
    {
      nombre: 'ver_sonidos',
      descripcion:
        'Consulta efectos incluidos y creados, agrupados por uso, antes de elegir. Usa su ID en anadir_sonido. Indica si hay IA para crear_sonido y oir_sonido.',
      esquema: { type: 'object', properties: {} },
      soloLee: true,
      correr: async () => {
        const e = await estadoActualIA()
        return ok(
          `${textoSonidosDisponibles()}\n\n` +
            (e.crear
              ? `Sonidos con IA está activo${e.oir ? ' (y puedes oír con modelos)' : ''}: si ninguno encaja con el momento, crea uno a medida con buscar_sonidos_ia y crear_sonido; queda en la biblioteca.`
              : 'Sonidos con IA no está activo (el usuario lo activa en Ajustes → Herramientas de video): solo puedes usar los de arriba.')
        )
      }
    },
    {
      nombre: 'buscar_sonidos',
      descripcion:
        'Busca en todos los efectos de sonido por palabras (español o inglés) y/o categoría de ver_sonidos. Da ids para anadir_sonido y poner_audio; si ninguno sirve, dice cómo crearlo con IA.',
      esquema: {
        type: 'object',
        properties: {
          consulta: { type: 'string', description: 'Palabras (español o inglés); puede ir vacía si das categoría.' },
          categoria: { type: 'string', description: 'Una categoría exacta de ver_sonidos («Botones», «Explosiones»…).' }
        }
      },
      soloLee: true,
      correr: async (args) => ok(await textoBuscarSonidos(typeof args.consulta === 'string' ? args.consulta.slice(0, 80) : '', typeof args.categoria === 'string' ? args.categoria.slice(0, 80) : ''))
    },
    {
      nombre: 'buscar_sonidos_ia',
      descripcion:
        'Busca en el catálogo de earshot (más de 900 sonidos que se fabrican con código: puertas, pasos, golpes, notificaciones, multitudes, ambientes…) ' +
        'por palabras EN INGLÉS («door», «whoosh», «applause», «glass»). Devuelve nombres como «door/shut» para usar en crear_sonido. Necesita «Sonidos con IA» activo.',
      esquema: { type: 'object', properties: { consulta: { type: 'string', description: 'Palabras en inglés.' } }, required: ['consulta'] },
      soloLee: true,
      correr: async (args) => {
        const r = await buscarSonidosIA(typeof args.consulta === 'string' ? args.consulta : '')
        return r.ok ? ok(r.texto) : fallo(r.texto)
      }
    },
    {
      nombre: 'crear_sonido',
      descripcion:
        'Crea un efecto de sonido NUEVO a medida con earshot (en el equipo del usuario, sin gastar créditos) y lo guarda en la biblioteca de sonidos, ' +
        'para este y los demás proyectos. Dos formas: "sonido" (uno del catálogo, de buscar_sonidos_ia, como «door/shut») o "pedido" (lo que quieres, en ' +
        'inglés y concreto: «a soft success sound for a finance app», «a heavy wooden door slam»). Pon "nombre" (en español, corto), "tipo" y "para" (cuándo usarlo). ' +
        'Después escúchalo con oir_sonido y, si no suena como querías, hazlo otra vez con otra "variante". No crees uno si ya hay uno que sirve (ver_sonidos). ' +
        'Necesita «Sonidos con IA» activo. Luego se pone con editar_timeline (anadir_sonido) usando el id que devuelve.',
      esquema: {
        type: 'object',
        properties: {
          nombre: { type: 'string', description: 'Nombre corto en español («Puerta pesada»).' },
          tipo: { type: 'string', enum: ['transicion', 'interfaz', 'impacto', 'tension', 'objeto', 'ambiente'], description: 'En qué grupo del menú va.' },
          para: { type: 'string', description: 'Para qué momento sirve, en una frase («un final, una etapa que se cierra»).' },
          sonido: { type: 'string', description: 'Un sonido del catálogo de earshot, como «door/shut».' },
          pedido: { type: 'string', description: 'O lo que quieres, en inglés.' },
          duracion: { type: 'number', description: 'Segundos (opcional).' },
          variante: { type: 'number', description: 'Otra versión del mismo sonido (0 a 99; por defecto 3).' }
        },
        required: ['nombre', 'tipo', 'para']
      },
      correr: async (args) => {
        const texto = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')
        const r = await crearSonidoIA({
          nombre: texto(args.nombre, 60) || 'Sonido',
          tipo: texto(args.tipo, 20) as TipoSonido,
          para: texto(args.para, 200),
          ...(texto(args.sonido, 60) ? { sonido: texto(args.sonido, 60) } : {}),
          ...(texto(args.pedido, 200) ? { pedido: texto(args.pedido, 200) } : {}),
          ...(typeof args.duracion === 'number' && Number.isFinite(args.duracion) ? { duracion: args.duracion } : {}),
          ...(typeof args.variante === 'number' && Number.isFinite(args.variante) ? { variante: args.variante } : {})
        })
        return r.ok ? ok(r.texto) : fallo(r.texto)
      }
    },
    {
      nombre: 'oir_sonido',
      descripcion:
        '«Escucha» un sonido de la biblioteca (uno de Obsicut o uno creado con IA) y te dice cómo es: duración, volumen, ataque, brillo y ruido; y, si el ' +
        'usuario activó «Oír con IA», a qué suena y qué tanto encaja con la descripción que le des. Úsalo para comprobar un sonido recién creado y para ' +
        'elegir entre varios antes de ponerlo. Con «Oír con IA», la primera vez baja los modelos y tarda; se hace de uno en uno. Necesita «Sonidos con IA» activo.',
      esquema: {
        type: 'object',
        properties: {
          sonido: { type: 'string', description: 'El id del sonido (de ver_sonidos).' },
          descripcion: { type: 'string', description: 'Cómo debería sonar, en inglés (opcional): «a short dry wooden knock».' }
        },
        required: ['sonido']
      },
      soloLee: true,
      correr: async (args) => {
        const r = await oirSonidoIA(typeof args.sonido === 'string' ? args.sonido : '', typeof args.descripcion === 'string' ? args.descripcion : undefined)
        return r.ok ? ok(r.texto) : fallo(r.texto)
      }
    },
    {
      nombre: 'quitar_fondo',
      descripcion:
        'Quita el fondo de una imagen de la biblioteca y la agrega como un medio nuevo con transparencia, recortado al sujeto: así ' +
        'una persona, un objeto o un avión se pone como capa encima y se mueve (paralaje, cruzar volando). Un fondo liso (verde, ' +
        'blanco) sale al momento y perfecto; cualquier otra foto, con un modelo que encuentra al sujeto principal (la primera vez ' +
        'lo baja: 178 MB, unos minutos). Para piezas nuevas, mejor generar_con_flow con "para_recortar": true. Devuelve el id del recorte.',
      esquema: { type: 'object', properties: { proyecto: proyectoArg, medio: { type: 'string', description: 'El id de la imagen en la biblioteca (ver_proyecto).' } }, required: ['proyecto', 'medio'] },
      correr: async (args, sesion) => {
        const p = buscar(args.proyecto)
        const r = await ctx.quitarFondo(p.id, texto(args.medio))
        ctx.avisarCambio(r.project, sesion.cliente)
        const m = r.project.medios?.find((x) => x.id === r.medio)
        return ok(`Listo: ${r.medio} = imagen «${m?.nombre ?? 'recorte'}» sin fondo. Úsala con editar_timeline («anadir_capa»).`)
      }
    },
    {
      nombre: 'animar_capa',
      descripcion:
        'Anima la imagen de una capa como en After Effects, SIN gastar créditos: «respirar» (una persona quieta), «balanceo» (de pie, ' +
        'se mece desde los pies), «ondear» (una bandera o tela), «flotar» (sube y baja) o «humo» (humo, nubes, fuego). Mejor con la ' +
        'imagen ya sin fondo (quitar_fondo). Una PERSONA se mueve además como marioneta por huesos (detecta su esqueleto): ' +
        '«hablar» (cabeza y manos al contar algo), «asentir», «ladear» (la cabeza), «peso» (de un pie al otro) y, con los brazos ' +
        'separados del cuerpo, «saludar», «senalar» y «explicar». La capa pasa a usar la animación en bucle; «quieta» la devuelve a la imagen. ' +
        '«flotar», «balanceo» y «latido» (crece y vuelve) no hacen un video: son un bucle EN VIVO de la misma imagen, editable (lo mejor para un emoji o un logo).',
      esquema: {
        type: 'object',
        properties: {
          proyecto: proyectoArg,
          capa: { type: 'number', description: 'El número de la capa (ver_proyecto).' },
          tipo: { type: 'string', enum: [...new Set([...ANIMAR_CAPA.map((a) => a.id), ...BUCLES_CAPA.map((b) => b.id)]), 'quieta'] }
        },
        required: ['proyecto', 'capa', 'tipo']
      },
      correr: async (args, sesion) => {
        const p = buscar(args.proyecto)
        const tl = timelineDe(p)
        const capa = tl.capas?.[Math.round(Number(args.capa)) - 1]
        if (!capa) return fallo(`No existe la capa ${String(args.capa)}.`)
        const base = capa.animada?.base ?? capa.fuente
        const anchoBase = capa.animada ? capa.ancho / escalaAnimada(capa) : capa.ancho
        let avisos: string[] = []
        let nueva: Timeline
        let proyecto = p
        const sinVideo = capa.animada ? { fuente: base, animada: undefined, ancho: anchoBase } : {}
        const enVivo = BUCLES_CAPA.find((b) => b.id === args.tipo)
        if (args.tipo === 'quieta') {
          nueva = cambiarCapa(tl, capa.id, { ...sinVideo, bucle: undefined }, duracionesDeMedios(p.medios))
        } else if (enVivo) {
          // En vivo sobre la misma imagen (como en el editor): el balanceo se mece desde abajo si no tenía otro anclaje.
          const desdeAbajo = enVivo.id === 'balanceo' && !capa.ancla && anclaDe({ ...capa, ancla: { x: 0.5, y: 1 } }) ? { ancla: { x: 0.5, y: 1 } } : {}
          nueva = cambiarCapa(tl, capa.id, { ...sinVideo, ...desdeAbajo, bucle: { tipo: enVivo.id, ...(capa.bucle?.fuerza !== undefined ? { fuerza: capa.bucle.fuerza } : {}) } }, duracionesDeMedios(p.medios))
        } else {
          const r = await ctx.animarImagen(p.id, base, texto(args.tipo))
          proyecto = r.project
          avisos = r.avisos ?? []
          nueva = cambiarCapa(
            tl,
            capa.id,
            { fuente: r.medio, bucle: undefined, animada: { tipo: texto(args.tipo) as TipoAnimar, base, escala: r.escala || escalaAnimada({}) }, ancho: Math.min(2, anchoBase * (r.escala || escalaAnimada({}))) },
            duracionesDeMedios(r.project.medios)
          )
        }
        const actual = ctx.proyectos.get(p.id)!
        actual.medios = proyecto.medios
        actual.timeline = nueva
        guardarEdicion(actual, p, sesion)
        return ok(
          args.tipo === 'quieta'
            ? `La capa ${String(args.capa)} vuelve a ser la imagen quieta.`
            : `La capa ${String(args.capa)} ya se mueve («${texto(args.tipo)}», en bucle).${avisos.length ? ` ${avisos.join(' ')}` : ''}`
        )
      }
    },
    {
      nombre: 'subtitulos_de_voz',
      descripcion:
        'Hace los subtítulos de lo que se dice: escucha cada frase de la pista de voz (y la transcripción de los clips) y pone cada palabra en su segundo exacto, ' +
        'en frases cortas y con un estilo. Reemplaza los subtítulos de antes. Después puedes animarlos con subtitulos_animados o retocarlos con cambiar_texto.',
      esquema: {
        type: 'object',
        properties: {
          proyecto: proyectoArg,
          estilo: { type: 'string', enum: ESTILOS_SUBTITULO.map((e) => e.id), description: ESTILOS_SUBTITULO.map((e) => `${e.id}: ${e.para}`).join('; ') },
          palabras: { type: 'integer', minimum: 1, maximum: 12, description: 'Palabras como máximo por subtítulo (6 si no lo dices).' }
        },
        required: ['proyecto']
      },
      correr: async (args, sesion) => {
        const p = buscar(args.proyecto)
        comprobar(sesion, p)
        const tl = timelineDe(p)
        if (!tl.voces?.length && !p.transcript?.length) return fallo('No hay qué subtitular: pon la voz o transcribe el video primero.')
        const palabras = tl.voces?.length && ctx.palabrasDeVoces ? await ctx.palabrasDeVoces(p.id, [...new Set(tl.voces.map((v) => v.archivo))]) : undefined
        const estilo = ESTILOS_SUBTITULO.find((e) => e.id === texto(args.estilo)) ?? ESTILOS_SUBTITULO[0]
        const nueva = subtitulosDesdeVoz(tl, p.transcript, estilo.estilo, typeof args.palabras === 'number' ? Math.max(1, Math.min(12, Math.round(args.palabras))) : 6, palabras)
        const n = nueva.textos.filter((x) => x.subtitulo).length
        if (!n) return fallo('No salió ningún subtítulo: no encontré palabras en la voz ni en la transcripción.')
        guardarEdicion({ ...p, timeline: nueva }, p, sesion)
        const sinTiempos = (tl.voces ?? []).filter((v) => !palabras?.[v.archivo]?.length).length
        return ok(`Puse ${n} subtítulos con el estilo «${estilo.nombre}»${palabras ? ', cada palabra en su segundo' : ''}.${sinTiempos ? ` ${sinTiempos} frase(s) de voz no se pudieron escuchar: sus palabras van repartidas en lo que dura.` : ''}`)
      }
    },
    {
      nombre: 'guardar_estilo',
      descripcion:
        'Guarda como tarjeta de estilo (sección «Estilos», sale debajo de la caja de crear) un estilo que le gustó al usuario, para repetirlo en otros videos. ' +
        '"receta": todo lo que hace que se vea y se sienta así (look, materiales, luz, colores, personajes y su escala, cámara, ritmo, forma de la historia, ' +
        'textos, música). Con "proyecto", copia el código de crear_3d de ese proyecto como referencia y la voz que usó. Después: crear_video con estilo "cat-<id>".',
      esquema: {
        type: 'object',
        properties: {
          nombre: { type: 'string', description: 'Cómo se llama la tarjeta (p. ej. «Es urgente»).' },
          receta: { type: 'string', description: 'La guía para el agente: cómo se hace este estilo, en detalle.' },
          proyecto: proyectoArg,
          grupo: { type: 'string', enum: ['3d', 'vender', 'ensenar', 'contar', 'inspirar'] }
        },
        required: ['nombre', 'receta']
      },
      correr: async (args) => {
        const p = args.proyecto !== undefined ? buscar(args.proyecto) : undefined
        const codigo = p ? join(ctx.proyectos.carpeta(p.id), 'crear-3d', 'codigo') : undefined
        const voces = p ? (timelineDe(p).voces ?? []).map((v) => v.voz).filter((v): v is string => Boolean(v)) : []
        const r = guardarEstiloDeVideo({ nombre: texto(args.nombre), receta: texto(args.receta), grupo: typeof args.grupo === 'string' ? args.grupo : undefined, codigo: codigo && existsSync(codigo) ? codigo : undefined, voz: voces[0] })
        if (!r.id) return fallo(r.error ?? 'No pude guardarlo.')
        return ok(`Guardé la tarjeta «${texto(args.nombre)}» (id cat-${r.id}) y ya sale debajo de la caja.${codigo && existsSync(codigo) ? ' Lleva el código 3D del proyecto como referencia.' : ''}${voces[0] ? ` Voz: ${voces[0]}.` : ''} Para otro video así: crear_video con "estilo": "cat-${r.id}".`)
      }
    },
    {
      nombre: 'reemplazar_video',
      descripcion:
        'Cambia el video principal de un proyecto por otro (p. ej. el mismo video vuelto a renderizar) y conserva la edición: cortes, textos, voz, música. ' +
        'Rehace el proxy y la miniatura. Los cortes siguen en los mismos segundos, así que úsalo con una versión del mismo video; si dura distinto, te lo digo.',
      esquema: { type: 'object', properties: { proyecto: proyectoArg, ruta: { type: 'string', description: 'Ruta completa del video nuevo.' } }, required: ['proyecto', 'ruta'] },
      correr: async (args, sesion) => {
        const p = buscar(args.proyecto)
        comprobar(sesion, p)
        const ruta = texto(args.ruta)
        if (!ruta || !existsSync(ruta) || !/\.(mp4|mov|mkv|webm|m4v)$/i.test(ruta)) return fallo(`No encuentro ese video: «${ruta}».`)
        const info = await probeVideo(ruta)
        const antes = p.source, carpeta = ctx.proyectos.carpeta(p.id)
        let proxy: string | undefined
        if (info.height > 720 && info.duration > 30) {
          const temporal = join(carpeta, `proxy-${Date.now()}.mp4`)
          await crearProxy(ruta, temporal, info.duration, () => {})
          renameSync(temporal, join(carpeta, 'proxy.mp4'))
          proxy = 'proxy.mp4'
        }
        try { await crearMiniatura(ruta, join(carpeta, 'miniatura.jpg'), Math.min(2, Math.max(0, info.duration / 2))) } catch { /* se queda la de antes */ }
        const actual: Project = { ...p, source: { path: ruta, name: basename(ruta), duration: info.duration, width: info.width, height: info.height, fps: info.fps }, proxy, updatedAt: Date.now() }
        guardarEdicion(actual, p, sesion)
        const dif = info.duration - antes.duration
        return ok(
          [
            `Listo: el proyecto usa ahora «${basename(ruta)}» (${info.width}×${info.height}, ${info.duration.toFixed(1)} s). El de antes era ${antes.path}.`,
            Math.abs(dif) > 0.1 ? `Ojo: dura ${Math.abs(dif).toFixed(1)} s ${dif > 0 ? 'más' : 'menos'} que el anterior; revisa los cortes con ver_proyecto.` : '',
            antes.path !== ruta && p.transcription === 'lista' ? 'Si cambió lo que se dice, vuelve a transcribir.' : ''
          ].filter(Boolean).join('\n')
        )
      }
    },
    {
      nombre: 'crear_proyecto',
      descripcion: 'Crea un proyecto nuevo en el editor a partir de un video del equipo (su ruta completa). Separa el audio en pistas editables por flujo. Para conservar el audio ligado al clip durante el montaje, indica separar_audio: false.',
      esquema: { type: 'object', properties: { ruta: { type: 'string', description: 'Ruta completa del video.' }, separar_audio: { type: 'boolean', default: true } }, required: ['ruta'] },
      correr: async (args, sesion) => {
        const ruta = texto(args.ruta)
        if (!ruta || !existsSync(ruta)) return fallo(`No encuentro «${ruta}».`)
        const { project } = await ctx.ingerir(ruta)
        project.timeline = timelineInicial(project.source.duration)
        ctx.proyectos.save(project)
        let nota = 'Audio vinculado al clip por petición del agente.'
        if (args.separar_audio !== false) {
          try {
            const r = await separarFlujos(project, project.timeline, 1, ctx.proyectos.carpeta(project.id))
            nota = r.nota
            if (r.timeline !== project.timeline) {
              guardarEdicion({ ...ctx.proyectos.get(project.id)!, timeline: r.timeline, updatedAt: Date.now() }, project, sesion)
            } else ctx.avisarCambio(project, sesion.cliente)
          } catch (e) {
            nota = `No separé el audio. ${e instanceof Error ? e.message : String(e)} Revisa el proyecto y usa separar_audio.`
            ctx.avisarCambio(ctx.proyectos.get(project.id) ?? project, sesion.cliente)
          }
        } else ctx.avisarCambio(project, sesion.cliente)
        return ok(`Proyecto «${project.name}» creado (id ${project.id}), ${project.source.duration.toFixed(1)} s. ${nota}`)
      }
    },
    {
      nombre: 'transcribir',
      descripcion: 'Transcribe lo que se dice en el video principal del proyecto (en el equipo, sin gastar créditos; tarda según lo largo). Después ver_proyecto muestra el texto con sus tiempos.',
      esquema: { type: 'object', properties: { proyecto: proyectoArg }, required: ['proyecto'] },
      correr: async (args, sesion) => {
        const p = buscar(args.proyecto)
        const r = await ctx.transcribir(p.id)
        if (!r.ok) return fallo(r.error ?? 'No pude transcribirlo.')
        if (r.project) ctx.avisarCambio(r.project, sesion.cliente)
        return ok(`Transcrito: ${r.transcript?.length ?? 0} frases. Míralas con ver_proyecto.`)
      }
    },
    {
      nombre: 'exportar',
      descripcion:
        'Exporta la timeline del proyecto a MP4 (en la carpeta de Videos del usuario) y devuelve la ruta, duración, tamaño, volumen y pico. Puede tardar un par de minutos. ' +
        'Como el panel de exportar: formato, resolución, calidad, volumen para redes, solo un tramo o solo el audio (WAV o MP3, sin video).',
      esquema: {
        type: 'object',
        properties: {
          proyecto: proyectoArg,
          formato: { type: 'string', enum: ['original', 'vertical'], description: '«vertical» recorta un video horizontal a 9:16. Por defecto, el formato original.' },
          subtitulos: { type: 'boolean', description: 'Quemar subtítulos de lo que se dice (necesita la transcripción).' },
          resolucion: { type: 'string', enum: ['original', '480', '720', '1080', '1440', '2160'], description: 'El lado corto del video: el del material (por defecto), 480, 720 o 1080 (solo achican), 1440 (2K) o 2160 (4K, también agranda).' },
          fps: { type: 'number', enum: [24, 25, 30, 50, 60], description: 'Cuadros por segundo de la salida (por defecto, los del material).' },
          codec: { type: 'string', enum: ['h264', 'h265'], description: 'H.264 (por defecto, lo lee todo) o H.265 (más liviano a igual calidad).' },
          calidad: { type: 'string', enum: ['alta', 'normal', 'ligera'], description: 'Alta (archivo grande), normal (por defecto) o ligera (para mandar rápido).' },
          normalizar: { type: 'boolean', description: 'Deja el volumen a la medida de las redes (−14 LUFS).' },
          desde: { type: 'number', description: 'Exportar solo un tramo: segundo de la timeline donde empieza (con "hasta").' },
          hasta: { type: 'number', description: 'Segundo de la timeline donde termina el tramo.' },
          solo_audio: { type: 'string', enum: ['wav', 'mp3'], description: 'Solo el sonido de la mezcla final (WAV sin pérdida o MP3 liviano), sin video.' },
          segundo_plano: { type: 'boolean', description: 'Vuelve enseguida y sigue solo (ver_trabajo). Úsalo si tus llamadas se cortan al par de minutos.' }
        },
        required: ['proyecto']
      },
      correr: async (args, sesion, avisar) => {
        const p = buscar(args.proyecto)
        const nums = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
        const desde = nums(args.desde) === undefined ? undefined : Math.max(0, nums(args.desde)!)
        const hasta = nums(args.hasta)
        if ((desde !== undefined || hasta !== undefined) && !(desde !== undefined && hasta !== undefined && hasta - desde >= 0.1)) return fallo('Para exportar un tramo hacen falta "desde" y "hasta", con al menos 0,1 s entre los dos.')
        const opcionesExport: OpcionesExport = {
          formato: args.formato === 'vertical' ? 'vertical' : 'original',
          subtitulos: args.subtitulos === true,
          ...(desde !== undefined && hasta !== undefined ? { desde, hasta } : {}),
          ...(typeof args.resolucion === 'string' && ['480', '720', '1080', '1440', '2160'].includes(args.resolucion) ? { resolucion: args.resolucion as OpcionesExport['resolucion'] } : {}),
          ...(typeof args.fps === 'number' && [24, 25, 30, 50, 60].includes(args.fps) ? { fps: args.fps as OpcionesExport['fps'] } : {}),
          ...(args.codec === 'h265' ? { codec: 'h265' as const } : {}),
          ...(args.calidad === 'alta' || args.calidad === 'ligera' ? { calidad: args.calidad } : {}),
          ...(args.normalizar === true ? { normalizar: true } : {}),
          ...(args.solo_audio === 'wav' || args.solo_audio === 'mp3' ? { soloAudio: args.solo_audio } : {})
        }
        const exportar = async (aviso?: AvisarProgreso): Promise<string> => {
          const r = await ctx.exportar(p.id, timelineDe(p), opcionesExport, aviso)
          if (!r.ok || !r.output) throw new Error(r.error ?? 'No pude exportarlo.')
          if (r.project) ctx.avisarCambio(r.project, sesion.cliente)
          const medida = await medirExportado(r.output).catch(() => null)
          return `Listo: ${r.output}${medida ? `\n${textoExportado(medida)}` : ''}`
        }
        if (args.segundo_plano === true) {
          const t = trabajos.empezar(p.id, 'Exportación', exportar)
          return ok(`Exportando de fondo (trabajo ${t.id}) la edición como está ahora. Mira cómo va con ver_trabajo.`)
        }
        return ok(await exportar(avisar))
      }
    },
    {
      nombre: 'personajes_3d',
      descripcion:
        'Los personajes, objetos y escenarios 3D propios del usuario, para escena_3d. Sin ruta, los lista. Con "ruta" (un .glb de Blender, Mixamo, Meshy…; con Blender instalado, también .blend, .fbx u .obj) trae uno y devuelve una imagen: mírala y di si algo salió mal.',
      esquema: {
        type: 'object',
        properties: {
          ruta: { type: 'string', description: 'Ruta completa del archivo.' },
          nombre: { type: 'string', description: 'Cómo se llama.' },
          tipo: { type: 'string', enum: ['personaje', 'escenario'], description: 'Un escenario es un lugar entero. Por defecto, personaje (u objeto).' },
          descripcion: { type: 'string', description: 'Cómo es, en una frase.' },
          animaciones: { type: 'array', items: { type: 'string' }, description: 'Más .glb del mismo esqueleto, uno por animación; el nombre del archivo es el de la acción.' },
          frente: { type: 'number', description: 'Grados para girarlo si no mira a la cámara.' },
          escala: { type: 'number', description: 'Escenario: cuánto se agranda (un personaje mide 1.4).' },
          sube: { type: 'number', description: 'Escenario: cuánto sube para que el suelo quede en 0.' },
          reemplazar: { type: 'boolean', description: 'Cambia el que ya hay con ese nombre (si el usuario quiere).' }
        }
      },
      correr: async (args, _sesion, avisar) => {
        if (!texto(args.ruta)) {
          const lista = listarModelos3d()
          return ok(lista.length ? `Modelos propios (en escena_3d, "modelo": "<id>"; los escenarios, "ambiente": "<id>"):\n${textoPersonajes(lista)}` : 'Todavía no hay modelos 3D propios. Trae uno con "ruta" (un .glb) y "nombre", o créalo con crear_3d.')
        }
        if (!texto(args.nombre)) return fallo('Ponle un "nombre".')
        const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
        const r = await traerModelo3d({
          ruta: texto(args.ruta),
          nombre: texto(args.nombre),
          tipo: args.tipo === 'escenario' ? 'escenario' : 'personaje',
          descripcion: texto(args.descripcion),
          animaciones: Array.isArray(args.animaciones) ? args.animaciones.map((x) => texto(x)).filter(Boolean) : [],
          frente: num(args.frente),
          escala: num(args.escala),
          sube: num(args.sube),
          reemplazar: args.reemplazar === true
        }, avisar)
        try {
          const m = r.modelo
          const listo = `«${m.nombre}» está en la biblioteca.\n${textoPersonajes([m])}`
          if (!r.hoja) return ok(`${listo}\nNo pude dibujarlo para enseñártelo: ${r.sinDibujo}`)
          const que = m.tipo === 'escenario'
            ? 'En la imagen, con alguien de 1.4 de alto en el centro. Si queda grande, chico, girado o hundido, tráelo otra vez con "escala", "frente" o "sube" y reemplazar: true.'
            : `En la imagen, en orden: ${Object.keys(m.acciones).slice(0, 10).join(', ') || 'quieto'}. Si está de espaldas o de lado, tráelo otra vez con "frente" y reemplazar: true.`
          return { texto: `${listo}\n${que}`, imagen: { datos: readFileSync(r.hoja).toString('base64'), tipo: 'image/jpeg' } }
        } finally {
          r.limpiar()
        }
      }
    },
    {
      nombre: 'crear_3d',
      descripcion:
        'Crea cualquier cosa en 3D desde cero programando con Three.js, sin instalar nada: personajes con animaciones, lugares, objetos (quedan en la biblioteca 3D) y videos enteros, en cualquier estilo. Sin "codigo" ni "nombre", devuelve la guía: léela antes. Devuelve una imagen: mírala y corrige con "cambios".',
      esquema: {
        type: 'object',
        properties: {
          proyecto: proyectoArg,
          codigo: { type: 'string', description: 'JavaScript.' },
          cambios: { type: 'array', items: { type: 'object', properties: { antes: { type: 'string' }, despues: { type: 'string' } }, required: ['antes', 'despues'] }, description: 'Retoques al código ya guardado con ese "nombre".' },
          nombre: { type: 'string', description: 'Cómo se llama; el código se guarda con él.' },
          hacer: { type: 'string', enum: ['modelo', 'previa', 'movimiento', 'video', 'pieza', 'codigo'], description: '"previa" y "video": del video. "movimiento": revisa TODOS los cuadros (o "desde"/"hasta") y avisa de latigazos, piezas que se mezclan, partes que nunca se mueven, golpes de imagen y salidas de cuadro, con papel cebolla y gráficas de cada articulación: úsalo antes del video, porque una foto no muestra el movimiento. "pieza": guarda código para importarlo desde otro. "codigo": te lo devuelve. Por defecto, modelo.' },
          tipo: { type: 'string', enum: ['personaje', 'escenario', 'objeto'], description: 'Del modelo.' },
          guardar: { type: 'boolean', description: 'Lleva el modelo a la biblioteca 3D.' },
          descripcion: { type: 'string', description: 'Al guardar: cómo es.' },
          reemplazar: { type: 'boolean', description: 'Al guardar: cambia el que ya hay.' },
          archivos: { type: 'array', items: { type: 'string' }, description: 'Rutas de imágenes, letras, .glb… que usa el código.' },
          formato: { type: 'string', enum: ['9:16', '16:9', '1:1', '4:5'], description: 'Por defecto, 9:16. O "ancho" y "alto".' },
          ancho: { type: 'number' },
          alto: { type: 'number' },
          fps: { type: 'number', description: 'Por defecto, 30.' },
          duracion: { type: 'number', description: 'Segundos, si el código no lo dice.' },
          momentos: { type: 'array', items: { type: 'number' }, description: 'Previa: qué segundos.' },
          desde: { type: 'number', description: 'Video: solo un trozo, hasta "hasta".' },
          hasta: { type: 'number' },
          transparente: { type: 'boolean', description: 'Video sin fondo, para ponerlo encima de otro.' },
          segundo_plano: { type: 'boolean', description: 'Con video: vuelve enseguida (ver_trabajo).' }
        },
        required: ['proyecto']
      },
      correr: async (args, _sesion, avisar) => {
        const p = buscar(args.proyecto)
        const raiz = join(ctx.proyectos.carpeta(p.id), 'crear-3d')
        const pedido = leerPedido3d(args)
        const video = async (aviso?: AvisarProgreso): Promise<string> => {
          const r = await crear3d(pedido, raiz, aviso)
          const hecho = await ctx.agregarRutas(p.id, [r.video!])
          if (!hecho.agregados.length) throw new Error(hecho.fallos[0] ?? 'No pude agregar el video a la biblioteca.')
          ctx.avisarCambio(hecho.project, _sesion.cliente)
          return `El video está en la biblioteca con el id ${hecho.agregados[0]}: ponlo con editar_timeline. ${r.texto}`
        }
        if (pedido.hacer === 'video' && (pedido.codigo || pedido.nombre)) {
          if (args.segundo_plano !== true) return ok(await video(avisar))
          const t = trabajos.empezar(p.id, `Video 3D «${pedido.nombre || slug3d(pedido.nombre)}»`, video)
          return ok(`Dibujándolo de fondo (trabajo ${t.id}). Mira cómo va con ver_trabajo.`)
        }
        const r = await crear3d(pedido, raiz, avisar)
        return { texto: r.texto, ...(r.hoja ? { imagen: { datos: readFileSync(r.hoja).toString('base64'), tipo: 'image/jpeg' as const } } : {}) }
      }
    },
    {
      nombre: 'blender',
      descripcion:
        'Como crear_3d, con el Blender del equipo (si el usuario lo permitió): para lo que pida Blender o un archivo .blend. Para darle ANIMACIONES NUEVAS a un personaje de la biblioteca (con sus caras): "importa": "<id>" y en el código animar(...) y cara(...); al guardar sin nombre se le suman. Sin "codigo", devuelve la guía: léela antes. Con "codigo" (Python, con un taller que ya trae muñecos, huesos, animaciones y paisajes) devuelve una imagen; mírala, corrige con "continuar" y, cuando esté bien, "guardar" lo deja listo para escena_3d.',
      esquema: {
        type: 'object',
        properties: {
          proyecto: proyectoArg,
          codigo: { type: 'string', description: 'El script de Python.' },
          tipo: { type: 'string', enum: ['personaje', 'escenario', 'objeto'], description: 'Qué estás haciendo. Por defecto, personaje.' },
          nombre: { type: 'string', description: 'Cómo se llama.' },
          descripcion: { type: 'string', description: 'Al guardar: cómo es, en una frase.' },
          guardar: { type: 'boolean', description: 'Lo lleva a la biblioteca 3D.' },
          reemplazar: { type: 'boolean', description: 'Al guardar: cambia el que ya hay con ese nombre.' },
          continuar: { type: 'boolean', description: 'Sigue con la escena de la última vez (mismo "nombre").' },
          importa: { type: 'string', description: 'Un archivo 3D del que partir, o el id de uno de la biblioteca.' },
          threejs: { type: 'string', description: 'Un módulo de Three.js que exporta crear(THREE): llega convertido a la escena.' },
          hacer: { type: 'string', enum: ['modelo', 'previa', 'video'], description: '"video" lo renderiza con Blender y lo agrega a la biblioteca del proyecto; "previa" enseña cuatro cuadros. Por defecto, modelo.' },
          formato: { type: 'string', enum: ['9:16', '16:9', '1:1'], description: 'Del video. Por defecto, 9:16.' },
          segundo_plano: { type: 'boolean', description: 'Con video: vuelve enseguida (ver_trabajo).' }
        },
        required: ['proyecto']
      },
      correr: async (args, _sesion, avisar) => {
        const p = buscar(args.proyecto)
        if (!(await ctx.blenderPermitido?.())) return fallo(SIN_PERMISO_BLENDER)
        const raiz = join(ctx.proyectos.carpeta(p.id), 'blender')
        const pedido = {
          codigo: typeof args.codigo === 'string' ? args.codigo : '',
          tipo: texto(args.tipo), nombre: texto(args.nombre), descripcion: texto(args.descripcion), importa: texto(args.importa), threejs: texto(args.threejs), hacer: texto(args.hacer), formato: texto(args.formato),
          guardar: args.guardar === true, reemplazar: args.reemplazar === true, continuar: args.continuar === true
        }
        const video = async (aviso?: AvisarProgreso): Promise<string> => {
          const r = await pedirABlender(pedido, raiz, aviso)
          if (!r.video) return r.texto
          const hecho = await ctx.agregarRutas(p.id, [r.video])
          if (!hecho.agregados.length) throw new Error(hecho.fallos[0] ?? 'No pude agregar el video a la biblioteca.')
          ctx.avisarCambio(hecho.project, _sesion.cliente)
          return `El video está en la biblioteca con el id ${hecho.agregados[0]}: ponlo con editar_timeline.`
        }
        if (pedido.hacer === 'video' && args.segundo_plano === true) {
          const t = trabajos.empezar(p.id, `Video de Blender «${pedido.nombre || slugBlender(pedido.nombre)}»`, video)
          return ok(`Blender lo está renderizando de fondo (trabajo ${t.id}). Mira cómo va con ver_trabajo.`)
        }
        if (pedido.hacer === 'video') return ok(await video(avisar))
        const r = await pedirABlender(pedido, raiz, avisar)
        return { texto: r.texto, ...(r.hoja ? { imagen: { datos: readFileSync(r.hoja).toString('base64'), tipo: 'image/jpeg' as const } } : {}) }
      }
    },
    {
      nombre: 'escena_3d',
      descripcion:
        'Anima una escena 3D (personajes propios o del kit, animales, objetos, ambientes, cámara y luz) sin programar: describes qué pasa en "escena". Sin "escena", devuelve la guía y lo que ya está hecho: léela antes. ' +
        'Con ella: "revisar" dice todo lo que falla, "previa" da una imagen por momento (mírala y corrige) y "video" la renderiza y la agrega a la biblioteca del proyecto.',
      esquema: {
        type: 'object',
        properties: {
          proyecto: proyectoArg,
          escena: { type: 'object', description: 'El escena.json de la guía: estilo, formato, objetos y momentos.' },
          hacer: { type: 'string', enum: ['revisar', 'previa', 'video'], description: 'Por defecto, previa.' },
          nombre: { type: 'string', description: 'De la escena, si el proyecto lleva varias.' },
          segundo_plano: { type: 'boolean', description: 'Con video: vuelve enseguida (ver_trabajo). Tarda de 1 a 2 minutos por cada 10 s.' }
        },
        required: ['proyecto']
      },
      correr: async (args, _sesion, avisar) => {
        const p = buscar(args.proyecto)
        if (!args.escena || typeof args.escena !== 'object' || Array.isArray(args.escena)) return ok(await guiaEscena())
        const que: QueHacer = args.hacer === 'revisar' || args.hacer === 'video' ? args.hacer : 'previa'
        const nombre = (texto(args.nombre) || 'escena').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'escena'
        const carpeta = join(ctx.proyectos.carpeta(p.id), 'escenas-3d', nombre)
        if (enEscena.has(carpeta)) return fallo(`La escena «${nombre}» se está haciendo ahora mismo. Espera (ver_trabajo) o usa otro "nombre".`)
        const escena = args.escena as Record<string, unknown>
        const hacer = async (modo: QueHacer, aviso?: AvisarProgreso) => {
          enEscena.add(carpeta)
          try {
            return await hacerEscena(carpeta, escena, modo, aviso)
          } finally {
            enEscena.delete(carpeta)
          }
        }
        const video = async (aviso?: AvisarProgreso): Promise<string> => {
          const r = await hacer('video', aviso)
          if (!r.ok || !r.video) throw new Error(r.texto)
          const hecho = await ctx.agregarRutas(p.id, [r.video])
          if (!hecho.agregados.length) throw new Error(hecho.fallos[0] ?? 'No pude agregar la escena a la biblioteca.')
          ctx.avisarCambio(hecho.project, _sesion.cliente)
          return `La escena está en la biblioteca con el id ${hecho.agregados[0]}: ponla con editar_timeline.${r.texto ? `\n${r.texto}` : ''}`
        }
        if (que !== 'video') {
          const r = await hacer(que, avisar)
          if (!r.ok) return fallo(r.texto)
          return { texto: r.texto, ...(r.hoja ? { imagen: { datos: readFileSync(r.hoja).toString('base64'), tipo: r.hoja.endsWith('.png') ? ('image/png' as const) : ('image/jpeg' as const) } } : {}) }
        }
        if (args.segundo_plano === true) {
          const mal = await hacer('revisar')
          if (!mal.ok) return fallo(mal.texto)
          const t = trabajos.empezar(p.id, `Escena 3D «${nombre}»`, video)
          return ok(`Haciendo la escena de fondo (trabajo ${t.id}). Mira cómo va con ver_trabajo.`)
        }
        return ok(await video(avisar))
      }
    },
    {
      nombre: 'ver_trabajo',
      descripcion: 'Cómo va lo que sigue de fondo en un proyecto (exportar, subtítulos animados, clips de Flow): porcentaje y resultado.',
      esquema: {
        type: 'object',
        properties: {
          proyecto: proyectoArg,
          trabajo: { type: 'string', description: 'Su id (sin él, los últimos).' },
          esperar: { type: 'number', description: 'Segundos que espera a que termine (0–50).' }
        },
        required: ['proyecto']
      },
      soloLee: true,
      correr: async (args) => {
        const p = buscar(args.proyecto)
        const id = texto(args.trabajo)
        const elegidos = () => trabajos.de(p.id).filter((t) => !id || t.id === id)
        const espera = typeof args.esperar === 'number' && Number.isFinite(args.esperar) ? Math.max(0, Math.min(50, args.esperar)) * 1000 : 0
        const fin = Date.now() + espera
        for (const t of elegidos()) if (t.estado === 'trabajando') await trabajos.esperar(t.id, fin - Date.now())
        const lista = elegidos().slice(0, 6)
        if (id && !lista.length) return fallo(`No hay un trabajo «${id}» en este proyecto.`)
        const enCola = !id && trabajos.subtitulosPendientes(p.id) && !lista.some((t) => t.estado === 'trabajando' && t.nombre === 'Subtítulos animados')
        return ok([...(enCola ? ['Los subtítulos animados se van a volver a dibujar en unos segundos.'] : []), ...lista.map(textoTrabajo)].join('\n') || 'No hay nada trabajando de fondo en este proyecto.')
      }
    },
    {
      nombre: 'congelar_cuadro',
      descripcion:
        'Congela un cuadro: saca el cuadro de un video en un segundo de la timeline y lo guarda como imagen en la biblioteca (devuelve su id). ' +
        'Después se pone como capa quieta con editar_timeline (anadir_capa con ese medio) para hacer una pausa en la imagen.',
      esquema: {
        type: 'object',
        properties: { proyecto: proyectoArg, segundo: { type: 'number', description: 'Segundo de la timeline del cuadro que se congela.' } },
        required: ['proyecto', 'segundo']
      },
      correr: async (args, sesion) => {
        if (!ctx.clip) return fallo('Esta versión de Obsicut no congela cuadros.')
        const p = buscar(args.proyecto)
        const segundo = typeof args.segundo === 'number' && Number.isFinite(args.segundo) ? args.segundo : null
        if (segundo === null) return fallo('Falta «segundo».')
        const u = ubicar(timelineDe(p), segundo)
        if (!u || u.clip.fuente === FUENTE_NEGRO) return fallo('En ese segundo no hay un video del que sacar el cuadro.')
        try {
          const r = await ctx.clip.congelar(p.id, u.clip.fuente, u.tFuente)
          ctx.avisarCambio(r.project, sesion.cliente)
          return ok(`Cuadro congelado: la imagen ${r.medio} está en la biblioteca. Ponla con editar_timeline (anadir_capa con "medio":"${r.medio}", "ancho":1) donde quieras la pausa.`)
        } catch (e) {
          return fallo(e instanceof Error ? e.message : String(e))
        }
      }
    },
    {
      nombre: 'estabilizar_clip',
      descripcion:
        'Estabiliza un clip de video con temblor (cámara en mano, como el estabilizador de Premiere): el tramo que usa el clip sale a la biblioteca estabilizado ' +
        '(con los bordes un poco recortados) y el clip pasa a usarlo, con sus ajustes. El original no se toca. Tarda según lo largo del clip.',
      esquema: {
        type: 'object',
        properties: { proyecto: proyectoArg, clip: { type: 'number', description: 'El número del clip (como sale en ver_proyecto).' } },
        required: ['proyecto', 'clip']
      },
      correr: async (args, sesion) => {
        if (!ctx.clip) return fallo('Esta versión de Obsicut no estabiliza.')
        const p = buscar(args.proyecto)
        const n = typeof args.clip === 'number' ? Math.round(args.clip) : 0
        const c = timelineDe(p).clips[n - 1]
        if (!c) return fallo(`No existe el clip ${args.clip}.`)
        if (c.fuente === FUENTE_NEGRO) return fallo('Ese clip es negro de relleno.')
        if (c.zonas?.length) return fallo('Ese clip tiene zonas tapadas: estabilizar mueve y recorta la imagen y las zonas ya no caerían donde tapan. Quítalas antes (tapar con "quitar") y vuelve a ponerlas después.')
        if (c.fuente !== 'principal' && p.medios?.find((m) => m.id === c.fuente)?.tipo !== 'video') return fallo('Solo se estabiliza un clip de video.')
        try {
          const r = await ctx.clip.estabilizar(p.id, c.fuente, c.entrada, c.salida)
          const actual = ctx.proyectos.get(p.id) ?? p
          const tlActual = timelineDe(actual)
          const ahora = tlActual.clips.find((x) => x.id === c.id)
          if (!ahora) {
            ctx.avisarCambio(r.project, sesion.cliente)
            return fallo('El clip ya no está en la timeline: la toma estabilizada quedó en la biblioteca.')
          }
          // El archivo estabilizado cubre el tramo de antes (con un segundo de margen): si el clip cambió, no cabría.
          if (ahora.zonas?.length) {
            ctx.avisarCambio(r.project, sesion.cliente)
            return fallo('El clip recibió zonas tapadas mientras se estabilizaba: la toma estabilizada quedó en la biblioteca; quítalas y vuelve a pedirlo.')
          }
          if (ahora.fuente !== c.fuente || ahora.entrada < r.desde || ahora.salida > c.salida + 1) {
            ctx.avisarCambio(r.project, sesion.cliente)
            return fallo('El clip cambió mientras se estabilizaba: la toma estabilizada quedó en la biblioteca; vuelve a pedirlo.')
          }
          const tl = cambiarATramo(tlActual, c.id, r.medio, r.desde)
          actual.timeline = tl
          actual.updatedAt = Date.now()
          guardarEdicion(actual, p, sesion)
          return ok(`Listo: el clip ${n} quedó estabilizado (con los bordes un poco recortados). El original sigue en la biblioteca.`)
        } catch (e) {
          return fallo(e instanceof Error ? e.message : String(e))
        }
      }
    },
    {
      nombre: 'seguir_zona',
      descripcion:
        'Hace que una zona tapada (op «tapar» de editar_timeline: difuminar o tapar con negro una cara, una placa) SIGA lo que tapa mientras se mueve por el clip. ' +
        'La zona tiene que estar puesta donde está lo que tapa AL EMPEZAR el clip. Tarda según lo largo del clip. Si la pierde, avisa en qué parte.',
      esquema: {
        type: 'object',
        properties: {
          proyecto: proyectoArg,
          clip: { type: 'number', description: 'El número del clip.' },
          zona: { type: 'number', description: 'El número de la zona del clip (por defecto, la 1; salen en ver_proyecto).' }
        },
        required: ['proyecto', 'clip']
      },
      correr: async (args, sesion) => {
        if (!ctx.clip) return fallo('Esta versión de Obsicut no sigue zonas.')
        const p = buscar(args.proyecto)
        const n = typeof args.clip === 'number' ? Math.round(args.clip) : 0
        const k = (typeof args.zona === 'number' ? Math.round(args.zona) : 1) - 1
        const c = timelineDe(p).clips[n - 1]
        if (!c) return fallo(`No existe el clip ${args.clip}.`)
        const z = c.zonas?.[k]
        if (!z) return fallo(`El clip ${n} no tiene la zona ${k + 1}: ponla antes con editar_timeline («tapar»).`)
        if (z.modo !== 'desenfoque' && z.modo !== 'negro') return fallo('Solo se siguen las zonas de difuminar o tapar con negro.')
        try {
          const base = zonaEn(z, c.entrada)
          const r = await ctx.clip.seguirZona(p.id, c.fuente, { desde: c.entrada, hasta: c.salida, en: c.entrada, x: base.x, y: base.y, ancho: z.ancho, alto: z.alto })
          const actual = ctx.proyectos.get(p.id) ?? p
          const tl0 = timelineDe(actual)
          const clip = tl0.clips.find((x) => x.id === c.id)
          if (!clip?.zonas?.[k] || clip.fuente !== c.fuente || clip.entrada !== c.entrada || clip.salida !== c.salida) return fallo('El clip cambió mientras la seguía: vuelve a pedirlo.')
          const ahora = clip.zonas[k]
          if (ahora.x !== z.x || ahora.y !== z.y || ahora.ancho !== z.ancho || ahora.alto !== z.alto || ahora.modo !== z.modo) return fallo('La zona cambió mientras la seguía: vuelve a pedirlo.')
          actual.timeline = cambiarZonas(tl0, c.id, clip.zonas.map((x, j) => (j === k ? { ...x, recorrido: r.recorrido } : x)))
          actual.updatedAt = Date.now()
          guardarEdicion(actual, p, sesion)
          return ok(r.perdido > 0.2 ? `La zona ${k + 1} del clip ${n} sigue lo que tapa, pero la perdí en el ${Math.round(r.perdido * 100)} % del clip (ahí se queda quieta, y ahí NO tapa). Revísala con ver_cuadro antes de exportar.` : `Listo: la zona ${k + 1} del clip ${n} sigue lo que tapa.`)
        } catch (e) {
          return fallo(e instanceof Error ? e.message : String(e))
        }
      }
    },
    {
      nombre: 'pegar_a_superficie',
      descripcion:
        'Hace que una capa pegada ("esquinas" en cambiar_capa) siga su superficie si la cámara se mueve. Las esquinas deben calzar en «en»; míralas con ver_cuadro.',
      esquema: {
        type: 'object',
        properties: {
          proyecto: proyectoArg,
          capa: { type: 'number', description: 'capa_n en ver_proyecto.' },
          en: { type: 'number', description: 'Segundo en que las esquinas calzan (por defecto, el inicio de la capa).' }
        },
        required: ['proyecto', 'capa']
      },
      correr: async (args, sesion) => {
        if (!ctx.clip?.pegarSuperficie) return fallo('Esta versión de Obsicut no sigue superficies.')
        const p = buscar(args.proyecto)
        const n = typeof args.capa === 'number' ? Math.round(args.capa) : 0
        const tl = timelineDe(p)
        const c = tl.capas?.[n - 1]
        if (!c) return fallo(`No existe la capa ${args.capa}.`)
        if (!c.esquinas) return fallo(`La capa ${n} no está pegada a una superficie: ponle antes "esquinas" con cambiar_capa.`)
        const en = typeof args.en === 'number' && Number.isFinite(args.en) ? args.en : c.inicio
        const q = pedidoSuperficie(tl, c, en)
        if (!q) return fallo('Debajo de la capa, en ese segundo, tiene que haber un clip de video.')
        try {
          const r = await ctx.clip.pegarSuperficie(p.id, q.clip.fuente, { desde: q.desde, hasta: q.hasta, en: q.en, esquinas: q.esquinas })
          const actual = ctx.proyectos.get(p.id) ?? p
          const tl0 = timelineDe(actual)
          const ahora = tl0.capas?.find((x) => x.id === c.id)
          if (!ahora || ahora.inicio !== c.inicio || ahora.duracion !== c.duracion || JSON.stringify(ahora.esquinas) !== JSON.stringify(c.esquinas)) return fallo('La capa cambió mientras seguía la superficie: vuelve a pedirlo.')
          const nueva = pegarConEsquinas(tl0, c.id, r.recorrido, { entrada: q.clip.entrada, inicio: q.inicio, velocidad: q.clip.velocidad }, duracionesDeMedios(actual.medios))
          if (nueva === tl0) return fallo('No encontré la superficie en el tramo de la capa.')
          actual.timeline = nueva
          actual.updatedAt = Date.now()
          guardarEdicion(actual, p, sesion)
          return ok(
            r.perdido > 0.2
              ? `La capa ${n} sigue la superficie, pero la perdí en el ${Math.round(r.perdido * 100)} % del tramo (ahí se queda quieta). Revísala con ver_cuadro antes de exportar.`
              : `Listo: la capa ${n} va pegada a la superficie y la sigue.`
          )
        } catch (e) {
          return fallo(e instanceof Error ? e.message : String(e))
        }
      }
    },
    {
      nombre: 'buscar_letra',
      soloLee: true,
      descripcion:
        'Letras para los textos. Sin «consulta»: las que ya hay (las 55 libres que trae Obsicut con su id, y las de la biblioteca del usuario). ' +
        'Con «consulta» (palabras como «handwritten», «bold», «script», «playful», «vintage», «techno», «elegant», o parte del nombre): busca en Google Fonts (solo letras libres) ' +
        'y devuelve familias para bajar con traer_letra. Para copiar la letra de un video: compárala con lo que ves y busca por su carácter (grosor, remates, manuscrita o recta).',
      esquema: { type: 'object', properties: { consulta: { type: 'string' } } },
      correr: async (args) => {
        const q = texto(args.consulta)
        if (!q) {
          const porCategoria = new Map<string, string[]>()
          for (const l of LETRAS_LIBRES) porCategoria.set(l.categoria, [...(porCategoria.get(l.categoria) ?? []), l.id])
          const propias = listarBiblioteca()
          return ok(
            `Letras de Obsicut (usa el id en "fuente"; las de siempre: normal, fina, ligera, gruesa, negra, impacto, elegante, cursiva, titular, maquina):\n` +
              [...porCategoria].map(([c, ids]) => `${c}: ${ids.join(', ')}`).join('\n') +
              (propias.length ? `\nBiblioteca del usuario: ${propias.map((l) => `${l.id} = ${l.nombre}`).join(', ')}` : '')
          )
        }
        try {
          const r = await buscarGoogle(q)
          if (!r.length) return ok('Google Fonts no tiene nada con esas palabras. Prueba con otras (en inglés).')
          return ok(`Google Fonts (bájala con traer_letra):\n${r.map((f) => `- ${f.familia} (${f.etiquetas.join(', ')})`).join('\n')}`)
        } catch (e) {
          return fallo(e instanceof Error ? e.message : String(e))
        }
      }
    },
    {
      nombre: 'traer_letra',
      descripcion:
        'Baja una letra libre de Google Fonts (por su nombre exacto, de buscar_letra) y la guarda para siempre en la biblioteca del usuario. ' +
        'Con «proyecto» también la deja lista en ese proyecto: devuelve su id para "fuente" en anadir_texto o cambiar_texto. Solo letras libres: nada de CapCut ni de pago.',
      esquema: {
        type: 'object',
        properties: {
          familia: { type: 'string', description: 'Nombre exacto, p. ej. «Bebas Neue».' },
          peso: { type: 'number', description: '100 a 900 (400 normal, 700 negrita). Por defecto 400.' },
          cursiva: { type: 'boolean' },
          proyecto: { type: 'string', description: 'El id o nombre del proyecto donde usarla (opcional).' }
        },
        required: ['familia']
      },
      correr: async (args, sesion) => {
        try {
          const p = args.proyecto ? buscar(args.proyecto) : null
          const l = await traerGoogle(texto(args.familia), typeof args.peso === 'number' ? args.peso : 400, args.cursiva === true)
          if (!p) return ok(`Guardada en la biblioteca: ${l.id} = ${l.nombre}. Para usarla pasa "proyecto" otra vez o elígela en el editor.`)
          const letra = letraDeBibliotecaParaProyecto(ctx.proyectos.carpeta(p.id), l.id)
          if (!letra) return fallo('Se guardó en la biblioteca, pero no pude copiarla al proyecto.')
          const actual = ctx.proyectos.get(p.id) ?? p
          const tl = timelineDe(actual)
          actual.timeline = { ...tl, letras: [...(tl.letras ?? []).filter((x) => x.id !== letra.id), letra] }
          actual.updatedAt = Date.now()
          guardarEdicion(actual, p, sesion)
          return ok(`Lista: "fuente": "${letra.id}" (${letra.nombre}). Queda en la biblioteca del usuario para todos sus proyectos.`)
        } catch (e) {
          return fallo(e instanceof Error ? e.message : String(e))
        }
      }
    },
    {
      nombre: 'biblioteca_visual',
      descripcion: 'Biblioteca entre chats. ver admite buscar por nombre o etiqueta. guardar combina capas superiores y textos desde 1. guardar_estilo copia una capa sin medio. aplicar_estilo usa recurso=nombre. insertar usa recurso=id, inicio en s, duracion para bandas-cine y rotulos en orden. cuadricula distribuye capas simultáneas en columnas, con animar opcional.',
      esquema: {
        type: 'object', required: ['accion'], properties: {
          accion: { type: 'string', enum: ['ver','guardar','guardar_estilo','aplicar_estilo','insertar','cuadricula'] },
          columnas: { type: 'integer', minimum: 1 }, animar: { type: 'boolean' },
          proyecto: proyectoArg, recurso: { type: 'string' }, nombre: { type: 'string' },
          inicio: { type: 'number' }, duracion: { type: 'number' },
          buscar: { type: 'string' },
          etiquetas: { type: 'array', items: { type: 'string' } },
          rotulos: { type: 'array', items: { type: 'string' } },
          textos: { type: 'array', items: { type: 'integer' } }, capas: { type: 'array', items: { type: 'integer' } }
        }
      },
      correr: async (args, sesion) => {
        try {
          const datos = catalogo()
          const estilos = [...estilosCapaIncluidos, ...datos.estilos]
          if (args.accion === 'ver') {
            const recursos = args.buscar ? buscarRecursos(datos.recursos, texto(args.buscar)).slice(0, 10) : datos.recursos
            return ok(JSON.stringify({ estilos: estilos.map(x => x.nombre), recursos }))
          }
          const p = buscar(args.proyecto)
          comprobar(sesion, p)
          const tl = timelineDe(p)
          const carpeta = ctx.proyectos.carpeta(p.id)
          const capas = seleccionar(args.capas, tl.capas ?? [])
          const textos = seleccionar(args.textos, tl.textos)
          if (args.accion === 'guardar') return ok(guardarPiezas(texto(args.nombre), { capas, textos, letras: tl.letras }, p.medios ?? [], carpeta, false, args.etiquetas as string[] | undefined))
          if (args.accion === 'guardar_estilo') {
            if (capas.length !== 1) return fallo('Elige una capa.')
            guardarCapa({ nombre: texto(args.nombre), plantilla: plantillaDeCapa(capas[0]) })
            return ok('Estilo guardado.')
          }
          let timeline = tl
          let medios = p.medios ?? []
          if (args.accion === 'cuadricula') {
            timeline = cuadriculaCapas(tl, capas.map(c => c.id), medios, p.source.width / p.source.height, Number(args.columnas ?? 2), args.animar === true)
          } else if (args.accion === 'aplicar_estilo') {
            const e = estilos.find(e => e.nombre === args.recurso)
            if (!e || !capas.length) return fallo('Elige un estilo y sus capas.')
            timeline = estiloEnCapas(tl, capas.map(c => c.id), e.plantilla, medios)
          } else if (args.accion === 'insertar') {
            if (typeof args.inicio !== 'number') return fallo('Falta el inicio en segundos.')
            const entrega = prepararRecurso(p, carpeta, texto(args.recurso), typeof args.duracion === 'number' ? args.duracion : undefined, undefined, args.rotulos as string[] | undefined)
            timeline = insertarPiezas(tl, entrega.piezas, args.inicio)
            medios = entrega.medios
          } else return fallo('Acción desconocida.')
          guardarEdicion({ ...p, timeline, medios, updatedAt: Date.now() }, p, sesion)
          return ok('Listo. Las capas y los textos siguen editables.')
        } catch (e) { return fallo(String(e)) }
      }
    },
    {
      nombre: 'plantilla_texto',
      descripcion:
        'Plantillas de texto: el estilo completo de un rótulo (letra, color, caja, borde, sombra, brillo, cómo entra y sale) guardado para todos los proyectos del usuario, como las de CapCut. ' +
        '«accion»: ver (lista), guardar, aplicar o borrar. guardar: «nombre» y, o «desde_texto» (el número de un rótulo de «proyecto», con su estilo tal cual), o los campos a mano ' +
        '(fuente, color, sin_caja, caja, contorno, color_contorno, sombra, color_sombra, brillo, color_brillo, mayusculas, espaciado, animacion, pintado, color_clave, bucle). ' +
        'aplicar: «proyecto», «plantilla» (id o nombre) y «textos» (números de rótulo). Reutiliza las curvas a la duración de cada título. Para cine-fondo, separa antes a la persona.',
      esquema: {
        type: 'object',
        properties: {
          accion: { type: 'string', enum: ['ver', 'guardar', 'aplicar', 'borrar'] },
          proyecto: { type: 'string' },
          nombre: { type: 'string' },
          plantilla: { type: 'string' },
          desde_texto: { type: 'number' },
          textos: { type: 'array', items: { type: 'number' } },
          fuente: { type: 'string' },
          color: { type: 'string' },
          sin_caja: { type: 'boolean' },
          caja: { type: 'string' },
          contorno: { type: 'number' },
          color_contorno: { type: 'string' },
          sombra: { type: 'number' },
          color_sombra: { type: 'string' },
          brillo: { type: 'number' },
          color_brillo: { type: 'string' },
          mayusculas: { type: 'boolean' },
          espaciado: { type: 'number' },
          animacion: { type: 'string' },
          pintado: { type: 'string' },
          color_clave: { type: 'string' },
          bucle: { type: 'string' }
        },
        required: ['accion']
      },
      correr: async (args, sesion) => {
        try {
          const accion = texto(args.accion)
          if (accion === 'ver') {
            const l = leerEstilosTexto()
            const incluidos = EFECTOS_TEXTO.map(e => `${e.id} · ${e.nombre}`).join('\n')
            const propios = l.map(e => {
              if (e.id.startsWith('auto-')) return e.id + ' · ' + e.nombre
              const { claves, ...efectos } = e.movimiento ?? {}
              return `- ${e.id} · ${e.nombre}: ${JSON.stringify({ ...e.pinta, ...efectos, curvas: claves && Object.keys(claves) })}`
            })
            return ok([...propios, 'Incluidos en Obsicut', incluidos].join('\n'))
          }
          if (accion === 'borrar') {
            const e = buscarEstiloTexto(texto(args.plantilla))
            if (!e) return fallo('No encuentro esa plantilla (míralas con accion «ver»).')
            if (EFECTOS_TEXTO.some(x => x.id === e.id)) return fallo('Los efectos incluidos son de solo lectura.')
            borrarEstiloTexto(e.id)
            return ok(`Borrada: ${e.nombre}.`)
          }
          if (accion === 'guardar') {
            let pinta: object
            let movimiento: object
            if (typeof args.desde_texto === 'number') {
              const p = buscar(args.proyecto)
              const t = timelineDe(p).textos[Math.round(args.desde_texto) - 1]
              if (!t) return fallo(`No existe el texto ${args.desde_texto}.`)
              pinta = pintaDeTexto(t)
              movimiento = movimientoDeTexto(t)
              // Una letra propia del proyecto pasa también a la biblioteca: así la plantilla sirve en otros proyectos.
              const propia = t.fuente && esIdLetra(t.fuente) ? timelineDe(p).letras?.find((x) => x.id === t.fuente) : undefined
              if (propia) agregarABiblioteca(join(ctx.proyectos.carpeta(p.id), propia.archivo))
            } else {
              const crudo: Record<string, unknown> = {
                fuente: args.fuente, color: args.color, sinCaja: args.sin_caja, caja: args.caja, contorno: args.contorno, colorContorno: args.color_contorno,
                sombra: args.sombra, colorSombra: args.color_sombra, brillo: args.brillo, colorBrillo: args.color_brillo, mayusculas: args.mayusculas,
                espaciado: args.espaciado, animacion: args.animacion, pintado: args.pintado, colorClave: args.color_clave, bucle: args.bucle
              }
              for (const k of Object.keys(crudo)) if (crudo[k] === undefined) delete crudo[k]
              // Valores neutros explícitos (fuente «normal», color blanco…) son una plantilla válida: solo se rechaza si no vino ningún campo.
              if (!Object.keys(crudo).length) return fallo('La plantilla quedó vacía: dame campos de estilo o «desde_texto».')
              pinta = pintaDeTexto(crudo)
              movimiento = movimientoDeTexto(crudo)
              // Una letra con id «letra-…» tiene que estar ya en la biblioteca, o venir de un proyecto que la tenga (se copia a la biblioteca).
              const f = (pinta as { fuente?: string }).fuente
              if (f && esIdLetra(f) && !listarBiblioteca().some((l) => l.id === f)) {
                const propia = args.proyecto ? timelineDe(buscar(args.proyecto)).letras?.find((x) => x.id === f) : undefined
                if (!propia || !agregarABiblioteca(join(ctx.proyectos.carpeta(buscar(args.proyecto).id), propia.archivo))) return fallo(`La letra ${f} no está en la biblioteca: bájala con traer_letra o pasa "proyecto" donde esté.`)
              }
            }
            if (!Object.keys(pinta).length && !Object.keys(movimiento).length && typeof args.desde_texto !== 'number') return fallo('Esos valores son los de siempre: no hay nada que guardar.')
            const lista = guardarEstiloTexto(texto(args.nombre) || 'Mi plantilla', pinta, movimiento)
            const e = lista[0]
            return ok(`Guardada: ${e.id} = «${e.nombre}» (aparece en Estilos del texto, pestaña «Míos»).`)
          }
          if (accion === 'aplicar') {
            const e = buscarEstiloTexto(texto(args.plantilla))
            if (!e) return fallo('No encuentro esa plantilla (míralas con accion «ver»).')
            const p = buscar(args.proyecto)
            let tl = timelineDe(p)
            const numeros = Array.isArray(args.textos) ? args.textos.filter((n): n is number => typeof n === 'number') : []
            const ids = numeros.map((n) => tl.textos[Math.round(n) - 1]?.id)
            if (!numeros.length || ids.some((i) => !i)) return fallo('Dime «textos»: los números de rótulo que existen (míralos con ver_proyecto).')
            if (tl.pistas?.texto?.bloqueada || numeros.some(n => tl.textos[Math.round(n) - 1]?.bloqueado)) {
              return fallo('La pista o uno de los textos está bloqueado. Desbloquéalo antes de aplicar la plantilla.')
            }
            let pinta = e.pinta
            const f = pinta.fuente
            if (f && esIdLetra(f) && !(tl.letras ?? []).some((l) => l.id === f)) {
              const letra = letraDeBibliotecaParaProyecto(ctx.proyectos.carpeta(p.id), f)
              if (letra) tl = { ...tl, letras: [...(tl.letras ?? []), letra] }
              else pinta = { ...pinta, fuente: undefined }
            }
            for (const id of ids as string[]) tl = ponerPlantillaTexto(tl, id, pinta, e.movimiento ?? {})
            const actual = ctx.proyectos.get(p.id) ?? p
            actual.timeline = tl
            actual.updatedAt = Date.now()
            guardarEdicion(actual, p, sesion)
            return ok(`Plantilla «${e.nombre}» puesta en ${numeros.length === 1 ? `el texto ${numeros[0]}` : `${numeros.length} textos`}.`)
          }
          return fallo('«accion» es ver, guardar, aplicar o borrar.')
        } catch (e) {
          return fallo(e instanceof Error ? e.message : String(e))
        }
      }
    },
    {
      nombre: 'cargar_lut',
      descripcion:
        'Pone un LUT de color (.cube, 3D) del equipo en un clip, o en todos: se copia al proyecto. Para cambiar la intensidad después o copiarlo a otros clips usa la op «lut» de editar_timeline.',
      esquema: {
        type: 'object',
        properties: {
          proyecto: proyectoArg,
          ruta: { type: 'string', description: 'Ruta completa del archivo .cube.' },
          clip: { type: 'number', description: 'El número del clip; sin él, todos.' },
          intensidad: { type: 'number', description: '0 a 1 (por defecto 1).' }
        },
        required: ['proyecto', 'ruta']
      },
      correr: async (args, sesion) => {
        if (!ctx.clip) return fallo('Esta versión de Obsicut no carga LUTs.')
        const p = buscar(args.proyecto)
        const ruta = texto(args.ruta)
        if (!ruta || !/\.cube$/i.test(ruta) || !existsSync(ruta)) return fallo('No encuentro ese LUT (tiene que ser un archivo .cube).')
        const info = statSync(ruta)
        if (!info.isFile() || info.size > 64 * 1024 * 1024) return fallo('Ese LUT no se puede usar: tiene que ser un archivo .cube de menos de 64 MB.')
        const tl = timelineDe(p)
        const n = typeof args.clip === 'number' ? Math.round(args.clip) : null
        const destino = n === null ? null : tl.clips[n - 1]
        if (n !== null && !destino) return fallo(`No existe el clip ${args.clip}.`)
        const r = ctx.clip.cargarLut(p.id, ruta)
        if (!r.ok) return fallo(r.error)
        const intensidad = typeof args.intensidad === 'number' && Number.isFinite(args.intensidad) ? Math.max(0, Math.min(1, args.intensidad)) : 1
        const actual = ctx.proyectos.get(p.id) ?? p
        actual.timeline = ponerLut(timelineDe(actual), destino ? destino.id : null, { ...r.lut, intensidad })
        actual.updatedAt = Date.now()
        guardarEdicion(actual, p, sesion)
        return ok(`LUT «${r.lut.nombre}» puesto ${destino ? `en el clip ${n}` : 'en todos los clips'} al ${Math.round(intensidad * 100)} %.`)
      }
    },
    {
      nombre: 'abrir_en_recorte',
      descripcion: 'Trae Obsicut al frente con un proyecto abierto en el editor, o con una creación y su chat, para que el usuario lo vea.',
      esquema: { type: 'object', properties: { proyecto: proyectoArg, creacion: creacionArg } },
      correr: async (args) => {
        if (texto(args.creacion)) {
          const c = buscarCreacion(args.creacion)
          ctx.abrirCreacionEnApp(c.id)
          return ok(`La creación «${c.nombre}» está abierta en Obsicut.`)
        }
        const p = buscar(args.proyecto)
        ctx.abrirEnApp(p.id)
        return ok(`«${p.name}» está abierto en Obsicut.`)
      }
    },
    ...herramientasDeCrear()
  ]
  if (!opciones.proyecto) return herramientas
  // Lista explícita. Las nuevas herramientas globales no se heredan en el chat.
  const delEditor = new Set([
    'ver_proyecto', 'ver_cuadro', 'revisar_video', 'analizar_video', 'ayuda_operaciones', 'editar_timeline',
    'agregar_medios', 'reemplazar_video', 'subtitulos_de_voz', 'guardar_estilo', 'separar_audio', 'poner_audio', 'anadir_pieza', 'crear_animacion', 'revisar_audio', 'ver_sonidos',
    'buscar_sonidos', 'buscar_sonidos_ia', 'crear_sonido', 'oir_sonido', 'quitar_fondo', 'animar_capa',
    'transcribir', 'exportar', 'ver_trabajo', 'escena_3d', 'personajes_3d', 'crear_3d', 'blender', 'congelar_cuadro', 'estabilizar_clip', 'seguir_zona', 'pegar_a_superficie',
    'buscar_letra', 'traer_letra', 'plantilla_texto', 'biblioteca_visual', 'cargar_lut', 'ver_voces', 'probar_voz',
    'generar_con_flow', 'editar_imagen_con_flow', 'separar_en_capas', 'tomas_cinematograficas',
    'editar_video_con_flow', 'ver_efectos', 'animar_con_camara', 'recuperar_de_flow'
  ])
  return herramientas.filter(h => delEditor.has(h.nombre)).map(h => ({
    ...h, correr: async (args, sesion, avisar) => {
      if (args.proyecto !== undefined && args.proyecto !== opciones.proyecto) return fallo('Sólo puedes acceder al proyecto de este turno.')
      if (h.nombre === 'analizar_video' && args.archivo) return fallo('Usa un medio del proyecto para analizarlo.')
      return h.correr(args, sesion, avisar)
    }
  }))

  /** Fase 6.3: crear un video con el agente de Obsicut, la voz y Flow (con confirmación del gasto). */
  function herramientasDeCrear(): HerramientaMcp[] {
    return [
      {
        nombre: 'ver_voces',
        descripcion: 'Las voces de Gemini para narrar (id y cómo suena), la que usa el usuario por defecto, con qué voz se narró cada proyecto (para seguir con la de una serie o marca), si tiene la voz conectada y qué muestras ya hay para oír.',
        esquema: { type: 'object', properties: {} },
        soloLee: true,
        correr: async () => {
          const muestras = existsSync(ctx.voz.carpetaMuestras) ? readdirSync(ctx.voz.carpetaMuestras) : []
          const lineas = [
            (await ctx.voz.conectada()) ? 'La voz está conectada.' : 'La voz NO está conectada (Ajustes → Voz en Obsicut): no se puede generar narración.',
            `Por defecto: ${await ctx.voz.porDefecto()}.`,
            ...vocesDeProyectos(),
            '',
            ...VOCES_GEMINI.map((v) => {
              const m = muestras.find((n) => n === `${v.id}.wav`)
              return `- ${v.id}: ${v.descripcion}${m ? ` · muestra: ${join(ctx.voz.carpetaMuestras, m)}` : ''}`
            }),
            '',
            'Para oír una que no tiene muestra: probar_voz.'
          ]
          return ok(lineas.join('\n'))
        }
      },
      {
        nombre: 'probar_voz',
        descripcion: 'Genera una muestra corta de una voz de Gemini (un WAV para que el usuario la oiga) y devuelve su ruta. Cada voz se genera una sola vez; después sale gratis.',
        esquema: {
          type: 'object',
          properties: {
            voz: { type: 'string', description: 'El id de la voz (ver_voces).' },
            confirmacion: confirmacionArg
          },
          required: ['voz']
        },
        correr: async (args) => {
          const voz = VOCES_GEMINI.find((v) => v.id.toLowerCase() === texto(args.voz).toLowerCase())
          if (!voz) return fallo(`No conozco la voz «${texto(args.voz)}». Mira ver_voces.`)
          const ruta = join(ctx.voz.carpetaMuestras, `${voz.id}.wav`)
          if (existsSync(ruta)) return ok(`Muestra de ${voz.id} (${voz.descripcion}): ${ruta}`)
          if (!(await ctx.voz.conectada())) return fallo('No hay voz conectada: el usuario tiene que conectarla en Obsicut, Ajustes → Voz.')
          const clave = `muestra:${voz.id}`
          if (!confirmado(clave, args)) return pedirPermiso(clave, `una muestra de unos 8 segundos con la voz ${voz.id} (poca cuota de tu cuenta de voz de Gemini).`)
          mkdirSync(ctx.voz.carpetaMuestras, { recursive: true })
          try {
            await ctx.voz.generar(textoMuestra(voz.id), voz.id, ruta)
          } catch (e) {
            rmSync(ruta, { force: true })
            return fallo(`No pude generar la muestra: ${e instanceof Error ? e.message : String(e)}`)
          }
          return ok(`Muestra de ${voz.id} (${voz.descripcion}): ${ruta}`)
        }
      },
      {
        nombre: 'crear_video',
        descripcion:
          'Empieza un video nuevo con el agente de Obsicut (el mismo de la caja de crear de la app): mira el material, conversa el plan ' +
          'y, con «Hazlo», arma el video y lo entrega editable en el editor. Vuelve al momento: el agente trabaja solo y tarda minutos; ' +
          'sigue con ver_creacion. Con "directo": true empieza el video sin esperar el «Hazlo». La voz y los clips de Flow gastan: ' +
          'la primera llamada devuelve el costo y un código de confirmación.',
        esquema: {
          type: 'object',
          properties: {
            peticion: { type: 'string', description: 'Qué video quiere el usuario, con sus palabras (tema, tono, para quién, dónde se publica).' },
            formato: { type: 'string', enum: ['vertical', 'horizontal'], description: 'vertical 9:16 (TikTok, Reels, Shorts) u horizontal 16:9 (YouTube). Por defecto, vertical.' },
            duracion: { type: 'number', description: `Segundos (hasta ${MAX_DURACION_S}; más de 240, por capítulos). Si no, el material.` },
            archivos: { type: 'array', items: { type: 'string' }, description: 'Rutas completas de fotos, videos, audios, carpetas o .zip con el material.' },
            voz: { type: 'string', description: 'Id de una voz de Gemini para narrar (ver_voces). Sin esto, va sin narración (o con el audio que traiga el material).' },
            imagenes: { type: 'boolean', description: 'Que pueda generar imágenes (sin créditos).' },
            clips: { type: 'boolean', description: 'Que pueda generar clips (gastan créditos).' },
            modelo_clips: { type: 'string', description: `Modelo de los clips: ${modelosVideoVigentes().join(', ')}, ${MODELO_MUSE_VIDEO}.` },
            directo: { type: 'boolean', description: 'Empezar el video sin esperar el «Hazlo» (el agente decide lo que dude).' },
            estilo: { type: 'string', description: `La tarjeta de estilo, como en la caja de crear (por defecto, libre): ${ESTILOS.map((e) => e.id).join(', ')}, o una propia del usuario: cat-<id> (las de guardar_estilo y la sección Estilos).` },
            agente: { type: 'string', enum: ['claude', 'codex', 'gemini', 'kimi', 'opencode', 'antigravity', 'muse'], description: 'Qué agente conectado hace el video (por defecto, el activo de la app). Ej.: "claude".' },
            modelo: { type: 'string', description: 'El modelo de ese agente, como lo nombra él (Claude: "opus", "sonnet", "haiku"; Codex: su slug). Sin él, el suyo de siempre.' },
            esfuerzo: { type: 'string', description: 'Cuánto piensa el modelo, si lo admite: low, medium, high, xhigh o max. Ej.: "medium".' },
            confirmacion: confirmacionArg
          },
          required: ['peticion']
        },
        correr: async (args) => {
          const peticion = texto(args.peticion).slice(0, TOPE_PETICION)
          if (!peticion) return fallo('Falta «peticion»: qué video quiere el usuario.')
          const archivos = (Array.isArray(args.archivos) ? args.archivos : []).filter((r): r is string => typeof r === 'string' && r.trim() !== '').map((r) => r.trim())
          const faltan = archivos.filter((r) => !existsSync(r))
          if (faltan.length) return fallo(`No encuentro: ${faltan.join(', ')}`)
          let vozElegida: string | undefined
          if (texto(args.voz)) {
            vozElegida = VOCES_GEMINI.find((v) => v.id.toLowerCase() === texto(args.voz).toLowerCase())?.id
            if (!vozElegida) return fallo(`No conozco la voz «${texto(args.voz)}». Mira ver_voces.`)
            if (!(await ctx.voz.conectada())) return fallo('No hay voz conectada en Obsicut (Ajustes → Voz): crea el video sin "voz" o pide al usuario que la conecte.')
          }
          const quiereFlow = args.imagenes === true || args.clips === true
          const modeloVideo = texto(args.modelo_clips)
          const clipsMuse = args.clips === true && esMuse(modeloVideo)
          if (clipsMuse && !ctx.flow.muse?.()) return fallo('Muse no está conectado: el usuario lo conecta en Obsicut, Ajustes → Agentes.')
          if ((args.imagenes === true || (args.clips === true && !clipsMuse)) && !ctx.flow.conectado()) return fallo('No hay cuentas de Google Flow conectadas (Ajustes → Google Flow en Obsicut): créalo sin imágenes ni clips o pide al usuario que la conecte.')
          if (modeloVideo && modeloVideo !== MODELO_MUSE_VIDEO && !modelosVideoVigentes().includes(modeloVideo)) return fallo(`Modelo de clips desconocido. Usa uno de: ${[...modelosVideoVigentes(), MODELO_MUSE_VIDEO].join(', ')}.`)
          const flow = quiereFlow ? { imagenes: args.imagenes === true, videos: args.clips === true, ...(modeloVideo ? { modeloVideo } : {}) } : undefined
          const duracion = typeof args.duracion === 'number' && args.duracion > 0 ? Math.min(MAX_DURACION_S, Math.round(args.duracion)) : 0
          const gasto = gastoDeCreacion({ vozElegida, flow, duracion: duracionPedida({ peticion, duracion }) })
          const clave = `crear:${JSON.stringify({ ...args, confirmacion: undefined })}`
          if (gasto && !confirmado(clave, args)) return pedirPermiso(clave, `${gasto}. Además el agente usa el plan de tu agente (Claude Code, Codex…).`)
          // Quién lo hace: un agente, su modelo y su esfuerzo (como en «Modelo» de la caja de crear).
          const agentes = ['claude', 'codex', 'gemini', 'kimi', 'opencode', 'antigravity', 'muse'] as const
          const agente = agentes.find((a) => a === args.agente)
          if (args.agente !== undefined && !agente) return fallo(`Agente desconocido. Usa uno de: ${agentes.join(', ')}.`)
          const seguro = (v: unknown) => (typeof v === 'string' && ID_SEGURO.test(v.trim()) ? v.trim() : undefined)
          if ((args.modelo !== undefined && !seguro(args.modelo)) || (args.esfuerzo !== undefined && !seguro(args.esfuerzo))) return fallo('Modelo o esfuerzo con caracteres no válidos.')
          if (!agente && (args.modelo !== undefined || args.esfuerzo !== undefined)) return fallo('Para elegir modelo o esfuerzo di también "agente".')
          const eleccion = agente ? { agente, ...(seguro(args.modelo) ? { modelo: seguro(args.modelo) } : {}), ...(seguro(args.esfuerzo) ? { esfuerzo: seguro(args.esfuerzo) } : {}) } : undefined
          // La tarjeta de estilo, como en la caja de crear (libre si no la dice).
          const estilo = args.estilo === undefined ? 'libre' : typeof args.estilo === 'string' && estiloPorId(args.estilo).id === args.estilo ? args.estilo : undefined
          if (!estilo) return fallo(`No conozco la tarjeta «${String(args.estilo)}». Usa una de: ${ESTILOS.map((e) => e.id).join(', ')} o una propia (cat-<id>, las de guardar_estilo).`)
          const c = await ctx.creaciones.nueva({
            peticion,
            estilo,
            formato: args.formato === 'horizontal' ? 'horizontal' : 'vertical',
            duracion,
            adjuntos: archivos,
            modo: 'agente',
            ...(flow ? { flow } : {}),
            ...(vozElegida ? { vozElegida } : {}),
            ...(args.directo === true ? { directo: true } : {}),
            ...(eleccion ? { tareas: { guion: eleccion, video: eleccion } } : {})
          })
          if (gasto) recordarGasto(c, gasto)
          ctx.charlar(c.id)
          return ok(
            `Creación «${c.nombre}» empezada (id ${c.id})${eleccion ? `, con ${eleccion.agente}${eleccion.modelo ? ` · ${eleccion.modelo}` : ''}${eleccion.esfuerzo ? ` · esfuerzo ${eleccion.esfuerzo}` : ''} (si ese agente no está conectado, lo hace el activo)` : ''}. El agente de Obsicut está mirando el material y preparando ${args.directo === true ? 'el plan y luego el video' : 'el plan'}: ` +
              'tarda unos minutos. Mira cómo va con ver_creacion (espera un par de minutos entre consultas). El usuario también lo ve en Obsicut (abrir_en_recorte).'
          )
        }
      },
      {
        nombre: 'ver_creacion',
        descripcion: 'Cómo va una creación: si el agente sigue trabajando (y en qué), su plan con los pasos hechos, lo último de la conversación con las opciones que propone y el video entregado.',
        esquema: { type: 'object', properties: { creacion: creacionArg, mensajes: { type: 'number', description: 'Cuántos mensajes recientes mostrar (por defecto 8).' } }, required: ['creacion'] },
        soloLee: true,
        correr: async (args) => {
          const c = buscarCreacion(args.creacion)
          const n = typeof args.mensajes === 'number' ? Math.max(1, Math.min(40, Math.round(args.mensajes))) : 8
          return ok(describirCreacion(c, n))
        }
      },
      {
        nombre: 'hablar_con_agente',
        descripcion:
          'Le escribe al agente de una creación (la charla del plan): contestar sus preguntas, elegir una de sus opciones o pedir otra idea. ' +
          'Vuelve al momento; su respuesta sale en ver_creacion. Para empezar el video usa hacer_video.',
        esquema: {
          type: 'object',
          properties: { creacion: creacionArg, mensaje: { type: 'string', description: 'Lo que dice el usuario.' }, confirmacion: confirmacionArg },
          required: ['creacion', 'mensaje']
        },
        correr: async (args) => {
          const c = buscarCreacion(args.creacion)
          const msg = texto(args.mensaje)
          if (!msg) return fallo('Falta «mensaje».')
          if (ctx.trabajando(c.id)) return fallo('El agente sigue trabajando: espera (ver_creacion) o páralo con parar_agente.')
          const permiso = permisoDeCreacion(c, 'hablar', args)
          if (permiso) return permiso
          ctx.charlar(c.id, msg)
          return ok('Mensaje enviado. El agente está pensando: mira su respuesta con ver_creacion en un par de minutos.')
        }
      },
      {
        nombre: 'hacer_video',
        descripcion:
          '«Hazlo»: el agente de la creación arma el video según el plan (o, si ya hay video, aplica el cambio que pidas rehaciéndolo). ' +
          'Tarda varios minutos; vuelve al momento y lo sigues con ver_creacion. Con "seguir": true continúa una creación en pausa por el límite de uso. ' +
          'Para retoques pequeños sobre un video hecho es mejor pasar_al_editor y editar_timeline (no rehace nada).',
        esquema: {
          type: 'object',
          properties: {
            creacion: creacionArg,
            cambio: { type: 'string', description: 'Solo si ya hay video: qué cambiar al rehacerlo.' },
            seguir: { type: 'boolean', description: 'Seguir donde iba tras el límite de uso.' },
            confirmacion: confirmacionArg
          },
          required: ['creacion']
        },
        correr: async (args) => {
          const c = buscarCreacion(args.creacion)
          if (ctx.trabajando(c.id)) return fallo('El agente ya está trabajando: espera (ver_creacion) o páralo con parar_agente.')
          const permiso = permisoDeCreacion(c, 'hacer', args)
          if (permiso) return permiso
          if (args.seguir === true) {
            if (!c.agente?.pausa) return fallo('Esa creación no está en pausa.')
            ctx.seguir(c.id)
            return ok('Sigue donde iba. Míralo con ver_creacion.')
          }
          if (!c.agente?.plan && !c.salida) return fallo('Todavía no hay plan: espera a que el agente lo proponga (ver_creacion) o háblale con hablar_con_agente.')
          const cambio = texto(args.cambio)
          ctx.hacer(c.id, cambio || 'Hazlo')
          return ok(`${c.salida ? 'El agente está rehaciendo el video' : 'El agente está haciendo el video'}: suele tardar de 5 a 20 minutos. Míralo con ver_creacion (cada pocos minutos).`)
        }
      },
      {
        nombre: 'parar_agente',
        descripcion: 'Para al agente de una creación (lo que ya hizo queda; la versión anterior del video sigue intacta).',
        esquema: { type: 'object', properties: { creacion: creacionArg }, required: ['creacion'] },
        correr: async (args) => {
          const c = buscarCreacion(args.creacion)
          return ctx.parar(c.id) ? ok('Parado.') : ok('No estaba trabajando.')
        }
      },
      {
        nombre: 'pasar_al_editor',
        descripcion:
          'Abre el video entregado de una creación como proyecto del editor (pistas separadas cuando hay receta editable) y devuelve su id, ' +
          'para verlo con ver_proyecto y retocarlo con editar_timeline. Si ya existía, deja la nueva versión para revisión.',
        esquema: { type: 'object', properties: { creacion: creacionArg }, required: ['creacion'] },
        correr: async (args, sesion) => {
          const c = buscarCreacion(args.creacion)
          if (ctx.trabajando(c.id)) return fallo('El agente sigue trabajando: espera a que entregue (ver_creacion).')
          if (!c.salida) return fallo('Todavía no hay video entregado.')
          const p = await ctx.alEditor(c.id)
          // creacionAlEditor ya notificó al editor abierto. No reenviar la timeline anterior.
          const aviso = p.avisoEditor ?? p.entregaPendiente?.aviso ?? p.avisoEntrega
          return ok([`Proyecto «${p.name}» (id ${p.id}). Míralo con ver_proyecto.`,
            p.timelinePendiente ? 'Entrega pendiente de revisión en el editor. Las operaciones siguen afectando a la edición vigente.' : '',
            aviso].filter(Boolean).join('\n'))
        }
      },
      {
        nombre: 'generar_con_flow',
        descripcion:
          'Genera una imagen (Nano Banana, sin créditos) o un clip de 8 s (Veo, gasta créditos) con Google Flow, o con Muse, ' +
          'y lo agrega a la biblioteca de un proyecto; devuelve su id para editar_timeline (un clip, de fondo: ver_trabajo).',
        esquema: {
          type: 'object',
          properties: {
            proyecto: proyectoArg,
            tipo: { type: 'string', enum: ['imagen', 'video'] },
            prompt: { type: 'string', description: 'Qué se ve, en detalle (sujeto, encuadre, luz, estilo, movimiento si es clip).' },
            modelo: { type: 'string', description: `Imagen: ${modelosImagenActuales().join(', ')}. Video: ${modelosVideoVigentes().join(', ')}. Por defecto, el primero. Con Muse: ${MODELO_MUSE_IMAGEN}, ${MODELO_MUSE_VIDEO}.` },
            segundos: { type: 'number', description: 'Muse: 4 a 30.' },
            formato: { type: 'string', enum: ['9:16', '16:9', '1:1'], description: 'Por defecto, el del video del proyecto.' },
            referencias: {
              type: 'array',
              items: { type: 'string' },
              description: 'Imágenes guía (ids).'
            },
            fondo_transparente: {
              type: 'boolean',
              description: 'Imagen sin fondo.'
            },
            para_recortar: {
              type: 'boolean',
              description:
                'La pide sobre verde croma y le quita el fondo, para usarla como capa: una imagen sale como PNG con transparencia; un clip ' +
                '(un personaje que camina o gesticula), como WebM con transparencia que se repite si la capa dura más. Devuelve también el id del recorte.'
            },
            confirmacion: confirmacionArg,
            segundo_plano: segundoPlanoArg
          },
          required: ['proyecto', 'tipo', 'prompt']
        },
        correr: async (args, sesion) => {
          const p = buscar(args.proyecto)
          const tipo = args.tipo === 'video' ? 'video' : args.tipo === 'imagen' ? 'imagen' : null
          const prompt = texto(args.prompt).slice(0, 2000)
          if (!tipo || !prompt) return fallo('Faltan «tipo» (imagen o video) y «prompt».')
          const muse = esMuse(texto(args.modelo))
          if (muse && !ctx.flow.muse?.()) return fallo('Muse no está conectado: el usuario lo conecta en Obsicut, Ajustes → Agentes.')
          if (!muse && !ctx.flow.conectado()) return fallo('No hay cuentas de Google Flow conectadas: el usuario las conecta en Obsicut, Ajustes → Google Flow.')
          const lista = tipo === 'video' ? [...modelosVideoVigentes(), MODELO_MUSE_VIDEO] : [...modelosImagenActuales(), MODELO_MUSE_IMAGEN]
          const modelo = texto(args.modelo) || lista[0]
          if (!lista.includes(modelo)) return fallo(`Modelo desconocido. Para ${tipo}: ${lista.join(', ')}.`)
          const formato = typeof args.formato === 'string' && ['9:16', '16:9', '1:1'].includes(args.formato) ? args.formato : p.source.height > p.source.width ? '9:16' : '16:9'
          const costo = tipo === 'video' ? (COSTO_CLIP[modelo] ?? 20) : 0
          // Lo que no se puede hacer se dice antes de pedir permiso para gastar: si no, el usuario acepta un costo para nada.
          const refs = rutasDeReferencias(p, args.referencias)
          if ('error' in refs) return fallo(refs.error)
          if (refs.rutas.length && tipo === 'video' && !muse)
            return fallo('Las referencias son para imágenes. Para animar una imagen usa animar_con_camara; para que el personaje de una foto copie los movimientos de un video, editar_video_con_flow con «referencias».')
          if (refs.rutas.length && !ctx.flow.derechos()) return fallo('Para mandarle imágenes a Flow, el usuario confirma en Ajustes → Google Flow que tiene sus derechos.')
          const segundos = muse && typeof args.segundos === 'number' ? Math.min(30, Math.max(4, Math.round(args.segundos))) : undefined
          if (muse) {
            const clave = `muse:${p.id}:${modelo}:${formato}:${segundos ?? ''}:${prompt}`
            if (!confirmado(clave, args)) return pedirPermiso(clave, `${tipo === 'video' ? `un clip de ${segundos ?? 8} s` : 'una imagen'} de ${modelo}: gasta parte del cupo de su plan de Muse (se renueva cada 5 horas y cada semana).`)
          }
          if (costo > 0) {
            const clave = `flow:${p.id}:${modelo}:${formato}:${prompt}`
            if (!confirmado(clave, args)) return pedirPermiso(clave, `un clip de ${modelo} en Google Flow: unos ${costo} créditos de tus cuentas.`)
          }
          // Transparencia nativa solo con Nano Banana 3; con otro modelo se pide sobre verde y se recorta, como siempre.
          const nativa = args.fondo_transparente === true && tipo === 'imagen' && esNanoBanana3(modelo)
          const recortar = args.para_recortar === true || (args.fondo_transparente === true && !nativa)
          // El resultado queda en la carpeta del proyecto: la biblioteca apunta a ese archivo, no a una carpeta temporal.
          const tmp = join(ctx.proyectos.carpeta(p.id), 'flow')
          mkdirSync(tmp, { recursive: true })
          return quizaDeFondo(args.segundo_plano === true || (tipo === 'video' && args.segundo_plano !== false), p.id, tipo === 'video' ? `Clip de ${muse ? 'Muse' : 'Flow'} (${modelo})` : `Imagen de ${muse ? 'Muse' : 'Flow'}`, async () => { try {
            const pedido = nativa ? `${prompt}${PARA_TRANSPARENTE}` : recortar ? `${prompt}${PARA_RECORTAR}` : prompt
            // Una imagen para recortar va cuadrada (la pieza entera, con margen); un clip, en el formato del video (Veo no hace 1:1).
            const r = await ctx.flow.generar({ tipo, prompt: pedido, formato: (recortar || nativa) && tipo === 'imagen' ? '1:1' : formato, modelo, ...(segundos ? { segundos } : {}), ...(costo ? { tope: costo } : {}), ...(refs.rutas.length ? { referencias: refs.rutas } : {}) }, tmp)
            const agregado = await ctx.agregarRutas(p.id, [r.archivo])
            ctx.avisarCambio(agregado.project, sesion.cliente)
            const medio = (agregado.project.medios ?? []).find((m) => agregado.agregados.includes(m.id))
            if (!medio) return fallo(`Se generó pero no pude agregarlo: ${agregado.fallos.join(', ') || 'archivo inválido'}.`)
            let recorte = ''
            // Con transparencia nativa, si Flow no entregó un PNG con alfa se le quita el fondo como siempre.
            const hacerRecorte = recortar || (nativa && !tienePngAlfa(r.archivo))
            if (nativa && !hacerRecorte) recorte = ' Ya viene con fondo transparente (úsalo como capa).'
            if (hacerRecorte) {
              try {
                const sin = await ctx.quitarFondo(p.id, medio.id)
                ctx.avisarCambio(sin.project, sesion.cliente)
                recorte = ` Sin fondo: ${sin.medio} (úsalo como capa).`
              } catch (e) {
                recorte = ` No pude quitarle el fondo: ${e instanceof Error ? e.message : String(e)}`
              }
            }
            return ok(`Listo: ${medio.id} = ${medio.tipo} «${medio.nombre}»${r.creditos ? ` (gastó ${r.creditos} créditos de ${r.correo})` : ''}.${recorte} Úsalo con editar_timeline.`)
          } catch (e) {
            return fallo(`${muse ? 'Muse' : 'Flow'} no pudo: ${e instanceof Error ? e.message : String(e)}`)
          } })
        }
      },
      {
        nombre: 'recuperar_de_flow',
        descripcion: 'Trae lo que Flow ya hizo (y cobró) de un pedido que se cortó. Sin pedido, los lista.',
        esquema: { type: 'object', properties: { proyecto: proyectoArg, pedido: { type: 'string' } }, required: ['proyecto'] },
        correr: async (args, sesion) => {
          const p = buscar(args.proyecto)
          if (!ctx.flow.pendientes || !ctx.flow.recuperar) return fallo('Esta versión de Obsicut no recupera pedidos de Flow.')
          const lista = ctx.flow.pendientes(join(ctx.proyectos.carpeta(p.id), 'flow')).sort((a, b) => a.desde - b.desde)
          const id = texto(args.pedido)
          if (!id) {
            if (!lista.length) return ok('No hay pedidos de Flow cortados en este proyecto.')
            return ok(lista.map((x) => `${x.id} · ${x.tipo} «${x.prompt}»`).join('\n') + '\nTráelos de uno en uno, el primero antes (recuperar_de_flow con "pedido").')
          }
          if (!lista.some((x) => x.id === id)) return fallo(`No hay un pedido cortado «${id}» en este proyecto.`)
          return quizaDeFondo(true, p.id, 'Recuperar de Flow', async () => {
            try {
              const r = await ctx.flow.recuperar!(id)
              const agregado = await ctx.agregarRutas(p.id, [r.archivo])
              ctx.avisarCambio(agregado.project, sesion.cliente)
              const medio = (agregado.project.medios ?? []).find((m) => agregado.agregados.includes(m.id))
              if (!medio) return fallo(`Se bajó pero no pude agregarlo: ${agregado.fallos.join(', ') || 'archivo inválido'}.`)
              return ok(`Listo: ${medio.id} = ${medio.tipo} «${medio.nombre}», recuperado de Flow sin gastar de nuevo. Úsalo con editar_timeline.`)
            } catch (e) {
              return fallo(`No pude traerlo de Flow: ${e instanceof Error ? e.message : String(e)} Vuelve a probar en unos minutos.`)
            }
          })
        }
      },
      {
        nombre: 'editar_imagen_con_flow',
        descripcion:
          'Cambia una imagen de la biblioteca con una orden en palabras.',
        esquema: {
          type: 'object',
          properties: {
            proyecto: proyectoArg,
            medio: { type: 'string', description: 'Id de la imagen.' },
            cambio: { type: 'string', description: 'Qué cambiar.' },
            conservar: { type: 'string', description: 'No tocar.' },
            referencias: { type: 'array', items: { type: 'string' }, description: 'Imágenes guía.' },
            fondo_transparente: { type: 'boolean' },
            modelo: { type: 'string' }
          },
          required: ['proyecto', 'medio', 'cambio']
        },
        correr: async (args, sesion) => {
          const p = buscar(args.proyecto)
          const m = p.medios?.find((x) => x.id === texto(args.medio))
          if (!m || m.tipo !== 'imagen') return fallo('Ese medio no es una imagen de la biblioteca (ver_proyecto).')
          if (!existsSync(m.ruta)) return fallo('No encuentro el archivo de esa imagen.')
          // Lo que la ventana «Editar con IA» hace en el equipo, sin Flow (no está en el esquema: un agente ya tiene editar_timeline).
          if (args.local === 'recortar') {
            // Un recorte puede ser muy estrecho (9:16 sobre una imagen larguísima): solo se pide que tenga tamaño.
            const caja = limpiarZonas([args.caja], 0)[0]
            if (!caja) return fallo('Marca en la imagen qué parte quieres conservar.')
            const destino = join(ctx.proyectos.carpeta(p.id), 'flow', `recorte-${randomBytes(4).toString('hex')}.png`)
            mkdirSync(join(ctx.proyectos.carpeta(p.id), 'flow'), { recursive: true })
            const r = await ffmpegAsync(['-v', 'error', '-i', m.ruta, '-vf', `format=rgba,crop=max(2\\,iw*${caja.w}):max(2\\,ih*${caja.h}):iw*${caja.x}:ih*${caja.y}`, '-frames:v', '1', destino], { windowsHide: true })
            if (r.status !== 0 || !existsSync(destino)) return fallo('No pude recortar esa imagen.')
            const agregado = await ctx.agregarRutas(p.id, [destino])
            ctx.avisarCambio(agregado.project, sesion.cliente)
            const nuevo = agregado.agregados[0]
            return nuevo ? ok(`Listo: ${nuevo} = la imagen recortada; la original sigue en ${m.id}.`) : fallo('No pude agregar el recorte.')
          }
          if (args.local === 'poner') {
            const actual = ctx.proyectos.get(p.id)!
            const tl = timelineDe(actual)
            const total = duracionTimeline(tl)
            if (total < 0.2) return fallo('No hay nada en la línea de tiempo todavía: la imagen está en tu biblioteca.')
            const medios = { principal: actual.source.duration, ...duracionesDeMedios(actual.medios) }
            const pista = Math.max(0, ...(tl.capas ?? []).map((x) => x.pista ?? 1)) + 1
            const ancho = anchoQueCabe((m.ancho ?? 0) / (m.alto || 1), actual.source.width / actual.source.height)
            actual.timeline = anadirCapa(tl, { fuente: m.id, inicio: 0, duracion: Math.min(5, total), x: 0.5, y: 0.5, ancho, pista }, medios).timeline
            actual.updatedAt = Date.now()
            guardarEdicion(actual, p, sesion)
            return ok(`Puesta en la línea de tiempo desde el segundo 0, en la pista ${pista} de Encima.`)
          }
          // Con zonas, la orden junta las instrucciones de cada una: cabe más texto.
          const cambio = texto(args.cambio).slice(0, Array.isArray(args.zonas) && args.zonas.length ? 4000 : 1500)
          if (!cambio) return fallo('Falta «cambio»: qué hay que cambiar en la imagen.')
          if (!ctx.flow.conectado()) return fallo('No hay cuentas de Google Flow conectadas: el usuario las conecta en Obsicut, Ajustes → Google Flow.')
          if (!ctx.flow.derechos()) return fallo('Para mandarle una imagen a Flow, el usuario confirma en Ajustes → Google Flow que tiene sus derechos.')
          const lista = modelosImagenActuales()
          const modelo = texto(args.modelo) || modeloImagenPrecision()
          if (!lista.includes(modelo)) return fallo(`Modelo desconocido. Usa uno de: ${lista.join(', ')}.`)
          const extra = rutasDeReferencias(p, args.referencias)
          if ('error' in extra) return fallo(extra.error)
          const zonas = limpiarZonas(args.zonas)
          // La copia con recuadros que se manda como guía cuenta como una imagen más.
          if (extra.rutas.length + 1 + (zonas.length ? 1 : 0) > MAX_REFERENCIAS_IMAGEN) return fallo(`Flow admite ${MAX_REFERENCIAS_IMAGEN} imágenes en total${zonas.length ? ', contando la guía de zonas' : ''}.`)
          const conservar = texto(args.conservar).slice(0, 600)
          const nativa = args.fondo_transparente === true && esNanoBanana3(modelo)
          const extraer = args.extraer === true && zonas.length > 0
          const pedido = extraer
            ? `De la primera imagen, ${cambio}.${PARA_TRANSPARENTE}`
            : `Edita la primera imagen: ${cambio}. Conserva todo lo demás igual (composición, encuadre, personas, luz y colores que no se mencionan)` +
            `${conservar ? `, y no toques: ${conservar}` : ''}.${extra.rutas.length ? ' Las demás imágenes son solo de referencia.' : ''}` +
            `${nativa ? PARA_TRANSPARENTE : ''}`
          // El resultado queda en la carpeta del proyecto: la biblioteca apunta a ese archivo, no a una carpeta temporal.
          const tmp = join(ctx.proyectos.carpeta(p.id), 'flow')
          mkdirSync(tmp, { recursive: true })
          let guia: string | null = null
          try {
            const formato = formatoParecido(m.ancho ?? 0, m.alto ?? 0)
            guia = zonas.length ? guiaDeZonas(m.ruta, zonas, tmp) : null
            const marcas = guia ? ' La segunda imagen es una copia de la primera con recuadros de colores que solo señalan las zonas: el resultado no lleva ningún recuadro.' : ''
            const r = await ctx.flow.generar({ tipo: 'imagen', prompt: pedido + marcas, formato, modelo, referencias: [m.ruta, ...(guia ? [guia] : []), ...extra.rutas] }, tmp)
            const agregado = await ctx.agregarRutas(p.id, [r.archivo])
            ctx.avisarCambio(agregado.project, sesion.cliente)
            const nuevo = (agregado.project.medios ?? []).find((x) => agregado.agregados.includes(x.id))
            if (!nuevo) return fallo(`Se editó pero no pude agregarla: ${agregado.fallos.join(', ') || 'archivo inválido'}.`)
            let nota = ''
            if (args.fondo_transparente === true && !(nativa && tienePngAlfa(r.archivo) && tieneContenido(r.archivo))) {
              try {
                const sin = await ctx.quitarFondo(p.id, nuevo.id)
                ctx.avisarCambio(sin.project, sesion.cliente)
                nota = ` Sin fondo: ${sin.medio}.`
              } catch (e) {
                nota = ` No pude quitarle el fondo: ${e instanceof Error ? e.message : String(e)}`
                // «Extraer» sin transparencia no sirve: se avisa como fallo en vez de dar la imagen opaca por buena.
                if (extraer) return fallo(`Se separó lo marcado pero no pude dejarlo sin fondo.${nota}`)
              }
            }
            return ok(`Listo: ${nuevo.id} = la imagen editada («${nuevo.nombre}»); la original sigue en ${m.id}.${nota} Úsala con editar_timeline.`)
          } catch (e) {
            return fallo(`Flow no pudo: ${e instanceof Error ? e.message : String(e)}`)
          } finally {
            // La guía solo sirve para esta edición: no se queda en la carpeta del proyecto.
            if (guia) rmSync(guia, { force: true })
          }
        }
      },
      {
        nombre: 'separar_en_capas',
        descripcion:
          'Separa una imagen en capas PNG transparentes (Nano Banana 3, sin créditos): cada elemento en su sitio y el fondo aparte. ' +
          '"poner" las apila en Encima de la línea de tiempo. Sin "elementos" separa personas, objetos y textos. Tarda ~1 min.',
        esquema: {
          type: 'object',
          properties: {
            proyecto: proyectoArg,
            medio: { type: 'string', description: 'Id de la imagen.' },
            elementos: { type: 'array', items: { type: 'string' }, description: 'Una capa por elemento.' },
            poner: { type: 'boolean' },
            inicio: { type: 'number' },
            duracion: { type: 'number' }
          },
          required: ['proyecto', 'medio']
        },
        correr: async (args, sesion) => {
          const p = buscar(args.proyecto)
          const m = p.medios?.find((x) => x.id === texto(args.medio))
          if (!m || m.tipo !== 'imagen') return fallo('Ese medio no es una imagen de la biblioteca (ver_proyecto).')
          if (!existsSync(m.ruta)) return fallo('No encuentro el archivo de esa imagen.')
          if (!ctx.flow.conectado()) return fallo('No hay cuentas de Google Flow conectadas: el usuario las conecta en Obsicut, Ajustes → Google Flow.')
          if (!ctx.flow.derechos()) return fallo('Para mandarle una imagen a Flow, el usuario confirma en Ajustes → Google Flow que tiene sus derechos.')
          const modelo = modeloImagenPrecision()
          if (!esNanoBanana3(modelo)) return fallo('Separar en capas necesita Nano Banana 3: actualiza los saldos en Ajustes → Google Flow.')
          const elementos = elementosDe(args.elementos)
          const formato = formatoParecido(m.ancho ?? 0, m.alto ?? 0)
          const tmp = join(ctx.proyectos.carpeta(p.id), 'flow')
          mkdirSync(tmp, { recursive: true })
          const pedidos = [{ nombre: 'fondo', prompt: pedidoDeFondo(elementos) }, ...elementos.map((e) => ({ nombre: e, prompt: pedidoDeElemento(e) }))]
          const hechas = await Promise.allSettled(
            // Las imágenes no gastan: si una no sale o no baja, se pide una vez más.
            pedidos.map(async (q) => {
              const generar = () => ctx.flow.generar({ tipo: 'imagen', prompt: q.prompt, formato, modelo, referencias: [m.ruta], tope: 0 }, tmp)
              return { ...q, r: await generar().catch(generar) }
            })
          )
          const rutas: string[] = []
          const nombres: string[] = []
          const faltan: string[] = []
          hechas.forEach((h, i) => {
            const nombre = pedidos[i].nombre
            if (h.status === 'rejected') return void faltan.push(`${nombre} (${motivoCorto(h.reason)})`)
            const { r } = h.value
            if (i > 0 && !tienePngAlfa(r.archivo)) return void faltan.push(`${nombre} (no vino transparente)`)
            if (i > 0 && !tieneContenido(r.archivo)) return void faltan.push(`${nombre} (no hay en la imagen)`)
            const limpio = nombre.replace(/\s*\(.*\)/, '').replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40)
            const destino = join(tmp, `capa-${limpio}-${randomBytes(3).toString('hex')}${extname(r.archivo)}`)
            try {
              ponerNombre(r.archivo, destino)
            } catch (e) {
              return void faltan.push(`${nombre} (${motivoCorto(e)})`)
            }
            rutas.push(destino)
            nombres.push(nombre)
          })
          if (!rutas.length) return fallo(`No pude separar nada: ${faltan.join('; ')}.`)
          const agregado = await ctx.agregarRutas(p.id, rutas)
          const nuevos = (agregado.project.medios ?? []).filter((x) => agregado.agregados.includes(x.id))
          if (!nuevos.length) return fallo(`Se separó pero no pude agregar las capas: ${agregado.fallos.join(', ') || 'archivo inválido'}.`)
          let nota = ''
          if (args.poner === true) {
            const actual = ctx.proyectos.get(p.id)!
            let tl = timelineDe(actual)
            const total = duracionTimeline(tl)
            const inicio = typeof args.inicio === 'number' ? Math.max(0, Math.min(args.inicio, Math.max(0, total - 0.2))) : 0
            const duracion = Math.round(Math.min(typeof args.duracion === 'number' ? Math.max(0.2, args.duracion) : 5, total - inicio) * 1000) / 1000
            if (duracion < 0.1) {
              ctx.avisarCambio(agregado.project, sesion.cliente)
              return ok(`Capas: ${nuevos.map((x) => x.id).join(', ')}.\nSalieron ${nombres.length}: ${nombres.join(', ')}. No las puse en la línea de tiempo porque no hay nada en ella; están en la biblioteca.${faltan.length ? ` Sin capa: ${faltan.join('; ')}.` : ''} La original no se tocó.`)
            }
            const cuadro = actual.source.width / actual.source.height
            const medios = { principal: actual.source.duration, ...duracionesDeMedios(actual.medios) }
            let pista = 0
            for (const x of nuevos) {
              const ancho = anchoQueCabe((x.ancho ?? 0) / (x.alto || 1), cuadro)
              tl = anadirCapa(tl, { fuente: x.id, inicio, duracion, x: 0.5, y: 0.5, ancho, pista: ++pista }, medios).timeline
            }
            actual.timeline = tl
            actual.updatedAt = Date.now()
            guardarEdicion(actual, p, sesion)
            nota = ` Puestas en la línea de tiempo de ${inicio.toFixed(2)} a ${(inicio + duracion).toFixed(2)} s, pistas 1 a ${pista} de Encima.`
          } else ctx.avisarCambio(agregado.project, sesion.cliente)
          return ok(
            `Capas: ${nuevos.map((x) => x.id).join(', ')}.\nSalieron ${nombres.length}: ${nombres.join(', ')}.${nota}` +
              `${faltan.length ? ` Sin capa: ${faltan.join('; ')}.` : ''} La original no se tocó.`
          )
        }
      },
      {
        nombre: 'tomas_cinematograficas',
        descripcion: 'Planos de cámara distintos de una imagen (misma escena, Nano Banana 3), una imagen nueva por plano; si no dices, 4.',
        esquema: {
          type: 'object',
          properties: {
            proyecto: proyectoArg,
            medio: { type: 'string' },
            planos: { type: 'array', items: { type: 'string' }, description: 'Hasta 6: «cenital», «primer plano»…' }
          },
          required: ['proyecto', 'medio']
        },
        correr: async (args, sesion) => {
          const p = buscar(args.proyecto)
          const m = p.medios?.find((x) => x.id === texto(args.medio))
          if (!m || m.tipo !== 'imagen') return fallo('Ese medio no es una imagen de la biblioteca (ver_proyecto).')
          if (!existsSync(m.ruta)) return fallo('No encuentro el archivo de esa imagen.')
          if (!ctx.flow.conectado()) return fallo('No hay cuentas de Google Flow conectadas: el usuario las conecta en Obsicut, Ajustes → Google Flow.')
          if (!ctx.flow.derechos()) return fallo('Para mandarle una imagen a Flow, el usuario confirma en Ajustes → Google Flow que tiene sus derechos.')
          const modelo = modeloImagenPrecision()
          if (!esNanoBanana3(modelo)) return fallo('Las tomas necesitan Nano Banana 3: actualiza los saldos en Ajustes → Google Flow.')
          const planos = planosDe(args.planos)
          const formato = formatoParecido(m.ancho ?? 0, m.alto ?? 0)
          const tmp = join(ctx.proyectos.carpeta(p.id), 'flow')
          mkdirSync(tmp, { recursive: true })
          const hechas = await Promise.allSettled(
            // Las imágenes no gastan: si una no sale o no baja, se pide una vez más.
            planos.map((q) => {
              const generar = () => ctx.flow.generar({ tipo: 'imagen', prompt: pedidoDeToma(q.pedido), formato, modelo, referencias: [m.ruta], tope: 0 }, tmp)
              return generar().catch(generar)
            })
          )
          const rutas: string[] = []
          const nombres: string[] = []
          const faltan: string[] = []
          hechas.forEach((h, i) => {
            const nombre = planos[i].nombre
            if (h.status === 'rejected') return void faltan.push(`${nombre} (${motivoCorto(h.reason)})`)
            const limpio = nombre.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40)
            const destino = join(tmp, `toma-${limpio}-${randomBytes(3).toString('hex')}${extname(h.value.archivo)}`)
            try {
              ponerNombre(h.value.archivo, destino)
            } catch (e) {
              return void faltan.push(`${nombre} (${motivoCorto(e)})`)
            }
            rutas.push(destino)
            nombres.push(nombre)
          })
          if (!rutas.length) return fallo(`No pude sacar ninguna toma: ${faltan.join('; ')}.`)
          const agregado = await ctx.agregarRutas(p.id, rutas)
          const nuevos = (agregado.project.medios ?? []).filter((x) => agregado.agregados.includes(x.id))
          if (!nuevos.length) return fallo(`Salieron pero no pude agregarlas: ${agregado.fallos.join(', ') || 'archivo inválido'}.`)
          ctx.avisarCambio(agregado.project, sesion.cliente)
          const noEntraron = agregado.fallos.length ? ` No entraron a la biblioteca: ${agregado.fallos.join(', ')}.` : ''
          return ok(`Tomas: ${nuevos.map((x) => x.id).join(', ')}.\nEntraron ${nuevos.length} de ${planos.length} planos pedidos.${noEntraron}${faltan.length ? ` Sin toma: ${faltan.join('; ')}.` : ''} La original no se tocó; úsalas con editar_timeline o animar_con_camara.`)
        }
      },
      {
        nombre: 'editar_video_con_flow',
        descripcion:
          `Edita un trozo de video que ya existe con ${MODELO_EDITAR_VIDEO} (Google Flow) o ${MODELO_MUSE_VIDEO}: cambia lo que se pida (otra persona o personaje, ` +
          'otro fondo o paisaje, otra luz, otra ropa, quitar o añadir algo) y conserva lo demás, incluido el movimiento y el encuadre. ' +
          `Toma de ${MIN_EDITAR_VIDEO_S} a ${MAX_EDITAR_VIDEO_S} s (Muse, de 4 a 30): de un clip de la timeline («clip», y «desde»/«hasta» en segundos de la timeline) o de un video ` +
          'de la biblioteca («medio», y «desde»/«hasta» en segundos de ese video). Gasta puntos de Flow (unos ' +
          `${PUNTOS_POR_SEGUNDO_OMNI} por segundo) o cupo de Muse: la primera llamada da el costo y un código; repítela con "confirmacion" si el ` +
          'usuario acepta. Lo editado queda en la biblioteca y, si salió de un clip, encima de ese tramo como capa (el sonido sigue siendo ' +
          'el del clip; se quita con Ctrl+Z). No cambia la voz. Flow lo bloquea (y devuelve los puntos) si sale una persona famosa. Para más de ' +
          `${MAX_EDITAR_VIDEO_S} s, llámala por tramos. Va de fondo (ver_trabajo).`,
        esquema: {
          type: 'object',
          properties: {
            proyecto: proyectoArg,
            clip: { type: 'number', description: 'El número del clip de la timeline (ver_proyecto), si se edita un clip.' },
            medio: { type: 'string', description: 'El id de un video de la biblioteca, si se edita un video suelto.' },
            desde: { type: 'number', description: 'Desde qué segundo (de la timeline con «clip»; del video con «medio»). Por defecto, el principio.' },
            hasta: { type: 'number', description: 'Hasta qué segundo.' },
            cambio: { type: 'string', description: 'Qué cambiar, en palabras del usuario y con detalle: «la doctora por un hombre joven de bata azul». No hace falta con «efecto».' },
            efecto: { type: 'string', description: 'El id de un efecto de ver_efectos (listo o propio): pone su «cambio» y su «conservar». Con «cambio» además, se suman.' },
            clip_id: { type: 'string', description: 'El id interno del clip (lo usa la ventana de Obsicut); mejor «clip».' },
            conservar: { type: 'string', description: 'Qué no tocar (opcional): «la cara del paciente, los movimientos de las manos».' },
            referencias: {
              type: 'array',
              items: { type: 'string' },
              description:
                'Fotos de la biblioteca (ids) del personaje u objeto que debe salir tal cual. Si el usuario da una foto, úsala (solo con palabras sale parecido, no igual), la misma en todos los tramos.'
            },
            modelo: { type: 'string', enum: [MODELO_EDITAR_VIDEO, MODELO_MUSE_VIDEO] },
            confirmacion: confirmacionArg,
            segundo_plano: segundoPlanoArg
          },
          required: ['proyecto']
        },
        correr: async (args, sesion) => {
          const p = buscar(args.proyecto)
          const efectoId = texto(args.efecto)
          const efecto = efectoId ? todosLosEfectos().find((e) => e.id === efectoId) : undefined
          if (efectoId && !efecto) return fallo(`No hay un efecto «${efectoId}». Míralos con ver_efectos.`)
          const cambio = [efecto?.cambio, texto(args.cambio)].filter(Boolean).join('; ').slice(0, 1500)
          if (!cambio) return fallo('Falta «cambio» (qué hay que cambiar en el video) o un «efecto».')
          if (args.clip === undefined && texto(args.clip_id)) {
            const n = tramos(timelineDe(p)).findIndex((t) => t.clip.id === texto(args.clip_id))
            if (n < 0) return fallo('Ese clip ya no está en la timeline.')
            args = { ...args, clip: n + 1 }
          }
          // Con quién: el que se pida; si no, Flow, y Muse cuando es lo único conectado.
          const pedidoModelo = texto(args.modelo)
          if (pedidoModelo && pedidoModelo !== MODELO_EDITAR_VIDEO && pedidoModelo !== MODELO_MUSE_VIDEO) return fallo(`Para editar video: ${MODELO_EDITAR_VIDEO} o ${MODELO_MUSE_VIDEO}.`)
          const muse = pedidoModelo ? esMuse(pedidoModelo) : !ctx.flow.conectado() && Boolean(ctx.flow.muse?.())
          const modelo = muse ? MODELO_MUSE_VIDEO : MODELO_EDITAR_VIDEO
          const quien = muse ? 'Muse' : 'Flow'
          const limites = limitesEditarVideo(modelo)
          if (muse && !ctx.flow.muse?.()) return fallo('Muse no está conectado: el usuario lo conecta en Obsicut, Ajustes → Agentes.')
          if (!muse && !ctx.flow.conectado()) return fallo('No hay cuentas de Google Flow conectadas: el usuario las conecta en Obsicut, Ajustes → Google Flow.')
          if (!ctx.flow.derechos()) return fallo('Para mandarle un video a la IA, el usuario confirma en Ajustes → Google Flow que tiene sus derechos.')
          const tl = timelineDe(p)
          const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
          // De dónde sale el trozo: su archivo, desde qué segundo de él y cuánto dura; y, si es un clip, dónde va en la timeline.
          let ruta = ''
          let tFuente = 0
          let dura = 0
          let enTimeline: number | null = null
          let finClip = 0
          let tramoInicio = 0
          if (args.clip !== undefined) {
            const tramo = tramos(tl)[Math.round(Number(args.clip)) - 1]
            if (!tramo) return fallo(`No existe el clip ${String(args.clip)}.`)
            if (tramo.clip.rampa || Math.abs(velocidadDe(tramo.clip) - 1) > 0.001) return fallo('Ese clip tiene la velocidad cambiada: edítalo a velocidad normal (o usa «medio» con el video original).')
            const desde = Math.max(tramo.inicio, Math.min(num(args.desde) ?? tramo.inicio, tramo.fin - 1))
            const hasta = Math.min(tramo.fin, num(args.hasta) ?? desde + limites.max)
            dura = hasta - desde
            tFuente = tramo.clip.entrada + (desde - tramo.inicio)
            enTimeline = desde
            finClip = tramo.fin
            tramoInicio = tramo.inicio
            const f = tramo.clip.fuente
            const m = f === 'principal' ? null : p.medios?.find((x) => x.id === f)
            if (m && m.tipo !== 'video') return fallo('Ese clip es una imagen, no un video.')
            ruta = m ? m.ruta : p.source.path
          } else if (args.medio !== undefined) {
            const m = p.medios?.find((x) => x.id === texto(args.medio))
            if (!m || m.tipo !== 'video') return fallo('Ese medio no es un video de la biblioteca (ver_proyecto).')
            const total = m.duracion || (await duracionMedio(m.ruta)) || limites.max
            tFuente = Math.max(0, Math.min(num(args.desde) ?? 0, total - 1))
            dura = Math.min(total, num(args.hasta) ?? tFuente + limites.max) - tFuente
            ruta = m.ruta
          } else return fallo('Di qué editar: «clip» (de la timeline) o «medio» (un video de la biblioteca).')
          if (!existsSync(ruta)) return fallo('No encuentro el archivo de ese video.')
          if (dura < limites.min - 0.01)
            return fallo(
              `El trozo dura ${dura.toFixed(1).replace('.', ',')} s y ${quien} solo edita trozos de ${limites.min} s o más. Si el clip es más corto, ` +
                'edita un tramo más largo del video del que salió («medio» con desde/hasta: por ejemplo el video exportado sin textos) y ponlo ' +
                'encima de esos clips con editar_timeline («anadir_capa»).'
            )
          if (dura > limites.max + 0.01) return fallo(`${quien} edita ${limites.max} s como mucho de una vez: pide un trozo más corto (o varios).`)
          const estimado = muse ? 0 : Math.ceil(dura * PUNTOS_POR_SEGUNDO_OMNI)
          const conservar = texto(args.conservar).trim().slice(0, 600) || efecto?.conservar || ''
          // El video ya ocupa uno de los «ingredientes» que admite Flow.
          const maxRefs = muse ? MAX_REFERENCIAS_MUSE : MAX_REFERENCIAS_IMAGEN - 1
          const refs = rutasDeReferencias(p, args.referencias)
          if ('error' in refs) return fallo(refs.error)
          if (refs.rutas.length > maxRefs) return fallo(`Con el video caben ${maxRefs} fotos de referencia como mucho.`)
          // Si este tramo sigue a otro ya editado (una capa de video a todo el cuadro que termina donde empieza este), su último
          // cuadro va de referencia: si no, cada tramo sale por su lado (otra luz, otro collar, el objeto en la otra mano).
          let anterior: { ruta: string; t: number } | null = null
          if (enTimeline !== null && enTimeline > 0.05 && refs.rutas.length < maxRefs) {
            const previa = (tl.capas ?? [])
              .filter((c) => !c.oculto && c.ancho >= 0.99 && Math.abs(c.inicio + c.duracion - enTimeline!) < 0.25)
              .map((c) => ({ c, m: p.medios?.find((m) => m.id === c.fuente && m.tipo === 'video') }))
              .find((x) => x.m && existsSync(x.m.ruta))
            if (previa?.m) anterior = { ruta: previa.m.ruta, t: Math.max(0, (previa.c.desde ?? 0) + previa.c.duracion - 0.1) }
          }
          const clave = `${muse ? 'muse' : 'omni'}:${p.id}:${ruta}:${tFuente.toFixed(2)}:${dura.toFixed(2)}:${cambio}:${conservar}:${refs.rutas.join('|')}:${anterior?.ruta ?? ''}`
          if (!confirmado(clave, args))
            return pedirPermiso(clave, muse ? `editar ${dura.toFixed(1).replace('.', ',')} s de video con ${modelo}: gasta parte del cupo de su plan de Muse (se renueva cada 5 horas y cada semana).` : `editar ${dura.toFixed(1).replace('.', ',')} s de video con ${MODELO_EDITAR_VIDEO} en Google Flow: unos ${estimado} puntos de tus cuentas.`)
          const firmaEfecto = efecto ? firmaDe(efecto.id) : null
          const tmp = mkdtempSync(join(tmpdir(), 'recorte-omni-'))
          return quizaDeFondo(args.segundo_plano !== false, p.id, `Video editado con ${modelo}`, async () => { try {
            // El trozo, sin sonido y a 1280 px como mucho (lo que Flow edita a 720p), en H.264.
            const tramoArchivo = join(tmp, 'tramo.mp4')
            const r0 = await ffmpegAsync(['-v', 'error', '-y', '-ss', tFuente.toFixed(3), '-i', ruta, '-t', dura.toFixed(3), '-an', '-vf', "scale='if(gt(iw,ih),min(1280,iw),-2)':'if(gt(iw,ih),-2,min(1280,ih))'", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', tramoArchivo],
              { encoding: 'utf8', windowsHide: true, timeout: 180_000 }
            )
            if (r0.status !== 0 || !existsSync(tramoArchivo)) return fallo(`No pude cortar el trozo: ${(r0.stderr || '').slice(0, 300)}`)
            // El último cuadro del tramo anterior (si no sale, se sigue sin él).
            const cuadroPrevio = join(tmp, 'tramo-anterior.png')
            const conPrevio =
              !!anterior &&
              (await ffmpegAsync(['-v', 'error', '-y', '-ss', anterior.t.toFixed(3), '-i', anterior.ruta, '-frames:v', '1', cuadroPrevio], { encoding: 'utf8', windowsHide: true, timeout: 60_000 })).status === 0 &&
              existsSync(cuadroPrevio)
            const referencias = [...refs.rutas, ...(conPrevio ? [cuadroPrevio] : [])]
            // El pedido como lo entiende mejor Omni: qué cambiar, qué conservar y que no toque lo demás.
            const pedido =
              pedidoDeEfecto(cambio, conservar) +
              (refs.rutas.length
                ? ' The new character or object must look exactly like the one in the reference image: the same face, colors, markings, accessories and anything it is holding.'
                : '') +
              (conPrevio
                ? ' The last reference image is the last frame of the previous shot: this shot continues it seamlessly, with exactly the same character, accessories, objects held in the same hand, lighting, colors and sharpness.'
                : '') +
              ' Do not add any text, subtitles, captions, logos or watermarks, and remove any that the original video has.'
            const formato = p.source.height > p.source.width ? '9:16' : '16:9'
            // El video editado queda en la carpeta del proyecto (la biblioteca apunta a ese archivo); `tmp` es solo para el tramo.
            const salida = join(ctx.proyectos.carpeta(p.id), 'flow')
            mkdirSync(salida, { recursive: true })
            const r = await ctx.flow.generar({ tipo: 'video', prompt: pedido, formato, modelo, video: tramoArchivo, ...(muse ? {} : { tope: estimado + 6 }), ...(referencias.length ? { referencias } : {}) }, salida)
            const agregado = await ctx.agregarRutas(p.id, [r.archivo])
            ctx.avisarCambio(agregado.project, sesion.cliente)
            const medio = (agregado.project.medios ?? []).find((m) => agregado.agregados.includes(m.id))
            if (!medio) return fallo(`${quien} lo editó pero no pude agregarlo: ${agregado.fallos.join(', ') || 'archivo inválido'}.`)
            const gasto = (r.creditos ? ` Gastó ${r.creditos} puntos de ${r.correo}.` : '') + (conPrevio ? ' Siguió el último cuadro del tramo anterior, para que no cambie de uno a otro.' : '')
            // El primer resultado real de un efecto sin vista previa pasa a ser su vista (un video corto, en el equipo del usuario),
            // solo si se aplicó tal cual: con un «cambio» o «conservar» extra ya no es lo que el efecto hace.
            // Es un extra: si no se puede guardar, el efecto igual se aplica (Flow ya gastó los puntos).
            if (efecto && !texto(args.cambio) && !texto(args.conservar) && !vistasHechas().includes(efecto.id)) await guardarVista(efecto.id, r.archivo, 0, firmaEfecto).catch(() => false)
            if (enTimeline === null) return ok(`Listo: ${medio.id} = el video editado («${medio.nombre}»).${gasto} Úsalo con editar_timeline.`)
            // Encima del tramo que se editó, a todo el cuadro: tapa el original y el sonido sigue siendo el del clip.
            const actual = ctx.proyectos.get(p.id)!
            const tlA = timelineDe(actual)
            // Si mientras Flow trabajaba el clip se movió o cambió, ya no está donde se editó: no se pone la capa en un lugar equivocado.
            const tramoAhora = tramos(tlA)[Math.round(Number(args.clip)) - 1]
            if (!tramoAhora || Math.abs(tramoAhora.inicio - tramoInicio) > 0.01 || Math.abs(tramoAhora.fin - finClip) > 0.01)
              return ok(`Listo: ${medio.id} = el video editado.${gasto} El clip cambió de lugar mientras ${quien} trabajaba, así que no lo puse en la timeline: ponlo con editar_timeline («anadir_capa»).`)
            const medios = { principal: actual.source.duration, ...duracionesDeMedios(actual.medios) }
            const largo = Math.min(dura, medio.duracion || dura)
            const hecho = anadirCapa(tlA, { fuente: medio.id, inicio: enTimeline, duracion: largo, x: 0.5, y: 0.5, ancho: 1, pista: 1 }, medios)
            if (hecho.timeline === tlA) return ok(`Listo: ${medio.id} = el video editado.${gasto} No pude ponerlo en la timeline: ponlo con editar_timeline («anadir_capa»).`)
            actual.timeline = hecho.timeline
            actual.updatedAt = Date.now()
            guardarEdicion(actual, p, sesion)
            return ok(
              `Listo: el clip ${String(args.clip)} quedó editado de ${enTimeline.toFixed(2)} a ${(enTimeline + largo).toFixed(2)} s (capa encima, con el ` +
                `sonido original).${gasto} Míralo con ver_cuadro; si no gusta, se quita con Ctrl+Z en el editor o borrando esa capa.`
            )
          } catch (e) {
            return fallo(`${quien} no pudo editarlo: ${e instanceof Error ? e.message : String(e)}`)
          } finally {
            rmSync(tmp, { recursive: true, force: true })
          } })
        }
      },
      {
        nombre: 'ver_efectos',
        soloLee: true,
        descripcion:
          'Lista los efectos para aplicar a un clip con editar_video_con_flow («efecto»): los que trae Obsicut (explosión, humo, lluvia, neón…) y los que creó el usuario, ' +
          'con su id, categoría y qué hacen. También los movimientos de cámara de animar_con_camara.',
        esquema: { type: 'object', properties: {} },
        correr: async () => {
          const propios = new Set(listarEfectosPropios().map((e) => e.id))
          const lineas = todosLosEfectos().map((e) => `- ${e.id} · ${e.nombre} (${propios.has(e.id) ? 'mío' : e.categoria}): ${e.descripcion}`)
          const camaras = MOVIMIENTOS_CAMARA.map((m) => `${m.id} (${m.detalle})`).join(', ')
          return ok(`Efectos:\n${lineas.join('\n')}\n\nMovimientos de cámara: ${camaras}. Velocidades: ${VELOCIDADES_CAMARA.map((v) => v.id).join(', ')}.`)
        }
      },
      {
        nombre: 'crear_efecto',
        descripcion:
          'Crea (o actualiza, si das su id) un efecto propio del usuario: un texto que dice qué cambiar en un clip. Queda guardado en «Mis efectos» y sirve en todos sus proyectos. ' +
          'No gasta nada: solo se guarda; se gasta al aplicarlo con editar_video_con_flow.',
        esquema: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'Solo para actualizar uno propio.' },
            nombre: { type: 'string' },
            cambio: { type: 'string', description: 'Qué debe pasar en el clip, con detalle (en inglés o español).' },
            conservar: { type: 'string', description: 'Qué no tocar (opcional).' },
            categoria: { type: 'string', enum: ['Drama', 'Clima', 'Fantasía', 'Estilo', 'Cámara'] },
            descripcion: { type: 'string', description: 'Una frase para la tarjeta (opcional).' }
          },
          required: ['nombre', 'cambio']
        },
        correr: async (args) => {
          try {
            const e = guardarEfectoPropio(args)
            return ok(`Guardado: ${e.id} = «${e.nombre}». Aplícalo con editar_video_con_flow y "efecto": "${e.id}".`)
          } catch (e) {
            return fallo(e instanceof Error ? e.message : String(e))
          }
        }
      },
      {
        nombre: 'borrar_efecto',
        descripcion: 'Borra un efecto propio del usuario (los que trae Obsicut no se borran).',
        esquema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
        correr: async (args) => {
          const id = texto(args.id)
          if (!listarEfectosPropios().some((e) => e.id === id)) return fallo('No hay un efecto propio con ese id (míralos con ver_efectos).')
          borrarEfectoPropio(id)
          return ok(`Borrado: ${id}.`)
        }
      },
      {
        nombre: 'animar_con_camara',
        descripcion:
          'Convierte una imagen de la biblioteca en un clip de 8 s con Veo (Google Flow) con el movimiento de cámara que se pida (acercar, alejar, paneo, subir, bajar, órbita, dron, fija). ' +
          'Gasta créditos: la primera llamada devuelve el costo y un código; repítela con "confirmacion" solo si el usuario acepta. El clip queda en la biblioteca (de fondo: ver_trabajo).',
        esquema: {
          type: 'object',
          properties: {
            proyecto: proyectoArg,
            medio: { type: 'string', description: 'El id de una imagen de la biblioteca (ver_proyecto).' },
            movimiento: { type: 'string', enum: MOVIMIENTOS_CAMARA.map((m) => m.id), description: 'Por defecto, acercar.' },
            velocidad: { type: 'string', enum: VELOCIDADES_CAMARA.map((v) => v.id), description: 'Por defecto, normal.' },
            escena: { type: 'string', description: 'Qué pasa en la escena (opcional): «la doctora sonríe y ajusta sus guantes».' },
            modelo: { type: 'string', description: `Un modelo de video de Flow: ${modelosVideoVigentes().join(', ')}. Por defecto, el primero. O ${MODELO_MUSE_VIDEO}.` },
            confirmacion: confirmacionArg,
            segundo_plano: segundoPlanoArg
          },
          required: ['proyecto', 'medio']
        },
        correr: async (args, sesion) => {
          const p = buscar(args.proyecto)
          const m = p.medios?.find((x) => x.id === texto(args.medio))
          if (!m || m.tipo !== 'imagen') return fallo('Ese medio no es una imagen de la biblioteca (ver_proyecto).')
          if (!existsSync(m.ruta)) return fallo('No encuentro el archivo de esa imagen.')
          const muse = esMuse(texto(args.modelo))
          if (muse && !ctx.flow.muse?.()) return fallo('Muse no está conectado: el usuario lo conecta en Obsicut, Ajustes → Agentes.')
          if (!muse && !ctx.flow.conectado()) return fallo('No hay cuentas de Google Flow conectadas: el usuario las conecta en Obsicut, Ajustes → Google Flow.')
          if (!ctx.flow.derechos()) return fallo('Para mandarle una imagen a Flow, el usuario confirma en Ajustes → Google Flow que tiene sus derechos.')
          const movimiento = texto(args.movimiento) || 'acercar'
          if (!MOVIMIENTOS_CAMARA.some((x) => x.id === movimiento)) return fallo(`Movimiento desconocido. Usa uno de: ${MOVIMIENTOS_CAMARA.map((x) => x.id).join(', ')}.`)
          const velocidad = texto(args.velocidad) || 'normal'
          if (!VELOCIDADES_CAMARA.some((x) => x.id === velocidad)) return fallo(`Velocidad desconocida. Usa: ${VELOCIDADES_CAMARA.map((x) => x.id).join(', ')}.`)
          const vigentes = [...modelosVideoVigentes(), MODELO_MUSE_VIDEO]
          const modelo = texto(args.modelo) || vigentes[0]
          if (!vigentes.includes(modelo) || modelo === MODELO_EDITAR_VIDEO) return fallo(`Modelo desconocido. Para clips: ${vigentes.filter((x) => x !== MODELO_EDITAR_VIDEO).join(', ')}.`)
          const escena = texto(args.escena).slice(0, 600)
          const costo = COSTO_CLIP[modelo] ?? 20
          const clave = `camara:${p.id}:${m.id}:${movimiento}:${velocidad}:${modelo}:${escena}`
          if (!confirmado(clave, args)) return pedirPermiso(clave, muse ? `un clip de ${modelo} (cámara «${movimiento}»): gasta parte del cupo de su plan de Muse.` : `un clip de ${modelo} en Google Flow (cámara «${movimiento}»): unos ${costo} créditos de tus cuentas.`)
          const formato = p.source.height > p.source.width ? '9:16' : '16:9'
          return quizaDeFondo(args.segundo_plano !== false, p.id, `Clip de ${proveedorDe(modelo)} con cámara «${movimiento}»`, async () => { try {
            // El clip queda en la carpeta del proyecto: la biblioteca apunta a ese archivo, no se puede borrar después.
            const salida = join(ctx.proyectos.carpeta(p.id), 'flow')
            mkdirSync(salida, { recursive: true })
            const r = await ctx.flow.generar({ tipo: 'video', prompt: promptCamara(movimiento, velocidad, escena), formato, modelo, tope: costo, referencias: [m.ruta] }, salida)
            const agregado = await ctx.agregarRutas(p.id, [r.archivo])
            ctx.avisarCambio(agregado.project, sesion.cliente)
            const medio = (agregado.project.medios ?? []).find((x) => agregado.agregados.includes(x.id))
            if (!medio) return fallo(`Se generó pero no pude agregarlo: ${agregado.fallos.join(', ') || 'archivo inválido'}.`)
            return ok(`Listo: ${medio.id} = clip «${medio.nombre}»${r.creditos ? ` (gastó ${r.creditos} créditos de ${r.correo})` : ''}. Úsalo con editar_timeline.`)
          } catch (e) {
            return fallo(`${muse ? 'Muse' : 'Flow'} no pudo: ${e instanceof Error ? e.message : String(e)}`)
          } })
        }
      }
    ]
  }

  /** Recuerda con la creación el gasto que el usuario aceptó: no se le vuelve a preguntar en cada versión. */
  function recordarGasto(c: Creacion, gasto: string) {
    autorizadas.add(c.id)
    if (c.gastoAceptado === gasto) return
    const actual = ctx.creaciones.get(c.id) ?? c
    ctx.creaciones.guardar?.({ ...actual, gastoAceptado: gasto })
  }

  /**
   * Antes de un turno del agente de una creación que gasta (voz, clips): permiso UNA vez por creación. Queda guardado
   * con ella (sobrevive a reiniciar Obsicut); solo se vuelve a pedir si el gasto cambia (p. ej. si luego se eligen clips).
   */
  function permisoDeCreacion(c: Creacion, que: string, args: Record<string, unknown>): ResultadoHerramienta | null {
    const gasto = gastoDeCreacion(c)
    if (!gasto || c.gastoAceptado === gasto) return null
    if (autorizadas.has(c.id) && c.gastoAceptado === undefined) return null
    const clave = `creacion:${c.id}:${que}`
    if (confirmado(clave, args)) {
      recordarGasto(c, gasto)
      return null
    }
    return pedirPermiso(clave, `${gasto} (lo aceptas una vez para esta creación).`)
  }
}
