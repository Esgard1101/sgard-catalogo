import { useEffect, useState } from 'react'
import {
  buildWhatsAppUrl,
  formatPEN,
  nextStatuses,
  orderSummary,
  STATUS_LABEL,
  type Order,
  type OrderStatus,
} from '@sgard/core'
import { CHANNEL_META, clock, STATUS_META } from '../lib/format'

interface Props {
  order: Order
  busy: boolean
  onClose: () => void
  onChange: (order: Order, status: OrderStatus) => void
}

export function OrderDrawer({ order, busy, onClose, onChange }: Props) {
  const [copied, setCopied] = useState(false)
  const next = nextStatuses(order.status)
  const advance = next.find((s) => s !== 'cancelado')
  const canCancel = next.includes('cancelado')
  const channel = CHANNEL_META[order.channel]

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(orderSummary(order))
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="drawer glass glass-blur"
        role="dialog"
        aria-modal="true"
        aria-label={`Pedido ${order.number}`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="drawer-head">
          <div>
            <h2>Pedido {order.number}</h2>
            <p className="muted">
              {channel.icon} {channel.label} · {clock(order.createdAt)}
            </p>
          </div>
          <button type="button" className="btn-close" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </header>

        <span className={`status-chip tone-${STATUS_META[order.status].tone}`}>
          <span aria-hidden="true">{STATUS_META[order.status].icon}</span> {STATUS_LABEL[order.status]}
        </span>

        <section className="drawer-section">
          <h3>Cliente</h3>
          <p>
            <strong>{order.customer.name}</strong>
          </p>
          <p className="muted">
            {order.mode === 'delivery' ? `🛵 Delivery a ${order.address ?? ''}` : '🏪 Recojo en tienda'}
          </p>
          {order.note && <p className="note">“{order.note}”</p>}
          {order.customer.phone && (
            <a
              className="btn btn-wsp btn-sm"
              href={buildWhatsAppUrl(order.customer.phone, `Hola ${order.customer.name}, te escribimos por tu pedido ${order.number}.`)}
              target="_blank"
              rel="noopener"
            >
              Abrir chat de WhatsApp
            </a>
          )}
        </section>

        <section className="drawer-section">
          <h3>Productos</h3>
          <table className="lines-table">
            <tbody>
              {order.lines.map((l) => (
                <tr key={`${l.productId}-${l.options.join('|')}`}>
                  <td className="qty">{l.qty}</td>
                  <td>
                    {l.name}
                    <span className="muted">
                      {l.unit}
                      {l.options.length ? ` · ${l.options.join(' · ')}` : ''} · {formatPEN(l.unitPrice)} c/u
                    </span>
                  </td>
                  <td className="amount">{formatPEN(l.subtotal)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>Total referencial</td>
                <td className="amount">{formatPEN(order.total)}</td>
              </tr>
            </tfoot>
          </table>
          <p className="disclaimer">Precios del catálogo al momento del pedido. Confirma stock y pago con el cliente.</p>
        </section>

        <section className="drawer-section">
          <h3>Historial</h3>
          <ol className="timeline">
            {order.history.map((h) => (
              <li key={`${h.status}-${h.at}`}>
                <span aria-hidden="true">{STATUS_META[h.status].icon}</span> {STATUS_LABEL[h.status]}
                <span className="muted">{clock(h.at)}</span>
              </li>
            ))}
          </ol>
        </section>

        <footer className="drawer-actions">
          {advance && (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onChange(order, advance)}>
              {STATUS_META[advance].action}
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={copy}>
            {copied ? 'Copiado ✓' : 'Copiar resumen'}
          </button>
          {canCancel && (
            <button
              type="button"
              className="btn btn-ghost danger"
              disabled={busy}
              onClick={() => {
                if (window.confirm(`¿Cancelar el pedido ${order.number}?`)) onChange(order, 'cancelado')
              }}
            >
              Cancelar pedido
            </button>
          )}
        </footer>
      </aside>
    </div>
  )
}
