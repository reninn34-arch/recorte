import { separarTitulos } from '../../../shared/titulos'
import { hayModalAbierto } from '../modalEditor'
import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { faseDespliegue, pintarDespliegue } from '../../../shared/despliegue'
import type { MedioProyecto, Project } from '../../../shared/types'
import { Icon } from '../Icons'
import { mediaUrl } from '../media'
import { colorEnPunto, LienzoCroma } from './LienzoCroma'
import { LienzoLut } from './LienzoLut'
import { escenaMotorMonitor, LienzoMotor } from './LienzoMotor'
import { Medidores } from './Medidores'
import { aplicarCadena, volumenMonitor } from '../audio'
import type { VistaPrevia } from '../hooks/vistaprevia'
import { claveSalida, firmaProyecto, recorteSalida, type TramoVista } from '../../../shared/vistaprevia'
import { vistaTransicion, type CapaTransicion } from '../../../shared/transiciones'
import { estiloCapaTransicion, fondoTransicion } from '../transicionCss'
import {
  ajustesDe,
  esDebajo,
  APARECER_S,
  pasoAnimacion,
  tiemposPalabras,
  juntarExtra,
  filtrosEn,
  COLOR_PINTADO,
  partesClave,
  sinMarcas,
  capaNueva,
  estadoCapa,
  aplicarParalaje,
  camaraEn,
  referenciaParalaje,
  DESENFOQUE_MAX,
  desenfoqueCapaEn,
  volumenClipEn,
  sonidoDe,
  desenfoqueDeCampo,
  TIPO_ARRASTRE_MEDIO,
  cambiarCapa,
  cambiarTexto,
  capasDebajoEn,
  hayCapasDebajo,
  capasEn,
  FUENTES_TEXTO,
  textosEn,
  tramos,
  ubicarEnTramos,
  VOLUMEN_SONIDO,
  gananciaFundido,
  type CapaTL,
  type FiltrosTL,
  type SonidoTL,
  type TextoTL,
  type Timeline,
  timelineActiva,
  filtroColorCss,
  RESPLANDOR_RADIO,
  RESPLANDOR_UMBRAL,
  RGB_CLIP,
  curvasColor,
  hayMovimiento,
  ajustesDeCapa,
  CROMA_INICIAL,
  zonaEnPixeles,
  zonaEn,
  cambiarZonas,
  type ZonaTL,
  DESENFOQUE_CLIP,
  ajustesEn,
  ponerClaveCapa,
  CAPA_SUBTITULOS,
  letraOscura,
  MODOS_FUSION,
  curvasDeClip,
  normalizarRecorte,
  marcoCapa,
  SOMBRA_CAPA,
  porPalabras,
  letraDe,
  anclaDe,
  salidaTexto,
  bucleTexto,
  textoEn,
  cambiarTextoEn,
  DESENFOQUE_TEXTO,
  FUENTE_NEGRO,
  FUENTE_PRINCIPAL,
  type RecorteCapa
} from '../../../shared/timeline'
import { esquinasEn as esquinasCapaEn, moverEsquinas } from '../../../shared/timeline'
import { esquinasValidas, matrizCss, type Punto2 } from '../../../shared/perspectiva'
import { useMusica, useSincronizar, useTamano, useVoces, type FuentesVista, type Historial, type Reproductor } from '../hooks/timeline'
import type { Elegido } from './TimelineEditor'
import { centroEnCuadro, estiloMedioCapa } from '../rotulos'
import { cssLetras, Rotulo, tamLetraRotulo } from './Rotulo'
import { cajaEnCuadro, imanEje, objetivosIman, ZONA_ACCION, ZONA_TITULO, type Caja, type TipoGuia } from '../guias'
import { anclaTexto, moverPiezas, type Pieza } from '../grupo'
import { arrastreEnCapa, cajasDeCapas, capaEnPunto, capaEnRuta, conCapaCambiada, tamanoDibujo, zonasCristal, type Grafico, type RutaCapa } from '../../../shared/grafico'
import { redibujarGrafico } from '../redibujarGrafico'

/** Lo que se está moviendo en el monitor, antes de soltarlo: su sitio y su ancho. */
type Borrador = {
  tipo: 'capa' | 'texto'
  id: string
  x: number
  y: number
  ancho?: number
  fin?: boolean
  /** Girando: el giro nuevo (grados). */
  giro?: number
  /** Agrandando un texto: su tamaño nuevo. */
  tamano?: number
  /** Recortando una capa: su recorte nuevo. */
  recorte?: RecorteCapa
} | null

/** Lo que hace un arrastre: mover, cambiar el tamaño (desde una esquina), girar o recortar un lado. */
type ModoArrastre = 'mover' | 'ancho' | 'giro' | 'recorte-izq' | 'recorte-der' | 'recorte-arriba' | 'recorte-abajo'

/** El giro elegido con el ratón: con Mayús, de 15 en 15; si no, se pega a 0, 90, 180 y −90 cuando está cerca. */
/** Un color #rrggbb con transparencia, para CSS. */
function conAlfa(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
}

function giroConIman(grados: number, mayus: boolean): number {
  let g = ((((grados + 180) % 360) + 360) % 360) - 180
  if (mayus) g = Math.round(g / 15) * 15
  else {
    const recto = Math.round(g / 90) * 90
    if (Math.abs(g - recto) < 3) g = recto
  }
  return Math.round((g === -180 ? 180 : g) * 10) / 10
}

/** A menos de estos píxeles de una guía (un borde, el centro, un tercio, la zona segura, otra capa), se pega a ella. */
const IMAN_PX = 6

function useOpcionMonitor(clave: string, inicial = false) {
  const [activo, cambiar] = useState(() => {
    try {
      const valor = localStorage.getItem(clave)
      return valor === null ? inicial : valor === '1'
    } catch {
      return inicial
    }
  })
  function alternar() {
    cambiar(!activo)
    try {
      localStorage.setItem(clave, activo ? '0' : '1')
    } catch {
      // Sin almacenamiento, la opción se conserva durante esta sesión.
    }
  }
  return [activo, alternar] as const
}

/** Las guías que se ven mientras se arrastra algo: verticales (x) y horizontales (y). */
type Guias = { v: { v: number; tipo: TipoGuia }[]; h: { v: number; tipo: TipoGuia }[] }
const SIN_GUIAS: Guias = { v: [], h: [] }

/**
 * El monitor: la timeline sin renderizar. Dentro, un cuadro con la forma del video final donde
 * van las capas encima y los rótulos; se eligen con un clic y se mueven arrastrándolos (como en
 * la exportación, su sitio es una fracción del cuadro).
 */
/**
 * Los últimos cuadros de los clips que salen en cada transición (los hace el proceso principal, con todo su color):
 * se prepara la transición actual y se anticipan como máximo los dos clips siguientes.
 */
function useCuadrosSalida(proyecto: Project, timeline: Timeline, actual: number, pausa: boolean): { listas: Record<string, string>; clave: (indice: number) => string | null } {
  const [listas, setListas] = useState<Record<string, string>>({})
  const pedidas = useRef(new Set<string>())
  const fps = proyecto.source.fps > 0 && proyecto.source.fps <= 60 ? proyecto.source.fps : 30
  const firma = useMemo(() => firmaProyecto(proyecto), [proyecto.source, proyecto.medios])
  const clave = useCallback((indice: number) => claveSalida(timeline, indice, firma, fps), [timeline, firma, fps])
  useEffect(() => {
    if (!window.recorte?.vistaSalida) return
    let vigente = true
    async function preparar() {
      for (let i = Math.max(1, actual); vigente && i <= actual + (pausa ? 0 : 2) && i < timeline.clips.length; i++) {
        const k = claveSalida(timeline, i, firma, fps)
        if (!k || pedidas.current.has(k)) continue
        pedidas.current.add(k)
        const recorte = recorteSalida(timeline, i)
        try {
          const r = await window.recorte.vistaSalida(proyecto.id, recorte, recorte.clips.length - 1)
          if (r?.clave === k) setListas(x => ({ ...x, [k]: r.archivo }))
          else pedidas.current.delete(k)
        } catch { pedidas.current.delete(k) }
      }
    }
    const id = window.setTimeout(() => void preparar(), timeline.clips[actual]?.fundido ? 40 : 350)
    return () => { vigente = false; clearTimeout(id) }
  }, [timeline, proyecto.id, firma, fps, actual, pausa])
  return { listas, clave }
}

/** Sin WebGL, reduce el fotograma de salida a una muestra por celda. */
function ImagenTarjeta({ src, fase }: { src: string; fase: number }) {
  const foto = useRef<HTMLImageElement>(null)
  const lienzo = useRef<HTMLCanvasElement>(null)
  const pintar = () => {
    const img = foto.current, canvas = lienzo.current
    if (!img?.naturalWidth || !canvas) return
    const escala = Math.min(1, 1600 / img.naturalWidth)
    const w = Math.round(img.naturalWidth * escala), h = Math.round(img.naturalHeight * escala)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    const ctx = canvas.getContext('2d')
    if (ctx) pintarDespliegue(ctx, img, fase)
  }
  useLayoutEffect(pintar, [fase, src])
  return <>
    <img ref={foto} src={src} alt="" draggable={false} crossOrigin="anonymous" data-fuente-capa=""
      style={fase < 1 ? { visibility: 'hidden' } : undefined} onLoad={pintar} />
    {fase < 1 && <canvas ref={lienzo} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />}
  </>
}

function SalidaPixelada({ src, capa, ancho, ajuste }: {
  src: string; capa: CapaTransicion; ancho: number; ajuste: 'contain' | 'cover' | 'fill'
}) {
  const { columnas, filas, q } = capa.mosaico!
  const foto = useRef<HTMLImageElement>(null)
  const bloques = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const img = foto.current!
    const ctx = bloques.current!.getContext('2d')
    function dibujar() {
      if (!ctx || !img.naturalWidth) return
      const sx = columnas / img.naturalWidth, sy = filas / img.naturalHeight
      const escala = ajuste === 'cover' ? Math.max(sx, sy) : Math.min(sx, sy)
      const w = ajuste === 'fill' ? columnas : img.naturalWidth * escala
      const h = ajuste === 'fill' ? filas : img.naturalHeight * escala
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, columnas, filas)
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, (columnas - w) / 2, (filas - h) / 2, w, h)
    }
    dibujar()
    img.addEventListener('load', dibujar)
    return () => img.removeEventListener('load', dibujar)
  }, [src, columnas, filas, ajuste])
  return <div style={{ position: 'absolute', inset: 0, ...estiloCapaTransicion(capa, '', ancho, 0) }}>
    <img ref={foto} src={src} alt="" className="monitor-imagen" style={{ objectFit: ajuste }} />
    <canvas ref={bloques} width={columnas} height={filas} className="monitor-imagen"
      style={{ objectFit: 'fill', imageRendering: 'pixelated', opacity: Math.min(1, 6 * q) }} />
  </div>
}

export function Monitor({
  proyecto,
  timeline,
  reproductor,
  fuentes,
  medios,
  historial,
  elegido,
  onElegir,
  varios = [],
  onVarios,
  vistaPrevia,
  gotero = null,
  onGotero,
  rutaGrafico = null,
  onRutaGrafico,
  onMedios,
  onAviso
}: {
  proyecto: Project
  timeline: Timeline
  reproductor: Reproductor
  fuentes: FuentesVista
  /** Lo que dura cada medio (para validar las capas). */
  medios: Record<string, number>
  historial: Historial
  elegido: Elegido
  onElegir: (e: Elegido) => void
  /** Lo elegido de más con Ctrl o Mayús + clic (compartido con la línea de tiempo): se mueve junto. */
  varios?: NonNullable<Elegido>[]
  onVarios?: React.Dispatch<React.SetStateAction<NonNullable<Elegido>[]>>
  /** La capa a la que se le está eligiendo el color a quitar con el gotero (el próximo clic sobre ella lo elige). */
  gotero?: string | null
  onGotero?: (capa: string | null) => void
  /** Los tramos ya renderizados: al reproducir, se ve ese video en vez de componer las capas en vivo. */
  vistaPrevia?: VistaPrevia | null
  /**
   * La capa elegida dentro del gráfico de la capa elegida (compartida con el panel «Gráficos»): con ella, el monitor
   * muestra las capas del gráfico y se mueve cada una con el ratón. Doble clic en un gráfico elige la capa de ahí.
   */
  rutaGrafico?: RutaCapa | null
  onRutaGrafico?: (r: RutaCapa | null) => void
  /** Los medios nuevos (al volver a dibujar un gráfico). */
  onMedios?: (medios: MedioProyecto[]) => void
  onAviso?: (mensaje: string) => void
}) {
  // El tramo de vista previa bajo el cabezal (si ya está hecho) y el siguiente (cargado y quieto, para seguir sin pausa).
  const listo = (t?: TramoVista) => (t && t.pesado && vistaPrevia?.listas.has(t.clave) ? t : undefined)
  const iTramo = reproductor.reproduciendo && vistaPrevia ? vistaPrevia.tramos.findIndex((t) => reproductor.tiempo >= t.desde && reproductor.tiempo < t.hasta) : -1
  const vistaAhora = iTramo >= 0 ? listo(vistaPrevia!.tramos[iTramo]) : undefined
  const vistaLuego = iTramo >= 0 ? listo(vistaPrevia!.tramos[iTramo + 1]) : undefined
  // Los filtros de película bajo el cabezal: los del clip que está ahí o los de todo el video.
  const filtrosAhora = filtrosEn(timeline, reproductor.tiempo)
  const src = mediaUrl(proyecto.id, proyecto.proxy ?? 'fuente')
  const enImagen = Boolean(reproductor.imagen)
  // Lo que se ve y suena: sin las pistas ocultas o silenciadas (lo que se edita es `timeline`, entera).
  const [escritura, escribir] = useState<string | null>(null)
  // El cambio de pista de un título antiguo es provisional hasta confirmar la corrección.
  const previa = useMemo(() => escritura ? separarTitulos(timeline, proyecto.medios ?? [], proyecto.source.width, proyecto.source.height, escritura) : timeline, [timeline, escritura, proyecto])
  const vista = useMemo(() => timelineActiva(previa, { conSolo: true, marca: proyecto.brand }), [previa, proyecto.brand])
  useEffect(() => { if (reproductor.reproduciendo) escribir(null) }, [reproductor.reproduciendo])
  // Con el tramo ya renderizado, lo de encima viene en ese video: no se compone en vivo.
  // Cada texto como está ahora (con sus fotogramas clave: sitio, tamaño, giro, opacidad).
  const rotulos = vistaAhora ? [] : textosEn(vista, reproductor.tiempo).map((r) => textoEn(r, reproductor.tiempo - r.inicio))
  const tituloSeleccionado = elegido?.tipo === 'texto' ? rotulos.find(r => r.id === elegido.id) : undefined
  const tituloEditable = !reproductor.reproduciendo && !escritura && varios.length < 2 &&
    !timeline.pistas?.texto?.bloqueada && !tituloSeleccionado?.bloqueado ? tituloSeleccionado?.id : undefined
  useEffect(() => {
    if (!tituloEditable) return
    const editar = (e: KeyboardEvent) => {
      if (e.key !== 'F2' || e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || hayModalAbierto()) return
      if (e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.closest('input,textarea,select'))) return
      e.preventDefault()
      escribir(tituloEditable)
    }
    window.addEventListener('keydown', editar)
    return () => window.removeEventListener('keydown', editar)
  }, [tituloEditable])
  const vacia = timeline.clips.length === 0
  const musicaRef = useMusica(vista, reproductor, proyecto.transcript)
  const urlDe = useCallback((archivo: string) => mediaUrl(proyecto.id, archivo), [proyecto.id])
  const vocesRef = useVoces(vista, reproductor, urlDe)
  const cortes = useMemo(() => tramos(vista), [vista.clips])
  const ubicado = ubicarEnTramos(cortes, reproductor.tiempo)
  const clipActual = ubicado?.clip
  // Un clip mudo solo aporta imagen: su sonido va en las pistas de voz y música.
  useEffect(() => {
    if (reproductor.videoRef.current) reproductor.videoRef.current.muted = Boolean(clipActual?.mudo || clipActual?.rampa?.length)
  }, [clipActual?.id, clipActual?.mudo, clipActual?.rampa, reproductor.videoRef])
  const volumenClip = ubicado && clipActual ? volumenClipEn(clipActual, reproductor.tiempo - ubicado.inicio, ubicado.fin - ubicado.inicio, ubicado.tFuente) : 1
  useLayoutEffect(() => {
    if (reproductor.videoRef.current) volumenMonitor(reproductor.videoRef.current, volumenClip)
  }, [volumenClip, reproductor.videoRef, reproductor.activo, reproductor.reproduciendo])
  // La cadena de sonido del clip (mejorar voz, ecualizador, compresor) en el video que suena: la misma del MP4. El
  // contexto de audio solo arranca con un clic (al reproducir): si aún no está, se reintenta un momento después.
  const sonidoClip = clipActual ? sonidoDe(clipActual) : null
  const firmaSonido = sonidoClip ? JSON.stringify(sonidoClip) : ''
  useEffect(() => {
    const el = reproductor.videoRef.current
    if (!el || !sonidoClip) return
    let intentos = 0
    let id = 0
    const probar = () => {
      if (!aplicarCadena(el, sonidoClip) && intentos++ < 5) id = window.setTimeout(probar, 300)
    }
    probar()
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firmaSonido, reproductor.activo, reproductor.reproduciendo, reproductor.videoRef])
  // Zoom, encuadre, acercamiento y color del clip bajo el cabezal; en el render son crop,
  // zoompan y eq de FFmpeg.
  // Con fotogramas clave, los ajustes son los de este instante.
  const a = ubicado ? ajustesEn(clipActual, ubicado.tFuente) : ajustesDe(clipActual)
  const largoClip = ubicado ? ubicado.fin - ubicado.inicio : 1
  const enClip = ubicado ? reproductor.tiempo - ubicado.inicio : 0
  // La cámara del clip: zoom, acercamiento lento y paneo (el punto hacia el que se acerca se desplaza).
  const cam = camaraEn(a, enClip / Math.max(0.01, largoClip), enClip)
  const z = cam.z
  // La transición de entrada: el clip entra sobre negro (en el render, sobre el clip anterior), con su tipo
  // (fundido, barrido, zoom, desenfoque, destello, círculo).
  const tr = clipActual?.fundido && ubicado && ubicado.indice > 0 && enClip < clipActual.fundido ? vistaTransicion(clipActual.transicion, enClip / clipActual.fundido, proyecto.source.width || 1920, proyecto.source.height || 1080) : null
  // Debajo (o encima) queda el último cuadro del clip anterior, quieto y ya con su color, como en el MP4. Mientras no
  // está hecho, una foto anterior se ve tal cual y un video, en negro.
  const salidas = useCuadrosSalida(proyecto, timeline, ubicado?.indice ?? 0, vistaPrevia?.modo === 'pausa')
  const claveSale = tr && ubicado ? salidas.clave(ubicado.indice) : null
  const clipPrevio = tr && ubicado ? timeline.clips[ubicado.indice - 1] : undefined
  const salidaLista = claveSale && salidas.listas[claveSale] ? mediaUrl(proyecto.id, salidas.listas[claveSale]) : null
  const previoUrl = claveSale && salidas.listas[claveSale]
    ? mediaUrl(proyecto.id, salidas.listas[claveSale])
    : clipPrevio && fuentes[clipPrevio.fuente]?.tipo === 'imagen'
      ? fuentes[clipPrevio.fuente].url
      : undefined
  const idTransicion = `tr-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  // El color tipo Lumetri: la misma curva por canal que el MP4 (lut1d), como filtro SVG.
  const idCurvas = `curvas-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const curvas = curvasDeClip(clipActual, a)
  // Recortar y transformar: la imagen entera (ya con su zoom) se recorta, se escala, se gira y se corre.
  const movimiento: React.CSSProperties | undefined = hayMovimiento(a)
    ? {
        transform: `translate(${(a.posx * 100).toFixed(3)}%, ${(a.posy * 100).toFixed(3)}%) rotate(${a.giro.toFixed(2)}deg) scale(${a.escala.toFixed(4)})`,
        clipPath: `inset(${(a.recorteArr * 100).toFixed(3)}% ${(a.recorteDer * 100).toFixed(3)}% ${(a.recorteAba * 100).toFixed(3)}% ${(a.recorteIzq * 100).toFixed(3)}%)`
      }
    : undefined
  // El LUT del clip.
  const conLut = Boolean(clipActual?.lut && !vacia)
  const imagenRef = useRef<HTMLImageElement | null>(null)
  const estiloImagen: React.CSSProperties = {
    visibility: vacia ? 'hidden' : 'visible',
    // Llenar el cuadro: cubre el lienzo y se recorta lo que sobra (el MP4 recorta la misma ventana).
    ...(clipActual?.llenar ? { objectFit: 'cover' } : {}),
    transform: z !== 1 ? `scale(${z.toFixed(4)})` : undefined,
    transformOrigin: cam.cx !== 0.5 || cam.cy !== 0.5 ? `${(cam.cx * 100).toFixed(3)}% ${(cam.cy * 100).toFixed(3)}%` : undefined,
    // El color y los efectos del clip (los mismos filtros que salen en el MP4).
    filter: `${curvas ? `url(#${idCurvas}) ` : ''}${filtroColorCss(a)}`.trim() || undefined
  }

  // El cuadro del video final dentro del monitor (el video se ve con object-fit: contain).
  const monitorRef = useRef<HTMLDivElement>(null)
  const tam = useTamano(monitorRef)
  const proporcion = (proyecto.source.width || 16) / (proyecto.source.height || 9)
  const cw = tam ? Math.min(tam.w, tam.h * proporcion) : 0
  const ch = cw / proporcion
  // Las capas de ajuste que tocan ahora: el mismo filtro para el video y para las capas (los textos quedan limpios).
  const ajustesAhora = (vista.ajustesCapa ?? []).filter((x) => reproductor.tiempo >= x.inicio && reproductor.tiempo < x.inicio + x.duracion)
  const curvasAjuste = ajustesAhora.map((x) => curvasColor(ajustesDeCapa(x)))
  const filtroAjuste =
    ajustesAhora
      .map((x, k) => {
        const aj = ajustesDeCapa(x)
        return `${curvasAjuste[k] ? `url(#${idCurvas}-aj${k}) ` : ''}${filtroColorCss(aj)}${aj.desenfoque > 0.005 ? ` blur(${(aj.desenfoque * DESENFOQUE_CLIP * cw).toFixed(2)}px)` : ''}`.trim()
      })
      .filter(Boolean)
      .join(' ') || undefined
  // Profundidad de campo: el fondo (a profundidad 0) se desenfoca si el foco está más cerca.
  const fondoBorroso = desenfoqueDeCampo(a, 0)
  // La separación RGB (antes del desenfoque, como en el MP4) y el resplandor (al final): filtros SVG. El filtro va antes
  // del zoom de la cámara (transform), así que sus píxeles se dividen por el zoom para salir del tamaño del MP4.
  const rgbPx = a.rgb > 0.0005 && !vacia ? (a.rgb * RGB_CLIP * cw) / Math.max(1, z) : 0
  const luz = a.resplandor > 0.005 && !vacia ? Math.min(1, a.resplandor) : 0
  if (rgbPx > 0.05) estiloImagen.filter = `${estiloImagen.filter ?? ''} url(#${idCurvas}-rgb)`.trim()
  if (a.desenfoque > 0.005) estiloImagen.filter = `${estiloImagen.filter ?? ''} blur(${(a.desenfoque * DESENFOQUE_CLIP * cw).toFixed(2)}px)`.trim()
  if (fondoBorroso > 0.005) estiloImagen.filter = `${estiloImagen.filter ?? ''} blur(${(fondoBorroso * DESENFOQUE_MAX * cw).toFixed(2)}px)`.trim()
  if (luz) estiloImagen.filter = `${estiloImagen.filter ?? ''} url(#${idCurvas}-luz)`.trim()
  // El tamaño de letra sigue al de la exportación (una fracción del lado corto).
  const letra = tamLetraRotulo(cw, ch)

  const [borrador, setBorrador] = useState<Borrador>(null)
  // Mientras se arrastra un grupo: lo que se corren los demás del grupo (el arrastrado va con su borrador).
  const [desplazo, setDesplazo] = useState<{ ids: Set<string>; dx: number; dy: number } | null>(null)
  const corrido = (id: string): React.CSSProperties => (desplazo?.ids.has(id) ? { translate: `${(desplazo.dx * cw).toFixed(1)}px ${(desplazo.dy * ch).toFixed(1)}px` } : {})
  const enGrupo = (id: string) => varios.length > 1 && varios.some((v) => v.id === id)
  // Los medidores de color (forma de onda, vectorscopio, histograma): se recuerda si estaban abiertos.
  const [verMedidores, alternarMedidores] = useOpcionMonitor('recorte:medidores')
  // Una zona tapada que se está moviendo o agrandando con el ratón (se aplica al soltar).
  const [zonaMovida, setZonaMovida] = useState<{ k: number; z: ZonaTL } | null>(null)
  /** Mueve (o, desde su esquina, agranda) una zona tapada del clip elegido. */
  function arrastrarZona(e: React.PointerEvent, k: number, z: ZonaTL, modo: 'mover' | 'tamano') {
    if (e.button !== 0 || !cw || !clipActual) return
    e.preventDefault()
    e.stopPropagation()
    const x0 = e.clientX
    const y0 = e.clientY
    const clipId = clipActual.id
    let ultima: ZonaTL = z
    const calcular = (ev: PointerEvent): ZonaTL => {
      const dx = (ev.clientX - x0) / cw
      const dy = (ev.clientY - y0) / ch
      if (modo === 'tamano') {
        // Desde la esquina: crece hacia ese lado y el centro acompaña.
        const ancho = Math.max(0.02, Math.min(1, z.ancho + dx))
        const alto = Math.max(0.02, Math.min(1, z.alto + dy))
        return { ...z, ancho, alto, x: z.x + (ancho - z.ancho) / 2, y: z.y + (alto - z.alto) / 2 }
      }
      return { ...z, x: Math.max(0, Math.min(1, z.x + dx)), y: Math.max(0, Math.min(1, z.y + dy)) }
    }
    const mover = (ev: PointerEvent) => {
      ultima = calcular(ev)
      setZonaMovida({ k, z: ultima })
    }
    const soltar = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', mover)
      window.removeEventListener('pointerup', soltar)
      ultima = calcular(ev)
      setZonaMovida(null)
      const clip = timeline.clips.find((c) => c.id === clipId)
      if (!clip?.zonas) return
      // Una zona que sigue algo: se corre todo su recorrido lo que se movió (y toma el tamaño nuevo).
      const dx = ultima.x - z.x
      const dy = ultima.y - z.y
      const nueva = (x: ZonaTL): ZonaTL =>
        x.recorrido
          ? { ...x, ancho: ultima.ancho, alto: ultima.alto, recorrido: x.recorrido.map((p) => ({ ...p, x: Math.max(0, Math.min(1, p.x + dx)), y: Math.max(0, Math.min(1, p.y + dy)) })) }
          : ultima
      historial.aplicar(cambiarZonas(timeline, clipId, clip.zonas.map((x, j) => (j === k ? nueva(x) : x))))
    }
    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', soltar)
  }
  // Las esquinas de una capa pegada a una superficie que se están arrastrando (se aplican al soltar).
  const [esquinasMovidas, setEsquinasMovidas] = useState<{ id: string; c: Punto2[] } | null>(null)
  /**
   * Arrastra una esquina de una capa pegada (`cual` 0 a 3) o, desde adentro, las cuatro a la vez (`cual` -1). Si la capa
   * sigue una superficie, la esquina se corre igual en todo el recorrido (moverEsquinas).
   */
  function arrastrarEsquina(e: React.PointerEvent, c: CapaTL, cual: number, base: Punto2[]) {
    if (e.button !== 0 || !cw || !ch) return
    e.preventDefault()
    e.stopPropagation()
    const x0 = e.clientX
    const y0 = e.clientY
    const dt = reproductor.tiempo - c.inicio
    let ultima = base
    let movido = false
    const calcular = (ev: PointerEvent): Punto2[] => {
      const dx = (ev.clientX - x0) / cw
      const dy = (ev.clientY - y0) / ch
      return base.map((p, j) => (cual < 0 || j === cual ? ([Math.max(-1, Math.min(2, p[0] + dx)), Math.max(-1, Math.min(2, p[1] + dy))] as Punto2) : p))
    }
    const mover = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) > 2) movido = true
      const nuevas = calcular(ev)
      // Una esquina que cruzaría el cuadrilátero se queda donde estaba (no se puede dibujar).
      if (!esquinasValidas(nuevas, 1e-5)) return
      ultima = nuevas
      setEsquinasMovidas({ id: c.id, c: nuevas })
    }
    const soltar = () => {
      window.removeEventListener('pointermove', mover)
      window.removeEventListener('pointerup', soltar)
      setEsquinasMovidas(null)
      const actual = timeline.capas?.find((x) => x.id === c.id)
      if (!movido || !actual?.esquinas) return
      const nuevas = moverEsquinas(actual.esquinas, dt, ultima)
      if (nuevas) historial.aplicar(cambiarCapa(timeline, c.id, { esquinas: nuevas }, medios))
    }
    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', soltar)
  }
  const [guia, setGuia] = useState<Guias>(SIN_GUIAS)
  // La zona segura (acción 90 %, títulos 80 %): se recuerda si estaba a la vista.
  const [verZona, alternarZona] = useOpcionMonitor('recorte:zonaSegura')
  const [imantar, alternarIman] = useOpcionMonitor('recorte:imanMonitor', true)
  const [editarAncla, setEditarAncla] = useState<string | null>(null)
  const [anclaTemporal, setAnclaTemporal] = useState<{ id: string; x: number; y: number } | null>(null)
  const seleccion = elegido?.tipo === 'capa' ? timeline.capas?.find(c => c.id === elegido.id) : undefined
  const permiteAncla = seleccion && !reproductor.reproduciendo && !seleccion.bloqueado &&
    !timeline.pistas?.[esDebajo(seleccion) ? 'debajo' : 'encima']?.bloqueada &&
    !(seleccion.redondeo || seleccion.borde || seleccion.sombraCapa) &&
    reproductor.tiempo >= seleccion.inicio && reproductor.tiempo < seleccion.inicio + seleccion.duracion
  useEffect(() => {
    if (!permiteAncla || seleccion?.id !== editarAncla) setEditarAncla(null)
  }, [permiteAncla, seleccion?.id, editarAncla])
  // El monitor con el motor: el clip lo pinta la tarjeta gráfica igual que el MP4, cuando sabe pintarlo todo. Sin
  // WebGL2 que sirva, se ve como siempre.
  const [falloMotor, setFalloMotor] = useState<string | null>(null)
  // Lo que mide cada fuente (el motor encuadra con las medidas del original, no con las de la copia ligera).
  const medidasMotor = useMemo(() => {
    const m: Record<string, { w: number; h: number }> = {}
    const { width: w, height: h } = proyecto.source
    if (w && h) m[FUENTE_PRINCIPAL] = m[FUENTE_NEGRO] = { w, h }
    for (const x of proyecto.medios ?? []) if (x.ancho && x.alto) m[x.id] = { w: x.ancho, h: x.alto }
    return m
  }, [proyecto.source, proyecto.medios])
  const fpsMotor = proyecto.source.fps || 30
  // Con el motor solo cuando pinta este momento igual que el MP4: un clip sin transición, sin zonas, sin LUT…
  const usaMotor =
    !falloMotor &&
    // Con capas «Debajo» el motor no las pinta (el MP4 tampoco): el monitor se ve como siempre.
    !hayCapasDebajo(vista) &&
    !vacia &&
    !vistaAhora &&
    // En una transición, con el último cuadro ya hecho del clip que sale (hasta tenerlo, se ve como siempre).
    (!tr || Boolean(salidaLista)) &&
    // Mientras se arrastra una zona, se ve como siempre (el motor la pinta donde estaba hasta soltarla).
    !zonaMovida &&
    cw > 0 &&
    escenaMotorMonitor(vista, reproductor.tiempo, { ancho: Math.round(cw), alto: Math.round(ch), medidas: medidasMotor, fps: fpsMotor, conPrevio: Boolean(salidaLista) }) !== null
  const capas = vistaAhora ? [] : capasEn(vista, reproductor.tiempo)
  const capasDebajo = vistaAhora ? [] : capasDebajoEn(vista, reproductor.tiempo)
  const [soltando, setSoltando] = useState(false)

  /** El gotero: el color del punto donde se hizo clic en la capa (de su video o foto, sin el chroma key) es el que se quita. */
  function elegirColorCroma(e: React.PointerEvent, c: CapaTL, giro: number, escala: number) {
    e.preventDefault()
    e.stopPropagation()
    // Una capa bloqueada no se cambia (el gotero tampoco).
    if (c.bloqueado || timeline.pistas?.[esDebajo(c) ? 'debajo' : 'encima']?.bloqueada) return
    const medio = (e.currentTarget as HTMLElement).querySelector<HTMLElement>('.monitor-capa-medio')
    const el = (e.currentTarget as HTMLElement).querySelector<HTMLVideoElement | HTMLImageElement>('[data-fuente-capa]')
    if (!medio || !el) return
    const caja = medio.getBoundingClientRect()
    // Con giro, el rectángulo que se ve es el que envuelve a la capa: el punto se lleva a los ejes de la capa (girándolo al revés).
    const w = medio.offsetWidth * escala
    const h = medio.offsetHeight * escala
    if (!w || !h) return
    const a = (-giro * Math.PI) / 180
    const dx = e.clientX - (caja.left + caja.width / 2)
    const dy = e.clientY - (caja.top + caja.height / 2)
    let u = 0.5 + (dx * Math.cos(a) - dy * Math.sin(a)) / w
    let v = 0.5 + (dx * Math.sin(a) + dy * Math.cos(a)) / h
    if (c.voltearH) u = 1 - u
    if (c.voltearV) v = 1 - v
    const color = colorEnPunto(el, Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v)))
    if (!color) return
    historial.aplicar(cambiarCapa(timeline, c.id, { croma: { ...CROMA_INICIAL, ...c.croma, color } }, medios))
    onGotero?.(null)
  }

  /** Un medio de la biblioteca soltado sobre el monitor: queda encima, donde se soltó. */
  function soltar(e: React.DragEvent) {
    setSoltando(false)
    const fuente = e.dataTransfer.getData(TIPO_ARRASTRE_MEDIO)
    const f = fuentes[fuente]
    if (!fuente || fuente === 'principal' || !f) return
    e.preventDefault()
    const cuadro = (e.currentTarget as HTMLElement).querySelector('.monitor-cuadro')?.getBoundingClientRect()
    const x = cuadro ? Math.max(0, Math.min(1, (e.clientX - cuadro.left) / cuadro.width)) : 0.5
    const y = cuadro ? Math.max(0, Math.min(1, (e.clientY - cuadro.top) / cuadro.height)) : 0.5
    const r = capaNueva(timeline, fuente, f.tipo, reproductor.tiempo, medios, x, y)
    if (r.timeline === timeline) return
    historial.aplicar(r.timeline)
    onElegir({ tipo: 'capa', id: r.id })
  }

  /**
   * Mueve una capa o un rótulo con el ratón; desde una esquina cambia su tamaño (el ancho de la capa, el tamaño del
   * texto), desde el tirador de arriba lo gira y desde los lados recorta la capa.
   */
  function arrastrar(
    e: React.PointerEvent,
    tipo: 'capa' | 'texto',
    id: string,
    inicio: { x: number; y: number; ancho?: number; giro?: number; tamano?: number; recorte?: RecorteCapa },
    modo: ModoArrastre = 'mover',
    /** Mueve dónde TERMINA una capa que se mueve (su silueta punteada). */
    fin = false
  ) {
    if (e.button !== 0 || !cw) return
    e.preventDefault()
    e.stopPropagation()
    // Ctrl o Mayús + clic: lo suma al grupo (o lo quita), como en la línea de tiempo.
    if (modo === 'mover' && !fin && (e.ctrlKey || e.metaKey || e.shiftKey) && onVarios) {
      onVarios((antes) => {
        const base = antes.length || !elegido || elegido.tipo === 'musica' ? antes : [elegido]
        return base.some((v) => v.id === id) ? base.filter((v) => v.id !== id) : [...base, { tipo, id }]
      })
      return
    }
    // Bloqueado: se elige, pero no se mueve ni se cambia.
    const capa = tipo === 'capa' ? timeline.capas?.find(c => c.id === id) : undefined
    const bloqueada = capa ? timeline.pistas?.[esDebajo(capa) ? 'debajo' : 'encima']?.bloqueada : timeline.pistas?.texto?.bloqueada
    if (bloqueada || (capa ?? timeline.textos.find(t => t.id === id))?.bloqueado) {
      onElegir({ tipo, id })
      return
    }
    const x0 = e.clientX
    const y0 = e.clientY
    let movido = false
    let ultimo: Borrador = null
    // El punto sobre el que se agranda y gira (el centro de la capa, el punto de anclaje del texto), en la pantalla.
    const cuadro = monitorRef.current?.querySelector('.monitor-cuadro')?.getBoundingClientRect()
    const caja = (e.currentTarget as HTMLElement).closest('.monitor-capa') as HTMLElement | null
    const pivote = capa && modo === 'giro' ? anclaDe(capa) : undefined
    const px = (cuadro?.left ?? 0) + inicio.x * cw + ((pivote?.x ?? 0.5) - 0.5) * (caja?.offsetWidth ?? 0)
    const py = (cuadro?.top ?? 0) + inicio.y * ch + ((pivote?.y ?? 0.5) - 0.5) * (caja?.offsetHeight ?? 0)
    const dist0 = Math.max(4, Math.hypot(x0 - px, y0 - py))
    const angulo0 = Math.atan2(y0 - py, x0 - px)
    // Para recortar: lo que mide la capa sin girar y hacia dónde apunta.
    const [wCaja, hCaja] = [Math.max(1, caja?.offsetWidth ?? 1), Math.max(1, caja?.offsetHeight ?? 1)]
    const rad = ((inicio.giro ?? 0) * Math.PI) / 180
    // Si es parte de un grupo (Ctrl + clic), se mueven todas las del grupo lo mismo.
    const grupo: Pieza[] | null =
      modo === 'mover' && !fin && varios.length > 1 && varios.some((v) => v.id === id)
        ? varios.filter((v): v is Pieza => {
            if (v.tipo === 'texto') return !timeline.pistas?.texto?.bloqueada && !timeline.textos.find(t => t.id === v.id)?.bloqueado
            if (v.tipo !== 'capa') return false
            const c = timeline.capas?.find(c => c.id === v.id)
            return !!c && !c.bloqueado && !timeline.pistas?.[esDebajo(c) ? 'debajo' : 'encima']?.bloqueada
          })
        : null
    const claves = capa ? capa.claves : timeline.textos.find(t => t.id === id)?.claves
    const piezas = grupo ?? [{ tipo, id }]
    const bases = piezas.map(p => ({
      ...p, ancla: p.tipo === 'texto' ? anclaTexto(timeline, p.id, reproductor.tiempo) : undefined
    }))
    // Para el imán: dónde quedan los bordes de lo que se arrastra respecto a su punto de anclaje, y las demás cajas.
    const propio = (e.currentTarget as HTMLElement).closest('.monitor-capa, .monitor-rotulo') as HTMLElement | null
    const iman = (() => {
      if (!imantar || modo !== 'mover' || !propio || !cuadro) return null
      const visible = (propio.querySelector(':scope > .monitor-capa-marco') as HTMLElement | null) ?? propio
      const c = cajaEnCuadro(visible.getBoundingClientRect(), cuadro)
      const otras: Caja[] = []
      monitorRef.current?.querySelectorAll('.monitor-cuadro .monitor-capa, .monitor-cuadro .monitor-rotulo').forEach((el) => {
        const contenedor = propio.closest('.monitor-capa-grupo')
        if (el === propio || (contenedor && el.closest('.monitor-capa-grupo') === contenedor)) return
        if (grupo?.some(p => p.id === el.getAttribute(p.tipo === 'texto' ? 'data-texto' : 'data-capa'))) return
        const r = (el.querySelector(':scope > .monitor-capa-marco') ?? el).getBoundingClientRect()
        // Lo que ocupa todo el cuadro (la persona recortada, los subtítulos animados) no sirve de guía.
        if (!r.width || (r.width >= cw * 0.98 && r.height >= ch * 0.98)) return
        otras.push(cajaEnCuadro(r, cuadro))
      })
      return {
        x: [c.izq - inicio.x, (c.izq + c.der) / 2 - inicio.x, c.der - inicio.x],
        y: [c.arriba - inicio.y, (c.arriba + c.abajo) / 2 - inicio.y, c.abajo - inicio.y],
        objetivos: objetivosIman(otras, verZona)
      }
    })()
    const calcular = (ev: PointerEvent): Borrador => {
      if (modo === 'ancho') {
        const k = Math.hypot(ev.clientX - px, ev.clientY - py) / dist0
        if (tipo === 'texto') return { tipo, id, x: inicio.x, y: inicio.y, tamano: Math.round(Math.max(0.5, Math.min(6, (inicio.tamano ?? 1) * k)) * 100) / 100 }
        const ancho = Math.max(0.005, Math.min(2, (inicio.ancho ?? 0.3) * k))
        return { tipo, id, x: inicio.x, y: inicio.y, ancho, fin }
      }
      if (modo === 'giro') {
        const g = (inicio.giro ?? 0) + ((Math.atan2(ev.clientY - py, ev.clientX - px) - angulo0) * 180) / Math.PI
        return { tipo, id, x: inicio.x, y: inicio.y, ...(inicio.ancho !== undefined ? { ancho: inicio.ancho } : {}), giro: giroConIman(g, ev.shiftKey), fin }
      }
      if (modo.startsWith('recorte-')) {
        // El movimiento en los ejes de la capa (girada), en fracción de lo que mide.
        const dx = ev.clientX - x0
        const dy = ev.clientY - y0
        const lx = (dx * Math.cos(rad) + dy * Math.sin(rad)) / wCaja
        const ly = (-dx * Math.sin(rad) + dy * Math.cos(rad)) / hCaja
        const r0 = inicio.recorte ?? { izq: 0, der: 0, arriba: 0, abajo: 0 }
        const r = { ...r0 }
        if (modo === 'recorte-izq') r.izq = r0.izq + lx
        if (modo === 'recorte-der') r.der = r0.der - lx
        if (modo === 'recorte-arriba') r.arriba = r0.arriba + ly
        if (modo === 'recorte-abajo') r.abajo = r0.abajo - ly
        return { tipo, id, x: inicio.x, y: inicio.y, ancho: inicio.ancho, recorte: normalizarRecorte(r) ?? { izq: 0, der: 0, arriba: 0, abajo: 0 } }
      }
      // El final de un recorrido puede quedar fuera del cuadro (para salir volando).
      // Mayús después de iniciar el arrastre conserva el otro eje. Mayús + clic sigue agrupando.
      const dx = ev.clientX - x0
      const dy = ev.clientY - y0
      const fijarX = ev.shiftKey && Math.abs(dy) > Math.abs(dx)
      const fijarY = ev.shiftKey && !fijarX

      const eje = (nombre: 'x' | 'y', fijo: boolean, delta: number, largo: number) => {
        const origen = inicio[nombre]
        if (fijo || !delta) return { pos: origen, guias: [] }
        const margen = fin || claves?.[nombre]?.length ? 0.5 : 0
        const pos = Math.max(-margen, Math.min(1 + margen, origen + delta / largo))
        if (iman && !ev.altKey) {
          const ajuste = imanEje(pos, iman[nombre], iman.objetivos[nombre], IMAN_PX / largo)
          if (ajuste.pos >= -margen && ajuste.pos <= 1 + margen) return ajuste
        }
        return { pos, guias: [] }
      }
      const ix = eje('x', fijarX, dx, cw)
      const iy = eje('y', fijarY, dy, ch)
      const x = ix.pos
      const y = iy.pos
      setGuia({ v: ix.guias, h: iy.guias })
      if (grupo) setDesplazo({ ids: new Set(grupo.map((p) => p.id).filter((g) => g !== id)), dx: x - inicio.x, dy: y - inicio.y })
      return { tipo, id, x, y, ...(inicio.ancho !== undefined ? { ancho: inicio.ancho } : {}), fin }
    }
    const alMover = (ev: PointerEvent) => {
      if (!movido && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 3) return
      movido = true
      ultimo = calcular(ev)
      setBorrador(ultimo)
    }

    const limpiar = () => {
      window.removeEventListener('pointermove', alMover)
      window.removeEventListener('pointerup', alSoltar)
      window.removeEventListener('pointercancel', limpiar)
      window.removeEventListener('blur', limpiar)
      window.removeEventListener('keydown', cancelar, true)
      setBorrador(null)
      setGuia(SIN_GUIAS)
      setDesplazo(null)
    }
    const cancelar = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return
      ev.preventDefault()
      ev.stopPropagation()
      limpiar()
    }
    const alSoltar = (ev: PointerEvent) => {
      if (movido) ultimo = calcular(ev)
      limpiar()
      // Soltar fuera de lo que se arrastró dispara un clic en el monitor (que reproduce): ese clic no cuenta.
      if (movido) {
        const parar = (c: MouseEvent) => c.stopPropagation()
        window.addEventListener('click', parar, { capture: true, once: true })
        setTimeout(() => window.removeEventListener('click', parar, { capture: true }), 0)
      }
      if (movido && ultimo && modo === 'mover' && !fin && (grupo || tipo === 'texto' || capa?.claves || capa?.sigue)) {
        const dx = ultimo.x - inicio.x
        const dy = ultimo.y - inicio.y
        historial.aplicar(moverPiezas(timeline, bases.map(p => ({ ...p, dx, dy })), reproductor.tiempo, medios))
        if (!grupo) onElegir({ tipo, id })
        return
      }
      if (movido && ultimo) {
        const b = ultimo
        const capa = tipo === 'capa' ? timeline.capas?.find((c) => c.id === id) : undefined
        const dt = capa ? Math.min(capa.duracion, Math.max(0, reproductor.tiempo - capa.inicio)) : 0
        // Un texto con fotogramas clave se cambia en su clave del cabezal.
        const texto = tipo === 'texto' ? timeline.textos.find((t) => t.id === id) : undefined
        const dtTexto = texto ? Math.min(texto.duracion, Math.max(0, reproductor.tiempo - texto.inicio)) : 0
        if (modo === 'giro' && b.giro !== undefined) {
          historial.aplicar(
            tipo === 'texto'
              ? cambiarTextoEn(timeline, id, { ...(texto?.x === undefined ? { x: b.x, y: b.y } : {}), giro: b.giro }, dtTexto)
              : capa?.claves?.giro
                ? ponerClaveCapa(timeline, id, 'giro', dt, b.giro, medios)
                : b.fin && capa?.fin
                  ? cambiarCapa(timeline, id, { fin: { ...capa.fin, giro: b.giro } }, medios)
                  : cambiarCapa(timeline, id, { giro: b.giro }, medios)
          )
        } else if (modo === 'ancho' && tipo === 'capa' && b.ancho !== undefined) {
          // Solo el tamaño (el sitio de la capa, o la distancia a lo que sigue, no cambia).
          historial.aplicar(
            capa?.claves?.ancho
              ? ponerClaveCapa(timeline, id, 'ancho', dt, b.ancho, medios)
              : b.fin && capa?.fin
                ? cambiarCapa(timeline, id, { fin: { ...capa.fin, ancho: b.ancho } }, medios)
                : cambiarCapa(timeline, id, { ancho: b.ancho }, medios)
          )
        } else if (b.tamano !== undefined) historial.aplicar(cambiarTextoEn(timeline, id, { tamano: b.tamano }, dtTexto))
        else if (b.recorte) historial.aplicar(cambiarCapa(timeline, id, { recorte: b.recorte }, medios))
        else if (tipo === 'capa') historial.aplicar(
          b.fin && capa?.fin
            ? cambiarCapa(timeline, id, { fin: { ...capa.fin, x: b.x, y: b.y } }, medios)
            : cambiarCapa(timeline, id, { x: b.x, y: b.y }, medios)
        )
      }
      onElegir({ tipo, id })
    }
    window.addEventListener('pointermove', alMover)
    window.addEventListener('pointerup', alSoltar)
    window.addEventListener('pointercancel', limpiar)
    window.addEventListener('blur', limpiar)
    window.addEventListener('keydown', cancelar, true)
  }

  // Mover una capa de un gráfico con el ratón: el gráfico se vuelve a dibujar con ella en su sitio nuevo (un paso).
  const timelineRef = useRef(timeline)
  timelineRef.current = timeline
  const moverEnGrafico = async (capaId: string, grafico: Grafico) => {
    try {
      const hecho = await redibujarGrafico({ proyecto, capaId, grafico, timeline: () => timelineRef.current })
      if (!hecho) return
      onMedios?.(hecho.medios)
      historial.aplicar(hecho.timeline)
    } catch (error) {
      onAviso?.(error instanceof Error ? error.message : 'No se pudo actualizar el gráfico. Se conserva el diseño anterior.')
    }
  }

  /** Una capa (de encima o «Debajo») con sus tiradores: lo mismo para las dos, solo cambia en qué cuadro va. */
  const pintarCapa = (c: CapaTL) => {
            const f = fuentes[c.fuente]
            if (!f) return null
            const elegida = elegido?.tipo === 'capa' && elegido.id === c.id
            // Elegida y en pausa, una capa que se mueve se ve en su sitio de INICIO (sólida) y en el
            // de FIN (silueta punteada), las dos para arrastrarlas. Si no, donde va en este momento.
            const editando = elegida && !reproductor.reproduciendo && !c.bloqueado &&
              !timeline.pistas?.[esDebajo(c) ? 'debajo' : 'encima']?.bloqueada
            const b = borrador?.tipo === 'capa' && borrador.id === c.id ? borrador : null
            const imagenCapa = f.tipo === 'imagen' && c.grafico && c.entrada === 'despliegue'
              ? <ImagenTarjeta src={f.url} fase={editando ? 1 : faseDespliegue(c, reproductor.tiempo - c.inicio)} />
              : <img src={f.url} alt="" draggable={false} crossOrigin="anonymous" data-fuente-capa="" />
            const ancla = anclaTemporal?.id === c.id ? anclaTemporal : anclaDe(c)
            const e0 = editando && !c.claves && !c.sigue ? estadoCapa(c, 0, false) : estadoCapa(c, reproductor.tiempo - c.inicio, !editando)
            // Escena 2.5D: con profundidad, la capa sigue a la cámara del clip de debajo (más cuanto más cerca).
            const ref = editando ? null : referenciaParalaje(timeline, c)
            const e = ref ? { ...e0, ...aplicarParalaje(ref, c.profundidad ?? 0, c.inicio, reproductor.tiempo, e0) } : e0
            const x = b && !b.fin ? b.x : e.x
            const y = b && !b.fin ? b.y : e.y
            const ancho = b && !b.fin ? (b.ancho ?? e.ancho) : e.ancho
            const fin = editando && c.fin && !c.claves ? { ...c.fin, ...(b?.fin ? { x: b.x, y: b.y, ancho: b.ancho ?? c.fin.ancho } : {}) } : null
            // Las esquinas, el borde y la sombra, en píxeles de lo que se ve de ella (como el MP4).
            const rc = b?.recorte ?? c.recorte ?? { izq: 0, der: 0, arriba: 0, abajo: 0 }
            const medio = proyecto.medios?.find((m) => m.id === c.fuente)
            const aspecto = medio?.ancho && medio.alto ? medio.alto / medio.ancho : 1
            const marco = marcoCapa(c, ancho * cw * (1 - rc.izq - rc.der), ancho * cw * aspecto * (1 - rc.arriba - rc.abajo))
            const sombra = c.sombraCapa ? `drop-shadow(${marco.corre.toFixed(2)}px ${marco.corre.toFixed(2)}px ${(marco.sigma * 2).toFixed(2)}px ${conAlfa(c.colorSombraCapa ?? '#000000', SOMBRA_CAPA.opacidad)})` : ''
            const borrosa = desenfoqueCapaEn(timeline, c, reproductor.tiempo - c.inicio)
            // Un gráfico por capas elegido y quieto: con doble clic se elige una capa suya y se mueve con el ratón.
            const editable = editando
            const conCapasGrafico = Boolean(editable && c.grafico?.capas?.length && f.tipo === 'imagen' && onRutaGrafico)
            const elegirInterior = (ruta: RutaCapa | null, bloqueada?: boolean) => {
              onRutaGrafico?.(ruta)
              if (editable && !bloqueada && capaEnRuta(c.grafico?.capas, ruta)?.tipo === 'texto') escribir(c.id)
            }
            const giroAhora = b && !b.fin && b.giro !== undefined ? b.giro : e.giro
            // Pegada a una superficie (4 esquinas): la imagen entera se deforma hasta ese cuadrilátero, con la misma
            // matriz que el motor y el MP4. Gana a x, y, ancho, giro y escala; la opacidad, la fusión y el desenfoque siguen.
            const esquinas = c.esquinas ? (esquinasMovidas?.id === c.id ? esquinasMovidas.c : esquinasCapaEn(c, reproductor.tiempo - c.inicio)) : null
            const altoPegada = cw * aspecto
            const matriz = esquinas ? matrizCss(cw, altoPegada, esquinas.map(([px, py]) => [px * cw, py * ch] as [number, number])) : null
            if (esquinas && matriz) {
              // Elegida y en pausa: el contorno de la superficie y sus cuatro esquinas, para arrastrarlas.
              const ajustable = editable
              return (
                <Fragment key={c.id}>
                <div
                  className={`monitor-capa is-pegada ${elegida ? 'is-elegida' : ''}`}
                  data-capa={c.id}
                  style={{
                    left: 0,
                    top: 0,
                    width: cw,
                    height: altoPegada,
                    overflow: 'hidden',
                    transformOrigin: '0 0',
                    transform: matriz,
                    opacity: e.opacidad,
                    mixBlendMode: (MODOS_FUSION.find((m) => m.id === c.fusion)?.css ?? undefined) as React.CSSProperties['mixBlendMode'],
                    filter: `${filtroAjuste ?? ''}${borrosa > 0.005 ? ` blur(${(borrosa * DESENFOQUE_MAX * cw).toFixed(2)}px)` : ''}`.trim() || undefined,
                    ...(c.id === CAPA_SUBTITULOS ? { pointerEvents: 'none' } : {})
                  }}
                  onClick={(ev) => ev.stopPropagation()}
                  onPointerDown={(ev) => {
                    if (c.id === CAPA_SUBTITULOS) return
                    if (!elegida) {
                      ev.stopPropagation()
                      onElegir({ tipo: 'capa', id: c.id })
                    } else if (ajustable) arrastrarEsquina(ev, c, -1, esquinas)
                  }}
                >
                  <div className="monitor-capa-medio" style={{ ...estiloMedioCapa(c, b?.recorte, 0), height: '100%' }}>
                    {f.tipo === 'imagen' ? (
                      imagenCapa
                    ) : (
                      <CapaVideo capa={c} url={f.url} tiempo={reproductor.tiempo} reproduciendo={reproductor.reproduciendo} largo={medios[c.fuente]} />
                    )}
                  </div>
                </div>
                {ajustable && (
                  <>
                    <svg className="monitor-superficie" viewBox="0 0 100 100" preserveAspectRatio="none">
                      <polygon points={esquinas.map(([px, py]) => `${px * 100},${py * 100}`).join(' ')} />
                    </svg>
                    {esquinas.map(([px, py], j) => (
                      <span
                        key={j}
                        className="monitor-superficie-esquina"
                        title="Arrastra la esquina hasta la de la superficie"
                        style={{ left: `${px * 100}%`, top: `${py * 100}%` }}
                        onClick={(ev) => ev.stopPropagation()}
                        onPointerDown={(ev) => arrastrarEsquina(ev, c, j, esquinas)}
                      />
                    ))}
                  </>
                )}
                </Fragment>
              )
            }
            return (
              <div
                key={c.id}
                className="monitor-capa-grupo"
                // Los subtítulos animados y la persona recortada ocupan todo el cuadro: no se agarran (se eligen en la timeline).
                style={{ ...(filtroAjuste ? { filter: filtroAjuste } : {}), ...(c.id === CAPA_SUBTITULOS || c.persona || c.borrado || c.cielo || c.roto ? { pointerEvents: 'none' } : {}) }}
              >
                {fin && (
                  <>
                    <svg className="monitor-recorrido" viewBox="0 0 100 100" preserveAspectRatio="none">
                      <line x1={x * 100} y1={y * 100} x2={fin.x * 100} y2={fin.y * 100} />
                    </svg>
                    <div
                      className="monitor-capa is-fin"
                      title="Dónde termina: arrástrala"
                      style={{ left: `${fin.x * 100}%`, top: `${fin.y * 100}%`, width: `${fin.ancho * 100}%`, transform: `translate(-50%, -50%) rotate(${fin.giro}deg)` }}
                      onClick={(ev) => ev.stopPropagation()}
                      onPointerDown={(ev) => arrastrar(ev, 'capa', c.id, { x: c.fin!.x, y: c.fin!.y, ancho: c.fin!.ancho }, 'mover', true)}
                    >
                      {f.tipo === 'imagen' ? <img src={f.url} alt="" draggable={false} /> : <span className="monitor-capa-hueco" />}
                      <span
                        className="monitor-capa-esquina"
                        title="Arrastra para cambiar el tamaño final"
                        onPointerDown={(ev) => arrastrar(ev, 'capa', c.id, { x: c.fin!.x, y: c.fin!.y, ancho: c.fin!.ancho }, 'ancho', true)}
                      />
                    </div>
                  </>
                )}
              <div
                className={`monitor-capa ${elegida ? 'is-elegida' : ''} ${enGrupo(c.id) ? 'en-grupo' : ''}`}
                data-capa={c.id}
                style={{
                  ...corrido(c.id),
                  left: `${x * 100}%`,
                  top: `${y * 100}%`,
                  width: `${ancho * 100}%`,
                  transform: `translate(-50%, -50%) rotate(${b && !b.fin && b.giro !== undefined ? b.giro : e.giro}deg) scale(${e.escala})`,
                  // El punto de anclaje: la capa gira y crece alrededor de él (sin él, de su centro).
                  ...(ancla ? { transformOrigin: `${ancla.x * 100}% ${ancla.y * 100}%` } : {}),
                  opacity: e.opacidad,
                  mixBlendMode: (MODOS_FUSION.find((m) => m.id === c.fusion)?.css ?? undefined) as React.CSSProperties['mixBlendMode'],
                  filter: `${sombra}${borrosa > 0.005 ? ` blur(${(borrosa * DESENFOQUE_MAX * cw).toFixed(2)}px)` : ''}`.trim() || undefined
                }}
                onClick={(ev) => ev.stopPropagation()}
                onPointerDown={(ev) => (gotero === c.id ? elegirColorCroma(ev, c, b && !b.fin && b.giro !== undefined ? b.giro : e.giro, e.escala) : arrastrar(ev, 'capa', c.id, c.claves || c.sigue ? { x, y, ancho } : { x: c.x, y: c.y, ancho: c.ancho }))}
                onDoubleClick={(ev) => {
                  if (editable && !c.grafico?.capas?.length && c.grafico?.elementos.some(k => k.tipo === 'texto')) {
                    ev.stopPropagation()
                    escribir(c.id)
                    return
                  }
                  if (!conCapasGrafico || !c.grafico) return
                  ev.stopPropagation()
                  const p = puntoEnCapa(ev, giroAhora, e.escala, c)
                  const caja = p ? capaEnPunto(c.grafico, p.u, p.v) : null
                  elegirInterior(caja?.ruta ?? null, caja?.bloqueada)
                }}
              >
                {/* El cristal de un gráfico desenfoca el video que tiene detrás (el MP4 hace lo mismo con gblur). */}
                {c.grafico && f.tipo === 'imagen' && <CristalesCapa grafico={c.grafico} anchoPx={ancho * cw} />}
                {conCapasGrafico && rutaGrafico && c.grafico && (
                  <CapasDelGrafico
                    grafico={c.grafico}
                    ruta={rutaGrafico}
                    giro={giroAhora}
                    escala={e.escala}
                    voltearH={Boolean(c.voltearH)}
                    voltearV={Boolean(c.voltearV)}
                    onElegir={onRutaGrafico!}
                    onEditar={elegirInterior}
                    onMover={(g) => void moverEnGrafico(c.id, g)}
                  />
                )}
                {/* Lo recortado no se ve y la imagen va volteada si lo pide: lo mismo que el MP4 (drawbox, hflip, vflip). */}
                <div className="monitor-capa-medio" style={estiloMedioCapa(c, b?.recorte, marco.radio)}>
                  {c.croma ? (
                    <CapaCroma capa={c} url={f.url} esImagen={f.tipo === 'imagen'} tiempo={reproductor.tiempo} reproduciendo={reproductor.reproduciendo} largo={medios[c.fuente]} />
                  ) : f.tipo === 'imagen' ? (
                    imagenCapa
                  ) : (
                    <CapaVideo capa={c} url={f.url} tiempo={reproductor.tiempo} reproduciendo={reproductor.reproduciendo} largo={medios[c.fuente]} />
                  )}
                </div>
                {/* El borde, por dentro de lo que se ve y con sus mismas esquinas. */}
                {marco.borde > 0 && (
                  <span
                    className="monitor-capa-borde"
                    style={{
                      left: `${rc.izq * 100}%`,
                      right: `${rc.der * 100}%`,
                      top: `${rc.arriba * 100}%`,
                      bottom: `${rc.abajo * 100}%`,
                      borderWidth: `${marco.borde.toFixed(2)}px`,
                      borderColor: c.colorBorde ?? '#ffffff',
                      borderRadius: `${marco.radio.toFixed(2)}px`
                    }}
                  />
                )}
                {/* El punto de anclaje (con la capa elegida): arrástralo y la capa gira y crece desde ahí. */}
                {editable && permiteAncla && editarAncla === c.id && (
                  <PuntoAncla
                    ancla={ancla ?? { x: 0.5, y: 0.5 }}
                    giro={e.giro}
                    escala={e.escala}
                    previsualizar={a => setAnclaTemporal(a ? { ...a, id: c.id } : null)}
                    confirmar={a => historial.aplicar(cambiarCapa(timeline, c.id, { ancla: a }, medios))}
                  />
                )}
                {/* El marco de lo que se ve de la capa (sirve al imán aunque no esté elegida); con ella elegida, sus tiradores. */}
                {(
                  <TiradoresCapa
                    recorte={b?.recorte ?? c.recorte}
                    elegida={elegida}
                    editable={editable}
                    giro={b && !b.fin ? b.giro : undefined}
                    onArrastrar={(ev, modo) =>
                      arrastrar(ev, 'capa', c.id, modo === 'mover' ? { x: c.x, y: c.y, ancho: c.ancho } : { x, y, ancho, giro: e.giro, recorte: c.recorte }, modo)
                    }
                  />
                )}
              </div>
              </div>
            )
  }

  return (
    <div
      className={`monitor ${soltando ? 'is-destino' : ''}`}
      ref={monitorRef}
      onClick={reproductor.alternar}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(TIPO_ARRASTRE_MEDIO)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        if (!soltando) setSoltando(true)
      }}
      onDragLeave={() => setSoltando(false)}
      onDrop={soltar}
    >
      {src ? (
        <>
          {/* El video va en un lienzo del tamaño exacto del cuadro y que recorta lo que sobra: así el zoom y las
              transiciones (un barrido, el círculo) se mueven dentro del cuadro y no por el negro de los lados. */}
          {/* Las capas «Debajo»: por detrás del video principal; se ven donde este deja hueco (Transformar). */}
          {cw > 0 && capasDebajo.length > 0 && (
            <div className="monitor-cuadro monitor-cuadro-debajo" style={{ width: cw, height: ch, ['--rotulo' as string]: `${letra.toFixed(1)}px` }}>
              {capasDebajo.map(pintarCapa)}
            </div>
          )}
          <div className="monitor-lienzo" style={cw > 0 ? { width: cw, height: ch, filter: filtroAjuste } : undefined}>
            {/* Con el motor: el clip pintado por la tarjeta gráfica, debajo de lo demás (el video y la foto, ocultos). */}
            {usaMotor && (
              <LienzoMotor
                vista={vista}
                tiempo={reproductor.tiempo}
                medidas={medidasMotor}
                fps={fpsMotor}
                urlDe={(archivo) => mediaUrl(proyecto.id, archivo)}
                previo={tr ? salidaLista : null}
                fuente={() => (enImagen ? imagenRef.current : reproductor.videos[reproductor.activo]?.current ?? null)}
                onFallo={(motivo) => {
                  console.warn('[motor] el monitor vuelve a verse como siempre:', motivo)
                  setFalloMotor(motivo)
                }}
              />
            )}
            {/* Durante una transición, la foto del clip anterior queda debajo (sale empujada, se acerca o se
                funde), como en el MP4: sin ella, cada corte con transición parpadeaba a negro. */}
            <div className="monitor-pila">
            {tr && !usaMotor && (
              <div className="monitor-transicion-fondo" style={{ background: fondoTransicion(tr) }}>
                {previoUrl && tr.sale.visible && (tr.sale.mosaico ? (
                  <SalidaPixelada src={previoUrl} capa={tr.sale} ancho={cw} ajuste={salidaLista ? 'fill' : clipPrevio?.llenar ? 'cover' : 'contain'} />
                ) : (
                  <img
                    className={`monitor-imagen ${claveSale && salidas.listas[claveSale] ? 'monitor-salida' : ''}`}
                    src={previoUrl}
                    alt=""
                    style={{
                      ...estiloCapaTransicion(tr.sale, `${idTransicion}-sale`, cw, tr.saleEncima ? 2 : 0),
                      // La foto tal cual del clip anterior (aún sin su cuadro de salida), como él: cubriendo si llena.
                      ...(clipPrevio?.llenar && !(claveSale && salidas.listas[claveSale]) ? { objectFit: 'cover' as const } : {})
                    }}
                  />
                ))}
              </div>
            )}
            {tr && !usaMotor && (tr.entra.desenfoqueX > 0 || tr.sale.desenfoqueX > 0) && (
              <svg className="monitor-curvas" width="0" height="0" aria-hidden="true" focusable="false">
                {(['entra', 'sale'] as const).map((k) => (
                  <filter key={k} id={`${idTransicion}-${k}`} x="-50%" width="200%">
                    <feGaussianBlur stdDeviation={`${((tr[k].desenfoqueX * cw) / 3.4).toFixed(2)} 0`} />
                  </filter>
                ))}
              </svg>
            )}
            <div className="monitor-transicion" style={tr && !usaMotor ? estiloCapaTransicion(tr.entra, `${idTransicion}-entra`, cw, 1) : undefined}>
            <div className="monitor-movimiento" style={movimiento}>
              {/* Dos <video>: mientras uno suena, el otro ya está en el clip que sigue, y en el corte solo se cambia. */}
              {([0, 1] as const).map((i) => (
                <video
                  key={i}
                  className="monitor-video"
                  ref={reproductor.videos[i]}
                  data-pista-audio="video"
                  crossOrigin="anonymous"
                  preload="auto"
                  style={{ ...estiloImagen, visibility: vacia || enImagen || reproductor.activo !== i || conLut || usaMotor ? 'hidden' : 'visible' }}
                  {...reproductor.eventos}
                />
              ))}
              {enImagen && <img ref={imagenRef} className="monitor-imagen" src={reproductor.imagen!} alt="" crossOrigin="anonymous" style={{ ...estiloImagen, ...(conLut || usaMotor ? { visibility: 'hidden' } : {}) }} />}
              {/* Con LUT: el cuadro pasa por él con WebGL (el mismo LUT que el MP4) y tapa al video o la foto. */}
              {conLut && !usaMotor && (
                <LienzoLut
                  url={mediaUrl(proyecto.id, clipActual!.lut!.archivo)}
                  intensidad={clipActual!.lut!.intensidad}
                  estilo={estiloImagen}
                  fuente={() => (enImagen ? imagenRef.current : reproductor.videos[reproductor.activo]?.current ?? null)}
                />
              )}
              {/* En pausa, lo que el monitor no pinta en vivo (el color por zonas): el cuadro ya pintado, con su encuadre. */}
              {vistaPrevia?.cuadro && !reproductor.reproduciendo && !enImagen && !usaMotor && <img className="monitor-imagen monitor-fijo" src={vistaPrevia.cuadro} alt="" />}
              {/* Las zonas tapadas del clip: lo mismo que el MP4 (un recuadro difuminado o en negro). */}
              {!vacia &&
                clipActual?.zonas?.map((z0, k) => {
                  // Si sigue algo, su sitio es el de este momento de su recorrido.
                  const z = zonaMovida?.k === k ? zonaMovida.z : ubicado ? zonaEn(z0, ubicado.tFuente) : z0
                  // Con el clip elegido, la zona se mueve arrastrándola y se agranda desde su esquina.
                  const editable = elegido?.tipo === 'clip' && elegido.id === clipActual.id && !timeline.pistas?.video?.bloqueada
                  const r = zonaEnPixeles(z, proyecto.source.width || 1920, proyecto.source.height || 1080)
                  const anchoFuente = proyecto.source.width || 1920
                  const alto = proyecto.source.height || 1080
                  const radio = Math.max(1, Math.floor((z.fuerza * Math.min(r.w, r.h)) / 5))
                  return (
                    <span
                      key={k}
                      // Con el motor, la zona ya va pintada en el cuadro: aquí queda solo para moverla.
                      className={`monitor-zona ${z.modo === 'negro' && !usaMotor ? 'is-negro' : ''} ${z.modo === 'borrar' ? 'is-borrar' : ''} ${z.modo === 'recortar' ? 'is-recortar' : ''} ${editable ? 'is-editable' : ''}`}
                      title={editable ? `Zona ${k + 1}: arrástrala para moverla; desde la esquina, cambia su tamaño` : undefined}
                      onPointerDown={editable ? (e) => arrastrarZona(e, k, z, 'mover') : undefined}
                      onClick={editable ? (e) => e.stopPropagation() : undefined}
                      style={{
                        left: `${(r.x / anchoFuente) * 100}%`,
                        top: `${(r.y / alto) * 100}%`,
                        width: `${(r.w / anchoFuente) * 100}%`,
                        height: `${(r.h / alto) * 100}%`,
                        ...(z.suave && !usaMotor && (z.modo === 'desenfoque' || z.modo === 'negro')
                          ? { maskImage: `radial-gradient(closest-side, #000 ${Math.round((1 - z.suave) * 100)}%, transparent 100%)` }
                          : {}),
                        ...(z.modo === 'desenfoque' && !usaMotor ? { backdropFilter: `blur(${((radio * 0.9 * cw) / anchoFuente).toFixed(1)}px)` } : {})
                      }}
                    >
                      {editable && <span className="monitor-zona-esquina" onPointerDown={(e) => arrastrarZona(e, k, z, 'tamano')} onClick={(e) => e.stopPropagation()} />}
                    </span>
                  )
                })}
            </div>
            </div>
            </div>
            {curvasAjuste.some(Boolean) && (
              <svg className="monitor-curvas" width="0" height="0" aria-hidden="true" focusable="false">
                {curvasAjuste.map(
                  (c, k) =>
                    c && (
                      <filter key={k} id={`${idCurvas}-aj${k}`} colorInterpolationFilters="sRGB">
                        <feComponentTransfer>
                          <feFuncR type="table" tableValues={c.r.join(' ')} />
                          <feFuncG type="table" tableValues={c.g.join(' ')} />
                          <feFuncB type="table" tableValues={c.b.join(' ')} />
                        </feComponentTransfer>
                      </filter>
                    )
                )}
              </svg>
            )}
            {(rgbPx > 0.05 || luz > 0) && (
              <svg className="monitor-curvas" width="0" height="0" aria-hidden="true" focusable="false">
                {rgbPx > 0.05 && (
                  // Como rgbashift: el rojo corrido a la izquierda, el verde quieto y el azul a la derecha, sumados.
                  <filter id={`${idCurvas}-rgb`} colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
                    <feOffset in="SourceGraphic" dx={-rgbPx} result="rojo0" />
                    <feColorMatrix in="rojo0" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="rojo" />
                    <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="verde" />
                    <feOffset in="SourceGraphic" dx={rgbPx} result="azul0" />
                    <feColorMatrix in="azul0" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="azul" />
                    <feComposite in="rojo" in2="verde" operator="arithmetic" k2="1" k3="1" result="rojoVerde" />
                    <feComposite in="rojoVerde" in2="azul" operator="arithmetic" k2="1" k3="1" />
                  </filter>
                )}
                {luz > 0 && (
                  // Como el MP4: las luces (por encima del umbral, estiradas) se desenfocan y se suman en «screen» con su fuerza.
                  <filter id={`${idCurvas}-luz`} colorInterpolationFilters="sRGB">
                    <feComponentTransfer in="SourceGraphic" result="luces">
                      <feFuncR type="linear" slope={1 / (1 - RESPLANDOR_UMBRAL)} intercept={-RESPLANDOR_UMBRAL / (1 - RESPLANDOR_UMBRAL)} />
                      <feFuncG type="linear" slope={1 / (1 - RESPLANDOR_UMBRAL)} intercept={-RESPLANDOR_UMBRAL / (1 - RESPLANDOR_UMBRAL)} />
                      <feFuncB type="linear" slope={1 / (1 - RESPLANDOR_UMBRAL)} intercept={-RESPLANDOR_UMBRAL / (1 - RESPLANDOR_UMBRAL)} />
                    </feComponentTransfer>
                    <feGaussianBlur in="luces" stdDeviation={(RESPLANDOR_RADIO * cw) / Math.max(1, z)} result="halo0" />
                    <feComponentTransfer in="halo0" result="halo">
                      <feFuncR type="linear" slope={luz} />
                      <feFuncG type="linear" slope={luz} />
                      <feFuncB type="linear" slope={luz} />
                    </feComponentTransfer>
                    <feBlend in="SourceGraphic" in2="halo" mode="screen" />
                  </filter>
                )}
              </svg>
            )}
            {curvas && (
              <svg className="monitor-curvas" width="0" height="0" aria-hidden="true" focusable="false">
                <filter id={idCurvas} colorInterpolationFilters="sRGB">
                  <feComponentTransfer>
                    <feFuncR type="table" tableValues={curvas.r.join(' ')} />
                    <feFuncG type="table" tableValues={curvas.g.join(' ')} />
                    <feFuncB type="table" tableValues={curvas.b.join(' ')} />
                  </feComponentTransfer>
                </filter>
              </svg>
            )}
          </div>
        </>
      ) : (
        <div className="monitor-vacio"><Icon name="play" size={28} /></div>
      )}
      {vista.musica && (
        <audio ref={musicaRef} data-pista-audio="musica" crossOrigin="anonymous" src={mediaUrl(proyecto.id, vista.musica.archivo)} preload="auto" loop />
      )}
      {vista.voces?.length ? <audio ref={vocesRef} data-pista-audio="voz" crossOrigin="anonymous" preload="auto" /> : null}
      {(vista.sonidos ?? []).map((s) => (
        <SonidoVista key={s.id} sonido={s} url={urlDe(s.archivo)} tiempo={reproductor.tiempo} reproduciendo={reproductor.reproduciendo} />
      ))}
      {/* Las letras propias del proyecto (las de la marca, las que trae el agente): el mismo archivo que usa el MP4. */}
      {timeline.letras?.length ? (
        <style>
          {cssLetras(timeline.letras, (archivo) => mediaUrl(proyecto.id, archivo))}
        </style>
      ) : null}
      {cw > 0 && (
        <div className={`monitor-cuadro${gotero ? ' con-gotero' : ''}`} style={{ width: cw, height: ch, ['--rotulo' as string]: `${letra.toFixed(1)}px` }}>
          {capas.map(pintarCapa)}
          {[...capas, ...capasDebajo].map(c => {
            const g = c.grafico
            if (!g || escritura !== c.id || c.bloqueado || timeline.pistas?.[esDebajo(c) ? 'debajo' : 'encima']?.bloqueada) return null
            const interior = capaEnRuta(g.capas, rutaGrafico)
            if (g.capas?.length && (interior?.tipo !== 'texto' || !cajasDeCapas(g).some(k => !k.bloqueada && k.ruta.join('.') === rutaGrafico?.join('.')))) return null
            const campos = (interior ? [interior] : g.elementos).filter(k => k.tipo === 'texto')
            return <div key={JSON.stringify([c.id, rutaGrafico, campos])} className="monitor-editar-grafico"
              onPointerDown={ev => ev.stopPropagation()} onClick={ev => ev.stopPropagation()}>
              <form onKeyDown={ev => { ev.stopPropagation(); if (ev.key === 'Escape') escribir(null) }}
                onSubmit={ev => {
                  ev.preventDefault()
                  const datos = new FormData(ev.currentTarget)
                  const valores = campos.map((_, i) => String(datos.get(String(i)) ?? ''))
                  if (valores.some(t => !t.trim() || t.length > 400)) {
                    onAviso?.('Cada texto necesita de 1 a 400 caracteres.')
                    return
                  }
                  escribir(null)
                  if (campos.every((k, i) => k.texto === valores[i])) return
                  if (g.capas && rutaGrafico && interior?.tipo === 'texto') {
                    const capas = conCapaCambiada(g.capas, rutaGrafico, k => k.tipo === 'texto' ? { ...k, texto: valores[0] } : k)
                    void moverEnGrafico(c.id, { ...g, capas })
                  } else {
                    let j = 0
                    const elementos = g.elementos.map(k => k.tipo === 'texto' ? { ...k, texto: valores[j++] } : k)
                    void moverEnGrafico(c.id, { ...g, elementos })
                  }
                }}>
                {campos.map((k, i) => {
                  const props = { 'aria-label': 'Texto del gráfico ' + (i + 1), required: true, autoFocus: i === 0, maxLength: 400, name: String(i), defaultValue: k.texto }
                  return k.texto.includes('\n') ? <textarea key={i} {...props} /> : <input key={i} {...props} />
                })}
                <button className="chip" type="submit">Aplicar</button>
                <button className="chip" type="button" onClick={() => escribir(null)}>Cancelar</button>
              </form>
            </div>
          })}
          {/* Los rótulos van debajo de los filtros (el grano y el polvo también los gastan, como en el kit); los
              subtítulos, encima y limpios. Igual que el MP4. */}
          {[...rotulos.filter((r) => !r.subtitulo), 'filtros' as const, ...rotulos.filter((r) => r.subtitulo)].map((r) => {
            if (r === 'filtros')
              return filtrosAhora && !vistaAhora ? <FiltrosVista key="filtros" filtros={filtrosAhora} tiempo={reproductor.tiempo} reproduciendo={reproductor.reproduciendo} ancho={cw} alto={ch} /> : null
            const b = borrador?.tipo === 'texto' && borrador.id === r.id ? borrador : null
            const propia = typeof r.x === 'number' && typeof r.y === 'number' ? { x: r.x, y: r.y } : null
            // Agrandándolo, se queda donde estaba (arriba, al centro o abajo si no tiene sitio propio).
            const libre = b && b.tamano === undefined ? b : propia
            const editandoTexto = escritura === r.id && !r.bloqueado && !timeline.pistas?.texto?.bloqueada
            const elegida = editandoTexto || (elegido?.tipo === 'texto' && elegido.id === r.id)
            return (
              <Rotulo
                key={r.id}
                r={r}
                tiempo={reproductor.tiempo}
                animado={reproductor.reproduciendo || !elegida || ((r.animacion === 'ola' || r.animacion === 'trama') && !editandoTexto)}
                letras={timeline.letras}
                libre={libre}
                giro={b?.giro}
                tamano={b?.tamano}
                clase={elegida || enGrupo(r.id) ? 'is-elegida' : ''}
                estiloAntes={corrido(r.id)}
                onClick={(e) => e.stopPropagation()}
                title={r.bloqueado || timeline.pistas?.texto?.bloqueada ? 'Texto bloqueado' : 'Doble clic o F2 con el texto seleccionado para editar en pausa'}
                onDoubleClick={ev => {
                  ev.stopPropagation()
                  if (!reproductor.reproduciendo && !r.bloqueado && !timeline.pistas?.texto?.bloqueada) escribir(r.id)
                }}
                edicion={editandoTexto ? <CorregirTitulo inicial={r.texto} terminar={texto => {
                  escribir(null)
                  if (!texto?.trim() || (texto === r.texto && previa === timeline)) return
                  historial.aplicar(cambiarTexto(previa, r.id, { texto }))
                  onElegir({ tipo: 'texto', id: r.id })
                }} /> : undefined}
                onPointerDown={(e) => arrastrar(e, 'texto', r.id, libre ?? centroEnCuadro(e.currentTarget))}
              >
                {elegida && !editandoTexto && !reproductor.reproduciendo && !r.bloqueado && !timeline.pistas?.texto?.bloqueada && (
                  <>
                    <span
                      className="monitor-tirador esquina se"
                      title="Arrastra para cambiar el tamaño de la letra"
                      onPointerDown={(e) => {
                        const el = e.currentTarget.closest('.monitor-rotulo') as HTMLElement
                        arrastrar(e, 'texto', r.id, { ...(propia ?? centroEnCuadro(el)), tamano: r.tamano ?? 1 }, 'ancho')
                      }}
                    />
                    <span
                      className="monitor-tirador giro"
                      title="Arrastra para girarlo (con Mayús, de 15 en 15°)"
                      onPointerDown={(e) => {
                        const el = e.currentTarget.closest('.monitor-rotulo') as HTMLElement
                        arrastrar(e, 'texto', r.id, { ...(propia ?? centroEnCuadro(el)), giro: r.giro ?? 0 }, 'giro')
                      }}
                    >
                      {b?.giro !== undefined && <span className="monitor-grados">{Math.round(b.giro)}°</span>}
                    </span>
                  </>
                )}
              </Rotulo>
            )
          })}
          {verZona && <ZonaSegura />}
          {guia.v.map((g) => (
            <span key={`v${g.v}`} className={`monitor-guia v is-${g.tipo}`} style={{ left: `${g.v * 100}%` }} />
          ))}
          {guia.h.map((g) => (
            <span key={`h${g.v}`} className={`monitor-guia h is-${g.tipo}`} style={{ top: `${g.v * 100}%` }} />
          ))}
        </div>
      )}
      {cw > 0 && (vistaAhora || vistaLuego) && (
        <div className="monitor-cuadro monitor-vista" style={{ width: cw, height: ch }} aria-hidden>
          {[vistaAhora, vistaLuego].map((t) =>
            t ? (
              <VideoVista
                key={t.clave}
                url={mediaUrl(proyecto.id, `vista-previa/${t.clave}.mp4`)}
                esperado={t === vistaAhora ? reproductor.tiempo - t.desde : 0}
                activo={t === vistaAhora}
                reproduciendo={reproductor.reproduciendo && t === vistaAhora}
              />
            ) : null
          )}
        </div>
      )}
      {src && !vacia && (
        <button
          className={`monitor-medidores-boton ${verMedidores ? 'is-on' : ''}`}
          title="Medidores de color: forma de onda, vectorscopio e histograma"
          aria-pressed={verMedidores}
          onClick={(e) => {
            e.stopPropagation()
            alternarMedidores()
          }}
        >
          <Icon name="sliders" size={14} />
        </button>
      )}
      {src && !vacia && (
        <button
          className={`monitor-medidores-boton monitor-zona-boton ${verZona ? 'is-on' : ''}`}
          title="Zona segura: el recuadro de fuera (90 %) es lo que se ve siempre; el de dentro (80 %), donde van los textos y lo importante. Al arrastrar, las cosas se pegan a sus bordes (Alt para soltarlas). No sale en el video."
          aria-pressed={verZona}
          onClick={(e) => {
            e.stopPropagation()
            alternarZona()
          }}
        >
          <Icon name="zonaSegura" size={14} />
        </button>
      )}
      {src && !vacia && (
        <button
          className={`monitor-medidores-boton monitor-iman-boton ${imantar ? 'is-on' : ''}`}
          aria-label="Imán del monitor"
          aria-pressed={imantar}
          title="Imán del monitor · Alt para mover libremente · Mayús durante el arrastre para fijar un eje"
          onClick={e => { e.stopPropagation(); alternarIman() }}
        >
          <Icon name="iman" size={14} />
        </button>
      )}
      {permiteAncla && seleccion && (
        <button className={`monitor-medidores-boton monitor-ancla-boton ${editarAncla ? 'is-on' : ''}`}
          aria-label="Editar punto de anclaje" aria-pressed={Boolean(editarAncla)}
          title="Editar punto de anclaje · Arrastra el punto para cambiar el centro de giro"
          onClick={e => { e.stopPropagation(); setEditarAncla(editarAncla ? null : seleccion.id) }}>
          <Icon name="ancla" size={14} />
        </button>
      )}
      {verMedidores && src && !vacia && (
        <Medidores
          video={reproductor.videoRef.current}
          // El color del clip y de las capas de ajuste, como lo pinta el monitor (sin los desenfoques).
          filtro={[estiloImagen.filter, filtroAjuste].filter(Boolean).join(' ').replace(/blur([^)]*)/g, '').trim()}
          tiempo={reproductor.tiempo}
          reproduciendo={reproductor.reproduciendo}
        />
      )}
      {/* La portada en el primer cuadro (como en el MP4): solo en el segundo 0, encima de todo. */}
      {src && timeline.portada?.alInicio && timeline.portada.archivo && reproductor.tiempo < 0.5 / (proyecto.source.fps > 0 ? proyecto.source.fps : 30) && cw > 0 && (
        <img className="monitor-portada" src={mediaUrl(proyecto.id, timeline.portada.archivo)} alt="" style={{ width: cw, height: ch }} />
      )}
    </div>
  )
}

/** Un tramo ya renderizado: mudo (el sonido sigue saliendo de las pistas) y al compás del cabezal. */
function VideoVista({ url, esperado, activo, reproduciendo }: { url: string; esperado: number; activo: boolean; reproduciendo: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  useSincronizar(ref, esperado, reproduciendo, 0)
  return <video ref={ref} src={url} muted preload="auto" className={activo ? undefined : 'is-oculto'} />
}

/**
 * Dónde cae un clic dentro de una capa, en fracciones de su medio (0 a 1, desde arriba a la izquierda): llevado a los
 * ejes de la capa (girándolo al revés) y con su volteo. Null si la capa no tiene tamaño.
 */
function puntoEnCapa(e: React.MouseEvent, giro: number, escala: number, c: { voltearH?: boolean; voltearV?: boolean }): { u: number; v: number } | null {
  const caja = (e.currentTarget as HTMLElement).closest('.monitor-capa') as HTMLElement | null
  if (!caja) return null
  const w = caja.offsetWidth * escala
  const h = caja.offsetHeight * escala
  if (!w || !h) return null
  const r = caja.getBoundingClientRect()
  const a = (-giro * Math.PI) / 180
  const dx = e.clientX - (r.left + r.width / 2)
  const dy = e.clientY - (r.top + r.height / 2)
  let u = 0.5 + (dx * Math.cos(a) - dy * Math.sin(a)) / w
  let v = 0.5 + (dx * Math.sin(a) + dy * Math.cos(a)) / h
  if (c.voltearH) u = 1 - u
  if (c.voltearV) v = 1 - v
  return { u, v }
}

/**
 * Las capas de un gráfico en el monitor, para elegirlas y moverlas con el ratón (como en Premiere o CapCut): un marco por
 * cada capa que se ve; la elegida, resaltada. Arrastrar una capa la mueve dentro del gráfico; al soltar, el gráfico se
 * vuelve a dibujar con ella en su sitio (mientras, su marco se queda donde la soltaste). Esc deja de elegir capas.
 */
function CapasDelGrafico({
  grafico,
  ruta,
  giro,
  escala,
  voltearH,
  voltearV,
  onElegir,
  onEditar,
  onMover
}: {
  grafico: Grafico
  ruta: RutaCapa
  giro: number
  escala: number
  voltearH: boolean
  voltearV: boolean
  onElegir: (r: RutaCapa | null) => void
  onEditar: (r: RutaCapa, bloqueada: boolean) => void
  onMover: (g: Grafico) => void
}) {
  const cajas = useMemo(() => cajasDeCapas(grafico), [grafico])
  // Lo que se lleva movido la capa que se arrastra (o que se soltó y se está dibujando), en fracciones del dibujo.
  const [corrida, setCorrida] = useState<{ ruta: RutaCapa; du: number; dv: number } | null>(null)
  useEffect(() => setCorrida(null), [grafico])
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !hayModalAbierto()) onElegir(null)
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [onElegir])
  const igual = (a: RutaCapa, b: RutaCapa) => a.length === b.length && a.every((v, k) => v === b[k])

  const agarrar = (e: React.PointerEvent, k: (typeof cajas)[number]) => {
    e.preventDefault()
    e.stopPropagation()
    onElegir(k.ruta)
    if (k.bloqueada) return
    const caja = (e.currentTarget as HTMLElement).closest('.monitor-capa') as HTMLElement | null
    const t = tamanoDibujo(grafico)
    if (!caja || !t || !caja.offsetWidth || !caja.offsetHeight) return
    const x0 = e.clientX
    const y0 = e.clientY
    const a = (-giro * Math.PI) / 180
    // Del ratón (píxeles de la pantalla) a fracciones del dibujo: al revés del giro y la escala de la capa, y su volteo.
    const enDibujo = (ev: PointerEvent) => {
      const dx = ev.clientX - x0
      const dy = ev.clientY - y0
      let du = (dx * Math.cos(a) - dy * Math.sin(a)) / (caja.offsetWidth * escala)
      let dv = (dx * Math.sin(a) + dy * Math.cos(a)) / (caja.offsetHeight * escala)
      if (voltearH) du = -du
      if (voltearV) dv = -dv
      return { du, dv, lejos: Math.hypot(dx, dy) > 2 }
    }
    const mover = (ev: PointerEvent) => {
      const d = enDibujo(ev)
      if (d.lejos) setCorrida({ ruta: k.ruta, du: d.du, dv: d.dv })
    }
    const soltar = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', mover)
      window.removeEventListener('pointerup', soltar)
      const d = enDibujo(ev)
      if (!d.lejos) {
        setCorrida(null)
        return
      }
      // En píxeles de diseño, y en los ejes de la capa si está dentro de grupos girados.
      const m = arrastreEnCapa(d.du * t.ancho, d.dv * t.alto, k.giroGrupos)
      setCorrida({ ruta: k.ruta, du: d.du, dv: d.dv })
      onMover({
        ...grafico,
        capas: conCapaCambiada(grafico.capas ?? [], k.ruta, (c) => ({ ...c, x: Math.round((c.x + m.dx) * 10) / 10, y: Math.round((c.y + m.dy) * 10) / 10 }))
      })
    }
    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', soltar)
  }

  return (
    <>
      {cajas.map((k) => {
        const movida = corrida && igual(corrida.ruta, k.ruta) ? corrida : null
        const x = k.x + (movida?.du ?? 0)
        const y = k.y + (movida?.dv ?? 0)
        const elegida = igual(k.ruta, ruta)
        return (
          <span
            key={k.ruta.join('-')}
            className={`monitor-grafico-capa ${elegida ? 'is-elegida' : ''} ${k.bloqueada ? 'is-bloqueada' : ''}`}
            title={k.bloqueada ? 'Bloqueada: quítale el candado en «Gráficos» para moverla' : 'Arrastra para moverla dentro del gráfico'}
            style={{
              left: `${((voltearH ? 1 - x : x) - k.w / 2) * 100}%`,
              top: `${((voltearV ? 1 - y : y) - k.h / 2) * 100}%`,
              width: `${k.w * 100}%`,
              height: `${k.h * 100}%`,
              ...(k.giro ? { transform: `rotate(${voltearH !== voltearV ? -k.giro : k.giro}deg)` } : {})
            }}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={e => { e.stopPropagation(); onEditar(k.ruta, k.bloqueada) }}
            onPointerDown={(e) => agarrar(e, k)}
          />
        )
      })}
    </>
  )
}

/**
 * Los cristales de un gráfico: un trozo con backdrop-filter por cada uno, en su sitio dentro de la capa, que desenfoca lo
 * que hay detrás (el dibujo del gráfico va encima, con su tinte y su reflejo).
 */
function CristalesCapa({ grafico, anchoPx }: { grafico: Grafico; anchoPx: number }) {
  const zonas = useMemo(() => zonasCristal(grafico), [grafico])
  if (!zonas.length) return null
  return (
    <>
      {zonas.map((z, k) => {
        const blur = `blur(${(z.desenfoque * anchoPx).toFixed(2)}px)`
        return (
          <span
            key={k}
            className="monitor-capa-cristal"
            style={{
              left: `${(z.x - z.w / 2) * 100}%`,
              top: `${(z.y - z.h / 2) * 100}%`,
              width: `${z.w * 100}%`,
              height: `${z.h * 100}%`,
              borderRadius: z.elipse ? '50%' : `${((z.rx / z.w) * 100).toFixed(3)}% / ${((z.ry / z.h) * 100).toFixed(3)}%`,
              ...(z.giro ? { transform: `rotate(${z.giro}deg)` } : {}),
              backdropFilter: blur,
              WebkitBackdropFilter: blur
            }}
          />
        )
      })}
    </>
  )
}

/** Una toma de apoyo encima: un video mudo que sigue al cabezal. */
function CapaVideo({ capa, url, tiempo, reproduciendo, largo }: { capa: CapaTL; url: string; tiempo: number; reproduciendo: boolean; largo?: number }) {
  const ref = useRef<HTMLVideoElement>(null)
  // Un clip más corto que la capa vuelve a empezar (como en el MP4).
  const t = (capa.desde ?? 0) + Math.max(0, tiempo - capa.inicio)
  useSincronizar(ref, largo && largo > 0.1 ? t % largo : t, reproduciendo)
  return <video ref={ref} src={url} muted preload="auto" crossOrigin="anonymous" data-fuente-capa="" />
}

/** Una capa con chroma key: su video o su foto queda oculto y encima va el cuadro con el color quitado (WebGL, como el MP4). */
function CapaCroma({ capa, url, esImagen, tiempo, reproduciendo, largo }: { capa: CapaTL; url: string; esImagen: boolean; tiempo: number; reproduciendo: boolean; largo?: number }) {
  const caja = useRef<HTMLDivElement>(null)
  // Si WebGL no arranca, el video o la foto se queda a la vista (sin el chroma key) en vez de desaparecer.
  const [falla, setFalla] = useState(false)
  return (
    <div ref={caja} className={`monitor-croma${falla ? ' sin-webgl' : ''}`}>
      {esImagen ? <img src={url} alt="" draggable={false} crossOrigin="anonymous" data-fuente-capa="" /> : <CapaVideo capa={capa} url={url} tiempo={tiempo} reproduciendo={reproduciendo} largo={largo} />}
      <LienzoCroma onFallo={() => setFalla(true)} croma={capa.croma!} fuente={() => caja.current?.querySelector<HTMLVideoElement | HTMLImageElement>('[data-fuente-capa]') ?? null} />
    </div>
  )
}

/** Un efecto de sonido: suena solo en su tramo. */
function SonidoVista({ sonido, url, tiempo, reproduciendo }: { sonido: SonidoTL; url: string; tiempo: number; reproduciendo: boolean }) {
  const ref = useRef<HTMLAudioElement>(null)
  const dentro = tiempo >= sonido.inicio && tiempo < sonido.inicio + sonido.duracion
  useSincronizar(
    ref,
    dentro ? tiempo - sonido.inicio + (sonido.desde ?? 0) : null,
    reproduciendo,
    (sonido.volumen ?? VOLUMEN_SONIDO) * gananciaFundido(tiempo - sonido.inicio, sonido.duracion, sonido.entra, sonido.sale)
  )
  return <audio ref={ref} data-pista-audio="sonidos" crossOrigin="anonymous" src={url} preload="auto" />
}

/** La viñeta del MP4 (el «vignette» de ffmpeg: cos⁴ del ángulo, en círculo hasta la esquina) como degradado de CSS. */
function fondoVineta(fuerza: number): string {
  const k = Math.tan(0.2 + 0.6 * fuerza)
  const paradas = Array.from({ length: 11 }, (_, i) => `rgba(0,0,0,${(1 - 1 / (1 + (k * i / 10) ** 2) ** 2).toFixed(4)}) ${i * 10}%`)
  return `radial-gradient(circle farthest-corner at center, ${paradas.join(', ')})`
}

/**
 * La trama del MP4 (una rejilla de ondas en «overlay») como dos máscaras: dónde aclara y dónde oscurece, y cuánto.
 * Un «overlay» de CSS no llega al video, porque el cuadro está aislado de él, y dejaba un velo gris.
 */
function mascarasTrama(fuerza: number, ancho: number, alto: number): [string, string] {
  const dpr = window.devicePixelRatio || 1
  const w = Math.max(1, Math.round(ancho * dpr))
  const h = Math.max(1, Math.round(alto * dpr))
  const k = (2 * Math.PI) / (w / 180)
  const lienzo = document.createElement('canvas')
  lienzo.width = w
  lienzo.height = h
  const ctx = lienzo.getContext('2d')
  if (!ctx) return ['none', 'none']
  const mascara = (signo: 1 | -1) => {
    const img = ctx.createImageData(w, h)
    for (let y = 0, i = 3; y < h; y++) {
      const sy = signo * Math.sin(y * k) * 255 * 0.45 * fuerza
      for (let x = 0; x < w; x++, i += 4) img.data[i] = Math.max(0, Math.sin(x * k) * sy)
    }
    ctx.putImageData(img, 0, 0)
    return `url(${lienzo.toDataURL()})`
  }
  return [mascara(1), mascara(-1)]
}

/** «Overlay» con blanco y con negro sobre lo que hay detrás: min(1, 2v) y max(0, 2v − 1). */
const SOBRE_TRAMA = ['brightness(2)', 'invert(1) brightness(2) invert(1)']

/**
 * Los filtros del video en el monitor, como en el MP4: la viñeta es un degradado; la trama, una rejilla fija; el
 * grano y el polvo, un lienzo que cambia en cada cuadro al reproducir; el parpadeo, un velo que tiembla.
 */
function FiltrosVista({ filtros, tiempo, reproduciendo, ancho, alto }: { filtros: FiltrosTL; tiempo: number; reproduciendo: boolean; ancho: number; alto: number }) {
  const lienzo = useRef<HTMLCanvasElement>(null)
  const { grano = 0, polvo = 0, trama = 0, vineta = 0, parpadeo = 0 } = filtros
  useEffect(() => {
    const cv = lienzo.current
    if (!cv || (!grano && !polvo)) return
    const w = Math.max(16, Math.round(ancho / 3))
    const h = Math.max(16, Math.round(alto / 3))
    cv.width = w
    cv.height = h
    const ctx = cv.getContext('2d')
    if (!ctx) return
    let cuadro = 0
    let vivo = true
    const pintar = () => {
      const img = ctx.createImageData(w, h)
      const d = img.data
      for (let i = 0; i < d.length; i += 4) {
        // Grano: aclara u oscurece un poco al azar, tanto como el «noise» del MP4; polvo: alguna mota blanca. La fuerza va
        // en la transparencia y no en un «overlay»: el cuadro está aislado del video y la mezcla dejaba un velo gris.
        const mota = polvo && Math.random() > 1 - 0.0016 * polvo
        const g = (Math.random() * 2 - 1) * 60 * grano
        d[i] = d[i + 1] = d[i + 2] = mota || g > 0 ? 255 : 0
        d[i + 3] = mota ? 255 * 0.7 * polvo : grano ? Math.abs(g) + Math.random() : 0
      }
      ctx.putImageData(img, 0, 0)
      // La raya vertical que salta de sitio, como en el MP4.
      if (polvo && cuadro % 7 > 4) {
        ctx.fillStyle = `rgba(255,255,255,${0.47 * polvo})`
        ctx.fillRect((cuadro * 97) % w, 0, 1, h)
      }
      cuadro++
    }
    pintar()
    if (!reproduciendo) return
    const id = window.setInterval(() => vivo && pintar(), 1000 / 24)
    return () => {
      vivo = false
      window.clearInterval(id)
    }
  }, [grano, polvo, reproduciendo, ancho, alto])
  const brillo = parpadeo ? 0.045 * parpadeo * Math.sin(tiempo * 31) * Math.sin(tiempo * 7.3) : 0
  const tramas = useMemo(() => (trama > 0 ? mascarasTrama(trama, ancho, alto) : []), [trama, ancho, alto])
  return (
    <div className="monitor-filtros" aria-hidden>
      {tramas.map((mascara, i) => (
        <div key={i} className="monitor-filtro" style={{ backdropFilter: SOBRE_TRAMA[i], maskImage: mascara, maskSize: '100% 100%' }} />
      ))}
      {(grano > 0 || polvo > 0) && <canvas ref={lienzo} className="monitor-filtro" />}
      {vineta > 0 && (
        <div className="monitor-filtro" style={{ background: fondoVineta(vineta) }} />
      )}
      {brillo !== 0 && <div className="monitor-filtro" style={{ background: brillo > 0 ? '#fff' : '#000', opacity: Math.abs(brillo) }} />}
    </div>
  )
}

/**
 * Los tiradores de la capa elegida: las cuatro esquinas cambian su tamaño (sobre su centro), el de arriba la gira y
 * los de los lados la recortan (como en Canva). Van sobre lo que se ve de ella (lo recortado no cuenta).
 */
function PuntoAncla({ ancla, giro, escala, previsualizar, confirmar }: {
  ancla: { x: number; y: number }
  giro: number
  escala: number
  previsualizar: (a: { x: number; y: number } | null) => void
  confirmar: (a: { x: number; y: number }) => void
}) {
  function empezar(e: React.PointerEvent<HTMLSpanElement>) {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const caja = e.currentTarget.closest('.monitor-capa') as HTMLElement | null
    if (!caja) return
    const [w, h] = [Math.max(1, caja.offsetWidth), Math.max(1, caja.offsetHeight)]
    const [x0, y0] = [e.clientX, e.clientY]
    const rad = (giro * Math.PI) / 180
    let ultimo: { x: number; y: number } | null = null
    const mover = (ev: PointerEvent) => {
      // El movimiento en la pantalla, deshecho el giro y la escala de la capa, es el que hay sobre la capa misma.
      const dx = ev.clientX - x0
      const dy = ev.clientY - y0
      const lx = (dx * Math.cos(rad) + dy * Math.sin(rad)) / Math.max(0.05, escala)
      const ly = (-dx * Math.sin(rad) + dy * Math.cos(rad)) / Math.max(0.05, escala)
      const a = { x: Math.min(1, Math.max(0, ancla.x + lx / w)), y: Math.min(1, Math.max(0, ancla.y + ly / h)) }
      ultimo = { x: Math.round(a.x * 1000) / 1000, y: Math.round(a.y * 1000) / 1000 }
      previsualizar(ultimo)
    }
    const cancelar = () => {
      window.removeEventListener('pointermove', mover)
      window.removeEventListener('pointerup', soltar)
      window.removeEventListener('pointercancel', cancelar)
      window.removeEventListener('blur', cancelar)
      window.removeEventListener('keydown', tecla, true)
      previsualizar(null)
    }
    const tecla = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return
      ev.preventDefault()
      ev.stopPropagation()
      cancelar()
    }
    const soltar = () => {
      cancelar()
      if (ultimo && (ultimo.x !== ancla.x || ultimo.y !== ancla.y)) confirmar(ultimo)
    }
    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', soltar)
    window.addEventListener('pointercancel', cancelar)
    window.addEventListener('blur', cancelar)
    window.addEventListener('keydown', tecla, true)
  }
  return (
    <span
      className="monitor-ancla"
      style={{ left: `${ancla.x * 100}%`, top: `${ancla.y * 100}%` }}
      title="Punto de anclaje: la capa gira y crece desde aquí. Arrástralo para cambiarlo."
      onPointerDown={empezar}
      onClick={(e) => e.stopPropagation()}
    />
  )
}

function TiradoresCapa({
  recorte,
  elegida,
  editable,
  giro,
  onArrastrar
}: {
  recorte: RecorteCapa | undefined
  elegida: boolean
  editable: boolean
  /** Mientras se gira: el giro, para verlo en grados. */
  giro: number | undefined
  onArrastrar: (e: React.PointerEvent, modo: ModoArrastre) => void
}) {
  const r = recorte ?? { izq: 0, der: 0, arriba: 0, abajo: 0 }
  const marco: React.CSSProperties = { left: `${r.izq * 100}%`, right: `${r.der * 100}%`, top: `${r.arriba * 100}%`, bottom: `${r.abajo * 100}%` }
  return (
    <span className={`monitor-capa-marco ${elegida ? 'is-elegida' : ''}`} style={marco}>
      {editable && (
        <>
          {(['nw', 'ne', 'sw', 'se'] as const).map((k) => (
            <span key={k} className={`monitor-tirador esquina ${k}`} title="Arrastra para cambiar el tamaño" onPointerDown={(e) => onArrastrar(e, 'ancho')} />
          ))}
          {(
            [
              ['izq', 'Arrastra para recortar por la izquierda'],
              ['der', 'Arrastra para recortar por la derecha'],
              ['arriba', 'Arrastra para recortar por arriba'],
              ['abajo', 'Arrastra para recortar por abajo']
            ] as const
          ).map(([k, titulo]) => (
            <span key={k} className={`monitor-tirador lado ${k}`} title={titulo} onPointerDown={(e) => onArrastrar(e, `recorte-${k}`)} />
          ))}
          <span className="monitor-tirador giro" title="Arrastra para girarla (con Mayús, de 15 en 15°)" onPointerDown={(e) => onArrastrar(e, 'giro')}>
            {giro !== undefined && <span className="monitor-grados">{Math.round(giro)}°</span>}
          </span>
        </>
      )}
    </span>
  )
}

/** La zona segura, como en Premiere y HyperFrames: acción (90 %) y títulos (80 %), con una marca en el medio de cada lado. */
function ZonaSegura() {
  const caja = (m: number) => {
    const a = m * 100
    const b = 100 - a
    return (
      <>
        <rect x={a} y={a} width={b - a} height={b - a} />
        <line x1={50} y1={a} x2={50} y2={a + 2} />
        <line x1={50} y1={b} x2={50} y2={b - 2} />
        <line x1={a} y1={50} x2={a + 1.2} y2={50} />
        <line x1={b} y1={50} x2={b - 1.2} y2={50} />
      </>
    )
  }
  return (
    <svg className="monitor-zona-segura" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <g className="accion">{caja(ZONA_ACCION)}</g>
      <g className="titulo">{caja(ZONA_TITULO)}</g>
    </svg>
  )
}

function CorregirTitulo({ inicial, terminar }: { inicial: string; terminar: (texto?: string) => void }) {
  const campo = useRef<HTMLSpanElement>(null)
  const listo = useRef(false)
  useEffect(() => {
    const el = campo.current
    if (!el) return
    el.textContent = inicial
    el.focus()
    window.getSelection()?.selectAllChildren(el)
  }, [inicial])
  function salir(cancelar = false) {
    if (listo.current) return
    listo.current = true
    const el = campo.current
    if (cancelar || !el) return terminar()
    // innerText transforma las mayúsculas visuales en letras definitivas.
    el.style.textTransform = 'none'
    terminar(el.innerText)
  }
  return <span ref={campo} role="textbox" aria-label="Editar título" contentEditable="plaintext-only"
    style={{ cursor: 'text', userSelect: 'text', outline: '1px solid currentColor', whiteSpace: 'pre-wrap' }}
    onPointerDown={ev => ev.stopPropagation()} onBlur={() => salir()}
    onKeyDown={ev => {
      ev.stopPropagation()
      if (ev.nativeEvent.isComposing) return
      if (ev.key === 'Escape' || (ev.key === 'Enter' && !ev.shiftKey)) {
        ev.preventDefault()
        salir(ev.key === 'Escape')
      }
    }} />
}
