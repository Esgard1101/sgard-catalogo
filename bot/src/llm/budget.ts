import type { Answerer, Understander } from '../types'

// Tope de llamadas al LLM por chat y por hora: protege el presupuesto ante abuso o bucles.
// Al agotarse, el motor sigue funcionando solo con reglas.
export class LlmBudget {
  private readonly windows = new Map<string, number[]>()
  private readonly perHour: number

  constructor(perHour: number) {
    this.perHour = perHour
  }

  take(chatId: string, now: number): boolean {
    const since = now - 3_600_000
    const calls = (this.windows.get(chatId) ?? []).filter((t) => t > since)
    const allowed = calls.length < this.perHour
    if (allowed) calls.push(now)
    this.windows.set(chatId, calls)
    return allowed
  }

  // Envuelve el asistente para un chat concreto.
  wrap<T extends Understander & Answerer>(assistant: T, chatId: string, now: () => number): Understander & Answerer {
    return {
      understand: (ctx) => (this.take(chatId, now()) ? assistant.understand(ctx) : Promise.resolve(null)),
      answer: (ctx) => (this.take(chatId, now()) ? assistant.answer(ctx) : Promise.resolve(null)),
    }
  }
}
