import { useEffect, useState } from 'react'
import type { EstadoSistema } from '../../../shared/api'
import type { Agentes } from '../hooks/agentes'
import { Icon } from '../Icons'

/**
 * La guía de primer uso: lo que hace falta para crear un video, con lo que ya está listo marcado y un botón al sitio donde
 * se arregla lo que falta. Sale una sola vez (al abrir Recorte por primera vez) y se puede volver a ver desde Ajustes.
 */
export function GuiaInicio({
  agentes,
  tieneMarca,
  onAjustes,
  onCerrar
}: {
  agentes: Agentes
  tieneMarca: boolean
  onAjustes: () => void
  onCerrar: () => void
}) {
  const [sistema, setSistema] = useState<EstadoSistema | null>(null)
  useEffect(() => {
    void window.recorte.sistemaEstado().then(setSistema).catch(() => {})
  }, [])
  // Las herramientas que no son opcionales: sin ellas no se puede editar ni exportar.
  const faltan = sistema?.herramientas.filter((h) => h.estado === 'falta') ?? []

  const pasos: { titulo: string; texto: string; listo: boolean | null; boton?: string }[] = [
    {
      titulo: 'Conecta un agente de IA',
      texto: 'Es quien edita contigo y crea los videos: tu plan de Claude, Codex u otro, o una clave de API. Se conecta con un clic en Ajustes.',
      listo: agentes.cargado ? agentes.listo : null,
      boton: 'Abrir Ajustes'
    },
    {
      titulo: 'Instala las herramientas de video',
      texto: sistema ? (faltan.length ? `Falta: ${faltan.map((h) => h.nombre).join(', ')}. Se instalan desde Ajustes, sin comandos.` : 'FFmpeg y lo demás ya están listos.') : 'Mirando tu equipo…',
      listo: sistema ? faltan.length === 0 : null,
      boton: 'Abrir Ajustes'
    },
    {
      titulo: 'Guarda tu marca (opcional)',
      texto: 'Tus colores, tu letra y tu logo: los gráficos, las piezas animadas y lo que crea el agente los usan. Se guarda en la pestaña Marca de cualquier proyecto, y los nuevos empiezan con ella.',
      listo: tieneMarca
    },
    {
      titulo: 'Crea tu primer video',
      texto: 'En Inicio escribe qué video quieres (con tus fotos, clips o solo una idea) y elige un estilo. Todo lo que crea el agente queda como capas que puedes editar.',
      listo: null
    }
  ]

  return (
    <div className="novedades-fondo" role="dialog" aria-modal="true" aria-labelledby="guia-titulo" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div className="novedades" onKeyDown={(e) => e.key === 'Escape' && onCerrar()}>
        <h2 id="guia-titulo">Bienvenido a Recorte</h2>
        <p>Cuatro pasos y estás creando. Lo que ya está listo sale marcado.</p>
        <ol className="guia-pasos" style={{ listStyle: 'none', padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {pasos.map((p, i) => (
            <li key={p.titulo} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <span aria-label={p.listo ? 'Listo' : 'Pendiente'} style={{ width: 22, height: 22, flexShrink: 0, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 12, background: p.listo ? 'var(--accent, #7aa2ff)' : 'var(--panel-3, #2a2d26)', color: p.listo ? '#0b0c0a' : 'inherit' }}>
                {p.listo ? <Icon name="check" size={14} /> : i + 1}
              </span>
              <span style={{ flex: 1 }}>
                <strong>{p.titulo}</strong>
                <br />
                <span className="tl-dim">{p.texto}</span>
              </span>
              {p.boton && p.listo !== true && (
                <button className="btn small" onClick={() => { onCerrar(); onAjustes() }}>
                  {p.boton}
                </button>
              )}
            </li>
          ))}
        </ol>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
          <button className="btn primary" onClick={onCerrar}>
            Entendido
          </button>
        </div>
      </div>
    </div>
  )
}
