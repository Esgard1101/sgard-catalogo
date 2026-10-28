// Montos siempre en céntimos (enteros) para evitar errores de coma flotante.

export interface Option {
  id: string
  name: string
  priceDelta: number
}

// Fase 0: la interfaz solo maneja grupos de selección única (min 1, max 1).
export interface OptionGroup {
  id: string
  name: string
  options: Option[]
}

export interface Product {
  id: string
  categoryId: string
  name: string
  unit: string
  price: number
  icon: string
  // Clave lógica ("products/tubo-pvc-agua") o URL absoluta. Ver web/src/lib/images.ts.
  image?: string
  description?: string
  badge?: string
  featured?: boolean
  active: boolean
  optionGroups?: OptionGroup[]
  // Campos semánticos para la búsqueda del bot: sinónimos y facetas (faceta → valor).
  tags?: string[]
  facets?: Record<string, string>
}

export interface Category {
  id: string
  name: string
  icon?: string
  image?: string
}

export interface FaqEntry {
  id: string
  question: string
  keywords: string[]
  answer: string
}

export interface GeoPoint {
  latitude: number
  longitude: number
}

export interface StoreSettings {
  pickupAddress?: string
  deliveryNote?: string
  payments?: string[]
  faq?: FaqEntry[]
  location?: GeoPoint
  mapsUrl?: string
}

export interface Highlight {
  icon: string
  title: string
  text: string
}

export interface Promo {
  eyebrow?: string
  title: string
  text?: string
  cta?: string
  categoryId?: string
  image?: string
}

// Portada del negocio antes del catálogo. Todo opcional salvo el titular.
export interface StoreLanding {
  greeting?: string
  headline: string
  subheadline?: string
  cta?: string
  highlights?: Highlight[]
  hours?: string
  address?: string
  heroImage?: string
  promo?: Promo
}

export interface StoreTheme {
  primary: string
  primaryText: string
}

export interface BotSettings {
  greeting?: string
  // Faceta → pregunta para desambiguar ("uso" → "¿Para qué lo vas a usar?").
  facetQuestions?: Record<string, string>
  handoffHours?: number
}

export interface Store {
  slug: string
  name: string
  tagline: string
  demo: boolean
  currency: 'PEN'
  whatsapp: string
  theme: StoreTheme
  landing?: StoreLanding
  settings: StoreSettings
  bot?: BotSettings
  categories: Category[]
  products: Product[]
}

export interface CartLine {
  productId: string
  selections: Record<string, string>
  qty: number
}

export interface ResolvedLine {
  key: string
  product: Product
  options: { group: string; option: Option }[]
  unitPrice: number
  qty: number
  subtotal: number
}

export type DeliveryMode = 'pickup' | 'delivery'

export interface Checkout {
  name: string
  mode: DeliveryMode
  address: string
  note: string
}

// ===== Pedidos (compartidos por catálogo, bot, microservicio y panel) =====

export type OrderChannel = 'catalog' | 'whatsapp' | 'simulator'

export type OrderStatus = 'nuevo' | 'confirmado' | 'preparando' | 'listo' | 'entregado' | 'cancelado'

// Lo que envía un canal. El microservicio recalcula precios con el catálogo vigente.
export interface OrderDraft {
  storeSlug: string
  channel: OrderChannel
  lines: CartLine[]
  checkout: Checkout
  customerPhone?: string
}

// Copia congelada de cada línea al momento del pedido.
export interface OrderLine {
  productId: string
  name: string
  unit: string
  options: string[]
  unitPrice: number
  qty: number
  subtotal: number
}

export interface Order {
  id: string
  number: string
  storeSlug: string
  channel: OrderChannel
  status: OrderStatus
  customer: { name: string; phone?: string }
  mode: DeliveryMode
  address?: string
  note?: string
  lines: OrderLine[]
  total: number
  createdAt: number
  updatedAt: number
  history: { status: OrderStatus; at: number }[]
}
