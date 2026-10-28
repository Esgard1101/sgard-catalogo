import { describe, expect, it } from 'vitest'
import type { OrderDraft, Store } from './types'
import storeJson from './data/ferreteria-demo.json'
import { canTransition, formatOrderNumber, nextStatuses, parseOrderDraft, priceDraft } from './orders'

const store = storeJson as unknown as Store
const checkout = { name: 'Ana', mode: 'pickup' as const, address: '', note: '' }

describe('pedidos', () => {
  it('recalcula precios con el catálogo y congela nombres', () => {
    const draft: OrderDraft = {
      storeSlug: store.slug,
      channel: 'catalog',
      lines: [
        { productId: 'tubo-pvc-agua', selections: { medida: '3-4' }, qty: 2 },
        { productId: 'cemento-42', selections: {}, qty: 1 },
      ],
      checkout,
    }
    const priced = priceDraft(store, draft)
    expect(priced.ok).toBe(true)
    if (!priced.ok) return
    expect(priced.total).toBe(2 * 1240 + 3050)
    expect(priced.lines[0]).toMatchObject({ name: 'Tubo PVC agua 5 m', options: ['Medida: 3/4"'], unitPrice: 1240 })
  })

  it('rechaza productos inexistentes, pedido vacío y datos de entrega incompletos', () => {
    const base: OrderDraft = { storeSlug: store.slug, channel: 'catalog', lines: [], checkout }
    expect(priceDraft(store, base).ok).toBe(false)
    expect(priceDraft(store, { ...base, lines: [{ productId: 'x', selections: {}, qty: 1 }] }).ok).toBe(false)
    const delivery = { ...checkout, mode: 'delivery' as const }
    const r = priceDraft(store, { ...base, checkout: delivery, lines: [{ productId: 'brocha-3', selections: {}, qty: 1 }] })
    expect(r.ok).toBe(false)
  })

  it('valida cuerpos no confiables', () => {
    expect(parseOrderDraft(null)).toBeNull()
    expect(parseOrderDraft({ storeSlug: 'x', channel: 'hack', lines: [], checkout: {} })).toBeNull()
    expect(parseOrderDraft({ storeSlug: 'x', channel: 'catalog', lines: [{ productId: 1 }], checkout: {} })).toBeNull()
    const ok = parseOrderDraft({
      storeSlug: 'x',
      channel: 'catalog',
      lines: [{ productId: 'a', qty: 1, selections: { g: 'o', bad: 3 } }],
      checkout: { name: 'Ana\u0007', mode: 'raro' },
      customerPhone: '+51 987-654-321',
    })
    expect(ok?.checkout).toEqual({ name: 'Ana ', mode: 'pickup', address: '', note: '' })
    expect(ok?.lines[0].selections).toEqual({ g: 'o' })
    expect(ok?.customerPhone).toBe('51987654321')
  })

  it('controla transiciones de estado y numeración', () => {
    expect(nextStatuses('nuevo')).toEqual(['confirmado', 'cancelado'])
    expect(canTransition('nuevo', 'entregado')).toBe(false)
    expect(canTransition('listo', 'entregado')).toBe(true)
    expect(canTransition('entregado', 'cancelado')).toBe(false)
    expect(formatOrderNumber(7)).toBe('#0007')
  })
})
