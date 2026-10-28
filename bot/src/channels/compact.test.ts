import { describe, expect, it } from 'vitest'
import { compactReplies } from './compact'

describe('compactación de respuestas', () => {
  it('une textos y lleva el texto previo al cuerpo de botones o listas', () => {
    const out = compactReplies([
      { kind: 'text', text: '¡Hola!' },
      { kind: 'text', text: 'Soy el asistente.' },
      { kind: 'buttons', text: '¿En qué te ayudo?', choices: [{ id: 'a', title: 'A' }] },
    ])
    expect(out).toEqual([
      { kind: 'buttons', text: '¡Hola!\n\nSoy el asistente.\n\n¿En qué te ayudo?', choices: [{ id: 'a', title: 'A' }] },
    ])
  })

  it('no fusiona imágenes ni supera los límites', () => {
    const image = { kind: 'image' as const, caption: '1️⃣ Llave' }
    expect(compactReplies([{ kind: 'text', text: 'Mira:' }, image, image])).toHaveLength(3)
    const long = { kind: 'text' as const, text: 'x'.repeat(1000) }
    const out = compactReplies([long, { kind: 'buttons', text: 'y'.repeat(100), choices: [] }])
    expect(out).toHaveLength(2)
  })
})
