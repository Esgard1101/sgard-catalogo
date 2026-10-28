import { useState } from 'react'
import {
  buildOrderMessage,
  buildWhatsAppUrl,
  cartTotal,
  checkoutErrors,
  formatPEN,
  MAX_QTY,
  normalizePhone,
  type CartLine,
  type Checkout,
  type ResolvedLine,
  type Store,
} from '@sgard/core'
import { ordersApiEnabled, registerOrder } from '../lib/orders'
import { Media } from './Media'
import { QtyStepper } from './QtyStepper'

interface Props {
  store: Store
  cart: CartLine[]
  lines: ResolvedLine[]
  checkout: Checkout
  onCheckoutChange: (checkout: Checkout) => void
  onQtyChange: (key: string, qty: number) => void
  onClear: () => void
  onClose: () => void
}

type SendState = { status: 'idle' } | { status: 'sending' } | { status: 'sent'; number: string | null }

export function CartSheet({ store, cart, lines, checkout, onCheckoutChange, onQtyChange, onClear, onClose }: Props) {
  const [showErrors, setShowErrors] = useState(false)
  const [sendState, setSendState] = useState<SendState>({ status: 'idle' })
  const phone = normalizePhone(store.whatsapp)
  const errors = checkoutErrors(checkout)
  const set = (patch: Partial<Checkout>) => onCheckoutChange({ ...checkout, ...patch })

  const send = async () => {
    if (errors.length || !phone || !lines.length) {
      setShowErrors(true)
      return
    }
    if (!ordersApiEnabled) {
      window.open(buildWhatsAppUrl(phone, buildOrderMessage(store, lines, checkout)), '_blank', 'noopener')
      return
    }
    // La pestaña se abre dentro del clic (si se abre después del fetch, el navegador la bloquea).
    const win = window.open('', '_blank')
    if (win) win.opener = null
    setSendState({ status: 'sending' })
    const number = await registerOrder(store.slug, cart, checkout)
    const url = buildWhatsAppUrl(phone, buildOrderMessage(store, lines, checkout, number ?? undefined))
    if (win) win.location.href = url
    else window.location.href = url
    setSendState({ status: 'sent', number })
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <section
        className="sheet glass glass-blur"
        role="dialog"
        aria-modal="true"
        aria-label="Tu pedido"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sheet-header">
          <h2>Tu pedido</h2>
          <button type="button" className="btn-close" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </header>

        {lines.length === 0 ? (
          <p className="empty">Aún no agregas productos.</p>
        ) : (
          <>
            <ul className="lines">
              {lines.map((l) => (
                <li key={l.key} className="line">
                  <Media storeSlug={store.slug} imageKey={l.product.image} icon={l.product.icon} label="" className="line-media" />
                  <div className="line-info">
                    <strong>{l.product.name}</strong>
                    {l.options.length > 0 && (
                      <span className="muted">
                        {l.options.map((o) => `${o.group}: ${o.option.name}`).join(' · ')}
                      </span>
                    )}
                    <span className="line-price">
                      {formatPEN(l.unitPrice)} / {l.product.unit}
                    </span>
                    <div className="line-controls">
                      <QtyStepper
                        value={l.qty}
                        min={0}
                        max={MAX_QTY}
                        label={l.product.name}
                        onChange={(q) => onQtyChange(l.key, q)}
                      />
                      <button type="button" className="link" onClick={() => onQtyChange(l.key, 0)}>
                        Quitar
                      </button>
                    </div>
                  </div>
                  <strong className="line-subtotal">{formatPEN(l.subtotal)}</strong>
                </li>
              ))}
            </ul>

            <p className="total">
              <span>Total referencial</span>
              <strong>{formatPEN(cartTotal(lines))}</strong>
            </p>

            <form className="checkout" onSubmit={(e) => e.preventDefault()}>
              <label className="field">
                <span>Tu nombre</span>
                <input
                  value={checkout.name}
                  onChange={(e) => set({ name: e.target.value })}
                  autoComplete="name"
                  maxLength={80}
                />
              </label>

              <fieldset className="field">
                <legend>Entrega</legend>
                <label className="radio">
                  <input
                    type="radio"
                    name="mode"
                    checked={checkout.mode === 'pickup'}
                    onChange={() => set({ mode: 'pickup' })}
                  />
                  Recojo en tienda
                </label>
                <label className="radio">
                  <input
                    type="radio"
                    name="mode"
                    checked={checkout.mode === 'delivery'}
                    onChange={() => set({ mode: 'delivery' })}
                  />
                  Delivery
                </label>
                {checkout.mode === 'pickup' && store.settings.pickupAddress && (
                  <span className="muted">{store.settings.pickupAddress}</span>
                )}
                {checkout.mode === 'delivery' && store.settings.deliveryNote && (
                  <span className="muted">{store.settings.deliveryNote}</span>
                )}
              </fieldset>

              {checkout.mode === 'delivery' && (
                <label className="field">
                  <span>Dirección</span>
                  <input
                    value={checkout.address}
                    onChange={(e) => set({ address: e.target.value })}
                    autoComplete="street-address"
                    maxLength={160}
                  />
                </label>
              )}

              <label className="field">
                <span>Nota (opcional)</span>
                <textarea
                  value={checkout.note}
                  onChange={(e) => set({ note: e.target.value })}
                  rows={2}
                  maxLength={300}
                />
              </label>
            </form>

            {showErrors && (errors.length > 0 || !phone) && (
              <ul className="errors" role="alert">
                {errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
                {!phone && <li>El número de WhatsApp de la tienda no está configurado.</li>}
              </ul>
            )}

            {sendState.status === 'sent' && (
              <p className="sent-notice" role="status">
                {sendState.number
                  ? `✅ Pedido ${sendState.number} registrado. Envía el mensaje en WhatsApp para que la tienda lo reciba.`
                  : 'No pudimos registrar el pedido en línea, pero puedes enviarlo igual por WhatsApp.'}
              </p>
            )}

            <p className="disclaimer">
              El pedido se envía desde tu WhatsApp. La tienda confirma stock, pago y entrega.
            </p>

            <div className="sheet-actions">
              <button
                type="button"
                className="btn btn-wsp"
                onClick={() => void send()}
                disabled={sendState.status === 'sending'}
              >
                {sendState.status === 'sending' ? 'Registrando pedido…' : 'Enviar pedido por WhatsApp'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={onClear}>
                Vaciar carrito
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
