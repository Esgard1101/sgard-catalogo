import type { Order } from '@sgard/core'

export interface OrderEvent {
  type: 'order.created' | 'order.updated'
  order: Order
}

type Listener = (event: OrderEvent) => void

// Publicación en memoria por tienda; alimenta el stream SSE del panel.
export class EventHub {
  private readonly listeners = new Map<string, Set<Listener>>()

  subscribe(storeSlug: string, listener: Listener): () => void {
    const set = this.listeners.get(storeSlug) ?? new Set<Listener>()
    set.add(listener)
    this.listeners.set(storeSlug, set)
    return () => {
      set.delete(listener)
      if (set.size === 0) this.listeners.delete(storeSlug)
    }
  }

  publish(storeSlug: string, event: OrderEvent): void {
    for (const listener of this.listeners.get(storeSlug) ?? []) {
      try {
        listener(event)
      } catch (error) {
        console.error('[events] listener falló', error)
      }
    }
  }

  count(storeSlug: string): number {
    return this.listeners.get(storeSlug)?.size ?? 0
  }
}
