import { createHmac, timingSafeEqual } from 'node:crypto'
import { WA_LIMITS, type IncomingBody, type IncomingMessage, type Outgoing } from '../types'

// Adaptador de WhatsApp Cloud API (API oficial de Meta).
// No usar librerías no oficiales: violan las condiciones de WhatsApp y arriesgan el número.

export interface WhatsAppConfig {
  token: string
  phoneNumberId: string
  apiVersion: string
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

// Meta firma cada webhook con HMAC-SHA256 del cuerpo crudo usando el App Secret.
export function verifySignature(rawBody: Buffer, header: string | undefined, appSecret: string): boolean {
  if (!header?.startsWith('sha256=') || !appSecret) return false
  const expected = createHmac('sha256', appSecret).update(rawBody).digest('hex')
  const given = header.slice('sha256='.length)
  if (given.length !== expected.length) return false
  return timingSafeEqual(Buffer.from(given, 'hex'), Buffer.from(expected, 'hex'))
}

type Json = Record<string, unknown>
const obj = (v: unknown): Json => (typeof v === 'object' && v !== null ? (v as Json) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)

function bodyOf(message: Json): IncomingBody {
  const type = str(message.type) ?? 'desconocido'
  if (type === 'text') return { kind: 'text', text: str(obj(message.text).body) ?? '' }
  if (type === 'interactive') {
    const interactive = obj(message.interactive)
    const reply = obj(interactive.button_reply ?? interactive.list_reply)
    const id = str(reply.id)
    if (id) return { kind: 'choice', id, title: str(reply.title) }
  }
  // Respuesta rápida de una plantilla.
  if (type === 'button') {
    const button = obj(message.button)
    const id = str(button.payload) ?? str(button.text)
    if (id) return { kind: 'choice', id, title: str(button.text) }
  }
  if (type === 'location') {
    const loc = obj(message.location)
    if (typeof loc.latitude === 'number' && typeof loc.longitude === 'number') {
      return { kind: 'location', latitude: loc.latitude, longitude: loc.longitude, name: str(loc.name), address: str(loc.address) }
    }
  }
  return { kind: 'unsupported', type }
}

// Convierte el payload del webhook en mensajes normalizados (ignora estados de entrega/lectura).
export function parseWebhook(payload: unknown): IncomingMessage[] {
  const out: IncomingMessage[] = []
  for (const entry of arr(obj(payload).entry)) {
    for (const change of arr(obj(entry).changes)) {
      const value = obj(obj(change).value)
      const names = new Map<string, string>()
      for (const contact of arr(value.contacts)) {
        const c = obj(contact)
        const waId = str(c.wa_id)
        const name = str(obj(c.profile).name)
        if (waId && name) names.set(waId, name)
      }
      for (const raw of arr(value.messages)) {
        const message = obj(raw)
        const from = str(message.from)
        const id = str(message.id)
        if (!from || !id) continue
        out.push({
          chatId: from,
          messageId: id,
          timestamp: Number(str(message.timestamp) ?? 0) * 1000,
          profileName: names.get(from),
          body: bodyOf(message),
        })
      }
    }
  }
  return out
}

// Traduce una respuesta del motor al JSON de la Graph API. Vuelve a recortar por seguridad.
// imageUrl devuelve una URL HTTPS pública (JPG/PNG) o null; sin imagen se envía el texto.
export function toGraphPayload(to: string, out: Outgoing, imageUrl: (key: string) => string | null): Json {
  const base = { messaging_product: 'whatsapp', recipient_type: 'individual', to }
  switch (out.kind) {
    case 'text':
      return { ...base, type: 'text', text: { body: clip(out.text, WA_LIMITS.text), preview_url: false } }
    case 'link':
      return { ...base, type: 'text', text: { body: clip(`${out.text}\n${out.url}`, WA_LIMITS.text), preview_url: true } }
    case 'image': {
      const link = out.imageKey ? imageUrl(out.imageKey) : null
      if (link) return { ...base, type: 'image', image: { link, caption: clip(out.caption, WA_LIMITS.caption) } }
      const text = out.icon ? `${out.icon} ${out.caption}` : out.caption
      return { ...base, type: 'text', text: { body: clip(text, WA_LIMITS.text), preview_url: false } }
    }
    case 'buttons':
      return {
        ...base,
        type: 'interactive',
        interactive: {
          type: 'button',
          ...(out.header ? { header: { type: 'text', text: clip(out.header, WA_LIMITS.header) } } : {}),
          body: { text: clip(out.text, WA_LIMITS.interactiveBody) },
          ...(out.footer ? { footer: { text: clip(out.footer, WA_LIMITS.footer) } } : {}),
          action: {
            buttons: out.choices.slice(0, WA_LIMITS.buttons).map((c) => ({
              type: 'reply',
              reply: { id: c.id.slice(0, WA_LIMITS.choiceId), title: clip(c.title, WA_LIMITS.buttonTitle) },
            })),
          },
        },
      }
    case 'list': {
      let remaining: number = WA_LIMITS.listRows
      const sections = out.sections
        .slice(0, WA_LIMITS.listSections)
        .map((s) => {
          const rows = s.rows.slice(0, Math.max(0, remaining))
          remaining -= rows.length
          return {
            title: clip(s.title, WA_LIMITS.sectionTitle),
            rows: rows.map((r) => ({
              id: r.id.slice(0, WA_LIMITS.choiceId),
              title: clip(r.title, WA_LIMITS.rowTitle),
              ...(r.description ? { description: clip(r.description, WA_LIMITS.rowDescription) } : {}),
            })),
          }
        })
        .filter((s) => s.rows.length > 0)
      return {
        ...base,
        type: 'interactive',
        interactive: {
          type: 'list',
          ...(out.header ? { header: { type: 'text', text: clip(out.header, WA_LIMITS.header) } } : {}),
          body: { text: clip(out.text, WA_LIMITS.interactiveBody) },
          ...(out.footer ? { footer: { text: clip(out.footer, WA_LIMITS.footer) } } : {}),
          action: { button: clip(out.button, WA_LIMITS.listButton), sections },
        },
      }
    }
    case 'location':
      return {
        ...base,
        type: 'location',
        location: { latitude: out.latitude, longitude: out.longitude, name: out.name, address: out.address },
      }
  }
}

// Plantilla aprobada en Meta (necesaria para escribir fuera de la ventana de 24 h, p. ej. al administrador).
export function templatePayload(to: string, name: string, language: string, params: string[]): Json {
  return {
    messaging_product: 'whatsapp',
    to,
    type: 'template',
    template: {
      name,
      language: { code: language },
      components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text: clip(text, 1024) })) }],
    },
  }
}

export async function sendToWhatsApp(config: WhatsAppConfig, payload: Json): Promise<void> {
  const res = await fetch(`https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`WhatsApp respondió ${res.status}: ${detail.slice(0, 300)}`)
  }
}
