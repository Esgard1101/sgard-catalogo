import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import {
  orderFromRow,
  orderToRow,
  PRO_FEATURES,
  type InterestCounts,
  type InterestEvent,
  type Lead,
  type Order,
  type OrderRow,
  type ProFeature,
} from '@sgard/core'
import type { InterestRepository, InterestSummary } from './interest'
import type { OrderRepository } from './repository'

// Cliente con clave secreta: omite RLS. Solo vive en el servidor.
export function createServiceClient(url: string, secretKey: string): SupabaseClient {
  return createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } })
}

function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(`[supabase] ${result.error.message}`)
  return result.data
}

// PostgREST devuelve como máximo 1000 filas por consulta.
const MAX_ROWS = 1000

export class SupabaseOrderRepository implements OrderRepository {
  private readonly db: SupabaseClient

  constructor(db: SupabaseClient) {
    this.db = db
  }

  async nextNumber(storeSlug: string): Promise<number> {
    return check(await this.db.rpc('next_order_number', { p_store: storeSlug })) as number
  }

  async insert(order: Order): Promise<void> {
    check(await this.db.from('orders').insert(orderToRow(order)))
  }

  async update(order: Order): Promise<void> {
    const row = orderToRow(order)
    const updated = check(
      await this.db.from('orders').update(row).eq('id', order.id).eq('store_slug', order.storeSlug).select('id'),
    )
    if (!updated?.length) throw new Error(`Pedido ${order.id} no existe`)
  }

  async get(storeSlug: string, id: string): Promise<Order | null> {
    const row = check(await this.db.from('orders').select('*').eq('id', id).eq('store_slug', storeSlug).maybeSingle())
    return row ? orderFromRow(row as OrderRow) : null
  }

  async list(storeSlug: string, since = 0): Promise<Order[]> {
    const rows = check(
      await this.db
        .from('orders')
        .select('*')
        .eq('store_slug', storeSlug)
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .limit(MAX_ROWS),
    )
    return (rows as OrderRow[]).map(orderFromRow)
  }

  // Solo para la demo: borra pedidos y reinicia el correlativo de una tienda.
  async reset(storeSlug: string): Promise<void> {
    check(await this.db.from('orders').delete().eq('store_slug', storeSlug))
    check(await this.db.from('order_sequences').delete().eq('store_slug', storeSlug))
  }
}

export class SupabaseInterestStore implements InterestRepository {
  private readonly db: SupabaseClient

  constructor(db: SupabaseClient) {
    this.db = db
  }

  async track(feature: ProFeature, event: InterestEvent): Promise<void> {
    check(await this.db.rpc('track_interest', { p_feature: feature, p_event: event }))
  }

  async addLead(phone: string, feature: ProFeature, source: string, now: number): Promise<{ isNew: boolean }> {
    const result = check(
      await this.db.rpc('add_lead', { p_phone: phone, p_feature: feature, p_source: source, p_now: now }),
    ) as string
    return { isNew: result === 'new' }
  }

  async summary(): Promise<InterestSummary> {
    const counts = Object.fromEntries(
      PRO_FEATURES.map((f) => [f, { open: 0, submit: 0, whatsapp: 0 }]),
    ) as InterestCounts
    const rows = check(await this.db.from('interest_counts').select('feature, event, count')) as {
      feature: ProFeature
      event: InterestEvent
      count: number
    }[]
    for (const r of rows) {
      counts[r.feature] ??= { open: 0, submit: 0, whatsapp: 0 }
      counts[r.feature][r.event] = r.count
    }
    const leads = check(
      await this.db.from('leads').select('*').order('updated_at', { ascending: false }).limit(MAX_ROWS),
    ) as { phone: string; features: ProFeature[]; source: string; created_at: number | string; updated_at: number | string }[]
    return {
      counts,
      leads: leads.map(
        (l): Lead => ({
          phone: l.phone,
          features: l.features,
          source: l.source,
          createdAt: Number(l.created_at),
          updatedAt: Number(l.updated_at),
        }),
      ),
    }
  }
}
