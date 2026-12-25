import { useEffect, useRef, useState } from 'react'
import { Icon } from '../Icons'
import { CORREO_FALLOS, type InformeFallos } from '../../../shared/fallos'

/** El informe de fallos: la persona cuenta qué hacía, ve el texto entero y lo copia o lo guarda. Nada se manda solo. */
export function ReportarFallo({ onCerrar }: { onCerrar: () => void }) {
  const [nota, setNota] = useState('')
  const [informe, setInforme] = useState<InformeFallos | null>(null)
  const [hecho, setHecho] = useState('')
  const caja = useRef<HTMLTextAreaElement>(null)

  useEffect(() => caja.current?.focus(), [])
  useEffect(() => {
    let vivo = true
    const reloj = setTimeout(() => {
      window.recorte
        .fallosInforme(nota)
        .then((i) => vivo && setInforme(i))
        .catch(() => vivo && setHecho('No pude leer el registro de fallos.'))
    }, 200)
    return () => {
      vivo = false
      clearTimeout(reloj)
    }
  }, [nota])

  const hacer = async (que: () => Promise<unknown>, texto: string) => {
    try {
      if ((await que()) !== false) setHecho(texto)
    } catch {
      setHecho(`No se pudo. Prueba con otro botón o escribe a ${CORREO_FALLOS}.`)
    }
  }

  return (
    <div
      className="rf-fondo"
      onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape') onCerrar()
      }}
    >
      <div className="rf-caja" role="dialog" aria-modal="true" aria-labelledby="rf-titulo">
        <header>
          <h2 id="rf-titulo">Reportar un fallo</h2>
          <button className="btn ghost small" onClick={onCerrar} aria-label="Cerrar"><Icon name="x" size={16} /></button>
        </header>
        <label htmlFor="rf-nota">¿Qué estabas haciendo cuando falló?</label>
        <textarea id="rf-nota" ref={caja} rows={3} maxLength={2000} value={nota} onChange={(e) => (setNota(e.target.value), setHecho(''))} placeholder="Por ejemplo: exportaba un video de 30 segundos y la ventana se cerró." />
        <details>
          <summary>Ver el informe completo{informe ? ` (${informe.cuantos} ${informe.cuantos === 1 ? 'fallo guardado' : 'fallos guardados'})` : ''}</summary>
          <pre tabIndex={0}>{informe?.texto ?? 'Leyendo…'}</pre>
        </details>
        <p className="rf-nota">Mándalo a <strong>{CORREO_FALLOS}</strong>. No se envía solo: lo mandas tú. Quitamos rutas, correos y llaves; dale una mirada antes.</p>
        <footer>
          <span role="status">{hecho}</span>
          <button className="btn" onClick={() => void hacer(() => window.recorte.fallosGuardar(nota), 'Guardado.')}>Guardar</button>
          <button className="btn" onClick={() => void hacer(() => window.recorte.fallosCopiar(nota), `Copiado. Pégalo en un correo a ${CORREO_FALLOS}.`)}>Copiar</button>
          <button className="btn primary" onClick={() => void hacer(() => window.recorte.fallosCorreo(nota), `Informe copiado: pégalo en el correo. Si no se abrió, escribe a ${CORREO_FALLOS}.`)}>Enviar por correo</button>
        </footer>
      </div>
    </div>
  )
}
