import type { NumberMention } from './text'

// Estados de la conversación. Solo el motor los interpreta; el canal guarda la sesión tal cual (JSON).

export interface ScoredId {
  id: string
  score: number
}

// Lo que el cliente ya dijo en su mensaje de búsqueda (para no volver a preguntarlo).
export interface Hint {
  terms: string[]
  mentions: NumberMention[]
}

export type Step =
  | { name: 'idle' }
  | { name: 'pick'; candidates: string[]; hint: Hint }
  | { name: 'disambiguate'; query: string; candidates: ScoredId[]; asked: string[]; facet: string; hint: Hint }
  | { name: 'variant'; productId: string; selections: Record<string, string>; hint?: Hint }
  | { name: 'quantity'; productId: string; selections: Record<string, string> }
  | { name: 'checkout_name'; suggested?: string }
  | { name: 'checkout_mode' }
  | { name: 'checkout_address' }
  | { name: 'checkout_confirm' }
