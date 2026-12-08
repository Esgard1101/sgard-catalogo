import type { CartLine, Checkout, DeliveryZone, ResolvedLine, Store } from './types'
import { cartTotal } from './cart'
import { formatPEN } from './money'

const DAY = 86_400_000
// Perú no usa horario de verano: UTC−5 todo el año.
export const PERU_OFFSET_MINUTES = -300
export const DEFAULT_MAX_DAYS_AHEAD = 30

export const EXTRA_CHECKOUT_LIMITS = { recipientName: 80, recipientPhone: 20 } as const

const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']

// Fecha local AAAA-MM-DD de un instante.
export function localDateISO(ts: number, offsetMinutes = PERU_OFFSET_MINUTES): string {
  return new Date(ts + offsetMinutes * 60_000).toISOString().slice(0, 10)
}

function weekday(iso: string): number {
  return new Date(`${iso}T00:00:00Z`).getUTCDay()
}

function isISODate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
}

// "mié 24/12"
export function formatDeliveryDate(iso: string): string {
  if (!isISODate(iso)) return iso
  const [, m, d] = iso.split('-')
  return `${WEEKDAYS[weekday(iso)]} ${d}/${m}`
}

// La anticipación es la mayor entre la regla de la tienda y la de cada producto del carrito.
export function leadHours(store: Store, lines: Pick<CartLine, 'productId'>[]): number {
  let hours = store.settings.scheduling?.minLeadHours ?? 0
  for (const l of lines) {
    const p = store.products.find((x) => x.id === l.productId)
    if (p?.leadHours && p.leadHours > hours) hours = p.leadHours
  }
  return Math.max(0, hours)
}

// Fechas que el comprador puede elegir (hora de Perú). Vacío si la tienda no agenda entregas.
export function deliveryDates(
  store: Store,
  lines: Pick<CartLine, 'productId'>[],
  now: number,
  offsetMinutes = PERU_OFFSET_MINUTES,
): string[] {
  const s = store.settings.scheduling
  if (!s) return []
  const blocked = new Set(s.blockedDates ?? [])
  const closed = new Set(s.closedWeekdays ?? [])
  const days = Math.max(1, s.maxDaysAhead ?? DEFAULT_MAX_DAYS_AHEAD)
  // Ventana: desde el primer día que cumple la anticipación hasta hoy + maxDaysAhead.
  const firstISO = localDateISO(now + leadHours(store, lines) * 3_600_000, offsetMinutes)
  const lastISO = localDateISO(now + days * DAY, offsetMinutes)
  const out: string[] = []
  for (let t = Date.parse(`${firstISO}T12:00:00Z`); ; t += DAY) {
    const iso = localDateISO(t, 0)
    if (iso > lastISO) break
    if (!blocked.has(iso) && !closed.has(weekday(iso))) out.push(iso)
  }
  return out
}

export function deliveryZone(store: Store, checkout: Checkout): DeliveryZone | undefined {
  if (checkout.mode !== 'delivery') return undefined
  return store.settings.deliveryZones?.find((z) => z.id === checkout.zoneId)
}

export interface OrderTotals {
  products: number
  // undefined = sin costo de envío en el pedido (recojo o tienda sin zonas); null = a coordinar.
  fee: number | null | undefined
  total: number
}

export function orderTotals(store: Store, lines: ResolvedLine[], checkout: Checkout): OrderTotals {
  const products = cartTotal(lines)
  const zone = deliveryZone(store, checkout)
  const fee = zone ? zone.fee : undefined
  return { products, fee, total: products + (typeof fee === 'number' ? fee : 0) }
}

export interface CheckoutRules {
  now?: number
  // false para canales sin calendario (bot): la fecha se coordina en el chat.
  requireSchedule?: boolean
}

// Validación de lo que la tienda activó en settings (fecha, franja, zona, destinatario).
export function storeCheckoutErrors(
  store: Store,
  lines: Pick<CartLine, 'productId'>[],
  checkout: Checkout,
  rules: CheckoutRules = {},
): string[] {
  const errors: string[] = []
  const s = store.settings
  const requireSchedule = rules.requireSchedule ?? true
  if (s.scheduling && (requireSchedule || checkout.deliveryDate)) {
    const date = checkout.deliveryDate ?? ''
    if (!date) errors.push('Elige la fecha de entrega.')
    else if (!deliveryDates(store, lines, rules.now ?? Date.now()).includes(date)) {
      errors.push('Esa fecha de entrega ya no está disponible. Elige otra.')
    }
    const slots = s.scheduling.slots ?? []
    if (slots.length && (requireSchedule || checkout.deliverySlot)) {
      if (!checkout.deliverySlot) errors.push('Elige la hora de entrega.')
      else if (!slots.some((x) => x.id === checkout.deliverySlot)) errors.push('Esa hora de entrega no existe.')
    }
  }
  if (checkout.mode === 'delivery' && s.deliveryZones?.length && !deliveryZone(store, checkout)) {
    errors.push('Elige la zona de entrega.')
  }
  if (s.gifting?.recipient) {
    const phone = (checkout.recipientPhone ?? '').replace(/\D/g, '')
    if ((checkout.recipientName ?? '').length > EXTRA_CHECKOUT_LIMITS.recipientName) {
      errors.push('El nombre de quien recibe es demasiado largo.')
    }
    if (phone && (phone.length < 9 || phone.length > 15)) errors.push('Revisa el celular de quien recibe.')
  }
  return errors
}

// Líneas de entrega para el mensaje de WhatsApp y la nota del pedido registrado.
export function checkoutDetails(store: Store, checkout: Checkout): string[] {
  const out: string[] = []
  const s = store.settings
  if (s.scheduling && checkout.deliveryDate) {
    const slot = s.scheduling.slots?.find((x) => x.id === checkout.deliverySlot)
    out.push(`Fecha de entrega: ${formatDeliveryDate(checkout.deliveryDate)}${slot ? `, ${slot.label}` : ''}`)
  }
  if (s.gifting?.recipient) {
    const name = (checkout.recipientName ?? '').trim()
    const phone = (checkout.recipientPhone ?? '').trim()
    if (name || phone) out.push(`Recibe: ${[name, phone].filter(Boolean).join(' · ')}`)
  }
  return out
}

// "Envío (Pimentel): S/ 15.00" o "Envío (Otra zona): a coordinar".
export function feeLine(store: Store, checkout: Checkout): string | null {
  const zone = deliveryZone(store, checkout)
  if (!zone) return null
  return `Envío (${zone.name}): ${typeof zone.fee === 'number' ? formatPEN(zone.fee) : 'a coordinar'}`
}
