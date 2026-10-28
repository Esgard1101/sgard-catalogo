import { describe, expect, it, vi } from 'vitest'
import type Anthropic from '@anthropic-ai/sdk'
import { getStore } from '@sgard/core'
import { newSession } from '../engine'
import { ClaudeAssistant } from './claude'
import { LlmBudget } from './budget'

const store = getStore('ferreteria-demo')!
const session = newSession('51911', store.slug, 0)

// Cliente falso: devuelve el JSON indicado sin llamar a la API.
function fakeClient(reply: { text?: string; stop_reason?: string }) {
  const create = vi.fn().mockResolvedValue({
    stop_reason: reply.stop_reason ?? 'end_turn',
    stop_details: reply.stop_reason === 'refusal' ? { category: 'cyber' } : null,
    content: reply.text === undefined ? [] : [{ type: 'text', text: reply.text }],
  })
  return { client: { beta: { messages: { create } } } as unknown as Anthropic, create }
}

describe('asistente Claude', () => {
  it('pide salida estructurada con respaldo de servidor y esfuerzo bajo', async () => {
    const { client, create } = fakeClient({
      text: JSON.stringify({ intent: 'search', productQuery: 'tubo agua', quantity: 3, faqId: '', confidence: 0.9 }),
    })
    const assistant = new ClaudeAssistant({ client, log: () => {} })
    const result = await assistant.understand({ store, session, text: 'mándame 3 de esos tubos pa agua' })
    expect(result).toEqual({ intent: 'search', productQuery: 'tubo agua', quantity: 3, faqId: undefined, confidence: 0.9 })
    const params = create.mock.calls[0][0]
    expect(params).toMatchObject({
      model: 'claude-opus-5-5',
      fallbacks: 'default',
      betas: ['server-side-fallback-2026-07-01'],
      output_config: { effort: 'low', format: { type: 'json_schema' } },
    })
    expect(params.messages[0].content).toContain('<mensaje>')
  })

  it('devuelve null ante rechazo, intención desconocida o JSON roto', async () => {
    const log = () => {}
    const refused = new ClaudeAssistant({ client: fakeClient({ stop_reason: 'refusal' }).client, log })
    expect(await refused.understand({ store, session, text: 'x' })).toBeNull()
    const weird = new ClaudeAssistant({
      client: fakeClient({ text: JSON.stringify({ intent: 'hackear', confidence: 1 }) }).client,
      log,
    })
    expect(await weird.understand({ store, session, text: 'x' })).toBeNull()
    const broken = new ClaudeAssistant({ client: fakeClient({ text: '{no' }).client, log })
    expect(await broken.answer({ store, question: 'x' })).toBeNull()
  })

  it('solo responde cuando la respuesta sale de los datos de la tienda', async () => {
    const ok = new ClaudeAssistant({
      client: fakeClient({ text: JSON.stringify({ canAnswer: true, answer: 'Sí, emitimos factura.' }) }).client,
      log: () => {},
    })
    expect(await ok.answer({ store, question: '¿dan factura?' })).toBe('Sí, emitimos factura.')
    const no = new ClaudeAssistant({
      client: fakeClient({ text: JSON.stringify({ canAnswer: false, answer: '' }) }).client,
      log: () => {},
    })
    expect(await no.answer({ store, question: '¿quién ganó el partido?' })).toBeNull()
  })
})

describe('presupuesto de LLM', () => {
  it('corta al superar el tope por chat y hora', async () => {
    const budget = new LlmBudget(2)
    expect([budget.take('a', 0), budget.take('a', 1), budget.take('a', 2), budget.take('b', 2)]).toEqual([true, true, false, true])
    expect(budget.take('a', 3_600_100)).toBe(true)
    const inner = { understand: vi.fn().mockResolvedValue(null), answer: vi.fn().mockResolvedValue('ok') }
    const wrapped = new LlmBudget(1).wrap(inner, 'c', () => 0)
    expect(await wrapped.answer({ store, question: 'x' })).toBe('ok')
    expect(await wrapped.answer({ store, question: 'x' })).toBeNull()
    expect(inner.answer).toHaveBeenCalledTimes(1)
  })
})
