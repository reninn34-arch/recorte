import { ReemplazarClip } from './ReemplazarClip'
import { hayModalAbierto } from '../modalEditor'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { OpcionesEditable, OpcionesExport, Progreso } from '../../../shared/api'
import type { MedioProyecto, Project } from '../../../shared/types'
import type { RutaCapa } from '../../../shared/grafico'
import { SourceCard } from './SourceCard'
import { Icon } from '../Icons'
import { PanelMulticam } from './Multicam'
import { MonitorOrigen } from './MonitorOrigen'
import { useMenuContextual } from './MenuContextual'
import { PanelHistorial } from './PanelHistorial'
import { PanelLimpieza } from './PanelLimpieza'
import { PanelAudio } from './PanelAudio'
import { PanelGraficos } from './PanelGraficos'
import { PanelPiezas } from './PanelPiezas'
import { SubtitulosAnimados } from './SubtitulosAnimados'
import { PreparandoEditor } from './PreparandoEditor'

const CLAVE_ALTO_TL = 'recorte.altoLineaDeTiempo'
const CLAVE_VISTA = 'recorte.vistaEditor'
type VistaEditor = 'normal' | 'monitor' | 'pistas' | 'personal'
const MIN_TL = 150
// Deja 258 px útiles para monitor, biblioteca y mezclador incluso en «Más pistas».
const RESERVA_SUPERIOR = 290
const maximoTL = (editor: HTMLElement) => Math.max(MIN_TL, editor.clientHeight - RESERVA_SUPERIOR)
import { mediaUrl } from '../media'
import { describirDonde } from '../donde'
import type { ModoFondo } from '../../../shared/vistaprevia'
import { useVistaPrevia } from '../hooks/vistaprevia'
import { avisoVozLarga, tramos, ajustarClip, anadirCapa, borrarCapa, duracionesDeMedios, musicaNueva, ponerMusica, anadirSonido, sobrescribirClip, separarAudio, audioDeCapa, sonidoUnicoMulticam, inicioEscenaMulticam, anidarClips, clipsSeguidos, cambiarATramo, ubicar, capaNueva, cambiarCapa, cambiarFuente, capaReemplazable, esDebajo, largo, escalaAnimada, type TipoAnimar, BUCLES_CAPA, type BucleCapa, anclaDe, duracionTimeline, DURACION_IMAGEN, insertarClip, MAX_IMAGEN, FUENTE_NEGRO, quitarFuente, timelineInicial, timelineVacia, timelineActiva, type Timeline } from '../../../shared/timeline'
import { useHistorial, useReproductor, type FuentesVista } from '../hooks/timeline'
import { Monitor } from './Monitor'
import { MediosPanel } from './MediosPanel'
import { AnimarCamara } from './AnimarCamara'
import { EditarImagenIA } from './EditarImagenIA'
import { EfectosVideo } from './EfectosVideo'
import { TimelineEditor, type Elegido } from './TimelineEditor'
import type { PuenteEditor } from './ChatAgente'
import { PanelModelos3d } from './PanelModelos3d'

/** Cara de editor: monitor + línea de tiempo + herramientas; el video manda. */


/** Un cuadro negro del tamaño del video (el negro de relleno que alarga el video). */
function urlNegro(ancho: number, alto: number): string {
  const w = ancho > 0 ? Math.round(ancho) : 1920
  const h = alto > 0 ? Math.round(alto) : 1080
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#000"/></svg>`)}`
}

export function Editor({
  proyecto,
  progreso,
  onTranscribir,
  onCambiarTimeline,
  exportando,
  onExportar,
  onAbrirExportacion,
  puente,
  onAjustes3d,
  onAviso,
  carpetaVideos,
  pro = false,
  onMedios,
  onGuardar,
  onQuitarMedio,
  preparandoVersion = false
}: {
  onQuitarMedio: (medio: string) => Promise<void>
  onGuardar: (respuesta?: Timeline) => boolean
  proyecto: Project
  progreso: Progreso | null
  onTranscribir: () => void
  onCambiarTimeline: (timeline: Timeline) => void
  exportando: boolean
  onExportar: (opciones: OpcionesExport) => void
  onAbrirExportacion: () => void
  puente: React.RefObject<PuenteEditor | null>
  /** Va a Ajustes, a permitir Blender. */
  onAjustes3d: () => void
  onAviso: (texto: string) => void
  carpetaVideos?: string
  /** «Modo Pro»: con las herramientas de Premiere a la vista (marcas, entrada y salida, monitor de origen…). */
  pro?: boolean
  /** La biblioteca de medios cambió (el proceso principal la guarda). */
  onMedios: (medios: MedioProyecto[]) => void
  /** Se entró con la versión anterior porque la nueva del agente tardaba: el monitor avisa que todavía viene. */
  preparandoVersion?: boolean
}) {
  // Los paneles del editor: la línea de tiempo dibuja en ellos su biblioteca, su inspector y el transporte.
  const [editableActivo, setEditableActivo] = useState(false)
  /** El proyecto editable para Premiere y DaVinci: una carpeta junto a los videos, que se abre al terminar. */
  async function exportarEditable(tl: Timeline, opciones: OpcionesEditable) {
    if (editableActivo || !onGuardar()) return
    reproductor.pausar()
    setEditableActivo(true)
    try {
      const r = await window.recorte.exportarEditable(proyecto.id, tl, opciones)
      if (r.ok && r.carpeta) {
        const revisar = r.avisos?.length ? ` Revisa allá: ${r.avisos.join(' ')}` : ''
        onAviso(`Listo: el proyecto editable quedó en ${r.carpeta}. Ábrelo en Premiere (Importar) o DaVinci (Importar timeline).${revisar}`)
        void window.recorte.abrirCarpetaEditable(proyecto.id)
      } else onAviso(r.error ?? 'No pude exportar el proyecto editable.')
    } catch (error) {
      onAviso(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
    } finally {
      setEditableActivo(false)
    }
  }
  const [panelBiblioteca, setPanelBiblioteca] = useState<HTMLElement | null>(null)
  const [panelInspector, setPanelInspector] = useState<HTMLElement | null>(null)
  const [panelTransporte, setPanelTransporte] = useState<HTMLElement | null>(null)
  const [elegido, setElegido] = useState<Elegido>(null)
  // Lo elegido de más con Ctrl o Mayús + clic (en la línea de tiempo o en el monitor): se mueve, alinea y borra junto.
  const [varios, setVarios] = useState<NonNullable<Elegido>[]>([])
  // El alto de la línea de tiempo (arrastrando el divisor); null: el de siempre.
  const [altoTL, setAltoTL] = useState<number | null>(() => {
    try {
      const v = Number(localStorage.getItem(CLAVE_ALTO_TL))
      return Number.isFinite(v) && v >= MIN_TL ? v : null
    } catch {
      return null
    }
  })
  const [vistaEditor, setVistaEditor] = useState<VistaEditor>(() => {
    try {
      const vista = localStorage.getItem(CLAVE_VISTA)
      if (vista === 'monitor' || vista === 'pistas' || vista === 'normal') return vista
    } catch { /* Sin preferencias persistentes. */ }
    return altoTL ? 'personal' : 'normal'
  })
  // La capa a la que se le está eligiendo el color del chroma key con el gotero.
  const [goteroCapa, setGoteroCapa] = useState<string | null>(null)
  const elegir = useCallback((e: Elegido) => setElegido(e), [])
  // La capa elegida dentro de un gráfico por capas (la comparten el panel «Gráficos» y el monitor). Vale solo para la
  // capa del video que estaba elegida: al elegir otra cosa, se olvida.
  const [capaDeGrafico, setCapaDeGrafico] = useState<{ capa: string; ruta: RutaCapa } | null>(null)
  const rutaGrafico = capaDeGrafico && elegido?.tipo === 'capa' && elegido.id === capaDeGrafico.capa ? capaDeGrafico.ruta : null
  const elegirRutaGrafico = useCallback(
    (r: RutaCapa | null) => setCapaDeGrafico(r && elegido?.tipo === 'capa' ? { capa: elegido.id, ruta: r } : null),
    [elegido]
  )
  const timeline = proyecto.timeline ?? timelineVacia()
  const historial = useHistorial(timeline, onCambiarTimeline, proyecto.id,
    proyecto.revisionAgente === proyecto.revisionEdicion ? proyecto.antesDelAgente : undefined)
  /** La timeline de ahora, para lo que termina después de esperar (no la que había al empezar). */
  const timelineRef = useRef(timeline)
  timelineRef.current = timeline
  const fuentes = useMemo<FuentesVista>(() => {
    const lista: FuentesVista = { principal: { url: mediaUrl(proyecto.id, proyecto.proxy ?? 'fuente'), tipo: 'video' } }
    for (const m of proyecto.medios ?? []) lista[m.id] = { url: mediaUrl(proyecto.id, `medio/${m.id}`) + (m.proxy ? '?copia=1' : ''), tipo: m.tipo }
    // El negro que alarga el video: un cuadro negro del tamaño del video.
    lista[FUENTE_NEGRO] = { url: urlNegro(proyecto.source.width, proyecto.source.height), tipo: 'imagen' }
    return lista
  }, [proyecto.id, proyecto.proxy, proyecto.medios, proyecto.source.width, proyecto.source.height])
  // Lo que suena y se ve es la timeline sin las pistas silenciadas (los clips no cambian de sitio).
  const activa = useMemo(() => timelineActiva(timeline, { conSolo: true, marca: proyecto.brand }), [timeline, proyecto.brand])
  const reproductor = useReproductor(activa, proyecto.id, fuentes)
  // Los tramos pesados ya renderizados: el monitor los reproduce sin componerlos en vivo.
  const [modoFondo, setModoFondo] = useState<ModoFondo>(() => {
    try {
      const valor = localStorage.getItem('obsicut.fondo')
      if (valor === 'completo' || valor === 'pausa') return valor
    } catch { /* Sólo en esta sesión. */ }
    return 'cerca'
  })
  function elegirFondo(modo: ModoFondo) {
    setModoFondo(modo)
    try { localStorage.setItem('obsicut.fondo', modo) } catch { /* Sólo en esta sesión. */ }
  }
  const vistaPrevia = useVistaPrevia(proyecto, timeline, reproductor.reproduciendo, reproductor.tiempo, modoFondo)
  const [agregando, setAgregando] = useState(false)

  const duracionDe = (fuente: string) => {
    if (fuente === 'principal') return proyecto.source.duration
    if (fuente === FUENTE_NEGRO) return MAX_IMAGEN
    const m = proyecto.medios?.find((x) => x.id === fuente)
    return m ? (m.tipo === 'imagen' ? MAX_IMAGEN : m.duracion) : 0
  }
  /** Lo que dura cada medio (una imagen, lo que se quiera): para validar capas y clips. */
  const duraciones = useMemo(() => {
    const d: Record<string, number> = { principal: proyecto.source.duration, [FUENTE_NEGRO]: MAX_IMAGEN }
    for (const m of proyecto.medios ?? []) d[m.id] = m.tipo === 'imagen' ? MAX_IMAGEN : m.duracion
    return d
  }, [proyecto.source.duration, proyecto.medios])
  const nombreDe = (fuente: string) =>
    fuente === 'principal' ? proyecto.source.name : fuente === FUENTE_NEGRO ? 'Negro' : (proyecto.medios?.find((x) => x.id === fuente)?.nombre ?? '?')

  /** La miniatura de cada fuente, para verla dentro de sus clips en la línea de tiempo. */
  const miniaturaDe = (fuente: string): string | undefined => {
    if (fuente === 'principal') return proyecto.thumbnail ? mediaUrl(proyecto.id, proyecto.thumbnail) : undefined
    if (fuente === FUENTE_NEGRO) return urlNegro(proyecto.source.width, proyecto.source.height)
    const m = proyecto.medios?.find((x) => x.id === fuente)
    if (!m) return undefined
    return m.tipo === 'imagen' ? mediaUrl(proyecto.id, `medio/${m.id}`) : m.miniatura ? mediaUrl(proyecto.id, m.miniatura) : undefined
  }

  /** Pone un medio en la timeline (entero; una imagen, 4 s) o encima del video. Se puede deshacer. */
  function poner(fuente: string, donde: 'final' | 'cabezal' | 'encima', base = timeline) {
    const m = proyecto.medios?.find((x) => x.id === fuente)
    if (donde === 'encima') {
      if (!m) return base
      const r = capaNueva(base, m.id, m.tipo, reproductor.tiempo, duraciones)
      if (r.timeline !== base) setElegido({ tipo: 'capa', id: r.id })
      return r.timeline
    }
    const salida = fuente === 'principal' ? proyecto.source.duration : m?.tipo === 'imagen' ? DURACION_IMAGEN : (m?.duracion ?? 0)
    if (salida <= 0) return base
    const r = insertarClip(base, { fuente, entrada: 0, salida }, donde === 'cabezal' ? reproductor.tiempo : undefined)
    return r.timeline
  }

  /** Quita el fondo de la imagen de una capa: el recorte entra a la biblioteca y la capa pasa a usarlo. */
  const [quitandoFondo, setQuitandoFondo] = useState(false)
  async function quitarFondo(capaId: string) {
    const capa = timeline.capas?.find((c) => c.id === capaId)
    if (!capa || quitandoFondo) return
    setQuitandoFondo(true)
    try {
      const r = await window.recorte.quitarFondo(proyecto.id, capa.fuente)
      onMedios(r.project.medios ?? [])
      // Un video sin fondo (WebM con transparencia) dura lo que el original; una imagen, lo que haga falta.
      const nuevo = r.project.medios?.find((m) => m.id === r.medio)
      const dura = nuevo?.tipo === 'video' && nuevo.duracion > 0 ? nuevo.duracion : MAX_IMAGEN
      historial.aplicar(cambiarCapa(timeline, capaId, { fuente: r.medio }, { ...duraciones, [r.medio]: dura }))
      onAviso(`Listo: ${nuevo?.tipo === 'video' ? 'el video ya no tiene el fondo verde' : 'la capa ya no tiene fondo'}. El original sigue en la biblioteca.`)
    } catch (error) {
      onAviso(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
    } finally {
      setQuitandoFondo(false)
    }
  }

  /**
   * Congelar cuadro: el cuadro del cabezal sale como imagen y entra ahí mismo como un clip quieto de 2 s, con el color
   * y el encuadre del clip de donde sale.
   */
  const [congelando, setCongelando] = useState(false)
  /** El video abierto en el monitor de origen (o ninguno). */
  const [origen, setOrigen] = useState<string | null>(null)
  /** Separar el audio de un clip: su sonido pasa a la pista de sonidos y el clip queda mudo. */
  const [separando, setSeparando] = useState(false)
  /** Separa el sonido de uno o varios clips de video (con su velocidad) en la pista de sonidos, en un solo paso. */
  async function separarAudioDe(ids: string | string[]) {
    const pedidos = Array.isArray(ids) ? ids : [ids]
    // Un video en «Encima» o «Debajo» (capa): su sonido se saca a la pista de sonidos; la capa queda como estaba.
    const capaId = pedidos.length === 1 ? pedidos[0] : undefined
    const capa = capaId ? timeline.capas?.find((x) => x.id === capaId) : undefined
    if (capa && !timeline.clips.some((x) => x.id === capa.id)) {
      if (separando) return
      setSeparando(true)
      try {
        // Se saca el sonido de todo el medio: la capa lo ve desde `desde` y, si es más larga, lo repite desde el principio.
        const medio = proyecto.medios?.find((m) => m.id === capa.fuente)
        const r = await window.recorte.extraerAudio(proyecto.id, capa.fuente, 0, medio?.duracion || (capa.desde ?? 0) + capa.duracion, 1)
        const ahora = timelineRef.current
        const hoy = ahora.capas?.find((x) => x.id === capa.id)
        if (!hoy || hoy.fuente !== capa.fuente || (hoy.desde ?? 0) !== (capa.desde ?? 0) || Math.abs(hoy.duracion - capa.duracion) > 1e-3) {
          onAviso('No saqué el sonido: la capa cambió mientras se sacaba. Vuelve a intentarlo.')
          return
        }
        historial.aplicar(audioDeCapa(ahora, capa.id, r.archivo, r.nombre, r.duracion, medio?.duracion || r.duracion))
        onAviso('Listo: el sonido de la capa quedó en la pista de sonidos. Muévelo o recórtalo aparte.')
      } catch (error) {
        onAviso(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
      } finally {
        setSeparando(false)
      }
      return
    }
    const lista = pedidos.map((id) => timeline.clips.find((x) => x.id === id)).filter((c): c is NonNullable<typeof c> => !!c)
    if (!lista.length || separando) return
    const conRampa = lista.filter((c) => c.rampa)
    if (conRampa.length === lista.length) {
      onAviso('Ese clip tiene una rampa de velocidad: quítala (o ponle una velocidad fija) para separar su sonido.')
      return
    }
    setSeparando(true)
    try {
      const sacados: { c: (typeof lista)[number]; r: Awaited<ReturnType<typeof window.recorte.extraerAudio>> }[] = []
      for (const c of lista.filter((x) => !x.rampa)) {
        sacados.push({ c, r: await window.recorte.extraerAudio(proyecto.id, c.fuente, c.entrada, c.salida, c.velocidad ?? 1) })
      }
      // Sobre la timeline de ahora (no la de antes de esperar), para no pisar lo que se cambió mientras tanto; solo a los
      // clips que siguen igual.
      let tl = timelineRef.current
      let n = 0
      for (const { c, r } of sacados) {
        const ahora = tl.clips.find((x) => x.id === c.id)
        if (ahora && !ahora.rampa && ahora.fuente === c.fuente && ahora.entrada === c.entrada && ahora.salida === c.salida && (ahora.velocidad ?? 1) === (c.velocidad ?? 1)) {
          tl = separarAudio(tl, c.id, r.archivo, r.nombre, r.duracion)
          n += 1
        }
      }
      if (tl !== timelineRef.current) historial.aplicar(tl)
      const cambiados = sacados.length - n
      if (n === 0) {
        onAviso('No separé el sonido: el clip cambió mientras se sacaba. Vuelve a intentarlo.')
        return
      }
      onAviso(
        `Listo: ${n === 1 ? 'el sonido quedó' : `el sonido de los ${n} clips quedó`} aparte en la pista de sonidos. Muévelo o recórtalo sin tocar la imagen` +
          (conRampa.length ? ` (${conRampa.length} con rampa de velocidad no se separaron).` : '. Clic derecho en él: «Volver a unir al video».') +
          (cambiados ? ` ${cambiados === 1 ? 'Un clip' : `${cambiados} clips`} cambió mientras tanto y no se separó: vuelve a intentarlo.` : '')
      )
    } catch (error) {
      onAviso(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
    } finally {
      setSeparando(false)
    }
  }
  /** Anidar: los clips seguidos elegidos pasan a ser uno (renderizado), con los de dentro guardados para desanidar. */
  const [anidando, setAnidando] = useState(false)
  async function anidar(ids: string[]) {
    const indices = clipsSeguidos(timeline, ids)
    if (!indices || anidando) {
      if (!indices) onAviso('Para anidar, elige dos o más clips seguidos de la pista de video (Ctrl + clic).')
      return
    }
    setAnidando(true)
    try {
      const r = await window.recorte.anidar(proyecto.id, indices.map((i) => timeline.clips[i]))
      onMedios(r.project.medios ?? [])
      const hecho = anidarClips(timeline, ids, r.medio, r.duracion)
      historial.aplicar(hecho.timeline)
      onAviso(`Listo: ${indices.length} clips quedaron en uno. Puedes desanidarlo cuando quieras.`)
    } catch (error) {
      onAviso(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
    } finally {
      setAnidando(false)
    }
  }
  /** Exportar cuadro: el cuadro del cabezal, con todo lo de encima, como PNG en la carpeta de videos. */
  const [sacandoCuadro, setSacandoCuadro] = useState(false)
  async function exportarCuadro() {
    if (sacandoCuadro) return
    setSacandoCuadro(true)
    try {
      const r = await window.recorte.exportarCuadro(proyecto.id, timeline, reproductor.tiempo)
      onAviso(r.ok && r.archivo ? `Guardé el cuadro en ${r.archivo}` : (r.error ?? 'No pude guardar el cuadro.'))
    } catch (error) {
      onAviso(error instanceof Error ? error.message : String(error))
    } finally {
      setSacandoCuadro(false)
    }
  }
  /** Estabiliza el clip: su tramo sale estable a la biblioteca y el clip pasa a usarlo, con sus ajustes y sus claves. */
  const [estabilizando, setEstabilizando] = useState<string | null>(null)
  /** Las ventanas de Flow: movimiento de cámara para una imagen y efectos para un clip. */
  const [camaraDe, setCamaraDe] = useState<MedioProyecto | null>(null)
  const [editarImgDe, setEditarImgDe] = useState<MedioProyecto | null>(null)
  const [efectosDe, setEfectosDe] = useState<{ clip: string; inicio: number; fin: number; apertura: number } | null>(null)
  const aperturas = useRef(0)
  // Si la timeline cambia por fuera con «Efectos» abierto (el clip se movió o ya no está), la ventana se cierra: no aplica a otro tramo.
  useEffect(() => {
    if (!efectosDe) return
    const t = tramos(timeline).find((x) => x.clip.id === efectosDe.clip)
    if (!t || Math.abs(t.inicio - efectosDe.inicio) > 0.001 || Math.abs(t.fin - efectosDe.fin) > 0.001) {
      setEfectosDe(null)
      onAviso('El clip cambió mientras tenías «Efectos» abierto: ábrelo de nuevo para aplicar al tramo de ahora.')
    }
  }, [timeline, efectosDe, onAviso])
  async function estabilizar(clipId: string) {
    const c = timeline.clips.find((x) => x.id === clipId)
    if (!c || estabilizando) return
    setEstabilizando(clipId)
    try {
      const r = await window.recorte.estabilizar(proyecto.id, c.fuente, c.entrada, c.salida)
      onMedios(r.project.medios ?? [])
      historial.aplicar(cambiarATramo(timeline, clipId, r.medio, r.desde))
      onAviso('Listo: el clip quedó estabilizado (con los bordes un poco recortados). El original sigue en la biblioteca.')
    } catch (error) {
      onAviso(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
    } finally {
      setEstabilizando(null)
    }
  }
  /**
   * Separa a la persona del fondo del clip: su recorte (tal como se ve el clip) queda encima de él, en la pista 3. Lo
   * que vaya en las pistas 1 y 2 y los textos «detrás» se ven por detrás de ella.
   */
  const [recortandoPersona, setRecortandoPersona] = useState<{ clip: string; pct: number } | null>(null)
  async function separarPersona(clipId: string) {
    if (recortandoPersona || !timeline.clips.some((x) => x.id === clipId)) return
    setRecortandoPersona({ clip: clipId, pct: 0 })
    const dejar = window.recorte.onProgreso((p) => {
      if (p.id === proyecto.id && p.fase === 'persona') setRecortandoPersona({ clip: clipId, pct: p.pct })
    })
    try {
      const r = await window.recorte.recortarPersona(proyecto.id, timeline, clipId)
      onMedios(r.project.medios ?? [])
      const medios = { principal: proyecto.source.duration, ...duracionesDeMedios(r.project.medios) }
      // Una por clip: si ya tenía, se cambia por la nueva.
      const sinVieja = (timeline.capas ?? []).filter((c) => c.persona?.clip === clipId).reduce((t, c) => borrarCapa(t, c.id), timeline)
      const hecho = anadirCapa(sinVieja, { fuente: r.medio, inicio: r.inicio, duracion: r.duracion, x: 0.5, y: 0.5, ancho: 1, pista: 3, persona: { clip: clipId } }, medios)
      if (hecho.timeline === sinVieja) throw new Error('No pude poner el recorte en la timeline.')
      historial.aplicar(hecho.timeline)
      onAviso('Listo: la persona quedó encima de su clip. Marca «Detrás de la persona» en un texto, o pon algo en las pistas 1 o 2, y se verá por detrás de ella.')
    } catch (error) {
      onAviso(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
    } finally {
      dejar()
      setRecortandoPersona(null)
    }
  }
  /** Recorta el objeto de la zona «Recortar» del clip (rotoscopia por clic): queda encima del clip, con transparencia. */
  async function recortarObjeto(clipId: string) {
    if (recortandoPersona || !timeline.clips.some((x) => x.id === clipId)) return
    setRecortandoPersona({ clip: clipId, pct: 0 })
    const dejar = window.recorte.onProgreso((p) => {
      if (p.id === proyecto.id && p.fase === 'persona') setRecortandoPersona({ clip: clipId, pct: p.pct })
    })
    try {
      const r = await window.recorte.recortarObjeto(proyecto.id, timeline, clipId)
      onMedios(r.project.medios ?? [])
      const medios = { principal: proyecto.source.duration, ...duracionesDeMedios(r.project.medios) }
      const z = timeline.clips.find((x) => x.id === clipId)?.zonas?.find((x) => x.modo === 'recortar')
      const clave = z ? `${z.x.toFixed(2)},${z.y.toFixed(2)}` : undefined
      const hecho = anadirCapa(timeline, { fuente: r.medio, inicio: r.inicio, duracion: r.duracion, x: 0.5, y: 0.5, ancho: 1, pista: 3, roto: { clip: clipId, ...(clave ? { clave } : {}) } }, medios)
      if (hecho.timeline === timeline) throw new Error('No pude poner el objeto recortado en la timeline.')
      historial.aplicar(hecho.timeline)
      onAviso('Listo: el objeto quedó recortado encima del clip. Marca «Detrás de la persona» en un texto, o pon algo en las pistas 1 o 2, y se verá por detrás de él.')
    } catch (error) {
      onAviso(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
    } finally {
      dejar()
      setRecortandoPersona(null)
    }
  }
  /** Cambia el cielo del clip: el clip con el cielo nuevo queda encima del original. */
  async function cambiarCielo(clipId: string, cielo: string) {
    if (recortandoPersona || !timeline.clips.some((x) => x.id === clipId)) return
    setRecortandoPersona({ clip: clipId, pct: 0 })
    const dejar = window.recorte.onProgreso((p) => {
      if (p.id === proyecto.id && p.fase === 'persona') setRecortandoPersona({ clip: clipId, pct: p.pct })
    })
    try {
      const r = await window.recorte.cambiarCielo(proyecto.id, timeline, clipId, cielo)
      onMedios(r.project.medios ?? [])
      const medios = { principal: proyecto.source.duration, ...duracionesDeMedios(r.project.medios) }
      const sinVieja = (timeline.capas ?? []).filter((c) => c.cielo?.clip === clipId).reduce((t, c) => borrarCapa(t, c.id), timeline)
      const hecho = anadirCapa(sinVieja, { fuente: r.medio, inicio: r.inicio, duracion: r.duracion, x: 0.5, y: 0.5, ancho: 1, pista: 3, cielo: { clip: clipId } }, medios)
      if (hecho.timeline === sinVieja) throw new Error('No pude poner el cielo nuevo en la timeline.')
      historial.aplicar(hecho.timeline)
      onAviso('Listo: el cielo ya es otro. Si cambias el recorte o el color del clip, vuelve a pedirlo.')
    } catch (error) {
      onAviso(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
    } finally {
      dejar()
      setRecortandoPersona(null)
    }
  }
  /** Borra el objeto de la zona «Borrar» del clip: el clip sin él queda encima del original. */
  async function borrarObjeto(clipId: string) {
    if (recortandoPersona || !timeline.clips.some((x) => x.id === clipId)) return
    setRecortandoPersona({ clip: clipId, pct: 0 })
    const dejar = window.recorte.onProgreso((p) => {
      if (p.id === proyecto.id && p.fase === 'persona') setRecortandoPersona({ clip: clipId, pct: p.pct })
    })
    try {
      const r = await window.recorte.borrarObjeto(proyecto.id, timeline, clipId)
      onMedios(r.project.medios ?? [])
      const medios = { principal: proyecto.source.duration, ...duracionesDeMedios(r.project.medios) }
      const sinVieja = (timeline.capas ?? []).filter((c) => c.borrado?.clip === clipId).reduce((t, c) => borrarCapa(t, c.id), timeline)
      const hecho = anadirCapa(sinVieja, { fuente: r.medio, inicio: r.inicio, duracion: r.duracion, x: 0.5, y: 0.5, ancho: 1, pista: 3, borrado: { clip: clipId } }, medios)
      if (hecho.timeline === sinVieja) throw new Error('No pude poner el clip sin el objeto en la timeline.')
      historial.aplicar(hecho.timeline)
      onAviso('Listo: el objeto ya no está. Si cambias el recorte o el color del clip, vuelve a pulsar «Borrar lo marcado».')
    } catch (error) {
      onAviso(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
    } finally {
      dejar()
      setRecortandoPersona(null)
    }
  }
  async function congelar() {
    const u = ubicar(timeline, reproductor.tiempo)
    if (!u || congelando) return
    if (u.clip.fuente !== 'principal' && proyecto.medios?.find((m) => m.id === u.clip.fuente)?.tipo !== 'video') {
      onAviso('Ese clip ya es una imagen quieta.')
      return
    }
    setCongelando(true)
    try {
      const r = await window.recorte.congelarCuadro(proyecto.id, u.clip.fuente, u.tFuente)
      onMedios(r.project.medios ?? [])
      const puesto = insertarClip(timeline, { fuente: r.medio, entrada: 0, salida: 2 }, reproductor.tiempo)
      const { zoom, cx, cy, ...resto } = u.clip.ajustes ?? {}
      const ajustes = { ...resto, ...(zoom !== undefined ? { zoom } : {}), ...(cx !== undefined ? { cx } : {}), ...(cy !== undefined ? { cy } : {}) }
      historial.aplicar(Object.keys(ajustes).length ? ajustarClip(puesto.timeline, puesto.id, ajustes) : puesto.timeline)
      onAviso('Listo: el cuadro quedó congelado 2 s en el cabezal. Alárgalo o acórtalo arrastrando su borde.')
    } catch (error) {
      onAviso(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
    } finally {
      setCongelando(false)
    }
  }

  /**
   * Anima la imagen de una capa (o la devuelve quieta): la animación entra a la biblioteca y la capa pasa a
   * usarla, un poco más ancha porque la animación trae margen alrededor. La imagen original se guarda.
   */
  async function animarCapa(capaId: string, tipo: TipoAnimar | BucleCapa | null) {
    const capa = timeline.capas?.find((c) => c.id === capaId)
    if (!capa || quitandoFondo) return
    const base = capa.animada?.base ?? capa.fuente
    const anchoBase = capa.animada ? capa.ancho / escalaAnimada(capa) : capa.ancho
    const sinVideo = capa.animada ? { fuente: base, animada: undefined, ancho: anchoBase } : {}
    if (!tipo) {
      if (capa.animada || capa.bucle) historial.aplicar(cambiarCapa(timeline, capaId, { ...sinVideo, bucle: undefined }, duraciones))
      return
    }
    // Flota, se balancea o late: en vivo, sobre la misma imagen (sin hacer un video). Se mece desde abajo, como alguien de pie.
    if (BUCLES_CAPA.some((b) => b.id === tipo)) {
      const desdeAbajo = tipo === 'balanceo' && !capa.ancla && anclaDe({ ...capa, ancla: { x: 0.5, y: 1 } }) ? { ancla: { x: 0.5, y: 1 } } : {}
      historial.aplicar(cambiarCapa(timeline, capaId, { ...sinVideo, ...desdeAbajo, bucle: { tipo: tipo as BucleCapa, ...(capa.bucle?.fuerza !== undefined ? { fuerza: capa.bucle.fuerza } : {}) } }, duraciones))
      return
    }
    setQuitandoFondo(true)
    try {
      const r = await window.recorte.animarImagen(proyecto.id, base, tipo as TipoAnimar)
      onMedios(r.project.medios ?? [])
      const largo = r.project.medios?.find((m) => m.id === r.medio)?.duracion ?? 4
      historial.aplicar(
        cambiarCapa(timeline, capaId, { fuente: r.medio, bucle: undefined, animada: { tipo: tipo as TipoAnimar, base, escala: r.escala || escalaAnimada({}) }, ancho: Math.min(2, anchoBase * (r.escala || escalaAnimada({}))) }, { ...duraciones, [r.medio]: largo })
      )
      onAviso(r.avisos?.length ? r.avisos.join(' ') : 'Listo: la capa ya se mueve. Vuelve a «Quieta» cuando quieras.')
    } catch (error) {
      onAviso(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
    } finally {
      setQuitandoFondo(false)
    }
  }

  type Destino = { id: string; tipo: 'clip' | 'capa'; original: string; tramo: number; duracion: number }
  const archivoReemplazo = useRef<HTMLInputElement>(null)
  const destinoReemplazo = useRef<Destino | null>(null)
  const seleccionArchivo = useRef(0)
  const [reemplazo, setReemplazo] = useState<(Destino & { archivo: File }) | null>(null)

  function cambiarArchivo(id: string, tipo: 'clip' | 'capa' = 'clip') {
    if (agregando || reemplazo) return
    const clip = timeline.clips.find(c => c.id === id)
    const capa = timeline.capas?.find(c => c.id === id)
    if (tipo === 'clip' && clip && !clip.anidado && !timeline.pistas?.video?.bloqueada) {
      destinoReemplazo.current = { tipo, id, original: JSON.stringify(clip), tramo: clip.salida - clip.entrada, duracion: largo(clip) }
    } else if (tipo === 'capa' && capa && capaReemplazable(capa) && !capa.bloqueado &&
        !timeline.pistas?.[esDebajo(capa) ? 'debajo' : 'encima']?.bloqueada) {
      destinoReemplazo.current = { tipo, id, original: JSON.stringify(capa), tramo: capa.duracion, duracion: capa.duracion }
    } else {
      onAviso('Elige un clip de video o imagen desbloqueado. Para una secuencia anidada, desanídala primero.')
      return
    }
    reproductor.pausar()
    archivoReemplazo.current?.click()
  }

  async function confirmarReemplazo(entrada: number) {
    if (!reemplazo) return
    const { archivo, id, tipo, original } = reemplazo
    const ruta = window.recorte.rutaDeArchivo(archivo)
    if (!ruta) throw new Error('Vuelve a elegir el archivo desde este equipo.')
    function validar() {
      const tl = timelineRef.current
      const actual = tipo === 'clip' ? tl.clips.find(c => c.id === id) : tl.capas?.find(c => c.id === id)
      if (JSON.stringify(actual) !== original) throw new Error('El clip cambió. Cancela y vuelve a seleccionarlo.')
      return tl
    }
    const antes = validar()
    if (cambiarFuente(antes, id, 'vista', entrada + reemplazo.tramo, entrada, tipo) === antes) {
      throw new Error('Revisa el bloqueo de la pista o elige una entrada posterior para conservar la rampa de velocidad.')
    }
    const r = await window.recorte.importarRutas(proyecto.id, [ruta])
    const medio = r.project.medios?.find(m => m.id === r.agregados[0])
    if (!medio) throw new Error('No pude importar el archivo seleccionado.')
    onMedios(r.project.medios ?? [])
    const tl = validar()
    const nueva = cambiarFuente(tl, id, medio.id, medio.tipo === 'imagen' ? MAX_IMAGEN : medio.duracion, entrada, tipo)
    if (nueva === tl) throw new Error('Comprueba el bloqueo de la pista y la duración del archivo.')
    historial.aplicar(nueva)
    setReemplazo(null)
  }

  /** Agrega varios archivos a la biblioteca y los pone al final de la timeline. */
  async function agregarMedios() {
    if (agregando) return
    setAgregando(true)
    try {
      const r = await window.recorte.agregarMedios(proyecto.id)
      if (!r) return
      onMedios(r.project.medios ?? [])
      let tl = timeline
      for (const mid of r.agregados) {
        const m = r.project.medios?.find((x) => x.id === mid)
        if (!m) continue
        tl = insertarClip(tl, { fuente: m.id, entrada: 0, salida: m.tipo === 'imagen' ? DURACION_IMAGEN : m.duracion }).timeline
      }
      if (tl !== timeline) historial.aplicar(tl)
      onAviso(
        `${r.agregados.length} ${r.agregados.length === 1 ? 'archivo agregado' : 'archivos agregados'} al final de la timeline.` +
          (r.fallos.length ? ` No pude leer: ${r.fallos.join(', ')}.` : '')
      )
    } catch (error) {
      onAviso(`No pude agregarlos: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setAgregando(false)
    }
  }

  async function quitarMedio(m: MedioProyecto) {
    try {
      await onQuitarMedio(m.id)
      const actual = puente.current
      if (actual?.proyecto?.id !== proyecto.id) return
      const t = actual.timeline
      const usado = t.clips.some(c => c.fuente === m.id) || t.capas?.some(c => c.fuente === m.id)
      if (usado) actual.aplicar(quitarFuente(t, m.id))
      onAviso(`Quité «${m.nombre}» del proyecto. El archivo sigue en tu equipo.${usado ? ' Ctrl+Z recupera el medio y sus pistas.' : ''}`)
    } catch (error) {
      onAviso(`No pude quitarlo: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  puente.current = {
    timeline,
    proyecto,
    tiempo: reproductor.tiempo,
    elegido,
    guardar: onGuardar,
    aplicar: nueva => {
      reproductor.pausar()
      historial.aplicar(nueva)
      setElegido(null)
      if (reproductor.tiempo >= duracionTimeline(nueva)) reproductor.buscar(0)
    },
    deshacer: historial.deshacer
  }

  // Dónde está el usuario (el cabezal y lo elegido), para que el agente lo sepa sin que se lo digan: lo lee el chat y
  // el MCP de Obsicut (ver_proyecto). Se manda al cambiar, con el cabezal redondeado a la décima.
  const donde = describirDonde(timeline, Math.round(reproductor.tiempo * 10) / 10, elegido, nombreDe)
  useEffect(() => {
    const t = setTimeout(() => void window.recorte.editorDonde(proyecto.id, donde).catch(() => {}), 300)
    return () => clearTimeout(t)
  }, [proyecto.id, donde])

  /** Reemplaza la timeline entera (todo el material de nuevo): se puede deshacer. */
  function llevarATimeline(nueva: Timeline) {
    reproductor.pausar()
    historial.aplicar(nueva)
    setElegido(null)
    reproductor.buscar(0)
  }

  // Clic derecho en el monitor.
  const [menuMonitor, abrirMenuMonitor] = useMenuContextual()
  // ===== Archivos de Windows soltados o pegados en el editor =====
  const [soltando, setSoltando] = useState(false)
  // El monitor (con su barra) a pantalla completa.
  const centroRef = useRef<HTMLElement>(null)
  const [pantallaCompleta, setPantallaCompleta] = useState(false)
  useEffect(() => {
    const al = () => setPantallaCompleta(!!document.fullscreenElement && document.fullscreenElement === centroRef.current)
    document.addEventListener('fullscreenchange', al)
    return () => document.removeEventListener('fullscreenchange', al)
  }, [])
  const alternarPantalla = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    else void centroRef.current?.requestFullscreen().catch(() => {})
  }
  /**
   * Importa archivos de fuera y los pone donde se soltaron: en la pista de video (en ese segundo), encima, en la de
   * sonidos o de música, o en el monitor (como capa, ahí mismo). Soltados en otra parte, van a la biblioteca (y los
   * audios, como sonido en el cabezal).
   */
  async function importarArchivos(archivos: File[], donde: Element | null, x: number, y: number) {
    const rutas = archivos.map((f) => window.recorte.rutaDeArchivo(f)).filter((r): r is string => Boolean(r))
    if (!rutas.length) return
    const carril = donde?.closest('.tl-carril')
    const lienzo = document.querySelector('.tl-lienzo')
    const pps = Number((lienzo as HTMLElement | null)?.dataset.pps) || 0
    const enLinea = carril && lienzo && pps ? Math.max(0, (x - lienzo.getBoundingClientRect().left) / pps) : reproductor.tiempo
    const monitor = donde?.closest('.monitor')
    try {
      const r = await window.recorte.importarRutas(proyecto.id, rutas)
      onMedios(r.project.medios ?? [])
      const nuevos = (r.project.medios ?? []).filter((m) => r.agregados.includes(m.id))
      const dur: Record<string, number> = { ...duraciones, ...Object.fromEntries(nuevos.map((m) => [m.id, m.tipo === 'imagen' ? MAX_IMAGEN : m.duracion])) }
      let tl = timeline
      let t = enLinea
      for (const m of nuevos) {
        if (carril?.classList.contains('video')) {
          tl = insertarClip(tl, { fuente: m.id, entrada: 0, salida: m.tipo === 'imagen' ? DURACION_IMAGEN : m.duracion }, t).timeline
          t += m.tipo === 'imagen' ? DURACION_IMAGEN : m.duracion
        } else if (carril?.classList.contains('encima') || monitor) {
          const cuadro = document.querySelector('.monitor-cuadro')?.getBoundingClientRect()
          const px = monitor && cuadro ? Math.max(0, Math.min(1, (x - cuadro.left) / cuadro.width)) : 0.5
          const py = monitor && cuadro ? Math.max(0, Math.min(1, (y - cuadro.top) / cuadro.height)) : 0.5
          tl = capaNueva(tl, m.id, m.tipo, monitor ? reproductor.tiempo : t, dur, px, py).timeline
        }
      }
      for (const a of r.audios) {
        if (carril?.classList.contains('musica')) tl = ponerMusica(tl, musicaNueva(a.archivo, a.nombre, tl.musica))
        else tl = anadirSonido(tl, { inicio: carril?.classList.contains('sonidos') ? enLinea : reproductor.tiempo, duracion: a.duracion, largo: a.duracion, archivo: a.archivo, nombre: a.nombre, volumen: 1 }).timeline
      }
      if (tl !== timeline) historial.aplicar(tl)
      const partes = [
        nuevos.length ? `${nuevos.length} ${nuevos.length === 1 ? 'archivo' : 'archivos'} a la biblioteca` : '',
        r.audios.length ? `${r.audios.length} ${r.audios.length === 1 ? 'audio' : 'audios'} a ${carril?.classList.contains('musica') ? 'la música' : 'los sonidos'}` : ''
      ].filter(Boolean)
      onAviso(`${partes.length ? `Listo: ${partes.join(' y ')}.` : 'No pude agregar esos archivos.'}${r.fallos.length ? ` No pude leer: ${r.fallos.join(', ')}.` : ''}`)
    } catch (error) {
      onAviso(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
    }
  }
  // Pegar archivos copiados en el Explorador (Ctrl+V): van a la biblioteca (o a los sonidos) y al cabezal.
  const pegarRef = useRef<(e: ClipboardEvent) => void>(() => {})
  pegarRef.current = (e: ClipboardEvent) => {
    if (e.defaultPrevented || hayModalAbierto()) return
    const el = e.target as HTMLElement | null
    if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA'].includes(el.tagName))) return
    const archivos = [...(e.clipboardData?.files ?? [])]
    if (!archivos.length) return
    e.preventDefault()
    void importarArchivos(archivos, document.querySelector('.tl-carril.video'), 0, 0)
  }
  useEffect(() => {
    const oyente = (e: ClipboardEvent) => pegarRef.current(e)
    window.addEventListener('paste', oyente)
    return () => window.removeEventListener('paste', oyente)
  }, [])

  const divisor = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const barra = divisor.current
    const editor = barra?.parentElement
    const tl = editor?.querySelector<HTMLElement>('.tl')
    if (!barra || !editor || !tl) return
    const observador = new ResizeObserver(() => {
      barra.setAttribute('aria-valuemax', String(maximoTL(editor)))
      barra.setAttribute('aria-valuenow', String(tl.offsetHeight))
      barra.setAttribute('aria-valuetext', `${tl.offsetHeight} píxeles de línea de tiempo`)
    })
    observador.observe(editor)
    observador.observe(tl)
    return () => observador.disconnect()
  }, [])

  function elegirVista(vista: VistaEditor) {
    setVistaEditor(vista)
    try {
      localStorage.setItem(CLAVE_VISTA, vista)
    } catch { /* La elección sigue activa durante la sesión. */ }
  }

  function guardarAlto(alto: number | null) {
    if (alto === null) return elegirVista('normal')
    setAltoTL(alto)
    elegirVista('personal')
    try {
      localStorage.setItem(CLAVE_ALTO_TL, String(alto))
    } catch { /* La distribución sigue activa durante la sesión. */ }
  }

  function ajustarDivisor(e: React.KeyboardEvent<HTMLDivElement>) {
    const editor = e.currentTarget.parentElement
    if (!editor) return
    const actual = editor.querySelector<HTMLElement>('.tl')?.offsetHeight ?? MIN_TL
    const max = maximoTL(editor)
    const paso = e.shiftKey ? 60 : 16
    const destino = { ArrowUp: actual + paso, ArrowDown: actual - paso, Home: max, End: MIN_TL, Enter: null }[e.key]
    if (destino === undefined) return
    e.preventDefault()
    guardarAlto(destino === null ? null : Math.min(max, Math.max(MIN_TL, destino)))
  }

  function arrastrarDivisor(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    const barra = e.currentTarget
    const editor = barra.parentElement
    if (!editor) return
    e.preventDefault()
    barra.setPointerCapture(e.pointerId)
    const inicio = editor.querySelector<HTMLElement>('.tl')?.offsetHeight ?? MIN_TL
    const y = e.clientY
    let alto: number | undefined
    barra.onpointermove = (ev) => {
      alto = Math.round(Math.min(maximoTL(editor), Math.max(MIN_TL, inicio + y - ev.clientY)))
      setAltoTL(alto)
      setVistaEditor('personal')
    }
    barra.onlostpointercapture = () => {
      barra.onpointermove = null
      barra.onlostpointercapture = null
      if (alto !== undefined) guardarAlto(alto)
    }
  }

  const altoVista = vistaEditor === 'monitor' ? MIN_TL : vistaEditor === 'pistas' ? '100%' :
    vistaEditor === 'personal' ? altoTL : null
  return (
    <div
      className={`editor ed ${soltando ? 'soltando-archivos' : ''}`}
      data-soltar="Suéltalos en la línea de tiempo, en el monitor o en la biblioteca"
      // La cuadrícula ya descuenta los 16 px de relleno. Al ampliar se recupera el alto elegido.
      style={altoVista ? { gridTemplateRows: `minmax(0, 1fr) auto clamp(${MIN_TL}px, ${typeof altoVista === 'number' ? altoVista + 'px' : altoVista}, 100% - ${RESERVA_SUPERIOR - 16}px)` } : undefined}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        if (!soltando) setSoltando(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSoltando(false)
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return
        e.preventDefault()
        setSoltando(false)
        void importarArchivos([...e.dataTransfer.files], e.target as Element, e.clientX, e.clientY)
      }}
    >
      <input hidden type="file" ref={archivoReemplazo} accept=".mp4,.mov,.mkv,.webm,.m4v,.png,.jpg,.jpeg,.webp"
        onChange={e => {
          const archivo = e.target.files?.[0]
          e.target.value = ''
          if (archivo && destinoReemplazo.current) {
            seleccionArchivo.current++
            setReemplazo({ ...destinoReemplazo.current, archivo })
          }
        }} />
      {reemplazo && <ReemplazarClip key={seleccionArchivo.current}
        archivo={reemplazo.archivo} duracion={reemplazo.duracion} tramo={reemplazo.tramo}
        confirmar={confirmarReemplazo} cancelar={() => setReemplazo(null)} elegir={() => archivoReemplazo.current?.click()} />}
      {editarImgDe && <EditarImagenIA onGuardar={onGuardar} proyecto={proyecto} medio={editarImgDe} onCerrar={() => setEditarImgDe(null)} onAviso={onAviso} />}
      {camaraDe && <AnimarCamara proyecto={proyecto} medio={camaraDe} onCerrar={() => setCamaraDe(null)} onAviso={onAviso} />}
      {efectosDe && <EfectosVideo key={efectosDe.apertura} proyectoId={proyecto.id} clipId={efectosDe.clip} inicio={efectosDe.inicio} fin={efectosDe.fin} onCerrar={() => { const mia = efectosDe.apertura; setEfectosDe((a) => (a && a.apertura === mia ? null : a)) }} onAviso={onAviso} antesDeAplicar={async () => { if (!onGuardar()) throw new Error('Revisa el guardado antes de aplicar el efecto.') }} />}
      <div className="ed-arriba">
        <aside className="ed-panel ed-biblioteca" ref={setPanelBiblioteca} aria-label="Biblioteca" />
        <section className={`ed-centro ${pantallaCompleta ? 'is-completa' : ''}`} ref={centroRef}>
          <div
            className="ed-visor"
            onContextMenu={(e) =>
              abrirMenuMonitor(e, [
                { nombre: reproductor.reproduciendo ? 'Pausa' : 'Reproducir', atajo: 'Espacio', accion: reproductor.alternar },
                { nombre: 'Ir al principio', atajo: 'Inicio', accion: () => reproductor.buscar(0) },
                { nombre: pantallaCompleta ? 'Salir de la pantalla completa' : 'Pantalla completa', atajo: 'F', accion: alternarPantalla },
                { tipo: 'separador' },
                { tipo: 'titulo', nombre: 'Trabajo en segundo plano' },
                ...(['pausa', 'cerca', 'completo'] as const).map((modo, i) => ({
                  nombre: ['Pausado', 'Cerca del cabezal', 'Monitor y exportación'][i],
                  atajo: modoFondo === modo ? '✓' : undefined,
                  accion: () => elegirFondo(modo)
                })),
                { tipo: 'separador' },
                { nombre: 'Guardar este cuadro como imagen', atajo: 'Mayús+E', accion: () => void exportarCuadro() },
                { nombre: 'Congelar este cuadro', atajo: 'Mayús+F', accion: () => void congelar() }
              ])
            }
          >
            {menuMonitor}
            <PreparandoEditor aviso={proyecto.avisoEntrega} key={proyecto.id} proyectoId={proyecto.id} timeline={timeline} version={preparandoVersion} progreso={progreso} />
            <Monitor
              proyecto={proyecto}
              timeline={timeline}
              reproductor={reproductor}
              fuentes={fuentes}
              medios={duraciones}
              historial={historial}
              elegido={elegido}
              onElegir={elegir}
              vistaPrevia={vistaPrevia}
              varios={varios}
              onVarios={setVarios}
              gotero={goteroCapa}
              onGotero={setGoteroCapa}
              rutaGrafico={rutaGrafico}
              onRutaGrafico={elegirRutaGrafico}
              onMedios={onMedios}
              onAviso={onAviso}
            />
          </div>
          <div className="ed-transporte" ref={setPanelTransporte} />
        </section>
        <aside className="ed-panel ed-inspector" ref={setPanelInspector} aria-label="Ajustes de lo elegido" />
      </div>
      <div
        className="ed-divisor"
        role="separator"
        ref={divisor}
        tabIndex={0}
        aria-valuemin={MIN_TL}
        onKeyDown={ajustarDivisor}
        aria-orientation="horizontal"
        aria-label="Cambiar el alto de la línea de tiempo"
        title="Arrastra o usa ↑ ↓ para ajustar · doble clic o Enter para restablecer"
        onPointerDown={arrastrarDivisor}
        onDoubleClick={() => guardarAlto(null)}
      />
      <TimelineEditor
        key={proyecto.id}
        onAviso={onAviso}
        pro={pro}
        vistaPrevia={vistaPrevia}
        fps={proyecto.source.fps > 0 && proyecto.source.fps <= 60 ? proyecto.source.fps : 30}
        paneles={{ biblioteca: panelBiblioteca, inspector: panelInspector, transporte: panelTransporte }}
        distribucion={
          <select className="ed-vista" aria-label="Distribución del editor" value={vistaEditor}
            title="Distribución del editor · Arrastra el divisor para guardar tu vista personal"
            onChange={e => elegirVista(e.target.value as VistaEditor)}>
            <option value="normal">Vista normal</option>
            <option value="monitor">Más monitor</option>
            <option value="pistas">Más pistas</option>
            <option value="personal" disabled={!altoTL}>Mi vista</option>
          </select>
        }
        miniaturaDe={miniaturaDe}
        urlDe={(archivo) => mediaUrl(proyecto.id, archivo)}
        portadaDe={{ proyectoId: proyecto.id, ancho: proyecto.source.width || 1920, alto: proyecto.source.height || 1080 }}
        ondaDe={(fuente) => `onda:${proyecto.id}:${fuente}`}
        panelSubtitulos={
          <SubtitulosAnimados proyecto={proyecto} timeline={timeline} historial={historial} onMedios={onMedios} onAviso={onAviso} />
        }
        panelMedios={
          <>
            {pro && origen && fuentes[origen] && (
              <MonitorOrigen
                key={origen}
                url={fuentes[origen].url}
                nombre={origen === 'principal' ? proyecto.source.name : (proyecto.medios?.find((m) => m.id === origen)?.nombre ?? 'Video')}
                duracion={origen === 'principal' ? proyecto.source.duration : (duraciones[origen] ?? 0)}
                fps={proyecto.source.fps > 0 ? proyecto.source.fps : 30}
                onInsertar={(entrada, salida) => {
                  const r = insertarClip(timeline, { fuente: origen, entrada, salida }, reproductor.tiempo)
                  historial.aplicar(r.timeline)
                  onAviso('Insertado en el cabezal: lo que venía después se corrió.')
                }}
                onSobrescribir={(entrada, salida) => {
                  const r = sobrescribirClip(timeline, { fuente: origen, entrada, salida }, reproductor.tiempo)
                  historial.aplicar(r.timeline)
                  onAviso('Sobrescrito en el cabezal: tapó lo que había ahí.')
                }}
                onCerrar={() => setOrigen(null)}
              />
            )}
            <MediosPanel
              proyecto={proyecto}
              onVer={pro ? (fuente) => setOrigen(fuente) : undefined}
              agregando={agregando}
              onAgregar={() => void agregarMedios()}
              onPoner={(fuente, donde) => {
                const tl = poner(fuente, donde)
                if (tl !== timeline) historial.aplicar(tl)
              }}
              onQuitar={(m) => void quitarMedio(m)}
              onAnimarCamara={(m) => setCamaraDe(m)}
              onEditarImagen={(m) => setEditarImgDe(m)}
            />
            <button className="ed-fila" onClick={() => llevarATimeline(timelineInicial(proyecto.source.duration))} title="La línea de tiempo vuelve a ser el video completo">
              <Icon name="film" size={14} />
              <span>Todo el material a la línea de tiempo</span>
            </button>
            <SourceCard proyecto={proyecto} progreso={progreso} onTranscribir={onTranscribir} onPlay={() => reproductor.buscar(0)} />
          </>
        }
        pestanasExtra={[
          {
            id: 'historial',
            nombre: 'Historial',
            icono: 'undo' as const,
            contenido: (
              <PanelHistorial
                anterior={proyecto.antesDelAgente}
                historial={historial}
                version={timeline}
                nombreDe={(f) => (f === 'principal' ? proyecto.source.name : (proyecto.medios?.find((m) => m.id === f)?.nombre ?? 'medio'))}
              />
            )
          },
          {
            id: 'multicam',
            nombre: 'Cámaras',
            icono: 'film' as const,
            contenido: (
              <PanelMulticam
                timeline={timeline}
                historial={historial}
                fuentes={fuentes}
                nombres={[
                  { fuente: 'principal', nombre: proyecto.name },
                  ...(proyecto.medios ?? []).filter((m) => m.tipo === 'video').map((m) => ({ fuente: m.id, nombre: m.nombre }))
                ]}
                tiempo={reproductor.tiempo}
                reproduciendo={reproductor.reproduciendo}
                duracionDe={(f) => (f === 'principal' ? proyecto.source.duration : duraciones[f] ?? 0)}
                sincronizar={(lista) => window.recorte.sincronizar(proyecto.id, lista)}
                sonidoUnico={async (n) => {
                  const mc = timeline.multicam
                  const inicio = inicioEscenaMulticam(timeline)
                  if (!mc || inicio === null) throw new Error('El primer clip no es una de las tomas.')
                  const a = mc.angulos[n]
                  const dura = duracionTimeline(timeline)
                  const r = await window.recorte.extraerAudio(proyecto.id, a.fuente, Math.max(0, inicio + a.desfase), inicio + a.desfase + dura)
                  historial.aplicar(sonidoUnicoMulticam(timeline, r.archivo, r.nombre, r.duracion))
                }}
              />
            )
          },
          {
            id: 'graficos',
            nombre: 'Gráficos',
            icono: 'type' as const,
            contenido: (
              <PanelGraficos
                proyecto={proyecto}
                timeline={timeline}
                historial={historial}
                tiempo={reproductor.tiempo}
                capaElegida={elegido?.tipo === 'capa' ? timeline.capas?.find((c) => c.id === elegido.id) : undefined}
                onMedios={onMedios}
                onElegirCapa={(id) => elegir({ tipo: 'capa', id })}
                onAviso={onAviso}
                rutaGrafico={rutaGrafico}
                onRutaGrafico={elegirRutaGrafico}
              />
            )
          },
          {
            id: 'animadas',
            nombre: 'Animadas',
            icono: 'sparkles' as const,
            contenido: (
              <PanelPiezas
                proyecto={proyecto}
                timeline={timeline}
                historial={historial}
                tiempo={reproductor.tiempo}
                capaElegida={elegido?.tipo === 'capa' ? timeline.capas?.find((c) => c.id === elegido.id) : undefined}
                onMedios={onMedios}
                onElegirCapa={(id) => elegir({ tipo: 'capa', id })}
                onAviso={onAviso}
              />
            )
          },
          {
            id: 'modelos3d',
            nombre: '3D',
            icono: 'cubo' as const,
            contenido: <PanelModelos3d onAviso={onAviso} onAjustes={onAjustes3d} />
          },
          {
            id: 'ia',
            nombre: 'IA',
            icono: 'sparkles',
            contenido: (
              <>
                <PanelLimpieza timeline={timeline} historial={historial} transcript={proyecto.transcript} onAviso={onAviso} />
                <PanelAudio proyecto={proyecto} timeline={timeline} historial={historial} onBuscar={reproductor.buscar} onAviso={onAviso} />
              </>
            )
          }
        ]}
        timeline={timeline}
        duracionFuente={proyecto.source.duration}
        duracionDe={duracionDe}
        nombreDe={nombreDe}
        onAgregarClips={() => void agregarMedios()}
        agregandoClips={agregando}
        transcript={proyecto.transcript}
        tiempo={reproductor.tiempo}
        reproduciendo={reproductor.reproduciendo}
        onBuscar={reproductor.buscar}
        onAlternar={reproductor.alternar}
        historial={historial}
        elegido={elegido}
        onElegir={elegir}
        varios={varios}
        onVarios={setVarios}
        generarVoz={async (texto, voz, encaje) => {
          try {
            const r = await window.recorte.vozFrase(proyecto.id, { texto, ...(voz ? { voz } : {}), ...(encaje ? { encaje } : {}) })
            const aviso = avisoVozLarga(r.sobra)
            if (aviso) onAviso(aviso)
            return r
          } catch (error) {
            onAviso(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
            return null
          }
        }}
        grabarVoz={async (datos, texto) => {
          try {
            return await window.recorte.vozGrabada(proyecto.id, datos, texto)
          } catch (error) {
            onAviso(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
            return null
          }
        }}
        onMediosBiblioteca={onMedios}
        onCambiarArchivo={cambiarArchivo}
        onQuitarFondo={(capaId) => void quitarFondo(capaId)}
        gotero={goteroCapa}
        onGotero={setGoteroCapa}
        onCongelar={() => void congelar()}
        onSepararAudio={(clipId) => void separarAudioDe(clipId)}
        onPalabrasDeVoces={(archivos) => window.recorte.palabrasDeVoces(proyecto.id, archivos)}
        separando={separando}
        onAnidar={(ids) => void anidar(ids)}
        anidando={anidando}
        onExportarCuadro={() => void exportarCuadro()}
        onPantallaCompleta={alternarPantalla}
        pantallaCompleta={pantallaCompleta}
        seguirZona={(fuente, pedido) => window.recorte.seguirZona(proyecto.id, fuente, pedido)}
        pegarSuperficie={(fuente, pedido) => window.recorte.pegarSuperficie(proyecto.id, fuente, pedido)}
        buscarCaras={(tl, desde, hasta) => window.recorte.carasEnTramo(proyecto.id, tl, desde, hasta)}
        sacandoCuadro={sacandoCuadro}
        onEstabilizar={(clipId) => void estabilizar(clipId)}
        onEfectos={(clipId) => {
          const t = tramos(timeline).find((x) => x.clip.id === clipId)
          if (t) setEfectosDe({ clip: clipId, inicio: t.inicio, fin: t.fin, apertura: ++aperturas.current })
        }}
        onSepararPersona={(clipId) => void separarPersona(clipId)}
        separandoPersona={recortandoPersona}
        onRecortarObjeto={(clipId) => void recortarObjeto(clipId)}
        onCambiarCielo={(clipId, cielo) => void cambiarCielo(clipId, cielo)}
        onBorrarObjeto={(clipId) => void borrarObjeto(clipId)}
        estabilizando={estabilizando}
        congelando={congelando}
        onAnimarCapa={(capaId, tipo) => void animarCapa(capaId, tipo)}
        quitandoFondo={quitandoFondo}
        medios={(proyecto.medios ?? []).map((m) => ({ id: m.id, nombre: m.nombre, tipo: m.tipo, conAudio: m.conAudio, ...(m.ancho && m.alto ? { ancho: m.ancho, alto: m.alto } : {}), ...(m.generado ? { generado: m.generado } : {}) }))}
        duraciones={duraciones}
        ponerSonido={async (incluido) => {
          const r = await window.recorte.ponerSonido(proyecto.id, incluido)
          if (r && !r.ok) onAviso(r.error ?? 'No pude poner el sonido.')
          return r?.ok && r.sonido ? r.sonido : null
        }}
        importarLut={async () => {
          const r = await window.recorte.importarLut(proyecto.id)
          if (r && !r.ok) onAviso(r.error ?? 'No pude cargar el LUT.')
          return r?.ok && r.lut ? r.lut : null
        }}
        importarMusica={async (pista) => {
          const r = await window.recorte.importarMusica(proyecto.id, pista)
          if (r && !r.ok) onAviso(r.error ?? 'No pude añadir la música.')
          return r?.ok && r.musica ? r.musica : null
        }}
        exportar={{
          activo: exportando,
          pct: progreso?.fase === 'exportar' ? progreso.pct : 0,
          hayTranscripcion: Boolean(proyecto.transcript?.length),
          hayArchivo: Boolean(proyecto.timelineSalida),
          vertical: proyecto.source.height > proyecto.source.width,
          modoFondo, elegirFondo,
          onPreparar: (tl, opciones) => void window.recorte.prepararExportacion(proyecto.id, tl, opciones),
          onExportar: (opciones) => {
            reproductor.pausar()
            onExportar(opciones)
          },
          onAbrir: onAbrirExportacion,
          editableActivo,
          onExportarEditable: (tl, opciones) => void exportarEditable(tl, opciones),
          destino: carpetaVideos ? `${carpetaVideos}\\${proyecto.name.replace(/[<>:"/\\|?*]/g, ' ').trim()}` : undefined
        }}
      />

    </div>
  )
}
