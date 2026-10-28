import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { WA_LIMITS } from '../types'
import { parseWebhook, templatePayload, toGraphPayload, verifySignature } from './whatsapp'

const SECRET = 'app-secret-de-prueba'

function webhook(messages: unknown[], contacts: unknown[] = []) {
  return { object: 'whatsapp_business_account', entry: [{ changes: [{ value: { contacts, messages } }] }] }
}

describe('firma del webhook', () => {
  it('acepta la firma correcta y rechaza alteraciones', () => {
    const body = Buffer.from(JSON.stringify(webhook([])))
    const sig = `sha256=${createHmac('sha256', SECRET).update(body).digest('hex')}`
    expect(verifySignature(body, sig, SECRET)).toBe(true)
    expect(verifySignature(Buffer.from(`${body} `), sig, SECRET)).toBe(false)
    expect(verifySignature(body, undefined, SECRET)).toBe(false)
    expect(verifySignature(body, 'sha256=abc', SECRET)).toBe(false)
    expect(verifySignature(body, sig, '')).toBe(false)
  })
})

describe('lectura de mensajes', () => {
  it('normaliza texto, botones, listas, ubicación y tipos no soportados', () => {
    const msgs = parseWebhook(
      webhook(
        [
          { from: '51911', id: 'a', timestamp: '1700000000', type: 'text', text: { body: '¿Tienen llave?' } },
          { from: '51911', id: 'b', timestamp: '1700000001', type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'prod:x', title: 'X' } } },
          { from: '51911', id: 'c', timestamp: '1700000002', type: 'interactive', interactive: { type: 'list_reply', list_reply: { id: 'cat:y', title: 'Y' } } },
          { from: '51911', id: 'd', timestamp: '1700000003', type: 'location', location: { latitude: -6.77, longitude: -79.84, address: 'Calle 1' } },
          { from: '51911', id: 'e', timestamp: '1700000004', type: 'audio', audio: {} },
          { id: 'sin-remitente', type: 'text' },
        ],
        [{ wa_id: '51911', profile: { name: 'Ana' } }],
      ),
    )
    expect(msgs.map((m) => m.body.kind)).toEqual(['text', 'choice', 'choice', 'location', 'unsupported'])
    expect(msgs[0]).toMatchObject({ chatId: '51911', profileName: 'Ana', timestamp: 1700000000000 })
    expect(msgs[1].body).toEqual({ kind: 'choice', id: 'prod:x', title: 'X' })
  })

  it('ignora notificaciones de estado y cuerpos inválidos', () => {
    expect(parseWebhook({ entry: [{ changes: [{ value: { statuses: [{ id: 'x' }] } }] }] })).toEqual([])
    expect(parseWebhook(null)).toEqual([])
    expect(parseWebhook({ entry: 'nada' })).toEqual([])
  })
})

describe('mensajes salientes', () => {
  const noImage = () => null

  it('recorta botones a 3 y títulos a 20 caracteres', () => {
    const p = toGraphPayload('51911', {
      kind: 'buttons',
      text: 'x'.repeat(2000),
      choices: [1, 2, 3, 4].map((i) => ({ id: `o:${i}`, title: `Opción número ${i} muy larga` })),
    }, noImage) as { interactive: { body: { text: string }; action: { buttons: { reply: { title: string } }[] } } }
    expect(p.interactive.action.buttons).toHaveLength(WA_LIMITS.buttons)
    expect(p.interactive.action.buttons.every((b) => b.reply.title.length <= WA_LIMITS.buttonTitle)).toBe(true)
    expect(p.interactive.body.text.length).toBe(WA_LIMITS.interactiveBody)
  })

  it('limita las listas a 10 filas en total', () => {
    const rows = Array.from({ length: 8 }, (_, i) => ({ id: `r${i}`, title: `Fila ${i}`, description: 'd'.repeat(100) }))
    const p = toGraphPayload('51911', {
      kind: 'list',
      text: 'Elige',
      button: 'Ver opciones disponibles hoy',
      sections: [{ title: 'A', rows }, { title: 'B', rows }],
    }, noImage) as { interactive: { action: { button: string; sections: { rows: { description?: string }[] }[] } } }
    const total = p.interactive.action.sections.reduce((n, s) => n + s.rows.length, 0)
    expect(total).toBe(WA_LIMITS.listRows)
    expect(p.interactive.action.button.length).toBeLessThanOrEqual(WA_LIMITS.listButton)
    expect(p.interactive.action.sections[0].rows[0].description?.length).toBe(WA_LIMITS.rowDescription)
  })

  it('envía imagen si hay URL y texto con ícono si no la hay', () => {
    const out = { kind: 'image' as const, imageKey: 'products/x', icon: '🔧', caption: '1️⃣ Llave' }
    expect(toGraphPayload('51911', out, () => 'https://ejemplo.test/img/x.jpg')).toMatchObject({
      type: 'image',
      image: { link: 'https://ejemplo.test/img/x.jpg', caption: '1️⃣ Llave' },
    })
    expect(toGraphPayload('51911', out, noImage)).toMatchObject({ type: 'text', text: { body: '🔧 1️⃣ Llave' } })
  })

  it('arma enlaces, ubicación y plantillas', () => {
    expect(toGraphPayload('51911', { kind: 'link', text: 'Catálogo:', url: 'https://x.test' }, noImage)).toMatchObject({
      text: { body: 'Catálogo:\nhttps://x.test', preview_url: true },
    })
    expect(
      toGraphPayload('51911', { kind: 'location', latitude: 1, longitude: 2, name: 'Tienda', address: 'Calle' }, noImage),
    ).toMatchObject({ type: 'location', location: { latitude: 1, longitude: 2 } })
    expect(templatePayload('51900', 'nuevo_pedido', 'es', ['Pedido #0001'])).toMatchObject({
      type: 'template',
      template: { name: 'nuevo_pedido', language: { code: 'es' } },
    })
  })
})
