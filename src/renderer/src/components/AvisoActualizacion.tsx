import { useEffect, useState } from 'react'
import type { EstadoActualizacion } from '../../../shared/api'
import { Icon } from '../Icons'

const PAGINA_VERSIONES = 'https://github.com/reninn34-arch/recorte/releases/latest'

/**
 * El aviso de versión nueva, abajo a la izquierda. Mientras se baja, discreto; cuando
 * está lista, pide reiniciar (o se instala sola al cerrar Obsicut).
 */
export function AvisoActualizacion() {
  const [e, setE] = useState<EstadoActualizacion | null>(null)
  const [luego, setLuego] = useState(false)

  useEffect(() => {
    void window.recorte.actualizacionEstado().then(setE).catch(() => {})
    return window.recorte.onActualizacion(setE)
  }, [])

  if (!e || luego) return null
  if (e.fase === 'bajando') {
    return (
      <div className="actualizacion is-bajando" role="status">
        <Icon name="download" size={14} />
        <span>
          Bajando Obsicut {e.nueva}… {e.pct ?? 0}%
        </span>
      </div>
    )
  }
  if (e.fase === 'manual') {
    return (
      <div className="actualizacion" role="alert">
        <Icon name="sparkles" size={16} />
        <div className="actualizacion-texto">
          <strong>Hay una versión nueva de Obsicut: {e.nueva}</strong>
          {e.notas && <span className="actualizacion-notas">{e.notas}</span>}
          <span>{e.error}</span>
        </div>
        <button className="btn small ghost" onClick={() => setLuego(true)}>
          Luego
        </button>
        <button className="btn small primary" onClick={() => void window.recorte.actualizacionBuscar()}>Reintentar</button>
        <a className="btn small ghost" href={PAGINA_VERSIONES} target="_blank" rel="noreferrer">
          Descargar
        </a>
      </div>
    )
  }
  if (e.fase !== 'lista') return null
  return (
    <div className="actualizacion" role="alert">
      <Icon name="sparkles" size={16} />
      <div className="actualizacion-texto">
        <strong>La versión {e.nueva} está lista</strong>
        {e.notas && <span className="actualizacion-notas">{e.notas}</span>}
        <span>Reinicia para instalarla. Tus proyectos no se tocan.</span>
      </div>
      <button className="btn small ghost" onClick={() => setLuego(true)} title="Puedes actualizar desde Ajustes">
        Luego
      </button>
      <button className="btn small primary" onClick={() => void window.recorte.actualizacionInstalar()}>
        Reiniciar y actualizar
      </button>
    </div>
  )
}

/** Ajustes → la versión instalada y «Buscar actualizaciones». */
export function FilaVersion({ onNovedades }: { onNovedades?: () => void }) {
  const [e, setE] = useState<EstadoActualizacion | null>(null)
  useEffect(() => {
    void window.recorte.actualizacionEstado().then(setE).catch(() => {})
    return window.recorte.onActualizacion(setE)
  }, [])
  if (!e) return null
  const texto =
    e.fase === 'desarrollo' ? 'Estás en la versión de desarrollo: las actualizaciones llegan a la app instalada.'
    : e.fase === 'buscando' ? 'Buscando…'
    : e.fase === 'al-dia' ? 'Tienes la última versión.'
    : e.fase === 'bajando' ? `Bajando la versión ${e.nueva}… ${e.pct ?? 0}%`
    : e.fase === 'lista' ? `La versión ${e.nueva} está lista para instalar.`
    : e.fase === 'manual' ? `Versión ${e.nueva}. ${e.error}`
    : e.fase === 'error' ? `No pude revisar: ${e.error ?? 'sin conexión'}`
    : 'Se revisa sola al abrir Obsicut y cada cuatro horas.'
  return (
    <div className="op-fila">
      <span className="op-icono"><Icon name="download" size={16} /></span>
      <div className="op-fila-texto">
        <strong>Obsicut {e.version}</strong>
        <span>{texto}</span>
      </div>
      <div className="op-fila-lado">
        {onNovedades && (
          <button className="btn small ghost" onClick={onNovedades}>
            <Icon name="gift" size={14} /> Novedades
          </button>
        )}
        {e.fase === 'lista' ? (
          <button className="btn small primary" onClick={() => void window.recorte.actualizacionInstalar()}>
            Reiniciar y actualizar
          </button>
        ) : e.fase === 'manual' ? (
          <>
            <button className="btn small primary" onClick={() => void window.recorte.actualizacionBuscar()}>Reintentar</button>
            <a className="btn small ghost" href={PAGINA_VERSIONES} target="_blank" rel="noreferrer">Descargar</a>
          </>
        ) : (
          <button
            className="btn small ghost"
            disabled={e.fase === 'buscando' || e.fase === 'bajando'}
            onClick={() => void window.recorte.actualizacionBuscar().then(setE)}
          >
            Buscar actualizaciones
          </button>
        )}
      </div>
    </div>
  )
}
