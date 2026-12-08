// Puertas falsas: funciones PRO que aún no existen. Miden interés real antes de construirlas.
export const PRO_FEATURES = ['bot-ia', 'clientes', 'reportes'] as const
export type ProFeature = (typeof PRO_FEATURES)[number]

// open: tocó la función · submit: dejó su WhatsApp · whatsapp: abrió el chat con ventas.
export const INTEREST_EVENTS = ['open', 'submit', 'whatsapp'] as const
export type InterestEvent = (typeof INTEREST_EVENTS)[number]

export interface Lead {
  // Celular con código de país, solo dígitos (51 + 9 dígitos).
  phone: string
  features: ProFeature[]
  source: string
  createdAt: number
  updatedAt: number
}

export type InterestCounts = Record<ProFeature, Record<InterestEvent, number>>

export const isProFeature = (v: unknown): v is ProFeature => PRO_FEATURES.includes(v as ProFeature)
export const isInterestEvent = (v: unknown): v is InterestEvent => INTEREST_EVENTS.includes(v as InterestEvent)

// Celular peruano: 9 dígitos que empiezan en 9; acepta espacios, guiones y +51.
export function normalizePeruMobile(raw: string): string | null {
  let digits = raw.replace(/\D/g, '')
  if (digits.length === 11 && digits.startsWith('51')) digits = digits.slice(2)
  return /^9\d{8}$/.test(digits) ? `51${digits}` : null
}

// 51926735829 → +51 926 735 829
export function formatPeruMobile(phone: string): string {
  const d = phone.replace(/^51/, '')
  return `+51 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`
}
