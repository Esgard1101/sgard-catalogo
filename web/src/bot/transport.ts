import type { Store } from '@sgard/core'
import { handleMessage } from '@sgard/bot'
import { compactReplies } from '@sgard/bot/compact'
import type { CreatedOrder, Effect, IncomingBody, OrderRequest, Outgoing, Session } from '@sgard/bot/types'

export interface TurnResult {
  replies: Outgoing[]
  effects: Effect[]
  trace: string[]
}

export interface Transport {
  mode: 'local' | 'server'
  send(body: IncomingBody, profileName: string): Promise<TurnResult>
  reset(): void
}

const ORDERS_API = (import.meta.env.VITE_ORDERS_API_URL as string | undefined)?.replace(/\/$/, '')
const BOT_API = (import.meta.env.VITE_BOT_API_URL as string | undefined)?.replace(/\/$/, '')

function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function storageSet(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // sin persistencia
  }
}

const randomId = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36)

// Pedido del simulador: va al microservicio con canal "simulator" (aparece así en el panel).
async function createSimulatorOrder(request: OrderRequest): Promise<CreatedOrder> {
  if (!ORDERS_API) return { id: `local-${randomId()}`, number: `#S-${Math.floor(Math.random() * 9000 + 1000)}` }
  const res = await fetch(`${ORDERS_API}/v1/stores/${request.storeSlug}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...request, channel: 'simulator' }),
  })
  const body = (await res.json().catch(() => ({}))) as { order?: CreatedOrder; error?: string }
  if (!res.ok || !body.order) throw new Error(body.error ?? `Error ${res.status}`)
  return { id: body.order.id, number: body.order.number }
}

// Modo local: el motor corre en el navegador (sin servidor, sin LLM). Misma lógica que en WhatsApp.
function localTransport(store: Store): Transport {
  const key = `bot-sim:v1:${store.slug}`
  const load = (): Session | null => {
    try {
      const raw = storageGet(key)
      return raw ? (JSON.parse(raw) as Session) : null
    } catch {
      return null
    }
  }
  return {
    mode: 'local',
    async send(body, profileName) {
      const session = load()
      const chatId = session?.chatId ?? `sim-${randomId()}`
      const result = await handleMessage(
        store,
        session,
        { chatId, messageId: randomId(), timestamp: Date.now(), profileName, body },
        {
          now: () => Date.now(),
          createOrder: createSimulatorOrder,
          catalogUrl: `${location.origin}/`,
        },
      )
      storageSet(key, JSON.stringify(result.session))
      return { replies: compactReplies(result.replies), effects: result.effects, trace: result.trace }
    },
    reset() {
      storageSet(key, null)
    },
  }
}

// Modo servidor: usa el servidor del bot (/simulate), con Claude si está activado allí.
function serverTransport(store: Store): Transport {
  const key = `bot-sim:v1:${store.slug}:chat`
  let chatId = storageGet(key) ?? randomId()
  storageSet(key, chatId)
  return {
    mode: 'server',
    async send(body, profileName) {
      const res = await fetch(`${BOT_API}/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId, profileName, body }),
      })
      if (!res.ok) throw new Error(`El servidor del bot respondió ${res.status}`)
      return (await res.json()) as TurnResult
    },
    reset() {
      chatId = randomId()
      storageSet(key, chatId)
    },
  }
}

export function createTransport(store: Store): Transport {
  return BOT_API ? serverTransport(store) : localTransport(store)
}
