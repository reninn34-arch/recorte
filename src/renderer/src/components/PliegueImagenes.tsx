import { useCallback, useEffect, useRef, useState } from 'react'
import type { Creacion } from '../../../shared/creacion'
import { ESTILOS_IMAGEN, HERRAMIENTAS_IMAGEN, type HerramientaImagen } from '../../../shared/editarimagen'
import type { ImagenCreacion } from '../../../shared/imagenescreacion'
import { Icon } from '../Icons'
import { mediaUrl } from '../media'

/** Las herramientas de «Editar con IA» que no necesitan el editor abierto (las demás, con el video en el editor). */
const HERRAMIENTAS = HERRAMIENTAS_IMAGEN.filter((h) => ['editar', 'quitar', 'color', 'texto', 'estilo'].includes(h.id))

const ETIQUETA: Record<ImagenCreacion['estado'], string> = {
  aprobada: 'Aprobada',
  cambiada: 'Falta rehacer el clip',
  'clip-listo': 'Falta ponerla en el video',
  puesta: 'Puesta en el video'
}

const url = (c: Creacion, archivo: string) => mediaUrl(`c-${c.id}`, `trabajo/${archivo}`)

/**
 * «Imágenes (N)»: un botón pequeño en el chat que, plegado, casi no ocupa lugar. Al abrirlo muestra las imágenes que se
 * generaron para el video, cada una con su toma y su estado. Eliges una, escribes el cambio (con las órdenes de «Editar
 * con IA»), se rehace solo esa imagen y, si lo confirmas, solo su clip. Es el mismo botón mientras se crea el video y
 * después de terminarlo.
 */
export function PliegueImagenes({
  creacion,
  trabajando,
  onPoner
}: {
  creacion: Creacion
  trabajando: boolean
  /** Pide al agente poner lo cambiado en el video (como un cambio más; el video anterior queda en el historial). */
  onPoner: (texto: string) => Promise<boolean>
}) {
  const c = creacion
  const hayVideo = Boolean(c.agente?.resultado)
  const [lista, setLista] = useState<ImagenCreacion[]>([])
  const [abierto, setAbierto] = useState(false)
  const [elegida, setElegida] = useState<string | null>(null)
  const [herramienta, setHerramienta] = useState<HerramientaImagen>('editar')
  const [campos, setCampos] = useState({ cambio: '', objeto: '', nuevo: '', color: '', estilo: ESTILOS_IMAGEN[0].id })
  const [haciendo, setHaciendo] = useState<null | 'imagen' | 'clip' | 'poner'>(null)
  const [aviso, setAviso] = useState('')
  const vivo = useRef(true)
  useEffect(() => {
    vivo.current = true
    return () => {
      vivo.current = false
    }
  }, [])

  const recargar = useCallback(async () => {
    try {
      const l = await window.recorte.creacionImagenes(c.id)
      if (vivo.current) setLista(l)
    } catch {
      // Sin lista todavía: el botón no aparece.
    }
  }, [c.id])
  // Mientras el agente trabaja van llegando imágenes: se mira cada pocos segundos (y una vez al cambiar de estado).
  useEffect(() => {
    void recargar()
    if (!trabajando) return
    const reloj = setInterval(() => void recargar(), 5000)
    return () => clearInterval(reloj)
  }, [recargar, trabajando, c.version])
  useEffect(() => {
    setElegida(null)
    setAbierto(false)
    setAviso('')
  }, [c.id])

  if (!lista.length) return null
  const pendientes = lista.filter((i) => i.estado === 'cambiada' || i.estado === 'clip-listo').length
  const img = lista.find((i) => i.id === elegida) ?? null
  const ocupado = haciendo !== null

  const correr = async (que: 'imagen' | 'clip' | 'poner', tarea: () => Promise<ImagenCreacion[] | void>) => {
    setHaciendo(que)
    setAviso('')
    try {
      const l = await tarea()
      if (l && vivo.current) setLista(l)
    } catch (e) {
      if (vivo.current) setAviso((e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']*': (Error: )?/, ''))
    } finally {
      if (vivo.current) setHaciendo(null)
    }
  }

  const ayuda = HERRAMIENTAS.find((h) => h.id === herramienta)?.ayuda ?? ''
  const campo = (k: keyof typeof campos, ph: string) => (
    <input value={campos[k]} placeholder={ph} disabled={ocupado} onChange={(e) => setCampos((v) => ({ ...v, [k]: e.target.value }))} onKeyDown={(e) => e.key === 'Enter' && hacerImagen()} />
  )
  const hacerImagen = () => {
    if (!img || ocupado) return
    void correr('imagen', async () => {
      const l = await window.recorte.creacionImagenCambiar(c.id, img.id, { herramienta, ...campos })
      setCampos((v) => ({ ...v, cambio: '', objeto: '', nuevo: '' }))
      return l
    })
  }
  const rehacerClip = () => img && void correr('clip', () => window.recorte.creacionImagenClip(c.id, img.id))
  /** Lo cambiado entra al video: el agente lo hace como un cambio más. Solo con el video entregado y el agente libre. */
  const poner = () =>
    void correr('poner', async () => {
      const p = await window.recorte.creacionImagenPedido(c.id)
      if (!p) return
      const ok = await onPoner(p.texto)
      if (ok) return window.recorte.creacionImagenPuestas(c.id, p.ids)
    })
  const puedePoner = hayVideo && !trabajando

  return (
    <div className="pi">
      <button className={`pi-boton ${abierto ? 'abierto' : ''}`} onClick={() => setAbierto((v) => !v)} aria-expanded={abierto}>
        <Icon name="image" size={14} />
        <span>
          Imágenes <em>({lista.length})</em>
        </span>
        {pendientes > 0 && <b className="pi-pend">{pendientes === 1 ? '1 por poner' : `${pendientes} por poner`}</b>}
        <Icon name="chevron" size={13} />
      </button>
      <div className={`pi-cajon ${abierto ? 'abierto' : ''}`}>
        <div>
          <div className="pi-caja">
            {!img ? (
              <>
                <div className="pi-cuadricula">
                  {lista.map((i) => (
                    <button key={i.id} className={`pi-miniatura estado-${i.estado}`} onClick={() => setElegida(i.id)} title={i.prompt}>
                      <img src={url(c, i.actual)} alt={`Toma ${i.toma}`} loading="lazy" />
                      <span className="pi-pie">
                        <span>Toma {i.toma}</span>
                        {i.estado !== 'aprobada' && <i>{ETIQUETA[i.estado]}</i>}
                      </span>
                    </button>
                  ))}
                </div>
                <p className="pi-pista">Toca una imagen para cambiarla. Solo se rehace esa imagen y, si tú lo confirmas, solo su clip.</p>
                {pendientes > 0 && (
                  <div className="pi-fila">
                    <button className="btn small primary" disabled={!puedePoner || ocupado} onClick={poner}>
                      {haciendo === 'poner' ? 'Poniéndolo en el video…' : 'Poner lo cambiado en el video'}
                    </button>
                    {!puedePoner && <span className="pi-costo">{trabajando ? 'Se puede cuando el video termine.' : 'Se puede cuando el video esté hecho.'}</span>}
                  </div>
                )}
              </>
            ) : (
              <div className="pi-detalle">
                <button className="pi-atras" onClick={() => setElegida(null)}>
                  <span className="pi-atras-flecha">
                    <Icon name="chevron" size={12} />
                  </span>{' '}
                  Todas las imágenes
                </button>
                <div className="pi-cols">
                  <div className="pi-izq">
                    <div className={`pi-grande ${haciendo === 'imagen' ? 'ocupada' : ''}`}>
                      <img src={url(c, img.actual)} alt={`Toma ${img.toma}`} />
                    </div>
                    {img.versiones.length > 1 && (
                      <div className="pi-versiones" aria-label="Versiones de la imagen">
                        {img.versiones.map((v, n) => (
                          <button key={v} className={v === img.actual ? 'on' : ''} disabled={ocupado} onClick={() => void correr('imagen', () => window.recorte.creacionImagenVersion(c.id, img.id, v))} title={n === 0 ? 'La original' : `Versión ${n + 1}`}>
                            <img src={url(c, v)} alt="" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="pi-der">
                    <div className="pi-titulo">
                      Toma {img.toma} <span className={`pi-estado estado-${img.estado}`}>{ETIQUETA[img.estado]}</span>
                    </div>
                    <div className="pi-herr" role="tablist">
                      {HERRAMIENTAS.map((h) => (
                        <button key={h.id} role="tab" aria-selected={herramienta === h.id} className={herramienta === h.id ? 'on' : ''} disabled={ocupado} onClick={() => setHerramienta(h.id)}>
                          <Icon name={h.icono as never} size={13} /> {h.nombre}
                        </button>
                      ))}
                    </div>
                    <div className="pi-campos">
                      {herramienta === 'editar' && campo('cambio', 'Qué quieres cambiar')}
                      {herramienta === 'quitar' && campo('objeto', 'Qué quito')}
                      {herramienta === 'color' && (
                        <>
                          {campo('objeto', 'Qué cambia de color')}
                          {campo('color', 'A qué color')}
                        </>
                      )}
                      {herramienta === 'texto' && (
                        <>
                          {campo('objeto', 'Texto que dice ahora')}
                          {campo('nuevo', 'Texto nuevo')}
                        </>
                      )}
                      {herramienta === 'estilo' && (
                        <>
                          <select value={campos.estilo} disabled={ocupado} onChange={(e) => setCampos((v) => ({ ...v, estilo: e.target.value }))}>
                            {ESTILOS_IMAGEN.map((e) => (
                              <option key={e.id} value={e.id}>
                                {e.nombre}
                              </option>
                            ))}
                          </select>
                          {campo('cambio', 'Un detalle más (opcional)')}
                        </>
                      )}
                      <span className="pi-ayuda">{ayuda}</span>
                    </div>
                    <div className="pi-fila">
                      <button className="btn small primary" disabled={ocupado} onClick={hacerImagen}>
                        {haciendo === 'imagen' ? 'Rehaciendo la imagen…' : 'Rehacer imagen'}
                      </button>
                      <span className="pi-costo">Solo esta imagen, con Nano Banana 3. La anterior queda en sus versiones.</span>
                    </div>

                    {(img.estado === 'cambiada' || img.estado === 'clip-listo') && (
                      <div className="pi-estadocaja">
                        {img.estado === 'cambiada' && img.clip && (
                          <>
                            <b>Imagen cambiada.</b> El clip todavía parte de la anterior.
                            <div className="pi-fila">
                              <button className="btn small" disabled={ocupado} onClick={rehacerClip}>
                                {haciendo === 'clip' ? 'Rehaciendo el clip…' : 'Rehacer el clip'}
                              </button>
                              <span className="pi-costo">
                                {img.costoClip ? `Cuesta unos ${img.costoClip} créditos de Flow. ` : 'Gasta créditos de Flow. '}
                                El clip actual se conserva.
                              </span>
                            </div>
                          </>
                        )}
                        {img.estado === 'cambiada' && !img.clip && (
                          <>
                            <b>Imagen cambiada.</b> Esta toma no usa un clip de Flow: se pone la imagen nueva tal cual.
                          </>
                        )}
                        {img.estado === 'clip-listo' && (
                          <>
                            <b>Clip nuevo listo.</b> Falta ponerlo en el video.
                          </>
                        )}
                        <div className="pi-fila">
                          <button className="btn small primary" disabled={!puedePoner || ocupado} onClick={poner}>
                            {haciendo === 'poner' ? 'Poniéndolo en el video…' : 'Poner en el video'}
                          </button>
                          {!puedePoner && <span className="pi-costo">{trabajando ? 'Se puede cuando el video termine.' : 'Se puede cuando el video esté hecho.'}</span>}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
            {aviso && <p className="pi-aviso">{aviso}</p>}
          </div>
        </div>
      </div>
    </div>
  )
}
