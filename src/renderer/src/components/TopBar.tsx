import { Icon } from '../Icons'

export function TopBar({
  name,
  onImport,
  importando,
  onInicio
}: {
  name: string
  onImport: () => void
  importando: boolean
  onInicio: () => void
}) {
  return (
    <header className="topbar">
      <div className="crumbs">
        <button className="crumb-muted crumb-boton" onClick={onInicio}>Proyectos</button>
        <Icon name="chevron" size={14} />
        <strong>{name}</strong>
      </div>

      <div className="topbar-actions">
        <span className="pill"><span className="dot" /> Local</span>
        <button className="btn ghost" onClick={onImport} disabled={importando}>
          <Icon name="upload" size={16} /> {importando ? 'Importando…' : 'Nuevo proyecto'}
        </button>
      </div>
    </header>
  )
}
