import type { CartLine, Product, ResolvedLine, Store } from './types'

export const MAX_QTY = 999

export function lineKey(line: Pick<CartLine, 'productId' | 'selections'>): string {
  const sel = Object.keys(line.selections)
    .sort()
    .map((g) => `${g}=${line.selections[g]}`)
    .join('&')
  return sel ? `${line.productId}?${sel}` : line.productId
}

function clampQty(qty: number): number {
  if (!Number.isFinite(qty)) return 0
  return Math.min(MAX_QTY, Math.max(0, Math.floor(qty)))
}

export function addItem(lines: CartLine[], item: CartLine): CartLine[] {
  const key = lineKey(item)
  const qty = clampQty(item.qty)
  if (qty === 0) return lines
  const existing = lines.find((l) => lineKey(l) === key)
  if (!existing) return [...lines, { ...item, qty }]
  return lines.map((l) => (l === existing ? { ...l, qty: clampQty(l.qty + qty) } : l))
}

export function setQty(lines: CartLine[], key: string, qty: number): CartLine[] {
  const next = clampQty(qty)
  if (next === 0) return lines.filter((l) => lineKey(l) !== key)
  return lines.map((l) => (lineKey(l) === key ? { ...l, qty: next } : l))
}

export function defaultSelections(product: Product): Record<string, string> {
  const sel: Record<string, string> = {}
  for (const g of product.optionGroups ?? []) {
    if (g.options[0]) sel[g.id] = g.options[0].id
  }
  return sel
}

export function unitPrice(product: Product, selections: Record<string, string>): number {
  let price = product.price
  for (const g of product.optionGroups ?? []) {
    const opt = g.options.find((o) => o.id === selections[g.id])
    if (opt) price += opt.priceDelta
  }
  return price
}

// El carrito guarda solo referencias; precios y nombres salen siempre del catálogo vigente.
// Líneas con productos inactivos, eliminados u opciones inválidas se descartan.
export function resolveLines(store: Store, lines: CartLine[]): ResolvedLine[] {
  const resolved: ResolvedLine[] = []
  for (const line of lines) {
    const product = store.products.find((p) => p.id === line.productId && p.active)
    if (!product) continue
    const groups = product.optionGroups ?? []
    const options = groups.map((g) => ({
      group: g.name,
      option: g.options.find((o) => o.id === line.selections[g.id]),
    }))
    if (options.some((o) => !o.option)) continue
    const qty = clampQty(line.qty)
    if (qty === 0) continue
    const price = unitPrice(product, line.selections)
    resolved.push({
      key: lineKey(line),
      product,
      options: options.map((o) => ({ group: o.group, option: o.option! })),
      unitPrice: price,
      qty,
      subtotal: price * qty,
    })
  }
  return resolved
}

export function cartTotal(lines: ResolvedLine[]): number {
  return lines.reduce((sum, l) => sum + l.subtotal, 0)
}

export function cartCount(lines: ResolvedLine[]): number {
  return lines.reduce((sum, l) => sum + l.qty, 0)
}

export function parseStoredLines(raw: unknown): CartLine[] {
  if (!Array.isArray(raw)) return []
  return raw.filter(
    (l): l is CartLine =>
      typeof l === 'object' &&
      l !== null &&
      typeof l.productId === 'string' &&
      typeof l.qty === 'number' &&
      typeof l.selections === 'object' &&
      l.selections !== null,
  )
}
