import { esDibujoGrafico } from '../../../shared/grafico'
import { DURACION_IMAGEN, TIPO_ARRASTRE_MEDIO } from '../../../shared/timeline'
import type { MedioProyecto, Project } from '../../../shared/types'
import { Icon } from '../Icons'
import { mediaUrl } from '../media'
import { empezarArrastreMedio, terminarArrastreMedio } from '../arrastreMedio'
import { useMenuContextual } from './MenuContextual'

/**
 * La biblioteca del proyecto: el video principal y los videos e imágenes que agregues.
 * Como en CapCut: tarjetas limpias de miniatura. Se arrastran a la pista que quieras; el «+» los pone en el cabezal
 * y el clic derecho tiene lo demás (poner al final, encima, ver, quitar).
 */

function mmss(s: number): string {
  const t = Math.max(0, Math.round(s))
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}

export function MediosPanel({
  proyecto,
  agregando,
  onAgregar,
  onPoner,
  onQuitar,
  onAnimarCamara,
  onEditarImagen,
  onVer
}: {
  /** Abre un video en el monitor de origen (para marcar un tramo e insertarlo o sobrescribir). */
  onVer?: (fuente: string) => void
  proyecto: Project
  agregando: boolean
  onAgregar: () => void
  /** Pone el medio (o el video principal, `principal`) en la timeline, o encima del video. */
  onPoner: (fuente: string, donde: 'final' | 'cabezal' | 'encima') => void
  onQuitar: (medio: MedioProyecto) => void
  /** Convierte una imagen en un clip con movimiento de cámara (Flow). */
  onAnimarCamara?: (medio: MedioProyecto) => void
  onEditarImagen?: (medio: MedioProyecto) => void
}) {
  // Los dibujos de los gráficos no: se cambian desde su capa (pestaña Gráficos).
  const medios = (proyecto.medios ?? []).filter((m) => !esDibujoGrafico(m.ruta))
  const [menu, abrirMenu] = useMenuContextual()
  /** Clic derecho en un medio: todo lo que se puede hacer con él. */
  const menuDe = (e: React.MouseEvent, fuente: string, m?: MedioProyecto) =>
    abrirMenu(e, [
      { tipo: 'titulo', nombre: m?.nombre ?? proyecto.source.name },
      { nombre: 'Poner al final', accion: () => onPoner(fuente, 'final') },
      { nombre: 'Poner en el cabezal', accion: () => onPoner(fuente, 'cabezal') },
      ...(m ? [{ nombre: 'Poner encima, en el cabezal', accion: () => onPoner(fuente, 'encima') }] : []),
      ...(onVer && (!m || m.tipo === 'video') ? [{ nombre: 'Ver en el monitor de origen', accion: () => onVer(fuente) }] : []),
      ...(m && m.tipo === 'imagen' && onEditarImagen ? [{ nombre: 'Editar con IA…', accion: () => onEditarImagen(m) }] : []),
      ...(m && m.tipo === 'imagen' && onAnimarCamara ? [{ nombre: 'Animar con cámara…', accion: () => onAnimarCamara(m) }] : []),
      ...(m ? [{ tipo: 'separador' as const }, { nombre: 'Quitar del proyecto', peligro: true, accion: () => onQuitar(m) }] : [])
    ])
  const usos = (id: string) =>
    (proyecto.timeline?.clips ?? []).filter((c) => c.fuente === id).length + (proyecto.timeline?.capas ?? []).filter((c) => c.fuente === id).length
  /** Se arrastra a la pista de video, a la de «Encima» o al monitor; el fantasma es su miniatura. */
  const arrastrable = (fuente: string, tipo: 'video' | 'imagen') => ({
    draggable: true,
    onDragStart: (e: React.DragEvent<HTMLElement>) => {
      e.dataTransfer.setData(TIPO_ARRASTRE_MEDIO, fuente)
      e.dataTransfer.effectAllowed = 'copy'
      empezarArrastreMedio({ fuente, tipo })
      const mini = e.currentTarget.querySelector('.medio-mini')
      if (mini instanceof HTMLElement) {
        const caja = mini.getBoundingClientRect()
        e.dataTransfer.setDragImage(mini, caja.width / 2, caja.height / 2)
      }
      e.currentTarget.classList.add('is-arrastrando')
    },
    onDragEnd: (e: React.DragEvent<HTMLElement>) => {
      e.currentTarget.classList.remove('is-arrastrando')
      terminarArrastreMedio()
    },
    title: 'Arrástralo a una pista de la timeline o al monitor'
  })
  /** El «+» discreto de la miniatura: lo pone en el cabezal. */
  const mas = (fuente: string) => (
    <button
      className="medio-mas"
      title="Poner en el cabezal"
      aria-label="Poner en el cabezal"
      draggable={false}
      onClick={(e) => {
        e.stopPropagation()
        onPoner(fuente, 'cabezal')
      }}
    >
      <Icon name="plus" size={14} />
    </button>
  )

  return (
    <div className="medios">
      {menu}
      <div className="medios-cabeza">
        <div>
          <strong>Medios del proyecto</strong>
          <span className="tl-dim">
            {medios.length + 1} {medios.length ? 'archivos' : 'archivo'} · agrega todos los videos e imágenes que quieras usar
          </span>
        </div>
        <button className="btn primary small" onClick={onAgregar} disabled={agregando}>
          <Icon name="plus" size={14} /> {agregando ? 'Importando…' : 'Importar medios'}
        </button>
      </div>

      <div className="medios-grid">
        <div className="medio" {...arrastrable('principal', 'video')} onContextMenu={(e) => menuDe(e, 'principal')}>
          <span className="medio-mini">
            {proyecto.thumbnail ? <img src={mediaUrl(proyecto.id, proyecto.thumbnail)} alt="" draggable={false} /> : <Icon name="film" size={20} />}
            <span className="inicio-duracion">{mmss(proyecto.source.duration)}</span>
            {mas('principal')}
          </span>
          <span className="medio-nombre" title={proyecto.source.path}>
            {proyecto.source.name}
          </span>
          <span className="tl-dim">Video principal · {usos('principal')} en la timeline</span>
        </div>

        {medios.map((m) => (
          <div key={m.id} className="medio" {...arrastrable(m.id, m.tipo)} onContextMenu={(e) => menuDe(e, m.id, m)}>
            <span className="medio-mini">
              {m.tipo === 'imagen' ? (
                <img src={mediaUrl(proyecto.id, `medio/${m.id}`)} alt="" draggable={false} />
              ) : m.miniatura ? (
                <img src={mediaUrl(proyecto.id, m.miniatura)} alt="" draggable={false} />
              ) : (
                <Icon name="film" size={20} />
              )}
              <span className="inicio-duracion">{m.tipo === 'imagen' ? 'Imagen' : mmss(m.duracion)}</span>
              {mas(m.id)}
            </span>
            <span className="medio-nombre" title={m.ruta}>
              {m.nombre}
            </span>
            <span className="tl-dim">
              {m.tipo === 'imagen' ? `Imagen · entra de ${DURACION_IMAGEN} s` : m.conAudio ? 'Video con sonido' : 'Video sin sonido'} · {usos(m.id)} en la
              timeline
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
