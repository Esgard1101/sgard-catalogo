import { PRO_FEATURES, type ProFeature } from '@sgard/core'
import { PRO_META } from '../lib/pro'

interface Props {
  demo: boolean
  onPro: (feature: ProFeature) => void
}

// Una sola navegación: sidebar en escritorio, riel con íconos en tablet y barra inferior en celular (solo CSS).
export function SideNav({ demo, onPro }: Props) {
  return (
    <aside className="side glass glass-blur" aria-label="Secciones">
      <div className="side-brand">
        <span className="logo-mark" aria-hidden="true">
          📦
        </span>
        <div className="side-brand-text">
          <strong>SGARD</strong>
          <span className="muted">Panel del negocio</span>
        </div>
      </div>
      <nav className="side-nav">
        <span className="side-item active" aria-current="page">
          <span className="side-icon" aria-hidden="true">
            🧾
          </span>
          <span className="side-label">Pedidos</span>
        </span>
        <p className="side-group" aria-hidden="true">
          Plan PRO
        </p>
        {PRO_FEATURES.map((f) => (
          <button
            key={f}
            type="button"
            className="side-item pro"
            onClick={() => onPro(f)}
            aria-haspopup="dialog"
            aria-label={`${PRO_META[f].label} (función PRO)`}
          >
            <span className="side-icon" aria-hidden="true">
              {PRO_META[f].icon}
            </span>
            <span className="side-label">{PRO_META[f].label}</span>
            <span className="pro-badge" aria-hidden="true">
              <span className="pro-crown">👑</span>
              <span className="pro-text">PRO</span>
            </span>
          </button>
        ))}
      </nav>
      {demo && <p className="side-note">Demo con negocio y pedidos ficticios.</p>}
    </aside>
  )
}
