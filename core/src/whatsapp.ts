import type { Checkout, ResolvedLine, Store } from './types'
import { lineDetails } from './cart'
import { checkoutDetails, feeLine, orderTotals } from './checkout'
import { formatPEN } from './money'

export function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '')
  return /^\d{8,15}$/.test(digits) ? digits : null
}

export function buildOrderMessage(
  store: Store,
  lines: ResolvedLine[],
  checkout: Checkout,
  orderNumber?: string,
): string {
  const out: string[] = [`Hola ${store.name}, quiero hacer este pedido:`]
  if (orderNumber) out.push(`Pedido: ${orderNumber}`)
  out.push('')

  lines.forEach((l, i) => {
    const opts = l.options.map((o) => `${o.group}: ${o.option.name}`)
    // Sin campos personalizados se mantiene el formato de una sola línea: "Producto (Grupo: opción)".
    if (!l.fields.length && new Set(l.options.map((o) => o.group)).size === opts.length) {
      out.push(`${i + 1}. ${l.product.name}${opts.length ? ` (${opts.join(', ')})` : ''}`)
    } else {
      out.push(`${i + 1}. ${l.product.name}`)
      for (const d of lineDetails(l)) out.push(`   ${d}`)
    }
    out.push(`   ${l.qty} ${l.product.unit} x ${formatPEN(l.unitPrice)} = ${formatPEN(l.subtotal)}`)
  })

  const totals = orderTotals(store, lines, checkout)
  const fee = feeLine(store, checkout)
  out.push('')
  if (fee) out.push(`Productos: ${formatPEN(totals.products)}`, fee)
  out.push(`Total referencial: ${formatPEN(totals.total)}${totals.fee === null ? ' + envío' : ''}`, '')
  out.push(`Nombre: ${checkout.name.trim()}`)
  if (checkout.mode === 'delivery') {
    out.push(`Entrega: Delivery a ${checkout.address.trim()}`)
  } else {
    out.push('Entrega: Recojo en tienda')
  }
  out.push(...checkoutDetails(store, checkout))
  const note = checkout.note.trim()
  if (note) out.push(`Nota: ${note}`)
  out.push('', store.settings.scheduling ? 'Por favor confirmar stock, pago, fecha y entrega.' : 'Por favor confirmar stock, pago y entrega.')

  return out.join('\n')
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`
}

export const CHECKOUT_LIMITS = { name: 80, address: 160, note: 300 } as const

export function checkoutErrors(checkout: Checkout): string[] {
  const errors: string[] = []
  if (!checkout.name.trim()) errors.push('Escribe tu nombre.')
  if (checkout.mode === 'delivery' && !checkout.address.trim()) {
    errors.push('Escribe la dirección de entrega.')
  }
  if (checkout.name.length > CHECKOUT_LIMITS.name) errors.push('El nombre es demasiado largo.')
  if (checkout.address.length > CHECKOUT_LIMITS.address) errors.push('La dirección es demasiado larga.')
  if (checkout.note.length > CHECKOUT_LIMITS.note) errors.push('La nota es demasiado larga.')
  return errors
}
