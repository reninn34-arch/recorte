import { useEffect, useState } from 'react'
import type { MarcaGlobal } from '../../../shared/api'
import { LETRAS_MARCA } from '../../../shared/marca'
import type { BrandKit, Project } from '../../../shared/types'
import { Icon } from '../Icons'

export function BrandView({
  project,
  onChange,
  onSave
}: {
  project: Project
  onChange: (cambio: Partial<BrandKit>) => void
  onSave: () => void
}) {
  const { brand } = project
  // Tu marca guardada para todos los proyectos (los nuevos empiezan con ella).
  const [global, setGlobal] = useState<MarcaGlobal | null>(null)
  const [aviso, setAviso] = useState('')
  useEffect(() => {
    void window.recorte.preferenciasCargar().then((p) => setGlobal(p.marca ?? null)).catch(() => {})
  }, [])
  const igual = global && global.primary === brand.primary.toLowerCase() && global.secondary === brand.secondary.toLowerCase() && global.font === brand.font && global.name === brand.name && (global.logo ?? '') === (brand.logo ?? '')

  async function guardarComoMia() {
    const g = await window.recorte.preferenciasGuardar({ marca: { name: brand.name, primary: brand.primary, secondary: brand.secondary, font: brand.font, ...(brand.logo ? { logo: brand.logo } : {}) } })
    setGlobal(g.marca ?? null)
    setAviso('Listo: los proyectos nuevos empiezan con esta marca.')
  }
  async function elegirLogo() {
    const ruta = await window.recorte.marcaElegirLogo()
    if (ruta) onChange({ logo: ruta })
  }

  return (
    <div className="view">
      <header className="view-head">
        <div>
          <span className="eyebrow"><Icon name="palette" size={14} /> Identidad</span>
          <h2>Tu marca</h2>
          <p>Colores, letra y logo: los usan los gráficos, las piezas animadas y lo que crea el agente. Guárdala como tuya y todos tus proyectos nuevos empiezan con ella.</p>
        </div>
        <button className="btn primary" onClick={onSave}>
          <Icon name="check" size={16} /> Guardar marca
        </button>
      </header>

      <div className="brand-grid">
        <section className="panel form-panel">
          <label className="field">
            <span>Nombre</span>
            <input value={brand.name} onChange={(e) => onChange({ name: e.target.value })} />
          </label>

          <div className="field-row">
            <label className="field">
              <span>Color principal</span>
              <input
                type="color"
                value={brand.primary}
                onChange={(e) => onChange({ primary: e.target.value })}
              />
            </label>
            <label className="field">
              <span>Color de acento</span>
              <input
                type="color"
                value={brand.secondary}
                onChange={(e) => onChange({ secondary: e.target.value })}
              />
            </label>
          </div>

          <label className="field">
            <span>Tipografía</span>
            <select value={brand.font} onChange={(e) => onChange({ font: e.target.value })}>
              {LETRAS_MARCA.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>

          <div className="field">
            <span>Logo</span>
            <button className="upload-box" type="button" onClick={() => void elegirLogo()}>
              <Icon name="upload" size={18} /> {brand.logo ? 'Cambiar el logo' : 'Elegir un logo (PNG, JPG o WebP)'}
            </button>
            {brand.logo && (
              <button className="btn small ghost" type="button" onClick={() => onChange({ logo: undefined })}>
                Quitar el logo
              </button>
            )}
          </div>

          <div className="field">
            <span>Para todos tus proyectos</span>
            <button className="btn small" type="button" disabled={Boolean(igual)} onClick={() => void guardarComoMia()}>
              Guardar como mi marca
            </button>
            {global && (
              <button className="btn small ghost" type="button" disabled={Boolean(igual)} onClick={() => onChange({ name: global.name || brand.name, primary: global.primary, secondary: global.secondary, font: global.font, logo: global.logo })} title="Cambia este proyecto a tu marca guardada">
                Usar mi marca guardada
              </button>
            )}
            {aviso && <span role="status">{aviso}</span>}
          </div>
        </section>

        <section className="brand-preview-wrap">
          <span className="preview-label">Así se ve en un reel</span>
          <div
            className="brand-preview"
            style={{ background: `radial-gradient(circle at 50% 30%, ${brand.primary}33, #10130c 62%)` }}
          >
            <span className="preview-brand">{brand.name}</span>
            <span className="preview-caption" style={{ color: brand.primary }}>
              La luz no se arregla en Photoshop
            </span>
            <span className="preview-play"><Icon name="play" size={16} /></span>
            <span className="preview-bar" style={{ background: brand.secondary }} />
          </div>
          <p className="preview-label">El subtítulo y la barra usan los colores de la marca.</p>
        </section>
      </div>
    </div>
  )
}
