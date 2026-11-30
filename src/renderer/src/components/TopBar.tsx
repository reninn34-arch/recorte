import { Icon } from '../Icons'

/**
 * La barra de arriba del editor: dónde estás y el interruptor «Modo Pro», que muestra las herramientas de Premiere
 * (marcas, entrada y salida, «Extraer», borrar a un lado del cabezal y el monitor de origen).
 */
export function TopBar({
  name,
  onInicio,
  pro,
  onPro
}: {
  name: string
  onInicio: () => void
  pro: boolean
  onPro: (pro: boolean) => void
}) {
  return (
    <header className="topbar">
      <div className="crumbs">
        <button className="crumb-muted crumb-boton" onClick={onInicio}>Inicio</button>
        <Icon name="chevron" size={14} />
        <strong>{name}</strong>
      </div>

      <div className="topbar-actions">
        <span className="pill" title="Tus videos se quedan en tu equipo: no se suben a la nube"><span className="dot" /> Local</span>
        <label
          className="op-interruptor topbar-pro"
          title="Muestra las herramientas de edición avanzada: marcas, entrada y salida, «Extraer», borrar a un lado del cabezal y el monitor de origen"
        >
          <button role="switch" aria-checked={pro} className={pro ? 'is-on' : ''} onClick={() => onPro(!pro)}>
            <i />
          </button>
          Modo Pro
        </label>
      </div>
    </header>
  )
}
