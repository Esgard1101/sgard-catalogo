import type { CartLine, Checkout } from '@sgard/core'

const BASE = (import.meta.env.VITE_ORDERS_API_URL as string | undefined)?.replace(/\/$/, '')

// Fase 1 opcional: si hay microservicio configurado, el pedido se registra antes de abrir WhatsApp.
export const ordersApiEnabled = Boolean(BASE)

// Registra el pedido y devuelve su número. Nunca bloquea la venta: ante error o demora, devuelve null
// y el cliente igual puede enviar el pedido por WhatsApp.
export async function registerOrder(storeSlug: string, lines: CartLine[], checkout: Checkout): Promise<string | null> {
  if (!BASE) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 4000)
  try {
    const res = await fetch(`${BASE}/v1/stores/${storeSlug}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel: 'catalog', lines, checkout }),
      signal: controller.signal,
    })
    if (!res.ok) return null
    const body = (await res.json()) as { order?: { number?: string } }
    return body.order?.number ?? null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}
