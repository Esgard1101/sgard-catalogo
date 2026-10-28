import type { IncomingMessage, ServerResponse } from 'node:http'
import { ORDER_STATUSES, parseOrderDraft, type Order, type OrderChannel, type OrderStatus } from '@sgard/core'
import type { Config } from './config'
import type { EventHub } from './events'
import { applyCors, bearerToken, clientIp, HttpError, readJson, safeEqual, sendJson } from './http'
import type { RateLimiter } from './ratelimit'
import type { OrderService, Result } from './service'

export interface AppDeps {
  config: Config
  service: OrderService
  hub: EventHub
  limiter: RateLimiter
  now: () => number
}

const SLUG = '([a-z0-9-]{1,60})'
const ROUTES = {
  orders: new RegExp(`^/v1/stores/${SLUG}/orders$`),
  order: new RegExp(`^/v1/stores/${SLUG}/orders/([A-Za-z0-9_-]{1,64})$`),
  stats: new RegExp(`^/v1/stores/${SLUG}/stats$`),
  stream: new RegExp(`^/v1/stores/${SLUG}/stream$`),
}
const CHANNELS: OrderChannel[] = ['catalog', 'whatsapp', 'simulator']
const HEARTBEAT_MS = 25_000

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new HttpError(result.status, result.error, result.details)
  return result.value
}

// Respuesta mínima para canales públicos: no expone datos de otros pedidos.
const publicView = (o: Order) => ({ id: o.id, number: o.number, total: o.total, status: o.status })

export function createApp(deps: AppDeps) {
  const { config, service, hub, limiter } = deps

  const requireAdmin = (req: IncomingMessage, url: URL) => {
    const token = bearerToken(req) ?? url.searchParams.get('token')
    if (!safeEqual(token, config.adminToken)) throw new HttpError(401, 'No autorizado.')
  }

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const method = req.method ?? 'GET'
    applyCors(req, res, config.corsOrigins)

    if (method === 'OPTIONS') {
      res.writeHead(204).end()
      return
    }
    if (method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, { ok: true })
      return
    }

    let m = url.pathname.match(ROUTES.orders)
    if (m && method === 'POST') {
      const trusted = safeEqual(bearerToken(req), config.serviceToken)
      if (!trusted && !limiter.take(clientIp(req, config.trustProxy), deps.now())) {
        throw new HttpError(429, 'Demasiados pedidos seguidos. Intenta en un minuto.')
      }
      const raw = await readJson(req)
      const draft = parseOrderDraft(typeof raw === 'object' && raw ? { ...raw, storeSlug: m[1] } : raw)
      if (!draft) throw new HttpError(400, 'Formato de pedido inválido.')
      const order = unwrap(await service.create(draft, { trusted, allowSimulator: config.allowSimulator }))
      sendJson(res, 201, { order: trusted ? order : publicView(order) })
      return
    }
    if (m && method === 'GET') {
      requireAdmin(req, url)
      const status = url.searchParams.get('status') as OrderStatus | null
      const channel = url.searchParams.get('channel') as OrderChannel | null
      const since = Number(url.searchParams.get('since') ?? '') || undefined
      const orders = await service.list(m[1], {
        status: status && ORDER_STATUSES.includes(status) ? status : undefined,
        channel: channel && CHANNELS.includes(channel) ? channel : undefined,
        q: url.searchParams.get('q')?.slice(0, 60) ?? undefined,
        since,
        limit: Number(url.searchParams.get('limit') ?? '') || undefined,
      })
      sendJson(res, 200, { orders })
      return
    }

    m = url.pathname.match(ROUTES.order)
    if (m && method === 'GET') {
      requireAdmin(req, url)
      sendJson(res, 200, { order: unwrap(await service.get(m[1], m[2])) })
      return
    }
    if (m && method === 'PATCH') {
      requireAdmin(req, url)
      const body = (await readJson(req)) as { status?: unknown } | null
      const status = typeof body?.status === 'string' ? (body.status as OrderStatus) : null
      if (!status) throw new HttpError(400, 'Falta el estado.')
      sendJson(res, 200, { order: unwrap(await service.updateStatus(m[1], m[2], status)) })
      return
    }

    m = url.pathname.match(ROUTES.stats)
    if (m && method === 'GET') {
      requireAdmin(req, url)
      const since = Number(url.searchParams.get('since') ?? '') || undefined
      sendJson(res, 200, { stats: await service.stats(m[1], since) })
      return
    }

    m = url.pathname.match(ROUTES.stream)
    if (m && method === 'GET') {
      // EventSource no envía cabeceras: el panel pasa el token por query (usar HTTPS en producción).
      requireAdmin(req, url)
      openStream(req, res, m[1])
      return
    }

    throw new HttpError(404, 'Ruta no encontrada.')
  }

  function openStream(req: IncomingMessage, res: ServerResponse, slug: string): void {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    })
    res.write('retry: 3000\n\nevent: ready\ndata: {}\n\n')
    const unsubscribe = hub.subscribe(slug, (event) => {
      res.write(`event: ${event.type}\ndata: ${JSON.stringify(event.order)}\n\n`)
    })
    const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS)
    req.on('close', () => {
      clearInterval(heartbeat)
      unsubscribe()
    })
  }

  return async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      await route(req, res)
    } catch (error) {
      if (res.headersSent) {
        res.end()
        return
      }
      if (error instanceof HttpError) {
        sendJson(res, error.status, { error: error.message, details: error.details })
        return
      }
      console.error('[orders] error inesperado', error)
      sendJson(res, 500, { error: 'Error interno.' })
    }
  }
}
