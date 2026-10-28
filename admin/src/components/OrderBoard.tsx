import { formatPEN, nextStatuses, STATUS_LABEL, type Order, type OrderStatus } from '@sgard/core'
import { CHANNEL_META, STATUS_META, timeAgo } from '../lib/format'

const COLUMNS: OrderStatus[] = ['nuevo', 'confirmado', 'preparando', 'listo', 'entregado']
// En columnas activas, el más antiguo primero (se atiende en orden de llegada).
const NEWEST_FIRST = new Set<OrderStatus>(['entregado', 'cancelado'])

interface Props {
  orders: Order[]
  fresh: ReadonlySet<string>
  now: number
  showCancelled: boolean
  busyId: string | null
  onOpen: (order: Order) => void
  onAdvance: (order: Order, status: OrderStatus) => void
}

export function OrderBoard({ orders, fresh, now, showCancelled, busyId, onOpen, onAdvance }: Props) {
  const columns = showCancelled ? [...COLUMNS, 'cancelado' as const] : COLUMNS
  return (
    <section className="board" aria-label="Pedidos por estado">
      {columns.map((status) => {
        const items = orders
          .filter((o) => o.status === status)
          .sort((a, b) => (NEWEST_FIRST.has(status) ? b.createdAt - a.createdAt : a.createdAt - b.createdAt))
        return (
          <div key={status} className="column">
            <header className="column-head">
              <span className={`status-chip tone-${STATUS_META[status].tone}`}>
                <span aria-hidden="true">{STATUS_META[status].icon}</span> {STATUS_LABEL[status]}
              </span>
              <span className="count">{items.length}</span>
            </header>
            <div className="column-body">
              {items.length === 0 && <p className="column-empty">Sin pedidos</p>}
              {items.map((o) => (
                <OrderCard
                  key={o.id}
                  order={o}
                  fresh={fresh.has(o.id)}
                  now={now}
                  busy={busyId === o.id}
                  onOpen={() => onOpen(o)}
                  onAdvance={onAdvance}
                />
              ))}
            </div>
          </div>
        )
      })}
    </section>
  )
}

function OrderCard({
  order,
  fresh,
  now,
  busy,
  onOpen,
  onAdvance,
}: {
  order: Order
  fresh: boolean
  now: number
  busy: boolean
  onOpen: () => void
  onAdvance: Props['onAdvance']
}) {
  const next = nextStatuses(order.status).find((s) => s !== 'cancelado')
  const channel = CHANNEL_META[order.channel]
  const items = order.lines.length
  return (
    <article className={fresh ? 'order glass fresh' : 'order glass'}>
      <button type="button" className="order-main" onClick={onOpen} aria-label={`Ver pedido ${order.number}`}>
        <span className="order-top">
          <strong className="order-number">{order.number}</strong>
          <span className="muted">{timeAgo(order.createdAt, now)}</span>
        </span>
        <span className="order-customer">{order.customer.name}</span>
        <span className="order-meta">
          <span className="chip">
            <span aria-hidden="true">{channel.icon}</span> {channel.label}
          </span>
          <span className="chip">
            <span aria-hidden="true">{order.mode === 'delivery' ? '🛵' : '🏪'}</span>{' '}
            {order.mode === 'delivery' ? 'Delivery' : 'Recojo'}
          </span>
        </span>
        <span className="order-total">
          <span className="muted">
            {items} {items === 1 ? 'producto' : 'productos'}
          </span>
          <strong>{formatPEN(order.total)}</strong>
        </span>
      </button>
      {next && (
        <button
          type="button"
          className="btn btn-primary btn-sm order-action"
          disabled={busy}
          onClick={() => onAdvance(order, next)}
        >
          {busy ? '…' : STATUS_META[next].action}
        </button>
      )}
    </article>
  )
}
