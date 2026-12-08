import { createServer } from 'node:http'
import { createHandler } from './backend'
import { loadConfig } from './config'

const config = loadConfig()
const { handler, backend } = createHandler(config)
const server = createServer(handler)

server.listen(config.port, () => {
  console.log(`[orders] microservicio de pedidos en http://localhost:${config.port} · datos: ${backend.mode}`)
  console.log(`[orders] CORS: ${config.corsOrigins.join(', ') || '(ninguno)'} · simulador: ${config.allowSimulator ? 'sí' : 'no'}`)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close()
    server.closeAllConnections()
    process.exit(0)
  })
}
