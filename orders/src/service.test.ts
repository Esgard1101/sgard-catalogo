import { describe, expect, it } from 'vitest'
import { getStore, type OrderDraft } from '@sgard/core'
import { EventHub, type OrderEvent } from './events'
import { InMemoryOrderRepository } from './repository'
import { OrderService } from './service'
import { RateLimiter } from './ratelimit'
import { startOfLocalDay } from '@sgard/core'

const NOON_LIMA = Date.UTC(2026, 9, 25, 17, 0, 0) // 12:00 en Lima (UTC-5)

function setup() {
  const hub = new EventHub()
  const events: OrderEvent[] = []
  hub.subscribe('ferreteria-demo', (e) => events.push(e))
  let clock = NOON_LIMA
  let n = 0
  const service = new OrderService({
    repo: new InMemoryOrderRepository(),
    hub,
    getStore,
    now: () => clock,
    newId: () => `ord_${++n}`,
    tzOffsetMinutes: -300,
  })
  return { service, events, tick: (ms: number) => (clock += ms) }
}

const draft = (patch: Partial<OrderDraft> = {}): OrderDraft => ({
  storeSlug: 'ferreteria-demo',
  channel: 'catalog',
  lines: [{ productId: 'cemento-42', selections: {}, qty: 2 }],
  checkout: { name: 'Ana', mode: 'pickup', address: '', note: '' },
  ...patch,
})

const PUBLIC = { trusted: false, allowSimulator: false }

describe('servicio de pedidos', () => {
  it('crea pedidos numerados con precios del catálogo y publica el evento', async () => {
    const { service, events } = setup()
    const a = await service.create(draft(), PUBLIC)
    const b = await service.create(draft(), PUBLIC)
    expect(a.ok && a.value.number).toBe('#0001')
    expect(b.ok && b.value.number).toBe('#0002')
    expect(a.ok && a.value.total).toBe(6100)
    expect(events.map((e) => e.type)).toEqual(['order.created', 'order.created'])
  })

  it('aplica reglas de canal y no acepta teléfonos desde el navegador', async () => {
    const { service } = setup()
    expect(await service.create(draft({ channel: 'whatsapp' }), PUBLIC)).toMatchObject({ ok: false, status: 403 })
    expect(await service.create(draft({ channel: 'simulator' }), PUBLIC)).toMatchObject({ ok: false, status: 403 })
    const sim = await service.create(draft({ channel: 'simulator', customerPhone: '51999' }), { ...PUBLIC, allowSimulator: true })
    expect(sim.ok && sim.value.customer.phone).toBeUndefined()
    const bot = await service.create(draft({ channel: 'whatsapp', customerPhone: '51987654321' }), { trusted: true, allowSimulator: false })
    expect(bot.ok && bot.value.customer.phone).toBe('51987654321')
  })

  it('rechaza pedidos inválidos con detalle', async () => {
    const { service } = setup()
    const r = await service.create(draft({ lines: [{ productId: 'no-existe', selections: {}, qty: 1 }] }), PUBLIC)
    expect(r).toMatchObject({ ok: false, status: 422 })
  })

  it('valida transiciones de estado y guarda historial', async () => {
    const { service, events, tick } = setup()
    const created = await service.create(draft(), PUBLIC)
    if (!created.ok) throw new Error('no creado')
    const id = created.value.id
    expect(await service.updateStatus('ferreteria-demo', id, 'entregado')).toMatchObject({ ok: false, status: 409 })
    tick(60_000)
    const confirmed = await service.updateStatus('ferreteria-demo', id, 'confirmado')
    expect(confirmed.ok && confirmed.value.history.map((h) => h.status)).toEqual(['nuevo', 'confirmado'])
    expect(events.at(-1)?.type).toBe('order.updated')
    expect(await service.updateStatus('ferreteria-demo', 'ord_x', 'confirmado')).toMatchObject({ ok: false, status: 404 })
  })

  it('filtra y calcula indicadores del día sin contar cancelados', async () => {
    const { service } = setup()
    const a = await service.create(draft(), PUBLIC)
    await service.create(draft({ checkout: { name: 'Beto', mode: 'pickup', address: '', note: '' } }), PUBLIC)
    if (!a.ok) throw new Error('no creado')
    await service.updateStatus('ferreteria-demo', a.value.id, 'cancelado')
    expect((await service.list('ferreteria-demo', { q: 'beto' })).length).toBe(1)
    expect((await service.list('ferreteria-demo', { status: 'cancelado' })).length).toBe(1)
    const stats = await service.stats('ferreteria-demo')
    expect(stats).toMatchObject({ count: 2, total: 6100, averageTicket: 6100 })
    expect(stats.byHour[12]).toBe(2)
    expect(stats.since).toBe(startOfLocalDay(NOON_LIMA, -300))
  })
})

describe('límite de peticiones', () => {
  it('permite ráfaga y luego recarga por minuto', () => {
    const limiter = new RateLimiter(2)
    expect(limiter.take('ip', 0)).toBe(true)
    expect(limiter.take('ip', 0)).toBe(true)
    expect(limiter.take('ip', 0)).toBe(false)
    expect(limiter.take('otra', 0)).toBe(true)
    expect(limiter.take('ip', 30_000)).toBe(true)
  })
})
