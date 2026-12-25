import { medioArrastrado } from '../arrastreMedio'
import { hayModalAbierto } from '../modalEditor'
import React, { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { VistaPrevia } from '../hooks/vistaprevia'
import {
  ajustarClip,
  ponerLut,
  cambiarCurva,
  ubicar,
  MODOS_FUSION,
  seguirConCapa,
  esquinasIniciales,
  pedidoSuperficie,
  pegarConEsquinas,
  type ModoFusion,
  claveCapaEn,
  estadoCapa,
  ponerClaveCapa,
  quitarClaveCapa,
  type ParametroClaveCapa,
  ajustesEn,
  claveEn,
  PARAMETROS_CLAVE,
  ponerClave,
  quitarClave,
  type ParametroClave,
  aplicarLook,
  COLOR_NEUTRO,
  EFECTOS_VIDEO,
  filtroColorCss,
  LOOKS,
  PELICULAS,
  cambiarPista,
  cambiarVelocidad,
  PISTAS_ENCIMA,
  pistaDeCapa,
  esDebajo,
  capaReemplazable,
  ajustarSonidoClip,
  sonidoDe,
  LIMITES_VELOCIDAD,
  PISTAS,
  velocidadDe,
  type PistaId,
  anadirCapa,
  cambiarTexto as cambiarTextoTL,
  ajustesDe,
  anadirTexto,
  cambiarMusica,
  ponerMusica,
  LIMITES_TAMANO,
  FUENTES_TEXTO,
  MAX_FUNDIDO,
  fundirClip,
  type AjustesClip,
  type MusicaTL,
  borrarClip,
  borrarTexto,
  cambiarTexto,
  dividir,
  duplicarClip,
  duracionTimeline,
  DURACION_MINIMA,
  finSinNegro,
  conNegroHasta,
  moverClip,
  puntosIman,
  encajarBordes,
  recortarClip,
  tramos,
  vozEnTimeline,
  type PosicionTexto,
  type CapaTL,
  aplicarPlantillaCapa,
  type Timeline,
  borrarVoz,
  cambiarVoz,
  silenciarClip,
  llenarClip,
  capaNueva,
  cambiarCapa,
  borrarCapa,
  anadirSonido,
  cambiarSonido,
  borrarSonido,
  DURACION_IMAGEN,
  insertarClip,
  TIPO_ARRASTRE_MEDIO,
  SONIDOS_INCLUIDOS,
  MAX_FUNDIDO_SONIDO,
  TIPOS_SONIDO,
  type TipoSonido,
  VOLUMEN_SONIDO,
  cambiarFiltros,
  cambiarFiltrosClip,
  FILTROS,
  TRANSICIONES,
  GRUPOS_TRANSICION,
  COLOR_PINTADO,
  ANIMAR_CAPA,
  BUCLES_CAPA,
  type BucleCapa,
  FUERZA_BUCLE,
  TOMAS_CAMARA,
  type TipoAnimar,
  type TransicionClip,
  MOVIMIENTOS_CAPA,
  type EntradaCapa,
  type FinCapa,
  COLORES_MARCADOR,
  LIMITES_AJUSTES,
  ponerMarcador,
  cambiarMarcador,
  borrarMarcador,
  extraerRango,
  rodarCorte,
  ESTILOS_SUBTITULO,
  PLANTILLAS_TEXTO,
  subtitulosDesdeVoz,
  type PalabraVoz,
  quitarSubtitulos,
  anadirAjusteCapa,
  cambiarAjusteCapa,
  borrarAjusteCapa,
  AJUSTES_DE_CAPA,
  type AjusteDeCapa,
  cambiarAngulo,
  clipsSeguidos,
  desanidarClip,
  ponerClaveRampa,
  quitarClaveRampa,
  velocidadEnFuente,
  fuenteEnClip,
  clipEnFuente,
  cambiarZonas,
  zonaEn,
  MAX_ZONAS,
  type ZonaTL,
  ponerClaveVolumen,
  quitarClaveVolumen,
  valorClave,
  PISTAS_SONIDOS,
  PISTAS_TEXTO,
  clipACapa,
  capaAClip,
  motivoClipNoPasaAEncima,
  capaPasaAlVideo,
  deslizarContenido,
  desplazarClip,
  type ColorMarcador, unirAudio, dividirSonido, dividirVoz, dividirMusica, cambiarTramoMusica, borrarTramoMusica, tramosMusica,
  CANALES_CURVA,
  type LutClip
} from '../../../shared/timeline'
import type { OpcionesEditable, OpcionesExport, PistaIncluida } from '../../../shared/api'
import type { TranscriptSegment } from '../../../shared/types'
import type { Historial } from '../hooks/timeline'
import { Icon, type IconName } from '../Icons'
import { Onda } from './Onda'
import { EditorCurvas } from './EditorCurvas'
import { ControlMezclador } from './Mezclador'
import { useMenuContextual, type OpcionMenu } from './MenuContextual'
import { InspectorVoz, type GenerarVoz, type GrabarVoz } from './InspectorVoz'
import { CarrilesTexto, EstiloTexto, PosicionTextoInspector, RomboTexto } from './EstiloTexto'
import { alinearPiezas, cajaDePieza, moverPiezas, type Alineacion, type Pieza } from '../grupo'
import { SinTaparCara, capaSeMueve, textoSeMueve } from './SinTaparCara'
import type { CajaEspacio } from '../../../shared/espacio'
import type { Caja } from '../guias'
import { traducirTecla } from '../../../shared/atajos'
import { duplicarCapa, duplicarTexto, estiloDeCapa, estiloDeTexto, ordenarCapa, pegarEstiloCapa, pegarEstiloTexto, type EstiloCapa, type TextoTL } from '../../../shared/timeline'
import { EstilosCapa } from './EstilosCapa'
import { BibliotecaVisual } from './BibliotecaVisual'
import { cuadriculaCapas, insertarPiezas } from '../../../shared/recursos'
import { cambiarTextoEn, textoEn } from '../../../shared/timeline'
import { CROMA_INICIAL, LIMITE_BORDE_CAPA, bezierClaveCapa, curvaClaveCapa, formaClave } from '../../../shared/timeline'
import { CurvaLibre } from './CurvaLibre'
import { conPalabraQueSuena, DURACIONES_ANIMACION, durEntradaCapa, durSalidaCapa, durSalidaTexto, porPalabras, type SalidaCapa } from '../../../shared/timeline'

import { resumenGrafico } from '../../../shared/grafico'
import { porcentajeFino, ValorArrastrable } from './ValorArrastrable'
import { CarrilClaves } from './CarrilClaves'
import { BarraZoom } from './BarraZoom'
import { MuestraTransicion } from './MuestraTransicion'
import { PortadaModal } from './PortadaModal'
import { AnimacionesTexto } from './AnimacionesTexto'
import { EstilosTexto } from './EstilosTexto'
import { ColorBoton, coloresDelProyecto, LetraBoton } from './ControlesTexto'
import { moverClave, moverClaveCapa, moverClaveRampa, moverClaveVolumen } from '../../../shared/timeline'
import { borrarHastaCabezal, SALIDA_TEXTO_S, durEntradaTexto, FUNDIDO_SALIDA_MUSICA, musicaNueva, VOLUMEN_MUSICA, esIdLetra, type LetraTL, pintaDeTexto, ponerPlantillaTexto, ponerPortada, type MovimientoTexto, type PintaTexto } from '../../../shared/timeline'

/**
 * La timeline editable: regla, pista de video magnética, pista de textos y la voz
 * (la transcripción en tiempo de timeline). Todo cambio pasa por `historial.aplicar`,
 * así que todo se puede deshacer; mientras se arrastra, se enseña un borrador.
 */

export interface ControlExportar {
  activo: boolean
  pct: number
  hayTranscripcion: boolean
  hayArchivo: boolean
  /** El material ya es vertical: el formato «original» ya es 9:16. */
  vertical: boolean
  onExportar: (opciones: OpcionesExport) => void
  modoFondo?: import('../../../shared/vistaprevia').ModoFondo
  elegirFondo?: (modo: import('../../../shared/vistaprevia').ModoFondo) => void
  /** Ir dejando hecha la exportación (null: parar). */
  onPreparar?: (timeline: Timeline | null, opciones: OpcionesExport | null) => void
  onAbrir: () => void
  /** El proyecto editable para Premiere y DaVinci Resolve (sin él, no se ofrece). */
  onExportarEditable?: (timeline: Timeline, opciones: OpcionesEditable) => void
  /** Se está armando el proyecto editable. */
  editableActivo?: boolean
  /** Dónde va a quedar el MP4. */
  destino?: string
}

export type Elegido = { tipo: 'clip' | 'texto' | 'musica' | 'voz' | 'capa' | 'sonido' | 'ajuste'; id: string } | null

const IMAN_PX = 8
const PASOS_REGLA = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200]

/** 75.4 → "1:15.4" */
export function tc(segundos: number, decimas = true): string {
  const s = Math.max(0, segundos)
  const min = Math.floor(s / 60)
  const resto = s - min * 60
  const entero = Math.floor(resto)
  const base = `${min}:${String(entero).padStart(2, '0')}`
  return decimas ? `${base}.${Math.floor((resto - entero) * 10)}` : base
}

/** El código de tiempo de Premiere: 75.4 s a 30 cuadros → "00:01:15:12". */
export function tcCuadros(segundos: number, fps = 30): string {
  const f = Math.max(1, Math.round(fps))
  const total = Math.round(Math.max(0, segundos) * f)
  const cuadro = total % f
  const s = Math.floor(total / f)
  const dos = (n: number) => String(n).padStart(2, '0')
  return `${dos(Math.floor(s / 3600))}:${dos(Math.floor(s / 60) % 60)}:${dos(s % 60)}:${dos(cuadro)}`
}

/**
 * Lo que se escribe en el código de tiempo, en segundos: «00:01:02:15» (horas, minutos, segundos y cuadros), «1:02»,
 * «62.5» o «+15» / «-15» (cuadros desde `ahora`). Null si no se entiende.
 */
export function leerCodigoTiempo(texto: string, fps = 30, ahora = 0): number | null {
  const t = texto.trim().replace(',', '.')
  const f = Math.max(1, Math.round(fps))
  const relativo = t.match(/^([+-])\s*(\d+)$/)
  if (relativo) return Math.max(0, ahora + (relativo[1] === '-' ? -1 : 1) * (Number(relativo[2]) / f))
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t)
  const partes = t.split(/[:;]/)
  if (partes.length < 2 || partes.length > 4 || partes.some((x) => !/^\d+(\.\d+)?$/.test(x))) return null
  const n = partes.map(Number)
  if (n.length === 4) return n[0] * 3600 + n[1] * 60 + n[2] + n[3] / f
  if (n.length === 3) return n[0] * 3600 + n[1] * 60 + n[2]
  return n[0] * 60 + n[1]
}

/** Las herramientas de la línea de tiempo (como la paleta de Premiere). */
export type Herramienta = 'seleccion' | 'rodar' | 'deslizar' | 'desplazar' | 'cuchilla' | 'mano'
const HERRAMIENTAS: { id: Herramienta; nombre: string; tecla: string; icono: IconName; para: string }[] = [
  {
    id: 'seleccion',
    nombre: 'Selección',
    tecla: 'V',
    icono: 'seleccion',
    para: 'elegir, mover y recortar (en la pista de video, recortar un borde corre todo lo de después: es el recorte de onda)'
  },
  { id: 'rodar', nombre: 'Mover el corte', tecla: 'N', icono: 'rodar', para: 'arrastra el corte entre dos clips: uno se alarga lo que el otro se acorta' },
  { id: 'deslizar', nombre: 'Deslizar', tecla: 'Y', icono: 'deslizar', para: 'arrastra un clip para mostrar otro tramo de su video sin moverlo ni cambiar su duración' },
  { id: 'desplazar', nombre: 'Desplazar', tecla: 'U', icono: 'desplazar', para: 'arrastra un clip entre sus vecinos: él no cambia y los de los lados se ajustan' },
  { id: 'cuchilla', nombre: 'Cuchilla', tecla: 'C', icono: 'scissors', para: 'cortar un clip donde hagas clic' },
  { id: 'mano', nombre: 'Mano', tecla: 'H', icono: 'mano', para: 'arrastrar para recorrer la línea de tiempo' }
]

function navegarPestanas(e: React.KeyboardEvent<HTMLDivElement>) {
  const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="tab"]'))
  const i = tabs.findIndex(tab => tab === e.target)
  if (i < 0) return
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
  const vertical = e.key === 'ArrowDown' || e.key === 'ArrowUp'
  const paso = vertical ? tabs.findIndex(t => t.offsetTop !== tabs[0].offsetTop) : 0
  const destino = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1,
    ArrowDown: paso > 0 && i + paso < tabs.length ? i + paso : i,
    ArrowUp: paso > 0 && i >= paso ? i - paso : i }[e.key]
  if (destino == null) return
  e.preventDefault()
  const tab = tabs[(destino + tabs.length) % tabs.length]
  tab.focus()
  tab.click()
}

function esCampoDeTexto(objetivo: EventTarget | null): boolean {
  const el = objetivo as HTMLElement | null
  if (!el) return false
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
}

const NOMBRES_ANIMO: Record<string, string> = { alegre: 'Alegre', calma: 'Calma', emotiva: 'Emotiva', epica: 'Épica', misterio: 'Misterio', tensa: 'Tensa' }

export function TimelineEditor({
  timeline,
  onAviso,
  duracionFuente,
  duracionDe,
  nombreDe,
  onAgregarClips,
  agregandoClips,
  transcript,
  tiempo,
  reproduciendo,
  onBuscar,
  onAlternar,
  historial,
  elegido,
  onElegir,
  varios: variosFuera,
  onVarios,
  exportar,
  importarMusica,
  generarVoz,
  grabarVoz,
  onMediosBiblioteca,
  onCambiarArchivo,
  onQuitarFondo,
  onAnimarCapa,
  quitandoFondo,
  gotero = null,
  onGotero,
  medios,
  duraciones,
  ponerSonido,
  paneles,
  distribucion,
  pro = false,
  importarLut,
  panelMedios,
  panelSubtitulos,
  pestanasExtra,
  miniaturaDe,
  urlDe,
  ondaDe,
  onCongelar,
  congelando,
  onEstabilizar,
  onEfectos,
  estabilizando,
  onSepararPersona,
  separandoPersona,
  onBorrarObjeto,
  onCambiarCielo,
  onRecortarObjeto,
  onExportarCuadro,
  onPantallaCompleta,
  pantallaCompleta,
  sacandoCuadro,
  onAnidar,
  anidando,
  onSepararAudio,
  onPalabrasDeVoces,
  separando,
  seguirZona,
  pegarSuperficie,
  buscarCaras,
  fps = 30,
  vistaPrevia,
  portadaDe
}: {
  /** El proyecto y la medida del video, para la portada (sin ella, no se ofrece). */
  portadaDe?: { proyectoId: string; ancho: number; alto: number }
  /** La vista previa renderizada: se marca en la regla qué tramos pesados ya están listos. */
  vistaPrevia?: VistaPrevia | null
  /** Sigue una zona tapada por el video (una cara que se mueve). */
  /** Dónde están las caras en un tramo de la timeline (en fracciones del cuadro), para no taparlas. */
  buscarCaras?: (timeline: Timeline, desde: number, hasta: number) => Promise<{ caras: CajaEspacio[]; muestras: number; pedidas: number }>
  seguirZona?: (
    fuente: string,
    pedido: { desde: number; hasta: number; en: number; x: number; y: number; ancho: number; alto: number }
  ) => Promise<{ recorrido: { f: number; x: number; y: number }[]; perdido: number }>
  /** Sigue una superficie plana del video (sus cuatro esquinas en cada momento), para pegarle una capa. */
  pegarSuperficie?: (fuente: string, pedido: { desde: number; hasta: number; en: number; esquinas: [number, number][] }) => Promise<{ recorrido: { f: number; c: [number, number][] }[]; perdido: number }>
  /** Separa el sonido del clip (lo pasa a la pista de sonidos). */
  /** Separa el sonido de uno o varios clips en la pista de sonidos. */
  onSepararAudio?: (ids: string | string[]) => void
  /** Las palabras de los audios de voz con sus segundos (para subtítulos al ritmo de la voz). */
  onPalabrasDeVoces?: (archivos: string[]) => Promise<Record<string, PalabraVoz[]>>
  separando?: boolean
  /** Anida varios clips seguidos en uno. */
  onAnidar?: (ids: string[]) => void
  anidando?: boolean
  /** Guarda el cuadro del cabezal como imagen. */
  onExportarCuadro?: () => void
  /** Ver el monitor a pantalla completa (o volver). */
  onPantallaCompleta?: () => void
  pantallaCompleta?: boolean
  sacandoCuadro?: boolean
  /** Estabiliza un clip de video (su tramo sale estable a la biblioteca). */
  onEstabilizar?: (clipId: string) => void
  /** Abre los efectos (Flow) para un clip de video. */
  onEfectos?: (clipId: string) => void
  /** El clip que se está estabilizando. */
  estabilizando?: string | null
  /** Separa a la persona del fondo del clip y la pone encima (para textos y piezas detrás de ella, o cambiar el fondo). */
  onSepararPersona?: (clipId: string) => void
  /** Recorta el objeto marcado con una zona «Recortar» (rotoscopia por clic) y lo deja encima del clip, con transparencia. */
  onRecortarObjeto?: (clipId: string) => void
  /** Cambia el cielo del clip (un cielo de la lista o la ruta de una imagen) y deja el clip con el cielo nuevo encima. */
  onCambiarCielo?: (clipId: string, cielo: string) => void
  /** Borra el objeto marcado con una zona «Borrar» del clip y deja el clip sin él encima. */
  onBorrarObjeto?: (clipId: string) => void
  /** El clip al que se le está separando la persona, y cuánto lleva (0 a 1). */
  separandoPersona?: { clip: string; pct: number } | null
  /** Congela el cuadro del cabezal: lo pone como un clip quieto ahí mismo. */
  onCongelar?: () => void
  congelando?: boolean
  /** La clave de la onda de una fuente de video (su sonido, dibujado en sus clips). */
  ondaDe?: (fuente: string) => string | undefined
  /** Los cuadros por segundo del proyecto (para el código de tiempo y el avance cuadro a cuadro). */
  fps?: number
  /** La miniatura de una fuente (el video principal o un medio), para verla dentro de sus clips. */
  miniaturaDe?: (fuente: string) => string | undefined
  /** La dirección de un archivo del proyecto (para dibujar la onda de un audio). */
  urlDe?: (archivo: string) => string
  /** Elegir un LUT (.cube) del equipo; devuelve el LUT ya copiado al proyecto, o null. */
  importarLut?: () => Promise<LutClip | null>
  /** Dónde se dibuja cada parte del editor: la biblioteca (izquierda), el inspector (derecha) y el transporte (bajo el monitor). */
  paneles: { biblioteca: HTMLElement | null; inspector: HTMLElement | null; transporte: HTMLElement | null }
  distribucion?: ReactNode
  /**
   * «Modo Pro»: las herramientas de Premiere a la vista (marcas, entrada y salida, «Extraer» y borrar a un lado del
   * cabezal). Sin él no salen ni en los botones ni en los menús, y sus teclas no hacen nada.
   */
  pro?: boolean
  /** La pestaña «Medios» de la biblioteca (los archivos del proyecto). */
  panelMedios?: ReactNode
  /** Los subtítulos animados con HyperFrames (estilo, colores y volver a animarlos). */
  panelSubtitulos?: ReactNode
  /** Más pestañas de la biblioteca (historial, cámaras, gráficos, IA…). */
  pestanasExtra?: { id: string; nombre: string; icono: IconName; contenido: ReactNode }[]
  timeline: Timeline
  duracionFuente: number
  /** Lo que puede durar cada fuente (el video principal, otro video, una imagen). */
  duracionDe?: (fuente: string) => number
  nombreDe?: (fuente: string) => string
  /** Agrega varios videos o imágenes y los pone al final. */
  onAgregarClips?: () => void
  agregandoClips?: boolean
  transcript?: TranscriptSegment[]
  tiempo: number
  reproduciendo: boolean
  onBuscar: (t: number) => void
  onAlternar: () => void
  historial: Historial
  elegido: Elegido
  onElegir: (e: Elegido) => void
  /** Lo elegido de más (Ctrl + clic), compartido con el monitor; sin él, la línea de tiempo lleva el suyo. */
  varios?: NonNullable<Elegido>[]
  onVarios?: React.Dispatch<React.SetStateAction<NonNullable<Elegido>[]>>
  exportar: ControlExportar
  /** Abre el selector de audio; devuelve la pista copiada al proyecto o null. */
  importarMusica: (pista?: string) => Promise<MusicaTL | null>
  /** Genera una frase de narración con una voz (sin agente); sin esto, la voz no se edita a mano. */
  generarVoz?: GenerarVoz
  /** Grabar una frase con tu voz (el micrófono). */
  grabarVoz?: GrabarVoz
  /** Cambia el archivo del clip por otro que elija el usuario (otra foto, otro video). */
  onMediosBiblioteca?: (medios: import('../../../shared/types').MedioProyecto[]) => void
  onCambiarArchivo?: (clipId: string, tipo?: 'clip' | 'capa') => void
  /** Quita el fondo liso de la imagen de una capa (la cambia por su recorte). */
  onQuitarFondo?: (capaId: string) => void
  /** Anima la imagen de una capa (respira, se balancea, ondea…) o la deja quieta (null). */
  onAnimarCapa?: (capaId: string, tipo: TipoAnimar | BucleCapa | null) => void
  quitandoFondo?: boolean
  /** La capa a la que se le elige con el gotero el color a quitar (chroma key), y cómo empezar o dejar de elegir. */
  gotero?: string | null
  onGotero?: (capa: string | null) => void
  /** Un aviso corto (por qué no se pudo pasar un clip de pista). */
  onAviso?: (texto: string) => void
  /** La biblioteca: lo que se puede poner encima del video. */
  medios?: { id: string; nombre: string; tipo: 'video' | 'imagen'; conAudio?: boolean; generado?: 'ia'; ancho?: number; alto?: number }[]
  /** Lo que dura cada medio (para validar las capas). */
  duraciones?: Record<string, number>
  /** Copia un efecto de sonido al proyecto (uno incluido o, sin id, uno del equipo). */
  ponerSonido?: (incluido?: string) => Promise<{ archivo: string; nombre: string; duracion: number } | null>
}) {
  // Selección múltiple: lo que se suma con Ctrl o Mayús + clic (además de lo elegido). Sirve para borrar varios de una vez.
  const [variosPropios, setVariosPropios] = useState<NonNullable<Elegido>[]>([])
  const varios = variosFuera ?? variosPropios
  const setVarios = onVarios ?? setVariosPropios
  const enVarios = (id: string) => varios.some((v) => v.id === id)
  /** Con Ctrl o Mayús, el clic suma o quita de la selección en vez de elegir. Devuelve si lo hizo. */
  function sumar(e: React.PointerEvent, cual: NonNullable<Elegido>): boolean {
    if (!(e.ctrlKey || e.metaKey || e.shiftKey) || e.button !== 0) return false
    e.preventDefault()
    e.stopPropagation()
    setVarios((antes) => {
      const base = antes.length || !elegido || elegido.tipo === 'musica' ? antes : [elegido]
      return base.some((v) => v.id === cual.id) ? base.filter((v) => v.id !== cual.id) : [...base, cual]
    })
    return true
  }
  // Elegir otra cosa con un clic normal (o nada) deshace la selección múltiple.
  // Una capa que se bloquea con el gotero activo lo deja: el gotero no puede cambiar una capa bloqueada.
  useEffect(() => {
    if (gotero && timeline.capas?.find((c) => c.id === gotero)?.bloqueado) onGotero?.(null)
  }, [gotero, timeline.capas, onGotero])
  useEffect(() => {
    setVarios((antes) => (antes.length && (!elegido || !antes.some((v) => v.id === elegido.id)) ? [] : antes))
  }, [elegido])
  /** Si una fuente es un video (la velocidad no tiene sentido en una foto). */
  const esVideo = (fuente: string) => fuente === 'principal' || medios?.find((m) => m.id === fuente)?.tipo === 'video'
  /** Si el clip tiene sonido que separar (un video con audio). */
  const conSonido = (fuente: string) => fuente === 'principal' || (medios?.find((m) => m.id === fuente)?.tipo === 'video' && medios.find((m) => m.id === fuente)?.conAudio !== false)
  const clasePista = (id: PistaId) => `${tl.pistas?.[id]?.bloqueada ? 'is-bloqueada' : ''} ${tl.pistas?.[id]?.oculta ? 'is-oculta' : ''}`
  // ===== Efectos: se aplican al clip elegido con un clic, o a cualquier clip arrastrándolos sobre él =====
  const [buscarEfecto, setBuscarEfecto] = useState('')
  // El sonido de la biblioteca que se está oyendo (el play de su fila): uno a la vez.
  const [oyendoSonido, setOyendoSonido] = useState<string | null>(null)
  // Los sonidos que el agente creó con IA: se leen al abrir la pestaña de audio (pueden haber cambiado mientras trabajaba).
  const [sonidosPropios, setSonidosPropios] = useState<{ id: string; nombre: string; tipo: TipoSonido; para: string }[]>([])
  // El paquete de sonidos (miles): se busca por categoría o por palabras y se muestran los primeros que coinciden.
  const [paqueteCategorias, setPaqueteCategorias] = useState<{ categoria: string; cantidad: number }[]>([])
  const [paqueteCategoria, setPaqueteCategoria] = useState('')
  const [paqueteTexto, setPaqueteTexto] = useState('')
  const [paqueteResultado, setPaqueteResultado] = useState<{ total: number; sonidos: { id: string; nombre: string; categoria: string; sub?: string; duracion: number }[] }>({ total: 0, sonidos: [] })
  const audioSonido = useRef<HTMLAudioElement | null>(null)
  useEffect(() => () => audioSonido.current?.pause(), [])
  // La música que trae Obsicut, por ánimo.
  const [pistas, setPistas] = useState<PistaIncluida[]>([])
  const [animoPistas, setAnimoPistas] = useState('')
  function pararSonido(): void {
    audioSonido.current?.pause()
    audioSonido.current = null
    setOyendoSonido(null)
  }
  function oirSonido(id: string, musica = false): void {
    audioSonido.current?.pause()
    audioSonido.current = null
    if (oyendoSonido === id) return setOyendoSonido(null)
    const a = new Audio(musica ? `recorte-media://musica/${id}.mp3` : `recorte-media://sonidos/${id}.wav`)
    audioSonido.current = a
    const parar = (): void => {
      // Un audio viejo que termina tarde no debe borrar el estado del nuevo.
      if (audioSonido.current !== a) return
      setOyendoSonido((x) => (x === id ? null : x))
    }
    a.onended = parar
    a.onerror = parar
    setOyendoSonido(id)
    a.play().catch(parar)
  }
  const [cieloElegido, setCieloElegido] = useState('atardecer')
  const { looks, efectos, transiciones, camaras, peliculas, sinResultados } = useMemo(() => {
    const normalizar = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    const palabras = normalizar(buscarEfecto).split(/\s+/).filter(Boolean)
    const coincide = (grupo: string, x: { nombre: string; para?: string }) => {
      if (!palabras.length) return true
      const texto = normalizar(`${grupo} ${x.nombre} ${x.para ?? ''}`)
      return palabras.every(p => texto.includes(p))
    }
    const looks = LOOKS.filter(x => coincide('Looks de color', x))
    const efectos = EFECTOS_VIDEO.filter(x => coincide('Efectos de video', x))
    const transiciones = TRANSICIONES.filter(x => coincide('Transiciones ' + x.grupo, x))
    const camaras = TOMAS_CAMARA.filter(x => coincide('Movimientos de cámara', x))
    const peliculas = PELICULAS.filter(x => coincide('Película', x))
    const sinResultados = ![looks, efectos, transiciones, camaras, peliculas].some(lista => lista.length)
    return { looks, efectos, transiciones, camaras, peliculas, sinResultados }
  }, [buscarEfecto])
  type Efecto = { tipo: 'look' | 'ajustes'; ajustes: AjustesClip } | { tipo: 'transicion'; id: TransicionClip }
  const TIPO_EFECTO = 'application/x-recorte-efecto'
  function aplicarEfecto(clipId: string | undefined, efecto: Efecto) {
    if (!clipId) return
    if (efecto.tipo === 'transicion') {
      const c = timeline.clips.find((x) => x.id === clipId)
      if (!c || timeline.clips[0]?.id === clipId) {
        onAviso?.('Elige el segundo clip o uno posterior para crear una transición desde el anterior.')
        return
      }
      const nueva = fundirClip(timeline, clipId, c.fundido ?? 0.45, efecto.id)
      if (!nueva.clips.find(x => x.id === clipId)?.fundido) {
        onAviso?.('Este clip es demasiado corto para una transición. Alárgalo a 0,2 s como mínimo.')
        return
      }
      historial.aplicar(nueva)
    } else historial.aplicar(efecto.tipo === 'look' ? aplicarLook(timeline, clipId, efecto.ajustes) : ajustarClip(timeline, clipId, efecto.ajustes))
    onElegir({ tipo: 'clip', id: clipId })
  }
  function arrastrarEfecto(e: React.DragEvent, efecto: Efecto) {
    e.dataTransfer.setData(TIPO_EFECTO, JSON.stringify(efecto))
    e.dataTransfer.effectAllowed = 'copy'
  }
  const [sobreClip, setSobreClip] = useState<string | null>(null)
  /** Un clip de la línea de tiempo recibe el efecto que se suelte encima. */
  const recibeEfecto = (clipId: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(TIPO_EFECTO)) return
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect = 'copy'
      if (sobreClip !== clipId) setSobreClip(clipId)
    },
    onDragLeave: () => setSobreClip((v) => (v === clipId ? null : v)),
    onDrop: (e: React.DragEvent) => {
      const dato = e.dataTransfer.getData(TIPO_EFECTO)
      if (!dato) return
      e.preventDefault()
      e.stopPropagation()
      setSobreClip(null)
      try {
        aplicarEfecto(clipId, JSON.parse(dato) as Efecto)
      } catch {
        // Un arrastre que no es un efecto: nada.
      }
    }
  })
  // La pestaña abierta de la biblioteca.
  const [pestana, setPestana] = useState('medios')
  const posiciones = useRef(new Map<string, number>())
  const cuerpoBiblioteca = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const panel = cuerpoBiblioteca.current
    if (panel) panel.scrollTop = posiciones.current.get(pestana) ?? 0
  }, [pestana, paneles.biblioteca])
  // Al irse de la pestaña de audio, el play se queda sin su botón de parar: se corta.
  useEffect(() => {
    if (pestana === 'audio') return
    audioSonido.current?.pause()
    audioSonido.current = null
    setOyendoSonido(null)
  }, [pestana])
  useEffect(() => {
    if (pestana !== 'audio') return
    void window.recorte.sonidosPropios().then((l) => setSonidosPropios(l as typeof sonidosPropios)).catch(() => {})
    void window.recorte.sonidosPaqueteCategorias().then(setPaqueteCategorias).catch(() => {})
    void window.recorte.musicaIncluida().then(setPistas).catch(() => {})
  }, [pestana])
  useEffect(() => {
    if (pestana !== 'audio' || (!paqueteCategoria && !paqueteTexto.trim())) {
      setPaqueteResultado({ total: 0, sonidos: [] })
      return
    }
    // Con la tecla recién pulsada no se busca todavía; y una respuesta vieja no pisa a la nueva.
    let vigente = true
    const espera = setTimeout(() => {
      void window.recorte
        .sonidosPaqueteBuscar(paqueteTexto, paqueteCategoria)
        .then((r) => vigente && setPaqueteResultado(r))
        .catch(() => {})
    }, 200)
    return () => {
      vigente = false
      clearTimeout(espera)
    }
  }, [pestana, paqueteTexto, paqueteCategoria])
  // Al pasar a pantalla completa la biblioteca queda fuera de vista, con su botón de parar: también se corta.
  useEffect(() => {
    if (!pantallaCompleta) return
    audioSonido.current?.pause()
    audioSonido.current = null
    setOyendoSonido(null)
  }, [pantallaCompleta])
  /** La pista sobre la que se está arrastrando un medio de la biblioteca. */
  const [fantasma, setFantasma] = useState<{ pista: 'video' | 'encima' | 'debajo'; t: number; fila: number } | null>(null)
  const destino = fantasma?.pista ?? null
  /** Resalta una pista (al arrastrar un clip o una capa de una a otra) o la apaga; sin vista fantasma. */
  const setDestino = (pista: 'video' | 'encima' | 'debajo' | null) => setFantasma((f) => (pista ? (f?.pista === pista ? f : { pista, t: 0, fila: 1 }) : null))
  // Un arrastre que termina fuera de las pistas (Esc, o suelto en otra parte) apaga la vista fantasma.
  useEffect(() => {
    const fin = () => setFantasma(null)
    window.addEventListener('dragend', fin)
    window.addEventListener('drop', fin)
    return () => {
      window.removeEventListener('dragend', fin)
      window.removeEventListener('drop', fin)
    }
  }, [])
  const [nuevaVoz, setNuevaVoz] = useState(false)
  const [panelExportar, setPanelExportar] = useState(false)
  const ventanaExportar = useRef<HTMLDialogElement>(null)
  const botonExportar = useRef<HTMLButtonElement>(null)
  const exportarSeAbrio = useRef(false)
  // Al abrir la ventana de exportar el foco entra en ella (así Esc la cierra); al cerrarla vuelve al botón.
  useLayoutEffect(() => {
    const ventana = ventanaExportar.current
    if (panelExportar && ventana) {
      exportarSeAbrio.current = true
      ventana.showModal()
      ventana.querySelector<HTMLElement>('.exp-ventana')?.focus()
      return () => ventana.close()
    } else if (exportarSeAbrio.current) {
      exportarSeAbrio.current = false
      botonExportar.current?.focus()
    }
  }, [panelExportar])
  const [formato, setFormato] = useState<OpcionesExport['formato']>('original')
  const [subtitulos, setSubtitulos] = useState(false)
  const [resolucion, setResolucion] = useState<NonNullable<OpcionesExport['resolucion']>>('original')
  const [calidad, setCalidad] = useState<NonNullable<OpcionesExport['calidad']>>('normal')
  const [fpsSalida, setFpsSalida] = useState<'material' | '24' | '25' | '30' | '50' | '60'>('material')
  // La carpeta que eligió el usuario para guardar (se recuerda); sin elegir, la de sus videos de siempre.
  const [carpetaSalida, setCarpetaSalida] = useState<string | null>(() => {
    try {
      return localStorage.getItem('recorte.exportar.carpeta')
    } catch {
      return null
    }
  })
  const elegirCarpetaSalida = async (): Promise<void> => {
    const ruta = await window.recorte.exportarElegirCarpeta(carpetaSalida ?? undefined)
    if (!ruta) return
    setCarpetaSalida(ruta)
    try {
      localStorage.setItem('recorte.exportar.carpeta', ruta)
    } catch {
      /* sin memoria del navegador: queda para esta vez */
    }
  }
  const quitarCarpetaSalida = (): void => {
    setCarpetaSalida(null)
    try {
      localStorage.removeItem('recorte.exportar.carpeta')
    } catch {
      /* nada */
    }
  }
  const [nombreSalida, setNombreSalida] = useState('')
  const [codec, setCodec] = useState<NonNullable<OpcionesExport['codec']>>('h264')
  const [rango, setRango] = useState<{ entrada?: number; salida?: number }>({})
  const hayRango = rango.entrada !== undefined && rango.salida !== undefined && rango.salida - rango.entrada >= DURACION_MINIMA
  const [soloEntradaSalida, setSoloEntradaSalida] = useState(true)
  const [normalizar, setNormalizar] = useState(true)
  const [conMotor, setConMotor] = useState(false)
  // Apenas se suelta un cambio (un segundo y medio sin tocar nada ni reproducir), la exportación se va preparando sola: solo lo que cambió. Cualquier cambio la detiene.
  const preparar = useRef(exportar?.onPreparar)
  preparar.current = exportar?.onPreparar
  useEffect(() => {
    if (exportar?.modoFondo !== 'completo' || reproduciendo || exportar.activo || conMotor ||
        codec === 'h265' || (hayRango && soloEntradaSalida) || !timeline.clips.length) return
    const reloj = setTimeout(
      () => preparar.current?.(timeline, { formato: exportar?.vertical ? 'original' : formato, subtitulos: subtitulos && Boolean(exportar?.hayTranscripcion), resolucion, calidad, normalizar,
        ...(fpsSalida === 'material' ? {} : { fps: Number(fpsSalida) as OpcionesExport['fps'] }) }),
      1500
    )
    return () => {
      clearTimeout(reloj)
      preparar.current?.(null, null)
    }
  }, [timeline, reproduciendo, exportar?.activo, exportar?.vertical, exportar?.hayTranscripcion, conMotor, formato, subtitulos, resolucion, calidad, normalizar, codec, hayRango, soloEntradaSalida, fpsSalida, exportar?.modoFondo])
  const [borrador, setBorrador] = useState<Timeline | null>(null)
  const [insercion, setInsercion] = useState<number | null>(null)
  const [zoom, setZoom] = useState(1)
  const [escribiendoTc, setEscribiendoTc] = useState(false)
  const [muestraViva, setMuestraViva] = useState<TransicionClip | null>(null)
  /** La pestaña del inspector de un clip (como en CapCut): se queda al elegir otro clip. */
  const [pestanaClip, setPestanaClip] = useState<PestanaClip>('basico')
  const [portadaAbierta, setPortadaAbierta] = useState(false)
  // Un cuadro del video para la vista de la ventana de exportar (el del cabezal).
  const [cuadroExportar, setCuadroExportar] = useState<string | null>(null)
  useEffect(() => {
    if (!panelExportar || !portadaDe || !urlDe) return
    let vivo = true
    setCuadroExportar(null)
    void window.recorte
      .portadaCuadro(portadaDe.proyectoId, timeline, Math.max(0, Math.min(tiempo, Math.max(0, total - 0.05))))
      .then((r) => vivo && r.ok && r.archivo && setCuadroExportar(urlDe(r.archivo)))
      .catch(() => undefined)
    return () => {
      vivo = false
    }
    // Solo al abrir la ventana: el cuadro es el del cabezal en ese momento.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelExportar])

  /** Q y W: borra lo que queda a la izquierda o a la derecha del cabezal en el clip de debajo y cierra el hueco. */
  function accionHastaCabezal(lado: 'izquierda' | 'derecha') {
    const nueva = borrarHastaCabezal(timeline, tiempo, lado)
    if (nueva === timeline) return
    historial.aplicar(nueva)
    // Al borrar lo de la izquierda, lo que estaba en el cabezal pasa a donde empezaba el trozo borrado.
    if (lado === 'izquierda') {
      const corrido = duracionTimeline(timeline) - duracionTimeline(nueva)
      onBuscar(Math.max(0, tiempo - corrido))
    }
  }

  /** Al elegir una animación de un texto, el cabezal va donde se ve y reproduce (como CapCut, que la muestra al momento). */
  function verAnimacionTexto(t: TextoTL, que: 'entrada' | 'salida' | 'bucle') {
    const desde = que === 'salida' ? Math.max(t.inicio, t.inicio + t.duracion - 1) : que === 'bucle' ? t.inicio + durEntradaTexto(t.animacion) : t.inicio
    onBuscar(desde)
    if (!reproduciendo) onAlternar()
  }
  // La paleta de herramientas, el imán, la entrada/salida (I/O) y la marca elegida.
  const [herramienta, setHerramienta] = useState<Herramienta>('seleccion')
  const [conIman, setConIman] = useState(true)
  const [guiaIman, setGuiaIman] = useState<number | null>(null)
  const gestoIman = useRef<{ libre: boolean; guia: number | null } | null>(null)
  // Sin Modo Pro no hay entrada ni salida: al apagarlo, se olvidan (si no, «Repetir» y exportar seguirían usándolas).
  useEffect(() => {
    if (!pro) setRango({})
  }, [pro])
  const [repetir, setRepetir] = useState(false)
  const [marcaElegida, setMarcaElegida] = useState<string | null>(null)
  const [cortePrevio, setCortePrevio] = useState<number | null>(null)

  const [estiloSubs, setEstiloSubs] = useState('redes')
  /** La zona que se está siguiendo (clip y número) y el aviso del seguimiento. */
  const [siguiendo, setSiguiendo] = useState<{ clip: string; k: number } | null>(null)
  const [avisoSeguir, setAvisoSeguir] = useState('')
  // Una capa que se pone a seguir algo del video: cuál, mientras el seguidor trabaja, y lo que dijo.
  const [capaSiguiendo, setCapaSiguiendo] = useState<string | null>(null)
  const [avisoCapa, setAvisoCapa] = useState('')
  // Pegar una capa a una superficie: cuál se está siguiendo y qué pasó.
  const [capaPegando, setCapaPegando] = useState<string | null>(null)
  const [avisoPegar, setAvisoPegar] = useState<{ id: string; texto: string } | null>(null)

  const cuadro = 1 / Math.max(1, Math.round(fps))
  const [, forzar] = useState(0)
  const [anchoVisible, setAnchoVisible] = useState(800)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const lienzoRef = useRef<HTMLDivElement | null>(null)
  const textoRef = useRef<HTMLTextAreaElement | null>(null)
  const escribiendo = useRef(false)
  const timelineVivo = useRef(timeline)
  timelineVivo.current = timeline
  /**
   * Le pone a un texto una pinta (y su movimiento, si es una plantilla completa). Si usa una letra de la biblioteca que el
   * proyecto aún no tiene, la copia primero al proyecto: así se ve y se exporta igual.
   */
  const proyectoAbiertoRef = useRef(portadaDe?.proyectoId)
  proyectoAbiertoRef.current = portadaDe?.proyectoId
  const montadoRef = useRef(true)
  useEffect(() => {
    montadoRef.current = true
    return () => {
      montadoRef.current = false
    }
  }, [])
  // Cada elección de estilo anula las anteriores que aún esperan la copia de su letra.
  const eleccionEstilo = useRef(0)
  const ponerPlantilla = async (id: string, pinta: PintaTexto, movimiento?: MovimientoTexto, soloFuente?: boolean) => {
    const turno = ++eleccionEstilo.current
    const proyectoInicial = proyectoAbiertoRef.current
    let lleva = pinta
    let letraNueva: LetraTL | null = null
    const f = pinta.fuente
    if (f && esIdLetra(f) && !(timelineVivo.current.letras ?? []).some((l) => l.id === f)) {
      const letra = portadaDe ? await window.recorte.letraBibliotecaEnProyecto(portadaDe.proyectoId, f).catch(() => null) : null
      // La copia termina igual, pero no toca otro proyecto ni pisa una elección más nueva.
      if (!montadoRef.current || proyectoAbiertoRef.current !== proyectoInicial || turno !== eleccionEstilo.current) return
      if (letra) letraNueva = letra
      else lleva = { ...pinta, fuente: undefined }
    }
    // Se parte de la timeline de ahora (no de la de antes de esperar la copia): así no se deshace una edición hecha mientras tanto.
    const vigente = timelineVivo.current
    // Si solo se eligió la letra, el resto de la pinta es la de ahora (un color cambiado mientras tanto se respeta).
    const textoAhora = vigente.textos.find((x) => x.id === id)
    if (soloFuente && textoAhora) lleva = { ...pintaDeTexto(textoAhora), fuente: lleva.fuente }
    const yaEsta = (l: LetraTL) => (vigente.letras ?? []).some((x) => x.id === l.id)
    const base = letraNueva && !yaEsta(letraNueva) ? { ...vigente, letras: [...(vigente.letras ?? []), letraNueva] } : vigente
    historial.aplicar(ponerPlantillaTexto(base, id, lleva, movimiento))
  }
  const anclaZoom = useRef<{ t: number; x: number } | null>(null)

  const tl = borrador ?? timeline
  const enSolo = PISTAS.filter(p => p.audio && tl.pistas?.[p.id]?.solo)
  function irAPista(id: PistaId) {
    const area = scrollRef.current?.parentElement
    const fila = area?.querySelector<HTMLElement>(`.tl-nombre.p-${id}`)
    if (!area || !fila) return
    // No mover el cabezal ni el zoom horizontal al buscar otra pista.
    const margen = Math.max(0, (area.clientHeight - fila.offsetHeight) / 2)
    area.scrollTop += fila.getBoundingClientRect().top - area.getBoundingClientRect().top - margen
  }
  // Al seleccionar desde el monitor, mostrar la fila sin alterar el zoom ni el cabezal.
  useLayoutEffect(() => {
    const area = scrollRef.current?.parentElement
    const fila = lienzoRef.current?.querySelector<HTMLElement>('.tl-carril > .is-elegido')
    if (!area || !fila || !elegido || varios.length > 1) return
    const vista = area.getBoundingClientRect()
    const caja = fila.getBoundingClientRect()
    if (caja.bottom <= vista.top || caja.top >= vista.bottom) {
      area.scrollTop += caja.top - vista.top - (area.clientHeight - caja.height) / 2
    }
  }, [elegido?.tipo, elegido?.id, varios.length])
  // «Encima» tiene varias pistas de video: las usadas y una libre arriba (hasta PISTAS_ENCIMA) para subir algo.
  const ALTO_FILA = 30
  const capasArriba = (tl.capas ?? []).filter((c) => !esDebajo(c))
  const capasAbajo = (tl.capas ?? []).filter(esDebajo)
  const filasEncima = Math.min(PISTAS_ENCIMA, Math.max(1, ...capasArriba.map(pistaDeCapa)) + (capasArriba.length ? 1 : 0))
  // «Debajo»: pistas por detrás del video principal (la 0, la −1…): las usadas y una libre abajo, para sumar otra.
  const filasDebajo = Math.min(PISTAS_ENCIMA, Math.max(1, ...capasAbajo.map((c) => 1 - pistaDeCapa(c))) + (capasAbajo.length ? 1 : 0))
  const encimaRef = useRef<HTMLDivElement | null>(null)
  const debajoRef = useRef<HTMLDivElement | null>(null)
  // Las filas de «Debajo» cambian durante el arrastre (aparece una libre al llenarse): el gesto lee siempre las de ahora.
  const filasDebajoRef = useRef(filasDebajo)
  filasDebajoRef.current = filasDebajo
  // Igual con «Encima»: al llevar una capa a un carril vacío aparece una fila libre arriba, y el gesto cuenta con ella.
  const filasEncimaRef = useRef(filasEncima)
  filasEncimaRef.current = filasEncima
  const videoCarrilRef = useRef<HTMLDivElement | null>(null)
  /** Si el puntero está sobre ese carril (para pasar un medio de una pista a otra). */
  const sobreCarril = (ref: React.RefObject<HTMLDivElement | null>, x: number, y: number) => {
    const r = ref.current?.getBoundingClientRect()
    const vis = scrollRef.current?.getBoundingClientRect()
    if (!r || !vis) return false
    return x >= Math.max(r.left, vis.left) && x <= Math.min(r.right, vis.right) && y >= Math.max(r.top, vis.top) && y <= Math.min(r.bottom, vis.bottom)
  }
  // Los sonidos también van en varias pistas (las usadas y una libre arriba), para encimar efectos.
  const filasSonidos = Math.min(PISTAS_SONIDOS, Math.max(1, ...(tl.sonidos ?? []).map((s) => s.pista ?? 1)) + (tl.sonidos?.length ? 1 : 0))

  // Los textos también van en varias pistas (las usadas y una libre arriba), para encimar rótulos.
  // Durante un arrastre de texto las filas se quedan como estaban al empezar: así el carril no crece bajo el puntero.
  const [filasTextoFijas, setFilasTextoFijas] = useState<number | null>(null)
  const filasTexto = filasTextoFijas ?? Math.min(PISTAS_TEXTO, Math.max(1, ...tl.textos.map((x) => x.pista ?? 1)) + (tl.textos.length ? 1 : 0))
  const textoCarrilRef = useRef<HTMLDivElement | null>(null)

  /** La pista «Debajo» que hay bajo el puntero: la fila de arriba es la 0 y cada fila más abajo, una menos (−1, −2…). */
  const pistaDebajoEn = (clientY: number): number => {
    const caja = debajoRef.current?.getBoundingClientRect()
    if (!caja) return 0
    return -Math.min(filasDebajoRef.current - 1, Math.max(0, Math.floor((clientY - caja.top) / ALTO_FILA)))
  }
  /** La pista de «Encima» que hay bajo el puntero (la de arriba es la más alta). */
  const pistaEn = (clientY: number): number => {
    const caja = encimaRef.current?.getBoundingClientRect()
    if (!caja) return 1
    const filas = filasEncimaRef.current
    return Math.min(filas, Math.max(1, filas - Math.floor((clientY - caja.top) / ALTO_FILA)))
  }
  const lista = useMemo(() => tramos(tl), [tl.clips])
  const total = lista.at(-1)?.fin ?? 0
  // La escala no se encoge sola al recortar: saltaría todo bajo el ratón. Crece si la
  // timeline crece y vuelve a ajustarse con «Ajustar» o al cambiar de proyecto.
  const escala = useRef(1)
  if (!borrador) escala.current = Math.max(escala.current, total)
  const pps = (Math.max(120, anchoVisible - 40) / escala.current) * zoom
  const zoomMax = Math.max(1, escala.current / 2)
  const ancho = Math.max(anchoVisible, total * pps + 32)

  function ajustar() {
    anclaZoom.current = null
    if (scrollRef.current) scrollRef.current.scrollLeft = 0
    escala.current = Math.max(1, duracionTimeline(timeline))
    setZoom(1)
    forzar((x) => x + 1) // refresca aunque el zoom ya fuera 1
  }

  const voz = useMemo(() => vozEnTimeline(tl, transcript), [tl, transcript])

  const clipElegido = elegido?.tipo === 'clip' ? lista.find((t) => t.clip.id === elegido.id) : undefined
  // Las pestañas que tienen algo para este clip: una foto no tiene sonido ni velocidad, ni herramientas de IA.
  const pestanasClip = clipElegido ? PESTANAS_CLIP.filter((p) => {
    const f = clipElegido.clip.fuente
    if (p.id === 'audio') return esVideo(f) && conSonido(f)
    if (p.id === 'velocidad') return esVideo(f)
    if (p.id === 'ia') return esVideo(f) && Boolean(onEstabilizar || onEfectos || onSepararPersona || onCambiarCielo || onRecortarObjeto || onBorrarObjeto)
    return true
  }) : []
  const pestanaVista: PestanaClip = pestanasClip.some((p) => p.id === pestanaClip) ? pestanaClip : 'basico'
  const inspector = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (inspector.current) inspector.current.scrollTop = 0
  }, [elegido?.tipo, elegido?.id, varios.length > 1, pestanaVista, nuevaVoz])
  const textoElegido = elegido?.tipo === 'texto' ? tl.textos.find((x) => x.id === elegido.id) : undefined
  /** El texto elegido como está en el cabezal (con sus fotogramas clave). */
  const textoAhora = textoElegido ? textoEn(textoElegido, Math.min(textoElegido.duracion, Math.max(0, tiempo - textoElegido.inicio))) : undefined
  const musicaElegida = elegido?.tipo === 'musica' ? tl.musica : undefined
  const fraseElegida = elegido?.tipo === 'voz' ? tl.voces?.find((v) => v.id === elegido.id) : undefined
  const capaElegida = elegido?.tipo === 'capa' ? tl.capas?.find((c) => c.id === elegido.id) : undefined
  const sonidoElegido = elegido?.tipo === 'sonido' ? tl.sonidos?.find((s) => s.id === elegido.id) : undefined
  const ajusteElegido = elegido?.tipo === 'ajuste' ? tl.ajustesCapa?.find((x) => x.id === elegido.id) : undefined
  const medidas = duraciones ?? {}
  // Elegir cualquier otra cosa cierra el «añadir voz».
  useEffect(() => {
    if (elegido) setNuevaVoz(false)
  }, [elegido])

  // Si lo elegido desaparece (deshacer, borrar), se suelta.
  useEffect(() => {
    if (elegido && !clipElegido && !textoElegido && !musicaElegida && !fraseElegida && !capaElegida && !sonidoElegido && !ajusteElegido && !borrador) onElegir(null)
  }, [elegido, clipElegido, textoElegido, musicaElegida, fraseElegida, capaElegida, sonidoElegido, ajusteElegido, borrador, onElegir])

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const observador = new ResizeObserver(() => setAnchoVisible(el.clientWidth))
    observador.observe(el)
    setAnchoVisible(el.clientWidth)
    return () => observador.disconnect()
  }, [])

  // El zoom con la rueda deja quieto el segundo que está bajo el puntero.
  useLayoutEffect(() => {
    const el = scrollRef.current
    const ancla = anclaZoom.current
    if (!el || !ancla) return
    el.scrollLeft = Math.max(0, ancla.t * pps - ancla.x)
    anclaZoom.current = null
  }, [pps])

  // Al reproducir con zoom, la vista sigue al cabezal.
  useEffect(() => {
    const el = scrollRef.current
    if (!el || !reproduciendo) return
    const x = tiempo * pps
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = Math.max(0, x - 40)
  }, [tiempo, pps, reproduciendo])

  function segundoEn(clientX: number): number {
    const caja = lienzoRef.current?.getBoundingClientRect()
    if (!caja) return 0
    return Math.max(0, (clientX - caja.left) / pps)
  }

  /** Imán: pega `t` al borde más cercano (o al cabezal) si está a menos de IMAN_PX. */
  function iman(t: number, puntos: number[], duracion = 0): number {
    const gesto = gestoIman.current
    if (!conIman || gesto?.libre) return t
    const resultado = encajarBordes(t, duracion, [...puntos, ...tiemposMarcas, tiempo], IMAN_PX / pps)
    if (gesto) gesto.guia = resultado.guia
    return resultado.inicio
  }

  /**
   * Arrastre genérico. `mover` recibe los segundos desplazados y devuelve el borrador;
   * al soltar se aplica como un solo paso. Sin desplazamiento, es un clic.
   */
  function arrastrar(
    e: React.PointerEvent,
    mover: (dx: number, ev: PointerEvent) => Timeline | null,
    alClic?: () => void,
    conVertical = false
  ) {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const x0 = e.clientX
    const y0 = e.clientY
    let movido = false
    let ultimo: Timeline | null = null

    const calcular = (ev: PointerEvent) => {
      gestoIman.current = { libre: ev.altKey, guia: null }
      ultimo = mover((ev.clientX - x0) / pps, ev)
      setGuiaIman(ultimo ? gestoIman.current.guia : null)
      gestoIman.current = null
    }
    const alMover = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return
      if (!movido && Math.abs(ev.clientX - x0) < 3 && !(conVertical && Math.abs(ev.clientY - y0) >= 6)) return
      movido = true
      calcular(ev)
      setBorrador(ultimo)
    }
    const limpiar = () => {
      window.removeEventListener('pointermove', alMover)
      window.removeEventListener('pointerup', alSoltar)
      window.removeEventListener('pointercancel', limpiar)
      window.removeEventListener('blur', limpiar)
      window.removeEventListener('keydown', cancelar, true)
      setBorrador(null)
      setGuiaIman(null)
      setInsercion(null)
      setFilasTextoFijas(null)
      setDestino(null)
    }
    const cancelar = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return
      ev.preventDefault()
      ev.stopPropagation()
      limpiar()
    }
    const alSoltar = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return
      if (movido) calcular(ev)
      limpiar()
      if (movido && ultimo) historial.aplicar(ultimo)
      else if (!movido) alClic?.()
    }
    window.addEventListener('pointermove', alMover)
    window.addEventListener('pointerup', alSoltar)
    window.addEventListener('pointercancel', limpiar)
    window.addEventListener('blur', limpiar)
    window.addEventListener('keydown', cancelar, true)
  }

  // ===== Regla y fondo: mover el cabezal =====

  function arrastrarCabezal(e: React.PointerEvent) {
    if (e.button !== 0) return
    e.preventDefault()
    onBuscar(Math.min(total, segundoEn(e.clientX)))
    if (e.currentTarget.classList.contains('tl-carril')) onElegir(null)
    const alMover = (ev: PointerEvent) => onBuscar(Math.min(total, segundoEn(ev.clientX)))
    const alSoltar = () => {
      window.removeEventListener('pointermove', alMover)
      window.removeEventListener('pointerup', alSoltar)
    }
    window.addEventListener('pointermove', alMover)
    window.addEventListener('pointerup', alSoltar)
  }

  // ===== Pista de video =====

  function arrastrarClip(e: React.PointerEvent, id: string) {
    if (herramienta === 'cuchilla') {
      if (e.button !== 0) return
      e.preventDefault()
      e.stopPropagation()
      const t = iman(segundoEn(e.clientX), puntosIman(timeline))
      const cortada = dividir(timeline, t)
      if (cortada !== timeline) historial.aplicar(cortada)
      return
    }
    if (herramienta === 'rodar' || herramienta === 'deslizar' || herramienta === 'desplazar') {
      editarFino(e, id)
      return
    }
    onElegir({ tipo: 'clip', id })
    const base = timeline
    const otros = tramos(base).filter((t) => t.clip.id !== id)
    arrastrar(e, (_dx, ev) => {
      // Llevado hasta «Encima», pasa a ser una capa suya (al soltar).
      if (sobreCarril(encimaRef, ev.clientX, ev.clientY) && base.pistas?.encima?.bloqueada) {
        setInsercion(null)
        setDestino(null)
        if (ev.type === 'pointerup') onAviso?.('La pista «Encima» está bloqueada: no puedo pasar el clip.')
        return ev.type === 'pointerup' ? null : base
      }
      if (sobreCarril(encimaRef, ev.clientX, ev.clientY)) {
        setInsercion(null)
        if (ev.type !== 'pointerup') {
          setDestino('encima')
          return base
        }
        setDestino(null)
        const clip = base.clips.find((x) => x.id === id)
        const motivo = motivoClipNoPasaAEncima(base, id, clip ? conSonido(clip.fuente) : false)
        if (motivo) {
          onAviso?.(motivo)
          return null
        }
        // Empieza donde estaba el clip más lo que se movió en horizontal, no donde queda el puntero (que puede estar a mitad del clip).
        const propio = tramos(base).find((t) => t.clip.id === id)
        const r = clipACapa(base, id, Math.max(0, (propio?.inicio ?? segundoEn(ev.clientX)) + _dx), pistaEn(ev.clientY))
        if (!r) return null
        onElegir({ tipo: 'capa', id: r.id })
        return r.timeline
      }
      setDestino(null)
      // Un movimiento casi solo vertical que no llega a otra pista no reordena el clip.
      if (Math.abs(_dx * pps) < 3) {
        setInsercion(null)
        return null
      }
      const t = segundoEn(ev.clientX)
      // El destino es cuántos de los otros clips quedan a la izquierda del puntero.
      let destino = 0
      let acumulado = 0
      for (const o of otros) {
        const largo = o.fin - o.inicio
        if (t > acumulado + largo / 2) destino += 1
        acumulado += largo
      }
      setInsercion(otros.slice(0, destino).reduce((s, o) => s + (o.fin - o.inicio), 0))
      return moverClip(base, id, destino)
    }, undefined, true)
  }

  /** Un segundo llevado al cuadro más cercano. */
  const aCuadro = (x: number) => Math.round(x / cuadro) * cuadro
  /** Lo que puede durar la fuente de un clip. */
  const limiteFuente = (fuente: string) => (duracionDe ? duracionDe(fuente) : duracionFuente)

  /**
   * Las herramientas finas sobre un clip de video: el recorte rodado corre el corte más cercano al puntero, deslizar
   * cambia el tramo que muestra y desplazar lo corre entre sus vecinos. El monitor enseña el cuadro que cambia.
   */
  function editarFino(e: React.PointerEvent, id: string, lado?: 'entrada' | 'salida') {
    const base = timeline
    const lista0 = tramos(base)
    const t = lista0.find((x) => x.clip.id === id)
    if (!t) return
    onElegir({ tipo: 'clip', id })
    if (herramienta === 'rodar') {
      const enX = segundoEn(e.clientX)
      const izquierda = lado ? lado === 'entrada' : enX - t.inicio < t.fin - enX
      const indice = izquierda ? t.indice - 1 : t.indice
      if (indice < 0 || indice >= base.clips.length - 1) return
      const corte = izquierda ? t.inicio : t.fin
      // El corte cae siempre en un cuadro (y se pega al cabezal y a las marcas con el imán).
      arrastrar(e, (dx) => {
        const r = rodarCorte(base, indice, aCuadro(iman(corte + dx, tiemposMarcas)) - corte, limiteFuente)
        onBuscar(tramos(r)[indice].fin)
        return r
      })
    } else if (herramienta === 'deslizar') {
      arrastrar(e, (dx) => {
        const r = deslizarContenido(base, id, -aCuadro(dx), limiteFuente)
        onBuscar(t.inicio)
        return r
      })
    } else {
      if (t.indice === 0 || t.indice === lista0.length - 1) return
      arrastrar(e, (dx) => {
        const r = desplazarClip(base, id, aCuadro(iman(t.inicio + dx, tiemposMarcas)) - t.inicio, limiteFuente)
        onBuscar(tramos(r)[t.indice].inicio)
        return r
      })
    }
  }

  function recortar(e: React.PointerEvent, id: string, lado: 'entrada' | 'salida') {
    if (herramienta === 'rodar') {
      editarFino(e, id, lado)
      return
    }
    onElegir({ tipo: 'clip', id })
    const base = timeline
    const tramo = tramos(base).find((t) => t.clip.id === id)
    if (!tramo) return
    const puntos = puntosIman(base)
    arrastrar(e, (dx) => {
      const limite = duracionDe ? duracionDe(tramo.clip.fuente) : duracionFuente
      // Lo arrastrado son segundos de la timeline: en la fuente, por la velocidad del clip.
      const vel = velocidadDe(tramo.clip)
      if (lado === 'entrada') return recortarClip(base, id, 'entrada', tramo.clip.entrada + dx * vel, limite)
      // El borde derecho se pega al cabezal y a los bordes de los rótulos.
      const finTl = iman(tramo.fin + dx, puntos.filter((p) => p > tramo.inicio))
      return recortarClip(base, id, 'salida', tramo.clip.entrada + (finTl - tramo.inicio) * vel, limite)
    })
  }

  // ===== Pista de textos =====

  function arrastrarTexto(e: React.PointerEvent, id: string, modo: 'mover' | 'inicio' | 'fin') {
    onElegir({ tipo: 'texto', id })
    const base = timeline
    const x = base.textos.find((t) => t.id === id)
    // Bloqueado: se elige, pero no se mueve.
    if (!x || x.bloqueado) return
    const puntos = puntosIman(base, id)
    const fin = x.inicio + x.duracion
    const y0 = e.clientY
    // Hasta dónde puede subir en este arrastre: la fila libre de arriba de lo que se ve, y cada vez que sube aparece otra
    // (sin pasar de PISTAS_TEXTO), así que el tope sigue a la fila más alta que ya alcanzó.
    const masAlta = Math.max(1, ...base.textos.map((t) => t.pista ?? 1))
    let alcanzada = masAlta
    let ultima = x.pista ?? 1
    arrastrar(
      e,
      (dx, ev) => {
        if (modo === 'mover') {
          const inicio = Math.abs(dx * pps) < 3 ? x.inicio : iman(x.inicio + dx, puntos, x.duracion)
          // Arriba o abajo cambia de pista de texto: filas que baja o sube el puntero desde donde lo tomó. No depende de
          // cuántas filas se ven (la libre de arriba aparece durante el gesto), así que soltar deja la pista que se vio.
          const tope = Math.min(PISTAS_TEXTO, alcanzada + 1)
          // Al soltar queda la pista que se vio en el último movimiento (recalcularla con el tope ya subido la pasaría de largo).
          const pista = ev.type === 'pointerup' ? ultima : Math.min(tope, Math.max(1, (x.pista ?? 1) - Math.round((ev.clientY - y0) / ALTO_FILA)))
          ultima = pista
          alcanzada = Math.max(alcanzada, pista)
          if (ev.type === 'pointerup') setFilasTextoFijas(null)
          else setFilasTextoFijas(Math.min(PISTAS_TEXTO, alcanzada + 1))
          // Un movimiento casi solo vertical no mueve el rótulo en el tiempo (ni lo pega con el imán).
          return cambiarTexto(base, id, { inicio, pista })
        }
        if (modo === 'inicio') {
          const inicio = Math.min(iman(x.inicio + dx, puntos), fin - DURACION_MINIMA)
          return cambiarTexto(base, id, { inicio, duracion: fin - inicio })
        }
        return cambiarTexto(base, id, { duracion: iman(fin + dx, puntos) - x.inicio })
      },
      undefined,
      modo === 'mover'
    )
  }

  // ===== Narración: cada frase se mueve suelta =====

  function arrastrarFrase(e: React.PointerEvent, id: string, modo: 'mover' | 'inicio' | 'fin' = 'mover') {
    onElegir({ tipo: 'voz', id })
    const base = timeline
    const v = base.voces?.find((x) => x.id === id)
    if (!v) return
    const puntos = puntosIman(base, id)
    if (modo !== 'mover') {
      // Recortar por los bordes, como un sonido: el principio corre `desde` dentro del archivo, y el final se
      // puede volver a alargar hasta donde acaba el archivo.
      const desde0 = v.desde ?? 0
      const largo = v.largo ?? desde0 + v.duracion
      arrastrar(e, (dx) => {
        if (modo === 'inicio') {
          const d = Math.max(-desde0, -v.inicio, Math.min(v.duracion - DURACION_MINIMA, iman(v.inicio + dx, puntos) - v.inicio))
          return cambiarVoz(base, id, { inicio: v.inicio + d, duracion: v.duracion - d, desde: desde0 + d, largo })
        }
        const fin = Math.min(v.inicio + largo - desde0, Math.max(v.inicio + DURACION_MINIMA, iman(v.inicio + v.duracion + dx, puntos)))
        return cambiarVoz(base, id, { duracion: fin - v.inicio, largo })
      })
      return
    }
    arrastrar(e, (dx) => cambiarVoz(base, id, { inicio: iman(v.inicio + dx, puntos, v.duracion) }))
  }

  /** Mueve un trozo de música o le recorta un borde (la música se repite: se alarga hasta el final del video). */
  function arrastrarMusica(e: React.PointerEvent, id: string, modo: 'mover' | 'inicio' | 'fin') {
    e.stopPropagation()
    onElegir({ tipo: 'musica', id })
    const base = timeline
    const m = tramosMusica(base).find((x) => x.id === id)
    if (!m) return
    const puntos = puntosIman(base, id)
    const desde0 = m.desde ?? 0
    arrastrar(e, (dx) => {
      if (modo === 'mover') return cambiarTramoMusica(base, id, { inicio: Math.max(0, iman(m.inicio + dx, puntos, m.duracion)) })
      if (modo === 'inicio') {
        const d = Math.max(-desde0, -m.inicio, Math.min(m.duracion - DURACION_MINIMA, iman(m.inicio + dx, puntos) - m.inicio))
        return cambiarTramoMusica(base, id, { inicio: m.inicio + d, duracion: m.duracion - d, desde: desde0 + d })
      }
      return cambiarTramoMusica(base, id, { duracion: Math.max(DURACION_MINIMA, iman(m.inicio + m.duracion + dx, puntos) - m.inicio) })
    })
  }

  // ===== Encima del video y efectos de sonido: sueltos, como los rótulos =====

  function arrastrarCapa(e: React.PointerEvent, id: string, modo: 'mover' | 'inicio' | 'fin') {
    onElegir({ tipo: 'capa', id })
    const base = timeline
    const c = base.capas?.find((x) => x.id === id)
    if (!c || c.bloqueado) return
    const puntos = puntosIman(base, id)
    const fin = c.inicio + c.duracion
    // Llevarla más allá del final alarga el video con negro (como en CapCut); si ya lo alargaba y vuelve, el negro
    // se acorta con ella. El negro es un clip más de la pista de video: se ve, se recorta y se borra.
    const finVideo = finSinNegro(base)
    const alargando = fin > finVideo + 1e-3
    const conNegro = (nuevoFin: number) => (alargando || nuevoFin > finVideo + 1e-3 ? conNegroHasta(base, nuevoFin, id) : base)
    arrastrar(e, (dx, ev) => {
      if (modo === 'mover') {
        // Llevada hasta la pista de video, pasa a ser un clip suyo (al soltar).
        if (sobreCarril(videoCarrilRef, ev.clientX, ev.clientY)) {
          const motivoNo = !capaPasaAlVideo(c)
            ? 'Esta capa (animada, gráfico, pieza o recortada) no puede pasar a la pista de video.'
            : (esDebajo(c) ? base.pistas?.debajo?.oculta : base.pistas?.encima?.oculta) || base.pistas?.video?.bloqueada
              ? 'La pista de video está bloqueada o la pista de la capa está oculta: no puedo pasar la capa.'
              : !((medidas[c.fuente] ?? 0) > 0)
                ? 'No conozco la duración de este medio: no puedo pasarlo a la pista de video.'
                : null
          if (ev.type !== 'pointerup') {
            if (!motivoNo) setDestino('video')
            else setDestino(null)
            return base
          }
          setDestino(null)
          if (motivoNo) {
            onAviso?.(motivoNo)
            return null
          }
          const r = capaAClip(base, id, segundoEn(ev.clientX), medidas[c.fuente] ?? 0)
          if (r) {
            onElegir({ tipo: 'clip', id: r.id })
            onAviso?.('La capa pasó al video: pierde su tamaño, posición y efectos, y queda sin sonido.')
            return r.timeline
          }
          return null
        }
        // Llevada a «Debajo», va por detrás del video principal (la fila de arriba es la 0, las de más abajo, −1, −2…).
        const abajo = sobreCarril(debajoRef, ev.clientX, ev.clientY)
        if (abajo && base.pistas?.debajo?.bloqueada) {
          setDestino(null)
          if (ev.type === 'pointerup') onAviso?.('La pista «Debajo» está bloqueada: no puedo pasar la capa.')
          return ev.type === 'pointerup' ? null : base
        }
        // Una capa de «Debajo» solo pasa a «Encima» si se suelta sobre ese carril; fuera de los dos, sigue en su pista.
        const enEncima = sobreCarril(encimaRef, ev.clientX, ev.clientY)
        const sigueEnSuPista = esDebajo(c) && !abajo && !enEncima
        // De «Debajo» a «Encima» bloqueada tampoco se pasa.
        if (esDebajo(c) && enEncima && base.pistas?.encima?.bloqueada) {
          setDestino(null)
          if (ev.type === 'pointerup') onAviso?.('La pista «Encima» está bloqueada: no puedo pasar la capa.')
          return ev.type === 'pointerup' ? null : base
        }
        setDestino(abajo && ev.type !== 'pointerup' ? 'debajo' : null)
        // Arriba o abajo cambia de pista (la más alta tapa a las demás).
        const pista = sigueEnSuPista ? pistaDeCapa(c) : abajo ? pistaDebajoEn(ev.clientY) : pistaEn(ev.clientY)
        const inicio = Math.abs(dx * pps) < 3 ? c.inicio : Math.max(0, iman(c.inicio + dx, puntos, c.duracion))
        return cambiarCapa(conNegro(inicio + c.duracion), id, { inicio, pista }, medidas)
      }
      if (modo === 'inicio') {
        const inicio = Math.max(0, Math.min(iman(c.inicio + dx, puntos), fin - DURACION_MINIMA))
        return cambiarCapa(base, id, { inicio, duracion: fin - inicio }, medidas)
      }
      const nuevoFin = Math.max(c.inicio + DURACION_MINIMA, iman(fin + dx, puntos))
      return cambiarCapa(conNegro(nuevoFin), id, { duracion: nuevoFin - c.inicio }, medidas)
    }, undefined, modo === 'mover')
  }

  /** Mueve una capa de ajuste o le cambia el principio o el final. */
  function arrastrarAjuste(e: React.PointerEvent, id: string, modo: 'mover' | 'inicio' | 'fin') {
    onElegir({ tipo: 'ajuste', id })
    const base = timeline
    const x = base.ajustesCapa?.find((a) => a.id === id)
    if (!x) return
    const puntos = puntosIman(base, id)
    const fin = x.inicio + x.duracion
    arrastrar(e, (dx) => {
      if (modo === 'mover') return cambiarAjusteCapa(base, id, { inicio: Math.max(0, iman(x.inicio + dx, puntos, x.duracion)) })
      if (modo === 'inicio') {
        const inicio = Math.max(0, Math.min(iman(x.inicio + dx, puntos), fin - DURACION_MINIMA))
        return cambiarAjusteCapa(base, id, { inicio, duracion: fin - inicio })
      }
      return cambiarAjusteCapa(base, id, { duracion: iman(fin + dx, puntos) - x.inicio })
    })
  }

  function arrastrarSonido(e: React.PointerEvent, id: string, modo: 'mover' | 'inicio' | 'fin' = 'mover') {
    onElegir({ tipo: 'sonido', id })
    const base = timeline
    const s = base.sonidos?.find((x) => x.id === id)
    if (!s) return
    const puntos = puntosIman(base, id)
    // Recortar por los bordes (para un corte en J o en L): el principio corre `desde` dentro del archivo.
    if (modo !== 'mover') {
      const desde0 = s.desde ?? 0
      const largoArchivo = s.largo ?? desde0 + s.duracion
      arrastrar(e, (dx) => {
        if (modo === 'inicio') {
          // No antes del principio del archivo ni del de la línea de tiempo, y que quede algo.
          const d = Math.max(-desde0, -s.inicio, Math.min(s.duracion - DURACION_MINIMA, iman(s.inicio + dx, puntos) - s.inicio))
          return cambiarSonido(base, id, { inicio: s.inicio + d, duracion: s.duracion - d, desde: desde0 + d })
        }
        const fin = Math.min(s.inicio + largoArchivo - desde0, Math.max(s.inicio + DURACION_MINIMA, iman(s.inicio + s.duracion + dx, puntos)))
        return cambiarSonido(base, id, { duracion: fin - s.inicio })
      })
      return
    }
    // Medir desde la fila de origen: al aparecer una nueva fila libre el carril cambia de alto.
    const y = e.clientY
    arrastrar(e, (dx, ev) => cambiarSonido(base, id, {
      inicio: Math.abs(dx * pps) < 3 ? s.inicio : Math.max(0, iman(s.inicio + dx, puntos, s.duracion)),
      pista: Math.max(1, Math.min(filasSonidos, (s.pista ?? 1) - Math.round((ev.clientY - y) / ALTO_FILA)))
    }), undefined, true)
  }

  /** Cuánto dura el medio que se arrastra (una imagen, lo de siempre). */
  function duracionMedio(m: { fuente: string; tipo: 'video' | 'imagen' }): number {
    if (m.tipo === 'imagen') return DURACION_IMAGEN
    return medidas[m.fuente] ?? 3
  }

  /** Pone un medio de la biblioteca encima, en el cabezal (un logo, un ícono, una toma de apoyo). */
  function accionEncima(fuente: string, inicio = tiempo, x = 0.5, y = 0.5, pista = 1) {
    const m = medios?.find((x) => x.id === fuente)
    if (!m) return
    const r = capaNueva(timeline, fuente, m.tipo, inicio, medidas, x, y)
    if (r.timeline === timeline) return
    historial.aplicar(pista !== 1 ? cambiarCapa(r.timeline, r.id, { pista }, medidas) : r.timeline)
    onElegir({ tipo: 'capa', id: r.id })
  }

  /** El corte de la pista de video más cercano a `t`: ahí entra un clip soltado, sin partir otro por la mitad. */
  function corteCercano(t: number): number {
    const cortes = [0, ...tramos(timeline).map((x) => x.fin)]
    return cortes.reduce((mejor, c) => (Math.abs(c - t) < Math.abs(mejor - t) ? c : mejor), cortes[cortes.length - 1])
  }

  /** Suelta un medio de la biblioteca: en la pista de video entra como clip; en «Encima», como capa. */
  function soltarMedio(e: React.DragEvent, pista: 'video' | 'encima' | 'debajo') {
    setDestino(null)
    const fuente = e.dataTransfer.getData(TIPO_ARRASTRE_MEDIO)
    if (!fuente) return
    e.preventDefault()
    const t = Math.min(total, segundoEn(e.clientX))
    if (pista === 'encima' || pista === 'debajo') {
      if (pista === 'debajo' && tl.pistas?.debajo?.bloqueada) return
      if (fuente !== 'principal') accionEncima(fuente, t, 0.5, 0.5, pista === 'debajo' ? pistaDebajoEn(e.clientY) : pistaEn(e.clientY))
      return
    }
    const m = medios?.find((x) => x.id === fuente)
    const salida = fuente === 'principal' ? (duracionDe?.('principal') ?? duracionFuente) : m?.tipo === 'imagen' ? DURACION_IMAGEN : (medidas[fuente] ?? 0)
    if (salida <= 0) return
    const en = corteCercano(t)
    historial.aplicar(insertarClip(timeline, { fuente, entrada: 0, salida }, en).timeline)
  }
  const receptor = (pista: 'video' | 'encima' | 'debajo') => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(TIPO_ARRASTRE_MEDIO)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
      const t = Math.min(total, segundoEn(e.clientX))
      const fila = pista === 'encima' ? pistaEn(e.clientY) : pista === 'debajo' ? 1 - pistaDebajoEn(e.clientY) : 1
      const en = pista === 'video' ? corteCercano(t) : t
      if (fantasma?.pista !== pista || fantasma.fila !== fila || Math.abs(fantasma.t - en) > 0.005) setFantasma({ pista, t: en, fila })
    },
    // Pasar de un hijo a otro de la pista también dispara «leave»: solo se apaga al salir de verdad.
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFantasma(null)
    },
    onDrop: (e: React.DragEvent) => soltarMedio(e, pista)
  })

  async function accionSonido(incluido?: string, inicio = tiempo) {
    if (!ponerSonido) return
    const s = await ponerSonido(incluido)
    if (!s) return
    const r = anadirSonido(timeline, { inicio: Math.min(inicio, Math.max(0, total - DURACION_MINIMA)), duracion: s.duracion, archivo: s.archivo, nombre: s.nombre })
    if (r.timeline === timeline) return
    historial.aplicar(r.timeline)
    onElegir({ tipo: 'sonido', id: r.id })
  }

  // ===== Acciones =====

  function accionDividir() {
    // Con un audio elegido (un sonido suelto, una frase de la narración o la música), S lo divide a él en el cabezal,
    // no al video. Si el cabezal no está sobre él, no corta nada (como en Premiere con la pista elegida).
    if (elegido?.tipo === 'sonido' || elegido?.tipo === 'voz' || elegido?.tipo === 'musica') {
      const r =
        elegido.tipo === 'sonido'
          ? dividirSonido(timeline, elegido.id, tiempo)
          : elegido.tipo === 'voz'
            ? dividirVoz(timeline, elegido.id, tiempo)
            : dividirMusica(timeline, tiempo)
      if (r.timeline !== timeline) historial.aplicar(r.timeline)
      return
    }
    historial.aplicar(dividir(timeline, tiempo))
  }

  function accionBorrar() {
    if (varios.length > 1) {
      // Varios a la vez: un solo paso de deshacer.
      let nueva = timeline
      for (const v of varios) {
        nueva =
          v.tipo === 'clip'
            ? borrarClip(nueva, v.id)
            : v.tipo === 'voz'
              ? borrarVoz(nueva, v.id)
              : v.tipo === 'capa'
                ? borrarCapa(nueva, v.id)
                : v.tipo === 'sonido'
                  ? borrarSonido(nueva, v.id)
                  : v.tipo === 'texto'
                    ? borrarTexto(nueva, v.id)
                    : v.tipo === 'ajuste'
                      ? borrarAjusteCapa(nueva, v.id)
                      : nueva
      }
      if (nueva !== timeline) historial.aplicar(nueva)
      setVarios([])
      onElegir(null)
      return
    }
    if (!elegido) return
    if ((textoElegido?.bloqueado && elegido.tipo === 'texto') || (capaElegida?.bloqueado && elegido.tipo === 'capa')) return
    if (elegido.tipo === 'clip') historial.aplicar(borrarClip(timeline, elegido.id))
    else if (elegido.tipo === 'musica') historial.aplicar(tramosMusica(timeline).length > 1 ? borrarTramoMusica(timeline, elegido.id) : ponerMusica(timeline, undefined))
    else if (elegido.tipo === 'voz') historial.aplicar(borrarVoz(timeline, elegido.id))
    else if (elegido.tipo === 'capa') historial.aplicar(borrarCapa(timeline, elegido.id))
    else if (elegido.tipo === 'sonido') historial.aplicar(borrarSonido(timeline, elegido.id))
    else if (elegido.tipo === 'ajuste') historial.aplicar(borrarAjusteCapa(timeline, elegido.id))
    else historial.aplicar(borrarTexto(timeline, elegido.id))
    onElegir(null)
  }

  function accionTexto(fuente?: string) {
    const { timeline: base, id } = anadirTexto(timeline, tiempo)
    if (base === timeline) return
    // Desde la biblioteca se elige ya con su letra.
    const nueva = fuente && fuente !== 'normal' ? cambiarTexto(base, id, { fuente }) : base
    historial.aplicar(nueva)
    onElegir({ tipo: 'texto', id })
    requestAnimationFrame(() => textoRef.current?.select())
  }

  async function accionMusica(pista?: string) {
    const musica = await importarMusica(pista)
    if (!musica) return
    if (pista) pararSonido()
    historial.aplicar(ponerMusica(timeline, musicaNueva(musica.archivo, musica.nombre, timeline.musica)))
    onElegir({ tipo: 'musica', id: 'musica' })
  }

  /** Estira o encoge una transición arrastrando el borde de su bloque en la línea de tiempo. */
  function estirarTransicion(e: React.PointerEvent, id: string, desde: number) {
    const base = timeline
    arrastrar(e, dx => fundirClip(base, id, Math.max(Math.ceil(0.1 / cuadro) * cuadro, aCuadro(desde + dx))))
  }

  /** Deslizadores: el primer movimiento abre un paso de deshacer y los demás lo amplían. */
  const ajustando = useRef(false)
  function deslizar(nueva: Timeline) {
    if (ajustando.current) historial.reemplazar(nueva)
    else historial.aplicar(nueva)
    ajustando.current = true
  }
  const empezarAjuste = () => (ajustando.current = false)

  /** Arrastra el fundido de entrada o salida de un sonido o una frase de voz desde su esquina en la línea de tiempo. */
  function arrastrarFundido(e: React.PointerEvent, tipo: 'sonido' | 'voz', id: string, lado: 'entra' | 'sale') {
    e.stopPropagation()
    e.preventDefault()
    const el = (tipo === 'sonido' ? tl.sonidos : tl.voces)?.find((x) => x.id === id)
    if (!el) return
    onElegir({ tipo, id })
    const x0 = e.clientX
    const v0 = el[lado] ?? 0
    const max = Math.min(MAX_FUNDIDO_SONIDO, el.duracion)
    empezarAjuste()
    const mover = (ev: PointerEvent) => {
      const dx = (ev.clientX - x0) / pps
      const v = Math.round(Math.max(0, Math.min(max, v0 + (lado === 'entra' ? dx : -dx))) * 20) / 20
      deslizar(tipo === 'sonido' ? cambiarSonido(timeline, id, { [lado]: v }) : cambiarVoz(timeline, id, { [lado]: v }))
    }
    const soltar = () => {
      window.removeEventListener('pointermove', mover)
      window.removeEventListener('pointerup', soltar)
      window.removeEventListener('pointercancel', soltar)
    }
    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', soltar)
    window.addEventListener('pointercancel', soltar)
  }

  /** Las cuñas de los fundidos y sus manijas, dentro de un sonido o una frase. */
  function fundidosEnLinea(tipo: 'sonido' | 'voz', id: string, entra = 0, sale = 0) {
    return (
      <>
        {entra > 0.005 && <span className="tl-fundido entra" style={{ width: entra * pps }} />}
        {sale > 0.005 && <span className="tl-fundido sale" style={{ width: sale * pps }} />}
        <span className="tl-manija-fundido entra" style={{ left: entra * pps }} title="Arrastra para que entre fundiéndose" onPointerDown={(e) => arrastrarFundido(e, tipo, id, 'entra')} />
        <span className="tl-manija-fundido sale" style={{ right: sale * pps }} title="Arrastra para que salga fundiéndose" onPointerDown={(e) => arrastrarFundido(e, tipo, id, 'sale')} />
      </>
    )
  }

  // La curva libre abierta (capa:ajuste:clave): vive aquí porque el rombo se vuelve a crear en cada dibujo.


  /** El rombo de fotograma clave de un ajuste de la capa elegida, con sus flechas a la clave anterior y la siguiente. */
  function romboCapa({ clave, nombre, dt, valor }: { clave: ParametroClaveCapa; nombre: string; dt: number; valor: number }) {
    if (!capaElegida) return null
    const c = capaElegida
    const lista = c.claves?.[clave] ?? []
    const aqui = claveCapaEn(c, clave, dt)
    const anterior = [...lista].reverse().find((x) => x.f < dt - 0.02)
    const siguiente = lista.find((x) => x.f > dt + 0.02)
    return (
      <span className="ed-claves" onClick={(e) => e.preventDefault()}>
        {lista.length > 0 && (
          <button className="ed-clave-ir" disabled={!anterior} title="Ir a la clave anterior" aria-label={`Clave anterior de ${nombre}`} onClick={() => anterior && onBuscar(c.inicio + anterior.f)}>
            ‹
          </button>
        )}
        <button
          disabled={capaFija}
          className={`ed-clave ${aqui ? 'is-on' : lista.length ? 'is-animado' : ''}`}
          title={aqui ? `Quitar este fotograma clave de ${nombre}` : lista.length ? `Añadir un fotograma clave de ${nombre} en el cabezal` : `Animar ${nombre}: pone un fotograma clave en el cabezal`}
          aria-label={aqui ? `Quitar la clave de ${nombre}` : `Poner una clave de ${nombre}`}
          aria-pressed={Boolean(aqui)}
          onClick={() => historial.aplicar(aqui ? quitarClaveCapa(timeline, c.id, clave, aqui.f, medidas) : ponerClaveCapa(timeline, c.id, clave, dt, valor, medidas))}
        >
          ◆
        </button>
        {lista.length > 0 && (
          <button className="ed-clave-ir" disabled={!siguiente} title="Ir a la clave siguiente" aria-label={`Clave siguiente de ${nombre}`} onClick={() => siguiente && onBuscar(c.inicio + siguiente.f)}>
            ›
          </button>
        )}
        {aqui && siguiente && (
          <CurvaLibre key={`${c.id}:${clave}:${aqui.f}`} nombre={nombre} bezier={aqui.bezier} curva={aqui.curva} bloqueado={capaFija}
            onCambio={forma => historial.aplicar(typeof forma === 'string'
              ? curvaClaveCapa(timeline, c.id, clave, aqui.f, forma, medidas)
              : bezierClaveCapa(timeline, c.id, clave, aqui.f, forma, medidas))} />
        )}
      </span>
    )
  }

  /** El segundo de la fuente del clip elegido que está bajo el cabezal (dentro del clip). */
  const fuenteEnCabezal = clipElegido
    ? Math.min(clipElegido.clip.salida, Math.max(clipElegido.clip.entrada, fuenteEnClip(clipElegido.clip, tiempo - clipElegido.inicio)))
    : 0
  /** Con la pieza o su pista bloqueadas, sus claves y los valores que las cambian no se tocan. */
  const clipFijo = Boolean(tl.pistas?.video?.bloqueada)
  const capaFija = Boolean(capaElegida && (capaElegida.bloqueado || tl.pistas?.[esDebajo(capaElegida) ? 'debajo' : 'encima']?.bloqueada))
  const esClave = (clave: string): clave is ParametroClave => (PARAMETROS_CLAVE as readonly string[]).includes(clave)

  function ajustarImagen(cambio: AjustesClip) {
    if (!clipElegido) return
    // Un ajuste con fotogramas clave no se cambia entero: se pone (o se mueve) su clave en el cabezal.
    let nueva = timeline
    const fijos: AjustesClip = {}
    for (const [clave, valor] of Object.entries(cambio) as [keyof AjustesClip, number][]) {
      if (esClave(clave) && clipElegido.clip.claves?.[clave]?.length) nueva = ponerClave(nueva, clipElegido.clip.id, clave, fuenteEnCabezal, valor)
      else fijos[clave] = valor
    }
    if (Object.keys(fijos).length) nueva = ajustarClip(nueva, clipElegido.clip.id, fijos)
    deslizar(nueva)
  }

  function accionDuplicar() {
    if (elegido?.tipo === 'clip') historial.aplicar(duplicarClip(timeline, elegido.id))
    else if (elegido?.tipo === 'capa' || elegido?.tipo === 'texto') {
      const r = elegido.tipo === 'capa' ? duplicarCapa(timeline, elegido.id, medidas) : duplicarTexto(timeline, elegido.id)
      if (r.timeline === timeline) return
      historial.aplicar(r.timeline)
      onElegir({ tipo: elegido.tipo, id: r.id })
    }
  }

  // ===== Copiar y pegar el estilo (como «Pegar atributos» de Premiere): de un texto a otro, de una capa a otra =====
  const estiloCopiado = useRef<{ tipo: 'texto'; estilo: Partial<TextoTL> } | { tipo: 'capa'; estilo: EstiloCapa } | null>(null)
  const [hayEstilo, setHayEstilo] = useState<'texto' | 'capa' | null>(null)
  function copiarEstilo(): boolean {
    if (textoElegido) estiloCopiado.current = { tipo: 'texto', estilo: estiloDeTexto(textoElegido) }
    else if (capaElegida) estiloCopiado.current = { tipo: 'capa', estilo: estiloDeCapa(capaElegida) }
    else return false
    setHayEstilo(estiloCopiado.current.tipo)
    return true
  }
  function pegarEstilo(): boolean {
    const e = estiloCopiado.current
    if (!e) return false
    // A todos los elegidos de su tipo (Ctrl + clic), o al elegido.
    const ids = (varios.length > 1 ? varios.filter((v) => v.tipo === e.tipo).map((v) => v.id) : elegido?.tipo === e.tipo ? [elegido.id] : [])
    let nueva = timeline
    for (const id of ids) {
      const x = e.tipo === 'texto' ? nueva.textos.find((t) => t.id === id) : nueva.capas?.find((c) => c.id === id)
      if (!x || x.bloqueado) continue
      nueva = e.tipo === 'texto' ? pegarEstiloTexto(nueva, id, e.estilo) : pegarEstiloCapa(nueva, id, e.estilo, medidas)
    }
    if (nueva === timeline) return false
    historial.aplicar(nueva)
    return true
  }
  /** Ocultar o bloquear una capa o un texto (no la pista entera). */
  function alternarEn(tipo: 'texto' | 'capa', id: string, campo: 'oculto' | 'bloqueado') {
    const x = tipo === 'texto' ? timeline.textos.find((t) => t.id === id) : timeline.capas?.find((c) => c.id === id)
    if (!x) return
    historial.aplicar(tipo === 'texto' ? cambiarTexto(timeline, id, { [campo]: !x[campo] }) : cambiarCapa(timeline, id, { [campo]: !x[campo] }, medidas))
  }

  // ===== Copiar, cortar y pegar (lo elegido; se pega en el cabezal) =====

  const portapapeles = useRef<
    | { tipo: 'clip'; fuente: string; entrada: number; salida: number; ajustes?: AjustesClip }
    | { tipo: 'texto'; dato: (typeof tl.textos)[number] }
    | { tipo: 'capa'; dato: NonNullable<typeof tl.capas>[number] }
    | { tipo: 'sonido'; dato: NonNullable<typeof tl.sonidos>[number] }
    | null
  >(null)

  function accionCopiar(): boolean {
    if (clipElegido) {
      const c = clipElegido.clip
      portapapeles.current = { tipo: 'clip', fuente: c.fuente, entrada: c.entrada, salida: c.salida, ...(c.ajustes ? { ajustes: c.ajustes } : {}) }
    } else if (textoElegido) portapapeles.current = { tipo: 'texto', dato: textoElegido }
    else if (capaElegida) portapapeles.current = { tipo: 'capa', dato: capaElegida }
    else if (sonidoElegido) portapapeles.current = { tipo: 'sonido', dato: sonidoElegido }
    else return false
    return true
  }

  function accionPegar() {
    const p = portapapeles.current
    if (!p) return
    if (p.tipo === 'clip') {
      const r = insertarClip(timeline, { fuente: p.fuente, entrada: p.entrada, salida: p.salida }, tiempo)
      if (r.timeline === timeline) return
      historial.aplicar(p.ajustes ? ajustarClip(r.timeline, r.id, p.ajustes) : r.timeline)
      onElegir({ tipo: 'clip', id: r.id })
    } else if (p.tipo === 'texto') {
      const { id: _id, inicio: _inicio, ...resto } = p.dato
      const r = anadirTexto(timeline, tiempo, p.dato.texto)
      if (r.timeline === timeline) return
      historial.aplicar(cambiarTextoTL(r.timeline, r.id, resto))
      onElegir({ tipo: 'texto', id: r.id })
    } else if (p.tipo === 'capa') {
      const { id: _id, ...resto } = p.dato
      const r = anadirCapa(timeline, { ...resto, inicio: tiempo }, medidas)
      if (r.timeline === timeline) return
      historial.aplicar(r.timeline)
      onElegir({ tipo: 'capa', id: r.id })
    } else {
      const { id: _id, ...resto } = p.dato
      const r = anadirSonido(timeline, { ...resto, inicio: tiempo })
      if (r.timeline === timeline) return
      historial.aplicar(r.timeline)
      onElegir({ tipo: 'sonido', id: r.id })
    }
  }

  // ===== Marcas, entrada/salida y saltos (como en Premiere) =====

  function accionMarcador() {
    if (total <= 0) return
    const r = ponerMarcador(timeline, Math.min(tiempo, total))
    if (r.timeline !== timeline) historial.aplicar(r.timeline)
    setMarcaElegida(r.id)
  }
  /** Los cortes de la pista de video (para ir de uno a otro con ↑ y ↓). */
  const cortes = useMemo(() => [...new Set(lista.flatMap((t) => [t.inicio, t.fin]))].sort((a, b) => a - b), [lista])
  function saltar(puntos: number[], adelante: boolean) {
    const destino = adelante ? puntos.find((p) => p > tiempo + cuadro / 2) : [...puntos].reverse().find((p) => p < tiempo - cuadro / 2)
    if (destino !== undefined) onBuscar(Math.min(destino, total))
  }
  const tiemposMarcas = (tl.marcadores ?? []).map((m) => m.t)
  function accionExtraer() {
    if (!hayRango) return
    const r = extraerRango(timeline, rango.entrada!, rango.salida!)
    if (r === timeline) return
    historial.aplicar(r)
    onBuscar(rango.entrada!)
    setRango({})
  }
  function marcarEntrada() {
    const t = Math.min(tiempo, total)
    setRango((r) => ({ entrada: t, ...(r.salida !== undefined && r.salida > t ? { salida: r.salida } : {}) }))
  }
  function marcarSalida() {
    const t = Math.min(tiempo, total)
    setRango((r) => ({ ...(r.entrada !== undefined && r.entrada < t ? { entrada: r.entrada } : {}), salida: t }))
  }
  // «Repetir»: al llegar a la salida vuelve a la entrada (o al final, al principio).
  useEffect(() => {
    if (!reproduciendo || !repetir) return
    const desde = rango.entrada ?? 0
    const hasta = rango.salida ?? total
    if (tiempo >= hasta - cuadro / 2 || tiempo < desde - 0.5) onBuscar(desde)
  }, [tiempo, reproduciendo, repetir, rango, total, cuadro, onBuscar])
  // Si la timeline se acorta, la entrada/salida no se queda fuera.
  useEffect(() => {
    if ((rango.entrada ?? 0) > total || (rango.salida ?? 0) > total) setRango({})
  }, [total, rango])

  // ===== Menú de clic derecho =====

  const [menuCtx, abrirMenu] = useMenuContextual()
  const [escuchandoVoz, setEscuchandoVoz] = useState(false)
  /** Las acciones de este momento: el menú las llama al hacer clic, cuando lo elegido ya cambió. */
  const acciones = useRef({ accionCopiar, accionPegar, accionBorrar, accionDuplicar, copiarEstilo, pegarEstilo })
  acciones.current = { accionCopiar, accionPegar, accionBorrar, accionDuplicar, copiarEstilo, pegarEstilo }
  const copiarCortar: OpcionMenu[] = [
    { nombre: 'Copiar', atajo: 'Ctrl+C', accion: () => acciones.current.accionCopiar() },
    { nombre: 'Cortar', atajo: 'Ctrl+X', accion: () => acciones.current.accionCopiar() && acciones.current.accionBorrar() }
  ]
  const borrar = { nombre: 'Borrar', atajo: 'Supr', peligro: true, accion: () => acciones.current.accionBorrar() }

  /** Clic derecho sobre algo de la línea de tiempo: lo elige y abre su menú. */
  function menuDe(e: React.MouseEvent, cual: NonNullable<Elegido>) {
    const enVariosYa = varios.length > 1 && varios.some((v) => v.id === cual.id)
    if (enVariosYa) {
      const clipsV = varios.filter((v) => v.tipo === 'clip').map((v) => v.id)
      abrirMenu(e, [
        { tipo: 'titulo', nombre: `${varios.length} elegidos` },
        ...(onAnidar && clipsV.length === varios.length && clipsSeguidos(timeline, clipsV)
          ? [{ nombre: `Anidar los ${varios.length} en un clip`, accion: () => onAnidar(clipsV) }]
          : []),
        ...(() => {
          const conAudio = clipsV.filter((id) => {
            const c = timeline.clips.find((x) => x.id === id)
            return c && conSonido(c.fuente) && !(tl.sonidos ?? []).some((s) => s.deClip === c.id)
          })
          return onSepararAudio && conAudio.length ? [{ nombre: `Separar el audio de ${conAudio.length === 1 ? '1 clip' : `los ${conAudio.length} clips`}`, accion: () => onSepararAudio(conAudio) }] : []
        })(),
        ...(clipsV.length
          ? [
              { nombre: 'Silenciar todos', accion: () => historial.aplicar(clipsV.reduce((x, id) => silenciarClip(x, id, true), timeline)) },
              { nombre: 'Volver a oír todos', accion: () => historial.aplicar(clipsV.reduce((x, id) => silenciarClip(x, id, false), timeline)) }
            ]
          : []),
        { tipo: 'separador' },
        { nombre: `Borrar los ${varios.length}`, atajo: 'Supr', peligro: true, accion: () => acciones.current.accionBorrar() }
      ])
      return
    }
    onElegir(cual)
    const t = segundoEn(e.clientX)
    if (cual.tipo === 'clip') {
      const c = timeline.clips.find((x) => x.id === cual.id)
      if (!c) return
      const video = esVideo(c.fuente)
      abrirMenu(e, [
        ...(onCambiarArchivo ? [{ nombre: 'Reemplazar…', atajo: 'Alt+R', desactivada: !!c.anidado || tl.pistas?.video?.bloqueada, accion: () => onCambiarArchivo(c.id) }] : []),
        { nombre: 'Dividir aquí', atajo: 'S', accion: () => historial.aplicar(dividir(timeline, t)) },
        ...(pro
          ? [
              { nombre: 'Borrar a la izquierda del cabezal', atajo: 'Q', desactivada: borrarHastaCabezal(timeline, tiempo, 'izquierda') === timeline, accion: () => accionHastaCabezal('izquierda') },
              { nombre: 'Borrar a la derecha del cabezal', atajo: 'W', desactivada: borrarHastaCabezal(timeline, tiempo, 'derecha') === timeline, accion: () => accionHastaCabezal('derecha') }
            ]
          : []),
        { nombre: 'Duplicar', atajo: 'Ctrl+D', accion: () => historial.aplicar(duplicarClip(timeline, c.id)) },
        ...copiarCortar,
        { nombre: 'Pegar en el cabezal', atajo: 'Ctrl+V', desactivada: !portapapeles.current, accion: () => acciones.current.accionPegar() },
        { tipo: 'separador' },
        ...(video ? [{ nombre: c.mudo ? 'Volver a oír' : 'Silenciar', accion: () => historial.aplicar(silenciarClip(timeline, c.id, !c.mudo)) }] : []),
        { nombre: c.llenar ? 'Que quepa entero' : 'Llenar el cuadro', accion: () => historial.aplicar(llenarClip(timeline, c.id, !c.llenar)) },
        ...(() => {
          if (!video || !conSonido(c.fuente) || !onSepararAudio) return []
          // Si ya se separó: volver a unirlo (como «Vincular» en Premiere).
          const suelto = (tl.sonidos ?? []).find((s) => s.deClip === c.id)
          if (suelto) return [{ nombre: 'Volver a unir el audio', accion: () => historial.aplicar(unirAudio(timeline, suelto.id)) }]
          return [
            c.rampa
              ? { nombre: 'Separar audio (quita antes la rampa de velocidad)', desactivada: true, accion: () => {} }
              : { nombre: 'Separar audio', accion: () => onSepararAudio(c.id) }
          ]
        })(),
        ...(video && onEstabilizar ? [{ nombre: 'Estabilizar', accion: () => onEstabilizar(c.id) }] : []),
        ...(video && onEfectos ? [{ nombre: 'Efectos…', accion: () => onEfectos(c.id) }] : []),
        ...(video && onSepararPersona
          ? [{ nombre: (tl.capas ?? []).some((x) => x.persona?.clip === c.id) ? 'Volver a separar a la persona' : 'Separar a la persona del fondo', desactivada: Boolean(separandoPersona), accion: () => onSepararPersona(c.id) }]
          : []),
        ...(onCongelar && video ? [{ nombre: 'Congelar el cuadro del cabezal', atajo: 'Mayús+F', accion: () => onCongelar() }] : []),
        ...(video && !c.rampa
          ? [
              { tipo: 'titulo' as const, nombre: 'Velocidad' },
              ...[0.5, 1, 2].map((v) => ({ nombre: `${v}×${Math.abs(velocidadDe(c) - v) < 0.005 ? '  ✓' : ''}`, accion: () => historial.aplicar(cambiarVelocidad(timeline, c.id, v)) }))
            ]
          : []),
        ...(c.anidado ? [{ nombre: `Desanidar (${c.anidado.length} clips)`, accion: () => historial.aplicar(desanidarClip(timeline, c.id)) }] : []),
        { tipo: 'separador' },
        { ...borrar, nombre: 'Borrar y cerrar el hueco' }
      ])
      return
    }
    const nombres: Record<string, string> = { texto: 'Texto', capa: 'Capa', sonido: 'Sonido', voz: 'Frase de voz', ajuste: 'Capa de color', musica: 'Música' }
    abrirMenu(e, [
      { tipo: 'titulo', nombre: nombres[cual.tipo] ?? '' },
      ...(() => {
        const capa = cual.tipo === 'capa' && tl.capas?.find(x => x.id === cual.id)
        if (!capa || !onCambiarArchivo || !capaReemplazable(capa)) return []
        return [{ nombre: 'Reemplazar…', atajo: 'Alt+R', desactivada: capa.bloqueado || tl.pistas?.[esDebajo(capa) ? 'debajo' : 'encima']?.bloqueada, accion: () => onCambiarArchivo(capa.id, 'capa') }]
      })(),
      ...(cual.tipo === 'texto' || cual.tipo === 'capa' || cual.tipo === 'sonido' ? copiarCortar : []),
      ...(cual.tipo === 'texto' || cual.tipo === 'capa' || cual.tipo === 'sonido'
        ? [{ nombre: 'Pegar en el cabezal', atajo: 'Ctrl+V', desactivada: !portapapeles.current, accion: () => acciones.current.accionPegar() }]
        : []),
      ...(() => {
        // Un video en Encima/Debajo no suena: se puede sacar su sonido a la pista de sonidos.
        if (cual.tipo !== 'capa' || !onSepararAudio) return []
        const x = tl.capas?.find((c) => c.id === cual.id)
        if (!x || x.grafico || x.animada || x.pieza || !esVideo(x.fuente) || !conSonido(x.fuente)) return []
        return [{ nombre: 'Separar audio', accion: () => onSepararAudio(x.id) }]
      })(),
      ...(cual.tipo === 'capa' ? [{ nombre: 'Ir a su principio', accion: () => onBuscar(tl.capas?.find((x) => x.id === cual.id)?.inicio ?? tiempo) }] : []),
      ...(() => {
        // Capas y textos: duplicar, el estilo, el orden (capas), ocultar y bloquear.
        if (cual.tipo !== 'capa' && cual.tipo !== 'texto') return []
        const tipo = cual.tipo
        const x = tipo === 'capa' ? tl.capas?.find((c) => c.id === cual.id) : tl.textos.find((t) => t.id === cual.id)
        if (!x) return []
        return [
          { tipo: 'separador' as const },
          { nombre: 'Duplicar', atajo: 'Ctrl+D', desactivada: x.bloqueado, accion: () => acciones.current.accionDuplicar() },
          { nombre: 'Copiar el estilo', atajo: 'Ctrl+Alt+C', accion: () => acciones.current.copiarEstilo() },
          { nombre: 'Pegar el estilo', atajo: 'Ctrl+Alt+V', desactivada: hayEstilo !== tipo || x.bloqueado, accion: () => acciones.current.pegarEstilo() },
          ...(tipo === 'capa'
            ? [
                { tipo: 'separador' as const },
                { nombre: 'Traer al frente', accion: () => historial.aplicar(ordenarCapa(timeline, x.id, 'frente', medidas)) },
                { nombre: 'Traer adelante', accion: () => historial.aplicar(ordenarCapa(timeline, x.id, 'subir', medidas)) },
                { nombre: 'Enviar atrás', accion: () => historial.aplicar(ordenarCapa(timeline, x.id, 'bajar', medidas)) },
                { nombre: 'Enviar al fondo', accion: () => historial.aplicar(ordenarCapa(timeline, x.id, 'atras', medidas)) }
              ]
            : []),
          { tipo: 'separador' as const },
          { nombre: x.oculto ? 'Mostrar' : 'Ocultar', accion: () => alternarEn(tipo, x.id, 'oculto') },
          { nombre: x.bloqueado ? 'Desbloquear' : 'Bloquear', accion: () => alternarEn(tipo, x.id, 'bloqueado') }
        ]
      })(),
      ...(() => {
        // Una frase de la narración: dividirla en el punto del clic.
        if (cual.tipo !== 'voz') return []
        const v = tl.voces?.find((x) => x.id === cual.id)
        if (!v) return []
        return [
          { tipo: 'separador' as const },
          {
            nombre: 'Dividir aquí',
            atajo: 'S',
            desactivada: !(t > v.inicio + DURACION_MINIMA && t < v.inicio + v.duracion - DURACION_MINIMA),
            accion: () => {
              const r = dividirVoz(timeline, v.id, t)
              if (r.timeline !== timeline) historial.aplicar(r.timeline)
            }
          }
        ]
      })(),
      ...(() => {
        // Un trozo de música: dividirlo en el punto del clic.
        if (cual.tipo !== 'musica') return []
        const m = tramosMusica(tl).find((x) => x.id === cual.id)
        if (!m) return []
        return [
          {
            nombre: 'Dividir aquí',
            atajo: 'S',
            desactivada: !(t > m.inicio + DURACION_MINIMA && t < m.inicio + m.duracion - DURACION_MINIMA),
            accion: () => {
              const r = dividirMusica(timeline, t)
              if (r.timeline !== timeline) historial.aplicar(r.timeline)
            }
          }
        ]
      })(),
      ...(() => {
        // El sonido suelto (un efecto o el audio separado de un clip): dividir, volumen y volver a unirlo.
        if (cual.tipo !== 'sonido') return []
        const s = tl.sonidos?.find((x) => x.id === cual.id)
        if (!s) return []
        const vol = s.volumen ?? VOLUMEN_SONIDO
        const unible = s.deClip && timeline.clips.some((c) => c.id === s.deClip)
        return [
          { tipo: 'separador' as const },
          {
            nombre: 'Dividir aquí',
            atajo: 'S',
            desactivada: !(t > s.inicio + DURACION_MINIMA && t < s.inicio + s.duracion - DURACION_MINIMA),
            accion: () => {
              const r = dividirSonido(timeline, s.id, t)
              if (r.timeline !== timeline) historial.aplicar(r.timeline)
            }
          },
          ...(unible ? [{ nombre: 'Volver a unir al video', accion: () => historial.aplicar(unirAudio(timeline, s.id)) }] : []),
          { tipo: 'titulo' as const, nombre: 'Volumen' },
          ...[
            ['Silenciar', 0],
            ['50 %', 0.5],
            ['100 %', 1],
            ['150 %', 1.5]
          ].map(([n, v]) => ({ nombre: `${n}${Math.abs(vol - (v as number)) < 0.01 ? '  ✓' : ''}`, accion: () => historial.aplicar(cambiarSonido(timeline, s.id, { volumen: v as number })) }))
        ]
      })(),
      { tipo: 'separador' },
      borrar
    ])
  }

  /** Clic derecho en un hueco de la línea de tiempo (o en la regla): lo que se puede poner ahí. */
  function menuHueco(e: React.MouseEvent) {
    if (total <= 0) return
    const t = Math.min(total, segundoEn(e.clientX))
    abrirMenu(e, [
      { nombre: 'Pegar aquí', atajo: 'Ctrl+V', desactivada: !portapapeles.current, accion: () => (onBuscar(t), setTimeout(() => acciones.current.accionPegar(), 0)) },
      { tipo: 'separador' },
      {
        nombre: 'Añadir un texto aquí',
        atajo: 'T',
        accion: () => {
          const r = anadirTexto(timeline, t)
          if (r.timeline !== timeline) (historial.aplicar(r.timeline), onElegir({ tipo: 'texto', id: r.id }))
        }
      },
      {
        nombre: 'Añadir una capa de color aquí',
        accion: () => {
          const r = anadirAjusteCapa(timeline, Math.min(t, Math.max(0, total - DURACION_MINIMA)))
          historial.aplicar(r.timeline)
          onElegir({ tipo: 'ajuste', id: r.id })
        }
      },
      ...(pro
        ? [
            {
              nombre: 'Poner una marca aquí',
              atajo: 'M',
              accion: () => {
                const r = ponerMarcador(timeline, t)
                if (r.timeline !== timeline) historial.aplicar(r.timeline)
                setMarcaElegida(r.id)
              }
            },
            { tipo: 'separador' as const },
            { nombre: 'Marcar la entrada aquí', atajo: 'I', accion: () => setRango((r) => ({ entrada: t, ...(r.salida !== undefined && r.salida > t ? { salida: r.salida } : {}) })) },
            { nombre: 'Marcar la salida aquí', atajo: 'O', accion: () => setRango((r) => ({ ...(r.entrada !== undefined && r.entrada < t ? { entrada: r.entrada } : {}), salida: t })) },
            ...(hayRango ? [{ nombre: 'Extraer entre la entrada y la salida', atajo: "'", accion: accionExtraer }] : [])
          ]
        : []),
      { tipo: 'separador' },
      { nombre: 'Ver toda la línea de tiempo', accion: ajustar }
    ])
  }

  // ===== Teclado =====

  /**
   * Flechas (o Alt + flechas): mueve la capa o el texto elegido un poco (con Mayús, diez veces más). Teclas seguidas
   * son un solo paso de deshacer. Un texto sin sitio propio lo toma donde se ve.
   */
  // Si lo último que se tocó fueron las pistas, las flechas solas siguen siendo del cabezal.
  const enPistas = useRef(false)
  useEffect(() => {
    const oyente = (e: PointerEvent) => {
      const el = e.target as HTMLElement | null
      enPistas.current = Boolean(el?.closest?.('.tl-scroll, .tl-nombres'))
      // Un deslizador que se quedó con el foco no debe quedarse también las flechas.
      const foco = document.activeElement as HTMLInputElement | null
      if (foco && foco !== el && (foco.type === 'range' || foco.type === 'checkbox' || foco.getAttribute('role') === 'slider')) foco.blur()
    }
    window.addEventListener('pointerdown', oyente, true)
    return () => window.removeEventListener('pointerdown', oyente, true)
  }, [])
  const ultimoFino = useRef<{ tiempo: number; resultado: Timeline; seleccion: string } | null>(null)
  function moverFino(tecla: string, mucho: boolean) {
    const paso = mucho ? 0.01 : 0.001
    const dx = tecla === 'ArrowLeft' ? -paso : tecla === 'ArrowRight' ? paso : 0
    const dy = tecla === 'ArrowUp' ? -paso : tecla === 'ArrowDown' ? paso : 0
    const piezas = (varios.length > 1 ? varios : [elegido]).filter((v): v is Pieza => v?.tipo === 'capa' || v?.tipo === 'texto')
    const nueva = moverPiezas(timeline, piezas.map(p => ({ ...p, dx, dy })), tiempo, medidas)
    if (nueva === timeline) return
    // Una pulsación repetida es un paso, sin absorber otro cambio ni una selección distinta.
    const seleccion = JSON.stringify(piezas)
    const anterior = ultimoFino.current
    const ahora = performance.now()
    ultimoFino.current = { tiempo: ahora, resultado: nueva, seleccion }
    if (anterior?.resultado === timeline && anterior.seleccion === seleccion && ahora - anterior.tiempo < 700) historial.reemplazar(nueva)
    else historial.aplicar(nueva)
  }

  /** Con Alt, siempre; las flechas solas, si lo elegido se está viendo y no se venía de las pistas. */
  function mueveConFlechas(alt: boolean): boolean {
    const x = capaElegida ?? textoElegido
    if (!x) return false
    const pista = capaElegida ? (esDebajo(capaElegida) ? 'debajo' : 'encima') : 'texto'
    if (tl.pistas?.[pista]?.bloqueada) return alt
    // Bloqueada, las flechas solas siguen siendo del cabezal.
    return alt || (!enPistas.current && !x.bloqueado && tiempo >= x.inicio - 0.001 && tiempo <= x.inicio + x.duracion + 0.001)
  }

  // Los atajos que la persona cambió en Ajustes (la tecla de siempre → la nueva); se recargan al guardarlos.
  const atajos = useRef<Record<string, string>>({})
  useEffect(() => {
    const cargar = () => void window.recorte.preferenciasCargar().then((p) => (atajos.current = p.atajos ?? {})).catch(() => {})
    cargar()
    window.addEventListener('recorte:atajos', cargar)
    return () => window.removeEventListener('recorte:atajos', cargar)
  }, [])

  const teclas = useRef<(e: KeyboardEvent) => void>(() => {})
  teclas.current = (e: KeyboardEvent) => {
    if (e.defaultPrevented || esCampoDeTexto(e.target) || hayModalAbierto()) return
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyR' && onCambiarArchivo && varios.length < 2 &&
        (elegido?.tipo === 'clip' || elegido?.tipo === 'capa')) {
      e.preventDefault()
      if (!e.repeat) onCambiarArchivo(elegido.id, elegido.tipo)
      return
    }
    const ctrl = e.ctrlKey || e.metaKey
    // Sin Ctrl ni Alt, una letra cambiada vale como la de siempre (y la de siempre, si se fue a otra, no hace nada).
    const tecla = ctrl || e.altKey ? e.key.toLowerCase() : traducirTecla(e.key.toLowerCase(), atajos.current)
    if (tecla === '') return
    if (ctrl && tecla === 'z' && !e.shiftKey) historial.deshacer()
    else if (ctrl && (tecla === 'y' || (tecla === 'z' && e.shiftKey))) historial.rehacer()
    else if (ctrl && tecla === 'd') accionDuplicar()
    else if (ctrl && tecla === 'a') {
      // Todos los clips de la pista de video.
      if (!tl.clips.length) return
      setVarios(tl.clips.map((c) => ({ tipo: 'clip' as const, id: c.id })))
      if (!elegido || elegido.tipo !== 'clip') onElegir({ tipo: 'clip', id: tl.clips[0].id })
    }
    else if (ctrl && e.altKey && tecla === 'c') {
      if (!copiarEstilo()) return
    } else if (ctrl && e.altKey && tecla === 'v') {
      if (!pegarEstilo()) return
    } else if (ctrl && tecla === 'c') {
      if (!accionCopiar()) return
    } else if (ctrl && tecla === 'x') {
      if (!accionCopiar()) return
      accionBorrar()
    } else if (ctrl && tecla === 'v') {
      if (!portapapeles.current) return
      accionPegar()
    }
    // Dividir, como en CapCut (Ctrl+B) y en Premiere (Ctrl+K).
    else if (ctrl && (tecla === 'b' || tecla === 'k')) accionDividir()
    else if (ctrl) return
    else if (tecla === 'v') setHerramienta('seleccion')
    else if (tecla === 'c') setHerramienta('cuchilla')
    else if (tecla === 'f' && e.shiftKey) onCongelar?.()
    else if (tecla === 'e' && e.shiftKey) onExportarCuadro?.()
    else if (tecla === 'f' && !e.shiftKey && !e.altKey && onPantallaCompleta) onPantallaCompleta()
    else if (/^[1-9]$/.test(e.key) && tl.multicam) {
      // Multicámara: 1, 2, 3… cortan a esa toma en el cabezal (también reproduciendo, como en Premiere).
      const r = cambiarAngulo(timeline, tiempo, Number(e.key) - 1, limiteFuente)
      if (r !== timeline) historial.aplicar(r)
    }
    // Las de Premiere (borrar a un lado del cabezal, marcas, entrada y salida, Extraer), solo en Modo Pro.
    else if (!pro && (['q', 'w', 'm', 'i', 'o'].includes(tecla) || e.key === "'")) return
    else if (tecla === 'q' && !e.shiftKey) accionHastaCabezal('izquierda')
    else if (tecla === 'w' && !e.shiftKey) accionHastaCabezal('derecha')
    else if (tecla === 'n') setHerramienta('rodar')
    else if (tecla === 'y') setHerramienta('deslizar')
    else if (tecla === 'u') setHerramienta('desplazar')
    else if (tecla === 'h') setHerramienta('mano')
    else if (tecla === 'm' && e.shiftKey) saltar(tiemposMarcas, true)
    else if (tecla === 'm') accionMarcador()
    else if (tecla === 'i' && e.shiftKey) rango.entrada !== undefined && onBuscar(rango.entrada)
    else if (tecla === 'o' && e.shiftKey) rango.salida !== undefined && onBuscar(rango.salida)
    else if (tecla === 'i') marcarEntrada()
    else if (tecla === 'o') marcarSalida()
    else if (e.key === "'") accionExtraer()
    else if (tecla === 'k') reproduciendo && onAlternar()
    else if (tecla === 'l') (reproduciendo ? onBuscar(Math.min(total, tiempo + 5)) : onAlternar())
    else if (tecla === 'j') onBuscar(Math.max(0, tiempo - 5))
    else if (e.key.startsWith('Arrow') && mueveConFlechas(e.altKey)) {
      if (!(capaElegida ?? textoElegido)?.bloqueado) moverFino(e.key, e.shiftKey)
    }
    else if (e.key === 'ArrowUp') saltar(cortes, false)
    else if (e.key === 'ArrowDown') saltar(cortes, true)
    else if (e.key === '+' || e.key === '=') cambiarZoom(1.25)
    else if (e.key === '-') cambiarZoom(0.8)
    // En el play de un sonido, Espacio lo pulsa a él (no al transporte).
    else if (e.key === ' ' && (e.target as HTMLElement | null)?.closest?.('.ed-oir')) return
    else if (e.key === ' ') {
      // Espacio activa el botón al navegar con teclado. Tras un clic sigue controlando el transporte.
      if (e.target instanceof HTMLButtonElement) {
        if (e.target.matches(':focus-visible')) return
        e.target.blur()
      }
      onAlternar()
    }
    else if (tecla === 's') accionDividir()
    else if (tecla === 't') accionTexto()
    else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (!e.repeat) accionBorrar()
    }
    else if (e.key === 'Escape') (herramienta !== 'seleccion' ? setHerramienta('seleccion') : (onElegir(null), setMarcaElegida(null)))
    else if (e.key === 'ArrowLeft') onBuscar(Math.max(0, tiempo - (e.shiftKey ? 1 : cuadro)))
    else if (e.key === 'ArrowRight') onBuscar(Math.min(total, tiempo + (e.shiftKey ? 1 : cuadro)))
    else if (e.key === 'Home') onBuscar(0)
    else if (e.key === 'End') onBuscar(total)
    else return
    e.preventDefault()
  }

  useEffect(() => {
    const oyente = (e: KeyboardEvent) => teclas.current(e)
    window.addEventListener('keydown', oyente)
    return () => window.removeEventListener('keydown', oyente)
  }, [])

  // ===== Zoom =====

  function cambiarZoom(factor: number, puntero?: number) {
    const el = scrollRef.current
    if (!el) return
    const nuevo = Math.min(zoomMax, Math.max(1, zoom * factor))
    if (nuevo === zoom) return
    // Con teclado, mantener el cabezal en su sitio. Si está fuera, conservar el centro de la vista.
    const cursor = tiempo * pps - el.scrollLeft
    const x = puntero ?? (cursor >= 0 && cursor <= el.clientWidth ? cursor : el.clientWidth / 2)
    anclaZoom.current = { t: (el.scrollLeft + x) / pps, x }
    setZoom(nuevo)
  }

  function rueda(e: React.WheelEvent<HTMLDivElement>) {
    if ((!e.ctrlKey && !e.metaKey) || !e.deltaY) return
    e.preventDefault()
    cambiarZoom(e.deltaY < 0 ? 1.25 : 0.8, e.clientX - e.currentTarget.getBoundingClientRect().left)
  }

  function encuadrarSeleccion() {
    const seleccion = varios.length > 1 ? varios : elegido ? [elegido] : []
    const rangos = seleccion.flatMap(({ tipo, id }) => {
      if (tipo === 'clip') {
        const tramo = lista.find(t => t.clip.id === id)
        return tramo ? [tramo.inicio, tramo.fin] : []
      }
      const elementos = tipo === 'musica' ? tramosMusica(tl) : tipo === 'texto' ? tl.textos :
        tipo === 'capa' ? tl.capas : tipo === 'voz' ? tl.voces : tipo === 'ajuste' ? tl.ajustesCapa : tl.sonidos
      const pieza = elementos?.find(p => p.id === id)
      return pieza ? [pieza.inicio, pieza.inicio + pieza.duracion] : []
    })
    if (!rangos.length) return
    const inicio = Math.min(...rangos)
    const fin = Math.max(...rangos)
    const minimo = (scrollRef.current?.clientWidth ?? anchoVisible) / Math.max(120, anchoVisible - 40) * escala.current / zoomMax
    const largo = Math.max(minimo, (fin - inicio) * 1.12)
    const desde = Math.max(0, Math.min(total - largo, (inicio + fin - largo) / 2))
    verTramo(desde, desde + largo)
  }

  /** Enseña de `t0` a `t1` (la barra de zoom): el zoom que hace falta y el desplazamiento hasta `t0`. */
  function verTramo(t0: number, t1: number) {
    const el = scrollRef.current
    if (!el) return
    const base = Math.max(120, anchoVisible - 40) / escala.current
    const z = Math.min(zoomMax, Math.max(1, el.clientWidth / Math.max(0.05, t1 - t0) / base))
    if (Math.abs(z - zoom) < 1e-9) {
      el.scrollLeft = t0 * pps
      return
    }
    anclaZoom.current = { t: t0, x: 0 }
    setZoom(z)
  }


  // La imagen con la que se ve cada efecto: la del clip elegido, o la primera de la línea de tiempo.
  const vistaEfecto = miniaturaDe?.(clipElegido?.clip.fuente ?? tl.clips[0]?.fuente ?? 'principal')
  /** La miniatura de una fuente como tira de fotogramas dentro de su bloque (oscurecida para leer el texto). */
  const fondoMini = (fuente: string): React.CSSProperties => {
    const mini = miniaturaDe?.(fuente)
    return mini
      ? { backgroundImage: `linear-gradient(#0b0c0a99, #0b0c0a99), url("${mini}")`, backgroundSize: 'auto 100%', backgroundRepeat: 'repeat-x' }
      : {}
  }

  // ===== Regla =====

  const paso = PASOS_REGLA.find((p) => p * pps >= 70) ?? PASOS_REGLA[PASOS_REGLA.length - 1]
  const marcas: number[] = []
  for (let t = 0; t <= total + 1e-6; t += paso) marcas.push(t)

  /** Una capa en su carril (Encima o Debajo); `arriba` es su distancia al borde de arriba del carril, o null si el carril tiene una sola fila. */
  const bloqueCapa = (c: CapaTL, arriba: number | null) => {
      const anchoCapa = c.duracion * pps
      const nombre = c.grafico ? `Gráfico · ${resumenGrafico(c.grafico)}` : nombreDe ? nombreDe(c.fuente) : 'Capa'
      return (
        <div
          key={c.id}
          className={`tl-rotulo tl-capa ${(elegido?.tipo === 'capa' && elegido.id === c.id) || enVarios(c.id) ? 'is-elegido' : ''} ${c.oculto ? 'is-oculto' : ''} ${c.bloqueado ? 'is-bloqueado' : ''}`}
          style={{
            left: c.inicio * pps,
            width: Math.max(4, anchoCapa),
            ...(arriba !== null ? { top: arriba, bottom: 'auto', height: ALTO_FILA - 7 } : {}),
            ...fondoMini(c.fuente)
          }}
          onContextMenu={(e) => menuDe(e, { tipo: 'capa', id: c.id })}
          onPointerDown={(e) => sumar(e, { tipo: 'capa', id: c.id }) || arrastrarCapa(e, c.id, 'mover')}
          title={`${nombre} · ${c.duracion.toFixed(1)} s`}
        >
          <span className="tl-asa izquierda" onPointerDown={(e) => arrastrarCapa(e, c.id, 'inicio')} />
          {anchoCapa > 30 && (
            <span className="tl-clip-texto">
              {c.bloqueado ? '🔒 ' : ''}
              {c.oculto ? '(oculta) ' : ''}
              {c.animada || medios?.find((m) => m.id === c.fuente)?.generado ? (
                <i className="tl-clip-vel tl-generado" title={c.animada ? 'Es un video que hizo la animación: se cambia eligiendo otra en «Animación» o volviendo a la imagen quieta' : 'Lo generó la IA: es un video, no se edita por dentro'}>
                  generado
                </i>
              ) : null}{' '}
              {nombre}
            </span>
          )}
          {c.claves &&
            [...new Set(Object.values(c.claves).flatMap((l) => (l ?? []).map((x) => x.f)))].map((f) => (
              <span key={f} className="tl-clave" style={{ left: f * pps }} />
            ))}
          <span className="tl-asa derecha" onPointerDown={(e) => arrastrarCapa(e, c.id, 'fin')} />
        </div>
      )
  }

  return (
    <div className="tl">
      {menuCtx}

      {paneles.transporte &&
        createPortal(
          <>
            <span className="tr-tc is-actual" title="Código de tiempo del cabezal: horas:minutos:segundos:cuadros">
              {tcCuadros(tiempo, fps)}
            </span>
            <div className="tr-botones" role="toolbar" aria-label="Transporte">
              {pro && (
                <>
                  <button className={`tr-boton tr-llave ${rango.entrada !== undefined ? 'is-on' : ''}`} onClick={marcarEntrada} disabled={total <= 0} title="Marcar la entrada en el cabezal (I) · Mayús+I: ir a la entrada" aria-label="Marcar entrada">
                    {'{'}
                  </button>
                  <button className={`tr-boton tr-llave ${rango.salida !== undefined ? 'is-on' : ''}`} onClick={marcarSalida} disabled={total <= 0} title="Marcar la salida en el cabezal (O) · Mayús+O: ir a la salida" aria-label="Marcar salida">
                    {'}'}
                  </button>
                  <span className="tr-separador" />
                </>
              )}
              <button className="tr-boton" onClick={() => onBuscar(0)} title="Ir al principio (Inicio)" aria-label="Ir al principio">
                <Icon name="inicio" size={15} />
              </button>
              <button className="tr-boton" onClick={() => onBuscar(Math.max(0, tiempo - cuadro))} title="Un cuadro atrás (←)" aria-label="Un cuadro atrás">
                <Icon name="cuadro-atras" size={15} />
              </button>
              <button className="ed-play" onClick={onAlternar} title={reproduciendo ? 'Pausa (Espacio o K)' : 'Reproducir (Espacio o L)'} aria-label={reproduciendo ? 'Pausa' : 'Reproducir'}>
                <Icon name={reproduciendo ? 'pause' : 'play'} size={18} />
              </button>
              <button className="tr-boton" onClick={() => onBuscar(Math.min(total, tiempo + cuadro))} title="Un cuadro adelante (→)" aria-label="Un cuadro adelante">
                <Icon name="cuadro-adelante" size={15} />
              </button>
              <button className="tr-boton" onClick={() => onBuscar(total)} title="Ir al final (Fin)" aria-label="Ir al final">
                <Icon name="final" size={15} />
              </button>
              <span className="tr-separador tr-extra" />
              <button className={`tr-boton tr-extra ${repetir ? 'is-on' : ''}`} onClick={() => setRepetir((r) => !r)} aria-pressed={repetir} title={hayRango ? 'Repetir entre la entrada y la salida' : 'Repetir todo el video'} aria-label="Repetir">
                <Icon name="repetir" size={15} />
              </button>
              {pro && (
                <button className="tr-boton tr-extra" onClick={accionExtraer} disabled={!hayRango} title="Extraer: quita lo que hay entre la entrada y la salida y cierra el hueco (tecla ')" aria-label="Extraer entre entrada y salida">
                  <Icon name="extraer" size={15} />
                </button>
              )}
              {onExportarCuadro && (
                <button
                  className={`tr-boton tr-extra ${sacandoCuadro ? 'is-on' : ''}`}
                  onClick={onExportarCuadro}
                  disabled={total <= 0 || sacandoCuadro}
                  title="Exportar cuadro: guarda lo que se ve en el cabezal como imagen PNG (Mayús+E)"
                  aria-label="Exportar cuadro"
                >
                  <Icon name="camara" size={15} />
                </button>
              )}
            </div>
            <span className="tr-fin">
            <span className="tr-tc" title={hayRango ? 'Lo que dura el tramo entre la entrada y la salida' : 'Lo que dura todo el video'}>
              {hayRango ? (
                <>
                  <i>{'{ }'}</i> {tcCuadros(rango.salida! - rango.entrada!, fps)}
                </>
              ) : (
                tcCuadros(total, fps)
              )}
            </span>
            {onPantallaCompleta && (
              <button
                className={`tr-boton ${pantallaCompleta ? 'is-on' : ''}`}
                onClick={onPantallaCompleta}
                title={pantallaCompleta ? 'Salir de la pantalla completa (F o Esc)' : 'Ver el monitor a pantalla completa (F)'}
                aria-label={pantallaCompleta ? 'Salir de la pantalla completa' : 'Pantalla completa'}
              >
                <Icon name={pantallaCompleta ? 'achicar' : 'pantalla'} size={15} />
              </button>
            )}
            </span>
          </>,
          paneles.transporte
        )}

      {paneles.biblioteca &&
        createPortal(
          <div className="ed-bib">
            <div className="ed-bib-tabs" role="tablist" aria-label="Biblioteca" onKeyDown={navegarPestanas}>
              {(
                [
                  { id: 'medios', nombre: 'Medios', icono: 'film' },
                  { id: 'texto', nombre: 'Texto', icono: 'type' },
                  { id: 'audio', nombre: 'Audio', icono: 'music' },
                  { id: 'efectos', nombre: 'Efectos', icono: 'sliders' },
                  ...(pestanasExtra ?? [])
                ] as { id: string; nombre: string; icono: IconName }[]
              ).map((p) => (
                <button
                  key={p.id}
                  role="tab"
                  aria-selected={pestana === p.id}
                  id={`biblioteca-${p.id}`}
                  aria-label={p.nombre}
                  title={p.nombre}
                  aria-controls="biblioteca-panel"
                  tabIndex={pestana === p.id ? 0 : -1}

                  className={`ed-bib-tab ${pestana === p.id ? 'is-on' : ''} ${p.id === 'efectos' && tl.filtros ? 'tiene' : ''}`}
                  onClick={() => setPestana(p.id)}
                >
                  <Icon name={p.icono} size={17} />
                  <span>{p.nombre}</span>
                </button>
              ))}
            </div>
            {pestana === 'efectos' && (
              <input className="ed-buscar ed-buscar-efectos" type="search" value={buscarEfecto}
                placeholder="Buscar efectos y transiciones" aria-label="Buscar un efecto"
                onChange={e => {
                  setBuscarEfecto(e.target.value)
                  cuerpoBiblioteca.current?.scrollTo(0, 0)
                }} />
            )}
            <div className="ed-bib-cuerpo" key={pestana} role="tabpanel" id="biblioteca-panel"
              data-filtrando={pestana === 'efectos' && buscarEfecto.trim() ? 'si' : undefined}
              aria-labelledby={`biblioteca-${pestana}`} tabIndex={0}
              ref={cuerpoBiblioteca}
              onScroll={(e) => posiciones.current.set(pestana, e.currentTarget.scrollTop)}>
              {pestana === 'medios' && (panelMedios ?? <span className="tl-dim">Este proyecto no tiene más medios.</span>)}

              {pestana === 'texto' && (
                <>
                  <span className="ed-seccion">Subtítulos</span>
                  <p className="tl-dim">
                    Un texto por frase corta, en su segundo, desde lo que se dice (la transcripción y la narración). Luego corriges o mueves cada uno como un
                    rótulo.
                  </p>
                  <div className="ed-opciones">
                    {ESTILOS_SUBTITULO.map((x) => (
                      <button key={x.id} className={`chip ${estiloSubs === x.id ? 'is-active' : ''}`} title={x.para} onClick={() => setEstiloSubs(x.id)}>
                        {x.nombre}
                      </button>
                    ))}
                  </div>
                  <button
                    className="ed-fila"
                    disabled={total <= 0 || (!transcript?.length && !tl.voces?.length)}
                    title={!transcript?.length && !tl.voces?.length ? 'Transcribe el video (o pon narración) para hacer subtítulos' : undefined}
                    onClick={async () => {
                      const estilo = ESTILOS_SUBTITULO.find((x) => x.id === estiloSubs)?.estilo ?? {}
                      // La narración se escucha para saber cuándo se dice cada palabra (la primera vez tarda un poco).
                      let palabras: Record<string, PalabraVoz[]> | undefined
                      if (tl.voces?.length && onPalabrasDeVoces) {
                        setEscuchandoVoz(true)
                        try {
                          palabras = await onPalabrasDeVoces([...new Set(tl.voces.map((v) => v.archivo))])
                        } catch {
                          palabras = undefined
                        } finally {
                          setEscuchandoVoz(false)
                        }
                      }
                      const r = subtitulosDesdeVoz(timeline, transcript, estilo, 6, palabras)
                      if (r.textos.filter((x) => x.subtitulo).length) historial.aplicar(r)
                    }}
                  >
                    <Icon name="type" size={14} />
                    <span>
                      {escuchandoVoz
                        ? 'Escuchando la voz para que cada palabra vaya a tiempo…'
                        : tl.textos.some((x) => x.subtitulo)
                          ? 'Rehacer los subtítulos con este estilo'
                          : 'Crear los subtítulos de la voz'}
                    </span>
                  </button>
                  {tl.textos.some((x) => x.subtitulo) && (
                    <button className="ed-fila" onClick={() => historial.aplicar(quitarSubtitulos(timeline))}>
                      <Icon name="trash" size={14} />
                      <span>Quitar los {tl.textos.filter((x) => x.subtitulo).length} subtítulos</span>
                    </button>
                  )}
                  {panelSubtitulos}
                  <span className="ed-seccion">Plantillas</span>
                  {PLANTILLAS_TEXTO.map((x) => (
                    <button
                      key={x.id}
                      className="ed-fila"
                      disabled={total <= 0}
                      title={`Para ${x.para}. Entra en el cabezal; luego cambias las palabras.`}
                      onClick={() => {
                        const r = anadirTexto(timeline, tiempo, x.texto)
                        if (r.timeline === timeline) return
                        historial.aplicar(cambiarTextoTL(r.timeline, r.id, x.estilo))
                        onElegir({ tipo: 'texto', id: r.id })
                      }}
                    >
                      <Icon name="plus" size={13} />
                      <span>
                        {x.nombre} <small>{x.para}</small>
                      </span>
                    </button>
                  ))}
                  <span className="ed-seccion">Añadir un texto</span>
                  <p className="tl-dim">Entra en el cabezal. Después lo mueves en el monitor y lo ajustas a la derecha.</p>
                  <div className="ed-rejilla">
                    {[
                      ...Object.entries(FUENTES_TEXTO).map(([clave, f]) => ({ clave, nombre: f.nombre, css: f.familia })),
                      // Las letras propias del proyecto (las de la marca, las que trajo el agente).
                      ...(tl.letras ?? []).map((l) => ({ clave: l.id, nombre: l.nombre, css: `Recorte ${l.id}` }))
                    ].map(({ clave, nombre, css }) => (
                      <button key={clave} className="ed-tarjeta" disabled={total <= 0} onClick={() => accionTexto(clave)} title={`Añadir un texto con la letra ${nombre} (T)`}>
                        <b style={{ fontFamily: `"${css}"` }}>Aa</b>
                        <span>{nombre}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}

              {pestana === 'audio' && (
                <>
                  <span className="ed-seccion">Música</span>
                  <button className="ed-fila" onClick={() => void accionMusica()}>
                    <Icon name="music" size={14} />
                    <span>{tl.musica ? `Cambiar «${tl.musica.nombre}»` : 'Elegir música de tu equipo…'}</span>
                  </button>
                  {pistas.length > 0 && (
                    <>
                      <select className="ed-buscar" value={animoPistas} onChange={(e) => setAnimoPistas(e.target.value)} aria-label="Música libre de Obsicut, por ánimo">
                        <option value="">Música libre de Obsicut ({pistas.length})…</option>
                        {[...new Set(pistas.map((x) => x.animo))].map((a) => (
                          <option key={a} value={a}>
                            {NOMBRES_ANIMO[a] ?? a} ({pistas.filter((x) => x.animo === a).length})
                          </option>
                        ))}
                      </select>
                      {pistas
                        .filter((x) => animoPistas && x.animo === animoPistas)
                        .map((x) => (
                          <div key={x.id} className="ed-fila-sonido">
                            <button
                              className={`ed-oir ${oyendoSonido === x.id ? 'activo' : ''}`}
                              onClick={() => oirSonido(x.id, true)}
                              title={oyendoSonido === x.id ? 'Parar' : `Oír «${x.titulo}»`}
                              aria-label={oyendoSonido === x.id ? `Parar ${x.titulo}` : `Oír ${x.titulo}`}
                            >
                              <Icon name={oyendoSonido === x.id ? 'pause' : 'play'} size={11} />
                            </button>
                            <button className="ed-fila" disabled={total <= 0} onClick={() => void accionMusica(x.id)} title={tl.musica ? 'Cambia la música del video por esta' : 'La pone de música del video'}>
                              <Icon name="plus" size={13} />
                              <span>
                                {x.titulo} <small>{x.estilo} · {Math.floor(x.duracion / 60)}:{String(Math.floor(x.duracion % 60)).padStart(2, '0')}</small>
                              </span>
                            </button>
                          </div>
                        ))}
                    </>
                  )}
                  {generarVoz && (
                    <>
                      <span className="ed-seccion">Narración</span>
                      <button className="ed-fila" disabled={total <= 0} onClick={() => (onElegir(null), setNuevaVoz(true))}>
                        <Icon name="sparkles" size={14} />
                        <span>Añadir una frase de voz en el cabezal</span>
                      </button>
                    </>
                  )}
                  {ponerSonido && (
                    <>
                      {TIPOS_SONIDO.map((g) => (
                        <Fragment key={g.id}>
                          <span className="ed-seccion">Sonidos · {g.nombre}</span>
                          {[...SONIDOS_INCLUIDOS, ...sonidosPropios].filter((x) => x.tipo === g.id).map((x) => (
                            <div key={x.id} className="ed-fila-sonido">
                              <button
                                className={`ed-oir ${oyendoSonido === x.id ? 'activo' : ''}`}
                                onClick={() => oirSonido(x.id)}
                                title={oyendoSonido === x.id ? 'Parar' : `Oír «${x.nombre}»`}
                                aria-label={oyendoSonido === x.id ? `Parar ${x.nombre}` : `Oír ${x.nombre}`}
                              >
                                <Icon name={oyendoSonido === x.id ? 'pause' : 'play'} size={11} />
                              </button>
                              <button className="ed-fila" disabled={total <= 0} onClick={() => void accionSonido(x.id)} title={`Lo pone en el cabezal. Para ${x.para}`}>
                                <Icon name="plus" size={13} />
                                <span>
                                  {x.nombre}
                                  {sonidosPropios.some((p) => p.id === x.id) && <em className="ed-ia"> con IA</em>} <small>{x.para}</small>
                                </span>
                              </button>
                            </div>
                          ))}
                        </Fragment>
                      ))}
                      {paqueteCategorias.length > 0 && (
                        <>
                          <span className="ed-seccion">Paquete de sonidos · {paqueteCategorias.reduce((n, c) => n + c.cantidad, 0)}</span>
                          <select className="ed-buscar" value={paqueteCategoria} onChange={(e) => setPaqueteCategoria(e.target.value)} aria-label="Categoría del paquete de sonidos">
                            <option value="">Todas las categorías</option>
                            {paqueteCategorias.map((c) => (
                              <option key={c.categoria} value={c.categoria}>
                                {c.categoria} ({c.cantidad})
                              </option>
                            ))}
                          </select>
                          <input
                            className="ed-buscar"
                            type="search"
                            value={paqueteTexto}
                            onChange={(e) => setPaqueteTexto(e.target.value)}
                            placeholder="Buscar un sonido (español o inglés)…"
                            aria-label="Buscar en el paquete de sonidos"
                          />
                          {!paqueteCategoria && !paqueteTexto.trim() && <small className="ed-vacio">Elige una categoría o escribe para buscar.</small>}
                          {(paqueteCategoria || paqueteTexto.trim()) && paqueteResultado.total === 0 && <small className="ed-vacio">Ninguno coincide.</small>}
                          {paqueteResultado.sonidos.map((x) => (
                            <div key={x.id} className="ed-fila-sonido">
                              <button
                                className={`ed-oir ${oyendoSonido === x.id ? 'activo' : ''}`}
                                onClick={() => oirSonido(x.id)}
                                title={oyendoSonido === x.id ? 'Parar' : `Oír «${x.nombre}»`}
                                aria-label={oyendoSonido === x.id ? `Parar ${x.nombre}` : `Oír ${x.nombre}`}
                              >
                                <Icon name={oyendoSonido === x.id ? 'pause' : 'play'} size={11} />
                              </button>
                              <button className="ed-fila" disabled={total <= 0} onClick={() => void accionSonido(x.id)} title="Lo pone en el cabezal">
                                <Icon name="plus" size={13} />
                                <span>
                                  {x.nombre} <small>{x.categoria}{x.sub ? ` · ${x.sub}` : ''} · {x.duracion.toFixed(1)} s</small>
                                </span>
                              </button>
                            </div>
                          ))}
                          {paqueteResultado.total > paqueteResultado.sonidos.length && (
                            <small className="ed-vacio">Salen los primeros {paqueteResultado.sonidos.length} de {paqueteResultado.total}: escribe más palabras para afinar.</small>
                          )}
                        </>
                      )}
                      <button className="ed-fila" disabled={total <= 0} onClick={() => void accionSonido()}>
                        <Icon name="folder" size={14} />
                        <span>Un sonido de tu equipo…</span>
                      </button>
                    </>
                  )}
                </>
              )}

              {pestana === 'efectos' && (
                <>
                  {portadaDe && onMediosBiblioteca && <BibliotecaVisual proyecto={portadaDe.proyectoId} inicio={tiempo}
                    piezas={{
                      textos: timeline.textos.filter(t => (varios.length ? enVarios(t.id) : elegido?.id === t.id)),
                      capas: (timeline.capas ?? []).filter(c => (varios.length ? enVarios(c.id) : elegido?.id === c.id))
                    }}
                    ordenar={(columnas, animar) => historial.aplicar(cuadriculaCapas(timeline,
                      (timeline.capas ?? []).filter(c => enVarios(c.id)).map(c => c.id), medios ?? [],
                      portadaDe.ancho / portadaDe.alto, columnas, animar))}
                    insertar={({ piezas, medios }) => {
                      if (!montadoRef.current || proyectoAbiertoRef.current !== portadaDe.proyectoId) return
                      const nueva = insertarPiezas(timelineVivo.current, piezas, tiempo)
                      onMediosBiblioteca(medios)
                      historial.aplicar(nueva)
                    }} />}
                  {sinResultados ? (
                    <p className="ed-insp-nota" role="status">Sin coincidencias. Prueba con «cámara» o «fundido».</p>
                  ) : !buscarEfecto.trim() && (
                    <p className="tl-dim">{clipElegido ? `Clip ${clipElegido.indice + 1} · Clic para aplicar` : 'Arrastra un efecto a un clip.'}</p>
                  )}

                  {(
                    [
                      ['Looks de color', looks, 'look'],
                      ['Efectos de video', efectos, 'ajustes']
                    ] as const
                  ).map(([titulo, visibles, tipo]) => {
                    if (!visibles.length) return null
                    return (
                      <details key={titulo} className="ed-carpeta" open>
                        <summary>
                          {titulo} <small>{visibles.length}</small>
                        </summary>
                        <div className="ed-rejilla ed-efectos">
                          {visibles.map((x) => (
                            <button
                              key={x.id}
                              className="ed-efecto"
                              title={`Para ${x.para}`}
                              draggable
                              onDragStart={(e) => arrastrarEfecto(e, { tipo, ajustes: x.ajustes })}
                              onClick={() => aplicarEfecto(clipElegido?.clip.id, { tipo, ajustes: x.ajustes })}
                            >
                              <span className="ed-efecto-vista">
                                {vistaEfecto ? (
                                  <img
                                    src={vistaEfecto}
                                    alt=""
                                    draggable={false}
                                    style={{
                                      filter:
                                        `${filtroColorCss({ ...ajustesDe(undefined), ...COLOR_NEUTRO, ...x.ajustes } as Required<AjustesClip>)}${x.ajustes.desenfoque ? ` blur(${(x.ajustes.desenfoque * 4).toFixed(1)}px)` : ''}`.trim() ||
                                        undefined
                                    }}
                                  />
                                ) : (
                                  <Icon name="image" size={18} />
                                )}
                              </span>
                              <span>{x.nombre}</span>
                            </button>
                          ))}
                        </div>
                      </details>
                    )
                  })}

                  {GRUPOS_TRANSICION.map((grupo) => {
                    const visibles = transiciones.filter(x => x.grupo === grupo)
                    if (!visibles.length) return null
                    return (
                      <details key={grupo} className="ed-carpeta" open={grupo === 'Disolver' || grupo === 'Deslizar' || Boolean(buscarEfecto)}>
                        <summary>
                          Transiciones · {grupo} <small>{visibles.length}</small>
                        </summary>
                        <div className="ed-rejilla ed-efectos">
                          {visibles.map((x) => (
                            <button
                              key={x.id}
                              className={`ed-efecto ${clipElegido?.clip.fundido && (clipElegido.clip.transicion ?? 'fundido') === x.id ? 'is-on' : ''}`}
                              title={`${x.nombre}: ${x.para}. Arrástrala a un corte o tócala para el clip elegido.`}
                              draggable
                              onDragStart={(e) => arrastrarEfecto(e, { tipo: 'transicion', id: x.id })}
                              onClick={() => aplicarEfecto(clipElegido?.clip.id, { tipo: 'transicion', id: x.id })}
                              onPointerEnter={() => setMuestraViva(x.id)}
                              onPointerLeave={() => setMuestraViva((v) => (v === x.id ? null : v))}
                              onFocus={() => setMuestraViva(x.id)}
                              onBlur={() => setMuestraViva((v) => (v === x.id ? null : v))}
                            >
                              <span className="ed-efecto-vista">
                                <MuestraTransicion tipo={x.id} viva={muestraViva === x.id} />
                              </span>
                              <span>{x.nombre}</span>
                            </button>
                          ))}
                        </div>
                      </details>
                    )
                  })}

                  {camaras.length > 0 && (
                    <details className="ed-carpeta" open>
                      <summary>
                        Movimientos de cámara <small>{camaras.length}</small>
                      </summary>
                      {camaras.map((x) => (
                        <button
                          key={x.id}
                          className="ed-fila"
                          title={x.para}
                          draggable
                          onDragStart={(e) => arrastrarEfecto(e, { tipo: 'ajustes', ajustes: x.ajustes })}
                          onClick={() => aplicarEfecto(clipElegido?.clip.id, { tipo: 'ajustes', ajustes: x.ajustes })}
                        >
                          <Icon name="film" size={13} />
                          <span>
                            {x.nombre} <small>{x.para}</small>
                          </span>
                        </button>
                      ))}
                    </details>
                  )}

                  {peliculas.length > 0 && (
                    <details className="ed-carpeta" open>
                      <summary>
                        Película (todo el video) <small>{peliculas.length}</small>
                      </summary>
                      <div className="ed-rejilla ed-efectos">
                        {peliculas.map((x) => {
                          const puesto = FILTROS.every((f) => Math.abs((tl.filtros?.[f.id] ?? 0) - x.filtros[f.id]) < 0.005)
                          return (
                            <button key={x.id} className={`ed-efecto ed-efecto-texto ${puesto ? 'is-on' : ''}`} title={`Para ${x.para}`} onClick={() => historial.aplicar(cambiarFiltros(timeline, x.filtros))}>
                              <span className="ed-efecto-vista">
                                <Icon name="sliders" size={18} />
                              </span>
                              <span>{x.nombre}</span>
                            </button>
                          )
                        })}
                      </div>
                      {FILTROS.map((f) => (
                        <div key={f.id} className="tl-ajuste aj" title={`Para ${f.para}`}>
                          <span>
                            {f.nombre}
                            <ValorArrastrable
                              nombre={f.nombre}
                              valor={tl.filtros?.[f.id] ?? 0}
                              min={0}
                              max={1}
                              paso={0.01}
                              formato={(v) => `${Math.round(v * 100)} %`}
                              porDefecto={0}
                              onEmpezar={empezarAjuste}
                              onCambio={(v) => deslizar(cambiarFiltros(timeline, { [f.id]: v }))}
                            />
                          </span>
                        </div>
                      ))}
                    </details>
                  )}

                  {clipElegido && peliculas.length > 0 && (
                    <details className="ed-carpeta" open>
                      <summary>Película (solo el clip {clipElegido.indice + 1})</summary>
                      <label className="tl-check" title="En el tramo de este clip mandan sus filtros, no los de todo el video">
                        <input
                          type="checkbox"
                          checked={Boolean(clipElegido.clip.filtros)}
                          onChange={(e) => historial.aplicar(cambiarFiltrosClip(timeline, clipElegido.clip.id, e.target.checked ? {} : null))}
                        />
                        Filtros propios en este clip
                      </label>
                      {clipElegido.clip.filtros && (
                        <>
                          <div className="ed-rejilla ed-efectos">
                            {peliculas.map((x) => {
                              const puesto = FILTROS.every((f) => Math.abs((clipElegido.clip.filtros?.[f.id] ?? 0) - x.filtros[f.id]) < 0.005)
                              return (
                                <button
                                  key={x.id}
                                  className={`ed-efecto ed-efecto-texto ${puesto ? 'is-on' : ''}`}
                                  title={`Para ${x.para}, solo en este clip`}
                                  onClick={() => historial.aplicar(cambiarFiltrosClip(timeline, clipElegido.clip.id, x.filtros))}
                                >
                                  <span className="ed-efecto-vista">
                                    <Icon name="sliders" size={18} />
                                  </span>
                                  <span>{x.nombre}</span>
                                </button>
                              )
                            })}
                          </div>
                          {FILTROS.map((f) => (
                            <div key={f.id} className="tl-ajuste aj" title={`Para ${f.para}, solo en este clip`}>
                              <span>
                                {f.nombre}
                                <ValorArrastrable
                                  nombre={f.nombre}
                                  valor={clipElegido.clip.filtros?.[f.id] ?? 0}
                                  min={0}
                                  max={1}
                                  paso={0.01}
                                  formato={(v) => `${Math.round(v * 100)} %`}
                                  porDefecto={0}
                                  onEmpezar={empezarAjuste}
                                  onCambio={(v) => deslizar(cambiarFiltrosClip(timeline, clipElegido.clip.id, { [f.id]: v }))}
                                />
                              </span>
                            </div>
                          ))}
                        </>
                      )}
                    </details>
                  )}
                </>
              )}

              {pestanasExtra?.map((p) => pestana === p.id && <Fragment key={p.id}>{p.contenido}</Fragment>)}
            </div>
          </div>,
          paneles.biblioteca
        )}

      <div className="tl-barra">
        {escribiendoTc ? (
          <input
            className="tl-tc-grande tl-tc-editar"
            autoFocus
            defaultValue={tcCuadros(tiempo, fps)}
            aria-label="Ir a un momento"
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Escape') setEscribiendoTc(false)
              if (e.key !== 'Enter') return
              const t = leerCodigoTiempo(e.currentTarget.value, fps, tiempo)
              if (t !== null) onBuscar(Math.min(total, Math.max(0, t)))
              setEscribiendoTc(false)
            }}
            onBlur={() => setEscribiendoTc(false)}
          />
        ) : (
          <button
            className="tl-tc-grande"
            title="Código de tiempo del cabezal: clic para escribir a qué momento ir (00:00:05:12, 5.4, +10 cuadros…)"
            onClick={() => setEscribiendoTc(true)}
          >
            {tcCuadros(tiempo, fps)}
          </button>
        )}
        <div className="tl-paleta" role="toolbar" aria-label="Herramientas">
          {HERRAMIENTAS.map((h) => (
            <button
              key={h.id}
              className={`tl-herr ${herramienta === h.id ? 'is-on' : ''}`}
              onClick={() => setHerramienta(h.id)}
              aria-pressed={herramienta === h.id}
              title={`${h.nombre} (${h.tecla}): ${h.para}`}
              aria-label={h.nombre}
            >
              <Icon name={h.icono} size={15} />
            </button>
          ))}
          <span className="tl-paleta-sep" />
          <button
            className={`tl-herr ${conIman ? 'is-on' : ''}`}
            onClick={() => setConIman((v) => !v)}
            aria-pressed={conIman}
            title={conIman ? 'Imán activo · Mantén Alt al arrastrar para mover libremente' : 'Imán apagado: mueves libre'}
            aria-label="Imán"
          >
            <Icon name="iman" size={15} />
          </button>
          {pro && (
            <button className="tl-herr" onClick={accionMarcador} disabled={total <= 0} title="Añadir una marca en el cabezal (M) · Mayús+M: ir a la siguiente" aria-label="Añadir marca">
              <Icon name="marcador" size={15} />
            </button>
          )}
        </div>
        {(() => {
          const m = tl.marcadores?.find((x) => x.id === marcaElegida)
          if (!m) return null
          return (
            <span className="tl-marca-editor" aria-label="La marca elegida">
              <input
                className="tl-texto-input"
                value={m.nombre ?? ''}
                placeholder={`Marca en ${tcCuadros(m.t, fps)}`}
                onChange={(e) => historial.aplicar(cambiarMarcador(timeline, m.id, { nombre: e.target.value }))}
                aria-label="Nombre de la marca"
              />
              {(Object.keys(COLORES_MARCADOR) as ColorMarcador[]).map((c) => (
                <button
                  key={c}
                  className={`tl-marca-color ${(m.color ?? 'verde') === c ? 'is-on' : ''}`}
                  style={{ background: COLORES_MARCADOR[c] }}
                  onClick={() => historial.aplicar(cambiarMarcador(timeline, m.id, { color: c }))}
                  title={`Color ${c}`}
                  aria-label={`Color ${c}`}
                />
              ))}
              <button className="tl-boton" onClick={() => (historial.aplicar(borrarMarcador(timeline, m.id)), setMarcaElegida(null))} title="Quitar la marca" aria-label="Quitar la marca">
                <Icon name="trash" size={14} />
              </button>
              <button className="tl-boton" onClick={() => setMarcaElegida(null)} title="Cerrar" aria-label="Cerrar">
                <Icon name="x" size={14} />
              </button>
            </span>
          )
        })()}
        <span className="tl-separador" />
        <button className="tl-boton" onClick={accionDividir} title="Dividir en el cabezal (S)" disabled={total <= 0}>
          <Icon name="scissors" size={16} /> Dividir
        </button>
        {onCongelar && (
          <button className="tl-boton" onClick={onCongelar} disabled={total <= 0 || congelando} title="Congelar el cuadro del cabezal: entra ahí como un clip quieto de 2 s (Mayús+F)">
            <Icon name="pause" size={15} /> {congelando ? 'Congelando…' : 'Congelar'}
          </button>
        )}
        <button className="tl-boton" onClick={accionDuplicar} title="Duplicar lo elegido (Ctrl+D)" disabled={!clipElegido && !textoElegido && !capaElegida}>
          <Icon name="copy" size={16} />
        </button>
        <button className="tl-boton" onClick={accionBorrar} title="Borrar lo elegido (Supr)" disabled={!elegido}>
          <Icon name="trash" size={16} />
        </button>
        {/* Según lo elegido, como en CapCut: lo que más se usa con eso, a mano. */}
        {(() => {
          const bajoCabezal = tl.clips.length > 0 && borrarHastaCabezal(timeline, tiempo, 'izquierda') !== timeline
          if (pro && (clipElegido || (!elegido && bajoCabezal)))
            return (
              <span className="tl-segun" role="group" aria-label="Para el clip">
                <span className="tl-separador" />
                <button className="tl-boton" onClick={() => accionHastaCabezal('izquierda')} disabled={!bajoCabezal} title="Borrar lo que queda a la izquierda del cabezal en el clip y cerrar el hueco (Q)" aria-label="Borrar a la izquierda del cabezal">
                  <Icon name="inicio" size={15} />
                </button>
                <button className="tl-boton" onClick={() => accionHastaCabezal('derecha')} disabled={!bajoCabezal} title="Borrar lo que queda a la derecha del cabezal en el clip y cerrar el hueco (W)" aria-label="Borrar a la derecha del cabezal">
                  <Icon name="final" size={15} />
                </button>
              </span>
            )
          if (textoElegido)
            return (
              <span className="tl-segun" role="group" aria-label="Para el texto">
                <span className="tl-separador" />
                <button className="tl-boton" onClick={() => acciones.current.copiarEstilo()} title="Copiar el estilo del texto (Ctrl+Alt+C)">
                  Copiar estilo
                </button>
                <button className="tl-boton" onClick={() => acciones.current.pegarEstilo()} disabled={hayEstilo !== 'texto'} title="Pegar el estilo copiado (Ctrl+Alt+V)">
                  Pegar estilo
                </button>
              </span>
            )
          return null
        })()}
        <span className="tl-separador" />
        <button className="tl-boton" onClick={historial.deshacer} title="Deshacer (Ctrl+Z)" disabled={!historial.puedeDeshacer}>
          <Icon name="undo" size={16} />
        </button>
        <button className="tl-boton" onClick={historial.rehacer} title="Rehacer (Ctrl+Shift+Z)" disabled={!historial.puedeRehacer}>
          <Icon name="redo" size={16} />
        </button>
        <span className="tl-flex" />
        <ControlMezclador panel={paneles.inspector} timeline={timeline} historial={historial} reproduciendo={reproduciendo} />
        <button className="tl-boton" onClick={ajustar} title="Ver toda la línea de tiempo (para acercar: la barra de debajo, Ctrl+rueda o + y −)">
          Ajustar
        </button>
      </div>

      <div className="tl-cuerpo" role="region" aria-label="Pistas de la línea de tiempo" tabIndex={0}>
        <div className="tl-nombres">
          <span className="tl-nombre regla" />
          {PISTAS.map((p) => {
            const estado = tl.pistas?.[p.id]
            const quitar = p.audio ? 'Silenciar' : 'Ocultar'
            const poner = p.audio ? 'Volver a oír' : 'Volver a mostrar'
            return (
              <span
                key={p.id}
                className={`tl-nombre p-${p.id} ${estado?.oculta ? 'is-oculta' : ''}`}
                style={p.id === 'texto' && filasTexto > 1 ? { height: filasTexto * ALTO_FILA } : p.id === 'encima' && filasEncima > 1 ? { height: filasEncima * ALTO_FILA } : p.id === 'debajo' && filasDebajo > 1 ? { height: filasDebajo * ALTO_FILA } : p.id === 'sonidos' && filasSonidos > 1 ? { height: filasSonidos * ALTO_FILA } : undefined}
              >
                {p.id === 'texto' && filasTexto > 1 ? (
                  <span className="tl-nombre-texto tl-nombre-filas" title="Varias pistas de texto: arrastra un rótulo arriba o abajo para encimarlo con otro.">
                    {Array.from({ length: filasTexto }, (_, i) => (
                      <i key={i}>Texto {filasTexto - i}</i>
                    ))}
                  </span>
                ) : p.id === 'encima' && filasEncima > 1 ? (
                  <span className="tl-nombre-texto tl-nombre-filas" title="Varias pistas de video encima: arrastra una capa arriba o abajo para cambiarla de pista. La de arriba tapa a las demás.">
                    {Array.from({ length: filasEncima }, (_, i) => (
                      <i key={i}>Encima {filasEncima - i}</i>
                    ))}
                  </span>
                ) : p.id === 'debajo' && filasDebajo > 1 ? (
                  <span className="tl-nombre-texto tl-nombre-filas" title="Varias pistas por detrás del video: arrastra una capa arriba o abajo para cambiarla de pista. La de arriba tapa a las de abajo.">
                    {Array.from({ length: filasDebajo }, (_, i) => (
                      <i key={i}>Debajo {i + 1}</i>
                    ))}
                  </span>
                ) : p.id === 'sonidos' && filasSonidos > 1 ? (
                  <span className="tl-nombre-texto tl-nombre-filas" title="Varias pistas de sonidos: arrastra un efecto arriba o abajo para encimarlo con otro.">
                    {Array.from({ length: filasSonidos }, (_, i) => (
                      <i key={i}>Sonido {filasSonidos - i}</i>
                    ))}
                  </span>
                ) : p.id === 'video' && portadaDe ? (
                  <span className={`tl-portada ${tl.portada?.archivo ? 'tiene' : ''}`}>
                    <button
                      className="tl-portada-abrir"
                      title={tl.portada?.archivo ? 'La portada del video: toca para editarla' : 'Poner una portada: un momento del video o una foto, con título'}
                      onClick={() => setPortadaAbierta(true)}
                      style={tl.portada?.archivo && urlDe ? { backgroundImage: `url("${urlDe(tl.portada.archivo)}")` } : undefined}
                    >
                      <Icon name="lapiz" size={12} />
                      <span>Portada</span>
                    </button>
                    {tl.portada && (
                      <button className="tl-portada-quitar" title="Quitar la portada" aria-label="Quitar la portada" onClick={() => historial.aplicar(ponerPortada(timeline, null))}>
                        <Icon name="x" size={10} />
                      </button>
                    )}
                  </span>
                ) : (
                  <span className="tl-nombre-texto">{p.nombre}</span>
                )}
                <button
                  className={`tl-pista-boton ${estado?.oculta ? 'is-on' : ''}`}
                  onClick={() => historial.aplicar(cambiarPista(timeline, p.id, { oculta: !estado?.oculta }))}
                  title={`${estado?.oculta ? poner : quitar} la pista ${p.nombre} (en el monitor y en el MP4)`}
                  aria-label={`${estado?.oculta ? poner : quitar} la pista ${p.nombre}`}
                  aria-pressed={Boolean(estado?.oculta)}
                >
                  <Icon name={p.audio ? (estado?.oculta ? 'volumen-no' : 'volumen') : estado?.oculta ? 'ojo-no' : 'ojo'} size={12} />
                </button>
                {p.audio && (
                  <button
                    className={`tl-pista-boton tl-pista-solo ${estado?.solo ? 'is-on' : ''}`}
                    onClick={() => historial.aplicar(cambiarPista(timeline, p.id, { solo: !estado?.solo }))}
                    title={
                      estado?.solo
                        ? `Dejar de escuchar solo ${p.nombre}`
                        : `Escuchar solo ${p.nombre}: las demás pistas de audio se callan en el editor (el MP4 suena entero)`
                    }
                    aria-label={estado?.solo ? `Dejar de escuchar solo ${p.nombre}` : `Escuchar solo ${p.nombre}`}
                    aria-pressed={Boolean(estado?.solo)}
                  >
                    S
                  </button>
                )}
                <button
                  className={`tl-pista-boton ${estado?.bloqueada ? 'is-on' : ''}`}
                  onClick={() => historial.aplicar(cambiarPista(timeline, p.id, { bloqueada: !estado?.bloqueada }))}
                  title={estado?.bloqueada ? `Desbloquear la pista ${p.nombre}` : `Bloquear la pista ${p.nombre}: no se puede tocar`}
                  aria-label={estado?.bloqueada ? `Desbloquear la pista ${p.nombre}` : `Bloquear la pista ${p.nombre}`}
                  aria-pressed={Boolean(estado?.bloqueada)}
                >
                  <Icon name={estado?.bloqueada ? 'candado' : 'candado-abierto'} size={12} />
                </button>
              </span>
            )
          })}
        </div>

        <div
          id="pistas-editor"
          className={`tl-scroll herramienta-${herramienta}`}
          ref={scrollRef}
          onWheel={rueda}
          onPointerDownCapture={(e) => {
            if (herramienta !== 'mano' || e.button !== 0) return
            // La mano recorre la línea de tiempo sin tocar nada.
            e.preventDefault()
            e.stopPropagation()
            const el = scrollRef.current
            if (!el) return
            const x0 = e.clientX
            const s0 = el.scrollLeft
            const pistas = el.parentElement!
            const y0 = e.clientY
            const arriba = pistas.scrollTop
            el.classList.add('is-arrastrando')
            const mover = (ev: PointerEvent) => {
              el.scrollLeft = s0 - (ev.clientX - x0)
              pistas.scrollTop = arriba - (ev.clientY - y0)
            }
            const soltar = () => {
              el.classList.remove('is-arrastrando')
              window.removeEventListener('pointercancel', soltar)
              window.removeEventListener('pointermove', mover)
              window.removeEventListener('pointerup', soltar)
            }
            window.addEventListener('pointermove', mover)
            window.addEventListener('pointerup', soltar)
            window.addEventListener('pointercancel', soltar)
          }}
          onPointerMove={(e) => herramienta === 'cuchilla' && setCortePrevio(iman(segundoEn(e.clientX), puntosIman(timeline)))}
          onPointerLeave={() => setCortePrevio(null)}
        >
          <div className="tl-lienzo" ref={lienzoRef} style={{ width: ancho }} data-pps={pps} onContextMenu={menuHueco}>
            <div className="tl-regla" onPointerDown={arrastrarCabezal}>
              {vistaPrevia?.tramos
                .filter((t) => t.pesado)
                .map((t) => {
                  const lista = vistaPrevia.listas.has(t.clave)
                  return (
                    <span
                      key={`v${t.desde}`}
                      className={`tl-vista ${lista ? 'is-lista' : 'is-falta'}`}
                      style={{ left: t.desde * pps, width: Math.max(1, (t.hasta - t.desde) * pps) }}
                      title={lista ? 'Vista previa lista: se reproduce sin trabarse' : 'Preparando la vista previa de este tramo (en pausa, en segundo plano)'}
                    />
                  )
                })}
              {marcas.map((t) => (
                <span key={t} className="tl-marca" style={{ left: t * pps }}>
                  {tc(t, paso < 1)}
                </span>
              ))}
              {(rango.entrada !== undefined || rango.salida !== undefined) && (
                <span
                  className="tl-rango"
                  style={{ left: (rango.entrada ?? 0) * pps, width: Math.max(2, ((rango.salida ?? total) - (rango.entrada ?? 0)) * pps) }}
                  title="Entre la entrada y la salida"
                />
              )}
              {(tl.marcadores ?? []).map((m) => (
                <button
                  key={m.id}
                  className={`tl-marca-m ${marcaElegida === m.id ? 'is-on' : ''}`}
                  style={{ left: m.t * pps, ['--marca' as string]: COLORES_MARCADOR[m.color ?? 'verde'] }}
                  title={`${m.nombre ? `${m.nombre} · ` : ''}${tcCuadros(m.t, fps)} (clic: ir y editar)`}
                  aria-label={`Marca ${m.nombre ?? tcCuadros(m.t, fps)}`}
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    e.preventDefault()
                    onBuscar(m.t)
                    setMarcaElegida(m.id)
                  }}
                  onContextMenu={(e) =>
                    abrirMenu(e, [
                      { tipo: 'titulo', nombre: m.nombre || `Marca en ${tcCuadros(m.t, fps)}` },
                      { nombre: 'Ir a la marca', accion: () => onBuscar(m.t) },
                      { nombre: 'Quitar la marca', peligro: true, accion: () => historial.aplicar(borrarMarcador(timeline, m.id)) }
                    ])
                  }
                />
              ))}
            </div>

            <div className={`tl-carril ajuste ${clasePista('ajuste')}`} onPointerDown={arrastrarCabezal}>
              {!tl.ajustesCapa?.length && (
                <button
                  className="tl-vacio tl-vacio-boton"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    const r = anadirAjusteCapa(timeline, Math.min(tiempo, Math.max(0, total - DURACION_MINIMA)))
                    historial.aplicar(r.timeline)
                    onElegir({ tipo: 'ajuste', id: r.id })
                  }}
                  disabled={total <= 0}
                >
                  + Capa de color (cambia el color o desenfoca todo lo de abajo)
                </button>
              )}
              {(tl.ajustesCapa ?? []).map((x) => (
                <div
                  key={x.id}
                  className={`tl-rotulo tl-ajuste-capa ${(elegido?.tipo === 'ajuste' && elegido.id === x.id) || enVarios(x.id) ? 'is-elegido' : ''}`}
                  style={{ left: x.inicio * pps, width: Math.max(6, x.duracion * pps - 1) }}
                  title="Capa de color: cambia el color o desenfoca todo lo de abajo en este tramo"
                  onContextMenu={(e) => menuDe(e, { tipo: 'ajuste', id: x.id })}
                    onPointerDown={(e) => sumar(e, { tipo: 'ajuste', id: x.id }) || arrastrarAjuste(e, x.id, 'mover')}
                >
                  <span className="tl-asa izquierda" onPointerDown={(e) => arrastrarAjuste(e, x.id, 'inicio')} />
                  {x.duracion * pps > 50 && <span className="tl-clip-texto">Color</span>}
                  <span className="tl-asa derecha" onPointerDown={(e) => arrastrarAjuste(e, x.id, 'fin')} />
                </div>
              ))}
            </div>

            <div
              ref={encimaRef}
              className={`tl-carril encima ${filasEncima > 1 ? 'con-filas' : ''} ${destino === 'encima' ? 'is-destino' : ''} ${clasePista('encima')}`}
              style={filasEncima > 1 ? { height: filasEncima * ALTO_FILA } : undefined}
              onPointerDown={arrastrarCabezal}
              {...receptor('encima')}
            >
              {!capasArriba.length && (
                <span className="tl-vacio">Logos, íconos o tomas encima del video: arrástralos desde Medios.</span>
              )}
              {fantasma?.pista === 'encima' && medioArrastrado() && medioArrastrado()!.fuente !== 'principal' && (
                <span
                  className="tl-fantasma"
                  style={{
                    left: fantasma.t * pps,
                    width: Math.max(8, duracionMedio(medioArrastrado()!) * pps),
                    ...(filasEncima > 1
                      ? { top: (filasEncima - Math.min(filasEncima, fantasma.fila)) * ALTO_FILA + 3, height: ALTO_FILA - 7 }
                      : { top: 3, bottom: 3 }),
                    ...fondoMini(medioArrastrado()!.fuente)
                  }}
                />
              )}
              {capasArriba.map((c) => bloqueCapa(c, filasEncima > 1 ? (filasEncima - Math.min(filasEncima, pistaDeCapa(c))) * ALTO_FILA + 3 : null))}
            </div>

            <div ref={videoCarrilRef} className={`tl-carril video ${destino === 'video' ? 'is-destino' : ''} ${clasePista('video')}`} onPointerDown={arrastrarCabezal} {...receptor('video')}>
              {fantasma?.pista === 'video' && medioArrastrado() && <span className="tl-insercion" style={{ left: fantasma.t * pps }} />}
              {lista.length === 0 && <span className="tl-vacio">La timeline está vacía. Deshaz (Ctrl+Z) para recuperar el material.</span>}
              {lista.map((t) => {
                const anchoClip = (t.fin - t.inicio) * pps
                return (
                  <div
                    key={t.clip.id}
                    className={`tl-clip ${t.clip.fuente !== 'principal' ? 'otra-fuente' : ''} ${elegido?.id === t.clip.id || enVarios(t.clip.id) ? 'is-elegido' : ''}`}
                    {...recibeEfecto(t.clip.id)}
                    data-efecto={sobreClip === t.clip.id ? 'si' : undefined}
                    style={{ left: t.inicio * pps, width: anchoClip, ...fondoMini(t.clip.fuente) }}
                    onContextMenu={(e) => menuDe(e, { tipo: 'clip', id: t.clip.id })}
                    onPointerDown={(e) => sumar(e, { tipo: 'clip', id: t.clip.id }) || arrastrarClip(e, t.clip.id)}
                    title={`Clip ${t.indice + 1} · ${nombreDe ? nombreDe(t.clip.fuente) : 'fuente'} ${tc(t.clip.entrada)}–${tc(t.clip.salida)}`}
                  >
                    {ondaDe && esVideo(t.clip.fuente) && !t.clip.mudo && ondaDe(t.clip.fuente) && (
                      <Onda url={ondaDe(t.clip.fuente)!} duracion={t.clip.salida - t.clip.entrada} desde={t.clip.entrada} />
                    )}
                    <span className="tl-asa izquierda" onPointerDown={(e) => recortar(e, t.clip.id, 'entrada')} />
                    {t.indice > 0 && t.clip.fundido ? (
                      <span
                        className="tl-transicion-bloque"
                        style={{ width: Math.max(6, t.clip.fundido * pps) }}
                        title={`${TRANSICIONES.find((x) => x.id === (t.clip.transicion ?? 'fundido'))?.nombre ?? 'Transición'} · ${t.clip.fundido.toFixed(2)} s. Arrastra su borde para que dure más o menos.`}
                        role="button"
                        tabIndex={0}
                        aria-label={`Editar transición del clip ${t.indice + 1}, ${t.clip.fundido.toFixed(2)} segundos`}
                        onPointerDown={e => e.stopPropagation()}
                        onClick={() => {
                          onElegir({ tipo: 'clip', id: t.clip.id })
                          setPestanaClip('animacion')
                        }}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            e.currentTarget.click()
                          } else if (e.key === 'Delete' || e.key === 'Backspace') {
                            e.preventDefault()
                            if (!e.repeat && !tl.pistas?.video?.bloqueada) historial.aplicar(fundirClip(timeline, t.clip.id, 0))
                          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                            e.preventDefault()
                            if (tl.pistas?.video?.bloqueada) return
                            const paso = (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1)
                            historial.aplicar(fundirClip(timeline, t.clip.id, Math.max(0.1, aCuadro(t.clip.fundido! + paso * cuadro))))
                          }
                        }}
                        onContextMenu={e => abrirMenu(e, [
                          { nombre: 'Editar transición', accion: () => {
                            onElegir({ tipo: 'clip', id: t.clip.id })
                            setPestanaClip('animacion')
                          } },
                          { nombre: 'Ir al inicio', accion: () => onBuscar(t.inicio) },
                          { nombre: 'Quitar transición', peligro: true, desactivada: tl.pistas?.video?.bloqueada,
                            accion: () => historial.aplicar(fundirClip(timeline, t.clip.id, 0)) }
                        ])}
                      >
                        {t.clip.fundido * pps > 44 && <i>{TRANSICIONES.find((x) => x.id === (t.clip.transicion ?? 'fundido'))?.nombre}</i>}
                        <span className="tl-transicion-borde" onPointerDown={(e) => estirarTransicion(e, t.clip.id, t.clip.fundido!)} />
                      </span>
                    ) : null}
                    {anchoClip > 46 && (
                      <span className="tl-clip-texto">
                        <b>{t.indice + 1}</b>
                        {t.clip.rampa ? <i className="tl-clip-vel" title="Tiene una rampa de velocidad">rampa</i> : t.clip.velocidad ? <i className="tl-clip-vel">{t.clip.velocidad}×</i> : null}
                        {t.clip.claves ? <i className="tl-clip-vel tl-clip-anim" title="Tiene fotogramas clave">◆</i> : null}
                        {medios?.find((m) => m.id === t.clip.fuente)?.generado ? (
                          <i className="tl-clip-vel tl-generado" title="Lo generó la IA: es un video, no se edita por dentro">
                            generado
                          </i>
                        ) : null}
                        {anchoClip > 120 &&
                          (t.clip.fuente !== 'principal' && nombreDe ? <> {nombreDe(t.clip.fuente)}</> : <> {tc(t.clip.entrada, false)}–{tc(t.clip.salida, false)}</>)}
                      </span>
                    )}
                    {elegido?.id === t.clip.id && anchoClip > 30 && (
                      <button
                        className="tl-clip-quitar"
                        title="Quitar este clip (Supr)"
                        aria-label="Quitar este clip"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation()
                          accionBorrar()
                        }}
                      >
                        <Icon name="x" size={11} />
                      </button>
                    )}
                    {t.clip.claves &&
                      [...new Set(Object.values(t.clip.claves).flatMap((l) => (l ?? []).map((x) => x.f)))]
                        .filter((f) => f >= t.clip.entrada - 0.001 && f <= t.clip.salida + 0.001)
                        .map((f) => <span key={f} className="tl-clave" style={{ left: ((f - t.clip.entrada) / velocidadDe(t.clip)) * pps }} />)}
                    <span className="tl-asa derecha" onPointerDown={(e) => recortar(e, t.clip.id, 'salida')} />
                  </div>
                )
              })}
            </div>

            <div
              ref={debajoRef}
              className={`tl-carril debajo ${filasDebajo > 1 ? 'con-filas' : ''} ${destino === 'debajo' ? 'is-destino' : ''} ${clasePista('debajo')}`}
              style={filasDebajo > 1 ? { height: filasDebajo * ALTO_FILA } : undefined}
              onPointerDown={arrastrarCabezal}
              {...receptor('debajo')}
            >
              {!capasAbajo.length && (
                <span className="tl-vacio">Por detrás del video: suelta aquí un medio para el fondo (se ve donde el video se achica con Transformar).</span>
              )}
              {fantasma?.pista === 'debajo' && medioArrastrado() && medioArrastrado()!.fuente !== 'principal' && (
                <span
                  className="tl-fantasma"
                  style={{
                    left: fantasma.t * pps,
                    width: Math.max(8, duracionMedio(medioArrastrado()!) * pps),
                    ...(filasDebajo > 1 ? { top: (fantasma.fila - 1) * ALTO_FILA + 3, height: ALTO_FILA - 7 } : { top: 3, bottom: 3 }),
                    ...fondoMini(medioArrastrado()!.fuente)
                  }}
                />
              )}
              {capasAbajo.map((c) => bloqueCapa(c, filasDebajo > 1 ? Math.min(filasDebajo - 1, -pistaDeCapa(c)) * ALTO_FILA + 3 : null))}
            </div>

            <div
              ref={textoCarrilRef}
              className={`tl-carril texto ${filasTexto > 1 ? 'con-filas' : ''} ${clasePista('texto')}`}
              style={filasTexto > 1 ? { height: filasTexto * ALTO_FILA } : undefined}
              onPointerDown={arrastrarCabezal}
            >
              {tl.textos.map((x) => (
                <div
                  key={x.id}
                  className={`tl-rotulo ${elegido?.id === x.id || enVarios(x.id) ? 'is-elegido' : ''} ${x.oculto ? 'is-oculto' : ''} ${x.bloqueado ? 'is-bloqueado' : ''}`}
                  style={{
                    left: x.inicio * pps,
                    width: Math.max(4, x.duracion * pps),
                    ...(filasTexto > 1 ? { top: (filasTexto - Math.min(filasTexto, x.pista ?? 1)) * ALTO_FILA + 3, bottom: 'auto', height: ALTO_FILA - 7 } : {})
                  }}
                  onContextMenu={(e) => menuDe(e, { tipo: 'texto', id: x.id })}
                    onPointerDown={(e) => sumar(e, { tipo: 'texto', id: x.id }) || arrastrarTexto(e, x.id, 'mover')}
                  onDoubleClick={() => textoRef.current?.select()}
                  title={x.texto.replace(/\*([^*]+)\*/g, '$1')}
                >
                  <span className="tl-asa izquierda" onPointerDown={(e) => arrastrarTexto(e, x.id, 'inicio')} />
                  <span className="tl-clip-texto">{x.bloqueado ? '🔒 ' : ''}{x.oculto ? '(oculto) ' : ''}{x.bucle ? '↻ ' : ''}{x.texto ? conResaltes(x.texto) : 'Texto vacío'}</span>
                  {/* Lo que duran su entrada y su salida, como las rayitas de CapCut. */}
                  {x.animacion && <span className="tl-anim entra" style={{ width: Math.min(x.duracion, durEntradaTexto(x.animacion) || Math.min(1, x.duracion / 2)) * pps }} />}
                  {x.salida && <span className="tl-anim sale" style={{ width: Math.min(x.duracion, durSalidaTexto(x)) * pps }} />}
                  {x.claves &&
                    [...new Set(Object.values(x.claves).flatMap((l) => (l ?? []).map((k) => k.f)))]
                      .filter((f) => f >= 0 && f <= x.duracion)
                      .map((f) => <span key={f} className="tl-clave" style={{ left: f * pps }} />)}
                  <span className="tl-asa derecha" onPointerDown={(e) => arrastrarTexto(e, x.id, 'fin')} />
                </div>
              ))}
            </div>

            <div className={`tl-carril voz ${clasePista('voz')}`} onPointerDown={arrastrarCabezal}>
              {(tl.voces ?? []).map((v) => {
                const anchoFrase = v.duracion * pps
                return (
                  <div
                    key={v.id}
                    className={`tl-voz tl-frase ${(elegido?.tipo === 'voz' && elegido.id === v.id) || enVarios(v.id) ? 'is-elegido' : ''}`}
                    style={{ left: v.inicio * pps, width: Math.max(4, anchoFrase - 1) }}
                    title={v.texto || 'Narración'}
                    onContextMenu={(e) => menuDe(e, { tipo: 'voz', id: v.id })}
                    onPointerDown={(e) => sumar(e, { tipo: 'voz', id: v.id }) || arrastrarFrase(e, v.id)}
                  >
                    {urlDe && v.archivo && <Onda url={urlDe(v.archivo)} duracion={v.duracion} desde={v.desde ?? 0} />}
                    {anchoFrase > 30 && (
                      <span className="tl-clip-texto">
                        {v.voz && <b className="tl-voz-nombre">{v.voz}</b>}
                        {v.texto || 'Narración'}
                      </span>
                    )}
                    {fundidosEnLinea('voz', v.id, v.entra, v.sale)}
                    <span className="tl-asa izquierda" onPointerDown={(e) => arrastrarFrase(e, v.id, 'inicio')} />
                    <span className="tl-asa derecha" onPointerDown={(e) => arrastrarFrase(e, v.id, 'fin')} />
                  </div>
                )
              })}
              {voz.length === 0 && !tl.voces?.length && (
                <span className="tl-vacio">{transcript?.length ? 'Sin voz en la edición.' : 'Transcribe el video para ver aquí lo que se dice.'}</span>
              )}
              {voz.map((v) => {
                const anchoVoz = (v.fin - v.inicio) * pps
                return (
                  <div
                    key={v.id}
                    className="tl-voz"
                    style={{ left: v.inicio * pps, width: Math.max(2, anchoVoz - 1) }}
                    title={v.texto}
                  >
                    {anchoVoz > 30 && <span className="tl-clip-texto">{v.texto}</span>}
                  </div>
                )
              })}
            </div>

            <div

              className={`tl-carril sonidos ${filasSonidos > 1 ? 'con-filas' : ''} ${clasePista('sonidos')}`}
              style={filasSonidos > 1 ? { height: filasSonidos * ALTO_FILA } : undefined}
              onPointerDown={arrastrarCabezal}
            >
              {!tl.sonidos?.length && ponerSonido && (
                <button className="tl-vacio tl-vacio-boton" onPointerDown={(e) => e.stopPropagation()} onClick={() => setPestana('audio')}>
                  + Añadir un efecto de sonido
                </button>
              )}
              {(tl.sonidos ?? []).map((s) => {
                const anchoSonido = s.duracion * pps
                return (
                  <div
                    key={s.id}
                    className={`tl-voz tl-frase tl-sonido ${(elegido?.tipo === 'sonido' && elegido.id === s.id) || enVarios(s.id) ? 'is-elegido' : ''}`}
                    style={{
                      left: s.inicio * pps,
                      width: Math.max(6, anchoSonido - 1),
                      ...(filasSonidos > 1 ? { top: (filasSonidos - Math.min(filasSonidos, s.pista ?? 1)) * ALTO_FILA + 4, bottom: 'auto', height: ALTO_FILA - 8 } : {})
                    }}
                    title={`${s.nombre}${filasSonidos > 1 ? ` · pista ${s.pista ?? 1}` : ''}`}
                    onContextMenu={(e) => menuDe(e, { tipo: 'sonido', id: s.id })}
                    onPointerDown={(e) => sumar(e, { tipo: 'sonido', id: s.id }) || arrastrarSonido(e, s.id)}
                  >
                    {urlDe && <Onda url={urlDe(s.archivo)} duracion={s.duracion} desde={s.desde ?? 0} />}
                    {anchoSonido > 30 && <span className="tl-clip-texto">{s.nombre}</span>}
                    {fundidosEnLinea('sonido', s.id, s.entra, s.sale)}
                    <span className="tl-asa izquierda" onPointerDown={(e) => arrastrarSonido(e, s.id, 'inicio')} />
                    <span className="tl-asa derecha" onPointerDown={(e) => arrastrarSonido(e, s.id, 'fin')} />
                  </div>
                )
              })}
            </div>

            <div className={`tl-carril musica ${clasePista('musica')}`} onPointerDown={arrastrarCabezal}>
              {tl.musica ? (
                tramosMusica(tl).map((m, i) => (
                <div
                  key={m.id}
                  className={`tl-musica ${elegido?.tipo === 'musica' && elegido.id === m.id ? 'is-elegido' : ''}`}
                  style={{ left: m.inicio * pps, width: Math.max(4, m.duracion * pps - (tl.musica!.tramos ? 1 : 0)) }}
                  onContextMenu={(e) => menuDe(e, { tipo: 'musica', id: m.id })}
                  onPointerDown={(e) => (tl.musica!.tramos ? arrastrarMusica(e, m.id, 'mover') : (e.stopPropagation(), onElegir({ tipo: 'musica', id: m.id })))}
                  title={`${tl.musica!.nombre} · ${m.duracion.toFixed(1)} s`}
                >
                  {urlDe && <Onda url={urlDe(tl.musica!.archivo)} duracion={m.duracion} desde={m.desde ?? 0} />}
                  {(i === 0 || m.duracion * pps > 60) && (
                    <span className="tl-clip-texto">
                      <Icon name="music" size={11} /> {tl.musica!.nombre} · {Math.round(tl.musica!.volumen * 100)} %
                      {tl.musica!.ducking ? ' · baja con la voz' : ''}
                    </span>
                  )}
                  <span className="tl-asa izquierda" onPointerDown={(e) => arrastrarMusica(e, m.id, 'inicio')} />
                  <span className="tl-asa derecha" onPointerDown={(e) => arrastrarMusica(e, m.id, 'fin')} />
                </div>
                ))
              ) : (
                <button
                  className="tl-vacio tl-vacio-boton"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => void accionMusica()}
                >
                  + Añadir música
                </button>
              )}
            </div>

            {insercion !== null && <span className="tl-insercion" style={{ left: insercion * pps }} />}
            {hayRango && <span className="tl-rango-zona" style={{ left: rango.entrada! * pps, width: (rango.salida! - rango.entrada!) * pps }} />}
            {(tl.marcadores ?? []).map((m) => (
              <span key={m.id} className="tl-marca-linea" style={{ left: m.t * pps, ['--marca' as string]: COLORES_MARCADOR[m.color ?? 'verde'] }} />
            ))}
            {herramienta === 'cuchilla' && cortePrevio !== null && <span className="tl-corte-previo" style={{ left: cortePrevio * pps }} />}
            {guiaIman !== null && <span className="tl-guia-iman" aria-hidden="true" style={{ left: guiaIman * pps }} />}
            <span className="tl-cabezal" style={{ left: Math.min(tiempo, total) * pps }} />
          </div>
        </div>
      </div>
      <div className="tl-barra-zoom-fila">
        <div className="tl-accesos" role="group" aria-label="Ir a una pista">
          {PISTAS.filter(p => p.audio).map(({ id, nombre }) => {
            return <button key={id} title={`Ir a ${nombre}`} aria-label={`Ir a ${nombre}`} onClick={() => irAPista(id)}>{nombre}</button>
          })}
        </div>
        <button className="tl-escala" aria-label="Alejar" title="Alejar (−)" disabled={zoom <= 1} onClick={() => cambiarZoom(0.8)}>−</button>
        <BarraZoom scrollRef={scrollRef} pps={pps} duracion={Math.max(total, 1)} cabezal={tiempo} onVer={verTramo} onAjustar={ajustar} />
        <button className="tl-escala" aria-label="Acercar" title="Acercar (+)" disabled={zoom >= zoomMax} onClick={() => cambiarZoom(1.25)}>+</button>
        <button className="tl-encuadrar" title="Ver la selección completa sin mover el cabezal" disabled={!elegido && varios.length < 2} onClick={encuadrarSeleccion}>Ver selección</button>
        {distribucion}
      </div>

      {portadaAbierta && portadaDe && urlDe && (
        <PortadaModal
          proyectoId={portadaDe.proyectoId}
          ancho={portadaDe.ancho}
          alto={portadaDe.alto}
          fps={fps}
          timeline={timeline}
          historial={historial}
          tiempo={tiempo}
          medios={medios ?? []}
          urlDe={urlDe}
          miniaturaDe={miniaturaDe}
          onCerrar={() => setPortadaAbierta(false)}
        />
      )}
      {paneles.inspector &&
        createPortal(
          <div className="ed-insp">
            <div className="ed-insp-cabeza">
              <b>
                {varios.length > 1
                  ? `${varios.length} elegidos`
                  : clipElegido
                  ? `Clip ${clipElegido.indice + 1}`
                  : capaElegida
                    ? capaElegida.grafico
                      ? 'Gráfico'
                      : esDebajo(capaElegida) ? 'Capa debajo' : 'Capa encima'
                    : ajusteElegido
                      ? 'Capa de color'
                      : sonidoElegido
                      ? 'Sonido'
                      : musicaElegida
                        ? 'Música'
                        : textoElegido
                          ? 'Texto'
                          : (fraseElegida || nuevaVoz) && generarVoz
                            ? 'Voz'
                            : 'Proyecto'}
              </b>
              <button
                ref={botonExportar}
                className={`btn small ${panelExportar ? '' : 'primary'}`}
                onClick={() => setPanelExportar((v) => !v)}
                disabled={total <= 0 && !exportar.activo}
              >
                <Icon name="download" size={14} />
                {exportar.activo ? `Exportando ${Math.round(exportar.pct * 100)} %` : 'Exportar'}
              </button>
            </div>
            {panelExportar &&
              createPortal(
                <dialog className="exp-fondo" ref={ventanaExportar} aria-label="Exportar el video"
                  onCancel={() => setPanelExportar(false)}
                  onKeyDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.target === e.currentTarget && setPanelExportar(false)}>
                  <div
                    className="exp-ventana"
                    tabIndex={-1}
                  >
                    <div className="exp-cabeza">
                      <h2>Exportar el video</h2>
                      <button className="exp-cerrar" onClick={() => setPanelExportar(false)} aria-label="Cerrar">
                        <Icon name="x" size={16} />
                      </button>
                    </div>
              <div className="exp-dos">
              <div className="exp-previa">
                <div
                  className={`exp-marco ${exportar.vertical ? 'es-vertical' : ''} ${cuadroExportar ? 'con-cuadro' : ''}`}
                  style={cuadroExportar ? { backgroundImage: `url("${cuadroExportar}")` } : undefined}
                >
                  {!cuadroExportar && <Icon name="film" size={26} />}
                </div>
                <dl className="exp-datos">
                  <dt>Duración</dt>
                  <dd>{tc(hayRango && soloEntradaSalida ? rango.salida! - rango.entrada! : total, false)}</dd>
                  <dt>Proporción</dt>
                  <dd>{exportar.vertical ? '9:16' : '16:9'}</dd>
                  <dt>Clips</dt>
                  <dd>{lista.length}</dd>
                  <dt>Cuadros/s</dt>
                  <dd>{Math.round(fps)}</dd>
                </dl>
              </div>
              <div className="tl-exportar exp-cuerpo">
                <span className="exp-titulo">Nombre</span>
                <label className="exp-nombre">
                  <input
                    type="text"
                    value={nombreSalida}
                    maxLength={120}
                    placeholder="Como quieres que se llame el video"
                    aria-label="Nombre del archivo"
                    onChange={(e) => setNombreSalida(e.target.value)}
                  />
                  <span>.mp4</span>
                </label>
                <span className="exp-titulo">Formato</span>
                <div className="chips">
                  <button className={`chip ${formato === 'original' || exportar.vertical ? 'is-active' : ''}`} onClick={() => setFormato('original')}>
                    {exportar.vertical ? 'Original (vertical)' : 'Original (horizontal)'}
                  </button>
                  {!exportar.vertical && (
                    <button className={`chip ${formato === 'vertical' ? 'is-active' : ''}`} onClick={() => setFormato('vertical')}>
                      Vertical 9:16, recortado al centro
                    </button>
                  )}
                </div>
                <span className="exp-titulo">Ajustes</span>
                <label
                  className={`tl-check ${exportar.hayTranscripcion ? '' : 'is-off'}`}
                  title={exportar.hayTranscripcion ? undefined : 'Transcribe el video para poder quemar los subtítulos'}
                >
                  <input
                    type="checkbox"
                    checked={subtitulos && exportar.hayTranscripcion}
                    disabled={!exportar.hayTranscripcion}
                    onChange={(e) => setSubtitulos(e.target.checked)}
                  />
                  Subtítulos de la voz
                </label>
                <label className="tl-check" title="El lado corto del video (nunca se agranda)">
                  Resolución
                  <select value={resolucion} onChange={(e) => setResolucion(e.target.value as typeof resolucion)}>
                    <option value="original">La del material</option>
                    <option value="2160">4K (2160p)</option>
                    <option value="1440">2K (1440p)</option>
                    <option value="1080">1080p</option>
                    <option value="720">720p (más liviano)</option>
                    <option value="480">480p (muy liviano)</option>
                  </select>
                </label>
                <label className="tl-check" title="Cuántos cuadros por segundo tiene el video. Sin cambiar, los del material.">
                  Cuadros por segundo
                  <select value={fpsSalida} onChange={(e) => setFpsSalida(e.target.value as typeof fpsSalida)}>
                    <option value="material">Los del material</option>
                    <option value="24">24 fps (cine)</option>
                    <option value="25">25 fps</option>
                    <option value="30">30 fps</option>
                    <option value="50">50 fps</option>
                    <option value="60">60 fps (fluido)</option>
                  </select>
                </label>
                <label className="tl-check" title="H.265 mantiene la misma calidad con un archivo bastante más liviano; algunos programas viejos no lo leen. H.264 lo lee todo.">
                  Códec
                  <select value={codec} onChange={(e) => setCodec(e.target.value as typeof codec)}>
                    <option value="h264">H.264 (lo lee todo)</option>
                    <option value="h265">H.265 (pesa menos)</option>
                  </select>
                </label>
                <label className="tl-check" title="La calidad alta conserva el dibujo de las fuentes importadas del monitor y puede tardar más. La ligera facilita compartir por chat.">
                  Calidad
                  <select value={calidad} onChange={(e) => setCalidad(e.target.value as typeof calidad)}>
                    <option value="alta">{timeline.letras?.length ? 'Alta · fuentes del monitor' : 'Alta'}</option>
                    <option value="normal">Normal</option>
                    <option value="ligera">Ligera</option>
                  </select>
                </label>
                <label className="tl-check" title="Deja el volumen a la medida que piden YouTube, Instagram y TikTok (−14 LUFS): ni muy bajo ni saturado">
                  <input type="checkbox" checked={normalizar} onChange={(e) => setNormalizar(e.target.checked)} />
                  Volumen para redes
                </label>
                {exportar.elegirFondo && <label className="tl-check" title="Cerca del cabezal prepara hasta tres tramos del monitor. El modo completo también anticipa la exportación rápida cuando es compatible.">
                  En segundo plano
                  <select value={exportar.modoFondo} onChange={e => exportar.elegirFondo?.(e.target.value as NonNullable<typeof exportar.modoFondo>)}>
                    <option value="pausa">Pausado</option>
                    <option value="cerca">Cerca del cabezal</option>
                    <option value="completo">Monitor y exportación</option>
                  </select>
                </label>}
                <label className="tl-check" title="Usa el motor gráfico del monitor cuando está disponible. Puede tardar más.">
                  <input type="checkbox" checked={conMotor} onChange={(e) => setConMotor(e.target.checked)} />
                  Motor del monitor (más lento)
                </label>
                {hayRango && (
                  <label className="tl-check" title="Exporta solo el tramo marcado con { y } en el monitor">
                    <input type="checkbox" checked={soloEntradaSalida} onChange={(e) => setSoloEntradaSalida(e.target.checked)} />
                    Solo entre la entrada y la salida ({tcCuadros(rango.salida! - rango.entrada!, fps)})
                  </label>
                )}
                <span className="exp-titulo">Guardar en</span>
                <div className="exp-carpeta">
                  <Icon name="folder" size={16} />
                  <span className="exp-carpeta-ruta" title={carpetaSalida ?? exportar.destino ?? ''}>
                    {carpetaSalida ?? exportar.destino ?? 'Tu carpeta de videos'}
                  </span>
                  <button className="btn small ghost" onClick={() => void elegirCarpetaSalida()}>
                    Cambiar…
                  </button>
                  {carpetaSalida && (
                    <button className="btn small ghost" onClick={quitarCarpetaSalida} title="Volver a la carpeta de videos de siempre">
                      Restablecer
                    </button>
                  )}
                </div>
                {exportar.activo && (
                  <span className="tl-progreso">
                    <span style={{ width: `${Math.round(exportar.pct * 100)}%` }} />
                  </span>
                )}
                {exportar.hayArchivo && !exportar.activo && (
                  <button className="btn small ghost" onClick={exportar.onAbrir}>
                    <Icon name="folder" size={14} /> Ver el último
                  </button>
                )}
                <button
                  className="btn small primary"
                  disabled={exportar.activo || total <= 0}
                  onClick={() =>
                    exportar.onExportar({
                      formato: exportar.vertical ? 'original' : formato,
                      subtitulos: subtitulos && exportar.hayTranscripcion,
                      resolucion,
                      calidad,
                      codec,
                      ...(carpetaSalida ? { carpeta: carpetaSalida } : {}),
                      ...(nombreSalida.trim() ? { nombre: nombreSalida.trim() } : {}),
                      ...(fpsSalida !== 'material' ? { fps: Number(fpsSalida) as OpcionesExport['fps'] } : {}),
                      normalizar,
                      ...(conMotor ? { motor: true } : { rapida: true }),
                      ...(hayRango && soloEntradaSalida ? { desde: rango.entrada, hasta: rango.salida } : {})
                    })
                  }
                >
                  <Icon name="download" size={14} />{' '}
                  {exportar.activo ? 'Exportando…' : `Exportar MP4 · ${tc(hayRango && soloEntradaSalida ? rango.salida! - rango.entrada! : total, false)}`}
                </button>
                <label className="tl-check" title="Solo el sonido de la mezcla final (para un podcast o para mandar a mezclar)">
                  <select
                    value=""
                    disabled={exportar.activo || total <= 0}
                    onChange={(e) => {
                      const formatoAudio = e.target.value as 'wav' | 'mp3'
                      if (!formatoAudio) return
                      exportar.onExportar({
                        formato: 'original',
                        subtitulos: false,
                        normalizar,
                        soloAudio: formatoAudio,
                        ...(hayRango && soloEntradaSalida ? { desde: rango.entrada, hasta: rango.salida } : {})
                      })
                    }}
                    aria-label="Exportar solo el sonido"
                  >
                    <option value="">Solo el sonido…</option>
                    <option value="wav">WAV (sin pérdida)</option>
                    <option value="mp3">MP3 (liviano)</option>
                  </select>
                </label>
                {exportar.onExportarEditable && (
                  <button
                    className="btn small"
                    disabled={exportar.activo || exportar.editableActivo || total <= 0}
                    title="Una carpeta con toda la timeline (XML), los textos con transparencia y un .srt, para seguir editando en Premiere Pro o DaVinci Resolve. Va la timeline entera, sin mirar la entrada y la salida."
                    onClick={() =>
                      exportar.onExportarEditable?.(timeline, {
                        formato: exportar.vertical ? 'original' : formato,
                        subtitulos: subtitulos && exportar.hayTranscripcion,
                        ...(carpetaSalida ? { carpeta: carpetaSalida } : {}),
                        ...(nombreSalida.trim() ? { nombre: nombreSalida.trim() } : {})
                      })
                    }
                  >
                    <Icon name="folder" size={14} /> {exportar.editableActivo ? 'Armando el editable…' : hayRango && soloEntradaSalida ? 'Editable (toda la timeline)' : 'Editable para Premiere y DaVinci'}
                  </button>
                )}
              </div>
              </div>
                  </div>
                </dialog>,
                document.body
              )}
      {enSolo.length > 0 && (
        <button className="ed-solo" title="Solo afecta a la escucha del monitor. Haz clic para volver a la mezcla de exportación."
          onClick={() => historial.aplicar(enSolo.reduce((t, p) => cambiarPista(t, p.id, { solo: false }), timeline))}>
          <span>Solo en monitor · {enSolo.map(p => p.nombre).join(', ')}</span>
          <b>Quitar</b>
        </button>
      )}
      <div className="tl-detalle" ref={inspector} role="region" aria-label="Propiedades de la selección" tabIndex={0}>
        {varios.length > 1 ? (
          <div className="ed-vacio">
            <p>
              Tienes {varios.length} elementos elegidos. Suma o quita con Ctrl + clic (aquí o en el monitor); un clic normal vuelve a elegir uno solo. Arrastra uno en el monitor y se mueven todos.
            </p>
            <button className="btn small" onClick={accionBorrar}>
              <Icon name="trash" size={14} /> Borrar los {varios.length}
            </button>
            {varios.some((v) => v.tipo === 'capa' || v.tipo === 'texto') && (
              <PanelAlinear
                onAlinear={(como) => {
                  const piezas = varios.filter((v): v is Pieza => v.tipo === 'capa' || v.tipo === 'texto')
                  const cajas = piezas.map((p) => ({ pieza: p, caja: cajaDePieza(p) })).filter((x): x is { pieza: Pieza; caja: Caja } => x.caja !== null)
                  const nueva = moverPiezas(timeline, alinearPiezas(cajas, como), tiempo, medidas)
                  if (nueva !== timeline) historial.aplicar(nueva)
                }}
                varias
              />
            )}
            {onAnidar && varios.every((v) => v.tipo === 'clip') && clipsSeguidos(timeline, varios.map((v) => v.id)) && (
              <button
                className="btn small"
                disabled={anidando}
                onClick={() => onAnidar(varios.map((v) => v.id))}
                title="Junta estos clips en uno solo (como una secuencia anidada): le pones un color, una zona o una rampa a todos juntos. Se puede desanidar."
              >
                <Icon name="layers" size={14} /> {anidando ? 'Anidando…' : `Anidar los ${varios.length} en un clip`}
              </button>
            )}
          </div>
        ) : clipElegido ? (
          <>
            <span>
              <b>Clip {clipElegido.indice + 1}</b> de {lista.length} · fuente {tc(clipElegido.clip.entrada)} → {tc(clipElegido.clip.salida)} ·{' '}
              {(clipElegido.fin - clipElegido.inicio).toFixed(1)} s
            </span>
            <span className="tl-flex" />
            <div className="ed-insp-pestanas" role="tablist" aria-label="Ajustes del clip" onKeyDown={navegarPestanas}>
              {pestanasClip.map((p) => (
                <button
                  key={p.id}
                  role="tab"
                  aria-selected={pestanaVista === p.id}
                  tabIndex={pestanaVista === p.id ? 0 : -1}
                  className={`ed-insp-pestana ${pestanaVista === p.id ? 'is-on' : ''}`}
                  title={p.para}
                  onClick={() => setPestanaClip(p.id)}
                >
                  {p.nombre}
                </button>
              ))}
            </div>
            {pestanaVista === 'audio' && <label className="tl-check" title="Sin su sonido: solo aporta imagen">
              <input
                type="checkbox"
                checked={Boolean(clipElegido.clip.mudo)}
                onChange={(e) => historial.aplicar(silenciarClip(timeline, clipElegido.clip.id, e.target.checked))}
              />
              Sin sonido
            </label>}
            {pestanaVista === 'basico' && (
              <label className="tl-check" title="La foto o el video se agranda hasta cubrir todo el cuadro y se recorta lo que sobra (sin franjas negras)">
                <input
                  type="checkbox"
                  checked={Boolean(clipElegido.clip.llenar)}
                  onChange={(e) => historial.aplicar(llenarClip(timeline, clipElegido.clip.id, e.target.checked))}
                />
                Llenar el cuadro
              </label>
            )}
            {pestanaVista === 'basico' && onCambiarArchivo && (
              <button className="btn small ghost" disabled={!!clipElegido.clip.anidado || tl.pistas?.video?.bloqueada}
                onClick={() => onCambiarArchivo(clipElegido.clip.id)} title="Reemplazar el contenido sin mover el corte (Alt+R)">
                <Icon name="image" size={14} /> Reemplazar
              </button>
            )}
            {pestanaVista === 'basico' && (
              <>
                <button className="btn small ghost" onClick={accionDuplicar}>
                  <Icon name="copy" size={14} /> Duplicar
                </button>
                <button className="btn small ghost" onClick={accionBorrar}>
                  <Icon name="trash" size={14} /> Borrar
                </button>
              </>
            )}
            {pestanaVista === 'audio' && onSepararAudio && conSonido(clipElegido.clip.fuente) && !clipElegido.clip.rampa && (() => {
              const suelto = (tl.sonidos ?? []).find((x) => x.deClip === clipElegido.clip.id)
              return suelto ? (
                <button className="btn small ghost" onClick={() => historial.aplicar(unirAudio(timeline, suelto.id))} title="El sonido separado vuelve al clip (el clip vuelve a sonar).">
                  <Icon name="music" size={14} /> Volver a unir el audio
                </button>
              ) : (
                <button
                  className="btn small ghost"
                  disabled={separando}
                  onClick={() => onSepararAudio(clipElegido.clip.id)}
                  title="Desvincula el sonido: pasa a la pista de sonidos y lo mueves o recortas aparte de la imagen (para que la voz entre antes o se quede después del corte)."
                >
                  <Icon name="music" size={14} /> {separando ? 'Separando…' : 'Separar audio'}
                </button>
              )
            })()}
            {pestanaVista === 'basico' && clipElegido.clip.anidado && (
              <button
                className="btn small ghost"
                onClick={() => historial.aplicar(desanidarClip(timeline, clipElegido.clip.id))}
                title={`Vuelve a poner los ${clipElegido.clip.anidado.length} clips de dentro (lo que le hiciste al anidado se pierde)`}
              >
                <Icon name="layers" size={14} /> Desanidar ({clipElegido.clip.anidado.length})
              </button>
            )}
            {pestanaVista === 'ia' && (
              <p className="tl-dim ed-insp-nota">
                Se hacen en tu equipo, sin gastar créditos (los efectos sí gastan puntos de Flow). Para recortar o borrar un objeto, primero márcalo en Básico › Tapar una zona, con «Recortar» o «Borrar».
              </p>
            )}
            {pestanaVista === 'ia' && onEstabilizar && esVideo(clipElegido.clip.fuente) && (
              <button
                className="btn small ghost"
                disabled={Boolean(estabilizando)}
                onClick={() => onEstabilizar(clipElegido.clip.id)}
                title="Quita el temblor de la cámara (recorta un poco los bordes). Tarda más o menos lo que dura el clip; el original queda en la biblioteca."
              >
                <Icon name="velocidad" size={14} /> {estabilizando === clipElegido.clip.id ? 'Estabilizando…' : 'Estabilizar'}
              </button>
            )}
            {pestanaVista === 'ia' && onEfectos && esVideo(clipElegido.clip.fuente) && (
              <button className="btn small ghost" onClick={() => onEfectos(clipElegido.clip.id)} title="Explosión, lluvia, neón y más, o uno que crees tú. Se aplican con Omni en Google Flow (gasta puntos) y quedan encima del clip.">
                <Icon name="efectos" size={14} /> Efectos…
              </button>
            )}
            {pestanaVista === 'ia' && onSepararPersona && esVideo(clipElegido.clip.fuente) && (
              <button
                className="btn small ghost"
                disabled={Boolean(separandoPersona)}
                onClick={() => onSepararPersona(clipElegido.clip.id)}
                title="Separa a la persona del fondo y la pone encima del clip: así un texto «detrás», un título o un logo se ven por detrás de ella, o le cambias o desenfocas el fondo. Tarda unos 10 segundos por cada segundo del clip."
              >
                <Icon name="seleccion" size={14} />{' '}
                {separandoPersona?.clip === clipElegido.clip.id
                  ? `Separando a la persona… ${Math.round(separandoPersona.pct * 100)} %`
                  : (tl.capas ?? []).some((x) => x.persona?.clip === clipElegido.clip.id)
                    ? 'Volver a separar a la persona'
                    : 'Separar a la persona'}
              </button>
            )}
            {pestanaVista === 'ia' && onRecortarObjeto && esVideo(clipElegido.clip.fuente) && clipElegido.clip.zonas?.some((x) => x.modo === 'recortar') && (
              <button
                className="btn small ghost"
                disabled={Boolean(separandoPersona)}
                onClick={() => onRecortarObjeto(clipElegido.clip.id)}
                title="Recorta con bordes finos el objeto que rodea la zona marcada en modo «Recortar» y lo sigue por todo el clip. Queda encima del clip, con transparencia: un texto «detrás» o algo en las pistas 1 y 2 se ve por detrás de él. Pon la zona sobre el objeto al EMPEZAR el clip. Tarda unos 0,4 segundos por cuadro."
              >
                <Icon name="seleccion" size={14} />{' '}
                {separandoPersona?.clip === clipElegido.clip.id
                  ? `Recortando… ${Math.round(separandoPersona.pct * 100)} %`
                  : (tl.capas ?? []).some((x) => x.roto?.clip === clipElegido.clip.id)
                    ? 'Volver a recortar lo marcado'
                    : 'Recortar lo marcado'}
              </button>
            )}
            {pestanaVista === 'ia' && onCambiarCielo && esVideo(clipElegido.clip.fuente) && (
              <div className="ed-fila">
                <select value={cieloElegido} onChange={(e) => setCieloElegido(e.target.value)} aria-label="El cielo nuevo">
                  <option value="atardecer">Atardecer</option>
                  <option value="azul">Azul</option>
                  <option value="amanecer">Amanecer</option>
                  <option value="nublado">Nublado</option>
                  <option value="noche">Noche</option>
                </select>
                <button
                  className="btn small ghost"
                  disabled={Boolean(separandoPersona)}
                  onClick={() => onCambiarCielo(clipElegido.clip.id, cieloElegido)}
                  title="Busca el cielo de la toma (lo claro o azul que toca el borde de arriba) y lo cambia por otro. Sirve en exteriores con el cielo bien visible. Tarda unos 4 segundos por cada segundo del clip."
                >
                  <Icon name="seleccion" size={14} />{' '}
                  {separandoPersona?.clip === clipElegido.clip.id
                    ? `Trabajando… ${Math.round(separandoPersona.pct * 100)} %`
                    : (tl.capas ?? []).some((x) => x.cielo?.clip === clipElegido.clip.id)
                      ? 'Volver a cambiar el cielo'
                      : 'Cambiar el cielo'}
                </button>
              </div>
            )}
            {pestanaVista === 'ia' && onBorrarObjeto && esVideo(clipElegido.clip.fuente) && clipElegido.clip.zonas?.some((x) => x.modo === 'borrar') && (
              <button
                className="btn small ghost"
                disabled={Boolean(separandoPersona)}
                onClick={() => onBorrarObjeto(clipElegido.clip.id)}
                title="Rellena con lo de alrededor la zona marcada en modo «Borrar» (un logo, una marca de agua, un cartel). Si el objeto se mueve, usa «Seguir» en la zona. Tarda unos 3 segundos por cada segundo del clip."
              >
                <Icon name="seleccion" size={14} />{' '}
                {separandoPersona?.clip === clipElegido.clip.id
                  ? `Borrando… ${Math.round(separandoPersona.pct * 100)} %`
                  : (tl.capas ?? []).some((x) => x.borrado?.clip === clipElegido.clip.id)
                    ? 'Volver a borrar lo marcado'
                    : 'Borrar lo marcado'}
              </button>
            )}
            <div className="tl-ajustes">
              {pestanaVista === 'basico' && (
              <details className="ed-grupo" open={Boolean(clipElegido.clip.zonas?.length)}>
                <summary className="ed-seccion">
                  Tapar una zona
                  {(clipElegido.clip.zonas?.length ?? 0) < MAX_ZONAS && (
                    <button
                      className="ed-seccion-quitar"
                      title="Difumina o tapa en negro una parte del cuadro (una cara, una placa, un dato). Muévela con los controles."
                      onClick={(e) => {
                        e.preventDefault()
                        const nueva: ZonaTL = { x: 0.5, y: 0.5, ancho: 0.3, alto: 0.3, modo: 'desenfoque', fuerza: 0.6 }
                        historial.aplicar(cambiarZonas(timeline, clipElegido.clip.id, [...(clipElegido.clip.zonas ?? []), nueva]))
                        ;(e.currentTarget.closest('details') as HTMLDetailsElement | null)?.setAttribute('open', '')
                      }}
                    >
                      + Añadir
                    </button>
                  )}
                </summary>
                {!clipElegido.clip.zonas?.length && <p className="tl-dim">Para difuminar una cara, una placa o un dato, o taparlo en negro.</p>}
                {(clipElegido.clip.zonas ?? []).map((z, k) => {
                  /** Dónde está la zona en el cabezal (si sigue algo, el punto de su recorrido). */
                  const zonaEnCabezal = (x: ZonaTL) => {
                    const en = zonaEn(x, fuenteEnCabezal)
                    return { x: en.x, y: en.y }
                  }
                  const cambiar = (cambio: Partial<ZonaTL>, suave = false) => {
                    const zonas = (clipElegido.clip.zonas ?? []).map((x, j) => (j === k ? { ...x, ...cambio } : x))
                    const r = cambiarZonas(timeline, clipElegido.clip.id, zonas)
                    if (suave) deslizar(r)
                    else historial.aplicar(r)
                  }
                  return (
                    <div key={k} className="ed-zona">
                      <div className="ed-zona-cabeza">
                        <b>Zona {k + 1}</b>
                        <select value={z.modo} onChange={(e) => cambiar({ modo: e.target.value as ZonaTL['modo'] })} aria-label={`Cómo se tapa la zona ${k + 1}`}>
                          <option value="desenfoque">Difuminar</option>
                          <option value="negro">Negro</option>
                          <option value="borrar">Borrar (rellenar)</option>
                          <option value="recortar">Recortar (rotoscopia)</option>
                        </select>
                        <button
                          className="ed-seccion-quitar"
                          onClick={() => historial.aplicar(cambiarZonas(timeline, clipElegido.clip.id, (clipElegido.clip.zonas ?? []).filter((_, j) => j !== k)))}
                        >
                          Quitar
                        </button>
                      </div>
                      {seguirZona && esVideo(clipElegido.clip.fuente) && (
                        <div className="ed-zona-seguir">
                          {z.recorrido ? (
                            <>
                              <span className="tl-dim">Sigue lo que tapa ({z.recorrido.length} puntos).</span>
                              <button className="ed-seccion-quitar" onClick={() => cambiar({ recorrido: undefined, ...zonaEnCabezal(z) })}>
                                Dejarla quieta
                              </button>
                            </>
                          ) : null}
                          <button
                            className="btn small ghost"
                            disabled={siguiendo !== null}
                            title="Pon el cabezal donde la zona tapa bien lo que quieres (una cara) y Obsicut la hace seguirlo por todo el clip."
                            onClick={async () => {
                              const c = clipElegido.clip
                              const base = zonaEnCabezal(z)
                              setSiguiendo({ clip: c.id, k })
                              setAvisoSeguir('')
                              try {
                                const r = await seguirZona(c.fuente, { desde: c.entrada, hasta: c.salida, en: fuenteEnCabezal, x: base.x, y: base.y, ancho: z.ancho, alto: z.alto })
                                if (!montadoRef.current || proyectoAbiertoRef.current !== portadaDe?.proyectoId) return
                                const vigente = timelineVivo.current
                                const actual = vigente.clips.find(x => x.id === c.id)
                                if (!actual || actual.fuente !== c.fuente || actual.entrada !== c.entrada ||
                                    actual.salida !== c.salida || actual.zonas?.[k] !== z) {
                                  setAvisoSeguir('La zona o el clip cambió durante el seguimiento. Vuelve a iniciarlo para aplicar el recorrido.')
                                  return
                                }
                                historial.aplicar(cambiarZonas(vigente, c.id, actual.zonas.map((x, j) => (j === k ? { ...x, recorrido: r.recorrido } : x))))
                                setAvisoSeguir(r.perdido > 0.2 ? `La perdí en el ${Math.round(r.perdido * 100)} % del clip: ahí se queda quieta. Revísala.` : 'Listo: la zona sigue lo que tapa.')
                              } catch (error) {
                                setAvisoSeguir(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
                              } finally {
                                setSiguiendo(null)
                              }
                            }}
                          >
                            {siguiendo?.clip === clipElegido.clip.id && siguiendo.k === k ? 'Siguiendo…' : z.recorrido ? 'Seguir de nuevo' : 'Seguir lo que tapa'}
                          </button>
                          {avisoSeguir && siguiendo === null && <span className="tl-dim">{avisoSeguir}</span>}
                        </div>
                      )}
                      {(
                        [
                          // Si sigue algo, su centro lo pone el recorrido: se mueve arrastrándola en el monitor.
                          ...(z.recorrido ? [] : ([['x', 'Centro ↔', 0, 1], ['y', 'Centro ↕', 0, 1]] as const)),
                          ['ancho', 'Ancho', 0.02, 1],
                          ['alto', 'Alto', 0.02, 1],
                          ...(z.modo === 'desenfoque' ? ([['fuerza', 'Fuerza', 0.02, 1]] as const) : []),
                          // Un óvalo que se funde con lo de alrededor, en vez de un recuadro de borde recto.
                          ...(z.modo === 'desenfoque' || z.modo === 'negro' ? ([['suave', 'Borde suave', 0, 1]] as const) : [])
                        ] as const
                      ).map(([clave, nombre, min, max]) => (
                        <div key={clave} className="tl-ajuste aj">
                          <span>
                            {nombre}
                            <ValorArrastrable
                              nombre={nombre}
                              valor={z[clave] ?? 0}
                              min={min}
                              max={max}
                              paso={0.001}
                              formato={porcentajeFino}
                              onEmpezar={empezarAjuste}
                              onCambio={(v) => cambiar({ [clave]: v }, true)}
                            />
                          </span>
                        </div>
                      ))}
                    </div>
                  )
                })}
              </details>
              )}
              {pestanaVista === 'velocidad' && esVideo(clipElegido.clip.fuente) && (
                <>
                  <span className="ed-seccion">
                    Velocidad
                    {clipElegido.clip.rampa && (
                      <button className="ed-seccion-quitar" title="Quita la rampa: el clip vuelve a su velocidad fija" onClick={() => historial.aplicar(quitarClaveRampa(timeline, clipElegido.clip.id))}>
                        Quitar rampa
                      </button>
                    )}
                  </span>
                  {(() => {
                    // Rampa de velocidad: con ◆ la velocidad cambia a lo largo del clip (cámara lenta que entra y sale).
                    const rampa = clipElegido.clip.rampa ?? []
                    const aqui = rampa.find((x) => Math.abs(x.f - fuenteEnCabezal) < 0.034)
                    const v = rampa.length ? velocidadEnFuente(clipElegido.clip, fuenteEnCabezal) : velocidadDe(clipElegido.clip)
                    return (
                      <>
                      <div
                        className={`tl-ajuste aj ${rampa.length ? 'con-claves' : ''}`}
                        title={
                          rampa.length
                            ? 'Rampa de velocidad: el valor es el del cabezal. Mueve el cabezal y cambia la velocidad para poner otra clave. El sonido del clip se calla.'
                            : 'Cámara lenta o rápida. El clip dura más o menos, y lo que viene después se corre.'
                        }
                      >
                        <span>
                          <span className="tl-ajuste-nombre">
                            Velocidad
                            <span className="ed-claves" onClick={(e) => e.preventDefault()}>
                              <button
                                className={`ed-clave ${aqui ? 'is-on' : rampa.length ? 'is-animado' : ''}`}
                                aria-pressed={Boolean(aqui)}
                                aria-label={aqui ? 'Quitar la clave de velocidad' : 'Poner una clave de velocidad'}
                                title={
                                  aqui
                                    ? 'Quitar esta clave de la rampa'
                                    : 'Rampa de velocidad: pone una clave en el cabezal. Mueve el cabezal, cambia la velocidad y el clip acelera o frena suave entre las claves.'
                                }
                                onClick={() =>
                                  historial.aplicar(
                                    aqui
                                      ? quitarClaveRampa(timeline, clipElegido.clip.id, aqui.f)
                                      : ponerClaveRampa(timeline, clipElegido.clip.id, fuenteEnCabezal, v)
                                  )
                                }
                              >
                                ◆
                              </button>
                            </span>
                          </span>
                          <ValorArrastrable
                            nombre="Velocidad"
                            valor={v}
                            min={LIMITES_VELOCIDAD[0]}
                            max={LIMITES_VELOCIDAD[1]}
                            paso={0.05}
                            formato={(x) => `${x.toFixed(2).replace(/\.?0+$/, '')}×`}
                            porDefecto={rampa.length ? undefined : 1}
                            onEmpezar={empezarAjuste}
                            onCambio={(x) =>
                              deslizar(
                                rampa.length
                                  ? ponerClaveRampa(timeline, clipElegido.clip.id, fuenteEnCabezal, x)
                                  : cambiarVelocidad(timeline, clipElegido.clip.id, x)
                              )
                            }
                          />
                        </span>
                      </div>
                      {rampa.length > 0 && (
                        <CarrilClaves
                          cuadro={cuadro}
                          claves={rampa}
                          desde={clipElegido.clip.entrada}
                          hasta={clipElegido.clip.salida}
                          cabezal={fuenteEnCabezal}
                          nombre="Velocidad"
                          bloqueado={clipFijo}
                          onIr={(f) => onBuscar(clipElegido.inicio + clipEnFuente(clipElegido.clip, f))}
                          onEmpezar={empezarAjuste}
                          onMover={(de, a) => historial.aplicar(moverClaveRampa(timeline, clipElegido.clip.id, de, a))}
                          onQuitar={(f) => historial.aplicar(quitarClaveRampa(timeline, clipElegido.clip.id, f))}
                        />
                      )}
                      </>
                    )
                  })()}
                  {!clipElegido.clip.rampa && <div className="ed-opciones">
                    {[0.25, 0.5, 1, 1.5, 2, 4].map((v) => (
                      <button
                        key={v}
                        className={`chip ${Math.abs(velocidadDe(clipElegido.clip) - v) < 0.005 ? 'is-active' : ''}`}
                        onClick={() => historial.aplicar(cambiarVelocidad(timeline, clipElegido.clip.id, v))}
                      >
                        {v}×
                      </button>
                    ))}
                  </div>}
                </>
              )}
              {pestanaVista === 'audio' && esVideo(clipElegido.clip.fuente) && !clipElegido.clip.mudo && (
                <>
                  <span className="ed-seccion">
                    Sonido
                    {clipElegido.clip.sonido && (
                      <button className="btn small ghost" title="Deja el sonido como viene" onClick={() => historial.aplicar(ajustarSonidoClip(timeline, clipElegido.clip.id, { volumen: 1, entra: 0, sale: 0, limpio: 0, realce: 0, graves: 0, medios: 0, agudos: 0, comprimir: 0 }))}>
                        Restablecer
                      </button>
                    )}
                  </span>
                  {(
                    [
                      ['volumen', 'Volumen', 0, 1.5, 0.01, (v: number) => `${Math.round(v * 100)} %`, 'Volumen del clip antes de la mezcla de la pista'],
                      ['entra', 'Entra fundiéndose', 0, Math.min(5, clipElegido.fin - clipElegido.inicio), 0.05, (v: number) => (v ? `${v.toFixed(1)} s` : 'no'), 'El sonido sube desde el silencio al empezar el clip'],
                      ['sale', 'Sale fundiéndose', 0, Math.min(5, clipElegido.fin - clipElegido.inicio), 0.05, (v: number) => (v ? `${v.toFixed(1)} s` : 'no'), 'El sonido baja al silencio al acabar el clip'],
                      ['limpio', 'Quitar ruido de fondo', 0, 1, 0.05, (v: number) => (v ? `${Math.round(v * 100)} %` : 'no'), 'Quita el zumbido, el aire o el siseo. Se oye en el video exportado, no en el monitor'],
                      ['realce', 'Mejorar voz', 0, 1, 0.05, (v: number) => (v ? `${Math.round(v * 100)} %` : 'no'), 'Más clara y pareja: quita los graves que retumban, empareja lo fuerte y lo suave y le da presencia. Se oye en el monitor y en el video exportado'],
                      ['graves', 'Graves', -12, 12, 0.5, (v: number) => (v ? `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)} dB` : '0'), 'Ecualizador · los sonidos bajos (120 Hz): el cuerpo de la voz, el retumbe'],
                      ['medios', 'Medios', -12, 12, 0.5, (v: number) => (v ? `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)} dB` : '0'), 'Ecualizador · la parte central (1 kHz): la voz más presente, o menos nasal si se baja'],
                      ['agudos', 'Agudos', -12, 12, 0.5, (v: number) => (v ? `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)} dB` : '0'), 'Ecualizador · los sonidos altos (8 kHz): el brillo; si silba en las eses, bájalo'],
                      ['comprimir', 'Compresor', 0, 1, 0.05, (v: number) => (v ? `${Math.round(v * 100)} %` : 'no'), 'Empareja lo fuerte y lo suave: la voz se entiende igual en todo el clip. Se oye en el monitor y en el video exportado']
                    ] as const
                  ).map(([clave, nombre, min, max, paso, formato, ayuda]) => {
                    // El volumen se anima con fotogramas clave (◆), como el de Premiere.
                    const claves = clave === 'volumen' ? (clipElegido.clip.clavesVolumen ?? []) : []
                    const aqui = claves.find((x) => Math.abs(x.f - fuenteEnCabezal) < 0.034)
                    const valor = claves.length ? valorClave(claves, fuenteEnCabezal) : sonidoDe(clipElegido.clip)[clave]
                    return (
                      <Fragment key={clave}>
                      <div className={`tl-ajuste aj en-linea ${claves.length ? 'con-claves' : ''}`} title={ayuda}>
                        <span>
                          <span className="tl-ajuste-nombre">
                            {nombre}
                            {clave === 'volumen' && (
                              <span className="ed-claves" onClick={(e) => e.preventDefault()}>
                                <button
                                  className={`ed-clave ${aqui ? 'is-on' : claves.length ? 'is-animado' : ''}`}
                                  aria-pressed={Boolean(aqui)}
                                  aria-label={aqui ? 'Quitar la clave de volumen' : 'Poner una clave de volumen'}
                                  title={
                                    aqui
                                      ? 'Quitar este fotograma clave del volumen'
                                      : 'Animar el volumen: pone una clave en el cabezal. Mueve el cabezal, cambia el volumen y sube o baja solo (para bajar la música de un clip bajo una frase, por ejemplo).'
                                  }
                                  onClick={() =>
                                    historial.aplicar(
                                      aqui
                                        ? quitarClaveVolumen(timeline, clipElegido.clip.id, aqui.f)
                                        : ponerClaveVolumen(timeline, clipElegido.clip.id, fuenteEnCabezal, valor)
                                    )
                                  }
                                >
                                  ◆
                                </button>
                              </span>
                            )}
                          </span>
                          <ValorArrastrable
                            nombre={nombre}
                            valor={valor}
                            min={min}
                            max={max}
                            paso={paso}
                            formato={formato}
                            porDefecto={claves.length ? undefined : clave === 'volumen' ? 1 : 0}
                            onEmpezar={empezarAjuste}
                            onCambio={(v) =>
                              deslizar(
                                claves.length
                                  ? ponerClaveVolumen(timeline, clipElegido.clip.id, fuenteEnCabezal, v)
                                  : ajustarSonidoClip(timeline, clipElegido.clip.id, { [clave]: v })
                              )
                            }
                          />
                        </span>
                      </div>
                      {claves.length > 0 && (
                        <CarrilClaves
                          cuadro={cuadro}
                          claves={claves}
                          desde={clipElegido.clip.entrada}
                          hasta={clipElegido.clip.salida}
                          cabezal={fuenteEnCabezal}
                          nombre={nombre}
                          bloqueado={clipFijo}
                          onIr={(f) => onBuscar(clipElegido.inicio + clipEnFuente(clipElegido.clip, f))}
                          onEmpezar={empezarAjuste}
                          onMover={(de, a) => historial.aplicar(moverClaveVolumen(timeline, clipElegido.clip.id, de, a))}
                          onQuitar={(f) => historial.aplicar(quitarClaveVolumen(timeline, clipElegido.clip.id, f))}
                        />
                      )}
                      </Fragment>
                    )
                  })}
                </>
              )}
              {(
                [
                  [
                    'Encuadre',
                    [
                      ['zoom', 'Zoom', 1, 2, 0.01, (v: number) => `${Math.round(v * 100)} %`],
                      ['cx', 'Centro ↔', 0, 1, 0.01, (v: number) => `${Math.round(v * 100)} %`],
                      ['cy', 'Centro ↕', 0, 1, 0.01, (v: number) => `${Math.round(v * 100)} %`]
                    ]
                  ],
                  [
                    'Color',
                    [
                      ['exposicion', 'Exposición', -2, 2, 0.05, (v: number) => (v ? `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}` : '0')],
                      ['contraste', 'Contraste', 0.5, 1.8, 0.01, (v: number) => `${Math.round(v * 100)} %`],
                      ['altas', 'Altas luces', -1, 1, 0.01, (v: number) => (v ? `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}` : '0')],
                      ['sombras', 'Sombras', -1, 1, 0.01, (v: number) => (v ? `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}` : '0')],
                      ['blancos', 'Blancos', -1, 1, 0.01, (v: number) => (v ? `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}` : '0')],
                      ['negros', 'Negros', -1, 1, 0.01, (v: number) => (v ? `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}` : '0')],
                      ['saturacion', 'Saturación', 0, 2, 0.01, (v: number) => `${Math.round(v * 100)} %`],
                      ['brillo', 'Brillo', -0.3, 0.3, 0.01, (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}`]
                    ]
                  ],
                  [
                    'Balance de blancos',
                    [
                      ['temperatura', 'Temperatura', -1, 1, 0.01, (v: number) => (v ? `${v > 0 ? 'cálido +' : 'frío −'}${Math.round(Math.abs(v) * 100)}` : '0')],
                      ['tinte', 'Tinte', -1, 1, 0.01, (v: number) => (v ? `${v > 0 ? 'magenta +' : 'verde −'}${Math.round(Math.abs(v) * 100)}` : '0')]
                    ]
                  ],
                  [
                    'Color por zonas',
                    [
                      ['zonaMatiz', 'Color elegido', 0, 360, 1, (v: number) => `${nombreMatiz(v)} · ${Math.round(v)}°`],
                      ['zonaAncho', 'Cuánto color entra', 5, 90, 1, (v: number) => `±${Math.round(v)}°`],
                      ['zonaSuave', 'Borde suave', 0, 1, 0.01, (v: number) => `${Math.round(v * 100)} %`],
                      ['zonaGiro', 'Cambiar el tono', -180, 180, 1, (v: number) => (v ? `${v > 0 ? '+' : ''}${Math.round(v)}°` : 'no')],
                      ['zonaSat', 'Saturación', -1, 1, 0.01, (v: number) => (v ? `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}` : '0')],
                      ['zonaLuz', 'Luz', -1, 1, 0.01, (v: number) => (v ? `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}` : '0')]
                    ]
                  ],
                  [
                    'Efectos',
                    [
                      ['desenfoque', 'Desenfoque', 0, 1, 0.01, (v: number) => (v ? `${Math.round(v * 100)} %` : 'no')],
                      ['sepia', 'Sepia', 0, 1, 0.01, (v: number) => (v ? `${Math.round(v * 100)} %` : 'no')],
                      ['tono', 'Tono', -180, 180, 1, (v: number) => (v ? `${v > 0 ? '+' : ''}${Math.round(v)}°` : 'no')],
                      ['invertir', 'Negativo', 0, 1, 1, (v: number) => (v >= 0.5 ? 'sí' : 'no')],
                      ['rgb', 'Separación RGB', 0, 1, 0.01, (v: number) => (v ? `${Math.round(v * 100)} %` : 'no')],
                      ['resplandor', 'Resplandor', 0, 1, 0.01, (v: number) => (v ? `${Math.round(v * 100)} %` : 'no')]
                    ]
                  ],
                  [
                    'Transformar',
                    [
                      ['escala', 'Escala', 0.1, 1, 0.01, (v: number) => `${Math.round(v * 100)} %`],
                      ['posx', 'Posición ↔', -1, 1, 0.001, (v: number) => (v ? `${v > 0 ? '→' : '←'} ${porcentajeFino(Math.abs(v))}` : 'centro')],
                      ['posy', 'Posición ↕', -1, 1, 0.001, (v: number) => (v ? `${v > 0 ? '↓' : '↑'} ${porcentajeFino(Math.abs(v))}` : 'centro')],
                      ['giro', 'Rotación', -180, 180, 0.5, (v: number) => (v ? `${v > 0 ? '+' : ''}${v.toFixed(1)}°` : '0°')]
                    ]
                  ],
                  [
                    'Recortar',
                    [
                      ['recorteIzq', 'Izquierda', 0, 0.45, 0.005, (v: number) => (v ? `${Math.round(v * 100)} %` : 'no')],
                      ['recorteDer', 'Derecha', 0, 0.45, 0.005, (v: number) => (v ? `${Math.round(v * 100)} %` : 'no')],
                      ['recorteArr', 'Arriba', 0, 0.45, 0.005, (v: number) => (v ? `${Math.round(v * 100)} %` : 'no')],
                      ['recorteAba', 'Abajo', 0, 0.45, 0.005, (v: number) => (v ? `${Math.round(v * 100)} %` : 'no')]
                    ]
                  ],
                  [
                    'Cámara',
                    [
                      ['acercar', 'Acercar / alejar', -0.3, 0.3, 0.01, (v: number) => (v ? `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)} %` : 'no')],
                      ['panx', 'Paneo ↔', -0.5, 0.5, 0.001, (v: number) => (v ? `${v > 0 ? '→' : '←'} ${porcentajeFino(Math.abs(v))}` : 'no')],
                      ['pany', 'Paneo ↕', -0.5, 0.5, 0.001, (v: number) => (v ? `${v > 0 ? '↓' : '↑'} ${porcentajeFino(Math.abs(v))}` : 'no')],
                      ['temblor', 'Cámara en mano', 0, 1, 0.05, (v: number) => (v ? `${Math.round(v * 100)} %` : 'no')],
                      ['campo', 'Profundidad de campo', 0, 1, 0.05, (v: number) => (v ? `${Math.round(v * 100)} %` : 'no')],
                      ['foco', 'Foco', 0, 1, 0.05, (v: number) => (v < 0.15 ? 'fondo' : v > 0.85 ? 'muy cerca' : `${Math.round(v * 100)} %`)]
                    ]
                  ]
                ] as const
              ).filter(([grupo]) => (PESTANA_DE_GRUPO[grupo] ?? 'color') === pestanaVista).map(([grupo, filas]) => (
                <details key={grupo} className="ed-grupo" open={grupo === 'Encuadre' || grupo === 'Color' || grupo === 'Cámara' || filas.some(([clave]) => clipElegido.clip.ajustes?.[clave] !== undefined || Boolean((clipElegido.clip.claves as Record<string, unknown> | undefined)?.[clave]))}>
                  <summary className="ed-seccion">
                    {grupo}
                    {grupo !== 'Encuadre' && grupo !== 'Cámara' && filas.some(([clave]) => clipElegido.clip.ajustes?.[clave] !== undefined) && (
                      <button
                        className="ed-seccion-quitar"
                        title={`Dejar «${grupo}» como viene en este clip`}
                        onClick={(e) => {
                          e.preventDefault()
                          historial.aplicar(ajustarClip(timeline, clipElegido.clip.id, Object.fromEntries(filas.map(([clave]) => [clave, LIMITES_AJUSTES[clave as keyof AjustesClip][2]]))))
                        }}
                      >
                        Quitar
                      </button>
                    )}
                  </summary>
                  {filas.map(([clave, nombre, min, max, paso, formato]) => {
                const valor = ajustesEn(clipElegido.clip, fuenteEnCabezal)[clave]
                const lista = esClave(clave) ? (clipElegido.clip.claves?.[clave] ?? []) : []
                const aqui = esClave(clave) ? claveEn(clipElegido.clip, clave, fuenteEnCabezal) : undefined
                // A qué segundo de la timeline cae una clave (para saltar a ella).
                const aTimeline = (f: number) => clipElegido.inicio + clipEnFuente(clipElegido.clip, f)
                const anterior = [...lista].reverse().find((x) => x.f < fuenteEnCabezal - 0.02)
                const siguiente = lista.find((x) => x.f > fuenteEnCabezal + 0.02)
                return (
                  <Fragment key={clave}>
                  <div className={`tl-ajuste aj ${lista.length ? 'con-claves' : ''}`}>
                    <span>
                      <span className="tl-ajuste-nombre">
                        {nombre}
                        {esClave(clave) && (
                          <span className="ed-claves" onClick={(e) => e.preventDefault()}>
                            {lista.length > 0 && (
                              <button className="ed-clave-ir" disabled={!anterior} title="Ir a la clave anterior" aria-label={`Clave anterior de ${nombre}`} onClick={() => anterior && onBuscar(aTimeline(anterior.f))}>
                                ‹
                              </button>
                            )}
                            <button
                              disabled={clipFijo}
                              className={`ed-clave ${aqui ? 'is-on' : lista.length ? 'is-animado' : ''}`}
                              title={
                                aqui
                                  ? `Quitar este fotograma clave de ${nombre}`
                                  : lista.length
                                    ? `Añadir un fotograma clave de ${nombre} en el cabezal`
                                    : `Animar ${nombre}: pone un fotograma clave en el cabezal. Mueve el cabezal, cambia el valor y se anima solo.`
                              }
                              aria-label={aqui ? `Quitar la clave de ${nombre}` : `Poner una clave de ${nombre}`}
                              aria-pressed={Boolean(aqui)}
                              onClick={() =>
                                historial.aplicar(
                                  aqui
                                    ? quitarClave(timeline, clipElegido.clip.id, clave, aqui.f)
                                    : ponerClave(timeline, clipElegido.clip.id, clave, fuenteEnCabezal, valor)
                                )
                              }
                            >
                              ◆
                            </button>
                            {lista.length > 0 && (
                              <button className="ed-clave-ir" disabled={!siguiente} title="Ir a la clave siguiente" aria-label={`Clave siguiente de ${nombre}`} onClick={() => siguiente && onBuscar(aTimeline(siguiente.f))}>
                                ›
                              </button>
                            )}
                            {aqui && siguiente && (
                              <CurvaLibre key={`${clipElegido.clip.id}:${clave}:${aqui.f}`} nombre={nombre} bezier={aqui.bezier} curva={aqui.curva} bloqueado={clipFijo}
                                onCambio={(forma) => historial.aplicar(formaClave(timeline, clipElegido.clip.id, clave, aqui.f, forma))} />
                            )}
                          </span>
                        )}
                      </span>
                      <ValorArrastrable
                        nombre={nombre}
                        valor={valor}
                        min={min}
                        max={max}
                        paso={paso}
                        formato={formato}
                        porDefecto={lista.length ? undefined : LIMITES_AJUSTES[clave as keyof AjustesClip][2]}
                        onEmpezar={empezarAjuste}
                        desactivado={clipFijo}
                        onCambio={(v) => ajustarImagen({ [clave]: v })}
                      />
                    </span>
                  </div>
                  {esClave(clave) && lista.length > 0 && (
                    <CarrilClaves
                      cuadro={cuadro}
                      claves={lista}
                      desde={clipElegido.clip.entrada}
                      hasta={clipElegido.clip.salida}
                      cabezal={fuenteEnCabezal}
                      nombre={nombre}
                      bloqueado={clipFijo}
                      onIr={(f) => onBuscar(aTimeline(f))}
                      onEmpezar={empezarAjuste}
                      onMover={(de, a) => historial.aplicar(moverClave(timeline, clipElegido.clip.id, clave, de, a))}
                      onQuitar={(f) => historial.aplicar(quitarClave(timeline, clipElegido.clip.id, clave, f))}
                    />
                  )}
                  </Fragment>
                )
              })}
                </details>
              ))}
              {pestanaVista === 'color' && (
              <>
              <span className="ed-seccion">
                LUT
                {clipElegido.clip.lut && (
                  <button className="ed-seccion-quitar" title="Quitar el LUT de este clip" onClick={() => historial.aplicar(ponerLut(timeline, clipElegido.clip.id, undefined))}>
                    Quitar
                  </button>
                )}
              </span>
              {clipElegido.clip.lut ? (
                <>
                  <span className="ed-lut-nombre" title={clipElegido.clip.lut.archivo}>
                    {clipElegido.clip.lut.nombre}
                  </span>
                  <div className="tl-ajuste aj">
                    <span>
                      Intensidad
                      <ValorArrastrable
                        nombre="Intensidad del LUT"
                        valor={clipElegido.clip.lut.intensidad}
                        min={0}
                        max={1}
                        paso={0.01}
                        formato={(v) => `${Math.round(v * 100)} %`}
                        porDefecto={1}
                        onEmpezar={empezarAjuste}
                        onCambio={(v) => deslizar(ponerLut(timeline, clipElegido.clip.id, { ...clipElegido.clip.lut!, intensidad: v }))}
                      />
                    </span>
                  </div>
                  {timeline.clips.length > 1 && (
                    <button className="btn small ghost" onClick={() => historial.aplicar(ponerLut(timeline, null, clipElegido.clip.lut))} title="El mismo LUT y la misma intensidad en todos los clips">
                      Ponerlo en todos los clips
                    </button>
                  )}
                </>
              ) : (
                <p className="tl-dim">Un look de cine o el de tu cámara en formato .cube (el de Premiere y DaVinci).</p>
              )}
              {importarLut && (
                <button
                  className="btn small"
                  onClick={async () => {
                    const id = clipElegido.clip.id
                    const lut = await importarLut()
                    if (lut) historial.aplicar(ponerLut(timeline, id, lut))
                  }}
                >
                  {clipElegido.clip.lut ? 'Cambiar el LUT…' : 'Cargar un LUT (.cube)…'}
                </button>
              )}
              <span className="ed-seccion">
                Curvas
                {clipElegido.clip.curvas && (
                  <button className="ed-seccion-quitar" title="Quitar todas las curvas de este clip" onClick={() => historial.aplicar(CANALES_CURVA.reduce((tl, c) => cambiarCurva(tl, clipElegido.clip.id, c.id, undefined), timeline))}>
                    Quitar
                  </button>
                )}
              </span>
              <EditorCurvas
                curvas={clipElegido.clip.curvas}
                onEmpezar={empezarAjuste}
                onCambio={(canal, puntos) => deslizar(cambiarCurva(timeline, clipElegido.clip.id, canal, puntos))}
              />
              </>
              )}
              {pestanaVista === 'animacion' && (
              <select
                value=""
                title="Un movimiento de cámara para el clip; con capas con profundidad encima se ve en 3D"
                onChange={(e) => {
                  const toma = TOMAS_CAMARA.find((x) => x.id === e.target.value)
                  if (toma) historial.aplicar(ajustarClip(timeline, clipElegido.clip.id, toma.ajustes))
                }}
              >
                <option value="">Toma de cámara…</option>
                {TOMAS_CAMARA.map((x) => (
                  <option key={x.id} value={x.id} title={x.para}>
                    {x.nombre}
                  </option>
                ))}
              </select>
              )}
              {pestanaVista === 'color' && (
              <button
                className="btn small ghost"
                onClick={() => historial.aplicar(ajustarClip(timeline, clipElegido.clip.id, { saturacion: 0, contraste: 1.15 }))}
              >
                B/N
              </button>
              )}
              {pestanaVista === 'basico' && (
              <button
                className="btn small ghost"
                disabled={!clipElegido.clip.ajustes}
                onClick={() =>
                  historial.aplicar(ajustarClip(timeline, clipElegido.clip.id, { zoom: 1, brillo: 0, contraste: 1, saturacion: 1, cx: 0.5, cy: 0.5, acercar: 0, panx: 0, pany: 0, temblor: 0, campo: 0, foco: 0.5 }))
                }
              >
                Restablecer
              </button>
              )}
              {pestanaVista === 'animacion' && clipElegido.indice > 0 && (
                <details className="ed-grupo" open>
                  <summary className="ed-seccion">
                    Transición de entrada
                    {clipElegido.clip.fundido ? (
                      <button
                        className="ed-seccion-quitar"
                        title="Sin transición: corte seco"
                        onClick={(e) => {
                          e.preventDefault()
                          historial.aplicar(fundirClip(timeline, clipElegido.clip.id, 0))
                        }}
                      >
                        Quitar
                      </button>
                    ) : null}
                  </summary>
                  <div className="ed-transicion">
                    <span className="ed-transicion-muestra" onPointerEnter={() => setMuestraViva(clipElegido.clip.transicion ?? 'fundido')} onPointerLeave={() => setMuestraViva(null)}>
                      {clipElegido.clip.fundido ? <MuestraTransicion tipo={clipElegido.clip.transicion ?? 'fundido'} viva={muestraViva === (clipElegido.clip.transicion ?? 'fundido')} /> : <span className="ed-transicion-corte">Corte</span>}
                    </span>
                    <select
                      className="tl-transicion"
                      title="Cómo entra este clip sobre el anterior"
                      aria-label="Transición de entrada"
                      value={clipElegido.clip.fundido ? (clipElegido.clip.transicion ?? 'fundido') : 'corte'}
                      onChange={(e) => {
                        const v = e.target.value
                        historial.aplicar(
                          v === 'corte'
                            ? fundirClip(timeline, clipElegido.clip.id, 0)
                            : fundirClip(timeline, clipElegido.clip.id, clipElegido.clip.fundido ?? 0.45, v as TransicionClip)
                        )
                      }}
                    >
                      <option value="corte">Corte seco</option>
                      {GRUPOS_TRANSICION.map((g) => (
                        <optgroup key={g} label={g}>
                          {TRANSICIONES.filter((x) => x.grupo === g).map((x) => (
                            <option key={x.id} value={x.id} title={x.para}>
                              {x.nombre}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </div>
                  {clipElegido.clip.fundido ? (
                    <div className="tl-ajuste aj">
                      <span>
                        Duración
                        <ValorArrastrable
                          nombre="Duración de la transición"
                          valor={clipElegido.clip.fundido}
                          min={0.1}
                          max={Math.min(MAX_FUNDIDO, (clipElegido.fin - clipElegido.inicio) / 2)}
                          paso={cuadro}
                          formato={(v) => `${v.toFixed(2).replace('.', ',')} s`}
                          porDefecto={0.45}
                          onEmpezar={empezarAjuste}
                          onCambio={(v) => deslizar(fundirClip(timeline, clipElegido.clip.id, v))}
                        />
                      </span>
                    </div>
                  ) : null}
                  {clipElegido.clip.fundido && timeline.clips.length > 2 ? (
                    <button
                      className="btn small ghost"
                      title="La misma transición y la misma duración en todos los cortes"
                      onClick={() => historial.aplicar(fundirClip(timeline, null, clipElegido.clip.fundido!, clipElegido.clip.transicion ?? 'fundido'))}
                    >
                      Ponerla en todos los cortes
                    </button>
                  ) : null}
                </details>
              )}
            </div>
          </>
        ) : capaElegida ? (
          <>
            <Icon name="layers" size={14} />
            <b className="tl-musica-nombre">{capaElegida.grafico ? resumenGrafico(capaElegida.grafico) : nombreDe ? nombreDe(capaElegida.fuente) : 'Capa'}</b>
            {!capaElegida.persona && !capaElegida.roto && !capaElegida.esquinas && !capaElegida.sigue && (
              <EstilosCapa key={capaElegida.id} capa={capaElegida}
                bloqueada={!!(capaElegida.bloqueado || tl.pistas?.[esDebajo(capaElegida) ? 'debajo' : 'encima']?.bloqueada)}
                aplicar={plantilla => historial.aplicar(aplicarPlantillaCapa(timeline, capaElegida.id, plantilla, medidas))} />
            )}
            {onCambiarArchivo && capaReemplazable(capaElegida) && (
              <button className="btn small ghost" disabled={capaElegida.bloqueado || tl.pistas?.[esDebajo(capaElegida) ? 'debajo' : 'encima']?.bloqueada}
                onClick={() => onCambiarArchivo(capaElegida.id, 'capa')} title="Reemplazar el contenido de esta capa (Alt+R)">Reemplazar</button>
            )}
            {capaElegida.grafico && <p className="tl-dim">Doble clic en el monitor en pausa para corregir el texto de una tarjeta. Más controles en «Gráficos».</p>}
            <details className="ed-grupo ed-capa-grupo" open>
              <summary className="ed-seccion">Entrada, salida y mezcla</summary>
            <label className="ed-campo"><span>Entrada</span><select
              value={capaElegida.entrada ?? 'corte'}
              title="Cómo aparece"
              onChange={(e) => {
                const v = e.target.value
                historial.aplicar(cambiarCapa(timeline, capaElegida.id, { entrada: v === 'corte' ? undefined : (v as EntradaCapa) }, medidas))
              }}
            >
              <option value="pop">Entra con pop</option>
              {capaElegida.grafico && <option value="despliegue">Despliegue de puntos</option>}
              <option value="fundido">Entra fundiéndose</option>
              <option value="izquierda">Entra desde la izquierda</option>
              <option value="derecha">Entra desde la derecha</option>
              <option value="arriba">Baja desde arriba</option>
              <option value="abajo">Sube desde abajo</option>
              <option value="corte">Aparece de golpe</option>
            </select></label>
            {capaElegida.entrada && (
              <DuracionAnimacion
                nombre="Dura la entrada"
                valor={durEntradaCapa(capaElegida)}
                onCambio={(v) => deslizar(cambiarCapa(timeline, capaElegida.id, { durEntrada: v }, medidas))}
                empezar={empezarAjuste}
              />
            )}
            <label className="ed-campo"><span>Salida</span><select
              value={capaElegida.salida ?? 'corte'}
              title="Cómo se va al terminar"
              onChange={(e) => historial.aplicar(cambiarCapa(timeline, capaElegida.id, { salida: e.target.value === 'corte' ? undefined : (e.target.value as SalidaCapa) }, medidas))}
            >
              <option value="corte">Se va de golpe</option>
              <option value="fundido">Se funde</option>
              <option value="encoger">Se encoge</option>
              <option value="izquierda">Sale por la izquierda</option>
              <option value="derecha">Sale por la derecha</option>
              <option value="arriba">Sale por arriba</option>
              <option value="abajo">Sale por abajo</option>
            </select></label>
            {capaElegida.salida && (
              <DuracionAnimacion
                nombre="Dura la salida"
                valor={durSalidaCapa(capaElegida)}
                onCambio={(v) => deslizar(cambiarCapa(timeline, capaElegida.id, { durSalida: v }, medidas))}
                empezar={empezarAjuste}
              />
            )}
            <label className="ed-campo">
              <span>Mezcla</span>
              <select
                value={capaElegida.fusion ?? 'normal'}
                title="Cómo se mezcla con lo de debajo (pasa el mouse por cada opción para ver para qué sirve)"
                onChange={(e) => historial.aplicar(cambiarCapa(timeline, capaElegida.id, { fusion: e.target.value === 'normal' ? undefined : (e.target.value as ModoFusion) }, medidas))}
              >
                <option value="normal">Normal</option>
                {MODOS_FUSION.map((m) => (
                  <option key={m.id} value={m.id} title={`Para ${m.para}`}>
                    {m.nombre}
                  </option>
                ))}
              </select>
            </label>
            </details>
            {(seguirZona || !(capaElegida.persona || capaElegida.borrado || capaElegida.cielo || capaElegida.roto)) && (
            <details className="ed-grupo ed-capa-grupo" open={Boolean(capaElegida.sigue || capaElegida.esquinas || capaSiguiendo === capaElegida.id || capaPegando === capaElegida.id)}>
              <summary className="ed-seccion">Seguimiento y perspectiva</summary>
            {seguirZona && (
              <div className="ed-seguir">
                <span className="ed-seccion">Seguir algo del video</span>
                {capaElegida.sigue ? (
                  <>
                    <p className="tl-dim">La capa sigue lo que tenía debajo. Para que vaya más arriba o más abajo, arrástrala en el monitor.</p>
                    <button className="btn small ghost" onClick={() => historial.aplicar(cambiarCapa(timeline, capaElegida.id, { sigue: undefined }, medidas))}>
                      Dejar de seguir
                    </button>
                  </>
                ) : (
                  <p className="tl-dim">Pon el cabezal donde se ve bien lo que quieres seguir, coloca la capa encima y toca el botón: irá pegada a eso aunque se mueva.</p>
                )}
                <button
                  className="btn small"
                  disabled={capaSiguiendo !== null}
                  onClick={async () => {
                    const c = capaElegida
                    const bajo = ubicar(timeline, Math.min(c.inicio + c.duracion, Math.max(c.inicio, tiempo)))
                    if (!bajo || !esVideo(bajo.clip.fuente)) {
                      setAvisoCapa('Debajo de la capa, en el cabezal, tiene que haber un clip de video.')
                      return
                    }
                    const dt = Math.min(c.duracion, Math.max(0, tiempo - c.inicio))
                    const donde = estadoCapa({ ...c, sigue: undefined }, dt, false)
                    setCapaSiguiendo(c.id)
                    setAvisoCapa('')
                    try {
                      const r = await seguirZona(bajo.clip.fuente, {
                        desde: bajo.clip.entrada,
                        hasta: bajo.clip.salida,
                        en: bajo.tFuente,
                        x: Math.min(0.95, Math.max(0.05, donde.x)),
                        y: Math.min(0.95, Math.max(0.05, donde.y)),
                        ancho: 0.12,
                        alto: 0.12
                      })
                      const nueva = seguirConCapa(timeline, c.id, r.recorrido, { entrada: bajo.clip.entrada, inicio: bajo.inicio, velocidad: bajo.clip.velocidad }, dt, medidas)
                      if (nueva === timeline) setAvisoCapa('No encontré qué seguir en el tramo de la capa.')
                      else {
                        historial.aplicar(nueva)
                        setAvisoCapa(r.perdido > 0.2 ? `Lo perdí en el ${Math.round(r.perdido * 100)} % del clip: ahí se queda quieta. Revísala.` : 'Listo: la capa sigue lo que tenía debajo.')
                      }
                    } catch (error) {
                      setAvisoCapa(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
                    } finally {
                      setCapaSiguiendo(null)
                    }
                  }}
                >
                  {capaSiguiendo === capaElegida.id ? 'Siguiendo…' : capaElegida.sigue ? 'Seguir de nuevo' : 'Seguir lo que tiene debajo'}
                </button>
                {avisoCapa && capaSiguiendo === null && <span className="tl-dim">{avisoCapa}</span>}
              </div>
            )}
            {!(capaElegida.persona || capaElegida.borrado || capaElegida.cielo || capaElegida.roto) && (
            <div className="ed-seguir">
              <span className="ed-seccion">Pegar a una superficie</span>
              {capaElegida.esquinas ? (
                <p className="tl-dim">
                  {capaElegida.esquinas.puntos.length > 1
                    ? 'Va pegada a la superficie y la sigue. Si en algún momento se corre, pon el cabezal ahí, arrastra sus esquinas en el monitor y sigue de nuevo desde ahí.'
                    : 'Arrastra sus cuatro esquinas en el monitor hasta las de la pared, el cartel o la pantalla (desde adentro se mueven las cuatro). Si la cámara se mueve, toca «Seguir la superficie».'}
                </p>
              ) : (
                <p className="tl-dim">Para ponerla sobre una pared, un cartel o una pantalla, en perspectiva, como si estuviera ahí.</p>
              )}
              {capaElegida.esquinas ? (
                <>
                  {pegarSuperficie && (
                    <button
                      className="btn small"
                      disabled={capaPegando !== null || capaElegida.bloqueado}
                      onClick={async () => {
                        const c = capaElegida
                        const q = pedidoSuperficie(timeline, c, tiempo)
                        if (!q || !esVideo(q.clip.fuente)) {
                          setAvisoPegar({ id: c.id, texto: 'Debajo de la capa, en el cabezal, tiene que haber un clip de video.' })
                          return
                        }
                        setCapaPegando(c.id)
                        setAvisoPegar(null)
                        try {
                          const r = await pegarSuperficie(q.clip.fuente, { desde: q.desde, hasta: q.hasta, en: q.en, esquinas: q.esquinas })
                          const nueva = pegarConEsquinas(timeline, c.id, r.recorrido, { entrada: q.clip.entrada, inicio: q.inicio, velocidad: q.clip.velocidad }, medidas)
                          if (nueva === timeline) setAvisoPegar({ id: c.id, texto: 'No encontré la superficie en el tramo de la capa.' })
                          else {
                            historial.aplicar(nueva)
                            setAvisoPegar({
                              id: c.id,
                              texto: r.perdido > 0.2 ? `La perdí en el ${Math.round(r.perdido * 100)} % del tramo: ahí se queda quieta. Revísala.` : 'Listo: va pegada a la superficie y la sigue.'
                            })
                          }
                        } catch (error) {
                          setAvisoPegar({ id: c.id, texto: error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error) })
                        } finally {
                          setCapaPegando(null)
                        }
                      }}
                    >
                      {capaPegando === capaElegida.id ? 'Siguiendo la superficie…' : capaElegida.esquinas.puntos.length > 1 ? 'Seguir de nuevo desde aquí' : 'Seguir la superficie'}
                    </button>
                  )}
                  <button
                    className="btn small ghost"
                    disabled={capaPegando !== null || capaElegida.bloqueado}
                    onClick={() => historial.aplicar(cambiarCapa(timeline, capaElegida.id, { esquinas: undefined }, medidas))}
                  >
                    Quitar la perspectiva
                  </button>
                  {(() => {
                    // Que se vea real: cómo se mezcla con la pared y si las personas pasan por delante.
                    const c = capaElegida
                    const bajo = pedidoSuperficie(timeline, c, tiempo)?.clip
                    const conPersona = bajo ? (timeline.capas ?? []).some((x) => x.persona?.clip === bajo.id) : false
                    const pista = pistaDeCapa(c)
                    return (
                      <>
                        <span className="tl-dim">Que se vea real:</span>
                        <div className="chips">
                          {(
                            [
                              [undefined, 'Encima', 'Tal cual, tapando la superficie'],
                              ['multiplicar', 'Pintada', 'Se ven las sombras y la textura de la pared (va mejor en paredes claras)'],
                              ['superponer', 'Con la textura', 'Se funde con la superficie y su luz (paredes oscuras o con mucho dibujo)']
                            ] as const
                          ).map(([fusion, nombre, para]) => (
                            <button
                              key={nombre}
                              className={`chip ${(c.fusion ?? undefined) === fusion ? 'is-active' : ''}`}
                              title={para}
                              disabled={c.bloqueado}
                              onClick={() => historial.aplicar(cambiarCapa(timeline, c.id, { fusion }, medidas))}
                            >
                              {nombre}
                            </button>
                          ))}
                        </div>
                        {bajo && conPersona && pista >= 3 && (
                          <button className="btn small ghost" disabled={c.bloqueado} onClick={() => historial.aplicar(cambiarCapa(timeline, c.id, { pista: 2 }, medidas))}>
                            Pasar detrás de la persona
                          </button>
                        )}
                        {bajo && conPersona && pista < 3 && pista > 0 && <span className="tl-dim">Si alguien pasa por delante, la tapa: va detrás de la persona del clip.</span>}
                        {bajo && !conPersona && onSepararPersona && esVideo(bajo.fuente) && (
                          <button
                            className="btn small ghost"
                            disabled={Boolean(separandoPersona) || c.bloqueado}
                            title="Separa a la persona del clip de debajo y la capa queda detrás de ella: si alguien pasa por delante, la tapa."
                            onClick={() => {
                              if (pista >= 3) historial.aplicar(cambiarCapa(timeline, c.id, { pista: 2 }, medidas))
                              onSepararPersona(bajo.id)
                            }}
                          >
                            {separandoPersona?.clip === bajo.id ? `Separando a la persona… ${Math.round(separandoPersona.pct * 100)} %` : 'Que la tapen las personas que pasan'}
                          </button>
                        )}
                      </>
                    )
                  })()}
                </>
              ) : (
                <button
                  className="btn small"
                  disabled={capaElegida.bloqueado}
                  onClick={() => {
                    const c = capaElegida
                    const dt = Math.min(c.duracion, Math.max(0, tiempo - c.inicio))
                    const m = medios?.find((x) => x.id === c.fuente)
                    const aspectoMedio = m?.ancho && m.alto ? m.alto / m.ancho : 1
                    const aspectoCuadro = portadaDe?.ancho && portadaDe.alto ? portadaDe.ancho / portadaDe.alto : 16 / 9
                    const esquinas = esquinasIniciales(estadoCapa({ ...c, sigue: undefined }, dt, false), aspectoMedio, aspectoCuadro)
                    historial.aplicar(cambiarCapa(timeline, c.id, { esquinas: { puntos: [{ f: 0, c: esquinas }] }, sigue: undefined }, medidas))
                  }}
                >
                  Pegar a una superficie
                </button>
              )}
              {avisoPegar?.id === capaElegida.id && capaPegando === null && <span className="tl-dim">{avisoPegar.texto}</span>}
            </div>
            )}
            </details>
            )}
            <details className="ed-grupo ed-capa-grupo" open>
              <summary className="ed-seccion">Transformación y animación</summary>
            <label className="ed-campo"><span>Movimiento</span><select
              value={capaElegida.fin ? (MOVIMIENTOS_CAPA.find((m) => sinCambios(m.fin(capaElegida), capaElegida.fin!))?.id ?? 'propio') : 'quieta'}
              title="Cómo se mueve mientras está (paralaje, cruzar, subir…). Para afinar, arrastra en el monitor su silueta punteada: es dónde termina."
              onChange={(e) => {
                const v = e.target.value
                const m = MOVIMIENTOS_CAPA.find((x) => x.id === v)
                if (v === 'propio') return
                historial.aplicar(cambiarCapa(timeline, capaElegida.id, { fin: m ? m.fin(capaElegida) : undefined }, medidas))
              }}
            >
              <option value="quieta">Quieta</option>
              {MOVIMIENTOS_CAPA.map((m) => (
                <option key={m.id} value={m.id} title={m.para}>
                  {m.nombre}
                </option>
              ))}
              {capaElegida.fin && <option value="propio">Recorrido propio</option>}
            </select></label>
            <span className="ed-seccion">Fotogramas clave</span>
            <p className="tl-dim">
              Toca ◆ para animar ese ajuste: pon el cabezal en otro momento de la capa, cámbialo (aquí o arrastrándola en el monitor) y se mueve solo.
            </p>
            {(
              [
                ['ancho', 'Tamaño', 0.005, 2, 0.001, (v: number) => `${Math.round(v * 1000) / 10} %`],
                ['x', 'Sitio ↔', capaElegida.claves?.x ? -0.5 : 0, capaElegida.claves?.x ? 1.5 : 1, 0.001, porcentajeFino],
                ['y', 'Sitio ↕', capaElegida.claves?.y ? -0.5 : 0, capaElegida.claves?.y ? 1.5 : 1, 0.001, porcentajeFino],
                ['opacidad', 'Opacidad', 0, 1, 0.01, (v: number) => `${Math.round(v * 100)} %`],
                ['desenfoque', 'Desenfoque', 0, 1, 0.01, (v: number) => (v > 0.005 ? `${Math.round(v * 100)} %` : 'no')]
              ] as const
            ).map(([clave, nombre, min, max, paso, formato]) => {
              const dt = Math.min(capaElegida.duracion, Math.max(0, tiempo - capaElegida.inicio))
              const lista = capaElegida.claves?.[clave] ?? []
              const valor = estadoCapa(capaElegida, dt, false)[clave === 'opacidad' ? 'opacidad' : clave]
              return (
                <Fragment key={clave}>
                <div className={`tl-ajuste aj en-linea ${lista.length ? 'con-claves' : ''}`}>
                  <span>
                    <span className="tl-ajuste-nombre">
                      {nombre}
                      {romboCapa({ clave, nombre, dt, valor })}
                    </span>
                    <ValorArrastrable
                      nombre={nombre}
                      valor={valor}
                      min={min}
                      max={max}
                      paso={paso}
                      formato={formato}
                      porDefecto={lista.length ? undefined : clave === 'opacidad' ? 1 : clave === 'desenfoque' ? 0 : undefined}
                      desactivado={capaFija}
                      onEmpezar={empezarAjuste}
                      onCambio={(v) =>
                        deslizar(
                          lista.length || clave === 'opacidad'
                            ? ponerClaveCapa(timeline, capaElegida.id, clave, dt, v, medidas)
                            : cambiarCapa(timeline, capaElegida.id, { [clave]: v }, medidas)
                        )
                      }
                    />
                  </span>
                </div>
                {lista.length > 0 && (
                  <CarrilClaves
                    cuadro={cuadro}
                    claves={lista}
                    desde={0}
                    hasta={capaElegida.duracion}
                    cabezal={dt}
                    nombre={nombre}
                    bloqueado={capaFija}
                    onIr={(f) => onBuscar(capaElegida.inicio + f)}
                    onEmpezar={empezarAjuste}
                    onMover={(de, a) => historial.aplicar(moverClaveCapa(timeline, capaElegida.id, clave, de, a, medidas))}
                    onQuitar={(f) => historial.aplicar(quitarClaveCapa(timeline, capaElegida.id, clave, f, medidas))}
                  />
                )}
                </Fragment>
              )
            })}
            {capaElegida.claves?.giro?.length ? (
              <>
              <div className="tl-ajuste aj en-linea con-claves">
                <span>
                  <span className="tl-ajuste-nombre">
                    Giro
                    {romboCapa({ clave: 'giro', nombre: 'Giro', dt: Math.min(capaElegida.duracion, Math.max(0, tiempo - capaElegida.inicio)), valor: estadoCapa(capaElegida, Math.max(0, tiempo - capaElegida.inicio), false).giro })}
                  </span>
                  <ValorArrastrable
                    nombre="Giro"
                    desactivado={capaFija}
                    valor={estadoCapa(capaElegida, Math.max(0, tiempo - capaElegida.inicio), false).giro}
                    min={-180}
                    max={180}
                    paso={1}
                    formato={(v) => `${Math.round(v)}°`}
                    porDefecto={0}
                    onEmpezar={empezarAjuste}
                    onCambio={(v) => deslizar(ponerClaveCapa(timeline, capaElegida.id, 'giro', Math.min(capaElegida.duracion, Math.max(0, tiempo - capaElegida.inicio)), v, medidas))}
                  />
                </span>
              </div>
              <CarrilClaves
                cuadro={cuadro}
                claves={capaElegida.claves.giro}
                desde={0}
                hasta={capaElegida.duracion}
                cabezal={Math.min(capaElegida.duracion, Math.max(0, tiempo - capaElegida.inicio))}
                nombre="Giro"
                bloqueado={capaFija}
                onIr={(f) => onBuscar(capaElegida.inicio + f)}
                onEmpezar={empezarAjuste}
                onMover={(de, a) => historial.aplicar(moverClaveCapa(timeline, capaElegida.id, 'giro', de, a, medidas))}
                onQuitar={(f) => historial.aplicar(quitarClaveCapa(timeline, capaElegida.id, 'giro', f, medidas))}
              />
              </>
            ) : null}
            {!capaElegida.claves?.giro && (
              [
                ['giro', capaElegida.fin ? 'Giro al empezar' : 'Giro', capaElegida.giro ?? 0],
                ...(capaElegida.fin ? ([['giroFin', 'Giro al terminar', capaElegida.fin.giro]] as const) : [])
              ] as const
            ).map(([clave, nombre, valor]) => (
              <div key={clave} className="tl-ajuste aj en-linea">
                <span>
                  <span className="tl-ajuste-nombre">
                    {nombre}
                    {clave === 'giro' && romboCapa({ clave: 'giro', nombre: 'Giro', dt: Math.min(capaElegida.duracion, Math.max(0, tiempo - capaElegida.inicio)), valor })}
                  </span>
                  <ValorArrastrable
                    nombre={nombre}
                    valor={valor}
                    min={-180}
                    max={180}
                    paso={1}
                    formato={(v) => `${Math.round(v)}°`}
                    porDefecto={0}
                    onEmpezar={empezarAjuste}
                    onCambio={(g) =>
                      deslizar(
                        cambiarCapa(timeline, capaElegida.id, clave === 'giro' ? { giro: g } : { fin: { ...capaElegida.fin!, giro: g } }, medidas)
                      )
                    }
                  />
                </span>
              </div>
            ))}
            {!(capaElegida.redondeo || capaElegida.borde || capaElegida.sombraCapa) && (
              <>
                {(
                  [
                    ['x', 'Ancla ←→'],
                    ['y', 'Ancla ↑↓']
                  ] as const
                ).map(([eje, nombre]) => (
                  <div key={eje} className="tl-ajuste aj en-linea" title="El punto de la capa desde el que gira y crece (un brazo, desde el hombro). 50 % es el centro.">
                    <span>
                      <span className="tl-ajuste-nombre">{nombre}</span>
                      <ValorArrastrable
                        nombre={nombre}
                        valor={Math.round((capaElegida.ancla?.[eje] ?? 0.5) * 100)}
                        min={0}
                        max={100}
                        paso={1}
                        formato={(v) => `${Math.round(v)} %`}
                        porDefecto={50}
                        onEmpezar={empezarAjuste}
                        onCambio={(v) =>
                          deslizar(cambiarCapa(timeline, capaElegida.id, { ancla: { x: capaElegida.ancla?.x ?? 0.5, y: capaElegida.ancla?.y ?? 0.5, [eje]: v / 100 } }, medidas))
                        }
                      />
                    </span>
                  </div>
                ))}
              </>
            )}
            <div className="ed-opciones" role="group" aria-label="Voltear y recortar">
              <button className="chip" onClick={() => historial.aplicar(cambiarCapa(timeline, capaElegida.id, { x: 0.5, y: 0.5 }, medidas))}>
                Centrar
              </button>
              <button
                className={`chip ${capaElegida.voltearH ? 'is-on' : ''}`}
                aria-pressed={capaElegida.voltearH === true}
                title="Voltear de izquierda a derecha (espejo)"
                onClick={() => historial.aplicar(cambiarCapa(timeline, capaElegida.id, { voltearH: !capaElegida.voltearH }, medidas))}
              >
                Voltear ↔
              </button>
              <button
                className={`chip ${capaElegida.voltearV ? 'is-on' : ''}`}
                aria-pressed={capaElegida.voltearV === true}
                title="Voltear de arriba abajo"
                onClick={() => historial.aplicar(cambiarCapa(timeline, capaElegida.id, { voltearV: !capaElegida.voltearV }, medidas))}
              >
                Voltear ↕
              </button>
              {capaElegida.recorte && (
                <button className="chip" title="Vuelve a verse entera" onClick={() => historial.aplicar(cambiarCapa(timeline, capaElegida.id, { recorte: undefined }, medidas))}>
                  Quitar el recorte
                </button>
              )}
            </div>
            </details>
            <details className="ed-grupo ed-capa-grupo" open={Boolean(capaElegida.redondeo || capaElegida.borde || capaElegida.sombraCapa)}>
              <summary className="ed-seccion">Esquinas, borde y sombra</summary>
            <div className="tl-ajuste aj en-linea" title="0: rectas · 1: redonda del todo (un círculo o una píldora)">
              <span>
                Esquinas
                <ValorArrastrable
                  nombre="Esquinas"
                  valor={capaElegida.redondeo ?? 0}
                  min={0}
                  max={1}
                  paso={0.01}
                  formato={(v) => (v ? `${Math.round(v * 100)} %` : 'rectas')}
                  porDefecto={0}
                  onEmpezar={empezarAjuste}
                  onCambio={(v) => deslizar(cambiarCapa(timeline, capaElegida.id, { redondeo: v }, medidas))}
                />
              </span>
            </div>
            <div className="ed-fila-color">
              <div className="tl-ajuste aj en-linea" title="Un borde por dentro de lo que se ve">
                <span>
                  Borde
                  <ValorArrastrable
                    nombre="Borde"
                    valor={capaElegida.borde ?? 0}
                    min={0}
                    max={LIMITE_BORDE_CAPA}
                    paso={0.002}
                    formato={(v) => (v ? `${Math.round(v * 1000) / 10} %` : 'no')}
                    porDefecto={0}
                    onEmpezar={empezarAjuste}
                    onCambio={(v) => deslizar(cambiarCapa(timeline, capaElegida.id, { borde: v }, medidas))}
                  />
                </span>
              </div>
              <input
                type="color"
                className="tl-color"
                title="Color del borde"
                value={capaElegida.colorBorde ?? '#ffffff'}
                onPointerDown={empezarAjuste}
                onChange={(e) => deslizar(cambiarCapa(timeline, capaElegida.id, { colorBorde: e.target.value, ...(capaElegida.borde ? {} : { borde: 0.02 }) }, medidas))}
              />
            </div>
            <div className="ed-fila-color">
              <div className="tl-ajuste aj en-linea" title="Una sombra debajo, abajo a la derecha">
                <span>
                  Sombra
                  <ValorArrastrable
                    nombre="Sombra"
                    valor={capaElegida.sombraCapa ?? 0}
                    min={0}
                    max={1}
                    paso={0.01}
                    formato={(v) => (v ? `${Math.round(v * 100)} %` : 'no')}
                    porDefecto={0}
                    onEmpezar={empezarAjuste}
                    onCambio={(v) => deslizar(cambiarCapa(timeline, capaElegida.id, { sombraCapa: v }, medidas))}
                  />
                </span>
              </div>
              <input
                type="color"
                className="tl-color"
                title="Color de la sombra"
                value={capaElegida.colorSombraCapa ?? '#000000'}
                onPointerDown={empezarAjuste}
                onChange={(e) => deslizar(cambiarCapa(timeline, capaElegida.id, { colorSombraCapa: e.target.value, ...(capaElegida.sombraCapa ? {} : { sombraCapa: 0.5 }) }, medidas))}
              />
            </div>
            </details>
            <details className="ed-grupo ed-capa-grupo" open>
              <summary className="ed-seccion">Alineación y orden</summary>
            <PanelAlinear
              onAlinear={(como) => {
                const caja = cajaDePieza({ tipo: 'capa', id: capaElegida.id })
                if (caja) historial.aplicar(moverPiezas(timeline, alinearPiezas([{ pieza: { tipo: 'capa', id: capaElegida.id }, caja }], como), tiempo, medidas))
              }}
            />
            {buscarCaras && (
              <SinTaparCara
                pieza={{ tipo: 'capa', id: capaElegida.id }}
                bloqueado={capaElegida.bloqueado}
                enMovimiento={capaSeMueve(capaElegida)}
                version={timeline}
                desde={capaElegida.inicio}
                hasta={capaElegida.inicio + capaElegida.duracion}
                buscar={(d, h) => buscarCaras(timeline, d, h)}
                onMover={(dx, dy) => historial.aplicar(moverPiezas(timeline, [{ tipo: 'capa', id: capaElegida.id, dx, dy }], tiempo, medidas))}
              />
            )}
            <PanelOrden
              tipo="capa"
              x={capaElegida}
              hayEstilo={hayEstilo === 'capa'}
              onOrden={(como) => historial.aplicar(ordenarCapa(timeline, capaElegida.id, como, medidas))}
              onAlternar={(campo) => alternarEn('capa', capaElegida.id, campo)}
              onDuplicar={accionDuplicar}
              onCopiarEstilo={copiarEstilo}
              onPegarEstilo={pegarEstilo}
            />
            <span className="tl-dim">En el monitor, arrastra las esquinas para cambiar el tamaño, el tirador redondo para girar y los lados para recortar.</span>
            </details>
            <details className="ed-grupo ed-capa-grupo" open={Boolean(capaElegida.profundidad || capaElegida.animada || capaElegida.bucle)}>
              <summary className="ed-seccion">Profundidad y bucles</summary>
            <div
              className="tl-ajuste aj en-linea"
              title="Escena 2.5D: la capa sigue a la cámara del clip de debajo (zoom, acercar y paneo). Lejos se mueve con el fondo; cerca, mucho más: así se nota la distancia."
            >
              <span>
                Profundidad
                <ValorArrastrable
                  nombre="Profundidad"
                  valor={capaElegida.profundidad ?? -0.05}
                  min={-0.05}
                  max={1}
                  paso={0.05}
                  formato={(v) => (v < 0 ? 'fija' : v < 0.2 ? 'lejos' : v < 0.6 ? 'media' : 'cerca')}
                  porDefecto={-0.05}
                  onEmpezar={empezarAjuste}
                  onCambio={(v) => deslizar(cambiarCapa(timeline, capaElegida.id, { profundidad: v < 0 ? undefined : v }, medidas))}
                />
              </span>
            </div>
            {onAnimarCapa && (capaElegida.animada || capaElegida.bucle || medios?.find((m) => m.id === capaElegida.fuente)?.tipo === 'imagen') && (
              <label className="ed-campo"><span>Animación</span><select
                value={capaElegida.bucle?.tipo ?? capaElegida.animada?.tipo ?? 'quieta'}
                disabled={quitandoFondo}
                title="Flota, se balancea o late: en vivo, sobre la misma imagen (se cambia al instante). Las demás deforman la imagen como en After Effects y hacen un video (sin gastar créditos): mejor con la imagen ya sin fondo"
                onChange={(e) => onAnimarCapa(capaElegida.id, e.target.value === 'quieta' ? null : (e.target.value as TipoAnimar | BucleCapa))}
              >
                <option value="quieta">Imagen quieta</option>
                <optgroup label="En vivo (editable)">
                  {BUCLES_CAPA.map((a) => (
                    <option key={a.id} value={a.id} title={`Para ${a.para}`}>
                      {a.nombre}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Deforma la imagen (hace un video)">
                  {ANIMAR_CAPA.filter((a) => !BUCLES_CAPA.some((b) => b.id === a.id)).map((a) => (
                    <option key={a.id} value={a.id} title={`Para ${a.para}`}>
                      {a.nombre}
                    </option>
                  ))}
                </optgroup>
              </select></label>
            )}
            {capaElegida.bucle && (
              <div className="tl-ajuste aj en-linea" title="Cuánto se mueve el bucle: 50 % es natural.">
                <span>
                  Fuerza del movimiento
                  <ValorArrastrable
                    nombre="Fuerza del movimiento"
                    valor={capaElegida.bucle.fuerza ?? FUERZA_BUCLE}
                    min={0}
                    max={1.5}
                    paso={0.05}
                    formato={(v) => `${Math.round(v * 100)} %`}
                    porDefecto={FUERZA_BUCLE}
                    onEmpezar={empezarAjuste}
                    onCambio={(v) => deslizar(cambiarCapa(timeline, capaElegida.id, { bucle: { ...capaElegida.bucle!, fuerza: v } }, medidas))}
                  />
                </span>
              </div>
            )}
            </details>
            {/* Chroma key: se elige el color con el gotero en el monitor. */}
            {onGotero && medios?.find((m) => m.id === capaElegida.fuente) && (
              <>
                <span className="ed-seccion">Chroma key</span>
                <div className="ed-fila-color">
                  <button
                    className={`btn small ${gotero === capaElegida.id ? '' : 'ghost'}`}
                    disabled={capaElegida.bloqueado}
                    onClick={() => onGotero(gotero === capaElegida.id ? null : capaElegida.id)}
                    title="Elige con el gotero el color que se quita (el verde de la pantalla) haciendo clic sobre él en el monitor. Se quita al instante y sale igual en el MP4."
                  >
                    {gotero === capaElegida.id ? 'Haz clic en el color en el monitor…' : capaElegida.croma ? 'Elegir otro color' : 'Gotero: quitar un color'}
                  </button>
                  <input
                    type="color"
                    className="tl-color"
                    title="El color que se quita (también se puede elegir a mano)"
                    disabled={capaElegida.bloqueado}
                    value={capaElegida.croma?.color ?? '#00ff00'}
                    onPointerDown={empezarAjuste}
                    onChange={(e) => deslizar(cambiarCapa(timeline, capaElegida.id, { croma: { ...CROMA_INICIAL, ...capaElegida.croma, color: e.target.value } }, medidas))}
                  />
                  {!capaElegida.croma && (
                    <button
                      className="btn small ghost"
                      disabled={capaElegida.bloqueado}
                      onClick={() => historial.aplicar(cambiarCapa(timeline, capaElegida.id, { croma: { ...CROMA_INICIAL, color: '#00ff00' } }, medidas))}
                      title="Quita el verde puro de una pantalla verde, sin elegir el color"
                    >
                      Quitar el verde
                    </button>
                  )}
                  {capaElegida.croma && (
                    <>
                      <button className="btn small ghost" disabled={capaElegida.bloqueado} onClick={() => {
                          historial.aplicar(cambiarCapa(timeline, capaElegida.id, { croma: undefined }, medidas))
                          if (gotero === capaElegida.id) onGotero(null)
                        }} title="Vuelve a verse todo, el color incluido">
                        Quitar el chroma
                      </button>
                    </>
                  )}
                </div>
                {capaElegida.croma &&
                  (
                    [
                      ['tolerancia', 'Tolerancia', 'Cuánto color parecido al elegido se quita: más sube, más verde (y sombras) desaparecen'],
                      ['suavizado', 'Suavizado', 'Qué tan suave es el borde: 0 corte seco, más sube, más transparencia gradual'],
                      ['derrame', 'Quitar derrame', 'Quita el tinte verde que se queda en los bordes y el pelo']
                    ] as const
                  ).map(([campo, nombre, ayuda]) => (
                    <div key={campo} className="tl-ajuste aj en-linea" title={ayuda}>
                      <span>
                        {nombre}
                        <ValorArrastrable
                          nombre={nombre}
                          valor={capaElegida.croma![campo]}
                          min={0}
                          max={1}
                          paso={0.01}
                          formato={(v) => `${Math.round(v * 100)} %`}
                          porDefecto={CROMA_INICIAL[campo]}
                          desactivado={capaElegida.bloqueado}
                          onEmpezar={empezarAjuste}
                          onCambio={(v) => deslizar(cambiarCapa(timeline, capaElegida.id, { croma: { ...capaElegida.croma!, [campo]: v } }, medidas))}
                        />
                      </span>
                    </div>
                  ))}
              </>
            )}
            {onQuitarFondo && medios?.find((m) => m.id === capaElegida.fuente) && (
              <button
                className="btn small ghost"
                disabled={quitandoFondo}
                onClick={() => onQuitarFondo(capaElegida.id)}
                title={
                  medios?.find((m) => m.id === capaElegida.fuente)?.tipo === 'video'
                    ? 'Quita el fondo verde de este video y guarda el resultado ya recortado, sobre lo de abajo. Tarda lo que dura el video: para algo al instante usa el gotero de Chroma key.'
                    : 'Deja solo a la persona o al objeto. Un fondo liso sale al momento; con cualquier otra foto usa un modelo (la primera vez se baja: 178 MB).'
                }
              >
                {quitandoFondo ? 'Quitando el fondo…' : medios?.find((m) => m.id === capaElegida.fuente)?.tipo === 'video' ? 'Quitar fondo verde' : 'Quitar fondo'}
              </button>
            )}
            <span className="tl-dim">
              {tc(capaElegida.inicio)} · {capaElegida.duracion.toFixed(1)} s ·{' '}
              {capaElegida.fin ? 'en pausa, la silueta punteada es dónde termina: arrástrala' : 'arrástrala en el monitor'}
            </span>
            <span className="tl-flex" />
            <button className="btn small ghost" onClick={accionBorrar}>
              <Icon name="trash" size={14} /> Quitar
            </button>
          </>
        ) : ajusteElegido ? (
          <>
            <b>Capa de color</b>
            <span className="tl-dim">
              {tc(ajusteElegido.inicio)} · {ajusteElegido.duracion.toFixed(1)} s · vale para el video y las capas de abajo, no para los textos
            </span>
            <div className="ed-opciones">
              {(
                [
                  ['Blanco y negro', { saturacion: 0, contraste: 1.1 }],
                  ['Cálido', { temperatura: 0.5, saturacion: 1.1 }],
                  ['Frío', { temperatura: -0.5 }],
                  ['Oscurecer', { exposicion: -1 }],
                  ['Desenfocar', { desenfoque: 0.5 }],
                  ['Nada', {}]
                ] as const
              ).map(([nombre, aj]) => (
                <button key={nombre} className="chip" onClick={() => historial.aplicar(cambiarAjusteCapa(timeline, ajusteElegido.id, { ajustes: { ...aj } }))}>
                  {nombre}
                </button>
              ))}
            </div>
            <div className="tl-ajustes">
              {AJUSTES_DE_CAPA.map((k: AjusteDeCapa) => {
                const [min, max, neutro] = LIMITES_AJUSTES[k]
                const v = ajusteElegido.ajustes[k] ?? neutro
                const nombres: Record<AjusteDeCapa, string> = {
                  exposicion: 'Exposición',
                  contraste: 'Contraste',
                  altas: 'Altas luces',
                  sombras: 'Sombras',
                  blancos: 'Blancos',
                  negros: 'Negros',
                  saturacion: 'Saturación',
                  temperatura: 'Temperatura',
                  tinte: 'Tinte',
                  brillo: 'Brillo',
                  desenfoque: 'Desenfoque'
                }
                return (
                  <div key={k} className="tl-ajuste aj">
                    <span>
                      {nombres[k]}
                      <ValorArrastrable
                        nombre={nombres[k]}
                        valor={v}
                        min={min}
                        max={max}
                        paso={0.01}
                        formato={(x) => String(Math.round(x * 100) / 100)}
                        porDefecto={neutro}
                        onEmpezar={empezarAjuste}
                        onCambio={(x) => deslizar(cambiarAjusteCapa(timeline, ajusteElegido.id, { ajustes: { ...ajusteElegido.ajustes, [k]: x } }))}
                      />
                    </span>
                  </div>
                )
              })}
            </div>
            <span className="tl-flex" />
            <button className="btn small ghost" onClick={accionBorrar}>
              <Icon name="trash" size={14} /> Quitar
            </button>
          </>
        ) : sonidoElegido ? (
          <>
            <Icon name="sparkles" size={14} />
            <b className="tl-musica-nombre">{sonidoElegido.nombre}</b>
            <div className="tl-ajustes">
              <div className="tl-ajuste aj">
              <span>
                Volumen
                <ValorArrastrable
                  nombre="Volumen"
                  valor={sonidoElegido.volumen ?? VOLUMEN_SONIDO}
                  min={0}
                  max={1.5}
                  paso={0.01}
                  formato={(v) => `${Math.round(v * 100)} %`}
                  porDefecto={VOLUMEN_SONIDO}
                  onEmpezar={empezarAjuste}
                  onCambio={(v) => deslizar(cambiarSonido(timeline, sonidoElegido.id, { volumen: v }))}
                />
              </span>
              </div>
              {(['entra', 'sale'] as const).map((k) => (
                <div className="tl-ajuste aj" key={k}>
                <span>
                  {k === 'entra' ? 'Entra fundiéndose' : 'Sale fundiéndose'}
                  <ValorArrastrable
                    nombre={k === 'entra' ? 'Entra fundiéndose' : 'Sale fundiéndose'}
                    valor={sonidoElegido[k] ?? 0}
                    min={0}
                    max={Math.min(MAX_FUNDIDO_SONIDO, sonidoElegido.duracion)}
                    paso={0.05}
                    formato={(v) => (v ? `${v.toFixed(1)} s` : 'no')}
                    porDefecto={0}
                    onEmpezar={empezarAjuste}
                    onCambio={(v) => deslizar(cambiarSonido(timeline, sonidoElegido.id, { [k]: v }))}
                  />
                </span>
                </div>
              ))}
            </div>
            <span className="tl-dim">
              {tc(sonidoElegido.inicio)} · {sonidoElegido.duracion.toFixed(1)} s
            </span>
            <span className="tl-flex" />
            <button className="btn small ghost" onClick={accionBorrar}>
              <Icon name="trash" size={14} /> Quitar
            </button>
          </>
        ) : musicaElegida ? (
          <>
            <Icon name="music" size={14} />
            <b className="tl-musica-nombre">{musicaElegida.nombre}</b>
            <div className="tl-ajuste aj en-linea">
              <span>
                Volumen
                <ValorArrastrable
                  nombre="Volumen de la música"
                  valor={musicaElegida.volumen}
                  porDefecto={VOLUMEN_MUSICA}
                  min={0}
                  max={1}
                  paso={0.01}
                  formato={(v) => `${Math.round(v * 100)} %`}
                  onEmpezar={empezarAjuste}
                  onCambio={(v) => deslizar(cambiarMusica(timeline, { volumen: v }))}
                />
              </span>
            </div>
            <div className="tl-ajuste aj en-linea" title="Lo que tarda la música en subir al empezar el video">
              <span>
                Sube al empezar
                <ValorArrastrable
                  nombre="Fundido de entrada de la música"
                  valor={musicaElegida.entra ?? 0}
                  min={0}
                  max={10}
                  paso={0.1}
                  formato={(v) => (v > 0.01 ? `${v.toFixed(1).replace('.', ',')} s` : 'no')}
                  porDefecto={0}
                  onEmpezar={empezarAjuste}
                  onCambio={(v) => deslizar(cambiarMusica(timeline, { entra: v }))}
                />
              </span>
            </div>
            <div className="tl-ajuste aj en-linea" title="Lo que tarda la música en bajar al terminar el video">
              <span>
                Baja al terminar
                <ValorArrastrable
                  nombre="Fundido de salida de la música"
                  valor={musicaElegida.sale ?? FUNDIDO_SALIDA_MUSICA}
                  min={0}
                  max={10}
                  paso={0.1}
                  formato={(v) => (v > 0.01 ? `${v.toFixed(1).replace('.', ',')} s` : 'no')}
                  porDefecto={FUNDIDO_SALIDA_MUSICA}
                  onEmpezar={empezarAjuste}
                  onCambio={(v) => deslizar(cambiarMusica(timeline, { sale: v }))}
                />
              </span>
            </div>
            <label className="tl-check">
              <input
                type="checkbox"
                checked={musicaElegida.ducking}
                onChange={(e) => historial.aplicar(cambiarMusica(timeline, { ducking: e.target.checked }))}
              />
              Bajar cuando hay voz
            </label>
            <span className="tl-flex" />
            <button className="btn small ghost" onClick={() => void accionMusica()}>
              Cambiar
            </button>
            <button className="btn small ghost" onClick={accionBorrar}>
              <Icon name="trash" size={14} /> Quitar
            </button>
          </>
        ) : (fraseElegida || nuevaVoz) && generarVoz ? (
          <InspectorVoz
            frase={fraseElegida}
            timeline={timeline}
            tiempo={tiempo}
            historial={historial}
            generar={generarVoz}
            grabar={grabarVoz}
            onElegir={(id) => (setNuevaVoz(false), onElegir(id ? { tipo: 'voz', id } : null))}
            onCerrar={() => setNuevaVoz(false)}
          />
        ) : textoElegido ? (
          <>
            <textarea
              ref={textoRef}
              className="tl-texto-input tl-texto-area"
              rows={Math.min(4, Math.max(1, textoElegido.texto.split('\n').length))}
              value={textoElegido.texto}
              placeholder="Escribe el rótulo (Enter para otra línea)"
              onFocus={() => (escribiendo.current = false)}
              onChange={(e) => {
                const nueva = cambiarTexto(timeline, textoElegido.id, { texto: e.target.value })
                // La primera tecla abre el paso de deshacer; las siguientes lo amplían.
                if (escribiendo.current) historial.reemplazar(nueva)
                else historial.aplicar(nueva)
                escribiendo.current = true
              }}
            />
            <details className="ed-grupo ed-estilos-texto">
              <summary className="ed-seccion">Estilos de texto</summary>
              <EstilosTexto key={textoElegido.id} proyecto={portadaDe?.proyectoId} texto={textoElegido} onPoner={(pinta, movimiento) => void ponerPlantilla(textoElegido.id, pinta, movimiento)} />
            </details>
            <label className="ed-campo"><span>Posición</span><select
              value={typeof textoElegido.x === 'number' ? 'libre' : textoElegido.posicion}
              title="Dónde va; arrástralo en el monitor para ponerlo donde quieras"
              onChange={(e) =>
                e.target.value !== 'libre' &&
                historial.aplicar(cambiarTexto(timeline, textoElegido.id, { posicion: e.target.value as PosicionTexto }))
              }
            >
              {typeof textoElegido.x === 'number' && <option value="libre">Donde lo pusiste</option>}
              <option value="arriba">Arriba</option>
              <option value="centro">Centro</option>
              <option value="abajo">Abajo</option>
            </select></label>
            <PosicionTextoInspector texto={textoElegido} timeline={timeline} historial={historial}
              deslizar={deslizar} empezarAjuste={empezarAjuste} tiempo={tiempo} onBuscar={onBuscar} />
            <div className="tl-ajuste aj en-linea con-claves">
              <span>
                <span className="tl-ajuste-nombre">
                  Tamaño
                  <RomboTexto
                    t={textoElegido}
                    params={['tamano']}
                    nombre="Tamaño"
                    dt={Math.min(textoElegido.duracion, Math.max(0, tiempo - textoElegido.inicio))}
                    valor={() => ({ tamano: textoAhora?.tamano ?? 1 })}
                    timeline={timeline}
                    historial={historial}
                    onBuscar={onBuscar}
                  />
                </span>
                <ValorArrastrable
                  nombre="Tamaño del texto"
                  desactivado={Boolean(textoElegido.bloqueado || tl.pistas?.texto?.bloqueada)}
                  valor={textoAhora?.tamano ?? 1}
                  min={LIMITES_TAMANO[0]}
                  max={LIMITES_TAMANO[1]}
                  paso={0.01}
                  formato={(v) => `${Math.round(v * 100)} %`}
                  porDefecto={1}
                  onEmpezar={empezarAjuste}
                  onCambio={(v) => deslizar(cambiarTextoEn(timeline, textoElegido.id, { tamano: v }, Math.max(0, tiempo - textoElegido.inicio)))}
                />
              </span>
            </div>
            <CarrilesTexto texto={textoElegido} timeline={timeline} historial={historial}
              tiempo={tiempo} cuadro={cuadro} onBuscar={onBuscar} />
            <div className="ct-fila">
              <div className="ed-campo ct-campo">
                <span>Letra</span>
                <LetraBoton valor={textoElegido.fuente ?? 'normal'} propias={tl.letras ?? []} onCambio={(fuente) => historial.aplicar(cambiarTexto(timeline, textoElegido.id, { fuente }))} onBiblioteca={portadaDe ? (letra) => void ponerPlantilla(textoElegido.id, { ...pintaDeTexto(textoElegido), fuente: letra }, undefined, true) : undefined} />
              </div>
              <div className="ed-campo">
                <span>Color</span>
                <ColorBoton
                  titulo="Color de la letra"
                  valor={textoElegido.color ?? '#ffffff'}
                  colores={coloresDelProyecto(tl)}
                  onCambio={(color) => historial.aplicar(cambiarTexto(timeline, textoElegido.id, { color }))}
                />
              </div>
            </div>
            {(textoElegido.animacion === 'pintar' || textoElegido.animacion === 'pildora') && (
              <label className="ed-campo" title={textoElegido.animacion === 'pildora' ? 'El color de la píldora de la palabra que suena' : 'El color con que se pinta cada palabra cuando se dice'}>
                <span>{textoElegido.animacion === 'pildora' ? 'Píldora' : 'Se pinta de'}</span>
                <ColorBoton
                  titulo="El color con que se pinta cada palabra"
                  valor={textoElegido.pintado ?? COLOR_PINTADO}
                  colores={coloresDelProyecto(tl)}
                  onCambio={(pintado) => historial.aplicar(cambiarTexto(timeline, textoElegido.id, { pintado }))}
                />
              </label>
            )}
            {textoElegido.texto.includes('*') ? (
              <label className="ed-campo" title="El color de las palabras que van entre asteriscos">
                <span>Palabras resaltadas</span>
                <ColorBoton
                  titulo="El color de las palabras entre asteriscos"
                  valor={textoElegido.colorClave ?? COLOR_PINTADO}
                  colores={coloresDelProyecto(tl)}
                  onCambio={(colorClave) => historial.aplicar(cambiarTexto(timeline, textoElegido.id, { colorClave }))}
                />
              </label>
            ) : (
              <span className="tl-dim">Para resaltar una palabra en color, escríbela entre *asteriscos*.</span>
            )}
            <details className="ed-grupo ed-animaciones-texto">
              <summary className="ed-seccion">Animación del texto</summary>
              <AnimacionesTexto
                texto={textoElegido}
                onCambio={(cambio) => historial.aplicar(cambiarTexto(timeline, textoElegido.id, cambio))}
                onVer={(que) => verAnimacionTexto(textoElegido, que)}
                duracionSalida={
                  <DuracionAnimacion
                    nombre="Dura la salida"
                    porDefecto={SALIDA_TEXTO_S}
                    valor={durSalidaTexto(textoElegido)}
                    onCambio={(v) => deslizar(cambiarTexto(timeline, textoElegido.id, { durSalida: v }))}
                    empezar={empezarAjuste}
                  />
                }
              />
            </details>
            {(conPalabraQueSuena(textoElegido.animacion) || porPalabras(textoElegido.animacion)) && (
              <span className="tl-dim" title="Los subtítulos hechos desde la voz saben cuándo se dice cada palabra">
                {textoElegido.tiempos ? 'Al ritmo de la voz' : 'Repartidas en lo que dura (hazlo desde la voz para que vaya con ella)'}
              </span>
            )}
            <label className="tl-check" title="Los subtítulos son el guion de los subtítulos animados (se rehacen todos juntos)">
              <input
                type="checkbox"
                checked={textoElegido.subtitulo === true}
                onChange={(e) => historial.aplicar(cambiarTexto(timeline, textoElegido.id, { subtitulo: e.target.checked }))}
              />
              <span>Es un subtítulo</span>
            </label>
            <label className="tl-check" title="El texto va por detrás de lo que hay encima del video: con la persona separada del fondo, queda detrás de ella">
              <input
                type="checkbox"
                checked={textoElegido.detras === true}
                onChange={(e) => historial.aplicar(cambiarTexto(timeline, textoElegido.id, { detras: e.target.checked }))}
              />
              <span>Detrás de la persona</span>
            </label>
            {textoElegido.detras && !(tl.capas ?? []).some((x) => x.persona) && (
              <span className="tl-dim">Para que se note, separa a la persona: elige el clip y pulsa «Separar a la persona».</span>
            )}
            <label className="tl-check" title="Sin la caja oscura: solo la letra con su borde">
              <input
                type="checkbox"
                checked={!textoElegido.sinCaja}
                onChange={(e) => historial.aplicar(cambiarTexto(timeline, textoElegido.id, { sinCaja: !e.target.checked }))}
              />
              Caja
            </label>
            {!textoElegido.sinCaja && (
              <input
                type="color"
                className="tl-color"
                title="Color de la caja"
                value={textoElegido.caja ?? '#000000'}
                onPointerDown={empezarAjuste}
                onChange={(e) => deslizar(cambiarTexto(timeline, textoElegido.id, { caja: e.target.value }))}
              />
            )}
            <EstiloTexto texto={textoElegido} timeline={timeline} historial={historial} deslizar={deslizar} empezarAjuste={empezarAjuste} tiempo={tiempo} onBuscar={onBuscar} />
            <PanelAlinear
              onAlinear={(como) => {
                const caja = cajaDePieza({ tipo: 'texto', id: textoElegido.id })
                if (caja) historial.aplicar(moverPiezas(timeline, alinearPiezas([{ pieza: { tipo: 'texto', id: textoElegido.id }, caja }], como), tiempo, medidas))
              }}
            />
            {buscarCaras && (
              <SinTaparCara
                pieza={{ tipo: 'texto', id: textoElegido.id }}
                bloqueado={textoElegido.bloqueado}
                enMovimiento={textoSeMueve(textoElegido)}
                version={timeline}
                desde={textoElegido.inicio}
                hasta={textoElegido.inicio + textoElegido.duracion}
                buscar={(d, h) => buscarCaras(timeline, d, h)}
                onMover={(dx, dy) => historial.aplicar(moverPiezas(timeline, [{ tipo: 'texto', id: textoElegido.id, dx, dy }], tiempo, medidas))}
              />
            )}
            <PanelOrden
              tipo="texto"
              x={textoElegido}
              hayEstilo={hayEstilo === 'texto'}
              onAlternar={(campo) => alternarEn('texto', textoElegido.id, campo)}
              onDuplicar={accionDuplicar}
              onCopiarEstilo={copiarEstilo}
              onPegarEstilo={pegarEstilo}
            />
            <span className="tl-dim">
              {tc(textoElegido.inicio)} · {textoElegido.duracion.toFixed(1)} s
            </span>
            <button className="btn small ghost" onClick={accionBorrar}>
              <Icon name="trash" size={14} /> Borrar
            </button>
          </>
        ) : (
          <div className="ed-vacio">
            <div className="ed-detalles">
              <h3>Detalles</h3>
              <dl>
                <dt>Proporción</dt>
                <dd>{exportar.vertical ? 'Vertical 9:16' : 'Horizontal 16:9'}</dd>
                <dt>Duración</dt>
                <dd>{tc(total, false)}</dd>
                <dt>Clips</dt>
                <dd>{lista.length}</dd>
                <dt>Cuadros por segundo</dt>
                <dd>{Math.round(fps)}</dd>
                {exportar.destino && (
                  <>
                    <dt>Se guarda en</dt>
                    <dd title={exportar.destino}>{exportar.destino}</dd>
                  </>
                )}
              </dl>
            </div>
            <p className="ed-pista">Elige un clip, un texto, una capa o un sonido en la línea de tiempo para ajustarlo aquí.</p>
            <details className="ed-atajos-caja">
              <summary>Atajos de teclado</summary>
            <dl className="ed-atajos">
              <dt>Espacio</dt>
              <dd>Reproducir o pausar</dd>
              <dt>S · Ctrl+B</dt>
              <dd>Dividir en el cabezal</dd>
              <dt>Ctrl+C · X · V</dt>
              <dd>Copiar, cortar y pegar en el cabezal</dd>
              <dt>Ctrl+D</dt>
              <dd>Duplicar el clip</dd>
              <dt>F2</dt>
              <dd>Editar el texto seleccionado en el monitor en pausa. Enter confirma y Esc cancela.</dd>
              <dt>Alt + flechas</dt>
              <dd>Mover la selección de capas y textos (con Mayús, diez veces más)</dd>
              <dt>Mayús al girar</dt>
              <dd>Girar de 15 en 15° con el tirador redondo</dd>
              <dt>◆</dt>
              <dd>Junto a un ajuste del clip: pone un fotograma clave para animarlo</dd>
              <dt>Ctrl+clic</dt>
              <dd>Elegir varios (Ctrl+A, todos los clips)</dd>
              <dt>+ · −</dt>
              <dd>Acercar o alejar la línea de tiempo</dd>
              <dt>T</dt>
              <dd>Añadir un texto</dd>
              <dt>Supr</dt>
              <dd>Borrar lo elegido</dd>
              <dt>← →</dt>
              <dd>Un cuadro (con Mayús, un segundo)</dd>
              <dt>Ctrl+Z</dt>
              <dd>Deshacer</dd>
              <dt>Ctrl+rueda</dt>
              <dd>Acercar la línea de tiempo</dd>
              <dt>V · C · H</dt>
              <dd>Selección, cuchilla (corta donde haces clic) y mano</dd>
              <dt>N · Y · U</dt>
              <dd>Mover el corte, deslizar el contenido y desplazar el clip</dd>
              <dt>J · K · L</dt>
              <dd>Atrás 5 s, pausa, reproducir (otra vez L: adelante 5 s)</dd>
              {pro && (
                <>
                  <dt>I · O</dt>
                  <dd>Marcar entrada y salida (con Mayús, ir a ellas)</dd>
                  <dt>'</dt>
                  <dd>Extraer lo que hay entre la entrada y la salida</dd>
                  <dt>M</dt>
                  <dd>Poner una marca (Mayús+M, ir a la siguiente)</dd>
                  <dt>Q · W</dt>
                  <dd>Borrar lo que queda a la izquierda o a la derecha del cabezal</dd>
                </>
              )}
              <dt>↑ ↓</dt>
              <dd>Ir al corte anterior o al siguiente</dd>
            </dl>
            </details>
          </div>
        )}
      </div>
          </div>,
          paneles.inspector
        )}
    </div>
  )
}

/** Las pestañas del inspector de un clip, como en CapCut. */
type PestanaClip = 'basico' | 'audio' | 'velocidad' | 'animacion' | 'color' | 'ia'
const PESTANAS_CLIP: { id: PestanaClip; nombre: string; para: string }[] = [
  { id: 'basico', nombre: 'Básico', para: 'Encuadre, tamaño, posición, recorte y tapar una zona' },
  { id: 'audio', nombre: 'Audio', para: 'Volumen, fundidos, limpiar la voz y separar el sonido' },
  { id: 'velocidad', nombre: 'Velocidad', para: 'Más rápido, más lento o una rampa que cambia a lo largo del clip' },
  { id: 'animacion', nombre: 'Animación', para: 'Movimientos de cámara y cómo entra el clip' },
  { id: 'color', nombre: 'Color', para: 'Luz, color, efectos, LUT y curvas' },
  { id: 'ia', nombre: 'IA', para: 'Estabilizar, separar a la persona, cambiar el cielo, recortar o borrar un objeto' }
]
/** En qué pestaña va cada grupo de ajustes del clip (los que no están aquí, en Color). */
const PESTANA_DE_GRUPO: Record<string, PestanaClip> = { Encuadre: 'basico', Transformar: 'basico', Recortar: 'basico', Cámara: 'animacion' }

/** Si un recorrido es el mismo que otro (para reconocer el movimiento elegido en el menú). */
/** Alinear con el cuadro (una sola) o entre ellas (varias), y repartirlas. */
function PanelAlinear({ onAlinear, varias = false }: { onAlinear: (como: Alineacion) => void; varias?: boolean }) {
  const boton = (como: Alineacion, nombre: string, titulo: string) => (
    <button className="chip" title={titulo} onClick={() => onAlinear(como)}>
      {nombre}
    </button>
  )
  const con = varias ? 'entre ellas' : 'con el cuadro'
  return (
    <div className="ed-campo" role="group" aria-label="Alinear">
      <span>Alinear {con}</span>
      <div className="ed-opciones">
        {boton('izquierda', '⇤ Izq.', `A la izquierda, ${con}`)}
        {boton('centro', '↔ Centro', `Al centro, ${con}`)}
        {boton('derecha', 'Der. ⇥', `A la derecha, ${con}`)}
        {boton('arriba', '⤒ Arriba', `Arriba, ${con}`)}
        {boton('medio', '↕ Medio', `Al medio, ${con}`)}
        {boton('abajo', 'Abajo ⤓', `Abajo, ${con}`)}
        {varias && boton('repartir-h', 'Repartir ↔', 'El mismo espacio entre cada una, de izquierda a derecha (tres o más)')}
        {varias && boton('repartir-v', 'Repartir ↕', 'El mismo espacio entre cada una, de arriba abajo (tres o más)')}
      </div>
    </div>
  )
}

/** Orden (capas), ocultar, bloquear, duplicar y el estilo de una capa o un texto. */
function PanelOrden({
  tipo,
  x,
  hayEstilo,
  onOrden,
  onAlternar,
  onDuplicar,
  onCopiarEstilo,
  onPegarEstilo
}: {
  tipo: 'capa' | 'texto'
  x: { oculto?: boolean; bloqueado?: boolean }
  hayEstilo: boolean
  onOrden?: (como: 'frente' | 'atras' | 'subir' | 'bajar') => void
  onAlternar: (campo: 'oculto' | 'bloqueado') => void
  onDuplicar: () => void
  onCopiarEstilo: () => void
  onPegarEstilo: () => void
}) {
  return (
    <>
      {onOrden && (
        <div className="ed-campo" role="group" aria-label="Orden">
          <span>Orden en su pista</span>
          <div className="ed-opciones">
            <button className="chip" title="Encima de todas las de su pista" onClick={() => onOrden('frente')}>Al frente</button>
            <button className="chip" title="Encima de la siguiente que se cruza con ella" onClick={() => onOrden('subir')}>Adelante</button>
            <button className="chip" title="Debajo de la anterior que se cruza con ella" onClick={() => onOrden('bajar')}>Atrás</button>
            <button className="chip" title="Debajo de todas las de su pista" onClick={() => onOrden('atras')}>Al fondo</button>
          </div>
        </div>
      )}
      <div className="ed-opciones" role="group" aria-label={tipo === 'capa' ? 'La capa' : 'El texto'}>
        <button className={`chip ${x.oculto ? 'is-on' : ''}`} aria-pressed={Boolean(x.oculto)} title="No se ve en el monitor ni en el video, sin borrarlo" onClick={() => onAlternar('oculto')}>
          {x.oculto ? 'Mostrar' : 'Ocultar'}
        </button>
        <button className={`chip ${x.bloqueado ? 'is-on' : ''}`} aria-pressed={Boolean(x.bloqueado)} title="Que no se mueva ni se cambie sin querer" onClick={() => onAlternar('bloqueado')}>
          {x.bloqueado ? 'Desbloquear' : 'Bloquear'}
        </button>
        <button className="chip" title="Ctrl+D: la copia va justo después" disabled={x.bloqueado} onClick={onDuplicar}>Duplicar</button>
        <button className="chip" title={`Ctrl+Alt+C: copia el estilo de ${tipo === 'capa' ? 'esta capa' : 'este texto'}`} onClick={onCopiarEstilo}>Copiar estilo</button>
        <button className="chip" title={`Ctrl+Alt+V: le pone el estilo copiado (a varios con Ctrl + clic)`} disabled={!hayEstilo || x.bloqueado} onClick={onPegarEstilo}>Pegar estilo</button>
      </div>
    </>
  )
}

/** Lo que dura una entrada o una salida, de 0,1 a 2 s. */
function DuracionAnimacion({ nombre, valor, onCambio, empezar, porDefecto }: { nombre: string; valor: number; onCambio: (v: number) => void; empezar: () => void; porDefecto?: number }) {
  return (
    <div className="tl-ajuste aj en-linea">
      <span>
        {nombre}
        <ValorArrastrable
          nombre={nombre}
          valor={valor}
          min={DURACIONES_ANIMACION[0]}
          max={DURACIONES_ANIMACION[1]}
          paso={0.05}
          formato={(v) => `${v.toFixed(2).replace('.', ',')} s`}
          porDefecto={porDefecto}
          onEmpezar={empezar}
          onCambio={onCambio}
        />
      </span>
    </div>
  )
}

function sinCambios(a: FinCapa, b: FinCapa): boolean {
  return Math.abs(a.x - b.x) < 0.002 && Math.abs(a.y - b.y) < 0.002 && Math.abs(a.ancho - b.ancho) < 0.002 && Math.abs(a.giro - b.giro) < 0.1
}

/** El nombre del color de un tono (para el color por zonas). */
function nombreMatiz(h: number): string {
  const x = ((h % 360) + 360) % 360
  if (x < 15 || x >= 345) return 'Rojos'
  if (x < 45) return 'Naranjas y piel'
  if (x < 75) return 'Amarillos'
  if (x < 150) return 'Verdes'
  if (x < 200) return 'Cianes y cielo'
  if (x < 260) return 'Azules'
  if (x < 290) return 'Violetas'
  return 'Magentas'
}

/** El texto de un rótulo con sus palabras resaltadas (`*así*`) en color y sin los asteriscos. */
function conResaltes(texto: string): React.ReactNode[] {
  return texto.split(/(\*[^*]+\*)/g).map((trozo, i) =>
    /^\*[^*]+\*$/.test(trozo) ? (
      <b key={i} className="tl-resalte">
        {trozo.slice(1, -1)}
      </b>
    ) : (
      trozo
    )
  )
}
