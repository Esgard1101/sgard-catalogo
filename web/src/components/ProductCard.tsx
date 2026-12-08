import { useState } from 'react'
import { defaultSelections, formatPEN, needsConfiguration, unitPrice, type CartLine, type Product } from '@sgard/core'
import { Media } from './Media'

interface Props {
  storeSlug: string
  product: Product
  onAdd: (line: CartLine) => void
  // Productos con extras o texto personalizado se arman en una hoja antes de agregarlos.
  onConfigure: (product: Product) => void
  variant?: 'grid' | 'rail'
}

export function ProductCard({ storeSlug, product, onAdd, onConfigure, variant = 'grid' }: Props) {
  const [selections, setSelections] = useState(() => defaultSelections(product))
  const [pulse, setPulse] = useState(0)
  const price = unitPrice(product, selections)
  const configurable = needsConfiguration(product)

  return (
    <article className={`card glass card-${variant}`}>
      <div className="card-media-wrap">
        <Media
          storeSlug={storeSlug}
          imageKey={product.image}
          icon={product.icon}
          label={product.name}
          className="card-media"
        />
        {product.badge && <span className="badge-tag">{product.badge}</span>}
      </div>

      <div className="card-body">
        <h3 className="card-title">{product.name}</h3>
        {product.description && <p className="card-desc">{product.description}</p>}

        {!configurable && product.optionGroups?.map((g) => (
          <select
            key={g.id}
            className="card-select"
            aria-label={`${g.name} de ${product.name}`}
            value={selections[g.id]}
            onChange={(e) => setSelections({ ...selections, [g.id]: e.target.value })}
          >
            {g.options.map((o) => (
              <option key={o.id} value={o.id}>
                {g.name}: {o.name}
              </option>
            ))}
          </select>
        ))}

        <div className="card-foot">
          <p className="card-price">
            {configurable && (product.optionGroups?.length ?? 0) > 0 && <small>desde</small>}
            {formatPEN(price)}
            <span>/ {product.unit}</span>
          </p>
          <button
            type="button"
            key={pulse}
            className={pulse ? 'add-btn pulse' : 'add-btn'}
            aria-label={configurable ? `Personalizar ${product.name}` : `Agregar ${product.name}`}
            onClick={() => {
              if (configurable) return onConfigure(product)
              onAdd({ productId: product.id, selections, qty: 1 })
              setPulse((n) => n + 1)
            }}
          >
            +
          </button>
        </div>
      </div>
    </article>
  )
}
