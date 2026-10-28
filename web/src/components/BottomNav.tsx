interface Props {
  count: number
  onHome: () => void
  onCatalog: () => void
  onCart: () => void
  onPromo: () => void
  contactUrl: string | null
}

export function BottomNav({ count, onHome, onCatalog, onCart, onPromo, contactUrl }: Props) {
  return (
    <nav className="bottom-nav glass glass-blur" aria-label="Navegación">
      <button type="button" className="nav-item" onClick={onHome}>
        <span aria-hidden="true">🏠</span>
        Inicio
      </button>
      <button type="button" className="nav-item" onClick={onCatalog}>
        <span aria-hidden="true">🧰</span>
        Catálogo
      </button>
      <button type="button" className="nav-fab" onClick={onCart} aria-label={`Ver pedido, ${count} productos`}>
        <span aria-hidden="true">🛒</span>
        {count > 0 && <span className="badge">{count}</span>}
      </button>
      <button type="button" className="nav-item" onClick={onPromo}>
        <span aria-hidden="true">🏷️</span>
        Promos
      </button>
      {contactUrl ? (
        <a className="nav-item" href={contactUrl} target="_blank" rel="noopener">
          <span aria-hidden="true">💬</span>
          Consultar
        </a>
      ) : (
        <span className="nav-item disabled" aria-disabled="true">
          <span aria-hidden="true">💬</span>
          Consultar
        </span>
      )}
    </nav>
  )
}
