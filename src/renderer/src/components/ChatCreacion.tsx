import { resolverAjusteLocal } from '../../../shared/edicionlocal'
import { AVISO_DESFASE, respuestaDesfasada } from '../../../shared/revision'
import { useEffect, useRef, useState } from 'react'
import { aplicarOperaciones, type MensajeChat } from '../../../shared/chat'
import { estiloDelProyecto } from '../../../shared/timeline/subtitulosEstilo'
import { duracionesDeMedios } from '../../../shared/timeline'
import type { AjustesCreacion, Creacion, MensajeCreacion } from '../../../shared/creacion'
import { detalleTiempos, textoGasto } from '../../../shared/equipo'
import { clipsDelPlan, type PlanAgente } from '../../../shared/modoagente'
import { COSTO_CLIP } from '../../../shared/creacion'
import { MODELO_CHATGPT, MODELO_MUSE_IMAGEN, MODELO_MUSE_VIDEO, modeloImagenBase, modelosVideoVigentes, ponerModelosImagen } from '../../../shared/flow'
import type { Project } from '../../../shared/types'
import type { Agentes } from '../hooks/agentes'
import { Icon } from '../Icons'
import { CajaCrear } from './CajaCrear'
import { describirDonde } from '../donde'
import type { PuenteEditor } from './ChatAgente'
import { LogoAgente } from './Logos'
import { mediaUrl } from '../media'

/**
 * El chat de una creación con el agente, a la derecha del editor. Es una conversación:
 * con «Pregúntame antes» el agente propone ideas y pregunta hasta que el plan está listo
 * y tú dices «Hazlo»; mientras trabaja se ven sus pasos marcándose y lo último que hizo,
 * y se le puede parar. Con el video hecho, cada mensaje puede ser un cambio rápido sobre
 * la timeline (sin rehacer el video ni gastar en render) o un encargo para que el agente
 * lo rehaga. La caja de abajo es la de crear: voz, imágenes, clips, agente y material.
 */

export interface ProgresoCreacion {
  pct: number
  texto?: string
  registro?: string[]
  paso?: number
  pasos?: string[]
}

function PasosPlan({ pasos, actual }: { pasos: string[]; actual: number }) {
  return (
    <ol className="cr-pasos">
      {pasos.map((p, i) => {
        const n = i + 1
        const estado = n < actual ? 'is-hecho' : n === actual ? 'is-actual' : ''
        return (
          <li key={i} className={estado}>
            <span className="chat-paso-marca">{n < actual ? <Icon name="check" size={11} /> : null}</span>
            <span>{p}</span>
          </li>
        )
      })}
    </ol>
  )
}

const NOMBRE_MEDIO: Record<string, string> = { clip: 'Clip', imagen: 'Imagen', material: 'Tu material', diseno: 'Diseño' }
const seg = (s?: number) => (s === undefined ? '' : `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`)

/** Lo que el agente sugiere activar (conectado pero no elegido), con un botón por cosa. */
function Sugerencias({ plan, creacion, onActivar }: { plan: PlanAgente; creacion: Creacion; onActivar: (que: 'voz' | 'imagenes' | 'clips') => void }) {
  const s = plan.sugiere
  if (!s) return null
  const c = creacion
  const opciones = [
    s.voz && !c.vozElegida ? { que: 'voz' as const, texto: `Narrar con la voz ${s.voz}` } : null,
    s.imagenes && !c.flow?.imagenes ? { que: 'imagenes' as const, texto: 'Activar imágenes generadas' } : null,
    s.clips && !c.flow?.videos
      ? { que: 'clips' as const, texto: `Activar ${s.clips} ${s.clips === 1 ? 'clip' : 'clips'} (Veo 3.1 Lite ≈ ${s.clips * (COSTO_CLIP['Veo 3.1 - Lite'] ?? 10)} créditos)` }
      : null
  ].filter((x): x is { que: 'voz' | 'imagenes' | 'clips'; texto: string } => Boolean(x))
  if (!opciones.length) return null
  return (
    <div className="cr-sugiere">
      <span>
        <Icon name="sparkles" size={12} /> Tienes esto conectado y mejoraría el video{s.porque ? `: ${s.porque}` : '.'}
      </span>
      <div className="cr-sugiere-botones">
        {opciones.map((o) => (
          <button key={o.que} className="chip" onClick={() => onActivar(o.que)}>
            <Icon name="plus" size={11} /> {o.texto}
          </button>
        ))}
      </div>
    </div>
  )
}

function TarjetaPlan({
  plan,
  puedeHacer,
  onHazlo,
  modeloClip,
  duracion,
  sugerencias
}: {
  plan: PlanAgente
  puedeHacer: boolean
  onHazlo: () => void
  /** El modelo de clips elegido en la caja: para decir lo que cuestan. */
  modeloClip?: string
  /** Lo que dura el video: uno largo admite más clips (12 por capítulo). */
  duracion?: number
  sugerencias?: React.ReactNode
}) {
  const escenas = plan.escenas ?? []
  const clips = clipsDelPlan(plan, duracion)
  const porClip = modeloClip ? COSTO_CLIP[modeloClip] : undefined
  return (
    <div className="cr-plan">
      <div className="cr-plan-cabeza">
        <b>Plan</b>
        {plan.herramienta && <span className="tl-dim">con {plan.herramienta}</span>}
      </div>
      {plan.entendi && <p>{plan.entendi}</p>}
      {escenas.length > 0 && (
        <div className="cr-guion">
          <span className="cr-guion-titulo">Guion gráfico · {escenas.length} escenas</span>
          <ol>
            {escenas.map((e, i) => (
              <li key={i} title={e.prompt ? `Prompt: ${e.prompt}` : undefined}>
                <span className="cr-escena-cabeza">
                  <b>{i + 1}</b>
                  {e.desde !== undefined && (
                    <span className="tl-dim">
                      {seg(e.desde)}
                      {e.hasta !== undefined ? `–${seg(e.hasta)}` : ''}
                    </span>
                  )}
                  <span className={`cr-medio is-${e.medio}`}>{NOMBRE_MEDIO[e.medio]}</span>
                </span>
                {e.texto && <span className="cr-escena-texto">«{e.texto}»</span>}
                {e.visual && <span className="cr-escena-visual">{e.visual}</span>}
              </li>
            ))}
          </ol>
          {clips > 0 && (
            <span className="cr-costo">
              <Icon name="film" size={12} /> {clips} {clips === 1 ? 'clip' : 'clips'}
              {modeloClip ? ` con ${modeloClip}` : ''}
              {porClip ? ` ≈ ${clips * porClip} créditos` : ''} · se generan solo al decir «Hazlo»
            </span>
          )}
        </div>
      )}
      {plan.pasos.length > 0 && !escenas.length && (
        <ol>
          {plan.pasos.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ol>
      )}
      {sugerencias}
      {puedeHacer && (
        <button className="btn primary small" onClick={onHazlo}>
          <Icon name="play" size={13} /> Hazlo
        </button>
      )}
    </div>
  )
}

/** «hoy a las 17:01», «mañana a las 09:01» o «el lunes 16 a las 21:01». */
function cuandoEs(ms: number): string {
  const d = new Date(ms)
  const hora = d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })
  const hoy = new Date()
  const manana = new Date(hoy)
  manana.setDate(hoy.getDate() + 1)
  if (d.toDateString() === hoy.toDateString()) return `hoy a las ${hora}`
  if (d.toDateString() === manana.toDateString()) return `mañana a las ${hora}`
  return `el ${d.toLocaleDateString('es', { weekday: 'long', day: 'numeric' })} a las ${hora}`
}

/** Cambio rápido (timeline, sin render) o que el agente lo rehaga. */
type Via = 'rapido' | 'agente' | 'nuevo'

export function ChatCreacion({
  creacion,
  agentes,
  trabajando,
  desde,
  progreso,
  onPedir,
  onHazlo,
  onSeguir,
  onParar,
  onAjustar,
  onAdjuntar,
  onAnotar,
  onConectar,
  editor,
  centro,
  material,
  entrega,
  antes,
  onNuevoVideo
}: {
  creacion: Creacion
  agentes: Agentes
  trabajando: boolean
  /** Cuándo empezó el agente (ms), lo dice el proceso principal: salir y volver no reinicia el reloj. */
  desde?: number
  progreso: ProgresoCreacion | null
  /** Un mensaje para el agente de la creación (la charla del plan o un cambio que rehace el video). */
  onPedir: (texto: string, adjuntos?: string[]) => Promise<boolean>
  onHazlo: () => void
  /** Sigue donde iba tras quedarse sin uso del plan (con el agente que esté elegido). */
  onSeguir: () => void
  onParar: () => void
  onAjustar: (ajustes: AjustesCreacion) => void
  /** Material enviado sin texto: entra a la conversación sin llamar al agente. */
  onAdjuntar: (rutas: string[]) => Promise<boolean>
  /** Deja en la conversación los mensajes de un cambio rápido. */
  onAnotar: (mensajes: Partial<MensajeCreacion>[]) => Promise<void>
  onConectar: () => void
  /** Si el video ya está en el editor: el proyecto y su timeline, para los cambios rápidos. */
  editor?: { proyecto: Project; puente: React.RefObject<PuenteEditor | null> }
  /** La conversación en el centro de la pantalla (sin el editor): más ancha, sin la cabecera del panel. */
  centro?: boolean
  /** Tu material, junto a tu pedido (en la conversación del centro). */
  material?: React.ReactNode
  /** El video entregado, como una tarjeta al final de la conversación. */
  entrega?: React.ReactNode
  /** Los videos anteriores de esta conversación, arriba de todo (como lo ya hablado en un chat). */
  antes?: React.ReactNode
  /** «Otro video así»: un video nuevo en esta conversación, con el mismo estilo (el de ahora queda intacto). */
  onNuevoVideo?: (texto: string, adjuntos: string[]) => Promise<boolean>
}) {
  const c = creacion
  const lista = useRef<HTMLDivElement | null>(null)
  const hayVideo = Boolean(c.agente?.resultado)
  const [via, setVia] = useState<Via>('rapido')
  // El cambio rápido en curso: su pedido (para verlo ya) y cuándo empezó.
  const [rapido, setRapido] = useState<{ texto: string; desde: number } | null>(null)
  const turnoRapido = useRef(0)
  const [segundos, setSegundos] = useState(0)

  const ocupado = trabajando || rapido !== null
  const inicio = rapido?.desde ?? (trabajando ? (desde ?? null) : null)
  useEffect(() => {
    if (inicio === null) return
    const contar = () => setSegundos(Math.max(0, Math.round((Date.now() - inicio) / 1000)))
    contar()
    const reloj = setInterval(contar, 500)
    return () => clearInterval(reloj)
  }, [inicio])
  // Sigue el final solo si ya estabas abajo (o acabas de escribir): si subiste a leer, no te arrastra.
  const abajo = useRef(true)
  useEffect(() => {
    abajo.current = true
  }, [c.id])
  useEffect(() => {
    if (c.mensajes.at(-1)?.rol !== 'usuario' && !rapido && !abajo.current) return
    lista.current?.scrollTo({ top: lista.current.scrollHeight, behavior: 'smooth' })
  }, [c.id, c.mensajes, trabajando, rapido, progreso?.registro?.length])

  // El plan vigente es el último que dejó la charla; «Hazlo» va en ese, mientras no haya video.
  const ultimoConPlan = [...c.mensajes].reverse().find((m) => m.plan)?.id

  async function cambioRapido(texto: string) {
    const ed = editor
    const p0 = ed?.puente.current
    if (!ed || !p0) return
    const mio = ++turnoRapido.current
    setRapido({ texto, desde: Date.now() })
    const historial: MensajeChat[] = c.mensajes.slice(-10).map((m) => ({ id: m.id, rol: m.rol, texto: m.texto, fecha: m.fecha }))
    let respuesta: Partial<MensajeCreacion>
    try {
      // Lo elegido en la caja de esta creación (agente y modelo, voz, Flow) y dónde está el usuario en el editor.
      const ajustes: AjustesCreacion = {
        vozElegida: c.vozElegida ?? null,
        directo: Boolean(c.directo),
        flow: c.flow ?? null,
        tareas: c.tareas?.video ? { video: c.tareas.video } : null
      }
      if (!p0.guardar()) throw new Error('Guarda tus cambios antes de delegar.')
      const r = resolverAjusteLocal(texto, p0.timeline, ed.proyecto.source.fps, p0.elegido) ?? await window.recorte.chatAgente(ed.proyecto.id, p0.timeline, historial, texto, describirDonde(p0.timeline, p0.tiempo, p0.elegido), ajustes)
      if (turnoRapido.current !== mio) return
      if (r.parado) respuesta = { rol: 'agente', texto: 'Lo paraste. Si alcanzó a cambiar algo, lo deshaces con Ctrl+Z.' }
      else if (!r.ok) respuesta = { rol: 'agente', texto: r.error ?? 'El agente no pudo responder.', error: true }
      else if (r.operaciones?.length && respuestaDesfasada(ed.proyecto.id, p0.timeline, ed.puente.current)) {
        respuesta = { rol: 'agente', texto: AVISO_DESFASE, error: true }
      } else {
        const actual = ed.puente.current ?? p0
        const hecho = aplicarOperaciones(actual.timeline, r.operaciones, {
          duracionFuente: ed.proyecto.source.duration,
          transcript: ed.proyecto.transcript,
          medios: duracionesDeMedios(ed.proyecto.medios),
          ...estiloDelProyecto(actual.proyecto ?? ed.proyecto)
        })
        if (hecho.timeline !== actual.timeline && hecho.cambios.length) {
          if (!actual.guardar(hecho.timeline)) throw new Error('No se aplicó la respuesta porque no se pudo guardar la edición.')
          actual.aplicar(hecho.timeline)
        }
        respuesta = {
          rol: 'agente',
          texto: r.mensaje,
          ...(hecho.cambios.length ? { cambios: hecho.cambios } : {}),
          ...(hecho.fallos.length ? { fallos: hecho.fallos } : {}),
          ...(r.propuestas?.length ? { propuestas: r.propuestas } : {})
        }
      }
    } catch (error) {
      if (turnoRapido.current !== mio) return
      respuesta = { rol: 'agente', texto: `No pude hablar con el agente: ${error instanceof Error ? error.message : String(error)}`, error: true }
    }
    await onAnotar([{ rol: 'usuario', texto }, respuesta])
    if (turnoRapido.current === mio) setRapido(null)
  }

  async function activar(que: 'voz' | 'imagenes' | 'clips') {
    const plan = [...c.mensajes].reverse().find((m) => m.plan)?.plan
    if (que === 'voz' && plan?.sugiere?.voz) return onAjustar({ vozElegida: plan.sugiere.voz })
    const [flow, gpt, muse] = await Promise.all([window.recorte.flowEstado().catch(() => null), window.recorte.chatgptEstado().catch(() => null), window.recorte.museEstado().catch(() => null)])
    ponerModelosImagen(flow?.modelosImagen)
    const conFlow = Boolean(flow?.cuentas.length)
    const base = c.flow ?? { imagenes: false, videos: false }
    if (que === 'imagenes') {
      const modeloImagen = base.modeloImagen ?? (conFlow ? modeloImagenBase() : gpt?.conectado ? MODELO_CHATGPT : muse?.conectado ? MODELO_MUSE_IMAGEN : undefined)
      if (!modeloImagen) return
      onAjustar({ flow: { ...base, imagenes: true, modeloImagen } })
    } else if (que === 'clips' && !conFlow && muse?.conectado) {
      onAjustar({ flow: { ...base, videos: true, modeloVideo: MODELO_MUSE_VIDEO } })
    } else if (que === 'clips' && conFlow) {
      const vigentes = modelosVideoVigentes()
      const modeloVideo = base.modeloVideo ?? (vigentes.includes('Veo 3.1 - Lite') ? 'Veo 3.1 - Lite' : vigentes[0])
      onAjustar({ flow: { ...base, videos: true, ...(modeloVideo ? { modeloVideo } : {}) } })
    }
  }

  async function enviar(texto: string, adjuntos: string[] = []): Promise<boolean | { ok: boolean; nota: string }> {
    if (ocupado) return false
    if (hayVideo && via === 'nuevo' && onNuevoVideo) {
      if (!texto) return { ok: false, nota: 'Para otro video así, escribe de qué trata.' }
      const ok = await onNuevoVideo(texto, adjuntos)
      // Si falló, sigue en «Otro video así»: reenviar no cambia el video de ahora.
      if (ok) setVia(editor ? 'rapido' : 'agente')
      return ok
    }
    if (!texto) return onAdjuntar(adjuntos)
    // Con material nuevo hace falta el agente: el cambio rápido de la timeline no lo mira.
    if (hayVideo && editor && via === 'rapido') {
      if (adjuntos.length) return { ok: false, nota: 'Para usar adjuntos, elige «Que lo rehaga el agente». Puede tardar y consumir más. Para un cambio rápido, quita los adjuntos.' }
      void cambioRapido(texto)
    } else return onPedir(texto, adjuntos)
    return true
  }

  function parar() {
    if (rapido && editor) {
      turnoRapido.current += 1
      void window.recorte.pararAgente(editor.proyecto.id)
      const texto = rapido.texto
      setRapido(null)
      void onAnotar([{ rol: 'usuario', texto }, { rol: 'agente', texto: 'Lo paraste. Si alcanzó a cambiar algo, lo deshaces con Ctrl+Z.' }])
      return
    }
    onParar()
  }

  const enPlan = !hayVideo && !c.agente?.plan
  const registro = progreso?.registro ?? []
  // El agente que hace esta creación: el elegido en su caja o, si no, el activo.
  const activo = agentes.lista.find((a) => a.id === c.tareas?.video?.agente) ?? agentes.activo

  return (
    <aside className={`agente-panel chat-creacion ${centro ? 'is-centro' : ''}`}>
      {!centro && (
      <div className="panel-head">
        <button className="agente-actual" onClick={onConectar} title="Cambiar de agente">
          {activo && <LogoAgente id={activo.id} size={26} />}
          <span className="agente-actual-texto">
            <strong>{activo?.nombre ?? 'Tu agente'}</strong>
            <span>{trabajando ? 'Trabajando en tu video' : rapido ? 'Cambiando la timeline' : hayVideo ? 'Pídele cambios o tócalo a mano' : 'Hablemos de tu video'}</span>
          </span>
        </button>
      </div>
      )}

      <div
        className="chat-lista"
        ref={lista}
        onWheel={(e) => {
          if (e.deltaY < 0) abajo.current = false
        }}
        onScroll={(e) => {
          const l = e.currentTarget
          if (l.scrollHeight - l.scrollTop - l.clientHeight < 60) abajo.current = true
        }}
        onPointerDown={(e) => {
          // Arrastrando la barra de desplazamiento también se sube a leer.
          if (e.target === e.currentTarget) abajo.current = false
        }}
      >
        {antes}
        <div className="chat-msg usuario">
          <p>{c.peticion}</p>
          {c.adjuntos.length > 0 && !material && <span className="chat-ref">{c.adjuntos.length} {c.adjuntos.length === 1 ? 'archivo' : 'archivos'}</span>}
        </div>
        {material}
        {c.mensajes.map((m0) => {
          const m = conComprobadoAparte(m0)
          const ultimo = m.id === c.mensajes.at(-1)?.id
          return (
            <div key={m.id} className={`chat-msg ${m.rol} ${m.error ? 'is-error' : ''}`}>
              {m.texto && <TextoMensaje texto={m.texto} />}
              {m.comprobado?.length ? (
                <div className="chat-comprobado">
                  <span className="chat-comprobado-titulo">Lo que comprobé</span>
                  <ul>
                    {m.comprobado.map((x, i) => (
                      <li key={i}>
                        <Icon name="check" size={12} /> {x}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {m.gasto ? (
                <p className="chat-gasto" title="El tiempo cuenta desde que el agente empezó esta versión hasta que Obsicut la entregó. El costo es el que informa tu agente (Claude Code lo da en dólares, a precio de API): con un plan no te lo cobran así, pero sirve para comparar un video con otro.">
                  {textoGasto(m.gasto)}
                  {m.gasto.tiempos && <><br />{detalleTiempos(m.gasto)}</>}
                </p>
              ) : null}
              {m.medios?.length ? (
                <div className="cr-medios">
                  {m.medios.map((r) =>
                    /\.(mp4|mov|webm)$/i.test(r) ? (
                      <video key={r} src={mediaUrl(`c-${c.id}`, r)} controls muted playsInline preload="metadata" />
                    ) : (
                      <a key={r} href={mediaUrl(`c-${c.id}`, r)} target="_blank" rel="noreferrer" title="Ver en grande">
                        <img src={mediaUrl(`c-${c.id}`, r)} alt="" loading="lazy" />
                      </a>
                    )
                  )}
                </div>
              ) : null}
              {m.pasos?.length ? <PasosPlan pasos={m.pasos} actual={m.pasos.length + 1} /> : null}
              {m.plan && (
                <TarjetaPlan
                  plan={m.plan}
                  puedeHacer={m.id === ultimoConPlan && !hayVideo && !ocupado}
                  onHazlo={onHazlo}
                  modeloClip={c.flow?.videos ? c.flow.modeloVideo : undefined}
                  duracion={c.duracion}
                  sugerencias={m.id === ultimoConPlan && !hayVideo ? <Sugerencias plan={m.plan} creacion={c} onActivar={(q) => void activar(q)} /> : undefined}
                />
              )}
              {m.cambios && (
                <ul className="chat-cambios">
                  {m.cambios.map((x, i) => (
                    <li key={i}>
                      <Icon name="check" size={12} /> {x}
                    </li>
                  ))}
                </ul>
              )}
              {m.fallos && (
                <ul className="chat-cambios fallos">
                  {m.fallos.map((x, i) => (
                    <li key={i}>
                      <Icon name="x" size={12} /> {x}
                    </li>
                  ))}
                </ul>
              )}
              {m.aprendido?.map((t) => (
                <span key={t} className="chat-aprendi" title="Lo tendrá en cuenta en tus próximos videos. Lo ves y lo borras en Ajustes → Tu criterio.">
                  <Icon name="sparkles" size={11} /> Aprendí: {t}
                </span>
              ))}
              {ultimo && m.rol === 'agente' && !ocupado && m.propuestas?.length ? (
                <div className="chat-propuestas">
                  {/* «Hazlo» ya es el botón del plan: no se repite como respuesta rápida. */}
                  {m.propuestas
                    .filter((t) => !(m.plan && m.id === ultimoConPlan && !hayVideo && /^haz(lo)?[.!]*$/i.test(t.trim())))
                    // «Seguir donde iba» ya está en el aviso de pausa.
                    .filter((t) => !(c.agente?.pausa && /^seguir donde iba/i.test(t.trim())))
                    .map((t) => (
                    <button
                      key={t}
                      className="chip"
                      onClick={() => {
                        void window.recorte.gustoSenal('eligio', t)
                        if (/^seguir donde iba/i.test(t.trim()) && c.agente?.pausa) onSeguir()
                        else if (/^haz(lo)?\b/i.test(t.trim()) && !hayVideo) onHazlo()
                        else void enviar(t)
                      }}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          )
        })}

        {entrega}

        {c.agente?.pausa && !ocupado && (
          <div className="cr-pausa">
            <Icon name="clock" size={14} />
            <span>
              En pausa: se acabó el uso de tu plan.{' '}
              {c.agente.pausa.reanudar
                ? `Sigo solo ${cuandoEs(c.agente.pausa.reanudar)}, cuando se renueve (con la app abierta).`
                : 'Sigue cuando se renueve.'}{' '}
              O elige otro agente abajo y sigue ya.
            </span>
            <button className="btn small primary" onClick={onSeguir}>
              Seguir donde iba
            </button>
          </div>
        )}

        {rapido && (
          <div className="chat-msg usuario">
            <p>{rapido.texto}</p>
          </div>
        )}

        {trabajando && progreso?.pasos?.length ? (
          <div className="chat-msg agente chat-pasos">
            <PasosPlan pasos={progreso.pasos} actual={progreso.paso ?? 0} />
          </div>
        ) : null}

        {ocupado && (
          <div className="chat-msg agente pensando">
            <span className="chat-puntos">
              <i />
              <i />
              <i />
            </span>
            <span>
              {rapido ? 'Cambiando la timeline' : enPlan ? 'Mirando tus archivos' : (progreso?.texto ?? 'Trabajando')}… {segundos} s
            </span>
            <button className="chat-parar-mini" onClick={parar} title="Parar al agente (Esc)">
              Parar
            </button>
          </div>
        )}
        {trabajando && registro.length > 0 && (
          <ol className="cr-registro" title="Lo último que hizo el agente">
            {registro.slice(-5).map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ol>
        )}
      </div>

      <div className="chat-redactar">
        {hayVideo && (editor || onNuevoVideo) && (
          <div className="cr-via" role="radiogroup" aria-label="Qué hacer con tu mensaje">
            {editor && (
              <button className={via === 'rapido' ? 'is-on' : ''} onClick={() => setVia('rapido')} title="Cambia la timeline al momento: textos, cortes, orden, voz… sin rehacer el video">
                <Icon name="scissors" size={12} /> Cambio rápido
              </button>
            )}
            <button className={via === 'agente' || (!editor && via === 'rapido') ? 'is-on' : ''} onClick={() => setVia('agente')} title="El agente rehace este video con su método (tarda y gasta más)">
              <Icon name="sparkles" size={12} /> {editor ? 'Que lo rehaga el agente' : 'Cambiar este video'}
            </button>
            {onNuevoVideo && (
              <button className={via === 'nuevo' ? 'is-on' : ''} onClick={() => setVia('nuevo')} title="Un video nuevo en esta conversación con el mismo estilo: el agente ya sabe cómo lo editaron y qué corregiste. Este video queda intacto.">
                <Icon name="plus" size={12} /> Otro video así
              </button>
            )}
          </div>
        )}
        <CajaCrear
          // Cada conversación, su caja: lo escrito y lo adjuntado no se pasan a otra.
          key={c.id}
          agentes={agentes}
          creando={false}
          estilo={c.estilo}
          onConectar={onConectar}
          chat={{
            ajusteLocal: hayVideo && editor && via === 'rapido' ? t => {
              const p0 = editor.puente.current
              return Boolean(p0 && resolverAjusteLocal(t, p0.timeline, editor.proyecto.source.fps, p0.elegido))
            } : undefined,
            enEditor: Boolean(editor),
            creacion: c,
            ocupado,
            onParar: parar,
            onEnviar: enviar,
            onAjustar,
            placeholder: hayVideo
              ? via === 'nuevo'
                ? 'De qué trata el video nuevo… (mismo estilo que este)'
                : via === 'rapido' && editor
                ? 'Cambia el título del inicio, quita el clip 3…'
                : 'Qué cambiar del video…'
              : c.agente?.plan
                ? 'Contéstale, cámbiale el plan o di «Hazlo»'
                : 'Escríbele al agente…'
          }}
        />
      </div>
    </aside>
  )
}

/**
 * Los mensajes de entrega de antes llevaban lo comprobado pegado al resumen («… Comprobé: a; b. Guardado en C:\…»):
 * se separa para dibujarlo como lista, igual que los nuevos, sin tocar lo guardado.
 */
function conComprobadoAparte(m: MensajeCreacion): MensajeCreacion {
  if (m.comprobado || m.rol !== 'agente' || !m.texto.includes(' Comprobé: ')) return m
  const [antes, despues] = m.texto.split(' Comprobé: ', 2)
  const lista = despues.replace(/ Guardado en .*$/s, '').split(/;\s*/).map((x) => x.trim().replace(/[\s;.]+$/, '')).filter(Boolean)
  return lista.length ? { ...m, texto: antes.trim(), comprobado: lista } : m
}

/** Un mensaje del agente: si trae sus puntos con «•» en medio del párrafo, cada punto va en su renglón, como lista. */
function TextoMensaje({ texto }: { texto: string }) {
  const partes = texto.split(/\s+•\s+/)
  if (partes.length < 3) return <p>{texto}</p>
  const [antes, ...puntos] = partes
  return (
    <>
      {antes.trim() && <p>{antes.trim()}</p>}
      <ul className="chat-puntos-lista">
        {puntos.map((x, i) => (
          <li key={i}>{x.trim()}</li>
        ))}
      </ul>
    </>
  )
}
