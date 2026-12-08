import type { Order, OrderStatus } from '@sgard/core'
import { supabase } from './supabase'

const BASE = ((import.meta.env.VITE_ORDERS_API_URL as string | undefined) ?? 'http://localhost:8787').replace(/\/$/, '')
export const STORE_SLUG = (import.meta.env.VITE_STORE_SLUG as string | undefined) ?? 'ferreteria-demo'
const TOKEN_KEY = 'sgard-admin-token'

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// El token vive solo en esta pestaña (sessionStorage); si el almacenamiento falla, se pide de nuevo.
export function getToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token)
    else sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    // sin persistencia
  }
}

// Solo en desarrollo: entra con VITE_ADMIN_TOKEN de .env.local (nunca en un build de producción).
export function devToken(): string | null {
  if (!import.meta.env.DEV) return null
  return (import.meta.env.VITE_ADMIN_TOKEN as string | undefined) || null
}

// Supabase: access token de la sesión (se renueva solo). Local: token guardado en la pestaña.
async function currentToken(): Promise<string | null> {
  if (supabase) return (await supabase.auth.getSession()).data.session?.access_token ?? null
  return getToken()
}

async function request<T>(path: string, init: RequestInit = {}, explicitToken?: string): Promise<T> {
  const token = explicitToken ?? (await currentToken())
  let res: Response
  try {
    res = await fetch(`${BASE}/v1/stores/${STORE_SLUG}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    })
  } catch {
    throw new ApiError(0, `No se pudo conectar con el microservicio de pedidos (${BASE}).`)
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string }
  if (!res.ok) throw new ApiError(res.status, body.error ?? `Error ${res.status}`)
  return body as T
}

export const api = {
  listOrders: (since: number, token?: string) =>
    request<{ orders: Order[] }>(`/orders?since=${since}&limit=200`, {}, token).then((r) => r.orders),
  updateStatus: (id: string, status: OrderStatus) =>
    request<{ order: Order }>(`/orders/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }).then((r) => r.order),
  streamUrl: () => `${BASE}/v1/stores/${STORE_SLUG}/stream?token=${encodeURIComponent(getToken() ?? '')}`,
}
