import { useEffect, useState } from 'react'
import { Icon } from '../Icons'
import type { EspacioLiberable, QueLiberar } from '../../../shared/espaciodisco'

const tamano = (b: number) => (b >= 1e9 ? `${(b / 1e9).toLocaleString('es', { maximumFractionDigits: 1 })} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`)

/** Ajustes → Equipo → Disco: lo que se puede liberar de los videos hechos con IA. */
export function FilasEspacio({ onAviso }: { onAviso: (texto: string) => void }) {
  const [hay, setHay] = useState<EspacioLiberable | null>(null)
  const [error, setError] = useState(false)
  const [haciendo, setHaciendo] = useState<QueLiberar | null>(null)
  const [confirmar, setConfirmar] = useState(false)

  const medir = () =>
    window.recorte
      .espacioMedir()
      .then((e) => (setHay(e), setError(false)))
      .catch(() => setError(true))
  useEffect(() => void medir(), [])

  const liberar = async (que: QueLiberar) => {
    setConfirmar(false)
    setHaciendo(que)
    try {
      const r = await window.recorte.espacioLiberar(que)
      const fallos = r.fallos ? ` ${r.fallos} no se pudieron quitar: quizá están abiertos.` : ''
      onAviso(
        !r.archivos ? `No se quitó nada.${fallos}` : que === 'copias' ? `Liberé ${tamano(r.bytes)}.${fallos}` : `${tamano(r.bytes)} están en la papelera. El espacio se libera cuando la vacíes.${fallos}`
      )
    } catch (e) {
      onAviso(`No pude liberar espacio: ${e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : 'error'}`)
    }
    await medir()
    setHaciendo(null)
  }

  const lado = (que: QueLiberar, boton: string, alPulsar: () => void) => (
    <button className="btn small" disabled={!hay?.[que].archivos || haciendo !== null} onClick={alPulsar}>
      {haciendo === que ? 'Liberando…' : boton}
    </button>
  )
  const cuanto = (que: QueLiberar) => (error ? 'No pude medirlo' : !hay ? 'Midiendo…' : hay[que].archivos ? tamano(hay[que].bytes) : 'Nada que quitar')

  return (
    <>
      <div className="op-fila">
        <span className="op-icono"><Icon name="copy" size={16} /></span>
        <div className="op-fila-texto">
          <strong>Copias repetidas: {cuanto('copias')}</strong>
          <span>El agente deja una segunda copia idéntica de cada video. Quitarla no te hace perder nada.</span>
        </div>
        <div className="op-fila-lado">{lado('copias', 'Liberar', () => void liberar('copias'))}</div>
      </div>
      <div className="op-fila">
        <span className="op-icono"><Icon name="trash" size={16} /></span>
        <div className="op-fila-texto">
          <strong>Versiones viejas: {cuanto('versiones')}</strong>
          <span>
            {confirmar && hay
              ? `Se moverán ${hay.versiones.archivos} archivos a la papelera. No podrás volver a esas versiones, a menos que los restaures.`
              : 'De cada video se quedan la versión actual, la aprobada, las dos últimas y las que uses en el editor. Las demás van a la papelera.'}
          </span>
        </div>
        <div className="op-fila-lado">
          {confirmar ? (
            <>
              <button className="btn small ghost" onClick={() => setConfirmar(false)}>Cancelar</button>
              {lado('versiones', 'Sí, mover', () => void liberar('versiones'))}
            </>
          ) : (
            lado('versiones', 'A la papelera', () => setConfirmar(true))
          )}
        </div>
      </div>
    </>
  )
}
