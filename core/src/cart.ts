import type { CartLine, CustomField, Option, OptionGroup, Product, ResolvedLine, SizeGuide, Store } from './types'

export const MAX_QTY = 999
export const FIELD_MAX_LENGTH = 120

// ===== Grupos de opciones =====

export function groupBounds(g: OptionGroup): { min: number; max: number } {
  const count = g.options.length
  const min = Math.min(count, Math.max(0, Math.floor(g.min ?? 1)))
  const max = Math.min(count, Math.max(min, 1, Math.floor(g.max ?? 1)))
  return { min, max }
}

export function isMultiGroup(g: OptionGroup): boolean {
  return groupBounds(g).max > 1
}

export function parseSelection(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
}

// Opciones elegidas en un grupo, en el orden del catálogo. null si la selección no es válida.
export function selectedOptions(g: OptionGroup, value: string | undefined): Option[] | null {
  const ids = parseSelection(value)
  if (new Set(ids).size !== ids.length) return null
  const { min, max } = groupBounds(g)
  if (ids.length < min || ids.length > max) return null
  const chosen = g.options.filter((o) => ids.includes(o.id))
  return chosen.length === ids.length ? chosen : null
}

// Valor normalizado (ids en el orden del catálogo) para que la misma elección dé la misma línea.
function normalizedSelection(g: OptionGroup, value: string | undefined): string {
  const ids = parseSelection(value)
  return g.options
    .filter((o) => ids.includes(o.id))
    .map((o) => o.id)
    .join(',')
}

// Cambia la selección de un grupo como lo haría la interfaz: único = reemplaza; múltiple = alterna
// respetando el máximo (si ya está lleno, no agrega).
export function toggleOption(g: OptionGroup, value: string | undefined, optionId: string): string {
  if (!isMultiGroup(g)) return optionId
  const ids = parseSelection(value)
  if (ids.includes(optionId)) return normalizedSelection(g, ids.filter((id) => id !== optionId).join(','))
  if (ids.length >= groupBounds(g).max) return normalizedSelection(g, ids.join(','))
  return normalizedSelection(g, [...ids, optionId].join(','))
}

// ===== Disponibilidad (agotados marcados a mano) =====

// La selección elige una opción agotada o coincide con una combinación agotada.
export function isSoldOut(product: Product, selections: Record<string, string>): boolean {
  for (const g of product.optionGroups ?? []) {
    const ids = parseSelection(selections[g.id])
    if (g.options.some((o) => o.available === false && ids.includes(o.id))) return true
  }
  return (product.soldOut ?? []).some((combo) => {
    const keys = Object.keys(combo)
    return keys.length > 0 && keys.every((k) => parseSelection(selections[k]).includes(combo[k]))
  })
}

const MAX_COMBINATIONS = 500

// Combinaciones de los grupos de selección única obligatoria (talla × color), en el orden del catálogo.
// Los grupos múltiples u opcionales se dejan vacíos. Se corta en MAX_COMBINATIONS.
function singleCombinations(product: Product): Record<string, string>[] {
  let combos: Record<string, string>[] = [{}]
  for (const g of product.optionGroups ?? []) {
    const { min, max } = groupBounds(g)
    if (min !== 1 || max !== 1) continue
    const next: Record<string, string>[] = []
    for (const c of combos) for (const o of g.options) if (next.length < MAX_COMBINATIONS) next.push({ ...c, [g.id]: o.id })
    combos = next
  }
  return combos
}

// Ninguna combinación está disponible: la tarjeta muestra "Agotado".
export function isProductSoldOut(product: Product): boolean {
  return singleCombinations(product).every((c) => isSoldOut(product, c))
}

// Opción de un grupo único que no se puede pedir con el resto de la selección actual.
export function isOptionSoldOut(
  product: Product,
  selections: Record<string, string>,
  groupId: string,
  optionId: string,
): boolean {
  return isSoldOut(product, { ...selections, [groupId]: optionId })
}

function hasAvailability(product: Product): boolean {
  return (product.soldOut?.length ?? 0) > 0 || (product.optionGroups ?? []).some((g) => g.options.some((o) => o.available === false))
}

// ===== Guía de tallas =====

export function sizeGuideFor(store: Pick<Store, 'sizeGuides' | 'categories'>, product: Product): SizeGuide | undefined {
  const id = product.sizeGuide ?? store.categories.find((c) => c.id === product.categoryId)?.sizeGuide
  return id ? store.sizeGuides?.find((g) => g.id === id) : undefined
}

// Productos con extras, texto, galería, guía de tallas o agotados se arman en una hoja antes de agregarlos.
export function needsConfiguration(product: Product, store?: Pick<Store, 'sizeGuides' | 'categories'>): boolean {
  return (
    (product.customFields?.length ?? 0) > 0 ||
    (product.optionGroups ?? []).some(isMultiGroup) ||
    (product.images?.length ?? 0) > 0 ||
    hasAvailability(product) ||
    (store ? Boolean(sizeGuideFor(store, product)) : false)
  )
}

// ===== Campos personalizados =====

function fieldLimit(f: CustomField): number {
  return Math.min(FIELD_MAX_LENGTH, Math.max(1, f.maxLength ?? FIELD_MAX_LENGTH))
}

export function cleanFieldValue(value: unknown, f?: CustomField): string {
  if (typeof value !== 'string') return ''
  const text = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  return text.slice(0, f ? fieldLimit(f) : FIELD_MAX_LENGTH)
}

function cleanFields(raw: unknown): Record<string, string> | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw)) {
    const text = cleanFieldValue(v)
    if (text) out[k] = text
  }
  return Object.keys(out).length ? out : undefined
}

export function fieldErrors(product: Product, fields: Record<string, string> | undefined): string[] {
  return (product.customFields ?? [])
    .filter((f) => f.required && !cleanFieldValue(fields?.[f.id], f))
    .map((f) => `Completa: ${f.label}.`)
}

// ===== Líneas del carrito =====

export function lineKey(line: Pick<CartLine, 'productId' | 'selections' | 'fields'>): string {
  const sel = Object.keys(line.selections)
    .sort()
    .map((g) => `${g}=${line.selections[g]}`)
    .join('&')
  const fields = Object.keys(line.fields ?? {})
    .sort()
    .filter((k) => line.fields![k])
    .map((k) => `${k}=${encodeURIComponent(line.fields![k])}`)
    .join('&')
  let key = sel ? `${line.productId}?${sel}` : line.productId
  if (fields) key += `#${fields}`
  return key
}

function clampQty(qty: number): number {
  if (!Number.isFinite(qty)) return 0
  return Math.min(MAX_QTY, Math.max(0, Math.floor(qty)))
}

function normalizeLine(item: CartLine): CartLine {
  const fields = cleanFields(item.fields)
  const selections = Object.fromEntries(Object.entries(item.selections).filter(([, v]) => v !== ''))
  return fields ? { ...item, selections, fields } : { productId: item.productId, selections, qty: item.qty }
}

export function addItem(lines: CartLine[], item: CartLine): CartLine[] {
  const clean = normalizeLine(item)
  const key = lineKey(clean)
  const qty = clampQty(clean.qty)
  if (qty === 0) return lines
  const existing = lines.find((l) => lineKey(l) === key)
  if (!existing) return [...lines, { ...clean, qty }]
  return lines.map((l) => (l === existing ? { ...l, qty: clampQty(l.qty + qty) } : l))
}

export function setQty(lines: CartLine[], key: string, qty: number): CartLine[] {
  const next = clampQty(qty)
  if (next === 0) return lines.filter((l) => lineKey(l) !== key)
  return lines.map((l) => (lineKey(l) === key ? { ...l, qty: next } : l))
}

// Elección inicial: los grupos obligatorios toman sus primeras opciones; los opcionales quedan vacíos.
// Si esa combinación está agotada, se usa la primera combinación disponible.
export function defaultSelections(product: Product): Record<string, string> {
  const sel: Record<string, string> = {}
  for (const g of product.optionGroups ?? []) {
    const { min } = groupBounds(g)
    if (min > 0) sel[g.id] = g.options
      .slice(0, min)
      .map((o) => o.id)
      .join(',')
  }
  if (!isSoldOut(product, sel)) return sel
  const available = singleCombinations(product).find((c) => !isSoldOut(product, { ...sel, ...c }))
  return available ? { ...sel, ...available } : sel
}

export function unitPrice(product: Product, selections: Record<string, string>): number {
  let price = product.price
  for (const g of product.optionGroups ?? []) {
    const ids = parseSelection(selections[g.id])
    for (const o of g.options) if (ids.includes(o.id)) price += o.priceDelta
  }
  return price
}

// El carrito guarda solo referencias; precios y nombres salen siempre del catálogo vigente.
// Líneas con productos inactivos, eliminados, opciones inválidas o agotadas, o campos obligatorios vacíos
// se descartan.
export function resolveLines(store: Store, lines: CartLine[]): ResolvedLine[] {
  const resolved: ResolvedLine[] = []
  for (const line of lines) {
    const product = store.products.find((p) => p.id === line.productId && p.active)
    if (!product) continue
    const options: ResolvedLine['options'] = []
    let valid = true
    for (const g of product.optionGroups ?? []) {
      const chosen = selectedOptions(g, line.selections[g.id])
      if (!chosen) {
        valid = false
        break
      }
      for (const option of chosen) options.push({ group: g.name, option })
    }
    if (!valid || isSoldOut(product, line.selections) || fieldErrors(product, line.fields).length) continue
    const qty = clampQty(line.qty)
    if (qty === 0) continue
    const fields = (product.customFields ?? [])
      .map((f) => ({ label: f.label, value: cleanFieldValue(line.fields?.[f.id], f) }))
      .filter((f) => f.value)
    const price = unitPrice(product, line.selections)
    resolved.push({
      key: lineKey(line),
      product,
      options,
      fields,
      unitPrice: price,
      qty,
      subtotal: price * qty,
    })
  }
  return resolved
}

// Detalle legible de una línea: "Extras: Globo + Chocolates", 'Dedicatoria: "Te quiero"'.
export function lineDetails(line: Pick<ResolvedLine, 'options' | 'fields'>): string[] {
  const groups = new Map<string, string[]>()
  for (const o of line.options) groups.set(o.group, [...(groups.get(o.group) ?? []), o.option.name])
  const out = [...groups].map(([group, names]) => `${group}: ${names.join(' + ')}`)
  for (const f of line.fields) out.push(`${f.label}: "${f.value}"`)
  return out
}

export function cartTotal(lines: ResolvedLine[]): number {
  return lines.reduce((sum, l) => sum + l.subtotal, 0)
}

export function cartCount(lines: ResolvedLine[]): number {
  return lines.reduce((sum, l) => sum + l.qty, 0)
}

export function parseStoredLines(raw: unknown): CartLine[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(
      (l): l is CartLine =>
        typeof l === 'object' &&
        l !== null &&
        typeof l.productId === 'string' &&
        typeof l.qty === 'number' &&
        typeof l.selections === 'object' &&
        l.selections !== null,
    )
    .map((l) => {
      const fields = cleanFields(l.fields)
      const base = { productId: l.productId, selections: l.selections, qty: l.qty }
      return fields ? { ...base, fields } : base
    })
}
