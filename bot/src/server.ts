import { createReadStream } from 'node:fs'
import { createServer, type IncomingMessage as HttpRequest, type ServerResponse } from 'node:http'
import { join } from 'node:path'
import { getStore, type OrderChannel } from '@sgard/core'
import { handleMessage } from './engine'
import { loadBotConfig } from './config'
import { CONTENT_TYPES, findImageFile, imageUrlResolver } from './channels/images'
import { compactReplies } from './channels/compact'
import { parseWebhook, sendToWhatsApp, templatePayload, toGraphPayload, verifySignature } from './channels/whatsapp'
import { ClaudeAssistant } from './llm/claude'
import { LlmBudget } from './llm/budget'
import { FileSessionStore } from './sessions'
import type { CreatedOrder, Effect, EngineDeps, EngineResult, IncomingBody, IncomingMessage, OrderRequest } from './types'

const config = loadBotConfig()
const store = getStore(config.storeSlug)
if (!store) throw new Error(`Tienda ${config.storeSlug} no encontrada`)

const sessions = new FileSessionStore(join(config.dataDir, 'sessions.json'))
const assistant = config.llm.enabled
  ? new ClaudeAssistant({ model: config.llm.model, effort: config.llm.effort })
  : null
const budget = new LlmBudget(config.llm.perChatPerHour)
const imageUrl = imageUrlResolver(config.imagesDir, config.publicBaseUrl, store.slug)
const whatsappReady = Boolean(config.whatsapp.token && config.whatsapp.phoneNumberId)

// Registra el pedido en el microservicio con el token de servicio (canal y teléfono de confianza).
async function createOrder(request: OrderRequest, channel: OrderChannel, phone?: string): Promise<CreatedOrder> {
  const res = await fetch(`${config.orders.url}/v1/stores/${request.storeSlug}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.orders.serviceToken}` },
    body: JSON.stringify({ ...request, channel, customerPhone: phone }),
  })
  const body = (await res.json().catch(() => ({}))) as { order?: CreatedOrder; error?: string; details?: string[] }
  if (!res.ok || !body.order) throw new Error(`pedidos ${res.status}: ${body.error ?? ''} ${(body.details ?? []).join(' ')}`)
  return { id: body.order.id, number: body.order.number }
}

function depsFor(chatId: string, channel: OrderChannel): EngineDeps {
  const now = () => Date.now()
  const llm = assistant ? budget.wrap(assistant, chatId, now) : undefined
  return {
    now,
    createOrder: (request) => createOrder(request, channel, channel === 'whatsapp' ? chatId : undefined),
    understander: llm,
    answerer: llm,
    catalogUrl: config.catalogUrl,
  }
}

// Los mensajes de un mismo chat se procesan en orden (WhatsApp puede entregar varios juntos).
const queues = new Map<string, Promise<unknown>>()
function serial<T>(chatId: string, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(chatId) ?? Promise.resolve()
  const next = previous.catch(() => undefined).then(task)
  queues.set(chatId, next)
  void next.finally(() => {
    if (queues.get(chatId) === next) queues.delete(chatId)
  })
  return next
}

async function processMessage(msg: IncomingMessage, channel: OrderChannel): Promise<EngineResult> {
  return serial(msg.chatId, async () => {
    const session = await sessions.get(msg.chatId)
    const result = await handleMessage(store!, session, msg, depsFor(msg.chatId, channel))
    await sessions.set(result.session)
    return result
  })
}

async function notifyAdmin(effect: Effect, chatId: string): Promise<void> {
  const text =
    effect.kind === 'order_created'
      ? `Nuevo pedido ${effect.order.number} por WhatsApp (+${chatId}).\n${effect.summary}`
      : `El cliente +${chatId} pidió hablar con una persona (${effect.reason}).`
  console.log(`[bot] aviso al administrador: ${text.split('\n')[0]}`)
  if (!whatsappReady || !config.admin.phone || !config.admin.template) return
  // Fuera de la ventana de 24 h solo se puede escribir con una plantilla aprobada.
  await sendToWhatsApp(config.whatsapp, templatePayload(config.admin.phone, config.admin.template, config.admin.language, [text]))
}

async function handleWhatsApp(messages: IncomingMessage[]): Promise<void> {
  for (const msg of messages) {
    try {
      const result = await processMessage(msg, 'whatsapp')
      for (const reply of compactReplies(result.replies)) {
        if (!whatsappReady) {
          console.log(`[bot] WhatsApp sin configurar: respuesta "${reply.kind}" no enviada`)
          continue
        }
        await sendToWhatsApp(config.whatsapp, toGraphPayload(msg.chatId, reply, imageUrl))
      }
      for (const effect of result.effects) await notifyAdmin(effect, msg.chatId).catch((e) => console.error('[bot]', e))
    } catch (error) {
      console.error('[bot] error procesando mensaje', (error as Error).message)
    }
  }
}

// ===== HTTP =====

async function readRaw(req: HttpRequest, limit = 256 * 1024): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > limit) throw new Error('cuerpo demasiado grande')
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks)
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}

function simulatorCors(req: HttpRequest, res: ServerResponse): boolean {
  const origin = req.headers.origin
  if (!origin || !config.simulator.origins.includes(origin)) return false
  res.setHeader('Access-Control-Allow-Origin', origin)
  res.setHeader('Vary', 'Origin')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  return true
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  try {
    if (req.method === 'GET' && url.pathname === '/health') {
      json(res, 200, { ok: true, whatsapp: whatsappReady, llm: Boolean(assistant), simulator: config.simulator.enabled })
      return
    }

    // Verificación del webhook al configurarlo en Meta.
    if (req.method === 'GET' && url.pathname === '/webhook') {
      const ok =
        url.searchParams.get('hub.mode') === 'subscribe' &&
        Boolean(config.whatsapp.verifyToken) &&
        url.searchParams.get('hub.verify_token') === config.whatsapp.verifyToken
      res.writeHead(ok ? 200 : 403, { 'Content-Type': 'text/plain' })
      res.end(ok ? (url.searchParams.get('hub.challenge') ?? '') : 'forbidden')
      return
    }

    if (req.method === 'POST' && url.pathname === '/webhook') {
      const raw = await readRaw(req)
      const signed = verifySignature(raw, req.headers['x-hub-signature-256'] as string | undefined, config.whatsapp.appSecret)
      if (!signed && !config.devAllowUnsigned) {
        res.writeHead(401).end()
        return
      }
      // Meta exige respuesta rápida: se confirma primero y se procesa después.
      res.writeHead(200).end()
      void handleWhatsApp(parseWebhook(JSON.parse(raw.toString('utf8') || '{}')))
      return
    }

    // Imágenes de productos para los mensajes de WhatsApp (solo JPG/PNG, claves validadas).
    const img = url.pathname.match(/^\/img\/([a-z0-9-]+)\/(.+)\.(jpg|jpeg|png)$/)
    if (req.method === 'GET' && img) {
      const file = findImageFile(config.imagesDir, img[1], img[2])
      if (!file || file.ext !== img[3]) {
        res.writeHead(404).end()
        return
      }
      res.writeHead(200, { 'Content-Type': CONTENT_TYPES[file.ext], 'Cache-Control': 'public, max-age=86400' })
      createReadStream(file.path).pipe(res)
      return
    }

    // Simulador del chat (solo demos): misma lógica que WhatsApp, pedidos con canal "simulator".
    if (url.pathname === '/simulate' && config.simulator.enabled) {
      const allowed = simulatorCors(req, res)
      if (req.method === 'OPTIONS') {
        res.writeHead(allowed ? 204 : 403).end()
        return
      }
      if (req.method === 'POST') {
        const body = JSON.parse((await readRaw(req, 16 * 1024)).toString('utf8') || '{}') as {
          chatId?: string
          profileName?: string
          body?: IncomingBody
        }
        if (!body.chatId || !/^[a-z0-9-]{8,64}$/i.test(body.chatId) || !body.body) {
          json(res, 400, { error: 'Solicitud inválida.' })
          return
        }
        const msg: IncomingMessage = {
          chatId: `sim-${body.chatId}`,
          messageId: `sim-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          timestamp: Date.now(),
          profileName: body.profileName?.slice(0, 40),
          body: body.body,
        }
        const result = await processMessage(msg, 'simulator')
        json(res, 200, { replies: compactReplies(result.replies), effects: result.effects, trace: result.trace })
        return
      }
    }

    json(res, 404, { error: 'Ruta no encontrada.' })
  } catch (error) {
    console.error('[bot] error', (error as Error).message)
    if (!res.headersSent) json(res, 500, { error: 'Error interno.' })
  }
})

server.listen(config.port, () => {
  console.log(`[bot] servidor en http://localhost:${config.port} · tienda ${store.slug}`)
  console.log(
    `[bot] WhatsApp: ${whatsappReady ? 'configurado' : 'sin configurar'} · Claude: ${assistant ? config.llm.model : 'desactivado'} · simulador: ${config.simulator.enabled ? 'sí' : 'no'}`,
  )
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void sessions.flush().finally(() => process.exit(0))
  })
}
