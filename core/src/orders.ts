import type { Order, OrderChannel, OrderDraft, OrderLine, OrderStatus, Store } from './types'
import { cleanFieldValue, lineDetails, resolveLines } from './cart'
import { checkoutDetails, feeLine, orderTotals, storeCheckoutErrors } from './checkout'
import { formatPEN } from './money'
import { localHour } from './time'
import { checkoutErrors } from './whatsapp'

export const ORDER_STATUSES: OrderStatus[] = ['nuevo', 'confirmado', 'preparando', 'listo', 'entregado', 'cancelado']

export const STATUS_LABEL: Record<OrderStatus, string> = {
  nuevo: 'Nuevo',
  confirmado: 'Confirmado',
  preparando: 'En preparación',
  listo: 'Listo',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
}

const NEXT: Record<OrderStatus, OrderStatus[]> = {
  nuevo: ['confirmado', 'cancelado'],
  confirmado: ['preparando', 'cancelado'],
  preparando: ['listo', 'cancelado'],
  listo: ['entregado', 'cancelado'],
  entregado: [],
  cancelado: [],
}

export function nextStatuses(status: OrderStatus): OrderStatus[] {
  return NEXT[status]
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return NEXT[from].includes(to)
}

export const MAX_ORDER_LINES = 50

const CHANNELS = new Set(['catalog', 'whatsapp', 'simulator'])

// Convierte un cuerpo JSON no confiable en un borrador con la forma correcta (o null).
export function parseOrderDraft(raw: unknown): OrderDraft | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  const c = r.checkout as Record<string, unknown> | undefined
  if (typeof r.storeSlug !== 'string' || typeof r.channel !== 'string' || !CHANNELS.has(r.channel)) return null
  if (!Array.isArray(r.lines) || typeof c !== 'object' || c === null) return null
  const str = (v: unknown) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ') : '')
  const lines = r.lines
    .slice(0, MAX_ORDER_LINES + 1)
    .filter(
      (l): l is { productId: string; selections: Record<string, unknown>; qty: number; fields?: unknown } =>
        typeof l === 'object' &&
        l !== null &&
        typeof (l as { productId?: unknown }).productId === 'string' &&
        typeof (l as { qty?: unknown }).qty === 'number' &&
        typeof (l as { selections?: unknown }).selections === 'object' &&
        (l as { selections?: unknown }).selections !== null,
    )
    .map((l) => {
      const fields =
        typeof l.fields === 'object' && l.fields !== null
          ? Object.fromEntries(
              Object.entries(l.fields)
                .map(([k, v]) => [k, cleanFieldValue(v)] as const)
                .filter(([, v]) => v),
            )
          : {}
      return {
        productId: l.productId,
        qty: l.qty,
        selections: Object.fromEntries(
          Object.entries(l.selections).filter((e): e is [string, string] => typeof e[1] === 'string'),
        ),
        ...(Object.keys(fields).length ? { fields } : {}),
      }
    })
  if (lines.length !== r.lines.length) return null
  const opt = (v: unknown, max: number) => {
    const text = str(v).trim().slice(0, max)
    return text || undefined
  }
  return {
    storeSlug: r.storeSlug,
    channel: r.channel as OrderDraft['channel'],
    lines,
    checkout: {
      name: str(c.name),
      mode: c.mode === 'delivery' ? 'delivery' : 'pickup',
      address: str(c.address),
      note: str(c.note),
      deliveryDate: opt(c.deliveryDate, 10),
      deliverySlot: opt(c.deliverySlot, 40),
      zoneId: opt(c.zoneId, 40),
      recipientName: opt(c.recipientName, 80),
      recipientPhone: opt(c.recipientPhone, 20),
    },
    customerPhone: typeof r.customerPhone === 'string' ? r.customerPhone.replace(/\D/g, '').slice(0, 15) : undefined,
  }
}

// details: fecha, destinatario y envío en texto, para guardarlos en la nota del pedido.
export type PricedDraft =
  | { ok: true; lines: OrderLine[]; total: number; details: string[] }
  | { ok: false; errors: string[] }

// Valida el borrador contra el catálogo vigente y congela nombres y precios.
// El canal nunca decide precios: solo envía referencias (producto, opciones, cantidad).
export function priceDraft(store: Store, draft: OrderDraft, now = Date.now()): PricedDraft {
  const errors = checkoutErrors(draft.checkout)
  if (Array.isArray(draft.lines)) {
    // El bot no tiene calendario: si no manda fecha, se coordina en el chat.
    errors.push(...storeCheckoutErrors(store, draft.lines, draft.checkout, { now, requireSchedule: draft.channel === 'catalog' }))
  }
  if (draft.storeSlug !== store.slug) errors.push('La tienda no coincide.')
  if (!Array.isArray(draft.lines) || draft.lines.length === 0) errors.push('El pedido está vacío.')
  else if (draft.lines.length > MAX_ORDER_LINES) errors.push('El pedido tiene demasiadas líneas.')

  const resolved = Array.isArray(draft.lines) ? resolveLines(store, draft.lines) : []
  if (Array.isArray(draft.lines) && resolved.length !== draft.lines.length) {
    errors.push('Algunos productos ya no están disponibles. Actualiza el catálogo.')
  }
  if (errors.length) return { ok: false, errors }

  const lines = resolved.map((l) => ({
    productId: l.product.id,
    name: l.product.name,
    unit: l.product.unit,
    options: lineDetails(l),
    unitPrice: l.unitPrice,
    qty: l.qty,
    subtotal: l.subtotal,
  }))
  const fee = feeLine(store, draft.checkout)
  const details = [...checkoutDetails(store, draft.checkout), ...(fee ? [fee] : [])]
  return { ok: true, lines, total: orderTotals(store, resolved, draft.checkout).total, details }
}

export interface OrdersSummary {
  count: number
  // Monto y ticket promedio excluyen pedidos cancelados.
  total: number
  averageTicket: number
  pending: number
  byStatus: Record<OrderStatus, number>
  byChannel: Record<OrderChannel, number>
  byHour: number[]
}

// Indicadores de un conjunto de pedidos (mismo cálculo en el microservicio y en el panel).
export function summarizeOrders(orders: Order[], tzOffsetMinutes: number): OrdersSummary {
  const byStatus = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0])) as Record<OrderStatus, number>
  const byChannel: Record<OrderChannel, number> = { catalog: 0, whatsapp: 0, simulator: 0 }
  const byHour = Array.from({ length: 24 }, () => 0)
  let total = 0
  let counted = 0
  for (const o of orders) {
    byStatus[o.status]++
    byChannel[o.channel]++
    byHour[localHour(o.createdAt, tzOffsetMinutes)]++
    if (o.status !== 'cancelado') {
      total += o.total
      counted++
    }
  }
  return {
    count: orders.length,
    total,
    averageTicket: counted ? Math.round(total / counted) : 0,
    pending: byStatus.nuevo,
    byStatus,
    byChannel,
    byHour,
  }
}

export function formatOrderNumber(sequence: number): string {
  return `#${String(sequence).padStart(4, '0')}`
}

// Resumen legible del pedido ya registrado (para el panel y avisos al administrador).
export function orderSummary(order: Order): string {
  const out = [`Pedido ${order.number} · ${order.customer.name}`]
  order.lines.forEach((l, i) => {
    const opts = l.options.length ? ` (${l.options.join(', ')})` : ''
    out.push(`${i + 1}. ${l.qty} ${l.unit} ${l.name}${opts} = ${formatPEN(l.subtotal)}`)
  })
  out.push(`Total referencial: ${formatPEN(order.total)}`)
  out.push(order.mode === 'delivery' ? `Delivery a ${order.address ?? ''}` : 'Recojo en tienda')
  if (order.note) out.push(`Nota: ${order.note}`)
  return out.join('\n')
}
