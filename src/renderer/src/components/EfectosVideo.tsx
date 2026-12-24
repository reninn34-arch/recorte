import { useCallback, useEffect, useRef, useState } from 'react'
import { CATEGORIAS_EFECTO, type Efecto, type EfectoPropio } from '../../../shared/efectos'
import { esMuse, limitesEditarVideo, MODELO_EDITAR_VIDEO, MODELO_MUSE_VIDEO, PUNTOS_POR_SEGUNDO_OMNI } from '../../../shared/flow'
import { Icon } from '../Icons'
import { mediaUrl } from '../media'

type Datos = Awaited<ReturnType<typeof window.recorte.efectosListar>>
type Borrador = { id?: string; nombre: string; categoria: string; cambio: string; conservar: string; copiaDe?: string }

const limpiar = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

/** La vista previa de un efecto: un video corto que se mueve al pasar el ratón. Sin video todavía, una tarjeta lisa (nada inventado). */
function Vista({ id, hay }: { id: string; hay: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  if (!hay)
    return (
      <span className="ef-vista ef-vista-vacia">
        <Icon name="film" size={22} />
        <small>Sin vista previa</small>
      </span>
    )
  return (
    <span className="ef-vista">
      <video
        ref={ref}
        src={`${mediaUrl('efectos', `${id}.mp4`)}#t=0.1`}
        muted
        loop
        playsInline
        preload="metadata"
        onMouseEnter={() => void ref.current?.play().catch(() => {})}
        onMouseLeave={() => {
          ref.current?.pause()
        }}
      />
    </span>
  )
}

/**
 * «Efectos» de un clip de la timeline: galería de efectos listos y los del propio usuario («Mis efectos»), con un
 * video de vista previa por efecto. Aplicar manda el tramo (de {MIN} a {MAX} s) a Omni en Flow y el resultado queda
 * encima del clip. Crear o duplicar un efecto es escribir qué debe pasar: se guarda y sirve en todos los proyectos.
 */
export function EfectosVideo({
  proyectoId,
  clipId,
  inicio,
  fin,
  onCerrar,
  onAviso,
  antesDeAplicar
}: {
  proyectoId: string
  clipId: string
  /** Dónde empieza y acaba el clip en la timeline (segundos). */
  inicio: number
  fin: number
  onCerrar: () => void
  onAviso: (t: string) => void
  /** Guarda el proyecto tal como está: el efecto se aplica sobre lo que hay en el disco. */
  antesDeAplicar?: () => Promise<void>
}) {
  const [datos, setDatos] = useState<Datos | null>(null)
  const [cat, setCat] = useState('Todos')
  const [sel, setSel] = useState('')
  const [borrador, setBorrador] = useState<Borrador | null>(null)
  const [trabajando, setTrabajando] = useState<'aplicar' | 'vistas' | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [confirmarVistas, setConfirmarVistas] = useState(false)
  const [error, setError] = useState('')

  const recargar = useCallback(async () => {
    try {
      setDatos(await window.recorte.efectosListar())
    } catch (e) {
      setError(limpiar(e))
    }
  }, [])
  useEffect(() => {
    void recargar()
  }, [recargar])

  // Quién lo hace: Flow (Omni) o Muse, si está conectado.
  const [modelo, setModelo] = useState(MODELO_EDITAR_VIDEO)
  const [conMuse, setConMuse] = useState(false)
  useEffect(() => {
    void Promise.all([window.recorte.museEstado(), window.recorte.flowEstado()])
      .then(([m, f]) => {
        setConMuse(m.conectado)
        if (m.conectado && !f.cuentas.length) setModelo(MODELO_MUSE_VIDEO)
      })
      .catch(() => {})
  }, [])
  const muse = esMuse(modelo)
  const quien = muse ? 'Muse' : 'Flow'
  const limites = limitesEditarVideo(modelo)
  const dura = Math.min(Math.max(0, fin - inicio), limites.max)
  const puntos = Math.ceil(dura * PUNTOS_POR_SEGUNDO_OMNI)
  const corto = dura < limites.min - 0.01

  const todos: Array<(Efecto | EfectoPropio) & { mio: boolean }> = datos ? [...datos.listos.map((e) => ({ ...e, mio: false })), ...datos.propios.map((e) => ({ ...e, mio: true }))] : []
  const visibles = todos.filter((e) => (cat === 'Todos' ? !e.mio : cat === 'Mis efectos' ? e.mio : !e.mio && e.categoria === cat))
  // Solo vale lo que se ve en la categoría elegida: si no hay nada visible, no hay qué aplicar.
  const elegido = visibles.find((e) => e.id === sel) ?? visibles[0]
  const hayVista = (id: string) => Boolean(datos?.vistas.includes(id))

  async function aplicar() {
    if (!elegido || trabajando) return
    setConfirmarVistas(false)
    setTrabajando('aplicar')
    setError('')
    try {
      await antesDeAplicar?.()
      onAviso(await window.recorte.efectosAplicar(proyectoId, clipId, elegido.id, { desde: inicio, hasta: inicio + dura, modelo }))
      onCerrar()
    } catch (e) {
      setError(limpiar(e))
      setTrabajando(null)
    }
  }
  async function guardar() {
    if (!borrador || guardando) return
    setGuardando(true)
    setError('')
    try {
      const e = await window.recorte.efectosGuardar({ ...(borrador.id ? { id: borrador.id } : {}), nombre: borrador.nombre, categoria: borrador.categoria, cambio: borrador.cambio, ...(borrador.conservar.trim() ? { conservar: borrador.conservar } : {}), ...(borrador.copiaDe ? { copiaDe: borrador.copiaDe } : {}) })
      setBorrador(null)
      setCat('Mis efectos')
      setSel(e.id)
      await recargar()
    } catch (e) {
      setError(limpiar(e))
    } finally {
      setGuardando(false)
    }
  }
  async function borrar(id: string) {
    await window.recorte.efectosBorrar(id)
    setSel('')
    await recargar()
  }
  async function hacerVistas() {
    if (trabajando) return
    setTrabajando('vistas')
    setConfirmarVistas(false)
    setError('')
    try {
      const r = await window.recorte.efectosGenerarVistas()
      if (r.error) setError(`Hice ${r.listas} de ${r.faltaban} vistas. Flow dijo: ${r.error}`)
    } catch (e) {
      setError(limpiar(e))
    }
    setTrabajando(null)
    await recargar()
  }

  const editando = borrador !== null
  return (
    <div className="novedades-fondo" role="dialog" aria-modal="true" aria-labelledby="efx-titulo" onMouseDown={(e) => e.target === e.currentTarget && !trabajando && onCerrar()}>
      <div className="ef-ventana ef-ancha" onKeyDown={(e) => e.key === 'Escape' && !trabajando && onCerrar()}>
        <div className="ef-cabeza">
          <div>
            <h2 id="efx-titulo">Efectos</h2>
            <span className="tl-dim">
              Clip de {inicio.toFixed(1)} a {fin.toFixed(1)} s · se aplican {dura.toFixed(1)} s{fin - inicio > limites.max ? ` (lo más que edita ${quien} de una vez: ${limites.max} s)` : ''}
            </span>
          </div>
          <button className="btn small ghost" onClick={onCerrar} disabled={trabajando !== null} aria-label="Cerrar">
            <Icon name="x" size={14} />
          </button>
        </div>
        <div className="ef-cuerpo ef-galeria">
          <div className="ef-lista">
            {!editando && (
              <>
                <div className="ef-chips">
                  {['Todos', ...CATEGORIAS_EFECTO, 'Mis efectos'].map((c) => (
                    <button key={c} className={`ef-chip${cat === c ? ' on' : ''}`} onClick={() => setCat(c)}>
                      {c}
                    </button>
                  ))}
                </div>
                {datos && datos.vistasFaltan > 0 && (
                  <div className="ef-banner">
                    <span>
                      {datos.vistasFaltan} efectos aún no tienen video de vista previa.
                      {confirmarVistas ? ` Se hacen con ${datos.modeloVista}: aprox. ${datos.vistasFaltan * datos.costoVista} créditos de Flow en total.` : ''}
                    </span>
                    {confirmarVistas ? (
                      <span className="ef-botones">
                        <button className="btn small ghost" onClick={() => setConfirmarVistas(false)}>
                          No
                        </button>
                        <button className="btn small primary" disabled={trabajando !== null} onClick={() => void hacerVistas()}>
                          Hacerlas
                        </button>
                      </span>
                    ) : (
                      <button className="btn small" disabled={trabajando !== null} onClick={() => setConfirmarVistas(true)}>
                        {trabajando === 'vistas' ? 'Generando… (varios minutos)' : 'Hacer las vistas previas'}
                      </button>
                    )}
                  </div>
                )}
                <div className="ef-grid">
                  {visibles.map((e) => (
                    <button key={e.id} className={`ef-tarjeta${elegido?.id === e.id ? ' on' : ''}`} onClick={() => setSel(e.id)}>
                      <Vista id={e.id} hay={hayVista(e.id)} />
                      <span className="ef-nombre">{e.nombre}</span>
                      <small>{e.mio ? 'Mío' : e.categoria}</small>
                    </button>
                  ))}
                  <button className="ef-tarjeta ef-nueva" onClick={() => setBorrador({ nombre: '', categoria: 'Estilo', cambio: '', conservar: '' })}>
                    <span className="ef-vista ef-vista-vacia">
                      <Icon name="plus" size={22} />
                    </span>
                    <span className="ef-nombre">Crear efecto</span>
                    <small>Con tus palabras</small>
                  </button>
                </div>
                {cat === 'Mis efectos' && visibles.length === 0 && <p className="tl-dim">Aún no tienes efectos propios. Crea uno o duplica uno listo.</p>}
              </>
            )}
            {editando && borrador && (
              <div className="ef-form">
                <div className="ef-etiqueta">Nombre</div>
                <input className="ef-campo" value={borrador.nombre} maxLength={60} onChange={(e) => setBorrador({ ...borrador, nombre: e.target.value })} placeholder="Sonrisa brillante" />
                <div className="ef-etiqueta">Qué debe pasar en el clip</div>
                <textarea className="ef-campo" rows={4} maxLength={1500} value={borrador.cambio} onChange={(e) => setBorrador({ ...borrador, cambio: e.target.value })} placeholder="La persona sonríe y sus dientes brillan con un destello suave, como en un anuncio de clínica dental." />
                <div className="ef-etiqueta">Qué no tocar (opcional)</div>
                <input className="ef-campo" value={borrador.conservar} maxLength={600} onChange={(e) => setBorrador({ ...borrador, conservar: e.target.value })} placeholder="La cara, los movimientos de las manos" />
                <div className="ef-etiqueta">Categoría</div>
                <div className="ef-seg">
                  {CATEGORIAS_EFECTO.map((c) => (
                    <button key={c} className={borrador.categoria === c ? 'on' : ''} onClick={() => setBorrador({ ...borrador, categoria: c })}>
                      {c}
                    </button>
                  ))}
                </div>
                <p className="tl-dim ef-nota">Se guarda en tu equipo y sirve en todos tus proyectos. Para probarlo, aplícalo a un clip: la primera vez, ese resultado queda como su vista previa.</p>
              </div>
            )}
          </div>
          <div className="ef-lado">
            {!editando && elegido && (
              <>
                <Vista id={elegido.id} hay={hayVista(elegido.id)} />
                <h3>{elegido.nombre}</h3>
                <p className="tl-dim">{elegido.descripcion}</p>
                <div className="ef-datos">
                  <span>Se aplica con</span>
                  <strong>{modelo}</strong>
                  <span>Costo aprox.</span>
                  <strong>{muse ? 'Cupo de tu plan' : `${puntos} puntos`}</strong>
                </div>
                <span className="ef-botones">
                  <button
                    className="btn small ghost"
                    onClick={() => setBorrador({ ...(elegido.mio ? { id: elegido.id } : {}), nombre: elegido.mio ? elegido.nombre : `${elegido.nombre} (copia)`, categoria: elegido.categoria, cambio: elegido.cambio, conservar: elegido.conservar ?? '', ...(elegido.mio ? {} : { copiaDe: elegido.id }) })}
                  >
                    <Icon name={elegido.mio ? 'lapiz' : 'copy'} size={13} /> {elegido.mio ? 'Editar' : 'Duplicar y editar'}
                  </button>
                  {elegido.mio && (
                    <button className="btn small ghost" onClick={() => void borrar(elegido.id)}>
                      <Icon name="trash" size={13} /> Borrar
                    </button>
                  )}
                </span>
              </>
            )}
          </div>
        </div>
        {error && (
          <p className="ef-aviso" role="alert">
            {error}
          </p>
        )}
        <div className="ef-pie">
          {editando ? (
            <>
              <span className="tl-dim">No gasta nada: solo se guarda.</span>
              <span className="ef-botones">
                <button className="btn small ghost" disabled={guardando} onClick={() => setBorrador(null)}>
                  Cancelar
                </button>
                <button className="btn small primary" disabled={guardando || !borrador?.nombre.trim() || !borrador.cambio.trim()} onClick={() => void guardar()}>
                  Guardar efecto
                </button>
              </span>
            </>
          ) : (
            <>
              <span className="tl-dim">
                <Icon name="clock" size={13} /> {corto ? `El clip dura menos de ${limites.min} s: ${quien} no lo edita.` : elegido ? <>{muse ? 'Gasta cupo de tu plan de Muse' : <>Aprox. <strong>{puntos} puntos</strong> de Flow</>} · tarda unos minutos · el resultado va encima del clip (Ctrl+Z lo quita)</> : ''}
              </span>
              <span className="ef-botones">
                {conMuse && (
                  <span className="ef-seg">
                    {[MODELO_EDITAR_VIDEO, MODELO_MUSE_VIDEO].map((m) => (
                      <button key={m} className={modelo === m ? 'on' : ''} onClick={() => setModelo(m)} disabled={trabajando !== null}>
                        {m}
                      </button>
                    ))}
                  </span>
                )}
                <button className="btn small ghost" onClick={onCerrar} disabled={trabajando !== null}>
                  Cancelar
                </button>
                <button className="btn small primary" disabled={!elegido || corto || trabajando !== null} onClick={() => void aplicar()}>
                  {trabajando === 'aplicar' ? 'Aplicando… (unos minutos)' : 'Aplicar al clip'}
                </button>
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
