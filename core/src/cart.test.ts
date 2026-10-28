import { describe, expect, it } from 'vitest'
import type { Store } from './types'
import storeJson from './data/ferreteria-demo.json'
import { addItem, cartCount, cartTotal, lineKey, parseStoredLines, resolveLines, setQty } from './cart'

const store = storeJson as unknown as Store

describe('carrito', () => {
  it('suma cantidades de la misma variante y separa variantes distintas', () => {
    let lines = addItem([], { productId: 'tubo-pvc-agua', selections: { medida: '1-2' }, qty: 2 })
    lines = addItem(lines, { productId: 'tubo-pvc-agua', selections: { medida: '1-2' }, qty: 3 })
    lines = addItem(lines, { productId: 'tubo-pvc-agua', selections: { medida: '3-4' }, qty: 1 })
    expect(lines).toHaveLength(2)
    expect(lines[0].qty).toBe(5)
  })

  it('la clave no depende del orden de las selecciones', () => {
    const a = lineKey({ productId: 'cable-thw', selections: { calibre: '12', color: 'rojo' } })
    const b = lineKey({ productId: 'cable-thw', selections: { color: 'rojo', calibre: '12' } })
    expect(a).toBe(b)
  })

  it('calcula precio con variantes y total sin errores de coma flotante', () => {
    let lines = addItem([], { productId: 'tubo-pvc-agua', selections: { medida: '3-4' }, qty: 3 })
    lines = addItem(lines, { productId: 'ladrillo-kk', selections: {}, qty: 7 })
    lines = addItem(lines, { productId: 'cable-thw', selections: { calibre: '12', color: 'negro' }, qty: 10 })
    const resolved = resolveLines(store, lines)
    // 3 x 12.40 + 7 x 0.85 + 10 x 2.50
    expect(resolved.map((l) => l.subtotal)).toEqual([3720, 595, 2500])
    expect(cartTotal(resolved)).toBe(6815)
    expect(cartCount(resolved)).toBe(20)
  })

  it('cantidad 0 elimina la línea y se limita a 999', () => {
    let lines = addItem([], { productId: 'martillo-16oz', selections: {}, qty: 1 })
    const key = lineKey(lines[0])
    expect(setQty(lines, key, 5000)[0].qty).toBe(999)
    lines = setQty(lines, key, 0)
    expect(lines).toHaveLength(0)
  })

  it('descarta líneas guardadas con productos u opciones inexistentes', () => {
    const stored = parseStoredLines([
      { productId: 'no-existe', selections: {}, qty: 1 },
      { productId: 'tubo-pvc-agua', selections: { medida: 'xx' }, qty: 1 },
      { productId: 'brocha-3', selections: {}, qty: 2 },
      'basura',
      null,
    ])
    const resolved = resolveLines(store, stored)
    expect(resolved).toHaveLength(1)
    expect(resolved[0].product.id).toBe('brocha-3')
  })
})
