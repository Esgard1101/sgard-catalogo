import type { Order } from './types'

// Forma de la tabla public.orders en Supabase (snake_case, tiempos en ms).
export interface OrderRow {
  id: string
  store_slug: string
  number: string
  channel: Order['channel']
  status: Order['status']
  customer: Order['customer']
  mode: Order['mode']
  address: string | null
  note: string | null
  lines: Order['lines']
  total: number
  history: Order['history']
  created_at: number | string
  updated_at: number | string
}

export function orderToRow(o: Order): OrderRow {
  return {
    id: o.id,
    store_slug: o.storeSlug,
    number: o.number,
    channel: o.channel,
    status: o.status,
    customer: o.customer,
    mode: o.mode,
    address: o.address ?? null,
    note: o.note ?? null,
    lines: o.lines,
    total: o.total,
    history: o.history,
    // bigint no acepta decimales.
    created_at: Math.round(o.createdAt),
    updated_at: Math.round(o.updatedAt),
  }
}

// bigint puede llegar como texto (Realtime); se normaliza a número.
export function orderFromRow(r: OrderRow): Order {
  return {
    id: r.id,
    number: r.number,
    storeSlug: r.store_slug,
    channel: r.channel,
    status: r.status,
    customer: r.customer,
    mode: r.mode,
    address: r.address ?? undefined,
    note: r.note ?? undefined,
    lines: r.lines,
    total: Number(r.total),
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
    history: r.history,
  }
}
