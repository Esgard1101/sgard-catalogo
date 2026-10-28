import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { getStore } from '@sgard/core'
import { createApp } from './app'
import type { Config } from './config'
import { EventHub } from './events'
import { RateLimiter } from './ratelimit'
import { InMemoryOrderRepository } from './repository'
import { OrderService } from './service'

const read = async (r: Response): Promise<any> => r.json()

const ADMIN = 'test-admin-token-0123456789'
const SERVICE = 'test-service-token-0123456789'
const ORIGIN = 'http://localhost:5173'

let server: Server
let base = ''

beforeAll(async () => {
  const config: Config = {
    port: 0,
    adminToken: ADMIN,
    serviceToken: SERVICE,
    corsOrigins: [ORIGIN],
    dataDir: '',
    allowSimulator: true,
    publicRatePerMinute: 3,
    trustProxy: false,
    tzOffsetMinutes: -300,
  }
  const hub = new EventHub()
  let n = 0
  const service = new OrderService({
    repo: new InMemoryOrderRepository(),
    hub,
    getStore,
    now: () => Date.now(),
    newId: () => `ord_t${++n}`,
    tzOffsetMinutes: -300,
  })
  server = createServer(createApp({ config, service, hub, limiter: new RateLimiter(3), now: () => Date.now() }))
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/stores/ferreteria-demo`
})

afterAll(() => {
  server.closeAllConnections()
  server.close()
})

const body = (channel = 'catalog') => ({
  channel,
  lines: [{ productId: 'tubo-pvc-agua', selections: { medida: '1-2' }, qty: 3 }],
  checkout: { name: 'Ana', mode: 'pickup', address: '', note: '' },
})

const post = (payload: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, ...headers },
    body: JSON.stringify(payload),
  })

describe('API de pedidos', () => {
  it('registra un pedido público con CORS y respuesta mínima', async () => {
    const res = await post(body())
    expect(res.status).toBe(201)
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN)
    const { order } = await read(res)
    expect(order).toEqual({ id: 'ord_t1', number: '#0001', total: 2370, status: 'nuevo' })
  })

  it('exige token de administrador para leer y cambiar estados', async () => {
    expect((await fetch(`${base}/orders`)).status).toBe(401)
    const auth = { Authorization: `Bearer ${ADMIN}` }
    const list = await read(await fetch(`${base}/orders`, { headers: auth }))
    expect(list.orders[0].lines[0]).toMatchObject({ name: 'Tubo PVC agua 5 m', qty: 3 })
    const patch = await fetch(`${base}/orders/ord_t1`, {
      method: 'PATCH',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'entregado' }),
    })
    expect(patch.status).toBe(409)
    const stats = await read(await fetch(`${base}/stats`, { headers: auth }))
    expect(stats.stats.count).toBeGreaterThanOrEqual(1)
  })

  it('solo el servicio de confianza puede registrar pedidos de WhatsApp', async () => {
    expect((await post(body('whatsapp'))).status).toBe(403)
    const res = await post({ ...body('whatsapp'), customerPhone: '51987654321' }, { Authorization: `Bearer ${SERVICE}` })
    expect(res.status).toBe(201)
    expect((await read(res)).order.customer.phone).toBe('51987654321')
  })

  it('rechaza JSON inválido y limita ráfagas públicas', async () => {
    const bad = await fetch(`${base}/orders`, { method: 'POST', body: '{nope', headers: { 'Content-Type': 'application/json' } })
    expect(bad.status).toBe(400)
    const statuses: number[] = []
    for (let i = 0; i < 4; i++) statuses.push((await post(body())).status)
    expect(statuses).toContain(429)
  })

  it('emite eventos en vivo al panel', async () => {
    const controller = new AbortController()
    const res = await fetch(`${base}/stream?token=${ADMIN}`, { signal: controller.signal })
    expect(res.headers.get('content-type')).toContain('text/event-stream')
    const reader = res.body!.getReader()
    const decoder = new TextDecoder()
    let text = ''
    while (!text.includes('event: ready')) text += decoder.decode((await reader.read()).value)
    await post(body('simulator'), { Authorization: `Bearer ${SERVICE}` })
    while (!text.includes('order.created')) text += decoder.decode((await reader.read()).value)
    expect(text).toContain('"channel":"simulator"')
    controller.abort()
  })
})
