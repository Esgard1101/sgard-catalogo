import type { Store } from '@sgard/core'
import { Media } from './Media'

interface Props {
  store: Store
  active: string | null
  onSelect: (categoryId: string | null) => void
}

export function CategoryRail({ store, active, onSelect }: Props) {
  return (
    <nav className="rail" aria-label="Categorías">
      <button
        type="button"
        className={active === null ? 'rail-item active' : 'rail-item'}
        aria-pressed={active === null}
        onClick={() => onSelect(null)}
      >
        <span className="rail-media glass placeholder">
          <span aria-hidden="true">🏪</span>
        </span>
        Todo
      </button>
      {store.categories.map((c) => (
        <button
          type="button"
          key={c.id}
          className={active === c.id ? 'rail-item active' : 'rail-item'}
          aria-pressed={active === c.id}
          onClick={() => onSelect(c.id)}
        >
          <Media storeSlug={store.slug} imageKey={c.image} icon={c.icon} label="" className="rail-media glass" />
          {c.name}
        </button>
      ))}
    </nav>
  )
}
