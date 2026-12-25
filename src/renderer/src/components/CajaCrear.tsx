import { useEffect, useRef, useState } from 'react'
import {
  type AjustesCreacion,
  COSTO_CLIP,
  DURACIONES,
  MODELOS_AGENTE,
  type EleccionTarea,
  type FormatoCreacion,
  type PeticionCreacion,
  VOCES_GEMINI
} from '../../../shared/creacion'
import { avisoRetiro, esMuse, MODELO_CHATGPT, MODELO_MUSE_IMAGEN, MODELO_MUSE_VIDEO, modeloImagenBase, modelosImagenActuales, modelosVideoVigentes, ponerModelosImagen } from '../../../shared/flow'
import { favorito } from '../../../shared/gustos'
import type { Agentes } from '../hooks/agentes'
import { Icon, type IconName } from '../Icons'
import { ElegirModelo, nombreModelo } from './ElegirModelo'
import { LogoAgente, LogoProveedor } from './Logos'
import { Fila, useUso } from './SeccionUso'
import { textoGastoHabitual, type GastoHabitual } from '../../../shared/gastohabitual'

/**
 * La caja de «Crear con IA»: la petición y, en una fila, todo lo que decide el video. Cada
 * botón abre su menú: quién lo hace (agente y modelo), formato, imágenes y clips de Google
 * Flow (con su costo), la voz y si pregunta antes de hacerlo.
 */

/** Un botón que abre un menú; se cierra al elegir o al hacer clic fuera. */
function Menu({
  etiqueta,
  activo,
  children,
  ancho,
  redondo,
  titulo,
  alDerecha
}: {
  etiqueta: React.ReactNode
  activo?: boolean
  children: (cerrar: () => void) => React.ReactNode
  ancho?: number
  /** Un botón redondo solo con icono (el «+»), sin la flecha de desplegar. */
  redondo?: boolean
  titulo?: string
  /** El panel se abre hacia la izquierda (para un botón junto al borde derecho). */
  alDerecha?: boolean
}) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent) => {
      if (caja.current && !caja.current.contains(e.target as Node)) setAbierto(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false)
    window.addEventListener('mousedown', fuera)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('mousedown', fuera)
      window.removeEventListener('keydown', esc)
    }
  }, [abierto])
  return (
    <div className="cc-menu" ref={caja}>
      {redondo ? (
        <button type="button" className={`cc-redondo ${abierto ? 'is-on' : ''}`} onClick={() => setAbierto((v) => !v)} title={titulo} aria-label={titulo}>
          {etiqueta}
        </button>
      ) : (
        <button type="button" className={`cc-pastilla ${activo ? 'is-on' : ''} ${abierto ? 'is-abierto' : ''}`} onClick={() => setAbierto((v) => !v)}>
          {etiqueta} <Icon name="chevron" size={11} />
        </button>
      )}
      {abierto && (
        <div className={`cc-panel ${alDerecha ? 'cc-panel-der' : ''}`} style={ancho ? { width: ancho } : undefined}>
          {children(() => setAbierto(false))}
        </div>
      )}
    </div>
  )
}

function Opcion({ elegida, onClick, children, nota }: { elegida: boolean; onClick: () => void; children: React.ReactNode; nota?: string }) {
  return (
    <button type="button" className={`cc-opcion ${elegida ? 'is-elegida' : ''}`} onClick={onClick}>
      <span className="cc-opcion-texto">{children}</span>
      {nota && <span className="cc-opcion-nota">{nota}</span>}
      {elegida && <Icon name="check" size={13} />}
    </button>
  )
}

type Ayudas = { volver: () => void }
interface FilaOpcion {
  id: string
  icono: IconName
  titulo: string
  valor: string
  /** Se aparta de lo de siempre (se resalta el valor). */
  activa?: boolean
  /** Pide atención (falta confirmar algo). */
  aviso?: boolean
}

/**
 * El menú «Opciones»: una lista corta (cada fila con su valor actual) y, al elegir una, su detalle con una flecha para
 * volver. Así la caja muestra pocos botones y todo sigue a un clic.
 */
function Navegador({ filas, vistas }: { filas: FilaOpcion[]; vistas: Record<string, (a: Ayudas) => React.ReactNode> }) {
  const [abierta, setAbierta] = useState<string | null>(null)
  const fila = filas.find((f) => f.id === abierta)
  if (fila && vistas[fila.id]) {
    return (
      <>
        <button type="button" className="cc-volver" autoFocus onClick={() => setAbierta(null)}>
          <Icon name="chevron" size={12} /> {fila.titulo}
        </button>
        <div className="cc-vista">{vistas[fila.id]({ volver: () => setAbierta(null) })}</div>
      </>
    )
  }
  return (
    <>
      {filas.map((f) => (
        <button key={f.id} type="button" className="cc-opcion cc-fila-op" onClick={() => setAbierta(f.id)}>
          <Icon name={f.icono} size={14} />
          <span className="cc-opcion-texto">{f.titulo}</span>
          <span className={`cc-opcion-valor ${f.activa ? 'is-on' : ''} ${f.aviso ? 'is-aviso' : ''}`}>{f.valor}</span>
          <Icon name="chevron" size={12} />
        </button>
      ))}
    </>
  )
}

/** Hace algo una vez cuando el panel (su hijo) aparece. */
function AlAbrir({ hacer }: { hacer: () => void }) {
  useEffect(hacer, []) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

/**
 * El uso, dentro de la caja: el agente que hará el video con lo más apretado de sus límites, y al abrirlo el de todos
 * (agentes, voz y Flow). Es el mismo dato de Ajustes → Uso.
 */
function BotonUso({ agenteId }: { agenteId?: string }) {
  const { uso, haciendo, error, actualizar, alAbrir } = useUso(undefined, true)
  const servicios = uso?.servicios ?? []
  if (!servicios.length) return null
  const agente = servicios.find((s) => s.id === agenteId)
  const apretada = agente ? [...agente.ventanas].sort((x, y) => y.usado - x.usado)[0] : undefined
  // El punto avisa del más apretado de todos los agentes, aunque el elegido vaya bien.
  const peor = servicios.some((s) => s.nivel === 'agotado') ? 'agotado' : servicios.some((s) => s.nivel === 'alto') ? 'alto' : (agente?.nivel ?? 'sin-datos')
  const nivel = agente?.nivel === 'agotado' || peor === 'agotado' ? 'agotado' : peor === 'alto' ? 'alto' : (agente?.nivel ?? 'sin-datos')
  const texto = !agente ? 'Uso' : agente.agotadoHasta ? 'Sin plan' : apretada ? `${Math.round(apretada.usado * 100)} %` : agente.actividad?.hoy ? `${agente.actividad.hoy} hoy` : 'Uso'
  return (
    <Menu
      alDerecha
      ancho={380}
      activo={nivel === 'alto' || nivel === 'agotado'}
      etiqueta={
        <>
          <span className={`cc-uso-punto is-${nivel}`} aria-hidden /> {texto}
        </>
      }
    >
      {() => (
        <div className="cc-uso">
          <AlAbrir hacer={alAbrir} />
          <span className="cc-grupo-nombre">Uso</span>
          {[...servicios].sort((x, y) => Number(y.id === agenteId) - Number(x.id === agenteId)).map((s) => (
            <Fila key={s.id} s={s} actualizando={haciendo.includes(s.id)} onActualizar={() => void actualizar(s.id)} />
          ))}
          {error && <p className="cc-nota crear-error" role="status">{error}</p>}
          {uso?.aviso && <p className="cc-nota crear-error" role="status">{uso.aviso}</p>}
          <p className="cc-nota">Lo que informa cada uno, sin gastar. Los que no lo informan muestran lo que trabajan desde Obsicut.</p>
        </div>
      )}
    </Menu>
  )
}

/** Antes de crear: cuánto suele tardar y gastar un video, según los tuyos. */
function GastoDeUnVideo({ agente }: { agente?: string }) {
  const [g, setG] = useState<GastoHabitual | null | undefined>(undefined)
  useEffect(() => {
    let vivo = true
    window.recorte.gastoHabitual(agente).then((x) => vivo && setG(x)).catch(() => vivo && setG(undefined))
    return () => {
      vivo = false
    }
  }, [agente])
  return g === undefined ? null : <p className="cc-nota-modo"><Icon name="clock" size={12} /> {textoGastoHabitual(g)}</p>
}

/**
 * La caja dentro del chat de una creación: las mismas herramientas, pero cada cambio vale
 * para el siguiente turno del agente (se guarda al elegirlo), el material del «+» se queda en
 * la caja hasta enviar el mensaje (viaja con él) y, mientras el agente trabaja, el botón de enviar es el de parar.
 */
export interface CajaEnChat {
  ajusteLocal?: (texto: string) => boolean
  /** Lo elegido hasta ahora: el de una conversación o el del chat de un proyecto del editor. */
  creacion: AjustesCreacion
  ocupado: boolean
  onParar: () => void
  /** `adjuntos`: lo que añadió con el «+», soltando o pegando; false si no se pudo enviar (se queda en la caja). */
  onEnviar: (texto: string, adjuntos: string[]) => void | Promise<boolean | { ok: boolean; nota: string } | void>
  onAjustar: (ajustes: AjustesCreacion) => void
  enEditor?: boolean
  placeholder?: string
}

export function CajaCrear({
  agentes,
  creando,
  estilo,
  base,
  onCrear,
  onConectar,
  chat
}: {
  agentes: Agentes
  creando: boolean
  estilo: string
  /** Partir de uno de «Mis estilos». */
  base?: PeticionCreacion['base']
  onCrear?: (p: PeticionCreacion) => void
  onConectar: () => void
  chat?: CajaEnChat
}) {
  const c0 = chat?.creacion
  const [peticion, setPeticion] = useState('')
  // Un panel del editor (3D) deja un pedido escrito en el chat.
  const enEditor = chat?.enEditor === true
  useEffect(() => {
    if (!enEditor) return
    const alPedir = (e: Event) => setPeticion((e as CustomEvent<{ texto: string }>).detail.texto)
    window.addEventListener('recorte:pedir-chat', alPedir)
    return () => window.removeEventListener('recorte:pedir-chat', alPedir)
  }, [enEditor])
  const [formato, setFormato] = useState<FormatoCreacion>('vertical')
  const [duracion, setDuracion] = useState(30)
  const [adjuntos, setAdjuntos] = useState<string[]>([])
  // Las carpetas elegidas van en `adjuntos` (el proceso principal las recorre); aquí se marcan para verlas como carpeta.
  const [carpetas, setCarpetas] = useState<string[]>([])
  // Un aviso bajo los adjuntos (no cupieron todos, falta el texto…).
  const [preferirSonnet, setPreferirSonnet] = useState(false)
  const [nota, setNota] = useState<string | null>(null)
  function sumar(rutas: string[]) {
    const todos = [...new Set([...adjuntos, ...rutas])]
    setNota(todos.length > 40 ? `Entran 40 por mensaje: quedaron fuera ${todos.length - 40}.` : null)
    setAdjuntos((a) => [...new Set([...a, ...rutas])].slice(0, 40))
  }
  // El agente trabaja con herramientas (plan → hacer → comprobar): hace falta uno de línea de comandos.
  // Con una llave de API (Gemini, DeepSeek, Grok) se edita y se charla en el editor, pero no se crea desde cero.
  const enAgente = Boolean(agentes.activo && ['claude', 'antigravity', 'kimi', 'codex', 'opencode', 'gemini', 'muse'].includes(agentes.activo.id))
  // La voz que narra (una de Gemini) o null = sin voz. Empieza con la última que usó, si tiene la voz conectada.
  const [voz, setVoz] = useState<string | null>(c0?.vozElegida ?? null)
  const [vozConectada, setVozConectada] = useState(false)
  const vozTocada = useRef(false)
  // Oír una voz antes de elegirla: su muestra se genera la primera vez y después sale al momento.
  const [oyendo, setOyendo] = useState<string | null>(null)
  const [cargandoMuestra, setCargandoMuestra] = useState<string | null>(null)
  const [errorMuestra, setErrorMuestra] = useState<string | null>(null)
  const reproductor = useRef<HTMLAudioElement | null>(null)
  useEffect(() => () => reproductor.current?.pause(), [])
  async function oir(id: string) {
    reproductor.current?.pause()
    if (oyendo === id) {
      setOyendo(null)
      return
    }
    setErrorMuestra(null)
    setCargandoMuestra(id)
    try {
      const url = await window.recorte.vozMuestra(id)
      const audio = new Audio(url)
      reproductor.current = audio
      audio.onended = () => setOyendo((o) => (o === id ? null : o))
      setOyendo(id)
      await audio.play()
    } catch (error) {
      setOyendo(null)
      setErrorMuestra(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
    } finally {
      setCargandoMuestra(null)
    }
  }
  // Tras el plan: esperar el «Hazlo» (pregúntame antes) o empezar solo si no hay preguntas.
  const [directo, setDirecto] = useState(Boolean(c0?.directo))
  useEffect(() => {
    void window.recorte
      .vozEstado()
      .then((e) => {
        // Empieza siempre «Sin voz»: la voz se elige a propósito para cada video.
        setVozConectada(e.tieneClave || Boolean(e.google?.correo))
      })
      .catch(() => {})
    const cargar = () => void window.recorte.preferenciasCargar()
      .then(p => setPreferirSonnet(Boolean(p.preferirSonnet))).catch(() => {})
    void window.recorte.preferenciasCargar().then(p => {
      if (!chat) setDirecto(Boolean(p.crearDirecto))
      setPreferirSonnet(Boolean(p.preferirSonnet))
    }).catch(() => {})
    window.addEventListener('recorte:modelo-auto', cargar)
    return () => window.removeEventListener('recorte:modelo-auto', cargar)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [falta, setFalta] = useState(false)
  // Quién hace el video: null = el agente activo, con su modelo de siempre.
  const [tVideo, setTVideo] = useState<EleccionTarea | null>(c0?.tareas?.video ?? null)
  // Al empezar a escribir (o al cambiar de agente a medio escribir), el que hará el video arranca mientras tanto.
  const escribiendo = peticion.length > 0
  useEffect(() => {
    if (escribiendo) void window.recorte.agentesCalentar?.(tVideo ?? undefined)
  }, [escribiendo, tVideo?.agente])
  // Google Flow
  const [conFlow, setConFlow] = useState(false)
  const [conChatGPT, setConChatGPT] = useState(false)
  const [conMuse, setConMuse] = useState(false)
  // Los modelos de imagen que Flow tiene (los lee Obsicut de su menú; ver shared/flow.ts).
  const [modelosImg, setModelosImg] = useState<string[]>(() => modelosImagenActuales())
  const [derechos, setDerechos] = useState(false)
  const [modeloImagen, setModeloImagen] = useState<string | null>(c0?.flow?.imagenes ? (c0.flow.modeloImagen ?? modeloImagenBase() ?? null) : null)
  const [modeloVideo, setModeloVideo] = useState<string | null>(c0?.flow?.videos ? (c0.flow.modeloVideo ?? null) : null)
  const tocado = useRef(false)

  // La caja empieza con lo que más usa (si ya lo usó varias veces y no tocó nada aún).
  useEffect(() => {
    void window.recorte
      .gustos()
      .then((g) => {
        if (tocado.current || !g.activo) return
        const f = favorito(g.usos.formato)
        const d = Number(favorito(g.usos.duracion))
        if (f === 'vertical' || f === 'horizontal') setFormato(f)
        if (DURACIONES.includes(d)) setDuracion(d)
      })
      .catch(() => {})
  }, [])

  // Muse se conecta en la lista de agentes: al cambiar la lista se vuelve a mirar.
  useEffect(() => {
    void window.recorte
      .museEstado()
      .then((e) => setConMuse(e.conectado))
      .catch(() => {})
  }, [agentes.lista])

  useEffect(() => {
    void window.recorte
      .chatgptEstado()
      .then((e) => setConChatGPT(e.conectado))
      .catch(() => {})
  }, [])

  useEffect(() => {
    void window.recorte
      .flowEstado()
      .then((e) => {
        ponerModelosImagen(e.modelosImagen)
        setModelosImg(modelosImagenActuales())
        setConFlow(e.cuentas.length > 0)
        setDerechos(e.derechos)
        // Sin Flow, Nano Banana no está: se empieza sin imágenes (o con ChatGPT, si lo elige).
        if (!e.cuentas.length) setModeloImagen((m) => (m && modelosImagenActuales().includes(m) ? null : m))
      })
      .catch(() => {})
  }, [])

  const conectados = agentes.lista.filter((a) => a.conectado && a.instalado)
  const activo = agentes.activo
  const local = Boolean(!adjuntos.length && peticion.trim() && chat?.ajusteLocal?.(peticion))
  const sinConexion = !local && agentes.cargado && tVideo && !conectados.some(a => a.id === tVideo.agente)
  const sonnetAuto = preferirSonnet && (tVideo?.agente ?? activo?.id) === 'claude' && !tVideo?.modelo && !tVideo?.nivel
  // El agente que el usuario eligió pero cuya sesión cayó (por ejemplo Antigravity tras pasar a su programa nuevo): sigue a la vista, pidiendo conectar.
  const caido = !activo && agentes.ajustes?.activa && agentes.ajustes.proveedor === 'cli' ? agentes.lista.find((a) => a.comando === agentes.ajustes?.comandoCli && a.instalado && !a.conectado) : undefined
  const hayFotos = adjuntos.some((r) => /\.(jpe?g|png|webp|heic|heif|zip)$/i.test(r))

  async function adjuntar() {
    const rutas = await window.recorte.elegirAdjuntos()
    if (rutas.length) sumar(rutas)
  }

  // Archivos soltados o pegados en la caja (fotos, videos, audios, .zip o carpetas): entran como adjuntos.
  const [soltando, setSoltando] = useState(false)
  function adjuntarArchivos(archivos: File[]) {
    const rutas = archivos.map((f) => window.recorte.rutaDeArchivo(f)).filter((r): r is string => Boolean(r))
    if (!rutas.length) return
    // Una carpeta llega como un archivo sin tipo ni extensión: se marca para verla como carpeta.
    const sinExtension = archivos.filter((f) => !f.type && !/\.[a-z0-9]{2,5}$/i.test(f.name)).map((f) => window.recorte.rutaDeArchivo(f))
    setCarpetas((c) => [...c, ...sinExtension.filter((r): r is string => Boolean(r) && !c.includes(r!))])
    sumar(rutas)
  }

  async function elegirCarpeta() {
    const ruta = await window.recorte.elegirCarpeta()
    if (!ruta) return
    setCarpetas((c) => (c.includes(ruta) ? c : [...c, ruta]))
    sumar([ruta])
  }

  // En el chat, lo que cambia en la caja se guarda en la creación al elegirlo (vale para el siguiente turno).
  const ajustesVistos = useRef<string | null>(null)
  // Y si cambia desde fuera (el botón «Activar» de una sugerencia del agente), la caja lo refleja.
  const deFuera = JSON.stringify([c0?.vozElegida ?? null, c0?.flow ?? null, c0?.tareas?.video ?? null, Boolean(c0?.directo)])
  useEffect(() => {
    if (!c0) return
    setVoz(c0.vozElegida ?? null)
    setDirecto(Boolean(c0.directo))
    setTVideo(c0.tareas?.video ?? null)
    setModeloImagen(c0.flow?.imagenes ? (c0.flow.modeloImagen ?? modeloImagenBase() ?? null) : null)
    setModeloVideo(c0.flow?.videos ? (c0.flow.modeloVideo ?? null) : null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deFuera])
  useEffect(() => {
    if (!chat) return
    const imagenes = Boolean(modeloImagen) && (modeloImagen === MODELO_CHATGPT ? conChatGPT : esMuse(modeloImagen ?? undefined) ? conMuse : conFlow)
    const videos = Boolean(modeloVideo) && (esMuse(modeloVideo ?? undefined) ? conMuse : conFlow)
    const ajustes: AjustesCreacion = {
      vozElegida: voz && vozConectada ? voz : null,
      directo,
      flow: imagenes || videos ? { imagenes, videos, ...(imagenes && modeloImagen ? { modeloImagen } : {}), ...(modeloVideo ? { modeloVideo } : {}) } : null,
      tareas: tVideo ? { video: tVideo } : null
    }
    // Lo que el usuario eligió en la caja (sin lo que depende de que carguen sus cuentas de Flow o de voz).
    const clave = JSON.stringify([voz, directo, modeloImagen, modeloVideo, tVideo])
    // Lo que ya tiene guardado la creación: si la caja solo se puso al día con ella, no hay nada que guardar.
    const guardado = JSON.stringify([
      c0?.vozElegida ?? null,
      Boolean(c0?.directo),
      c0?.flow?.imagenes ? (c0.flow.modeloImagen ?? modeloImagenBase() ?? null) : null,
      c0?.flow?.videos ? (c0.flow.modeloVideo ?? null) : null,
      c0?.tareas?.video ?? null
    ])
    // La primera vez solo se apunta, y nunca se guarda por cargar las cuentas (antes, si Flow tardaba en cargar, la
    // caja guardaba «sin imágenes» en una creación que las tenía): solo lo que el usuario cambia.
    if (ajustesVistos.current !== null && ajustesVistos.current !== clave && clave !== guardado) chat.onAjustar(ajustes)
    ajustesVistos.current = clave
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voz, vozConectada, directo, modeloImagen, modeloVideo, tVideo, conFlow, conChatGPT, conMuse])

  function enviar() {
    if (sinConexion || (chat && !local && !agentes.listo)) return
    if (chat) {
      if ((!peticion.trim() && !adjuntos.length) || chat.ocupado) return
      const [texto, rutas, deCarpeta] = [peticion.trim(), adjuntos, carpetas]
      setPeticion('')
      setAdjuntos([])
      setCarpetas([])
      setNota(null)
      void Promise.resolve(chat.onEnviar(texto, rutas)).then((r) => {
        if (typeof r === 'object') setNota(r.nota)
        if (r !== false && !(typeof r === 'object' && !r.ok)) return
        setPeticion((p) => p || texto)
        setAdjuntos((a) => [...new Set([...rutas, ...a])].slice(0, 40))
        setCarpetas((c) => [...new Set([...deCarpeta, ...c])])
      })
      return
    }
    if (!onCrear || !enAgente) return
    if (!peticion.trim()) {
      setFalta(true)
      return
    }
    const imagenes = Boolean(modeloImagen) && (modeloImagen === MODELO_CHATGPT ? conChatGPT : esMuse(modeloImagen ?? undefined) ? conMuse : conFlow)
    const videos = Boolean(modeloVideo) && (esMuse(modeloVideo ?? undefined) ? conMuse : conFlow)
    const flow =
      imagenes || videos
        ? {
            flow: {
              imagenes,
              videos,
              ...(imagenes && modeloImagen ? { modeloImagen } : {}),
              ...(modeloVideo ? { modeloVideo } : {})
            }
          }
        : {}
    onCrear({
      peticion: peticion.trim(),
      estilo,
      formato,
      duracion,
      adjuntos,
      modo: 'agente',
      ...(base ? { base } : {}),
      // Solo hay una tarea: quien hace el video.
      ...(tVideo ? { tareas: { video: tVideo } } : {}),
      ...(voz && vozConectada ? { vozElegida: voz } : {}),
      ...(directo ? { directo: true } : {}),
      // Lo que puede pedir generar: imágenes (Flow o ChatGPT) y clips (Flow).
      ...flow
    })
  }

  // Cuántas opciones se apartan de lo de siempre (imágenes, clips, voz, ir directo): el número de la pastilla «Opciones».
  const imagenesOk = Boolean(modeloImagen) && (modeloImagen === MODELO_CHATGPT ? conChatGPT : esMuse(modeloImagen ?? undefined) ? conMuse : conFlow)
  const clipsOk = Boolean(modeloVideo) && (esMuse(modeloVideo ?? undefined) ? conMuse : conFlow)
  const opcionesActivas =
    Number(imagenesOk) + Number(clipsOk) + Number(Boolean(voz && vozConectada)) + Number(directo)

  /** Lo corto de una tarea para la pastilla: el modelo, o el agente si no tiene modelo elegido. */
  const corto = (e: EleccionTarea | null): string => {
    if (!e) return (activo?.nombre ?? agentes.apiActivo?.nombre ?? 'tu agente').replace(/ Code| CLI| · Google/g, '')
    return nombreModelo(e) ?? (e.nivel ? MODELOS_AGENTE[e.agente]?.[e.nivel] : undefined) ?? (agentes.lista.find((x) => x.id === e.agente)?.nombre ?? e.agente).replace(/ Code| CLI| · Google/g, '')
  }

  const logoQuien = (e: EleccionTarea | null) =>
    e ? <LogoAgente id={e.agente} size={16} /> : activo ? <LogoAgente id={activo.id} size={16} /> : agentes.apiActivo ? <LogoProveedor id={agentes.apiActivo.id} size={16} /> : <Icon name="sparkles" size={13} />

  return (
    <>
      <div
        className={`crear-caja cc ${falta ? 'is-falta' : ''} ${chat ? 'is-chat' : ''} ${soltando ? 'soltando-archivos' : ''}`}
        data-soltar="Suelta aquí tus fotos, videos, audios o una carpeta"
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          e.stopPropagation()
          e.dataTransfer.dropEffect = 'copy'
          if (!soltando) setSoltando(true)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSoltando(false)
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return
          e.preventDefault()
          e.stopPropagation()
          setSoltando(false)
          adjuntarArchivos([...e.dataTransfer.files])
        }}
      >
        <textarea
          onPaste={(e) => {
            // Pegar archivos copiados en el Explorador (Ctrl+V) los adjunta; el texto se pega como siempre.
            const archivos = [...e.clipboardData.files]
            if (!archivos.length) return
            e.preventDefault()
            adjuntarArchivos(archivos)
          }}
          autoFocus={!chat?.enEditor}
          value={peticion}
          rows={chat ? 2 : 3}
          placeholder={chat ? (chat.placeholder ?? 'Escríbele al agente…') : 'Qué video quieres… un reel con 3 trucos para fotografiar comida'}
          onChange={(e) => {
            setPeticion(e.target.value)
            setFalta(false)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && chat?.ocupado) {
              e.preventDefault()
              chat.onParar()
            } else if (e.key === 'Escape' && chat?.enEditor) {
              e.stopPropagation()
              e.currentTarget.blur()
            } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              enviar()
            }
          }}
        />
        {adjuntos.length > 0 && (
          <div className="crear-adjuntos">
            {adjuntos.map((r) => (
              <span key={r} className={`crear-adjunto ${carpetas.includes(r) ? 'is-carpeta' : ''}`} title={carpetas.includes(r) ? `${r} — el agente recibe todas sus fotos y videos` : r}>
                {carpetas.includes(r) && <Icon name="carpeta" size={12} />}
                {r.split(/[\\/]/).pop()}
                <button aria-label="Quitar" onClick={() => (setAdjuntos((a) => a.filter((x) => x !== r)), setCarpetas((c) => c.filter((x) => x !== r)))}>
                  <Icon name="x" size={11} />
                </button>
              </span>
            ))}
          </div>
        )}
        {local && <p className="cc-nota" role="status">En este equipo · Sin consultar al modelo</p>}
        {!local && !agentes.listo && chat?.ajusteLocal && agentes.cargado && !sinConexion && (
          <p className="cc-nota">Puedes pedir «Divide en el segundo 2». Para otros cambios, <button type="button" onClick={onConectar}>conecta un agente</button>.</p>
        )}
        {sinConexion && <p className="cc-nota" role="alert">El agente elegido está desconectado. Conéctalo en Ajustes o elige otro aquí antes de enviar.</p>}
        {nota && <p className="cc-nota" role="status">{nota}</p>}
        <div className="cc-fila">
          <Menu
            redondo
            etiqueta={<Icon name="plus" size={16} />}
            titulo="Añadir tu material"
            ancho={250}
          >
            {(cerrar) => (
              <>
                <Opcion elegida={false} onClick={() => (cerrar(), void adjuntar())} nota="fotos, videos, audios o .zip">
                  <Icon name="image" size={14} /> Archivos
                </Opcion>
                <Opcion elegida={false} onClick={() => (cerrar(), void elegirCarpeta())} nota="todo su material">
                  <Icon name="carpeta" size={14} /> Una carpeta
                </Opcion>
              </>
            )}
          </Menu>
          {caido && (
            <Menu ancho={340} activo etiqueta={<><LogoAgente id={caido.id} size={16} /> {caido.nombre.replace(/ Code| CLI| · Google/g, '')} · Conectar</>}>
              {(cerrar) => (
                <>
                  <p className="cc-nota">{caido.nombre} necesita que inicies sesión otra vez para trabajar.</p>
                  <Opcion elegida={false} onClick={() => (cerrar(), void agentes.conectar(caido))} nota={agentes.ocupado?.id === caido.id ? 'conectando…' : 'abre el navegador'}>
                    Conectar {caido.nombre.replace(/ Code| CLI| · Google/g, '')}
                  </Opcion>
                </>
              )}
            </Menu>
          )}
          {(enAgente || tVideo) && (
            <Menu ancho={560} activo={Boolean(tVideo)} etiqueta={<>{logoQuien(tVideo)} {sonnetAuto ? 'Sonnet · Auto' : corto(tVideo)}</>}>
              {(cerrar) => <>
                {tVideo && (activo || agentes.apiActivo) && <Opcion elegida={false} onClick={() => { setTVideo(null); cerrar() }} nota="Automático">
                  Usar {activo?.nombre ?? agentes.apiActivo?.nombre} de Ajustes
                </Opcion>}
                {conectados.length ? (
                  <ElegirModelo agentes={conectados} valor={tVideo ?? (activo ? { agente: activo.id } : null)} onElegir={setTVideo} cerrar={cerrar} preferirSonnet={preferirSonnet} />
                ) : (
                  <p className="cc-nota">Conecta un agente en Inicio para elegir quién hace el video.</p>
                )}
              </>}
            </Menu>
          )}

          <Menu
            ancho={340}
            activo={opcionesActivas > 0}
            etiqueta={
              <>
                <Icon name="sliders" size={13} /> Opciones{opcionesActivas > 0 && <b className="cc-cuenta">{opcionesActivas}</b>}
              </>
            }
          >
            {() => (
              <Navegador
                filas={[
                  ...(!chat ? [{ id: 'formato', icono: 'pantalla' as const, titulo: 'Formato', valor: formato === 'vertical' ? '9:16 vertical' : '16:9 horizontal' }] : []),
                  {
                    id: 'imagenes',
                    icono: 'image' as const,
                    titulo: 'Imágenes',
                    valor: conFlow || conChatGPT || conMuse ? (modeloImagen ? (imagenesOk ? modeloImagen : `${modeloImagen} (sin conectar)`) : 'Sin imágenes') : 'Sin conectar',
                    activa: imagenesOk
                  },
                  ...(conFlow || conMuse
                    ? [
                        {
                          id: 'clips',
                          icono: 'film' as const,
                          titulo: 'Clips con IA',
                          valor: modeloVideo && !clipsOk ? `${modeloVideo} (sin conectar)` : modeloVideo ? modeloVideo.replace('Veo 3.1 - ', 'Veo ').replace(' Flash', '') : 'Sin clips',
                          activa: clipsOk
                        }
                      ]
                    : []),
                  ...((conFlow || conMuse) && hayFotos
                    ? [{ id: 'derechos', icono: 'candado-abierto' as const, titulo: 'Derechos de tus fotos', valor: derechos ? 'Confirmados' : 'Sin confirmar', aviso: !derechos }]
                    : []),
                  ...(enAgente
                    ? [
                        { id: 'voz', icono: 'music' as const, titulo: 'Voz', valor: voz && vozConectada ? voz : 'Sin voz', activa: Boolean(voz && vozConectada) },
                        { id: 'modo', icono: directo ? ('play' as const) : ('check' as const), titulo: 'Antes de empezar', valor: directo ? 'Hazlo directo' : 'Pregúntame antes' }
                      ]
                    : [])
                ]}
                vistas={{
                  formato: ({ volver }) => (
                    <>
                      {(['vertical', 'horizontal'] as const).map((f) => (
                        <Opcion
                          key={f}
                          elegida={formato === f}
                          onClick={() => ((tocado.current = true), setFormato(f), volver())}
                          nota={f === 'vertical' ? 'TikTok, Reels y Shorts' : 'YouTube'}
                        >
                          {f === 'vertical' ? '9:16 vertical' : '16:9 horizontal'}
                        </Opcion>
                      ))}
                    </>
                  ),
                  imagenes: ({ volver }) =>
                    conFlow || conChatGPT || conMuse ? (
                      <>
                        <Opcion elegida={!modeloImagen} onClick={() => (setModeloImagen(null), volver())} nota="solo texto y formas">
                          Sin imágenes
                        </Opcion>
                        {conFlow && <span className="cc-grupo-nombre">Google Flow</span>}
                        {conFlow &&
                          modelosImg.map((m) => (
                            <Opcion key={m} elegida={modeloImagen === m} onClick={() => (setModeloImagen(m), volver())} nota="gratis">
                              {m}
                            </Opcion>
                          ))}
                        <span className="cc-grupo-nombre">ChatGPT</span>
                        {conChatGPT ? (
                          <Opcion elegida={modeloImagen === MODELO_CHATGPT} onClick={() => (setModeloImagen(MODELO_CHATGPT), volver())} nota="con tu plan de ChatGPT">
                            {MODELO_CHATGPT}
                          </Opcion>
                        ) : (
                          <p className="cc-nota">Conecta «ChatGPT (Codex)» en Ajustes → Agentes para hacer imágenes con tu cuenta de ChatGPT.</p>
                        )}
                        <span className="cc-grupo-nombre">Muse</span>
                        {conMuse ? (
                          <Opcion elegida={modeloImagen === MODELO_MUSE_IMAGEN} onClick={() => (setModeloImagen(MODELO_MUSE_IMAGEN), volver())} nota="con tu plan de Muse">
                            {MODELO_MUSE_IMAGEN}
                          </Opcion>
                        ) : (
                          <p className="cc-nota">Conecta «Muse Code» en Ajustes → Agentes para hacer imágenes con tu suscripción.</p>
                        )}
                        <p className="cc-nota">
                          {esMuse(modeloImagen ?? undefined) || (!modeloImagen && conMuse && !conFlow)
                            ? 'Muse hace las imágenes que el agente necesite, una a la vez. Gastan el cupo de tu plan.'
                            : modeloImagen === MODELO_CHATGPT
                            ? 'ChatGPT hace las imágenes que el agente necesite, una a la vez, con el modelo de imágenes de tu plan.'
                            : 'El agente pide las imágenes que necesite y Flow las hace con tus cuentas. Puede usar tus fotos de referencia.'}
                        </p>
                      </>
                    ) : (
                      <p className="cc-nota">Conecta Google Flow o Muse en Ajustes para generar imágenes y clips.</p>
                    ),
                  clips: ({ volver }) => (
                    <>
                      <Opcion elegida={!modeloVideo} onClick={() => (setModeloVideo(null), volver())} nota="no gasta créditos">
                        Sin clips
                      </Opcion>
                      {conFlow && <span className="cc-grupo-nombre">Google Flow</span>}
                      {conFlow && modelosVideoVigentes().map((m) => (
                        <Opcion
                          key={m}
                          elegida={modeloVideo === m}
                          onClick={() => (setModeloVideo(m), volver())}
                          nota={`${COSTO_CLIP[m] ?? '?'} puntos por clip${avisoRetiro(m) ? ` · ${avisoRetiro(m)}` : ''}`}
                        >
                          {m}
                        </Opcion>
                      ))}
                      <span className="cc-grupo-nombre">Muse</span>
                      {conMuse ? (
                        <Opcion elegida={modeloVideo === MODELO_MUSE_VIDEO} onClick={() => (setModeloVideo(MODELO_MUSE_VIDEO), volver())} nota="con tu plan de Muse">
                          {MODELO_MUSE_VIDEO}
                        </Opcion>
                      ) : (
                        <p className="cc-nota">Conecta «Muse Code» en Ajustes → Agentes para hacer clips con tu suscripción.</p>
                      )}
                      <p className="cc-nota">
                        {esMuse(modeloVideo ?? undefined) || !conFlow
                          ? 'El agente pide hasta 3 clips para los momentos clave, con sonido y a 720p. Gastan el cupo de tu plan de Muse, que se renueva cada 5 horas y cada semana.'
                          : 'El agente pide hasta 3 clips para los momentos clave. Gastan puntos de Flow (se lee el costo exacto antes de generar y no pasa del tope).'}
                      </p>
                    </>
                  ),
                  derechos: ({ volver }) => (
                    <>
                      <Opcion
                        elegida={derechos}
                        onClick={async () => {
                          const e = await window.recorte.flowAjustes({ derechos: !derechos })
                          setDerechos(e.derechos)
                          volver()
                        }}
                        nota={derechos ? 'toca para quitarlo' : undefined}
                      >
                        Tengo los derechos de mis fotos
                      </Opcion>
                      <p className="cc-nota">Para que Flow o Muse usen tus fotos como referencia, confirma que tienes sus derechos.</p>
                    </>
                  ),
                  voz: ({ volver }) => (
                    <>
                      <Opcion elegida={!voz || !vozConectada} onClick={() => ((vozTocada.current = true), setVoz(null), volver())} nota="solo música e imagen">
                        Sin voz
                      </Opcion>
                      {vozConectada ? (
                        <>
                          <span className="cc-grupo-nombre">Voces de Gemini</span>
                          <div className="cc-voces">
                            {VOCES_GEMINI.map((v) => (
                              <div key={v.id} className="cc-voz-fila">
                                <Opcion
                                  elegida={voz === v.id}
                                  onClick={() => ((vozTocada.current = true), setVoz(v.id), void window.recorte.vozGuardar({ vozGemini: v.id }), volver())}
                                  nota={v.descripcion}
                                >
                                  {v.id}
                                </Opcion>
                                <button
                                  type="button"
                                  className={`cc-oir ${oyendo === v.id ? 'is-sonando' : ''}`}
                                  onClick={() => void oir(v.id)}
                                  disabled={cargandoMuestra !== null && cargandoMuestra !== v.id}
                                  title={oyendo === v.id ? 'Parar' : `Oír a ${v.id}`}
                                  aria-label={oyendo === v.id ? 'Parar' : `Oír a ${v.id}`}
                                >
                                  {cargandoMuestra === v.id ? <span className="cc-oir-cargando" /> : <Icon name={oyendo === v.id ? 'pause' : 'play'} size={12} />}
                                </button>
                              </div>
                            ))}
                            {errorMuestra && <p className="cc-nota crear-error">{errorMuestra}</p>}
                          </div>
                          <p className="cc-nota">El agente escribe lo que dice y Obsicut lo narra con esta voz, frase por frase.</p>
                        </>
                      ) : (
                        <p className="cc-nota">Para narrar con voz, conecta tu cuenta de Google o tu clave de AI Studio en Ajustes → Voz. Después eliges aquí la voz.</p>
                      )}
                    </>
                  ),
                  modo: ({ volver }) => (
                    <>
                      <Opcion elegida={!directo} onClick={() => (setDirecto(false), void window.recorte.preferenciasGuardar({ crearDirecto: false }), volver())} nota="ves el plan y dices «Hazlo»">
                        Pregúntame antes
                      </Opcion>
                      <Opcion elegida={directo} onClick={() => (setDirecto(true), void window.recorte.preferenciasGuardar({ crearDirecto: true }), volver())} nota="empieza si no tiene dudas">
                        Hazlo directo
                      </Opcion>
                      <p className="cc-nota">En los dos casos ves sus pasos en el chat y puedes pararlo cuando quieras.</p>
                    </>
                  )
                }}
              />
            )}
          </Menu>

          <span className="tl-flex" />
          <BotonUso agenteId={tVideo?.agente ?? activo?.id ?? caido?.id} />
          {chat?.ocupado ? (
            <button type="button" className="cc-enviar is-parar" onClick={chat.onParar} title="Parar al agente. Puede haber consumo ya realizado (Esc)" aria-label="Parar">
              <span className="chat-cuadro" />
            </button>
          ) : (
            <button
              type="button"
              className="cc-enviar"
              onClick={enviar}
              disabled={Boolean(sinConexion) || creando || (!local && !agentes.listo) || (chat ? !peticion.trim() && !adjuntos.length : !enAgente)}
              title={(!local && !agentes.listo) || (!chat && !enAgente) ? 'Conecta un agente primero' : chat ? 'Enviar (Enter)' : 'Crear (Enter)'}
              aria-label={chat ? 'Enviar' : 'Crear'}
            >
              <Icon name={creando ? 'clock' : 'enviar'} size={18} />
            </button>
          )}
        </div>
      </div>
      {falta && <p className="crear-error">Escribe qué video quieres para empezar.</p>}
      {enAgente && !chat && (
        <p className="cc-nota-modo">
          <Icon name="sparkles" size={12} /> Tu agente mira tus archivos, te propone un plan corto y lo hace paso a paso: lo ves avanzar en el chat y
          comprueba el resultado antes de entregarlo.
        </p>
      )}
      {enAgente && !chat && <GastoDeUnVideo agente={tVideo?.agente ?? activo?.id} />}
      {!agentes.listo && agentes.cargado && !chat && (
        <p className="crear-error">
          Conecta un agente para crear con IA: él escribe el guion y diseña el video.{' '}
          <button className="op-enlace en-linea" onClick={onConectar}>
            Conectar
          </button>
        </p>
      )}
      {agentes.listo && !enAgente && !chat && (
        <p className="crear-error">
          Para crear un video desde cero hace falta un agente que trabaje con herramientas: Claude Code, Codex, Gemini CLI (gratis con
          tu cuenta de Google), Kimi, OpenCode o Antigravity. Tu llave de API sigue sirviendo para editar con el chat del editor.{' '}
          <button className="op-enlace en-linea" onClick={onConectar}>
            Conectar
          </button>
        </p>
      )}
    </>
  )
}
