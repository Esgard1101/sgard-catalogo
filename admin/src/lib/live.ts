import { orderFromRow, type Order, type OrderRow } from '@sgard/core'
import { api, STORE_SLUG } from './api'
import { supabase } from './supabase'

export type LiveState = 'connecting' | 'live' | 'offline'

export interface LiveHandlers {
  onState: (state: LiveState) => void
  onCreated: (order: Order) => void
  onUpdated: (order: Order) => void
  // Tras una desconexión: recargar la lista para no perder cambios.
  onResync: () => void
}

// Avisos en vivo: Supabase Realtime (cambios en la tabla, filtrados por RLS) o SSE del microservicio local.
export function subscribeLive(h: LiveHandlers): () => void {
  return supabase ? subscribeRealtime(h) : subscribeSse(h)
}

function subscribeRealtime(h: LiveHandlers): () => void {
  const db = supabase!
  let wasOffline = false
  const filter = `store_slug=eq.${STORE_SLUG}`
  const channel = db
    .channel(`orders:${STORE_SLUG}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders', filter }, (p) =>
      h.onCreated(orderFromRow(p.new as OrderRow)),
    )
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter }, (p) =>
      h.onUpdated(orderFromRow(p.new as OrderRow)),
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        h.onState('live')
        if (wasOffline) h.onResync()
        wasOffline = false
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        wasOffline = true
        h.onState('offline')
      }
    })
  return () => {
    void db.removeChannel(channel)
  }
}

function subscribeSse(h: LiveHandlers): () => void {
  const source = new EventSource(api.streamUrl())
  let wasOffline = false
  source.addEventListener('ready', () => {
    h.onState('live')
    if (wasOffline) h.onResync()
    wasOffline = false
  })
  source.onerror = () => {
    wasOffline = true
    h.onState('offline')
  }
  source.addEventListener('order.created', (event) => {
    h.onCreated(JSON.parse((event as MessageEvent<string>).data) as Order)
  })
  source.addEventListener('order.updated', (event) => {
    h.onUpdated(JSON.parse((event as MessageEvent<string>).data) as Order)
  })
  return () => source.close()
}
