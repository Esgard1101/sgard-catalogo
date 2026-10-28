import { describe, expect, it } from 'vitest'
import type { Checkout, Store } from './types'
import storeJson from './data/ferreteria-demo.json'
import { addItem, resolveLines } from './cart'
import { buildOrderMessage, buildWhatsAppUrl, checkoutErrors, normalizePhone } from './whatsapp'

const store = storeJson as unknown as Store
const checkout: Checkout = { name: 'Ana Núñez', mode: 'delivery', address: 'Calle 1 #23 & Av. Sol', note: '¿Hay factura?' }

describe('mensaje de WhatsApp', () => {
  const lines = resolveLines(
    store,
    addItem(addItem([], { productId: 'tubo-pvc-agua', selections: { medida: '1' }, qty: 2 }), {
      productId: 'cemento-42',
      selections: {},
      qty: 1,
    }),
  )

  it('incluye productos, variantes, cantidades, total y aviso de confirmación', () => {
    const msg = buildOrderMessage(store, lines, checkout)
    expect(msg).toContain('1. Tubo PVC agua 5 m (Medida: 1")')
    expect(msg).toContain('2 unidad x S/ 18.00 = S/ 36.00')
    expect(msg).toContain('Total referencial: S/ 66.50')
    expect(msg).toContain('Entrega: Delivery a Calle 1 #23 & Av. Sol')
    expect(msg).toContain('Nota: ¿Hay factura?')
    expect(msg).toContain('Por favor confirmar stock, pago y entrega.')
  })

  it('codifica caracteres especiales y saltos de línea en la URL', () => {
    const msg = buildOrderMessage(store, lines, checkout)
    const url = buildWhatsAppUrl('51987654321', msg)
    expect(url.startsWith('https://wa.me/51987654321?text=')).toBe(true)
    expect(url.split('?text=')[1]).not.toMatch(/[\s#&]/)
    const text = new URL(url).searchParams.get('text')
    expect(text).toBe(msg)
  })

  it('valida número y datos obligatorios', () => {
    expect(normalizePhone('+51 987 654 321')).toBe('51987654321')
    expect(normalizePhone('')).toBeNull()
    expect(normalizePhone('123')).toBeNull()
    expect(checkoutErrors({ ...checkout, name: ' ' })).toHaveLength(1)
    expect(checkoutErrors({ ...checkout, address: '' })).toHaveLength(1)
    expect(checkoutErrors({ ...checkout, mode: 'pickup', address: '' })).toHaveLength(0)
  })
})
