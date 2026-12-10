import { useEffect, useState } from 'react'
import { MAX_REFERENCIAS_IMAGEN, modelosImagenActuales, ponerModelosImagen, modeloImagenPrecision, type EstadoFlow } from '../../../shared/flow'
import type { MedioProyecto, Project } from '../../../shared/types'
import { Icon } from '../Icons'
import { mediaUrl } from '../media'

const EJEMPLOS = ['Cambia el vestido a verde esmeralda', 'Quita la silla del fondo', 'Pon luz cálida de atardecer', 'Cambia el texto del cartel por «Reserva hoy»']

/**
 * «Editar con IA»: una imagen de la biblioteca se cambia con una orden en palabras (Nano Banana en Google Flow) y el
 * resultado queda como una imagen nueva; la original no se toca. Las imágenes de guía son opcionales.
 */
export function EditarImagenIA({ proyecto, medio, onCerrar, onAviso }: { proyecto: Project; medio: MedioProyecto; onCerrar: () => void; onAviso: (t: string) => void }) {
  const [cambio, setCambio] = useState('')
  const [conservar, setConservar] = useState('')
  const [sinFondo, setSinFondo] = useState(false)
  const [guias, setGuias] = useState<string[]>([])
  const [modelo, setModelo] = useState(modeloImagenPrecision())
  const [modelos, setModelos] = useState<string[]>(modelosImagenActuales())
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState('')
  const [flow, setFlow] = useState<EstadoFlow | null>(null)

  useEffect(() => {
    void window.recorte
      .flowEstado()
      .then((e) => {
        setFlow(e)
        ponerModelosImagen(e.modelosImagen)
        setModelos(modelosImagenActuales())
        setModelo(modeloImagenPrecision())
      })
      .catch(() => {})
  }, [])

  const otras = (proyecto.medios ?? []).filter((m) => m.tipo === 'imagen' && m.id !== medio.id)
  const sinCuentas = flow !== null && flow.cuentas.length === 0
  const sinDerechos = flow !== null && flow.cuentas.length > 0 && flow.derechos !== true
  const alternar = (id: string) =>
    setGuias((g) => (g.includes(id) ? g.filter((x) => x !== id) : g.length + 1 < MAX_REFERENCIAS_IMAGEN ? [...g, id] : g))

  async function editar() {
    setTrabajando(true)
    setError('')
    try {
      const r = await window.recorte.efectosEditarImagen(proyecto.id, medio.id, { cambio, conservar, sinFondo, guias, modelo })
      onAviso(r)
      onCerrar()
    } catch (e) {
      setError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
      setTrabajando(false)
    }
  }

  return (
    <div className="novedades-fondo" role="dialog" aria-modal="true" aria-labelledby="eim-titulo" onMouseDown={(e) => e.target === e.currentTarget && !trabajando && onCerrar()}>
      <div className="ef-ventana" onKeyDown={(e) => e.key === 'Escape' && !trabajando && onCerrar()}>
        <div className="ef-cabeza">
          <div>
            <h2 id="eim-titulo">Editar con IA</h2>
            <span className="tl-dim">{medio.nombre}: dile qué cambiar y se crea una imagen nueva. La original no se toca.</span>
          </div>
          <button className="btn small ghost" onClick={onCerrar} disabled={trabajando} aria-label="Cerrar">
            <Icon name="x" size={14} />
          </button>
        </div>
        <div className="ef-cuerpo ef-camara">
          <div>
            <div className="ef-muestra">
              <img src={mediaUrl(proyecto.id, `medio/${medio.id}`)} alt="" draggable={false} />
            </div>
          </div>
          <div>
            <div className="ef-etiqueta">¿Qué quieres cambiar?</div>
            <textarea className="ef-campo" rows={3} maxLength={1500} value={cambio} onChange={(e) => setCambio(e.target.value)} disabled={trabajando} placeholder={EJEMPLOS[0]} autoFocus />
            <div className="ef-seg" aria-label="Ejemplos">
              {EJEMPLOS.map((x) => (
                <button key={x} onClick={() => setCambio(x)} disabled={trabajando}>
                  {x}
                </button>
              ))}
            </div>
            <div className="ef-etiqueta">¿Qué NO se debe tocar? (opcional)</div>
            <input className="ef-campo" maxLength={600} value={conservar} onChange={(e) => setConservar(e.target.value)} disabled={trabajando} placeholder="La cara y el peinado" />
            <label className="ef-etiqueta" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={sinFondo} onChange={(e) => setSinFondo(e.target.checked)} disabled={trabajando} />
              Dejarla sin fondo (transparente), para usarla como capa
            </label>
            {otras.length > 0 && (
              <>
                <div className="ef-etiqueta">Imágenes de guía (opcional): elige las que sirvan de ejemplo</div>
                <div className="ef-movs" style={{ maxHeight: 180, overflowY: 'auto' }}>
                  {otras.map((m) => (
                    <button key={m.id} className={`ef-mov${guias.includes(m.id) ? ' on' : ''}`} onClick={() => alternar(m.id)} disabled={trabajando} title={m.nombre}>
                      <img src={mediaUrl(proyecto.id, `medio/${m.id}`)} alt={m.nombre} loading="lazy" decoding="async" draggable={false} style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 4 }} />
                    </button>
                  ))}
                </div>
              </>
            )}
            {modelos.length > 1 && (
              <>
                <div className="ef-etiqueta">Modelo</div>
                <div className="ef-seg">
                  {modelos.map((m) => (
                    <button key={m} className={modelo === m ? 'on' : ''} onClick={() => setModelo(m)} disabled={trabajando}>
                      {m}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
        {(sinCuentas || sinDerechos || error) && (
          <p className="ef-aviso" role="alert">
            {error || (sinCuentas ? 'Conecta una cuenta de Google Flow en Ajustes → Google Flow.' : 'En Ajustes → Google Flow confirma que tienes los derechos de lo que mandas a Flow.')}
          </p>
        )}
        <div className="ef-pie">
          <span className="tl-dim">
            <Icon name="clock" size={13} /> Las imágenes no gastan créditos · tarda unos segundos
          </span>
          <span className="ef-botones">
            <button className="btn small ghost" onClick={onCerrar} disabled={trabajando}>
              Cancelar
            </button>
            <button className="btn small primary" onClick={() => void editar()} disabled={trabajando || sinCuentas || sinDerechos || !cambio.trim()}>
              {trabajando ? 'Editando…' : 'Editar imagen'}
            </button>
          </span>
        </div>
      </div>
    </div>
  )
}
