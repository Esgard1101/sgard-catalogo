// Datos de demostración para el panel.
//   npm run seed -w @sgard/orders              → crea ~14 pedidos ficticios de las últimas horas
//   npm run seed -w @sgard/orders -- --reset   → borra los pedidos guardados antes de crear
//   npm run seed -w @sgard/orders -- --live    → con el servicio corriendo, envía un pedido nuevo cada 20 s
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { getStore, MAX_QTY, type OrderDraft, type OrderStatus, type Product, type Store } from '@sgard/core'
import { loadConfig } from '../src/config'
import { EventHub } from '../src/events'
import { JsonFileOrderRepository } from '../src/repository'
import { OrderService } from '../src/service'

const STORE = 'ferreteria-demo'
const NAMES = ['Rosa Q.', 'Jorge P.', 'Carmen L.', 'Luis M.', 'Ana T.', 'Pedro S.', 'Milagros R.', 'Víctor C.', 'Elena G.', 'Óscar V.', 'Diana F.', 'Hugo A.']
const ADDRESSES = ['Calle Ejemplo 123 (ficticia)', 'Av. Demo 456 (ficticia)', 'Jr. Muestra 789 (ficticia)']
const NOTES = ['', '', '', 'Llamar al llegar', 'Necesito factura', 'Paso en la tarde']

// PRNG determinista (mulberry32) para que la demo sea reproducible.
function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function randomDraft(store: Store, rand: () => number, channel: OrderDraft['channel']): OrderDraft {
  const pick = <T>(items: T[]) => items[Math.floor(rand() * items.length)]
  const products = store.products.filter((p) => p.active)
  const count = 1 + Math.floor(rand() * 4)
  const chosen = new Map<string, Product>()
  while (chosen.size < count) {
    const p = pick(products)
    chosen.set(p.id, p)
  }
  const qtyFor = (p: Product) =>
    p.id === 'ladrillo-kk' ? 50 + Math.floor(rand() * 151) : p.unit === 'metro' ? 5 + Math.floor(rand() * 26) : 1 + Math.floor(rand() * 5)
  const delivery = rand() < 0.4
  return {
    storeSlug: store.slug,
    channel,
    lines: [...chosen.values()].map((p) => ({
      productId: p.id,
      qty: Math.min(MAX_QTY, qtyFor(p)),
      selections: Object.fromEntries((p.optionGroups ?? []).map((g) => [g.id, pick(g.options).id])),
    })),
    checkout: {
      name: pick(NAMES),
      mode: delivery ? 'delivery' : 'pickup',
      address: delivery ? pick(ADDRESSES) : '',
      note: pick(NOTES),
    },
  }
}

function statusForAge(minutes: number, rand: () => number): OrderStatus[] {
  if (rand() < 0.08 && minutes > 30) return ['cancelado']
  if (minutes < 20) return []
  if (minutes < 45) return ['confirmado']
  if (minutes < 80) return ['confirmado', 'preparando']
  if (minutes < 120) return ['confirmado', 'preparando', 'listo']
  return ['confirmado', 'preparando', 'listo', 'entregado']
}

async function seed(reset: boolean) {
  const config = loadConfig()
  const file = join(config.dataDir, 'orders.json')
  if (reset) await rm(file, { force: true })
  const store = getStore(STORE)
  if (!store) throw new Error('Tienda demo no encontrada')

  const rand = rng(20261025)
  const end = Date.now() - 2 * 60_000
  const start = end - 10 * 3_600_000
  let clock = start
  const service = new OrderService({
    repo: new JsonFileOrderRepository(file),
    hub: new EventHub(),
    getStore,
    now: () => clock,
    newId: () => `ord_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
    tzOffsetMinutes: config.tzOffsetMinutes,
  })

  const times = Array.from({ length: 14 }, () => start + rand() * (end - start)).sort((a, b) => a - b)
  for (const at of times) {
    clock = at
    const channel = rand() < 0.6 ? 'catalog' : 'whatsapp'
    const created = await service.create(randomDraft(store, rand, channel), { trusted: true, allowSimulator: true })
    if (!created.ok) throw new Error(created.error)
    const age = (end - at) / 60_000
    let t = at
    for (const status of statusForAge(age, rand)) {
      t += (8 + rand() * 12) * 60_000
      clock = Math.min(t, end)
      await service.updateStatus(store.slug, created.value.id, status)
    }
  }
  console.log(`[seed] ${times.length} pedidos ficticios guardados en ${file}`)
}

async function live(everySeconds: number) {
  const config = loadConfig()
  const store = getStore(STORE)
  if (!store) throw new Error('Tienda demo no encontrada')
  const rand = rng(Date.now())
  console.log(`[seed] modo en vivo: un pedido cada ${everySeconds} s (Ctrl+C para salir)`)
  const send = async () => {
    const res = await fetch(`http://localhost:${config.port}/v1/stores/${STORE}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(randomDraft(store, rand, 'catalog')),
    })
    const body = (await res.json()) as { order?: { number: string }; error?: string }
    console.log(res.ok ? `[seed] pedido ${body.order?.number} enviado` : `[seed] error ${res.status}: ${body.error}`)
  }
  await send()
  setInterval(() => void send().catch((e) => console.error('[seed]', e.message)), everySeconds * 1000)
}

const args = process.argv.slice(2)
const every = Number(args.find((a) => a.startsWith('--every='))?.split('=')[1] ?? 20)
if (args.includes('--live')) await live(every)
else await seed(args.includes('--reset'))
