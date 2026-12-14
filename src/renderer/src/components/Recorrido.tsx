import { useEffect, useRef, useState } from 'react'
import type { EstadoSistema, Herramienta } from '../../../shared/api'
import type { Agentes } from '../hooks/agentes'
import { Icon } from '../Icons'
import { ListaAgentes } from './ListaAgentes'
import { MarcaObsicut } from './Marca'

/**
 * El recorrido de bienvenida de quien abre Obsicut por primera vez: en pantalla completa, en tres pasos y sin salir de
 * aquí: baja las herramientas de video (lo mismo que «Instalar todo lo que falta» de Ajustes) y conecta el asistente de IA.
 * Cada paso espera a que lo suyo esté listo, pero se puede omitir (la app no funciona bien sin ellos, y se dice).
 * Quien ya usaba la app no lo ve; se puede repetir desde Ajustes.
 */

// Lo que se baja, en este orden (Python antes que sus paquetes, Node antes que HyperFrames).
const ORDEN = ['ffmpeg', 'python', 'paquetes-python', 'node', 'hyperframes']

type Paso = 'bienvenida' | 'herramientas' | 'asistente' | 'listo'
const PASOS: { id: Paso; etiqueta: string }[] = [
  { id: 'bienvenida', etiqueta: 'Bienvenida' },
  { id: 'herramientas', etiqueta: 'Herramientas' },
  { id: 'asistente', etiqueta: 'Asistente' },
  { id: 'listo', etiqueta: 'Listo' }
]

export function Recorrido({ agentes, onCerrar }: { agentes: Agentes; onCerrar: () => void }) {
  const [paso, setPaso] = useState<Paso>('bienvenida')
  const [sistema, setSistema] = useState<EstadoSistema | null>(null)
  const [progreso, setProgreso] = useState<Record<string, { pct: number; texto: string }>>({})
  const [instalando, setInstalando] = useState(false)
  const [actual, setActual] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const vivo = useRef(true)

  useEffect(() => {
    vivo.current = true
    return () => {
      vivo.current = false
    }
  }, [])
  useEffect(() => window.recorte.onHerramienta((p) => setProgreso((x) => ({ ...x, [p.id]: { pct: p.pct, texto: p.texto } }))), [])
  useEffect(() => {
    void window.recorte.sistemaEstado().then(setSistema).catch(() => {})
  }, [])

  // En pantalla van en el mismo orden en que se instalan (HyperFrames necesita Node.js, así que va después).
  const lugar = (id: string): number => (ORDEN.includes(id) ? ORDEN.indexOf(id) : ORDEN.length)
  const herramientas = (sistema?.herramientas.filter((h) => h.estado !== 'opcional') ?? []).slice().sort((x, y) => lugar(x.id) - lugar(y.id))
  const faltan = herramientas.filter((h) => h.estado === 'falta')
  const hayQueInstalar = faltan.some((h) => h.instalable || h.descargable)
  const herramientasListas = sistema !== null && faltan.length === 0

  async function instalarTodo() {
    setInstalando(true)
    setError(null)
    try {
      for (const id of ORDEN) {
        const h = (await window.recorte.sistemaEstado()).herramientas.find((x) => x.id === id)
        if (!h || h.estado !== 'falta' || !(h.instalable || h.descargable)) continue
        setActual(id)
        const r = await window.recorte.sistemaInstalar(id)
        if (vivo.current) setSistema(await window.recorte.sistemaEstado())
        if (!r.ok) {
          if (vivo.current) setError(`No pude con ${h.nombre}: ${r.error ?? 'sin detalle'}`)
          return
        }
      }
    } finally {
      if (vivo.current) {
        setActual(null)
        setInstalando(false)
        setSistema(await window.recorte.sistemaEstado())
      }
    }
  }

  const indice = PASOS.findIndex((p) => p.id === paso)
  const siguiente = () => setPaso(PASOS[Math.min(indice + 1, PASOS.length - 1)].id)
  const atras = () => setPaso(PASOS[Math.max(indice - 1, 0)].id)
  const ocupadoAgente = agentes.ocupado !== null

  // El foco entra al diálogo al abrirlo y en cada paso, y Tab no sale de él (el inicio de atrás sigue montado).
  const fondo = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const f = fondo.current
    if (!f) return
    const boton = f.querySelector<HTMLElement>('.rec-pie-der .btn.primary:not(:disabled)') ?? f.querySelector<HTMLElement>('.rec-pie-der .btn:not(:disabled)')
    ;(boton ?? f).focus({ preventScroll: true })
  }, [paso])
  function contenerTab(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'Tab') return
    const dentro = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'))
    if (!dentro.length) return
    const primero = dentro[0], ultimo = dentro[dentro.length - 1]
    if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus() }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus() }
    else if (!e.currentTarget.contains(document.activeElement)) { e.preventDefault(); primero.focus() }
  }

  return (
    <div ref={fondo} tabIndex={-1} onKeyDown={contenerTab} className="rec-fondo" role="dialog" aria-modal="true" aria-labelledby="rec-titulo">
      <div className="rec-rejilla" aria-hidden="true" />
      <div className="rec-marco">
        <header className="rec-cabeza">
          <div className="rec-marca">
            <MarcaObsicut tam={30} />
            <span className="brand-name">Obsicut</span>
          </div>
          <ol className="rec-pasos" aria-label="Pasos">
            {/* La bienvenida es la entrada, no un paso: la lista empieza en las herramientas. */}
            {PASOS.slice(1).map((p, j) => {
              const i = j + 1
              return (
                <li key={p.id} className={i === indice ? 'is-actual' : i < indice ? 'is-hecho' : ''} aria-current={i === indice ? 'step' : undefined}>
                  <span className="rec-num">{i < indice ? <Icon name="check" size={11} /> : String(j + 1).padStart(2, '0')}</span>
                  <span className="rec-etq">{p.etiqueta}</span>
                </li>
              )
            })}
          </ol>
        </header>

        <main className="rec-cuerpo" key={paso}>
          {paso === 'bienvenida' && (
            <>
              <p className="rec-sobre">Obsicut</p>
              <h1 id="rec-titulo">Edición de video con agentes</h1>
              <p className="rec-texto">
                Antes de empezar, dejamos Obsicut listo en tu computadora. Son dos cosas y tardan unos minutos: bajar las herramientas de video y conectar el
                asistente de IA que editará contigo.
              </p>
              <ul className="rec-lista">
                <li>
                  <Icon name="download" size={16} />
                  <span>
                    <strong>Herramientas de video</strong>
                    <small>FFmpeg, Python, Node.js y HyperFrames. Se guardan en la carpeta de Obsicut, sin tocar tu sistema. Si ya tienes Python, solo se le añaden los paquetes que faltan.</small>
                  </span>
                </li>
                <li>
                  <Icon name="sparkles" size={16} />
                  <span>
                    <strong>Tu asistente</strong>
                    <small>Claude, ChatGPT, Gemini u otro, con tu propia cuenta o con una clave de API.</small>
                  </span>
                </li>
              </ul>
            </>
          )}

          {paso === 'herramientas' && (
            <>
              <p className="rec-sobre">Paso 1 de 2</p>
              <h1 id="rec-titulo">Herramientas de video</h1>
              <p className="rec-texto">Sin ellas no se puede cortar, mezclar ni exportar. Se bajan de su página oficial y se comprueban antes de usarlas.</p>
              <ul className="rec-herr">
                {sistema === null && <li className="rec-vacio">Mirando tu equipo…</li>}
                {herramientas.map((h: Herramienta) => {
                  const p = progreso[h.id]
                  const enCurso = instalando && actual === h.id
                  return (
                    <li key={h.id} className={h.estado === 'ok' ? 'is-ok' : enCurso ? 'is-curso' : ''}>
                      <span className="rec-estado" aria-hidden="true">
                        {h.estado === 'ok' ? <Icon name="check" size={13} /> : enCurso ? <span className="rec-girando" /> : <span className="rec-punto" />}
                      </span>
                      <span className="rec-herr-texto">
                        <strong>{h.nombre}</strong>
                        <small>{enCurso && p ? `${p.texto} · ${Math.round(p.pct * 100)} %` : h.estado === 'ok' ? (h.version ? `Listo · ${h.version}` : 'Listo') : (h.detalle ?? h.descripcion)}</small>
                        {enCurso && p && (
                          <span className="rec-barra" role="progressbar" aria-valuenow={Math.round(p.pct * 100)} aria-valuemin={0} aria-valuemax={100}>
                            <span style={{ width: `${Math.max(3, Math.min(100, p.pct * 100))}%` }} />
                          </span>
                        )}
                      </span>
                    </li>
                  )
                })}
              </ul>
              {error && <p className="rec-error" role="alert">{error}</p>}
            </>
          )}

          {paso === 'asistente' && (
            <>
              <p className="rec-sobre">Paso 2 de 2</p>
              <h1 id="rec-titulo">Conecta tu asistente</h1>
              <p className="rec-texto">
                Es quien edita contigo y arma los videos. Elige uno: se instala y se conecta aquí mismo, sin comandos. Puedes cambiarlo o añadir otros después en Ajustes.
              </p>
              <div className="rec-agentes">
                <ListaAgentes agentes={agentes} compacta />
              </div>
            </>
          )}

          {paso === 'listo' && (
            <>
              <p className="rec-sobre">{herramientasListas && agentes.listo ? 'Todo en orden' : 'Casi listo'}</p>
              <h1 id="rec-titulo">{herramientasListas && agentes.listo ? 'Obsicut está listo' : 'Obsicut casi está listo'}</h1>
              <ul className="rec-resumen">
                <li className={herramientasListas ? 'is-ok' : 'is-pend'}>
                  <Icon name={herramientasListas ? 'check' : 'alerta'} size={15} />
                  <span>{herramientasListas ? 'Herramientas de video instaladas' : 'Faltan herramientas de video: instálalas en Ajustes para exportar'}</span>
                </li>
                <li className={agentes.listo ? 'is-ok' : 'is-pend'}>
                  <Icon name={agentes.listo ? 'check' : 'alerta'} size={15} />
                  <span>{agentes.listo ? `Asistente conectado${agentes.activo ? `: ${agentes.activo.nombre}` : ''}` : 'Falta conectar un asistente: se hace en Ajustes'}</span>
                </li>
              </ul>
              <p className="rec-texto">En Inicio cuéntale qué video quieres, con tus fotos y clips o solo con una idea, y elige un estilo.</p>
            </>
          )}
        </main>

        <footer className="rec-pie">
          <div className="rec-pie-izq">
            {indice > 0 && paso !== 'listo' && (
              <button className="btn ghost" onClick={atras} disabled={instalando || ocupadoAgente}>
                Atrás
              </button>
            )}
          </div>
          <div className="rec-pie-der">
            {paso === 'bienvenida' && (
              <button className="btn primary rec-grande" onClick={siguiente}>
                Empezar
              </button>
            )}
            {paso === 'herramientas' && (
              <>
                {!herramientasListas && (
                  <button className="btn ghost" onClick={siguiente} disabled={instalando} title="Sin las herramientas no se podrá exportar">
                    Omitir por ahora
                  </button>
                )}
                {herramientasListas ? (
                  <button className="btn primary rec-grande" onClick={siguiente}>
                    Continuar
                  </button>
                ) : (
                  <button className="btn primary rec-grande" onClick={() => void instalarTodo()} disabled={instalando || sistema === null || !hayQueInstalar}>
                    <Icon name="download" size={15} /> {instalando ? 'Instalando…' : error ? 'Reintentar' : 'Instalar todo'}
                  </button>
                )}
              </>
            )}
            {paso === 'asistente' && (
              <>
                {!agentes.listo && (
                  <button className="btn ghost" onClick={siguiente} disabled={ocupadoAgente} title="Sin un asistente no se pueden crear videos con IA">
                    Omitir por ahora
                  </button>
                )}
                <button className="btn primary rec-grande" onClick={siguiente} disabled={!agentes.listo || ocupadoAgente}>
                  Continuar
                </button>
              </>
            )}
            {paso === 'listo' && (
              <button className="btn primary rec-grande" onClick={onCerrar}>
                Crear mi primer video
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  )
}
