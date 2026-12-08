import { describe, expect, it } from 'vitest'
import type { CartLine, Checkout, OptionGroup, Store } from './types'
import storeJson from './data/regalos-demo.json'
import ferreteriaJson from './data/ferreteria-demo.json'
import { DEFAULT_STORE, getStore, storeSlugFromUrl } from './stores'
import {
  addItem,
  defaultSelections,
  fieldErrors,
  lineDetails,
  parseStoredLines,
  resolveLines,
  selectedOptions,
  toggleOption,
  unitPrice,
} from './cart'
import { deliveryDates, formatDeliveryDate, orderTotals, storeCheckoutErrors } from './checkout'
import { parseOrderDraft, priceDraft } from './orders'
import { buildOrderMessage } from './whatsapp'

const store = storeJson as unknown as Store
const ferreteria = ferreteriaJson as unknown as Store
const product = (id: string) => store.products.find((p) => p.id === id)!
const extras = product('ramo-12-rosas').optionGroups!.find((g) => g.id === 'extras') as OptionGroup

// Lunes 07/12/2026, 10:00 en Perú.
const NOW = Date.parse('2026-12-07T15:00:00Z')

const checkout: Checkout = {
  name: 'Ana',
  mode: 'delivery',
  address: 'Calle Los Pinos 123',
  note: '',
  deliveryDate: '2026-12-09',
  deliverySlot: 'manana',
  zoneId: 'pimentel',
  recipientName: 'Rosa',
  recipientPhone: '987 654 321',
}

describe('extras de selección múltiple', () => {
  it('el grupo opcional empieza vacío y el obligatorio con su primera opción', () => {
    expect(defaultSelections(product('ramo-12-rosas'))).toEqual({ color: 'rojas' })
  })

  it('alterna opciones, respeta el máximo y ordena como el catálogo', () => {
    let v = toggleOption(extras, '', 'peluche')
    v = toggleOption(extras, v, 'globo')
    expect(v).toBe('globo,peluche')
    v = toggleOption(extras, v, 'chocolates')
    expect(v).toBe('globo,chocolates,peluche')
    expect(toggleOption(extras, v, 'globo')).toBe('chocolates,peluche')
    const tight: OptionGroup = { ...extras, max: 2 }
    expect(toggleOption(tight, 'globo,chocolates', 'peluche')).toBe('globo,chocolates')
  })

  it('suma el precio de cada extra', () => {
    expect(unitPrice(product('ramo-12-rosas'), { color: 'rojas', extras: 'globo,chocolates' })).toBe(8900 + 900 + 1500)
  })

  it('rechaza ids repetidos, desconocidos o por encima del máximo', () => {
    expect(selectedOptions(extras, 'globo,globo')).toBeNull()
    expect(selectedOptions(extras, 'globo,vino')).toBeNull()
    expect(selectedOptions({ ...extras, max: 1 }, 'globo,chocolates')).toBeNull()
    expect(selectedOptions(extras, '')).toEqual([])
  })
})

describe('campos personalizados', () => {
  it('una dedicatoria distinta crea otra línea del carrito', () => {
    let cart = addItem([], { productId: 'ramo-12-rosas', selections: { color: 'rojas' }, qty: 1, fields: { dedicatoria: 'Para mamá' } })
    cart = addItem(cart, { productId: 'ramo-12-rosas', selections: { color: 'rojas' }, qty: 1, fields: { dedicatoria: 'Para la abuela' } })
    cart = addItem(cart, { productId: 'ramo-12-rosas', selections: { color: 'rojas' }, qty: 1, fields: { dedicatoria: '  Para   mamá ' } })
    expect(cart).toHaveLength(2)
    expect(cart[0].qty).toBe(2)
  })

  it('un campo obligatorio vacío invalida la línea', () => {
    expect(fieldErrors(product('arreglo-condolencias'), {})).toEqual(['Completa: Texto de la cinta.'])
    const lines = resolveLines(store, [{ productId: 'arreglo-condolencias', selections: {}, qty: 1 }])
    expect(lines).toHaveLength(0)
  })

  it('recorta el texto al máximo del campo y limpia lo guardado', () => {
    const [line] = parseStoredLines([
      { productId: 'bouquet-globos', selections: {}, qty: 1, fields: { texto: 'x'.repeat(200), otro: 5 } },
    ])
    expect(line.fields).toEqual({ texto: 'x'.repeat(120) })
    const [resolved] = resolveLines(store, [line])
    expect(resolved.fields[0].value).toHaveLength(30)
  })

  it('el detalle agrupa los extras y muestra la dedicatoria', () => {
    const [l] = resolveLines(store, [
      { productId: 'ramo-12-rosas', selections: { color: 'rosadas', extras: 'globo,peluche' }, qty: 1, fields: { dedicatoria: 'Te quiero' } },
    ])
    expect(lineDetails(l)).toEqual(['Color: Rosadas', 'Extras: Globo corazón + Peluche pequeño', 'Dedicatoria: "Te quiero"'])
  })
})

describe('fecha y franja de entrega', () => {
  it('respeta la anticipación de la tienda y la del producto', () => {
    const ramo = deliveryDates(store, [{ productId: 'ramo-12-rosas' }], NOW)
    expect(ramo[0]).toBe('2026-12-08')
    const desayuno = deliveryDates(store, [{ productId: 'ramo-12-rosas' }, { productId: 'desayuno-clasico' }], NOW)
    expect(desayuno[0]).toBe('2026-12-09')
  })

  it('excluye fechas bloqueadas y no pasa del máximo de días', () => {
    const dates = deliveryDates(store, [], NOW)
    expect(dates).not.toContain('2027-01-01')
    expect(dates.at(-1)).toBe('2027-01-06')
  })

  it('a las 23:30 de Perú ya cuenta como el día siguiente', () => {
    const late = Date.parse('2026-12-08T04:30:00Z') // 07/12 23:30 en Perú
    expect(deliveryDates(store, [], late)[0]).toBe('2026-12-08')
  })

  it('formatea la fecha en corto', () => {
    expect(formatDeliveryDate('2026-12-09')).toBe('mié 09/12')
  })

  it('pide fecha, hora y zona; el bot puede omitir la fecha', () => {
    const lines = [{ productId: 'desayuno-clasico' }]
    expect(storeCheckoutErrors(store, lines, checkout, { now: NOW })).toEqual([])
    const missing = { ...checkout, deliveryDate: undefined, deliverySlot: undefined, zoneId: undefined }
    expect(storeCheckoutErrors(store, lines, missing, { now: NOW })).toEqual([
      'Elige la fecha de entrega.',
      'Elige la hora de entrega.',
      'Elige la zona de entrega.',
    ])
    expect(storeCheckoutErrors(store, lines, { ...checkout, deliveryDate: '2026-12-08' }, { now: NOW })).toEqual([
      'Esa fecha de entrega ya no está disponible. Elige otra.',
    ])
    expect(storeCheckoutErrors(store, lines, { ...missing, zoneId: 'cercado' }, { now: NOW, requireSchedule: false })).toEqual([])
  })

  it('valida el celular de quien recibe', () => {
    expect(storeCheckoutErrors(store, [], { ...checkout, recipientPhone: '123' }, { now: NOW })).toContain(
      'Revisa el celular de quien recibe.',
    )
  })

  it('una tienda sin estos ajustes no pide nada extra', () => {
    expect(storeCheckoutErrors(ferreteria, [], { name: 'Ana', mode: 'delivery', address: 'x', note: '' }, { now: NOW })).toEqual([])
  })
})

describe('mensaje y pedido de regalos', () => {
  const cart: CartLine[] = [
    { productId: 'ramo-12-rosas', selections: { color: 'rojas', extras: 'globo,chocolates' }, qty: 1, fields: { dedicatoria: 'Feliz aniversario' } },
    { productId: 'oso-peluche', selections: { tamano: '50' }, qty: 1 },
  ]
  const lines = resolveLines(store, cart)

  it('suma productos y envío de la zona', () => {
    expect(orderTotals(store, lines, checkout)).toEqual({ products: 11300 + 6500, fee: 1500, total: 19300 })
    expect(orderTotals(store, lines, { ...checkout, mode: 'pickup' }).fee).toBeUndefined()
  })

  it('el mensaje trae extras, dedicatoria, envío, fecha y destinatario', () => {
    const msg = buildOrderMessage(store, lines, checkout)
    expect(msg).toContain('1. Ramo de 12 rosas\n   Color: Rojas\n   Extras: Globo corazón + Chocolates (caja x6)\n   Dedicatoria: "Feliz aniversario"\n   1 ramo x S/ 113.00 = S/ 113.00')
    expect(msg).toContain('2. Oso de peluche (Tamaño: 50 cm)')
    expect(msg).toContain('Productos: S/ 178.00\nEnvío (Pimentel): S/ 15.00\nTotal referencial: S/ 193.00')
    expect(msg).toContain('Fecha de entrega: mié 09/12, 9:00 – 12:00')
    expect(msg).toContain('Recibe: Rosa · 987 654 321')
    expect(msg).toContain('Por favor confirmar stock, pago, fecha y entrega.')
  })

  it('con «Otra zona» el envío queda a coordinar', () => {
    const msg = buildOrderMessage(store, lines, { ...checkout, zoneId: 'otra' })
    expect(msg).toContain('Envío (Otra zona): a coordinar')
    expect(msg).toContain('Total referencial: S/ 178.00 + envío')
  })

  it('el pedido registrado conserva extras, dedicatoria, fecha y envío', () => {
    const draft = parseOrderDraft({ storeSlug: store.slug, channel: 'catalog', lines: cart, checkout })!
    expect(draft.lines[0].fields).toEqual({ dedicatoria: 'Feliz aniversario' })
    expect(draft.checkout.zoneId).toBe('pimentel')
    const priced = priceDraft(store, draft, NOW)
    expect(priced.ok).toBe(true)
    if (!priced.ok) return
    expect(priced.total).toBe(19300)
    expect(priced.lines[0].options).toContain('Dedicatoria: "Feliz aniversario"')
    expect(priced.details).toEqual([
      'Fecha de entrega: mié 09/12, 9:00 – 12:00',
      'Recibe: Rosa · 987 654 321',
      'Envío (Pimentel): S/ 15.00',
    ])
  })

  it('el catálogo no puede registrar sin fecha', () => {
    const draft = parseOrderDraft({ storeSlug: store.slug, channel: 'catalog', lines: cart, checkout: { ...checkout, deliveryDate: '' } })!
    const priced = priceDraft(store, draft, NOW)
    expect(priced.ok).toBe(false)
  })
})

describe('storeSlugFromUrl', () => {
  it('resuelve la ruta corta, el slug y el parámetro', () => {
    expect(storeSlugFromUrl('/regalos')).toBe('regalos-demo')
    expect(storeSlugFromUrl('/regalos/')).toBe('regalos-demo')
    expect(storeSlugFromUrl('/regalos-demo')).toBe('regalos-demo')
    expect(storeSlugFromUrl('/ferreteria')).toBe('ferreteria-demo')
    expect(storeSlugFromUrl('/', '?tienda=regalos-demo')).toBe('regalos-demo')
    expect(storeSlugFromUrl('/regalos', '?tienda=ferreteria-demo')).toBe('ferreteria-demo')
  })
  it('sin ruta usa la tienda por defecto; una ruta desconocida no se confunde', () => {
    expect(storeSlugFromUrl('/')).toBe(DEFAULT_STORE)
    expect(storeSlugFromUrl('/index.html')).toBe(DEFAULT_STORE)
    expect(storeSlugFromUrl('/no-existe')).toBe('no-existe')
    expect(getStore(storeSlugFromUrl('/no-existe'))).toBeNull()
  })
})
