import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { getStore } from '@sgard/core'
import { createApp } from './app'
import { loadConfig } from './config'
import { EventHub } from './events'
import { RateLimiter } from './ratelimit'
import { JsonFileOrderRepository } from './repository'
import { OrderService } from './service'

const config = loadConfig()
const hub = new EventHub()
const now = () => Date.now()
const service = new OrderService({
  repo: new JsonFileOrderRepository(join(config.dataDir, 'orders.json')),
  hub,
  getStore,
  now,
  newId: () => `ord_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
  tzOffsetMinutes: config.tzOffsetMinutes,
})
const limiter = new RateLimiter(config.publicRatePerMinute)
const server = createServer(createApp({ config, service, hub, limiter, now }))

server.listen(config.port, () => {
  console.log(`[orders] microservicio de pedidos en http://localhost:${config.port}`)
  console.log(`[orders] CORS: ${config.corsOrigins.join(', ') || '(ninguno)'} · simulador: ${config.allowSimulator ? 'sí' : 'no'}`)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close()
    server.closeAllConnections()
    process.exit(0)
  })
}
