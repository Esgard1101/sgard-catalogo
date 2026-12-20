// Montos siempre en céntimos (enteros) para evitar errores de coma flotante.

export interface Option {
  id: string
  name: string
  priceDelta: number
  // false = agotada en todas las combinaciones (la tienda lo marca a mano; no es stock en tiempo real).
  available?: boolean
}

// Por defecto un grupo es de selección única obligatoria (min 1, max 1).
// Con max > 1 es de selección múltiple (extras); con min 0 es opcional.
// En el carrito, una selección múltiple se guarda como ids separados por coma.
export interface OptionGroup {
  id: string
  name: string
  options: Option[]
  min?: number
  max?: number
}

// Texto que el comprador escribe para un producto (dedicatoria, nombre, texto de la torta).
export interface CustomField {
  id: string
  label: string
  placeholder?: string
  maxLength?: number
  required?: boolean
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
  // Fotos adicionales para la galería de la ficha (la principal sigue siendo `image`).
  images?: string[]
  description?: string
  badge?: string
  featured?: boolean
  active: boolean
  optionGroups?: OptionGroup[]
  // Combinaciones agotadas, marcadas a mano: { talla: 'xl', color: 'vino' } agota esa combinación;
  // { talla: 'xs' } agota la talla en todos los colores.
  soldOut?: Record<string, string>[]
  // Guía de tallas propia; si falta, se usa la de la categoría.
  sizeGuide?: string
  customFields?: CustomField[]
  // Horas mínimas de anticipación para este producto (se suma a la regla de la tienda).
  leadHours?: number
  // Campos semánticos para la búsqueda del bot: sinónimos y facetas (faceta → valor).
  tags?: string[]
  facets?: Record<string, string>
}

export interface Category {
  id: string
  name: string
  icon?: string
  image?: string
  // Id de una guía en `Store.sizeGuides`.
  sizeGuide?: string
}

// Tabla de medidas: columnas ("Talla", "Busto", "Cintura") y una fila por talla.
export interface SizeGuide {
  id: string
  name: string
  columns: string[]
  rows: string[][]
  note?: string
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

export interface DeliverySlot {
  id: string
  label: string
}

// Fecha y franja de entrega elegidas por el comprador. La tienda las confirma por WhatsApp.
export interface SchedulingSettings {
  minLeadHours: number
  maxDaysAhead?: number
  slots?: DeliverySlot[]
  // Fechas AAAA-MM-DD sin atención; días de semana cerrados (0 = domingo).
  blockedDates?: string[]
  closedWeekdays?: number[]
  note?: string
}

// fee null = el costo se coordina por WhatsApp.
export interface DeliveryZone {
  id: string
  name: string
  fee: number | null
}

export interface GiftingSettings {
  // Pide nombre y teléfono de quien recibe (opcional para el comprador).
  recipient?: boolean
}

export interface StoreSettings {
  pickupAddress?: string
  deliveryNote?: string
  payments?: string[]
  faq?: FaqEntry[]
  location?: GeoPoint
  mapsUrl?: string
  scheduling?: SchedulingSettings
  deliveryZones?: DeliveryZone[]
  gifting?: GiftingSettings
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
  icon?: string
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
  heroIcon?: string
  searchPlaceholder?: string
  promo?: Promo
}

export interface StoreTheme {
  primary: string
  primaryText: string
  // Color de precios y títulos de acento (tema claro / oscuro). Opcional.
  accent?: string
  accentDark?: string
}

export interface BotSettings {
  greeting?: string
  // Faceta → pregunta para desambiguar ("uso" → "¿Para qué lo vas a usar?").
  facetQuestions?: Record<string, string>
  handoffHours?: number
}

export interface Store {
  slug: string
  // Ruta corta pública: "regalos" → /regalos abre esta tienda.
  path?: string
  name: string
  // Logo (URL o ruta pública, ej. /fogon/logo-mark.svg). Sin logo se muestran las iniciales.
  logo?: string
  tagline: string
  demo: boolean
  currency: 'PEN'
  whatsapp: string
  theme: StoreTheme
  landing?: StoreLanding
  sizeGuides?: SizeGuide[]
  settings: StoreSettings
  bot?: BotSettings
  categories: Category[]
  products: Product[]
}

export interface CartLine {
  productId: string
  selections: Record<string, string>
  qty: number
  // Campos personalizados (CustomField.id → texto).
  fields?: Record<string, string>
}

export interface ResolvedLine {
  key: string
  product: Product
  options: { group: string; option: Option }[]
  fields: { label: string; value: string }[]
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
  // Solo si la tienda los activa en settings.
  deliveryDate?: string
  deliverySlot?: string
  zoneId?: string
  recipientName?: string
  recipientPhone?: string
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
