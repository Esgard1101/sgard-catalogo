import { describe, expect, it } from 'vitest'
import type { CartLine, Checkout, Product, Store } from './types'
import storeJson from './data/ropa-demo.json'
import {
  addItem,
  defaultSelections,
  isOptionSoldOut,
  isProductSoldOut,
  isSoldOut,
  needsConfiguration,
  resolveLines,
  sizeGuideFor,
} from './cart'
import { buildOrderMessage } from './whatsapp'
import { storeSlugFromUrl } from './stores'

const store = storeJson as unknown as Store
const product = (id: string) => store.products.find((p) => p.id === id) as Product

describe('variantes con agotados', () => {
  const luna = product('vestido-luna')

  it('una combinación agotada no afecta a las demás', () => {
    expect(isSoldOut(luna, { talla: 'xl', color: 'esmeralda' })).toBe(true)
    expect(isSoldOut(luna, { talla: 'xl', color: 'vino' })).toBe(false)
    expect(isSoldOut(luna, { talla: 'm', color: 'esmeralda' })).toBe(false)
    expect(isOptionSoldOut(luna, { talla: 'xl', color: 'vino' }, 'color', 'esmeralda')).toBe(true)
  })

  it('una opción con available: false se agota en todas las combinaciones', () => {
    const fiesta = product('vestido-fiesta')
    expect(isSoldOut(fiesta, { talla: 's', color: 'dorado' })).toBe(true)
    expect(isSoldOut(fiesta, { talla: 'm', color: 'plateado' })).toBe(false)
  })

  it('la selección inicial salta a la primera combinación disponible', () => {
    expect(defaultSelections(product('vestido-fiesta'))).toEqual({ talla: 'm', color: 'dorado' })
    expect(defaultSelections(product('sandalia-plataforma'))).toEqual({ talla: '35', color: 'camel' })
  })

  it('un producto queda agotado solo si todas sus combinaciones lo están', () => {
    expect(isProductSoldOut(luna)).toBe(false)
    const todo: Product = { ...luna, soldOut: [{ talla: 's' }, { talla: 'm' }, { talla: 'l' }, { talla: 'xl' }] }
    expect(isProductSoldOut(todo)).toBe(true)
    expect(isProductSoldOut({ ...luna, optionGroups: [] })).toBe(false)
  })

  it('el carrito descarta una línea agotada aunque venga guardada', () => {
    const lines: CartLine[] = [
      { productId: 'vestido-luna', selections: { talla: 'xl', color: 'esmeralda' }, qty: 1 },
      { productId: 'vestido-luna', selections: { talla: 'm', color: 'vino' }, qty: 2 },
    ]
    const resolved = resolveLines(store, lines)
    expect(resolved).toHaveLength(1)
    expect(resolved[0].subtotal).toBe(17800)
  })
})

describe('guía de tallas y galería', () => {
  it('la guía sale de la categoría o del producto', () => {
    expect(sizeGuideFor(store, product('vestido-luna'))?.id).toBe('ropa')
    expect(sizeGuideFor(store, product('jean-mom'))?.id).toBe('jeans')
    expect(sizeGuideFor(store, product('sandalia-plataforma'))?.id).toBe('calzado')
    expect(sizeGuideFor(store, product('cartera-paja'))).toBeUndefined()
  })

  it('galería, guía o agotados abren la hoja del producto', () => {
    expect(needsConfiguration(product('vestido-floral'))).toBe(true)
    expect(needsConfiguration(product('blusa-lino'))).toBe(false)
    expect(needsConfiguration(product('blusa-lino'), store)).toBe(true)
    expect(needsConfiguration(product('cartera-paja'), store)).toBe(false)
  })
})

describe('preset de ropa', () => {
  it('abre en /ropa y arma el mensaje con talla y color', () => {
    expect(storeSlugFromUrl('/ropa')).toBe('ropa-demo')
    let cart: CartLine[] = []
    cart = addItem(cart, { productId: 'vestido-luna', selections: { talla: 'm', color: 'vino' }, qty: 1 })
    const checkout: Checkout = { name: 'Ana', mode: 'delivery', address: 'Calle Falsa 123', zoneId: 'provincias', note: '' }
    const text = buildOrderMessage(store, resolveLines(store, cart), checkout)
    expect(text).toContain('Vestido Luna (Talla: M, Color: Vino)')
    expect(text).toContain('Provincias (envío por agencia)')
  })
})
