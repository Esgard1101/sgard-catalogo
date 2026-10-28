import { useCallback, useEffect, useRef, useState } from 'react'
import { startOfLocalDay, type Order, type OrderStatus } from '@sgard/core'
import { api, ApiError } from '../lib/api'
import { TZ_OFFSET_MINUTES } from '../lib/format'

export type Range = 'today' | '7d' | '30d'
export type LiveState = 'connecting' | 'live' | 'offline'

const DAY = 86_400_000

export function rangeStart(range: Range, now: number): number {
  const days = range === 'today' ? 0 : range === '7d' ? 6 : 29
  return startOfLocalDay(now - days * DAY, TZ_OFFSET_MINUTES)
}

interface Options {
  range: Range
  onCreated: (order: Order) => void
  onUnauthorized: () => void
}

interface Loaded {
  range: Range | null
  orders: Order[]
}

// Lista de pedidos del rango + actualizaciones en vivo por SSE.
// Al reconectar se recarga la lista para no perder eventos ocurridos sin conexión.
export function useOrders({ range, onCreated, onUnauthorized }: Options) {
  const [data, setData] = useState<Loaded>({ range: null, orders: [] })
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [live, setLive] = useState<LiveState>('connecting')
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set())
  const callbacks = useRef({ onCreated, onUnauthorized })

  useEffect(() => {
    callbacks.current = { onCreated, onUnauthorized }
  })

  useEffect(() => {
    let cancelled = false
    api.listOrders(rangeStart(range, Date.now())).then(
      (orders) => {
        if (cancelled) return
        setData({ range, orders })
        setError(null)
      },
      (e: unknown) => {
        if (cancelled) return
        if (e instanceof ApiError && e.status === 401) callbacks.current.onUnauthorized()
        setError(e instanceof Error ? e.message : 'Error al cargar pedidos.')
        setData((prev) => ({ ...prev, range }))
      },
    )
    return () => {
      cancelled = true
    }
  }, [range, reloadKey])

  const markFresh = useCallback((id: string) => {
    setFresh((prev) => new Set(prev).add(id))
    setTimeout(() => {
      setFresh((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    }, 6000)
  }, [])

  useEffect(() => {
    const source = new EventSource(api.streamUrl())
    let wasOffline = false
    source.addEventListener('ready', () => {
      setLive('live')
      if (wasOffline) setReloadKey((k) => k + 1)
      wasOffline = false
    })
    source.onerror = () => {
      wasOffline = true
      setLive('offline')
    }
    source.addEventListener('order.created', (event) => {
      const order = JSON.parse((event as MessageEvent<string>).data) as Order
      setData((prev) => ({ ...prev, orders: [order, ...prev.orders.filter((o) => o.id !== order.id)] }))
      markFresh(order.id)
      callbacks.current.onCreated(order)
    })
    source.addEventListener('order.updated', (event) => {
      const order = JSON.parse((event as MessageEvent<string>).data) as Order
      setData((prev) => ({ ...prev, orders: prev.orders.map((o) => (o.id === order.id ? order : o)) }))
    })
    return () => source.close()
  }, [markFresh])

  const changeStatus = useCallback(async (id: string, status: OrderStatus) => {
    const updated = await api.updateStatus(id, status)
    setData((prev) => ({ ...prev, orders: prev.orders.map((o) => (o.id === updated.id ? updated : o)) }))
    return updated
  }, [])

  return {
    orders: data.orders,
    loading: data.range !== range,
    error,
    live,
    fresh,
    changeStatus,
  }
}
