import { useEffect, useState } from 'react'
import type { EstadoUso } from '../../../shared/api'
import type { Creacion } from '../../../shared/creacion'
import type { Project } from '../../../shared/types'
import { Icon, type IconName } from '../Icons'

/**
 * La barra de la izquierda, la misma en toda la app: empezar una conversación nueva, editar un video a mano y,
 * debajo, cada conversación (cada creación) por fecha con cómo va, y los proyectos que editas a mano. Abajo, cuánto le
 * queda al agente y a la voz, y Ajustes. En el editor sale angosta (solo los íconos) para dejarle sitio al monitor.
 */

const DIA = 86_400_000

function grupoDe(fecha: number, ahora = Date.now()): string {
  const hoy = new Date(ahora)
  hoy.setHours(0, 0, 0, 0)
  const t = hoy.getTime()
  if (fecha >= t) return 'Hoy'
  if (fecha >= t - DIA) return 'Ayer'
  if (fecha >= t - 6 * DIA) return 'Esta semana'
  if (fecha >= t - 29 * DIA) return 'Este mes'
  return 'Antes'
}

/** Cuándo se restablece, como lo dice la app de Claude: «3:20 p. m.» hoy, «mañana 10:00», «vie 1:00». */
function reinicio(ms: number): string {
  const d = new Date(ms)
  const hoy = new Date()
  const hora = d.toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' })
  if (d.toDateString() === hoy.toDateString()) return `se restablece a las ${hora}`
  const manana = new Date(hoy)
  manana.setDate(hoy.getDate() + 1)
  if (d.toDateString() === manana.toDateString()) return `se restablece mañana ${hora}`
  return `se restablece el ${d.toLocaleDateString('es', { weekday: 'short' })} ${hora}`
}

/** Cómo va una conversación, en pocas palabras. */
export function estadoDeCreacion(c: Creacion, trabajando: boolean): string {
  if (trabajando) return c.fase === 'video' ? 'Haciendo el video…' : 'El agente está pensando…'
  if (c.agente?.pausa) return 'En pausa: se acabó el plan'
  if (c.fase === 'listo' || c.salida) return `Video listo${c.version > 1 ? ` · versión ${c.version}` : ''}`
  if (c.agente?.plan) return 'Esperando tu respuesta'
  if (c.guion) return 'Guion listo'
  return 'Empezando'
}

export function BarraChats({
  creaciones,
  proyectos,
  enCurso,
  activa,
  proyectoAbierto,
  importando,
  onNueva,
  onEditarAMano,
  onAbrirCreacion,
  onAbrirProyecto,
  onBorrar,
  onAjustes,
  agenteActivo,
  viendoVideos,
  onMisVideos,
  viendoEstilos,
  onEstilos,
  nombreProyecto,
  viendoEditor,
  onEditor,
  viendoMarca,
  onMarca,
  angosta,
  onAngosta,
  viendoAjustes
}: {
  creaciones: Creacion[]
  proyectos: Project[]
  /** Las creaciones en las que el agente está trabajando ahora (id → desde cuándo). */
  enCurso: Record<string, number | undefined>
  activa?: string
  proyectoAbierto?: string
  importando: boolean
  onNueva: () => void
  onEditarAMano: () => void
  onAbrirCreacion: (id: string) => void
  onAbrirProyecto: (id: string) => void
  onBorrar: (tipo: 'proyecto' | 'creacion', id: string) => Promise<void>
  onAjustes: () => void
  /** El agente con el que trabajas: su uso es el que se ve abajo. */
  agenteActivo?: string
  /** Si se está viendo «Mis videos». */
  viendoVideos?: boolean
  onMisVideos: () => void
  /** Si se está viendo la sección «Estilos». */
  viendoEstilos?: boolean
  onEstilos?: () => void
  /** El proyecto abierto en el editor, para volver a él desde cualquier vista. */
  nombreProyecto?: string
  viendoEditor?: boolean
  onEditor?: () => void
  /** La marca del proyecto abierto (colores, letra y logo). */
  viendoMarca?: boolean
  onMarca?: () => void
  /** Solo los íconos (en el editor); con `onAngosta` se abre o se cierra. */
  angosta?: boolean
  onAngosta?: () => void
  viendoAjustes?: boolean
}) {
  const [borrando, setBorrando] = useState<{ tipo: 'proyecto' | 'creacion'; id: string; nombre: string; ids?: string[] } | null>(null)
  const [enCursoBorrar, setEnCursoBorrar] = useState(false)
  const [uso, setUso] = useState<EstadoUso | null>(null)

  useEffect(() => {
    let vivo = true
    const leer = () => void window.recorte.usoEstado?.().then((u) => vivo && setUso(u)).catch(() => {})
    leer()
    // Cambia mientras el agente trabaja (y Recorte lee Claude al abrirse): se vuelve a mirar cada 30 s.
    const reloj = setInterval(leer, 30_000)
    return () => {
      vivo = false
      clearInterval(reloj)
    }
  }, [])

  // Las conversaciones, de la más reciente a la más vieja, en grupos por fecha.
  // Cada conversación, una vez: la creación con la que empezó y las de «Otro video así» (del primer video al último).
  const porHilo = new Map<string, Creacion[]>()
  for (const c of creaciones) {
    const h = c.hilo ?? c.id
    porHilo.set(h, [...(porHilo.get(h) ?? []), c])
  }
  const conversaciones = [...porHilo.entries()]
    .map(([hilo, videos]) => {
      const lista = videos.sort((a, b) => a.createdAt - b.createdAt)
      return { hilo, primera: lista[0], ultima: lista[lista.length - 1], videos: lista, fecha: Math.max(...lista.map((v) => v.updatedAt)) }
    })
    .sort((a, b) => b.fecha - a.fecha)
  type Conversacion = (typeof conversaciones)[number]
  const grupos: { nombre: string; lista: Conversacion[] }[] = []
  for (const c of conversaciones) {
    const g = grupoDe(c.fecha)
    const ultimo = grupos[grupos.length - 1]
    if (ultimo?.nombre === g) ultimo.lista.push(c)
    else grupos.push({ nombre: g, lista: [c] })
  }
  // Los proyectos que salieron de una conversación ya están en ella: aquí, solo los que editas a mano.
  const deChats = new Set(creaciones.map((c) => c.proyectoEditor).filter(Boolean))
  const aMano = [...proyectos].filter((p) => !deChats.has(p.id)).sort((a, b) => b.updatedAt - a.updatedAt)

  // Lo que más importa del uso: el agente con el que trabajas (sus ventanas, como en su app) y la voz.
  const agente = uso?.servicios.find((s) => s.id === agenteActivo) ?? uso?.servicios.find((s) => s.ventanas.length && s.id !== 'voz' && s.id !== 'flow')
  const voz = uso?.servicios.find((s) => s.id === 'voz')

  // Lo que se ve siempre, ancha o angosta: el mismo orden y los mismos íconos.
  const acciones: { id: string; nombre: string; titulo?: string; icono: IconName; activa?: boolean; desactivada?: boolean; accion: () => void }[] = [
    ...(onEditor && nombreProyecto
      ? [{ id: 'editor', nombre: 'Editor', titulo: `Volver a editar «${nombreProyecto}»`, icono: 'film' as const, activa: viendoEditor, accion: onEditor }]
      : []),
    {
      id: 'mano',
      nombre: importando ? 'Importando…' : 'Editar un video a mano',
      titulo: 'Elige un video de tu equipo y edítalo tú',
      icono: 'upload',
      desactivada: importando,
      accion: onEditarAMano
    },
    { id: 'videos', nombre: 'Mis videos', icono: 'layers', activa: viendoVideos, accion: onMisVideos },
    ...(onEstilos ? [{ id: 'estilos', nombre: 'Estilos', icono: 'sparkles' as const, activa: viendoEstilos, accion: onEstilos }] : []),
    ...(onMarca
      ? [{ id: 'marca', nombre: 'Marca', titulo: 'Los colores, la letra y el logo de este video', icono: 'palette' as const, activa: viendoMarca, accion: onMarca }]
      : [])
  ]

  if (angosta)
    return (
      <nav className="bc is-angosta" aria-label="Menú">
        <button className="bc-marca bc-marca-boton" onClick={onNueva} title="Inicio" aria-label="Inicio">
          <span className="brand-mark"><Icon name="scissors" size={16} /></span>
        </button>
        <button className="bc-icono bc-icono-nueva" onClick={onNueva} title="Nueva conversación" aria-label="Nueva conversación">
          <Icon name="plus" size={17} />
        </button>
        {acciones.map((a) => (
          <button
            key={a.id}
            className={`bc-icono ${a.activa ? 'is-activa' : ''}`}
            onClick={a.accion}
            disabled={a.desactivada}
            title={a.titulo ?? a.nombre}
            aria-label={a.nombre}
            aria-current={a.activa ? 'page' : undefined}
          >
            <Icon name={a.icono} size={17} />
          </button>
        ))}
        <span className="bc-hueco" />
        <button className={`bc-icono ${viendoAjustes ? 'is-activa' : ''}`} onClick={onAjustes} title="Ajustes" aria-label="Ajustes">
          <Icon name="settings" size={17} />
        </button>
        {onAngosta && (
          <button className="bc-icono bc-abrir" onClick={onAngosta} title="Mostrar tus conversaciones y videos" aria-label="Abrir la barra">
            <Icon name="chevron" size={15} />
          </button>
        )}
      </nav>
    )

  return (
    <nav className="bc" aria-label="Conversaciones">
      {borrando && (
        <div className="confirmar-fondo" onClick={() => !enCursoBorrar && setBorrando(null)}>
          <div className="confirmar" onClick={(ev) => ev.stopPropagation()} role="dialog" aria-modal="true">
            <h3>¿Borrar «{borrando.nombre}»?</h3>
            <p>
              {borrando.tipo === 'proyecto'
                ? 'Se va a la Papelera con su timeline, transcripción y proxys. Tu video original y lo que ya exportaste a tu carpeta no se tocan.'
                : `Se va a la Papelera con la conversación${borrando.ids && borrando.ids.length > 1 ? ` y sus ${borrando.ids.length} videos` : ''}: guion, voz y versiones. Las copias que ya están en tu carpeta de videos no se tocan.`}
            </p>
            <div className="confirmar-botones">
              <button className="btn small ghost" onClick={() => setBorrando(null)} disabled={enCursoBorrar}>
                Cancelar
              </button>
              <button
                className="btn small peligro"
                disabled={enCursoBorrar}
                onClick={async () => {
                  setEnCursoBorrar(true)
                  try {
                    // Una conversación con varios videos: se van todos.
                    for (const id of borrando.ids ?? [borrando.id]) await onBorrar(borrando.tipo, id)
                    setBorrando(null)
                  } finally {
                    setEnCursoBorrar(false)
                  }
                }}
              >
                <Icon name="trash" size={14} /> {enCursoBorrar ? 'Borrando…' : 'Borrar'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="bc-marca">
        <span className="brand-mark"><Icon name="scissors" size={16} /></span>
        <span className="brand-name">recorte</span>
        {onAngosta && (
          <button className="bc-cerrar" onClick={onAngosta} title="Dejar solo los íconos: más sitio para editar" aria-label="Achicar la barra">
            <Icon name="chevron" size={15} />
          </button>
        )}
      </div>

      <button className="bc-nueva" onClick={onNueva}>
        <Icon name="plus" size={16} /> Nueva conversación
      </button>
      {acciones.map((a) => (
        <button
          key={a.id}
          className={`bc-accion ${a.activa ? 'is-activa' : ''}`}
          onClick={a.accion}
          disabled={a.desactivada}
          title={a.titulo}
          aria-current={a.activa ? 'page' : undefined}
        >
          <Icon name={a.icono} size={16} /> {a.id === 'editor' ? <span className="bc-accion-texto">Editor · {nombreProyecto}</span> : a.nombre}
        </button>
      ))}

      <div className="bc-lista">
        {grupos.map((g) => (
          <div key={g.nombre} className="bc-grupo">
            <span className="bc-grupo-nombre">{g.nombre}</span>
            {g.lista.map((conv) => {
              const nombre = conv.primera.guion?.titulo ?? conv.primera.nombre
              const trabajando = conv.videos.some((v) => enCurso[v.id])
              const n = conv.videos.length
              return (
                <div key={conv.hilo} className={`bc-item ${activa === conv.hilo ? 'is-activa' : ''}`}>
                  <button className="bc-item-abrir" onClick={() => onAbrirCreacion(conv.ultima.id)} title={conv.primera.peticion}>
                    <span className="bc-item-nombre">{nombre}</span>
                    <span className={`bc-item-estado ${trabajando ? 'is-trabajando' : ''}`}>
                      {trabajando && <span className="bc-latido" aria-hidden />}
                      {n > 1 ? `${n} videos · ` : ''}
                      {estadoDeCreacion(conv.ultima, trabajando)}
                    </span>
                  </button>
                  <button
                    className="bc-item-borrar"
                    aria-label={`Borrar ${nombre}`}
                    title="Borrar"
                    onClick={() => setBorrando({ tipo: 'creacion', id: conv.hilo, nombre, ids: conv.videos.map((v) => v.id) })}
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </div>
              )
            })}
          </div>
        ))}

        {aMano.length > 0 && (
          <div className="bc-grupo">
            <span className="bc-grupo-nombre">Editados a mano</span>
            {aMano.map((p) => (
              <div key={p.id} className={`bc-item ${proyectoAbierto === p.id ? 'is-activa' : ''}`}>
                <button className="bc-item-abrir" onClick={() => onAbrirProyecto(p.id)} title={p.source.path}>
                  <span className="bc-item-nombre">{p.name}</span>
                  <span className="bc-item-estado">
                    <Icon name="film" size={11} /> {p.timeline ? `${p.timeline.clips.length} ${p.timeline.clips.length === 1 ? 'clip' : 'clips'}` : 'Proyecto'}
                  </span>
                </button>
                <button className="bc-item-borrar" aria-label={`Borrar ${p.name}`} title="Borrar" onClick={() => setBorrando({ tipo: 'proyecto', id: p.id, nombre: p.name })}>
                  <Icon name="trash" size={13} />
                </button>
              </div>
            ))}
          </div>
        )}

        {!creaciones.length && !aMano.length && <p className="bc-vacio">Tus conversaciones aparecen aquí.</p>}
      </div>

      {(agente || voz) && (
        // Una sola línea: el agente con sus dos límites en chiquito y la voz como un punto. El detalle (la cuenta, cuándo
        // se restablece cada uno) al pasar el ratón, y todo en Ajustes al tocarlo.
        <button
          className="bc-uso"
          onClick={onAjustes}
          title={[
            agente &&
              `${agente.nombre}${agente.cuenta ? ` (${agente.cuenta})` : ''}: ${
                agente.ventanas.length
                  ? agente.ventanas.map((v) => `${v.nombre} ${Math.round(v.usado * 100)} %${v.renueva ? `, ${reinicio(v.renueva)}` : ''}`).join(' · ')
                  : agente.agotadoHasta
                    ? `sin plan, ${reinicio(agente.agotadoHasta)}`
                    : (agente.nota ?? 'leyendo su uso')
              }`,
            voz && `Voz de Google hoy: ${voz.agotadoHasta ? `agotada, ${reinicio(voz.agotadoHasta)}` : 'disponible'}`,
            'Toca para ver todo en Ajustes'
          ]
            .filter(Boolean)
            .join('\n')}
        >
          {agente && <b className="bc-uso-nombre">{agente.nombre.replace(/ Code$/, '').replace(/^ChatGPT · /, '')}</b>}
          {agente?.ventanas.length ? (
            agente.ventanas.slice(0, 2).map((v) => (
              <span key={v.nombre} className="bc-uso-mini">
                <span>{v.nombre === '5 horas' ? '5 h' : v.nombre === 'semana' ? 'Sem' : v.nombre}</span>
                <span className="bc-uso-barra">
                  <i className={v.usado >= 0.9 ? 'is-alto' : ''} style={{ width: `${Math.round(v.usado * 100)}%` }} />
                </span>
                <b className={v.usado >= 0.9 ? 'is-alto' : ''}>{Math.round(v.usado * 100)}%</b>
              </span>
            ))
          ) : agente ? (
            <span className="bc-uso-mini">{agente.agotadoHasta ? 'sin plan' : '…'}</span>
          ) : null}
          {voz && <span className={`bc-uso-voz-punto ${voz.agotadoHasta ? 'is-agotada' : ''}`} aria-label={voz.agotadoHasta ? 'Voz agotada hoy' : 'Voz disponible'} />}
        </button>
      )}

      <button className={`bc-accion ${viendoAjustes ? 'is-activa' : ''}`} onClick={onAjustes}>
        <Icon name="settings" size={16} /> Ajustes
      </button>
    </nav>
  )
}

/** La pantalla con la barra de conversaciones a la izquierda y lo de cada vista a la derecha. */
export function Escritorio({ barra, children }: { barra: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="escritorio">
      {barra}
      <div className="escritorio-cuerpo">{children}</div>
    </div>
  )
}
