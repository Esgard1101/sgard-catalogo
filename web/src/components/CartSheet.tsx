import { useState } from 'react'
import {
  buildOrderMessage,
  buildWhatsAppUrl,
  checkoutErrors,
  deliveryDates,
  formatDeliveryDate,
  formatPEN,
  lineDetails,
  orderTotals,
  storeCheckoutErrors,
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
  const errors = [...checkoutErrors(checkout), ...storeCheckoutErrors(store, cart, checkout)]
  const { scheduling, deliveryZones, gifting } = store.settings
  const dates = scheduling ? deliveryDates(store, cart, Date.now()) : []
  const totals = orderTotals(store, lines, checkout)
  const zone = deliveryZones?.find((z) => z.id === checkout.zoneId)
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
                    {lineDetails(l).map((d) => (
                      <span key={d} className="muted line-detail">
                        {d}
                      </span>
                    ))}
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

            {totals.fee !== undefined && (
              <div className="subtotals">
                <p>
                  <span>Productos</span>
                  <span>{formatPEN(totals.products)}</span>
                </p>
                <p>
                  <span>Envío{zone ? ` (${zone.name})` : ''}</span>
                  <span>{totals.fee === null ? 'A coordinar' : formatPEN(totals.fee)}</span>
                </p>
              </div>
            )}
            <p className="total">
              <span>Total referencial{totals.fee === null ? ' + envío' : ''}</span>
              <strong>{formatPEN(totals.total)}</strong>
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

              {checkout.mode === 'delivery' && deliveryZones && deliveryZones.length > 0 && (
                <label className="field">
                  <span>Zona de entrega</span>
                  <select value={checkout.zoneId ?? ''} onChange={(e) => set({ zoneId: e.target.value || undefined })}>
                    <option value="">Elige tu zona…</option>
                    {deliveryZones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name} · {z.fee === null ? 'a coordinar' : formatPEN(z.fee)}
                      </option>
                    ))}
                  </select>
                </label>
              )}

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

              {scheduling && (
                <fieldset className="field">
                  <legend>{checkout.mode === 'delivery' ? 'Fecha de entrega' : 'Fecha de recojo'}</legend>
                  <select
                    value={checkout.deliveryDate ?? ''}
                    aria-label="Fecha"
                    onChange={(e) => set({ deliveryDate: e.target.value || undefined })}
                  >
                    <option value="">Elige el día…</option>
                    {dates.map((d) => (
                      <option key={d} value={d}>
                        {formatDeliveryDate(d)}
                      </option>
                    ))}
                  </select>
                  {scheduling.slots && scheduling.slots.length > 0 && (
                    <div className="chips" role="radiogroup" aria-label="Hora">
                      {scheduling.slots.map((slot) => (
                        <button
                          key={slot.id}
                          type="button"
                          role="radio"
                          aria-checked={checkout.deliverySlot === slot.id}
                          className={checkout.deliverySlot === slot.id ? 'chip on' : 'chip'}
                          onClick={() => set({ deliverySlot: slot.id })}
                        >
                          {slot.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {scheduling.note && <span className="muted">{scheduling.note}</span>}
                </fieldset>
              )}

              {gifting?.recipient && (
                <fieldset className="field">
                  <legend>
                    ¿Quién recibe? <span className="muted">· opcional, si es otra persona</span>
                  </legend>
                  <input
                    value={checkout.recipientName ?? ''}
                    onChange={(e) => set({ recipientName: e.target.value })}
                    placeholder="Nombre"
                    aria-label="Nombre de quien recibe"
                    maxLength={80}
                  />
                  <input
                    value={checkout.recipientPhone ?? ''}
                    onChange={(e) => set({ recipientPhone: e.target.value })}
                    placeholder="Celular (para coordinar la entrega)"
                    aria-label="Celular de quien recibe"
                    inputMode="tel"
                    maxLength={20}
                  />
                </fieldset>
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
              El pedido se envía desde tu WhatsApp. La tienda confirma stock, pago{scheduling ? ', fecha' : ''} y entrega.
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
