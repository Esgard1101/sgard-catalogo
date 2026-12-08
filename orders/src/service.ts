import {
  canTransition,
  formatOrderNumber,
  ORDER_STATUSES,
  priceDraft,
  startOfLocalDay,
  summarizeOrders,
  type Order,
  type OrderChannel,
  type OrderDraft,
  type OrdersSummary,
  type OrderStatus,
  type Store,
} from '@sgard/core'
import type { EventHub } from './events'
import type { OrderRepository } from './repository'

export interface ServiceDeps {
  repo: OrderRepository
  hub: EventHub
  getStore: (slug: string) => Store | null
  now: () => number
  newId: () => string
  tzOffsetMinutes: number
}

export type Result<T> = { ok: true; value: T } | { ok: false; status: number; error: string; details?: string[] }

export interface CreateOptions {
  // true cuando llama otro servicio con SERVICE_TOKEN (p. ej. el bot de WhatsApp).
  trusted: boolean
  allowSimulator: boolean
}

export interface ListFilter {
  status?: OrderStatus
  channel?: OrderChannel
  q?: string
  since?: number
  limit?: number
}

export interface Stats extends OrdersSummary {
  since: number
}

const fail = (status: number, error: string, details?: string[]) => ({ ok: false as const, status, error, details })

export class OrderService {
  private readonly deps: ServiceDeps

  constructor(deps: ServiceDeps) {
    this.deps = deps
  }

  async create(draft: OrderDraft, options: CreateOptions): Promise<Result<Order>> {
    const store = this.deps.getStore(draft.storeSlug)
    if (!store) return fail(404, 'Tienda no encontrada.')

    // Canales públicos: catálogo y, si está habilitado, el simulador. "whatsapp" solo desde el bot.
    const publicChannel = draft.channel === 'catalog' || (draft.channel === 'simulator' && options.allowSimulator)
    if (!options.trusted && !publicChannel) return fail(403, 'Canal no permitido.')

    const now = this.deps.now()
    const priced = priceDraft(store, draft, now)
    if (!priced.ok) return fail(422, 'Pedido inválido.', priced.errors)

    const sequence = await this.deps.repo.nextNumber(store.slug)
    const { checkout } = draft
    const order: Order = {
      id: this.deps.newId(),
      number: formatOrderNumber(sequence),
      storeSlug: store.slug,
      channel: draft.channel,
      status: 'nuevo',
      // El teléfono solo se guarda si lo informa un servicio de confianza (no se acepta del navegador).
      customer: { name: checkout.name.trim(), phone: options.trusted ? draft.customerPhone : undefined },
      mode: checkout.mode,
      address: checkout.mode === 'delivery' ? checkout.address.trim() : undefined,
      // Fecha, destinatario y envío van en la nota: no requieren columnas nuevas en la tabla.
      note: [...priced.details, checkout.note.trim()].filter(Boolean).join('\n') || undefined,
      lines: priced.lines,
      total: priced.total,
      createdAt: now,
      updatedAt: now,
      history: [{ status: 'nuevo', at: now }],
    }
    await this.deps.repo.insert(order)
    this.deps.hub.publish(store.slug, { type: 'order.created', order })
    return { ok: true, value: order }
  }

  async get(storeSlug: string, id: string): Promise<Result<Order>> {
    const order = await this.deps.repo.get(storeSlug, id)
    return order ? { ok: true, value: order } : fail(404, 'Pedido no encontrado.')
  }

  async list(storeSlug: string, filter: ListFilter = {}): Promise<Order[]> {
    const q = filter.q?.trim().toLowerCase()
    const limit = Math.min(Math.max(filter.limit ?? 100, 1), 200)
    const orders = await this.deps.repo.list(storeSlug, filter.since)
    return orders
      .filter((o) => !filter.status || o.status === filter.status)
      .filter((o) => !filter.channel || o.channel === filter.channel)
      .filter((o) => !filter.since || o.createdAt >= filter.since)
      .filter((o) => !q || o.number.includes(q) || o.customer.name.toLowerCase().includes(q))
      .slice(0, limit)
  }

  async updateStatus(storeSlug: string, id: string, status: OrderStatus): Promise<Result<Order>> {
    if (!ORDER_STATUSES.includes(status)) return fail(400, 'Estado desconocido.')
    const order = await this.deps.repo.get(storeSlug, id)
    if (!order) return fail(404, 'Pedido no encontrado.')
    if (!canTransition(order.status, status)) {
      return fail(409, `No se puede pasar de ${order.status} a ${status}.`)
    }
    const now = this.deps.now()
    order.status = status
    order.updatedAt = now
    order.history.push({ status, at: now })
    await this.deps.repo.update(order)
    this.deps.hub.publish(storeSlug, { type: 'order.updated', order })
    return { ok: true, value: order }
  }

  async stats(storeSlug: string, since?: number): Promise<Stats> {
    const from = since ?? startOfLocalDay(this.deps.now(), this.deps.tzOffsetMinutes)
    const orders = await this.deps.repo.list(storeSlug, from)
    return { since: from, ...summarizeOrders(orders, this.deps.tzOffsetMinutes) }
  }
}
