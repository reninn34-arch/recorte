import { useEffect, useState } from 'react'
import { ACCIONES_ATAJO, normalizarAtajos } from '../../../shared/atajos'
import type { EstadoSistema, Herramienta, MedidaRender, Preferencias } from '../../../shared/api'
import type { AjustesIA } from '../../../shared/types'
import type { Agentes } from '../hooks/agentes'
import { Icon, type IconName } from '../Icons'
import { ListaAgentes } from './ListaAgentes'
import { LogoAgente, LogoHerramienta } from './Logos'
import { SeccionFlow } from './SeccionFlow'
import { SeccionMcp } from './SeccionMcp'
import { SeccionUso } from './SeccionUso'
import { SeccionCriterio } from './SeccionCriterio'
import { SeccionHabilidades } from './SeccionHabilidades'
import { FilaVersion } from './AvisoActualizacion'
import { FilasEspacio } from './FilasEspacio'
import { ReportarFallo } from './ReportarFallo'
import { CarpetaVideos } from './CarpetaVideos'

/**
 * Ajustes: todo lo que conecta Obsicut con el mundo, en una columna. Los agentes (con
 * su forma de pago), la voz, los avisos, lo que da el equipo, el disco y las herramientas
 * de video con su versión. Al final, una API propia para quien la necesite.
 */

type EstadoVoz = Awaited<ReturnType<typeof window.recorte.vozEstado>>

function gb(bytes: number): string {
  return `${(bytes / 1024 ** 3).toFixed(bytes > 10 * 1024 ** 3 ? 0 : 1)} GB`
}

function Seccion({ titulo, extra, children, nota, id }: { titulo: string; extra?: React.ReactNode; children: React.ReactNode; nota?: React.ReactNode; id?: string }) {
  return (
    <section className="op-seccion" id={id}>
      <div className="op-titulo">
        <h3>{titulo}</h3>
        {extra}
      </div>
      <div className="op-tarjeta">{children}</div>
      {nota && <p className="op-nota">{nota}</p>}
    </section>
  )
}

/** El tamaño de la interfaz: automático o fijo, con − y +. */
function TamanoInterfaz() {
  const [e, setE] = useState<{ automatica: boolean; escala: number } | null>(null)
  useEffect(() => {
    void window.recorte.interfazEstado().then(setE).catch(() => {})
    return window.recorte.onInterfaz(setE)
  }, [])
  if (!e) return null
  const fijar = (v: number | null) => void window.recorte.interfazEscala(v).then(setE)
  return (
    <div className="op-fila">
      <div className="op-fila-texto">
        <strong>{Math.round(e.escala * 100)} %</strong>
        <span>{e.automatica ? 'Automático: según el tamaño de la ventana' : 'Fijo: lo elegiste tú'}</span>
      </div>
      <div className="op-fila-lado">
        <button className="btn small ghost" onClick={() => fijar(e.escala - 0.1)} aria-label="Más chica" title="Más chica (Ctrl −)">
          −
        </button>
        <button className="btn small ghost" onClick={() => fijar(e.escala + 0.1)} aria-label="Más grande" title="Más grande (Ctrl +)">
          +
        </button>
        <button className={`btn small ${e.automatica ? 'primary' : 'ghost'}`} onClick={() => fijar(null)} title="Según el tamaño de la ventana (Ctrl 0)">
          Automático
        </button>
      </div>
    </div>
  )
}

/** Los atajos de una sola letra de la línea de tiempo: se elige una acción, se pulsa la letra nueva. */
function EditorAtajos({ atajos, onCambiar }: { atajos: Record<string, string>; onCambiar: (a: Record<string, string>) => void }) {
  const [esperando, setEsperando] = useState<string | null>(null)
  const [aviso, setAviso] = useState('')
  useEffect(() => {
    if (!esperando) return
    const tecla = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') return setEsperando(null)
      const letra = e.key.toLowerCase()
      if (!/^[a-z]$/.test(letra) || e.ctrlKey || e.metaKey || e.altKey) return setAviso('Pulsa una letra sola, de la A a la Z.')
      const siguiente = { ...atajos }
      if (letra === esperando) delete siguiente[esperando]
      else siguiente[esperando] = letra
      const limpio = normalizarAtajos(siguiente)
      if (letra !== esperando && limpio[esperando] !== letra) setAviso(`La ${letra.toUpperCase()} ya la usa otra acción.`)
      else setAviso('')
      onCambiar(limpio)
      setEsperando(null)
    }
    window.addEventListener('keydown', tecla, true)
    return () => window.removeEventListener('keydown', tecla, true)
  }, [esperando, atajos, onCambiar])
  return (
    <div className="op-fila" style={{ display: 'block' }}>
      <div className="op-fila-texto">
        <strong>Atajos de la línea de tiempo</strong>
        <span>Cambia la letra de cada acción. Con Ctrl y las flechas todo sigue igual.</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 6, marginTop: 10 }}>
        {ACCIONES_ATAJO.map((a) => (
          <div key={a.tecla} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span>{a.nombre}</span>
            <button className={`btn small ${esperando === a.tecla ? 'primary' : 'ghost'}`} onClick={() => { setAviso(''); setEsperando(esperando === a.tecla ? null : a.tecla) }} title="Cambiar la letra">
              {esperando === a.tecla ? 'Pulsa una letra…' : (atajos[a.tecla] ?? a.tecla).toUpperCase()}
            </button>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
        <button className="btn small ghost" disabled={Object.keys(atajos).length === 0} onClick={() => onCambiar({})}>Restablecer</button>
        {aviso && <span className="op-fila-texto" role="status">{aviso}</span>}
      </div>
    </div>
  )
}

function Interruptor({ activo, onCambiar, etiqueta }: { activo: boolean; onCambiar: (v: boolean) => void; etiqueta: string }) {
  return (
    <label className="op-interruptor">
      <span>{etiqueta}</span>
      <button role="switch" aria-checked={activo} className={activo ? 'is-on' : ''} onClick={() => onCambiar(!activo)}>
        <i />
      </button>
    </label>
  )
}

function FilaHerramienta({
  h,
  onInstalar,
  instalando,
  progreso
}: {
  h: Herramienta
  onInstalar: () => void
  instalando: boolean
  progreso?: { pct: number; texto: string }
}) {
  const logo = h.id === 'ffmpeg' || h.id === 'python' || h.id === 'node' ? h.id : null
  return (
    <div className="op-fila">
      {logo ? (
        <LogoHerramienta id={logo} size={36} />
      ) : h.id === 'paquetes-python' ? (
        <LogoHerramienta id="python" size={36} />
      ) : (
        <span className="op-icono"><Icon name={h.id === 'hyperframes' ? 'film' : 'search'} size={17} /></span>
      )}
      <div className="op-fila-texto">
        <strong>{h.nombre}</strong>
        <span>{h.descripcion}</span>
        {instalando && progreso && (
          <span className="herr-progreso">
            <span className="tl-progreso">
              <span style={{ width: `${Math.round(progreso.pct * 100)}%` }} />
            </span>
            {progreso.texto}
          </span>
        )}
      </div>
      <div className="op-fila-lado">
        <span className="ag-estado">
          <span className={`agente-punto ${h.estado === 'ok' ? 'ok' : h.estado === 'falta' ? 'aviso' : ''}`} />
          {h.estado === 'ok' ? h.version : h.estado === 'opcional' ? (h.detalle ?? 'Opcional') : (h.detalle ?? 'No está')}
        </span>
        {(h.estado === 'falta' || h.estado === 'opcional') && (h.instalable || h.descargable) && (
          <button className="btn small primary" onClick={onInstalar} disabled={instalando}>
            {instalando
              ? progreso && progreso.pct > 0 && progreso.pct < 1
                ? `${Math.round(progreso.pct * 100)}%`
                : h.descargable
                  ? 'Bajando…'
                  : 'Instalando…'
              : h.descargable
                ? 'Descargar'
                : 'Instalar'}
          </button>
        )}
        {h.estado === 'falta' && !h.instalable && h.ayuda && (
          <a className="btn small" href={h.ayuda} target="_blank" rel="noreferrer">
            Descargar
          </a>
        )}
      </div>
    </div>
  )
}

function ApiPropia({ agentes, onAviso }: { agentes: Agentes; onAviso: (t: string) => void }) {
  const [abierta, setAbierta] = useState(false)
  const [ia, setIa] = useState<AjustesIA | null>(null)
  const [clave, setClave] = useState('')
  useEffect(() => {
    if (abierta && !ia) void window.recorte.cargarAjustes().then(setIa)
  }, [abierta, ia])

  async function guardar() {
    if (!ia) return
    try {
      const g = await window.recorte.guardarAjustes(
        { activa: true, proveedor: 'api', comandoCli: ia.comandoCli, baseUrl: ia.baseUrl, modelo: ia.modelo },
        clave || undefined
      )
      setIa(g)
      setClave('')
      await agentes.refrescar()
      onAviso('Tu API propia está lista: ya edita tus videos.')
    } catch {
      onAviso('No pude guardar la API.')
    }
  }

  return (
    <section className="op-seccion">
      <button className="op-desplegar" onClick={() => setAbierta((v) => !v)}>
        <h3>Avanzado · API propia</h3>
        <Icon name="chevron" size={14} />
      </button>
      {abierta && ia && (
        <div className="op-tarjeta op-api">
          <p className="op-nota">Cualquier servidor compatible con OpenAI: Ollama en tu equipo, OpenAI, Kimi o el tuyo.</p>
          <div className="chips">
            {[
              ['Ollama (local)', 'http://localhost:11434/v1', 'qwen3:8b'],
              ['OpenAI', 'https://api.openai.com/v1', 'gpt-4o-mini'],
              ['Plan de Kimi', 'https://api.kimi.com/coding/v1', 'kimi-for-coding']
            ].map(([nombre, url, modelo]) => (
              <button key={url} className={`chip ${ia.baseUrl === url ? 'is-active' : ''}`} onClick={() => setIa({ ...ia, baseUrl: url, modelo })}>
                {nombre}
              </button>
            ))}
          </div>
          <label className="field">
            <span>Servidor</span>
            <input value={ia.baseUrl} onChange={(e) => setIa({ ...ia, baseUrl: e.target.value })} />
          </label>
          <div className="field-row">
            <label className="field">
              <span>Modelo</span>
              <input value={ia.modelo} onChange={(e) => setIa({ ...ia, modelo: e.target.value })} />
            </label>
            <label className="field">
              <span>Llave</span>
              <input
                type="password"
                value={clave}
                onChange={(e) => setClave(e.target.value)}
                placeholder={ia.tieneClave ? 'Guardada · escribe para cambiarla' : 'No hace falta para Ollama'}
              />
            </label>
          </div>
          <button className="btn primary small" onClick={() => void guardar()}>
            Guardar y usar
          </button>
        </div>
      )}
    </section>
  )
}

export function Opciones({
  agentes,
  onAviso,
  onVolver,
  textoVolver = 'Inicio',
  onNovedades,
  onGuia
}: {
  agentes: Agentes
  onAviso: (t: string) => void
  onVolver?: () => void
  /** A dónde lleva «volver» (Inicio, o el editor si hay un proyecto abierto). */
  textoVolver?: string
  onNovedades?: () => void
  /** Vuelve a mostrar la guía de primer uso. */
  onGuia?: () => void
}) {
  const [sistema, setSistema] = useState<EstadoSistema | null>(null)
  const [midiendo, setMidiendo] = useState(false)
  const [medida, setMedida] = useState<MedidaRender | null>(null)
  const [midiendoRender, setMidiendoRender] = useState(false)
  const [reportando, setReportando] = useState(false)

  async function medirRender() {
    setMidiendoRender(true)
    try {
      setMedida(await window.recorte.sistemaMedirRender())
    } catch (error) {
      onAviso(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
    } finally {
      setMidiendoRender(false)
    }
  }
  const [instalando, setInstalando] = useState<string | null>(null)
  const [seccion, setSeccion] = useState<IdSeccion>(() => {
    try {
      const guardada = localStorage.getItem('recorte.ajustes.seccion') as IdSeccion | null
      return guardada && SECCIONES.some((x) => x.id === guardada) ? guardada : 'general'
    } catch {
      return 'general'
    }
  })
  const [busca, setBusca] = useState('')
  // Si se llegó desde un aviso (p. ej. Novedades) pidiendo una parte concreta, baja hasta ella y la resalta un momento.
  // Sirve con Ajustes recién abierto (queda anotado en `recorte.ajustes.ir`) y con Ajustes ya abierto (llega el evento).
  useEffect(() => {
    let t: number | undefined
    const bajarA = (destino: string) => {
      window.clearInterval(t)
      let intentos = 0
      t = window.setInterval(() => {
        const el = document.getElementById(destino)
        if (el) {
          window.clearInterval(t)
          try { localStorage.removeItem('recorte.ajustes.ir') } catch { /* nada */ }
          el.scrollIntoView({ behavior: 'smooth', block: 'center' })
          el.classList.add('op-resalta')
          window.setTimeout(() => el.classList.remove('op-resalta'), 2600)
        } else if (++intentos > 20) {
          window.clearInterval(t)
          try { localStorage.removeItem('recorte.ajustes.ir') } catch { /* nada */ }
        }
      }, 100)
    }
    let pendiente: string | null = null
    try {
      pendiente = localStorage.getItem('recorte.ajustes.ir')
    } catch {
      /* sin almacenamiento */
    }
    if (pendiente) bajarA(pendiente)
    const alIr = (e: Event) => {
      const d = (e as CustomEvent<{ seccion: IdSeccion; destino: string }>).detail
      if (!d) return
      setSeccion(d.seccion)
      setBusca('')
      bajarA(d.destino)
    }
    window.addEventListener('recorte:ajustes-ir', alIr)
    return () => {
      window.clearInterval(t)
      window.removeEventListener('recorte:ajustes-ir', alIr)
    }
  }, [])
  const elegir = (id: IdSeccion) => {
    setSeccion(id)
    setBusca('')
    try {
      localStorage.setItem('recorte.ajustes.seccion', id)
    } catch {
      // Sin almacenamiento, vuelve a General la próxima vez.
    }
  }
  /** Si una parte se ve: la de la sección elegida o, buscando, la que tenga esas palabras (en cualquier sección). */
  const ver = (id: IdSeccion, palabras: string) => (busca.trim() ? coincide(busca, palabras) : seccion === id)
  const [voz, setVoz] = useState<EstadoVoz | null>(null)
  const [pidiendoClave, setPidiendoClave] = useState(false)
  const [clave, setClave] = useState('')
  const [prefs, setPrefs] = useState<Preferencias | null>(null)
  const [progresoH, setProgresoH] = useState<Record<string, { pct: number; texto: string }>>({})
  const [todo, setTodo] = useState(false)

  useEffect(() => window.recorte.onHerramienta((p) => setProgresoH((x) => ({ ...x, [p.id]: { pct: p.pct, texto: p.texto } }))), [])

  async function medir() {
    setMidiendo(true)
    try {
      setSistema(await window.recorte.sistemaEstado())
    } finally {
      setMidiendo(false)
    }
  }

  useEffect(() => {
    void medir()
    void window.recorte.vozEstado().then(setVoz).catch(() => {})
    void window.recorte.preferenciasCargar().then(setPrefs).catch(() => {})
  }, [])

  async function instalar(id: string, avisar = true): Promise<boolean> {
    setInstalando(id)
    try {
      const r = await window.recorte.sistemaInstalar(id)
      const nombre = sistema?.herramientas.find((h) => h.id === id)?.nombre ?? id
      if (avisar || !r.ok) onAviso(r.ok ? `${nombre} listo.` : `No pude con ${nombre}: ${r.error ?? ''}`)
      await medir()
      return r.ok
    } finally {
      setInstalando(null)
    }
  }

  /** Baja e instala, en orden, todo lo que falta (Python antes que sus paquetes, Node antes que HyperFrames). */
  async function instalarTodo() {
    setTodo(true)
    try {
      for (const id of ['ffmpeg', 'python', 'paquetes-python', 'node', 'hyperframes']) {
        const actual = (await window.recorte.sistemaEstado()).herramientas.find((h) => h.id === id)
        if (!actual || actual.estado !== 'falta' || !(actual.instalable || actual.descargable)) continue
        if (!(await instalar(id, false))) return
      }
      onAviso('Listo: tienes todas las herramientas de video.')
    } finally {
      setTodo(false)
      await medir()
    }
  }

  async function prefsCambio(cambio: Partial<Preferencias>) {
    setPrefs(await window.recorte.preferenciasGuardar(cambio))
  }

  async function conectarGoogle() {
    await window.recorte.vozGoogleConectar()
    setVoz(await window.recorte.vozEstado())
    const desde = Date.now()
    while (Date.now() - desde < 5 * 60_000) {
      await new Promise((r) => setTimeout(r, 2000))
      const e = await window.recorte.vozEstado().catch(() => null)
      if (!e) continue
      setVoz(e)
      if (e.google?.correo || !e.google?.conectando) break
    }
  }

  const uso = sistema ? sistema.uso.proyectos + sistema.uso.creaciones + sistema.uso.agentes : 0

  const faltaHerramienta = Boolean(sistema?.herramientas.some((h) => h.estado === 'falta'))
  const actual = SECCIONES.find((x) => x.id === seccion) ?? SECCIONES[0]
  const buscando = busca.trim()

  return (
    <div className="opciones op-con-menu">
      <nav className="op-menu" aria-label="Secciones de ajustes">
        {onVolver && (
          <button className="btn small ghost boton-volver op-volver" onClick={onVolver}>
            <Icon name="chevron" size={14} /> {textoVolver}
          </button>
        )}
        <h2 className="op-encabezado">Ajustes</h2>
        <label className="op-buscar">
          <Icon name="search" size={14} />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar un ajuste…" aria-label="Buscar un ajuste" />
        </label>
        {SECCIONES.map((x) => (
          <button
            key={x.id}
            className={`op-menu-item ${!buscando && seccion === x.id ? 'is-on' : ''}`}
            onClick={() => elegir(x.id)}
            aria-current={!buscando && seccion === x.id ? 'page' : undefined}
          >
            <Icon name={x.icono} size={15} />
            <span>{x.nombre}</span>
            {x.id === 'equipo' && faltaHerramienta && <i className="op-menu-aviso" title="Falta una herramienta de video" />}
          </button>
        ))}
      </nav>
      <div className="op-columna">
        <div className="op-cabeza-seccion">
          <h2>{buscando ? `Buscando «${buscando}»` : actual.nombre}</h2>
          {!buscando && <p>{actual.nota}</p>}
        </div>

        {ver('general', 'tamaño interfaz zoom escala grande chica') && (
          <>
        <Seccion titulo="Tamaño de la interfaz" nota="En automático crece con la ventana: en un monitor grande todo se ve proporcionado. También con Ctrl + y Ctrl − (Ctrl 0 vuelve a automático).">
          <TamanoInterfaz />
        </Seccion>
          </>
        )}

        {ver('general', 'tus videos carpeta exportaciones guardar') && (
          <>
        <Seccion titulo="Tus videos">
          <CarpetaVideos modo="ajustes" />
        </Seccion>
          </>
        )}

        {ver('agentes', 'agentes claude codex chatgpt gemini kimi opencode antigravity muse meta conectar plan') && (
          <>
        <section className="op-seccion">
          <div className="op-titulo">
            <h3>Agentes</h3>
          </div>
          <div className="op-tarjeta">
            <ListaAgentes agentes={agentes} />
          </div>
          <p className="op-nota">
            Cada agente se descarga la primera vez que lo eliges. Claude y ChatGPT necesitan un plan de pago o una llave de API;
            OpenCode, solo tu cuenta, que es gratis. Los demás, la cuenta o la llave de cada uno.
          </p>
          <p className="op-nota">En Windows, la configuración incluida de Codex permite ejecutar comandos sin aislamiento ni aprobación. La clave temporal de Obsicut limita el acceso por MCP. Los permisos del agente sobre tu equipo son independientes.</p>
        </section>
          </>
        )}

        {ver('agentes', 'modo equipo director especialistas revisor beta ahorro sonnet opus claude reintentos consumo') && (
          <Seccion id="op-modo-equipo" titulo="Modo equipo" nota="Un director reparte el trabajo entre especialistas (guion y voz, escenas, textos, sonido) y un revisor cierra. Solo con Claude Code y videos nuevos; un cambio o un video largo lo hace el agente de siempre.">
            <div className="op-fila">
              <span className="op-icono"><Icon name="sparkles" size={16} /></span>
              <div className="op-fila-texto">
                <strong>Modo equipo <span className="ag-beta">Beta</span></strong>
                <span>Apagado, Obsicut trabaja como siempre. Cada paso queda apuntado (tiempo y costo) en la carpeta del video, para comparar.</span>
              </div>
              <div className="op-fila-lado">
                {prefs && <Interruptor etiqueta="Activado" activo={Boolean(prefs.modoEquipo)} onCambiar={(v) => void prefsCambio({ modoEquipo: v })} />}
              </div>
            </div>
            {prefs && <div className="op-fila">
              <span className="op-icono"><Icon name="sparkles" size={16} /></span>
              <div className="op-fila-texto">
                <strong>Preferir Sonnet al producir vídeos</strong>
                <span>Con Claude Code en automático, usa Sonnet para el plan, la producción y el chat del editor. En modo equipo también sustituye a Opus y conserva Haiku para sonido. Si eliges un modelo, se respeta tu elección.</span>
              </div>
              <div className="op-fila-lado">
                <Interruptor etiqueta="Preferir Sonnet" activo={Boolean(prefs.preferirSonnet)} onCambiar={(v) => void prefsCambio({ preferirSonnet: v }).then(() => window.dispatchEvent(new Event('recorte:modelo-auto')))} />
              </div>
            </div>}
            {prefs && <div className="op-fila">
              <span className="op-icono"><Icon name="sparkles" size={16} /></span>
              <div className="op-fila-texto">
                <strong>Evitar reintentos automáticos de producción</strong>
                <span>Detiene la corrección tras una entrega rechazada, el reemplazo del equipo si falla y el segundo intento en modo texto si falla la conexión de herramientas. Cada turno puede incluir varias llamadas del agente.</span>
              </div>
              <div className="op-fila-lado">
                <Interruptor etiqueta="Evitar reintentos" activo={Boolean(prefs.evitarReintentos)} onCambiar={(v) => void prefsCambio({ evitarReintentos: v })} />
              </div>
            </div>}
          </Seccion>
        )}

        {ver('agentes', 'uso cuota plan limite queda') && (
          <>
        <SeccionUso onAviso={onAviso} />
          </>
        )}

        {ver('voz', 'voz narracion google ai studio llave gemini tts') && (
          <>
        <Seccion
          titulo="Voz"
          nota="Al hacer un video eliges en el paso Voz si la grabas tú o la genera Gemini. La sesión de Google vive en un perfil aparte: ningún agente la usa."
        >
          <div className="op-fila">
            <LogoAgente id="gemini" size={36} />
            <div className="op-fila-texto">
              <strong>Google AI Studio</strong>
              <span>Gemini 3.8 Flash TTS · 30 voces · con tu cuenta de Google o tu llave gratis</span>
              {voz?.google?.error && !voz.google.correo && !voz.google.conectando && <span className="op-error">{voz.google.error}</span>}
            </div>
            <div className="op-fila-lado">
              {voz?.google?.correo ? (
                <>
                  <span className="ag-estado"><span className="agente-punto ok" /> {voz.google.correo}</span>
                  <button
                    className="btn small ghost"
                    onClick={async () => {
                      await window.recorte.vozGoogleDesconectar()
                      setVoz(await window.recorte.vozEstado())
                    }}
                  >
                    Salir
                  </button>
                </>
              ) : voz?.google?.conectando ? (
                <span className="ag-estado"><span className="agente-punto medio" /> Entra en la ventana de {voz.google.nombreNavegador ?? 'tu navegador'}…</span>
              ) : (
                <button className="btn small primary" onClick={() => void conectarGoogle()} disabled={!voz?.google?.navegador}>
                  Conectar cuenta
                </button>
              )}
            </div>
          </div>
          <div className="op-fila op-subfila">
            <span className="op-icono"><Icon name="settings" size={15} /></span>
            <div className="op-fila-texto">
              <strong>Llave de AI Studio</strong>
              <span>
                {voz?.delAgente
                  ? 'Usa la llave del agente Gemini · AI Studio.'
                  : voz?.tieneClave
                    ? 'Guardada y cifrada en tu equipo.'
                    : 'Sin llave. Con la cuenta de arriba no hace falta.'}
              </span>
              {pidiendoClave && (
                <div className="ag-llave-fila">
                  <input type="password" value={clave} placeholder="AIza…" autoFocus onChange={(e) => setClave(e.target.value)} />
                  <button
                    className="btn small primary"
                    disabled={!clave.trim()}
                    onClick={async () => {
                      await window.recorte.vozGuardar({ clave: clave.trim() })
                      setClave('')
                      setPidiendoClave(false)
                      setVoz(await window.recorte.vozEstado())
                      onAviso('Llave de AI Studio guardada.')
                    }}
                  >
                    Guardar
                  </button>
                </div>
              )}
            </div>
            <div className="op-fila-lado">
              <button className="btn small" onClick={() => setPidiendoClave((v) => !v)}>
                {voz?.tieneClave && !voz.delAgente ? 'Cambiar' : 'Añadir llave'}
              </button>
              {voz?.tieneClave && !voz.delAgente && (
                <button
                  className="btn small ghost"
                  onClick={async () => {
                    await window.recorte.vozGuardar({ clave: '' })
                    setVoz(await window.recorte.vozEstado())
                  }}
                >
                  Quitar
                </button>
              )}
            </div>
          </div>
          {!voz?.google?.navegador && voz && (
            <p className="op-nota op-dentro">Para entrar con tu cuenta de Google hace falta Chrome, Edge, Brave, Vivaldi u Opera; con la llave no.</p>
          )}
          {voz?.google?.navegador && voz.google.nombreNavegador && (
            <p className="op-nota op-dentro">
              {voz.google.predeterminado
                ? `Se entra con tu navegador predeterminado, ${voz.google.nombreNavegador}, en una ventana aparte solo para Obsicut.`
                : voz.google.noCompatible
                  ? `Tu navegador predeterminado (${voz.google.noCompatible}) no deja que Obsicut lo maneje: se entra con ${voz.google.nombreNavegador}.`
                  : `Se entra con ${voz.google.nombreNavegador}.`}
            </p>
          )}
        </Seccion>
          </>
        )}

        {ver('flow', 'flow imagenes clips veo nano banana chatgpt creditos derechos') && (
          <>
        <SeccionFlow onAviso={onAviso} />
          </>
        )}

        {ver('aprende', 'criterio gustos aprender aprendido') && (
          <>
        <SeccionCriterio onAviso={onAviso} />
          </>
        )}

        {ver('aprende', 'habilidades skills lecciones aprendido') && (
          <>
        <SeccionHabilidades onAviso={onAviso} />
          </>
        )}

        {ver('conexiones', 'mcp claude code conexiones servidor contrasena') && (
          <>
        <SeccionMcp onAviso={onAviso} />
          </>
        )}

        {ver('general', 'avisos notificacion sonido') && (
          <>
        <Seccion titulo="Rendimiento">
          <div className="op-fila">
            <span className="op-icono"><Icon name="sliders" size={16} /></span>
            <div className="op-fila-texto">
              <strong>Mi equipo es lento</strong>
              <span>El monitor usa copias livianas (720p) de tus videos grandes para que la reproducción no se trabe. El video que exportas sale siempre del original. Se aplica al abrir un proyecto.</span>
            </div>
            <div className="op-fila-lado">
              {prefs && <Interruptor etiqueta="Activado" activo={Boolean(prefs.equipoLento)} onCambiar={(v) => void prefsCambio({ equipoLento: v })} />}
            </div>
          </div>
        </Seccion>
        <Seccion titulo="Atajos">
          {prefs && (
            <EditorAtajos
              atajos={prefs.atajos ?? {}}
              onCambiar={(a) => {
                void prefsCambio({ atajos: a }).then(() => window.dispatchEvent(new Event('recorte:atajos')))
              }}
            />
          )}
        </Seccion>
        <Seccion titulo="Avisos">
          <div className="op-fila">
            <span className="op-icono"><Icon name="clock" size={16} /></span>
            <div className="op-fila-texto">
              <strong>Cuando termina un trabajo largo</strong>
              <span>Te avisa si estás en otra cosa: transcribir, crear un video con IA o exportar.</span>
            </div>
            <div className="op-fila-lado">
              {prefs && (
                <>
                  <Interruptor etiqueta="Notificación" activo={prefs.avisoNotificacion} onCambiar={(v) => void prefsCambio({ avisoNotificacion: v })} />
                  <Interruptor etiqueta="Sonido" activo={prefs.avisoSonido} onCambiar={(v) => void prefsCambio({ avisoSonido: v })} />
                </>
              )}
            </div>
          </div>
        </Seccion>
          </>
        )}

        {ver('equipo', 'equipo procesador memoria gpu render velocidad whisper') && (
          <>
        <Seccion
          titulo="Tu equipo"
          extra={
            <button className="op-enlace" onClick={() => void medir()} disabled={midiendo}>
              {midiendo ? 'Midiendo…' : 'Medir otra vez'}
            </button>
          }
          nota="Todo se hace en tu computadora: la transcripción, el seguimiento de caras y el render."
        >
          <div className="op-fila">
            <span className="op-icono"><Icon name="sliders" size={16} /></span>
            <div className="op-fila-texto">
              <strong>{sistema?.procesador ?? 'Midiendo…'}</strong>
              <span>
                {sistema ? `${sistema.hilos} hilos · ${gb(sistema.memoria)} de memoria${sistema.gpu ? ` · ${sistema.gpu}` : ''}` : ' '}
              </span>
            </div>
          </div>
          <div className="op-fila">
            <span className="op-icono"><Icon name="search" size={16} /></span>
            <div className="op-fila-texto">
              <strong>Transcripción con Whisper, en el procesador</strong>
              <span>Tiempos por palabra para subtítulos, la pista de voz y sincronizar la narración.</span>
            </div>
          </div>
          <div className="op-fila">
            <span className="op-icono"><Icon name="play" size={16} /></span>
            <div className="op-fila-texto">
              <strong>Cómo se hace el video</strong>
              <span>FFmpeg guarda tu línea de tiempo como MP4; las animaciones que crea la IA se dibujan con HyperFrames.</span>
            </div>
          </div>
          <div className="op-fila">
            <span className="op-icono"><Icon name="clock" size={16} /></span>
            <div className="op-fila-texto">
              <strong>{veredictoEquipo(sistema, medida)}</strong>
              <span>
                {medida
                  ? `Un documental de 50 s con escenas 3D y personajes animados: unos ${Math.max(1, Math.round(medida.minutos_documental))} min ` +
                    `(${medida.hilos} ${medida.hilos === 1 ? 'núcleo' : 'núcleos'} a la vez · codifica con ${nombreCodificador(medida.codificador)} · ` +
                    `modelos de IA con ${medida.modelos_gpu ? 'la tarjeta gráfica' : 'el procesador'}).`
                  : 'Mide cuánto tardaría tu equipo en renderizar un video del agente (unos segundos).'}
              </span>
            </div>
            <button className="btn small ghost" onClick={() => void medirRender()} disabled={midiendoRender}>
              {midiendoRender ? 'Midiendo…' : medida ? 'Medir otra vez' : 'Medir velocidad'}
            </button>
          </div>
        </Seccion>
          </>
        )}

        {ver('acerca', 'version actualizar novedades reportar fallo error problema ayuda') && (
          <>
        <Seccion titulo="Versión">
          <FilaVersion onNovedades={onNovedades} />
          {onGuia && (
            <div className="op-fila">
              <span className="op-icono"><Icon name="gift" size={16} /></span>
              <div className="op-fila-texto">
                <strong>Guía de inicio</strong>
                <span>Los pasos para empezar: agente, herramientas de video, tu marca y tu primer video.</span>
              </div>
              <div className="op-fila-lado">
                <button className="btn small ghost" onClick={onGuia}>Ver la guía</button>
              </div>
            </div>
          )}
          <div className="op-fila">
            <span className="op-icono"><Icon name="alerta" size={16} /></span>
            <div className="op-fila-texto">
              <strong>Reportar un fallo</strong>
              <span>Arma un informe con los últimos fallos, sin tus rutas ni tus llaves, para que lo copies o lo guardes.</span>
            </div>
            <div className="op-fila-lado">
              <button className="btn small" onClick={() => setReportando(true)}>Reportar</button>
            </div>
          </div>
          {reportando && <ReportarFallo onCerrar={() => setReportando(false)} />}
        </Seccion>
          </>
        )}

        {ver('equipo', 'espacio disco ocupa carpeta') && (
          <>
        <Seccion titulo="Espacio en disco">
          <div className="op-fila">
            <span className="op-icono"><Icon name="folder" size={16} /></span>
            <div className="op-fila-texto">
              <strong>{sistema?.disco ? `${gb(sistema.disco.libre)} libres de ${gb(sistema.disco.total)}` : 'Midiendo…'}</strong>
              <span>
                {sistema
                  ? `Obsicut ocupa ${gb(uso)}: proyectos ${gb(sistema.uso.proyectos)}, creaciones ${gb(sistema.uso.creaciones)}, agentes ${gb(sistema.uso.agentes)}. Tus videos originales no se copian.`
                  : ' '}
              </span>
            </div>
            <div className="op-fila-lado">
              <button className="btn small" onClick={() => void window.recorte.sistemaAbrirDatos()}>
                Abrir carpeta
              </button>
            </div>
          </div>
          <FilasEspacio onAviso={onAviso} />
        </Seccion>
          </>
        )}

        {ver('equipo', 'herramientas ffmpeg python node hyperframes instalar') && (
          <>
        <Seccion
          titulo="Herramientas de video"
          extra={
            sistema?.herramientas.some((h) => h.estado === 'falta' && (h.instalable || h.descargable)) ? (
              <button className="btn small primary" onClick={() => void instalarTodo()} disabled={todo || instalando !== null}>
                <Icon name="download" size={14} /> {todo ? 'Instalando…' : 'Instalar todo lo que falta'}
              </button>
            ) : undefined
          }
          nota="Se bajan de su página oficial a la carpeta de Obsicut y se comprueban antes de usarlas. No se instala nada en Windows ni se tocan las que ya tengas."
        >
          {sistema ? (
            sistema.herramientas.map((h) => (
              <FilaHerramienta
                key={h.id}
                h={h}
                instalando={instalando === h.id}
                progreso={progresoH[h.id]}
                onInstalar={() => void instalar(h.id)}
              />
            ))
          ) : (
            <div className="op-fila"><span className="tl-dim">Revisando…</span></div>
          )}
        </Seccion>
          </>
        )}

        {ver('equipo', 'blender 3d personajes escenarios modelos agentes permitir') && (
          <SeccionBlender permitido={prefs?.blender === true} onPermitir={(v) => void prefsCambio({ blender: v })} />
        )}

        {ver('agentes', 'api propia llave avanzado') && (
          <>
        <ApiPropia agentes={agentes} onAviso={onAviso} />
          </>
        )}
      </div>
    </div>
  )
}

/** Si los agentes pueden crear en 3D con el Blender de este equipo. Lo decide el usuario: corren scripts. */
function SeccionBlender({ permitido, onPermitir }: { permitido: boolean; onPermitir: (v: boolean) => void }) {
  const [blender, setBlender] = useState<{ version: string } | null | undefined>(undefined)
  useEffect(() => {
    void window.recorte.modelos3dEstado().then((e) => setBlender(e.blender)).catch(() => setBlender(null))
  }, [])
  return (
    <Seccion id="op-blender" titulo="Blender (opcional)" nota="Tus agentes ya crean en 3D sin él. Enciéndelo si trabajas con Blender o quieres que lo usen; corre por detrás, sin abrir su ventana.">
      <div className="op-fila">
        <span className="op-icono"><Icon name="cubo" size={17} /></span>
        <div className="op-fila-texto">
          <strong>Dejar que los agentes usen Blender</strong>
          <span>
            Crean personajes con animaciones, escenarios y objetos. Para hacerlo corren sus propios scripts en tu equipo, con tus mismos permisos: enciéndelo
            solo si confías en los agentes que conectas.
          </span>
        </div>
        <div className="op-fila-lado">
          <span className="ag-estado">
            <span className={`agente-punto ${blender ? 'ok' : ''}`} />
            {blender === undefined ? 'Buscando…' : blender ? blender.version || 'Instalado' : 'No está'}
          </span>
          <Interruptor etiqueta="Permitir Blender" activo={permitido} onCambiar={onPermitir} />
        </div>
      </div>
    </Seccion>
  )
}

/** El codificador por su nombre para el usuario. */
function nombreCodificador(c: string): string {
  return { h264_amf: 'la tarjeta AMD', h264_nvenc: 'la tarjeta NVIDIA', h264_qsv: 'la gráfica de Intel' }[c] ?? 'el procesador'
}

/**
 * Si este equipo alcanza para los videos del agente: por la memoria, los núcleos y el disco y, si ya se midió, por lo que
 * tardaría un documental (el agente tiene 30 min por comando: más cerca de eso, más riesgo de que se corte).
 */
function veredictoEquipo(s: EstadoSistema | null, m: MedidaRender | null): string {
  if (!s) return 'Videos del agente'
  const gbMem = s.memoria / 1e9
  const problemas: string[] = []
  if (gbMem < 7.5) problemas.push('poca memoria (menos de 8 GB)')
  if (s.hilos < 4) problemas.push('pocos núcleos')
  if (s.disco && s.disco.libre / 1e9 < 15) problemas.push('poco disco libre (menos de 15 GB)')
  if (m && m.minutos_documental > 28) return 'Videos del agente: tu equipo va justo (un video largo puede no terminar)'
  if (problemas.length) return `Videos del agente: ${problemas.join(', ')}`
  if (m && m.minutos_documental > 15) return 'Videos del agente: tu equipo alcanza, aunque tarda'
  if (m) return 'Videos del agente: tu equipo va bien'
  return gbMem >= 15 && s.hilos >= 8 ? 'Videos del agente: tu equipo debería ir bien' : 'Videos del agente'
}

type IdSeccion = 'general' | 'agentes' | 'voz' | 'flow' | 'aprende' | 'conexiones' | 'equipo' | 'acerca'

/** Las secciones de Ajustes, como en los ajustes de Claude: cada una en su página, con su menú a la izquierda. */
const SECCIONES: { id: IdSeccion; nombre: string; icono: IconName; nota: string }[] = [
  { id: 'general', nombre: 'General', icono: 'settings', nota: 'El tamaño de la interfaz, dónde se guardan tus videos y los avisos.' },
  { id: 'agentes', nombre: 'Agentes', icono: 'sparkles', nota: 'Quién edita y crea contigo, con qué cuenta paga y cuánto le queda.' },
  { id: 'voz', nombre: 'Voz', icono: 'music', nota: 'La voz que narra tus videos.' },
  { id: 'flow', nombre: 'Imágenes y clips', icono: 'image', nota: 'Google Flow y ChatGPT para generar lo que falte en un video.' },
  { id: 'aprende', nombre: 'Aprendizaje', icono: 'key', nota: 'Lo que el agente sabe de ti y las formas de trabajar que usa.' },
  { id: 'conexiones', nombre: 'Conexiones', icono: 'paperclip', nota: 'Usar Obsicut desde Claude Code, Codex u otro agente (MCP).' },
  { id: 'equipo', nombre: 'Equipo y herramientas', icono: 'sliders', nota: 'Tu equipo, las herramientas de video y el espacio en disco.' },
  { id: 'acerca', nombre: 'Acerca de', icono: 'gift', nota: 'La versión de Obsicut y sus novedades.' }
]

/** Si lo buscado está en esas palabras: todas las palabras, sin tildes ni mayúsculas. */
function coincide(busca: string, palabras: string): boolean {
  const limpio = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const donde = limpio(palabras)
  return limpio(busca).split(/\s+/).filter(Boolean).every((w) => donde.includes(w))
}
