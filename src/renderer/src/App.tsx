import { useEffect, useRef, useState } from 'react'
import type { OpcionesExport, Preferencias, Progreso } from '../../shared/api'
import type { BrandKit, Project } from '../../shared/types'
import { BrandView } from './components/BrandView'
import { AgentePanel } from './components/AgentePanel'
import { RevisionEntrega } from './components/RevisionEntrega'
import { recuperarMedios, type DecisionEntrega } from '../../shared/revision'
import { Editor } from './components/Editor'
import { AvisoActualizacion } from './components/AvisoActualizacion'
import { Novedades } from './components/Novedades'
import { Inicio } from './components/Inicio'
import { GuiaInicio } from './components/GuiaInicio'
import { Recorrido } from './components/Recorrido'
import { Marea } from './components/Marea'
import { BarraChats, Escritorio } from './components/BarraChats'
import { VentanaAjustes } from './components/VentanaAjustes'
import { MisVideos } from './components/MisVideos'
import { TiendaEstilos } from './components/TiendaEstilos'
import { EstudioAgente, type ExtrasChat } from './components/EstudioAgente'
import { ChatCreacion } from './components/ChatCreacion'
import type { AjustesCreacion, Creacion, MensajeCreacion, PeticionCreacion } from '../../shared/creacion'
import { esAprobacion } from '../../shared/modoagente'
import type { PuenteEditor } from './components/ChatAgente'
import type { MensajeChat } from '../../shared/chat'
import { useAgentes } from './hooks/agentes'
import { Opciones } from './components/Opciones'
import { Protector } from './components/Protector'
import { Toast } from './components/Toast'
import { TopBar } from './components/TopBar'
import { Icon } from './Icons'
import { MarcaObsicut } from './components/Marca'
import { conMarcaEnSubtitulos, estiloDelProyecto, timelineInicial, type Timeline } from '../../shared/timeline'

/** La transcripción no entra en la huella: es grande y el guardado la omite. */
function huella(proyecto: Project): string {
  const { timeline, brand, chat, chatAjustes } = proyecto
  return JSON.stringify({ timeline, brand, chat, chatAjustes })
}

/** Lo guardado en este equipo (sin almacenamiento, nada). */
function leerLocal(clave: string): string | null {
  try {
    return localStorage.getItem(clave)
  } catch {
    return null
  }
}

function guardarLocal(clave: string, valor: string) {
  try {
    localStorage.setItem(clave, valor)
  } catch {
    // Sin almacenamiento: no se recuerda.
  }
}

/** Dos notas cortas: el aviso de que algo terminó. */
function campana() {
  try {
    const ctx = new AudioContext()
    ;[660, 990].forEach((f, i) => {
      const osc = ctx.createOscillator()
      const gan = ctx.createGain()
      osc.frequency.value = f
      gan.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.14)
      gan.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + i * 0.14 + 0.02)
      gan.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.14 + 0.3)
      osc.connect(gan).connect(ctx.destination)
      osc.start(ctx.currentTime + i * 0.14)
      osc.stop(ctx.currentTime + i * 0.14 + 0.32)
    })
    setTimeout(() => void ctx.close(), 900)
  } catch {
    // Sin audio: el aviso queda en la notificación.
  }
}

function mensajeDe(error: unknown): string {
  const texto = error instanceof Error ? error.message : String(error)
  return texto.replace(/^Error invoking remote method '[^']+':\s*/, '')
}

export default function App() {
  const [vistaReal, setVista] = useState('inicio')
  // Ajustes es una ventana flotante: la pantalla de debajo (Inicio, el editor…) queda como estaba.
  const [vistaPrevia, setVistaPrevia] = useState('inicio')
  const verAjustes = vistaReal === 'ajustes'
  const vista = verAjustes ? vistaPrevia : vistaReal
  useEffect(() => {
    if (vistaReal !== 'ajustes') setVistaPrevia(vistaReal)
  }, [vistaReal])
  // El estilo que se eligió con «Probar ya» en la sección «Estilos» (el inicio lo deja marcado).
  const [estiloInicio, setEstiloInicio] = useState<string | null>(null)
  const [proyectos, setProyectos] = useState<Project[]>([])
  const [proyecto, setProyecto] = useState<Project | null>(null)
  const [progreso, setProgreso] = useState<Progreso | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  /** El proyecto que se abrió con su versión anterior mientras la nueva del agente se prepara (el editor lo avisa). */
  // Los proyectos que esperan su versión nueva del agente (con cuántas aperturas a la vez): cada una quita solo la suya.
  const [versionEnCamino, setVersionEnCamino] = useState<Record<string, number>>({})
  const marcarVersionEnCamino = (id: string) => setVersionEnCamino((v) => ({ ...v, [id]: (v[id] ?? 0) + 1 }))
  const quitarVersionEnCamino = (id: string) =>
    setVersionEnCamino((v) => {
      const resto = { ...v }
      const n = (resto[id] ?? 0) - 1
      if (n > 0) resto[id] = n
      else delete resto[id]
      return resto
    })
  const [verNovedades, setVerNovedades] = useState(false)
  // La guía de primer uso: sale sola una vez (hasta que se cierra) y se puede volver a ver desde Ajustes.
  const [verGuia, setVerGuia] = useState(false)
  // El recorrido de bienvenida (pantalla completa) lo ve solo quien abre Obsicut por primera vez.
  const [verRecorrido, setVerRecorrido] = useState(false)
  const [tieneMarca, setTieneMarca] = useState(false)
  useEffect(() => {
    void window.recorte.preferenciasCargar().then((p) => {
      setTieneMarca(Boolean(p.marca))
      // Solo en el primer uso de verdad: quien ya vio novedades de una versión no la necesita.
      if (!p.guiaVista && !p.novedadesVistas) setVerRecorrido(true)
    }).catch(() => {})
  }, [])
  // Al terminar el recorrido entra la marea: tapa la pantalla, ahí se quita el recorrido, y se retira dejando ver la app.
  const [verMarea, setVerMarea] = useState(false)
  function cerrarRecorrido() {
    setVerMarea(true)
    void window.recorte.preferenciasGuardar({ guiaVista: true }).catch(() => {})
  }
  function cerrarGuia() {
    setVerGuia(false)
    void window.recorte.preferenciasGuardar({ guiaVista: true }).catch(() => {})
  }
  const [cargando, setCargando] = useState(true)
  const [importando, setImportando] = useState(false)
  const [creando, setCreando] = useState(false)
  const [creaciones, setCreaciones] = useState<Creacion[]>([])
  const [creacion, setCreacion] = useState<Creacion | null>(null)
  // El chat del agente, plegado para dejar más sitio al editor. Cada proyecto abre como le toca: plegado si lo
  // editas a mano y todavía no le pediste nada al agente, abierto si viene de una conversación o ya tiene chat.
  const [chatPlegado, setChatPlegado] = useState(false)
  // «Modo Pro»: las herramientas de Premiere (marcas, entrada y salida, Extraer…) se ven solo si lo pides (se recuerda).
  const [modoPro, setModoPro] = useState(() => leerLocal('recorte.modoPro') === '1')
  useEffect(() => guardarLocal('recorte.modoPro', modoPro ? '1' : '0'), [modoPro])
  // La barra de la izquierda en el editor: angosta (solo íconos) salvo que la abras (se recuerda).
  const [barraAncha, setBarraAncha] = useState(() => leerLocal('recorte.barraAncha') === '1')
  useEffect(() => guardarLocal('recorte.barraAncha', barraAncha ? '1' : '0'), [barraAncha])
  /** Las creaciones en las que trabaja el agente, con cuándo empezó cada una (puede haber varias a la vez). */
  const [enCurso, setEnCurso] = useState<Record<string, number>>({})
  /** El último aviso de progreso de cada creación (uno por creación: no se pisan entre ellas). */
  const [progresoCreacion, setProgresoCreacion] = useState<Record<string, Progreso>>({})
  const trabajandoCreacion = Boolean(creacion && enCurso[creacion.id])
  // El proyecto abierto salió de una conversación: su chat es el de esa conversación.
  const chatVinculado = Boolean(proyecto && creacion?.modo === 'agente' && creacion.proyectoEditor === proyecto.id)
  useEffect(() => {
    if (proyecto) setChatPlegado(!chatVinculado && !proyecto.chat?.length)
    // Solo al abrir otro proyecto o al cambiar de chat: después lo pliega o despliega quien edita.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proyecto?.id, chatVinculado])
  // Un panel del editor dejó un pedido escrito en el chat: se abre para que se vea.
  useEffect(() => {
    const abrir = () => setChatPlegado(false)
    window.addEventListener('recorte:pedir-chat', abrir)
    return () => window.removeEventListener('recorte:pedir-chat', abrir)
  }, [])
  // Lo último de enCurso para los avisos de progreso, y las creaciones que el agente sigue solo
  // (tras renovarse el uso del plan) sin que la interfaz lo haya pedido.
  const enCursoRef = useRef(enCurso)
  enCursoRef.current = enCurso
  const solos = useRef(new Set<string>())
  const terminoSoloRef = useRef<(id: string) => void>(() => {})
  const [exportando, setExportando] = useState(false)
  const guardado = useRef({ id: '', huella: '', revision: 0, timeline: undefined as Timeline | undefined })
  const [conflicto, setConflicto] = useState<Project | null>(null)
  const [errorRevision, setErrorRevision] = useState<string>()
  const [decidiendo, setDecidiendo] = useState(false)
  const proyectoRef = useRef(proyecto)
  proyectoRef.current = proyecto
  const agentes = useAgentes(setAviso)
  const [carpetaVideos, setCarpetaVideos] = useState<string | undefined>()
  useEffect(() => {
    void window.recorte.carpetaEstado().then((e) => setCarpetaVideos(e.ruta)).catch(() => {})
  }, [vistaReal])
  const preferencias = useRef<Preferencias>({ avisoNotificacion: true, avisoSonido: true })
  useEffect(() => {
    void window.recorte.preferenciasCargar().then((p) => (preferencias.current = p)).catch(() => {})
  }, [vistaReal])

  /** Un trabajo largo terminó: si Obsicut no está a la vista, avisa (según Ajustes → Avisos). */
  function avisarFin(texto: string) {
    if (document.hasFocus()) return
    const p = preferencias.current
    if (p.avisoNotificacion && 'Notification' in window) new Notification('Obsicut', { body: texto, silent: true })
    if (p.avisoSonido) campana()
  }
  // El editor comparte con el chat su timeline, el cabezal y su deshacer.
  const puente = useRef<PuenteEditor | null>(null)

  const progresoActual = progreso && proyecto && progreso.id === proyecto.id ? progreso : null

  function confirmar(p: Project) {
    guardado.current = { id: p.id, huella: huella(p), timeline: p.timeline, revision: p.revisionEdicion ?? 0 }
  }

  // Los cambios de proyecto y el cierre deben esperar la escritura, incluso si aún
  // no han transcurrido los 700 ms del autoguardado.
  function guardarAhora(respuesta?: Timeline) {
    const actual = proyectoRef.current
    const g = guardado.current
    if (!actual || actual.id !== g.id) return !respuesta
    const p = respuesta ? { ...actual, timeline: respuesta } : actual
    if (huella(p) === g.huella) return true
    try {
      const r = window.recorte.guardarAlCerrar({ ...p, revisionEdicion: g.revision }, respuesta ? 'chat' : undefined)
      if (r.error || r.revision == null) throw new Error(r.error ?? 'No se confirmó el guardado.')
      confirmar({ ...p, revisionEdicion: r.revision })
      if (respuesta && r.revision !== g.revision) {
        setProyecto({ ...p, revisionEdicion: r.revision, revisionAgente: r.revision, antesDelAgente: actual.timeline, cambioEntrega: undefined })
      }
      return true
    } catch (e) {
      setAviso(`No pude guardar el proyecto. ${mensajeDe(e)}`)
      return false
    }
  }

  function abrir(original: Project) {
    if (!guardarAhora()) return
    // Al volver al mismo proyecto desde la conversación, la respuesta pudo salir
    // del disco antes de que se guardara el último retoque.
    const local = proyectoRef.current
    if (local?.id === original.id && guardado.current.revision > (original.revisionEdicion ?? 0)) {
      original = { ...original, timeline: local.timeline, chat: local.chat, brand: local.brand, chatAjustes: local.chatAjustes, revisionEdicion: guardado.current.revision }
    }
    // Los proyectos viejos (y los recién importados) aún no tienen timeline: nace con
    // todo el material en un clip. Se guarda en cuanto el usuario la toque.
    const p = original.timeline ? original : { ...original, timeline: timelineInicial(original.source.duration) }
    setProyecto(p)
    confirmar(p)
    if (p.avisoEntrega && !p.timelinePendiente) setAviso(p.avisoEntrega)
    setConflicto(null)
    setErrorRevision(undefined)
  }

  function recibirEdicion(nuevo: Project, conTimeline: boolean) {
    const local = proyectoRef.current
    if (!local || local.id !== nuevo.id) return
    const g = guardado.current
    const revision = nuevo.revisionEdicion ?? 0
    if (revision < g.revision) return
    const cambio = conTimeline && nuevo.timeline && (revision > g.revision ||
      (!nuevo.timelinePendiente && JSON.stringify(nuevo.timeline) !== JSON.stringify(g.timeline)))
    if (cambio && JSON.stringify(local.timeline) !== JSON.stringify(g.timeline) &&
        JSON.stringify(local.timeline) !== JSON.stringify(nuevo.timeline)) {
      setConflicto(nuevo)
      return
    }
    if (cambio && nuevo.timeline) {
      guardado.current = { ...g, revision, timeline: nuevo.timeline,
        huella: huella(local) === g.huella ? huella({ ...local, timeline: nuevo.timeline }) : '' }
      if (puente.current?.proyecto?.id === local.id) puente.current.aplicar(nuevo.timeline)
      setAviso('El agente editó el proyecto. Ctrl+Z recupera la edición anterior.')
    }
    setProyecto(p => p?.id !== nuevo.id ? p : {
      ...p, name: nuevo.name, medios: nuevo.medios, mediosRetirados: nuevo.mediosRetirados, transcription: nuevo.transcription,
      language: nuevo.language, timelineSalida: nuevo.timelineSalida,
      ...(conTimeline ? { timelinePendiente: nuevo.timelinePendiente, entregaPendiente: nuevo.entregaPendiente,
        antesDelAgente: nuevo.antesDelAgente, revisionAgente: nuevo.revisionAgente, avisoEntrega: nuevo.avisoEntrega, salidaAceptada: nuevo.salidaAceptada,
        ...(cambio ? { timeline: nuevo.timeline, revisionEdicion: revision } : {}) } : {})
    })
  }

  useEffect(() => {
    const quitar = window.recorte.onProyectoExterno(({ proyecto: nuevo, conTimeline }) => {
      recibirEdicion(nuevo, conTimeline)
      if (nuevo.transcription === 'lista') {
        void window.recorte.abrirProyecto(nuevo.id).then((completo) => {
          if (completo?.transcript) setProyecto((p) => (p && p.id === nuevo.id ? { ...p, transcript: completo.transcript } : p))
        })
      }
      void recargarProyectos()
    })
    const quitarAbrir = window.recorte.onAbrirProyecto((id) => {
      void (async () => {
        setVista('proyectos')
        if (proyectoRef.current?.id === id) return
        const p = await window.recorte.abrirProyecto(id)
        if (p) abrir(p)
      })()
    })
    return () => {
      quitar()
      quitarAbrir()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  async function recargarProyectos() {
    try {
      setProyectos(await window.recorte.listarProyectos())
    } catch {
      // La lista lateral es secundaria: si falla, el proyecto abierto sigue funcionando.
    }
  }

  useEffect(() => {
    let vivo = true

    void (async () => {
      try {
        // Como en cualquier editor de video, se empieza en la pantalla de inicio:
        // el usuario elige qué proyecto abrir.
        const [lista, hechas] = await Promise.all([
          window.recorte.listarProyectos(),
          window.recorte.creacionesListar().catch(() => [] as Creacion[])
        ])
        if (!vivo) return
        setProyectos(lista)
        setCreaciones(hechas)
      } catch (error) {
        if (!vivo) return
        setAviso(`No pude leer tus proyectos: ${mensajeDe(error)}`)
      } finally {
        if (vivo) setCargando(false)
      }
    })()

    return () => {
      vivo = false
    }
  }, [])

  useEffect(
    () =>
      window.recorte.onProgreso((evento) => {
        setProgreso(evento)
        if (evento.fase === 'creacion') {
          setProgresoCreacion((p) => ({ ...p, [evento.id]: evento }))
          if (evento.pct < 1 && !enCursoRef.current[evento.id] && !solos.current.has(evento.id)) {
            // Lo empezó el proceso principal (sigue solo tras el límite de uso): se ve trabajando.
            solos.current.add(evento.id)
            setEnCurso((e) => ({ ...e, [evento.id]: evento.desde ?? Date.now() }))
          } else if (evento.pct >= 1 && solos.current.has(evento.id)) {
            solos.current.delete(evento.id)
            setEnCurso(({ [evento.id]: _, ...resto }) => resto)
            terminoSoloRef.current(evento.id)
          }
          // La hora real de inicio la sabe el proceso principal.
          const desde = evento.desde
          if (desde !== undefined) setEnCurso((e) => (e[evento.id] !== undefined && e[evento.id] !== desde ? { ...e, [evento.id]: desde } : e))
        }
      }),
    []
  )

  // Si la ventana volvió de una caída, o algo falló por dentro, se dice.
  useEffect(() => {
    void window.recorte.falloAlVolver().then((t) => t && setAviso(t)).catch(() => {})
    return window.recorte.onFalloAviso(setAviso)
  }, [])

  useEffect(() => {
    if (!aviso) return
    const reloj = setTimeout(() => setAviso(null), 5600)
    return () => clearTimeout(reloj)
  }, [aviso])

  useEffect(() => {
    const cerrar = (e: BeforeUnloadEvent) => {
      if (!guardarAhora()) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('beforeunload', cerrar)
    return () => window.removeEventListener('beforeunload', cerrar)
  }, [])

  useEffect(() => {
    if (!proyecto || conflicto || decidiendo) return
    const reloj = setTimeout(async () => {
      const g = guardado.current
      if (proyecto.id !== g.id || huella(proyecto) === g.huella) return
      try {
        const revision = await window.recorte.guardarProyecto({ ...proyecto, revisionEdicion: g.revision })
        if (guardado.current === g) confirmar({ ...proyecto, revisionEdicion: revision })
      } catch (e) {
        if (guardado.current !== g) return
        setAviso(`No pude guardar el proyecto. ${mensajeDe(e)}`)
        const ultimo = await window.recorte.abrirProyecto(proyecto.id).catch(() => null)
        if (ultimo && guardado.current === g && (ultimo.revisionEdicion ?? 0) !== g.revision) setConflicto(ultimo)
      }
    }, 700)
    return () => clearTimeout(reloj)
  }, [proyecto, conflicto, decidiendo])

  async function decidirEntrega(decision: DecisionEntrega) {
    if (!proyecto || decidiendo) return
    setDecidiendo(true)
    setErrorRevision(undefined)
    try {
      const p = await window.recorte.decidirEntrega({ ...proyecto, revisionEdicion: guardado.current.revision }, decision)
      if (proyectoRef.current?.id !== p.id) return
      if (p.timeline && decision.accion !== 'mantener') puente.current?.aplicar(p.timeline)
      confirmar(p)
      setProyecto({ ...p, transcript: proyecto.transcript })
      setAviso(decision.accion === 'mantener' ? 'Conservaste tu edición.' : 'Revisión aplicada. Ctrl+Z recupera tu edición incluso al reabrir.')
    } catch (e) {
      const ultimo = await window.recorte.abrirProyecto(proyecto.id).catch(() => null)
      if (proyectoRef.current?.id !== proyecto.id) return
      if (ultimo) recibirEdicion(ultimo, true)
      setErrorRevision(mensajeDe(e))
      setAviso(mensajeDe(e))
    } finally {
      setDecidiendo(false)
    }
  }

  function resolverConflicto(usarDisco: boolean) {
    if (!conflicto || !proyecto || conflicto.id !== proyecto.id) return
    const nuevo = { ...conflicto, transcript: proyecto.transcript, chat: proyecto.chat, chatAjustes: proyecto.chatAjustes, brand: proyecto.brand }
    if (usarDisco && nuevo.timeline) puente.current?.aplicar(nuevo.timeline)
    confirmar(conflicto)
    setProyecto(usarDisco ? nuevo : { ...nuevo, timeline: proyecto.timeline })
    setConflicto(null)
  }

  async function importar() {
    if (importando) return
    const ruta = await window.recorte.openVideo()
    if (!ruta) return

    setImportando(true)
    try {
      const resultado = await window.recorte.crearProyecto(ruta)
      abrir(resultado.project)
      setVista('proyectos')
      setAviso(`«${resultado.project.name}» ya está en el editor.`)
      await recargarProyectos()
    } catch (error) {
      setAviso(`No pude importar el video: ${mensajeDe(error)}`)
    } finally {
      setImportando(false)
    }
  }

  // Volver a Inicio o a Ajustes puede cambiar los agentes: se releen.
  useEffect(() => {
    void agentes.refrescar().catch(() => {})
    if (vista === 'inicio') {
      void recargarProyectos()
      void window.recorte.creacionesListar().then(setCreaciones).catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vistaReal])

  async function abrirDesdeLista(id: string) {
    if (id === proyecto?.id) {
      setVista('proyectos')
      return
    }
    try {
      const p = await window.recorte.abrirProyecto(id)
      if (!p) {
        setAviso('No encontré ese proyecto. Puede que se haya movido la carpeta.')
        return
      }
      abrir(p)
      setVista('proyectos')
    } catch (error) {
      setAviso(`No pude abrir el proyecto: ${mensajeDe(error)}`)
    }
  }

  async function transcribir() {
    if (!proyecto || proyecto.transcription === 'transcribiendo') return
    const id = proyecto.id

    setProyecto((p) =>
      p ? { ...p, transcription: 'transcribiendo', transcriptionError: undefined } : p
    )

    try {
      const resultado = await window.recorte.transcribir(id)
      if (resultado.ok && resultado.project) {
        const completado = resultado.project
        setProyecto(p => p?.id === id ? { ...p, transcription: completado.transcription, transcript: completado.transcript, language: completado.language } : p)
        setAviso(
          `Transcripción lista: ${resultado.transcript?.length ?? 0} segmentos con tiempos por palabra.`
        )
        avisarFin(`La transcripción de «${resultado.project.name}» está lista.`)
      } else {
        setProyecto((p) =>
          p && p.id === id
            ? {
                ...p,
                transcription: 'error',
                transcriptionError: resultado.error ?? 'La transcripción falló.'
              }
            : p
        )
        setAviso(resultado.error ?? 'No pude transcribir el video.')
      }
    } catch (error) {
      setProyecto((p) =>
        p && p.id === id
          ? { ...p, transcription: 'error', transcriptionError: mensajeDe(error) }
          : p
      )
      setAviso(`No pude transcribir el video: ${mensajeDe(error)}`)
    }

    await recargarProyectos()
  }

  // ===== Crear con IA =====

  // Lo que se está viendo ahora, para decidir al terminar un paso largo (el cierre ya es viejo).
  const viendo = useRef<{ vista: string; creacion: string | null }>({ vista: 'inicio', creacion: null })
  viendo.current = { vista, creacion: creacion?.id ?? null }

  /** Corre un paso de la creación (guion o video) y deja la versión que devuelve. */
  async function pasoCreacion(id: string, paso: () => Promise<Creacion>) {
    // Ya, sin esperar al render: el primer aviso de progreso tiene que saber que esto lo pidió la interfaz.
    enCursoRef.current = { ...enCursoRef.current, [id]: enCursoRef.current[id] ?? Date.now() }
    setEnCurso((e) => ({ ...e, [id]: e[id] ?? Date.now() }))
    setProgresoCreacion(({ [id]: _, ...resto }) => resto)
    // Mientras trabaja, el mensaje del usuario ya se ve (el proceso principal lo guarda).
    try {
      const nueva = await paso()
      setCreacion((c) => (c && c.id === id ? nueva : c))
      const ultimo = nueva.mensajes[nueva.mensajes.length - 1]
      avisarFin(ultimo?.ajusteLocal ? ultimo.texto : ultimo?.error ? 'El agente no pudo terminar: mira el estudio.' : nueva.fase === 'listo' ? 'Tu video con IA está listo.' : (ultimo?.texto ?? 'Listo.'))
      // El video entregado se queda en la conversación como una tarjeta: al editor se entra con «Abrir en el editor».
      setCreaciones(await window.recorte.creacionesListar().catch(() => creaciones))
    } catch (error) {
      setAviso(mensajeDe(error))
    } finally {
      setEnCurso(({ [id]: _, ...resto }) => resto)
    }
  }

  async function crearConIA(p: PeticionCreacion) {
    if (creando) return
    setCreando(true)
    try {
      const nueva = await window.recorte.creacionNueva(p)
      setCreacion(nueva)
      setVista('estudio')
      setCreando(false)
      // Primero el plan; con «Hazlo directo», el agente sigue solo si no tiene dudas.
      await pasoCreacion(nueva.id, () => window.recorte.agentePlan(nueva.id))
    } catch (error) {
      setAviso(`No pude empezar: ${mensajeDe(error)}`)
    } finally {
      setCreando(false)
    }
  }

  async function abrirCreacionIA(id: string) {
    const [c, trabajos] = await Promise.all([window.recorte.creacionAbrir(id), window.recorte.creacionEnCurso().catch((): Record<string, number> => ({}))])
    // Si el agente sigue con ella (aunque se empezó en otra visita), se ve trabajando y con su hora real.
    if (trabajos[id] !== undefined) setEnCurso((e) => ({ ...e, [id]: trabajos[id] }))
    if (!c) {
      setAviso('No encontré esa creación.')
      return
    }
    // Una creación del modo paso a paso (guion → voz → video), que ya no existe: su video va directo al editor.
    if (c.modo !== 'agente') {
      if (!c.salida) return setAviso('Esa creación es del modo paso a paso, que ya no está, y no llegó a tener video.')
      setCreacion(c)
      await abrirEnEditor(id)
      return
    }
    // Siempre la conversación (como en un chat): sus videos están en ella, cada uno con «Abrir en el editor».
    setCreacion(c)
    setVista('estudio')
  }

  // ===== El chat de una creación del agente (en su pantalla y en el editor) =====

  /** Un mensaje para el agente: charla del plan, «Hazlo» o un cambio que rehace el video. */
  async function pedirAlAgente(pedido: string, adjuntos: string[] = []): Promise<boolean> {
    if (!creacion || trabajandoCreacion || !guardarAhora()) return false
    let c = creacion
    const id = c.id
    let texto = pedido
    if (adjuntos.length) {
      // El material entra primero y el mensaje dice cuál es, para que el agente lo mire.
      const antes = c.adjuntos.length
      const nueva = await adjuntar(id, adjuntos, true)
      if (!nueva) return false
      c = nueva
      const nuevos = nueva.adjuntos.slice(antes).map((a) => a.archivo.replace(/^trabajo\//, ''))
      if (nuevos.length) texto = `${pedido}\n\nAdjunté material nuevo (míralo): ${nuevos.join(', ')}`
    }
    // Si mientras se copiaba el material abrió otra conversación, no se la cambia.
    const conEste = conPedido(c, texto)
    setCreacion((x) => (x?.id === id ? conEste : x))
    if (c.agente?.resultado) void pasoCreacion(id, () => window.recorte.agenteHacer(id, texto))
    else if (c.agente?.plan && esAprobacion(texto)) void pasoCreacion(id, () => window.recorte.agenteHacer(id, texto))
    else void pasoCreacion(id, () => window.recorte.agentePlan(id, texto))
    return true
  }

  function hazloAgente() {
    if (!creacion || trabajandoCreacion) return
    const id = creacion.id
    void pasoCreacion(id, () => window.recorte.agenteHacer(id))
  }

  /** El agente terminó algo que siguió solo: se recarga la creación y, si hay versión nueva y la estás mirando, al editor. */
  terminoSoloRef.current = (id: string) => {
    void (async () => {
      const nueva = await window.recorte.creacionAbrir(id).catch(() => null)
      if (!nueva) return
      setCreacion((c) => (c && c.id === id ? nueva : c))
      setCreaciones(await window.recorte.creacionesListar().catch(() => creaciones))
      avisarFin(nueva.fase === 'listo' ? 'Tu video con IA está listo.' : (nueva.mensajes.at(-1)?.texto ?? 'Listo.'))
    })()
  }

  // Un agente de fuera (por MCP) pide enseñar una creación: al frente, con su chat.
  const abrirCreacionRef = useRef(abrirCreacionIA)
  abrirCreacionRef.current = abrirCreacionIA
  useEffect(() => window.recorte.onAbrirCreacion((id) => void abrirCreacionRef.current(id)), [])

  function seguirAgente() {
    if (!creacion || trabajandoCreacion) return
    const id = creacion.id
    void pasoCreacion(id, () => window.recorte.agenteSeguir(id))
  }

  async function ajustarCreacion(ajustes: AjustesCreacion) {
    if (!creacion) return
    try {
      const nueva = await window.recorte.creacionAjustar(creacion.id, ajustes)
      setCreacion((c) => (c && c.id === nueva.id ? { ...c, vozElegida: nueva.vozElegida, directo: nueva.directo, flow: nueva.flow, tareas: nueva.tareas } : c))
    } catch (error) {
      setAviso(`No pude guardar ese cambio: ${mensajeDe(error)}`)
    }
  }

  async function adjuntar(id: string, rutas: string[], sinMensaje: boolean): Promise<Creacion | null> {
    try {
      setAviso('Añadiendo tu material…')
      const nueva = await window.recorte.creacionAdjuntar(id, rutas, sinMensaje)
      setCreacion((c) => (c && c.id === nueva.id ? nueva : c))
      setAviso(null)
      return nueva
    } catch (error) {
      setAviso(mensajeDe(error))
      return null
    }
  }

  async function anotarEnCreacion(mensajes: Partial<MensajeCreacion>[]) {
    if (!creacion) return
    try {
      const nueva = await window.recorte.creacionAnotar(creacion.id, mensajes)
      setCreacion((c) => (c && c.id === nueva.id ? nueva : c))
    } catch (error) {
      setAviso(mensajeDe(error))
    }
  }

  /** El chat de la creación; con `editor`, los cambios rápidos van a su timeline. */
  function chatDeCreacion(c: Creacion, editor?: { proyecto: Project; puente: typeof puente }, extras?: ExtrasChat) {
    return (
      <ChatCreacion
        {...extras}
        creacion={c}
        agentes={agentes}
        trabajando={Boolean(enCurso[c.id])}
        desde={enCurso[c.id]}
        progreso={progresoCreacion[c.id] ?? null}
        onPedir={pedirAlAgente}
        onHazlo={hazloAgente}
        onSeguir={seguirAgente}
        onParar={() => void window.recorte.creacionParar(c.id)}
        onAjustar={(a) => void ajustarCreacion(a)}
        onAdjuntar={async (r) => Boolean(await adjuntar(c.id, r, false))}
        onAnotar={anotarEnCreacion}
        onConectar={() => setVista('inicio')}
        editor={editor}
        onNuevoVideo={c.modo === 'agente' ? (texto, adjuntos) => otroVideoAsi(c, texto, adjuntos) : undefined}
      />
    )
  }

  /** Los videos de una conversación (la creación con la que empezó y las de «Otro video así»), del primero al último. */
  const hiloDe = (c: Creacion) => c.hilo ?? c.id
  const delHilo = (c: Creacion) => creaciones.filter((x) => hiloDe(x) === hiloDe(c)).sort((a, b) => a.createdAt - b.createdAt)

  /** «Otro video así» en la misma conversación: una creación nueva con el mismo estilo (y lo hablado), y su plan. */
  async function otroVideoAsi(c: Creacion, texto: string, adjuntos: string[]): Promise<boolean> {
    if (trabajandoCreacion) return false
    try {
      const nueva = await window.recorte.creacionOtroAsi(c.id, texto)
      // Su material entra en el video NUEVO, antes de que el agente haga el plan.
      const conMaterial = adjuntos.length
        ? await window.recorte.creacionAdjuntar(nueva.id, adjuntos, true).catch(async (error: unknown) => {
            // Sin su material no sirve: no se deja una conversación vacía.
            await window.recorte.borrarCreacion(nueva.id).catch(() => false)
            throw error
          })
        : nueva
      setCreaciones(await window.recorte.creacionesListar().catch(() => creaciones))
      setCreacion(conMaterial)
      setVista('estudio')
      void pasoCreacion(nueva.id, () => window.recorte.agentePlan(nueva.id))
      return true
    } catch (error) {
      setAviso(`No pude empezar el video nuevo: ${mensajeDe(error)}`)
      return false
    }
  }

  /** Abre en el editor un video de la conversación (también uno anterior): su chat va con él. */
  async function abrirVideoDeConversacion(id: string) {
    const c = await window.recorte.creacionAbrir(id).catch(() => null)
    if (!c) return setAviso('No encontré ese video.')
    setCreacion(c)
    await abrirEnEditor(id)
  }

  function conPedido(c: Creacion, pedido?: string): Creacion {
    // El mensaje del usuario aparece al instante en el chat del estudio.
    return pedido ? { ...c, mensajes: [...c.mensajes, { id: crypto.randomUUID(), rol: 'usuario', texto: pedido, fecha: Date.now() }] } : c
  }

  async function creacionAlEditor() {
    if (creacion) await abrirEnEditor(creacion.id)
  }

  async function abrirEnEditor(id: string) {
    if (!guardarAhora()) return
    const previo = creacion?.id === id ? creacion.proyectoEditor : undefined
    // Que se note al instante: preparar una versión nueva para el editor puede tardar.
    setAviso('Abriendo en el editor…')
    let esperando = true
    // La respuesta ya llegó (tarde): el aviso de «versión en camino» no se pone, aunque el proyecto viejo termine de abrir después.
    let llego = false
    // Si esta apertura puso el aviso de «versión en camino» (lo quita ella misma al llegar la versión, no otra).
    let marcado = false
    // Si ya tenía su proyecto y esto tarda, se entra igual: la versión nueva llega después para revisarla.
    const reloj = previo
      ? window.setTimeout(() => {
          if (!esperando) return
          esperando = false
          void abrirDesdeLista(previo).then(() => {
            // Si la versión ya llegó mientras se abría, ni el aviso de espera ni el mensaje: ya está.
            if (llego) return
            marcado = true
            marcarVersionEnCamino(previo)
            setAviso('Abrí tu proyecto: podrás revisar la versión nueva cuando esté lista.')
          })
        }, 20000)
      : undefined
    try {
      const respuesta = await window.recorte.creacionAlEditor(id)
      window.clearTimeout(reloj)
      if (!esperando) {
        // Llegó tarde: la versión nueva ya se mandó al editor abierto (o no se pudo traer, y lo dice).
        llego = true
        if (previo && marcado) quitarVersionEnCamino(previo)
        if (respuesta.avisoEditor) setAviso(respuesta.avisoEditor)
        return
      }
      esperando = false
      const { avisoEditor, ...p } = respuesta
      setCreacion((c) => (c && c.id === id ? { ...c, proyectoEditor: p.id, editorSalida: avisoEditor ? c.editorSalida : c.salida } : c))
      abrir(p)
      setVista('proyectos')
      if (avisoEditor) setAviso(avisoEditor)
      await recargarProyectos()
    } catch (error) {
      window.clearTimeout(reloj)
      if (!esperando) {
        llego = true
        if (previo) {
          if (marcado) quitarVersionEnCamino(previo)
          setAviso(`Sigues en tu proyecto: no pude traer la versión nueva (${mensajeDe(error)}).`)
        }
        return
      }
      esperando = false
      // Si ya tenía su proyecto en el editor, se entra igual a ese: el botón nunca te deja afuera.
      if (previo) {
        await abrirDesdeLista(previo)
        setAviso(`Abrí tu proyecto de siempre: no pude traer la versión nueva (${mensajeDe(error)}).`)
      } else setAviso(`No pude abrirlo en el editor: ${mensajeDe(error)}`)
    }
  }

  async function exportarTimeline(opciones: OpcionesExport) {
    if (!proyecto?.timeline || exportando || !guardarAhora()) return
    const id = proyecto.id
    setExportando(true)
    try {
      const resultado = await window.recorte.exportarTimeline(id, proyecto.timeline, opciones)
      if (resultado.ok && resultado.output) {
        // Solo se toma la salida: la timeline pudo cambiar mientras se exportaba.
        // El sonido solo no reemplaza al último video exportado.
        if (!opciones.soloAudio) setProyecto((p) => (p && p.id === id ? { ...p, timelineSalida: resultado.output } : p))
        setAviso(`Guardado en ${resultado.output}`)
        avisarFin(opciones.soloAudio ? 'Tu sonido exportado está listo.' : 'Tu video exportado está listo.')
      } else {
        setAviso(resultado.error ?? 'No pude exportar la timeline.')
      }
    } catch (error) {
      setAviso(`No pude exportar la timeline: ${mensajeDe(error)}`)
    } finally {
      setExportando(false)
    }
  }

  async function abrirExportacion() {
    if (!proyecto) return
    const ok = await window.recorte.abrirExportacion(proyecto.id)
    if (!ok) setAviso('No encontré el MP4 exportado. Puede que se haya movido o borrado.')
  }

  function cambiarChat(id: string, chat: MensajeChat[]) {
    setProyecto((p) => (p && p.id === id ? { ...p, chat } : p))
  }

  function cambiarAjustesChat(id: string, ajustes: AjustesCreacion) {
    setProyecto((p) => (p && p.id === id ? { ...p, chatAjustes: { ...p.chatAjustes, ...ajustes } } : p))
  }

  function cambiarTimeline(timeline: Timeline) {
    setProyecto((p) => (p ? { ...recuperarMedios(p, timeline), timeline } : p))
  }

  function cambiarMarca(cambio: Partial<BrandKit>) {
    setProyecto((p) => {
      if (!p) return p
      const nuevo = { ...p, brand: { ...p.brand, ...cambio } }
      // Las frases de subtítulo con colores de la marca (los de su estilo) pasan a los nuevos.
      if (p.timeline) {
        const { marca: antes, vertical } = estiloDelProyecto(p)
        nuevo.timeline = conMarcaEnSubtitulos(p.timeline, antes, estiloDelProyecto(nuevo).marca, vertical)
      }
      return nuevo
    })
  }

  function guardarMarca() {
    setAviso('Marca guardada en el proyecto.')
  }


  if (cargando) {
    return (
      <div className="cargando">
        <MarcaObsicut tam={44} />
        <strong>Obsicut</strong>
        <p>Abriendo tus proyectos…</p>
      </div>
    )
  }

  /** Borra una conversación o un proyecto desde la barra (a la Papelera). */
  async function borrarDeLista(tipo: 'proyecto' | 'creacion', id: string) {
    try {
      if (tipo === 'proyecto') {
        await window.recorte.borrarProyecto(id)
        if (proyecto?.id === id) setProyecto(null)
        await recargarProyectos()
      } else {
        await window.recorte.borrarCreacion(id)
        if (creacion?.id === id) {
          setCreacion(null)
          if (vista === 'estudio') setVista('inicio')
        }
        setCreaciones(await window.recorte.creacionesListar())
      }
      setAviso('Se fue a la Papelera. Si te equivocaste, lo recuperas desde ahí.')
    } catch (error) {
      setAviso(`No pude borrarlo: ${mensajeDe(error)}`)
    }
  }

  // La barra de la izquierda, la misma en toda la app: las conversaciones, tus videos, Estilos, la marca del
  // proyecto abierto y Ajustes. En el editor sale angosta (solo íconos) salvo que la abras.
  const enEditor = Boolean(proyecto && vista === 'proyectos')
  const barra = (
    <BarraChats
      creaciones={creaciones}
      proyectos={proyectos}
      enCurso={enCurso}
      activa={vista === 'estudio' && creacion ? hiloDe(creacion) : enEditor && chatVinculado && creacion ? hiloDe(creacion) : undefined}
      proyectoAbierto={enEditor ? proyecto?.id : undefined}
      viendoVideos={vista === 'videos'}
      onMisVideos={() => setVista('videos')}
      viendoEstilos={vista === 'estilos'}
      onEstilos={() => setVista('estilos')}
      importando={importando}
      onNueva={() => setVista('inicio')}
      onEditarAMano={() => void importar()}
      onAbrirCreacion={(id) => void abrirCreacionIA(id)}
      onAbrirProyecto={abrirDesdeLista}
      onBorrar={borrarDeLista}
      onAjustes={() => setVista('ajustes')}
      viendoAjustes={verAjustes}
      nombreProyecto={proyecto?.name}
      viendoEditor={enEditor}
      onEditor={proyecto ? () => setVista('proyectos') : undefined}
      viendoMarca={vista === 'marca'}
      onMarca={proyecto ? () => setVista('marca') : undefined}
      angosta={enEditor && !barraAncha}
      onAngosta={enEditor ? () => setBarraAncha((v) => !v) : undefined}
    />
  )
  const avisos = (
    <>
      {verAjustes && (
        <VentanaAjustes onCerrar={() => setVista(vistaPrevia)}>
          <Protector>
            <Opciones
              agentes={agentes}
              onAviso={setAviso}
              onNovedades={() => setVerNovedades(true)}
              onGuia={() => setVerGuia(true)}
            />
          </Protector>
        </VentanaAjustes>
      )}
      {proyecto && (conflicto || (enEditor && proyecto.timelinePendiente)) && (
        <RevisionEntrega key={conflicto ? 'conflicto' : proyecto.entregaPendiente?.id ?? proyecto.id} error={errorRevision} proyecto={proyecto} conflicto={Boolean(conflicto)} ocupado={decidiendo}
          onConflicto={resolverConflicto} onDecidir={decidirEntrega} />
      )}
      {aviso && <Toast text={aviso} />}
      <AvisoActualizacion />
      {/* La guía de primer uso, en cualquier pantalla; las novedades, después de cerrarla (no una encima de otra). */}
      {verMarea && <Marea onCubierta={() => setVerRecorrido(false)} onFin={() => { setVerRecorrido(false); setVerMarea(false) }} />}
      {verRecorrido ? (
        <Recorrido agentes={agentes} onCerrar={cerrarRecorrido} />
      ) : verGuia ? (
        <GuiaInicio agentes={agentes} tieneMarca={tieneMarca} onAjustes={() => setVista('ajustes')} onCerrar={cerrarGuia} />
      ) : (
        <Novedades forzar={verNovedades} onCerrar={() => setVerNovedades(false)} onEstilos={() => setVista('estilos')} onAgentes={() => { try { localStorage.setItem('recorte.ajustes.seccion', 'agentes'); localStorage.setItem('recorte.ajustes.ir', 'op-modo-equipo') } catch { /* sin guardar */ } setVista('ajustes'); window.dispatchEvent(new CustomEvent('recorte:ajustes-ir', { detail: { seccion: 'agentes', destino: 'op-modo-equipo' } })) }} />
      )}
    </>
  )

  if (vista === 'marca' && proyecto) {
    return (
      <>
        <Escritorio barra={barra}>
          <div className="workspace">
            <button className="btn small ghost boton-volver" onClick={() => setVista('proyectos')}>
              <Icon name="chevron" size={14} /> Editor
            </button>
            <BrandView project={proyecto} onChange={cambiarMarca} onSave={guardarMarca} />
          </div>
        </Escritorio>
        {avisos}
      </>
    )
  }

  if (vista === 'estilos') {
    return (
      <>
        <Escritorio barra={barra}>
          <TiendaEstilos
            onAviso={setAviso}
            onProbar={(id) => {
              // «Probar ya»: al inicio con su tarjeta elegida.
              setEstiloInicio(id)
              setVista('inicio')
            }}
          />
        </Escritorio>
        {avisos}
      </>
    )
  }

  if (vista === 'videos') {
    return (
      <>
        <Escritorio barra={barra}>
          <MisVideos
            creaciones={creaciones}
            proyectos={proyectos}
            onAbrirVideo={(id) => void abrirVideoDeConversacion(id)}
            onVerConversacion={(id) => {
              // La conversación entera: se abre por su último video (los anteriores quedan arriba).
              const c = creaciones.find((x) => x.id === id)
              const videos = c ? delHilo(c) : []
              void abrirCreacionIA(videos[videos.length - 1]?.id ?? id)
            }}
            onAbrirProyecto={abrirDesdeLista}
          />
        </Escritorio>
        {avisos}
      </>
    )
  }

  if (vista === 'estudio' && creacion && creacion.modo === 'agente') {
    return (
      <>
        <Escritorio barra={barra}>
          <EstudioAgente
            creacion={creacion}
            anteriores={delHilo(creacion).filter((x) => x.id !== creacion.id && x.createdAt < creacion.createdAt)}
            trabajando={trabajandoCreacion}
            onEditor={() => void creacionAlEditor()}
            onAbrirVideo={(id) => void abrirVideoDeConversacion(id)}
            chat={(extras) => chatDeCreacion(creacion, undefined, extras)}
          />
        </Escritorio>
        {avisos}
      </>
    )
  }

  // El inicio (y «crear», que ya es el mismo): la caja para pedir el video, con la barra de conversaciones.
  if (!proyecto || vista === 'inicio' || vista === 'crear' || vista === 'estudio') {
    return (
      <>
        <Escritorio barra={barra}>
          <Inicio
            creaciones={creaciones}
            proyectos={proyectos}
            agentes={agentes}
            creando={creando}
            onCrear={(p) => void crearConIA(p)}
            onAbrir={abrirDesdeLista}
            onAbrirCreacion={(id) => void abrirCreacionIA(id)}
            onAjustes={() => setVista('ajustes')}
            onEstilos={() => setVista('estilos')}
            onMisVideos={() => setVista('videos')}
            estiloInicial={estiloInicio}
            onEstiloUsado={() => setEstiloInicio(null)}
          />
        </Escritorio>
        {avisos}
      </>
    )
  }

  return (
    <>
      <Escritorio barra={barra}>
        <Protector clave={proyecto.id} onInicio={() => setVista('inicio')}>
        <main className="main">
          <TopBar name={proyecto.name} onInicio={() => setVista('inicio')} pro={modoPro} onPro={setModoPro} />

          <div className={`content is-editor ${chatPlegado ? 'is-chat-plegado' : ''}`}>
            <button
              className="chat-plegar"
              onClick={() => setChatPlegado((v) => !v)}
              title={chatPlegado ? 'Pedirle cambios al agente con tus palabras' : 'Ocultar el chat del agente: más sitio para editar'}
              aria-label={chatPlegado ? 'Mostrar el chat del agente' : 'Ocultar el chat del agente'}
              aria-expanded={!chatPlegado}
            >
              <Icon name={chatPlegado ? 'sparkles' : 'chevron'} size={14} />
              {chatPlegado && <span>Chat</span>}
            </button>
            <Editor
              proyecto={proyecto}
              progreso={progresoActual}
              onTranscribir={transcribir}
              onCambiarTimeline={cambiarTimeline}
              exportando={exportando}
              onExportar={exportarTimeline}
              onAbrirExportacion={abrirExportacion}
              puente={puente}
              onAjustes3d={() => {
                try {
                  localStorage.setItem('recorte.ajustes.seccion', 'equipo')
                  localStorage.setItem('recorte.ajustes.ir', 'op-blender')
                } catch { /* sin almacenamiento */ }
                setVista('ajustes')
              }}
              onAviso={setAviso}
              carpetaVideos={carpetaVideos}
              pro={modoPro}
              onMedios={(medios) => setProyecto((p) => (p ? { ...p, medios } : p))}
              onQuitarMedio={async medio => {
                if (!guardarAhora()) throw new Error('Revisa el guardado antes de quitar el medio.')
                const p = await window.recorte.quitarMedio(proyecto.id, medio, guardado.current.revision)
                if (proyectoRef.current?.id !== p.id || guardado.current.revision > (p.revisionEdicion ?? 0)) return
                const g = guardado.current
                guardado.current = { ...g, revision: p.revisionEdicion ?? 0, timeline: p.timeline, huella: huella(p) }
                setProyecto(local => local?.id === p.id ? { ...local, medios: p.medios, mediosRetirados: p.mediosRetirados, revisionEdicion: p.revisionEdicion } : local)
              }}
              onGuardar={guardarAhora}
              preparandoVersion={(versionEnCamino[proyecto.id] ?? 0) > 0}
            />
            {chatVinculado && creacion ? (
              chatDeCreacion(creacion, { proyecto, puente })
            ) : (
              <AgentePanel
                proyecto={proyecto}
                agentes={agentes}
                puente={puente}
                onCambiarChat={cambiarChat}
                onAjustesChat={cambiarAjustesChat}
                onCambiarAgente={() => setVista('inicio')}
                onAbrirAjustes={() => setVista('ajustes')}
              />
            )}
          </div>
        </main>
        </Protector>
      </Escritorio>
      {avisos}
    </>
  )
}
