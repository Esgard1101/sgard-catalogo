import { useState } from 'react'
import {
  defaultSelections,
  fieldErrors,
  formatPEN,
  groupBounds,
  isMultiGroup,
  MAX_QTY,
  parseSelection,
  toggleOption,
  unitPrice,
  FIELD_MAX_LENGTH,
  type CartLine,
  type OptionGroup,
  type Product,
} from '@sgard/core'
import { Media } from './Media'
import { QtyStepper } from './QtyStepper'

interface Props {
  storeSlug: string
  product: Product
  onAdd: (line: CartLine) => void
  onClose: () => void
}

function groupHint(g: OptionGroup): string | null {
  const { min, max } = groupBounds(g)
  if (!isMultiGroup(g)) return min === 0 ? 'Opcional' : null
  if (min === 0) return `Opcional · hasta ${max}`
  return min === max ? `Elige ${min}` : `Elige de ${min} a ${max}`
}

function delta(cents: number): string {
  return cents ? `+${formatPEN(cents)}` : ''
}

// Hoja para armar un producto con extras o texto personalizado antes de agregarlo.
export function ProductSheet({ storeSlug, product, onAdd, onClose }: Props) {
  const [selections, setSelections] = useState(() => defaultSelections(product))
  const [fields, setFields] = useState<Record<string, string>>({})
  const [qty, setQty] = useState(1)
  const [showErrors, setShowErrors] = useState(false)
  const errors = fieldErrors(product, fields)
  const price = unitPrice(product, selections)

  const add = () => {
    if (errors.length) {
      setShowErrors(true)
      return
    }
    onAdd({ productId: product.id, selections, qty, fields })
    onClose()
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <section
        className="sheet product-sheet glass glass-blur"
        role="dialog"
        aria-modal="true"
        aria-label={product.name}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sheet-header">
          <h2>{product.name}</h2>
          <button type="button" className="btn-close" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </header>

        <Media storeSlug={storeSlug} imageKey={product.image} icon={product.icon} label={product.name} className="ps-media" />
        {product.description && <p className="muted">{product.description}</p>}

        {product.optionGroups?.map((g) => {
          const multi = isMultiGroup(g)
          const chosen = parseSelection(selections[g.id])
          const hint = groupHint(g)
          return (
            <fieldset key={g.id} className="field">
              <legend>
                {g.name} {hint && <span className="muted">· {hint}</span>}
              </legend>
              <div className="chips">
                {g.options.map((o) => {
                  const on = chosen.includes(o.id)
                  return (
                    <button
                      key={o.id}
                      type="button"
                      role={multi ? 'checkbox' : 'radio'}
                      aria-checked={on}
                      className={on ? 'chip on' : 'chip'}
                      onClick={() => {
                        // En un grupo único opcional, tocar la opción elegida la quita.
                        const next =
                          !multi && on && groupBounds(g).min === 0 ? '' : toggleOption(g, selections[g.id], o.id)
                        setSelections({ ...selections, [g.id]: next })
                      }}
                    >
                      {o.name}
                      {o.priceDelta !== 0 && <span className="chip-delta">{delta(o.priceDelta)}</span>}
                    </button>
                  )
                })}
              </div>
            </fieldset>
          )
        })}

        {product.customFields?.map((f) => {
          const max = Math.min(FIELD_MAX_LENGTH, f.maxLength ?? FIELD_MAX_LENGTH)
          const value = fields[f.id] ?? ''
          const missing = showErrors && f.required && !value.trim()
          return (
            <label key={f.id} className="field">
              <span>
                {f.label} {!f.required && <span className="muted">· opcional</span>}
              </span>
              {max > 40 ? (
                <textarea
                  value={value}
                  rows={2}
                  maxLength={max}
                  placeholder={f.placeholder}
                  aria-invalid={missing || undefined}
                  onChange={(e) => setFields({ ...fields, [f.id]: e.target.value })}
                />
              ) : (
                <input
                  value={value}
                  maxLength={max}
                  placeholder={f.placeholder}
                  aria-invalid={missing || undefined}
                  onChange={(e) => setFields({ ...fields, [f.id]: e.target.value })}
                />
              )}
              <span className="counter muted">
                {value.length}/{max}
              </span>
            </label>
          )
        })}

        {showErrors && errors.length > 0 && (
          <ul className="errors" role="alert">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}

        <div className="ps-foot">
          <QtyStepper value={qty} min={1} max={MAX_QTY} label={product.name} onChange={setQty} />
          <button type="button" className="btn btn-primary ps-add" onClick={add}>
            Agregar · {formatPEN(price * qty)}
          </button>
        </div>
      </section>
    </div>
  )
}
