import { useEffect, useState } from 'react'
import type { Progreso } from '../../../shared/api'
import { subtitulosAlDia, type Timeline } from '../../../shared/timeline'

/**
 * Lo que el editor todavía está preparando, encima del monitor: que no parezca que el video quedó así.
 * - La versión nueva del agente, cuando se entró antes de que estuviera lista (lo que se ve es la anterior).
 * - Los subtítulos con su estilo mientras se animan (hasta entonces se ven como texto simple).
 */
export function PreparandoEditor({
  aviso,
  proyectoId,
  timeline,
  version,
  progreso
}: {
  aviso?: string
  proyectoId: string
  timeline: Timeline
  /** La versión nueva del agente todavía no llega: lo que está abierto es la anterior. */
  version: boolean
  /** El último avance que llegó antes de abrir (los subtítulos pueden haber empezado a animarse antes). */
  progreso: Progreso | null
}) {
  const [pct, setPct] = useState<number | null>(() => (progreso?.fase === 'subtitulos' && progreso.pct < 1 ? progreso.pct : null))
  const [tapa, setTapa] = useState(true)
  useEffect(
    () =>
      window.recorte.onProgreso((p) => {
        if (p.id === proyectoId && p.fase === 'subtitulos') setPct(p.pct < 1 ? p.pct : null)
      }),
    [proyectoId]
  )
  // Cada versión nueva que se espera vuelve a tapar el monitor (hasta que digas «Editar igual»).
  useEffect(() => {
    if (version) setTapa(true)
  }, [version])

  const subtitulos = pct !== null && Boolean(timeline.subtitulosHF) && !subtitulosAlDia(timeline)
  const [oculto, setOculto] = useState<string>()
  if (!version && !subtitulos) return aviso && oculto !== aviso ? (
    <div className="prep-chip prep-aviso" role="status">
      <span>{aviso}</span>
      <button type="button" onClick={() => setOculto(aviso)} aria-label="Ocultar aviso de entrega">×</button>
    </div>
  ) : null

  if (version && tapa) {
    return (
      <div className="prep-tapa" role="status" aria-live="polite">
        <div className="prep-caja">
          <span className="prep-gira" aria-hidden="true" />
          <strong>Preparando la versión nueva del agente…</strong>
          <p>Puedes seguir editando. Cuando la nueva versión esté lista podrás revisarla antes de decidir qué conservar.</p>
          <button type="button" className="prep-boton" onClick={() => setTapa(false)}>
            Editar igual
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className="prep-chip" role="status" aria-live="polite">
      <span className="prep-gira" aria-hidden="true" />
      {version ? 'Preparando la versión nueva del agente…' : `Preparando los subtítulos con su estilo… ${Math.round((pct ?? 0) * 100)} %`}
    </div>
  )
}
