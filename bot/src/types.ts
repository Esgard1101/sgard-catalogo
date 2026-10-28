import type { CartLine, DeliveryMode, OrderDraft, Store } from '@sgard/core'
import type { Step } from './engine/state'

export type { Step }

/**
 * Límites de mensajes de WhatsApp Cloud API. El motor los respeta al armar mensajes y el canal
 * vuelve a recortar por seguridad. Revisar contra la documentación vigente de Meta.
 */
export const WA_LIMITS = {
  text: 4096,
  interactiveBody: 1024,
  header: 60,
  footer: 60,
  buttons: 3,
  buttonTitle: 20,
  listRows: 10,
  listSections: 10,
  rowTitle: 24,
  rowDescription: 72,
  listButton: 20,
  sectionTitle: 24,
  caption: 1024,
  choiceId: 200,
} as const

// ===== Entrada normalizada (WhatsApp, simulador u otro canal) =====

export type IncomingBody =
  | { kind: 'text'; text: string }
  | { kind: 'choice'; id: string; title?: string }
  | { kind: 'location'; latitude: number; longitude: number; name?: string; address?: string }
  | { kind: 'unsupported'; type: string }

export interface IncomingMessage {
  chatId: string
  messageId: string
  timestamp: number
  profileName?: string
  body: IncomingBody
}

// ===== Salida agnóstica del canal =====

export interface Choice {
  id: string
  title: string
  description?: string
}

export type Outgoing =
  | { kind: 'text'; text: string }
  // imageKey se resuelve en el canal; si no hay archivo, el canal usa icon + caption.
  | { kind: 'image'; imageKey?: string; icon?: string; caption: string }
  | { kind: 'buttons'; text: string; choices: Choice[]; header?: string; footer?: string }
  | {
      kind: 'list'
      text: string
      button: string
      sections: { title: string; rows: Choice[] }[]
      header?: string
      footer?: string
    }
  | { kind: 'location'; latitude: number; longitude: number; name: string; address: string }
  | { kind: 'link'; text: string; url: string }

// ===== Estado de la conversación (el canal lo guarda tal cual; solo el motor lo interpreta) =====

export interface Session {
  version: 1
  chatId: string
  storeSlug: string
  step: Step
  cart: CartLine[]
  checkout: { name?: string; mode?: DeliveryMode; address?: string; note?: string }
  handoffUntil?: number
  lastMessageIds: string[]
  createdAt: number
  updatedAt: number
}

// ===== Pedido y efectos =====

// El motor arma referencias; el canal agrega canal y teléfono; el microservicio pone precios.
export type OrderRequest = Pick<OrderDraft, 'storeSlug' | 'lines' | 'checkout'>

export interface CreatedOrder {
  id: string
  number: string
}

export type Effect =
  | { kind: 'order_created'; order: CreatedOrder; summary: string }
  | { kind: 'handoff_requested'; reason: string }

export interface EngineResult {
  session: Session
  replies: Outgoing[]
  effects: Effect[]
  // Líneas legibles de cómo decidió el motor (para el simulador y depuración).
  trace: string[]
}

// ===== Comprensión opcional con LLM =====

export type Intent =
  | 'greeting'
  | 'menu'
  | 'browse'
  | 'search'
  | 'info_hours'
  | 'info_location'
  | 'info_delivery'
  | 'info_payment'
  | 'faq'
  | 'view_cart'
  | 'checkout'
  | 'clear_cart'
  | 'remove_item'
  | 'human'
  | 'thanks'
  | 'cancel'
  | 'unknown'

export interface Understanding {
  intent: Intent
  productQuery?: string
  quantity?: number
  faqId?: string
  confidence: number
}

export interface Understander {
  understand(ctx: { store: Store; session: Session; text: string }): Promise<Understanding | null>
}

export interface Answerer {
  // Respuesta breve basada solo en datos de la tienda; null si no corresponde o no sabe.
  answer(ctx: { store: Store; question: string }): Promise<string | null>
}

export interface EngineDeps {
  now: () => number
  createOrder: (request: OrderRequest) => Promise<CreatedOrder>
  understander?: Understander
  answerer?: Answerer
  catalogUrl?: string
}
