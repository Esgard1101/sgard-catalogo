import { describe, expect, it } from 'vitest'
import type { CartLine, Checkout, Store } from './types'
import storeJson from './data/restaurante-demo.json'
import { addItem, defaultSelections, resolveLines } from './cart'
import { deliveryDates } from './checkout'
import { buildOrderMessage } from './whatsapp'
import { storeSlugFromUrl } from './stores'

const store = storeJson as unknown as Store
const product = (id: string) => store.products.find((p) => p.id === id)!

describe('preset de restaurante', () => {
  it('abre en /restaurante', () => {
    expect(storeSlugFromUrl('/restaurante')).toBe('restaurante-demo')
  })

  it('el menú del día parte del segundo sin recargo y suma el recargo del segundo', () => {
    expect(defaultSelections(product('menu-del-dia'))).toEqual({ entrada: 'sopa', segundo: 'pollo', refresco: 'chicha' })
    const lines = resolveLines(store, [
      { productId: 'menu-del-dia', selections: { entrada: 'causa', segundo: 'pato', refresco: 'maracuya' }, qty: 2 },
    ])
    expect(lines[0].subtotal).toBe(3400)
  })

  it('el vaso de chicha cuesta menos que la jarra', () => {
    const lines = resolveLines(store, [{ productId: 'chicha-morada', selections: { tamano: 'vaso' }, qty: 1 }])
    expect(lines[0].subtotal).toBe(400)
  })

  it('agenda para hoy o mañana', () => {
    const now = Date.parse('2026-12-20T15:00:00Z')
    expect(deliveryDates(store, [], now)).toEqual(['2026-12-20', '2026-12-21'])
  })

  it('arma el mensaje con opciones, indicaciones y envío', () => {
    let cart: CartLine[] = []
    cart = addItem(cart, {
      productId: 'arroz-con-pato',
      selections: { presa: 'pierna', extras: 'criolla' },
      qty: 1,
      fields: { indicaciones: 'sin ají' },
    })
    const checkout: Checkout = {
      name: 'Luis',
      mode: 'delivery',
      address: 'Calle de prueba 123',
      zoneId: 'centro',
      note: '',
      deliveryDate: '2026-12-20',
      deliverySlot: 'ya',
    }
    const text = buildOrderMessage(store, resolveLines(store, cart), checkout)
    expect(text).toContain('Arroz con pato')
    expect(text).toContain('Pierna')
    expect(text).toContain('sin ají')
    expect(text).toContain('Monsefú centro')
  })
})
