import type { Product, Store } from '@sgard/core'
import type { ScoredId } from './state'
import { attributeNumbers, editDistance, numberMentions, terms, type NumberMention } from './text'

// Búsqueda por campos semánticos: BM25F (campos ponderados) + tolerancia a tipeo + filtros por
// cobertura, facetas y opciones mencionadas en el mismo texto.

const K1 = 1.2
const B = 0.75
export const MIN_SCORE = 1
export const RELATIVE_CUTOFF = 0.35
const PREFIX_WEIGHT = 0.8
const FUZZY_WEIGHT = 0.7

export const FIELD_WEIGHTS = { name: 3, tags: 2, facets: 2, category: 1.5, description: 1, options: 1 } as const

interface Doc {
  product: Product
  order: number
  tf: Map<string, number>
  len: number
}

interface Index {
  docs: Doc[]
  byId: Map<string, Product>
  df: Map<string, number>
  avgLen: number
  vocab: string[]
}

const indexes = new WeakMap<Store, Index>()

function buildIndex(store: Store): Index {
  const categories = new Map(store.categories.map((c) => [c.id, c.name]))
  const df = new Map<string, number>()
  const docs: Doc[] = []
  store.products.forEach((product, order) => {
    if (!product.active) return
    const fields: [string, number][] = [
      [product.name, FIELD_WEIGHTS.name],
      [(product.tags ?? []).join(' '), FIELD_WEIGHTS.tags],
      [Object.values(product.facets ?? {}).join(' '), FIELD_WEIGHTS.facets],
      [categories.get(product.categoryId) ?? '', FIELD_WEIGHTS.category],
      [product.description ?? '', FIELD_WEIGHTS.description],
      [(product.optionGroups ?? []).flatMap((g) => g.options.map((o) => o.name)).join(' '), FIELD_WEIGHTS.options],
    ]
    const tf = new Map<string, number>()
    let len = 0
    for (const [text, weight] of fields) {
      const ts = terms(text)
      len += ts.length * weight
      for (const t of ts) tf.set(t, (tf.get(t) ?? 0) + weight)
    }
    for (const t of tf.keys()) df.set(t, (df.get(t) ?? 0) + 1)
    docs.push({ product, order, tf, len })
  })
  const avgLen = docs.reduce((sum, d) => sum + d.len, 0) / Math.max(1, docs.length)
  return { docs, byId: new Map(store.products.map((p) => [p.id, p])), df, avgLen, vocab: [...df.keys()].sort() }
}

function getIndex(store: Store): Index {
  let index = indexes.get(store)
  if (!index) {
    index = buildIndex(store)
    indexes.set(store, index)
  }
  return index
}

export function productById(store: Store, id: string): Product | undefined {
  return getIndex(store).byId.get(id)
}

export function productMap(store: Store): Map<string, Product> {
  return getIndex(store).byId
}

interface Expansion {
  term: string
  weight: number
}

// Término exacto; si no existe: prefijo (escritura incompleta, 4+ letras) o distancia de edición
// ≤ 1 desde 5 letras (≤ 2 desde 8). Con menos letras sobran falsos positivos: "todo" → codo, "poco" → foco.
function expand(term: string, index: Index): Expansion[] {
  if (index.df.has(term)) return [{ term, weight: 1 }]
  if (/\d/.test(term) || term.length < 4) return []
  const prefix = index.vocab.filter((v) => v.startsWith(term)).slice(0, 3)
  if (prefix.length) return prefix.map((v) => ({ term: v, weight: PREFIX_WEIGHT }))
  if (term.length < 5) return []
  const max = term.length >= 8 ? 2 : 1
  let best = max + 1
  let found: string[] = []
  for (const v of index.vocab) {
    if (/\d/.test(v)) continue
    const d = editDistance(term, v, max)
    if (d < best) {
      best = d
      found = [v]
    } else if (d === best) {
      found.push(v)
    }
  }
  return best <= max ? found.map((v) => ({ term: v, weight: FUZZY_WEIGHT })) : []
}

export interface ScoredMatch extends ScoredId {
  matched: number
  order: number
}

export function scoreProducts(store: Store, queryTerms: string[]): ScoredMatch[] {
  const index = getIndex(store)
  const N = index.docs.length
  const results = new Map<string, ScoredMatch>()
  for (const q of new Set(queryTerms)) {
    const expansions = expand(q, index)
    if (!expansions.length) continue
    for (const doc of index.docs) {
      let best = 0
      for (const { term, weight } of expansions) {
        const tf = doc.tf.get(term)
        if (!tf) continue
        const df = index.df.get(term) ?? 0
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5))
        const part = (tf * (K1 + 1)) / (tf + K1 * (1 - B + (B * doc.len) / index.avgLen))
        best = Math.max(best, weight * idf * part)
      }
      if (best <= 0) continue
      const r = results.get(doc.product.id) ?? { id: doc.product.id, score: 0, matched: 0, order: doc.order }
      r.score += best
      r.matched += 1
      results.set(doc.product.id, r)
    }
  }
  return [...results.values()].sort((a, b) => b.score - a.score || a.order - b.order)
}

const valueTermsCache = new Map<string, string[]>()

function valueTerms(value: string): string[] {
  let t = valueTermsCache.get(value)
  if (!t) {
    t = terms(value)
    valueTermsCache.set(value, t)
  }
  return t
}

// "agua" coincide con uso=agua; en valores de varias palabras basta una ("metal" → "madera y metal").
export function facetValueMatches(value: string, queryTerms: string[]): boolean {
  const vt = valueTerms(value)
  if (!vt.length) return false
  return vt.length === 1 ? queryTerms.includes(vt[0]) : vt.some((t) => queryTerms.includes(t))
}

// Opciones del producto que el texto ya menciona: "1/2", "rojo", "de 12" (→ 12 AWG).
export function matchOptions(product: Product, queryTerms: string[], attrNumbers: number[] = []): Record<string, string> {
  const out: Record<string, string> = {}
  for (const g of product.optionGroups ?? []) {
    let best: { id: string; size: number } | null = null
    let tie = false
    for (const o of g.options) {
      const ot = valueTerms(o.name)
      if (!ot.length) continue
      const full = ot.every((t) => queryTerms.includes(t))
      const numeric =
        !full && ot.length === 1 && attrNumbers.some((n) => new RegExp(`^${n}(in|awg)$`).test(ot[0]))
      if (!full && !numeric) continue
      if (!best || ot.length > best.size) {
        best = { id: o.id, size: ot.length }
        tie = false
      } else if (ot.length === best.size) {
        tie = true
      }
    }
    if (best && !tie) out[g.id] = best.id
  }
  return out
}

function applyFacetMentions(store: Store, cands: ScoredId[], queryTerms: string[], notes: string[]): ScoredId[] {
  const byId = productMap(store)
  const keys: string[] = []
  for (const c of cands) for (const k of Object.keys(byId.get(c.id)?.facets ?? {})) if (!keys.includes(k)) keys.push(k)
  let current = cands
  for (const key of keys) {
    const values = new Set(current.map((c) => byId.get(c.id)?.facets?.[key]).filter((v): v is string => !!v))
    const matched = [...values].filter((v) => facetValueMatches(v, queryTerms))
    if (!matched.length) continue
    const next = current.filter((c) => {
      const v = byId.get(c.id)?.facets?.[key]
      return v !== undefined && matched.includes(v)
    })
    if (next.length && next.length < current.length) {
      notes.push(`filtro por faceta ${key}: ${matched.join(', ')} (${current.length} → ${next.length})`)
      current = next
    }
  }
  return current
}

function applyOptionMentions(
  store: Store,
  cands: ScoredId[],
  queryTerms: string[],
  attrNumbers: number[],
  notes: string[],
): ScoredId[] {
  const byId = productMap(store)
  const withOption = cands.filter((c) => {
    const p = byId.get(c.id)
    return p ? Object.keys(matchOptions(p, queryTerms, attrNumbers)).length > 0 : false
  })
  if (withOption.length && withOption.length < cands.length) {
    notes.push(`filtro por opción mencionada (${cands.length} → ${withOption.length})`)
    return withOption
  }
  return cands
}

export interface SearchResult {
  terms: string[]
  mentions: NumberMention[]
  candidates: ScoredId[]
  notes: string[]
}

export function searchProducts(store: Store, text: string): SearchResult {
  const queryTerms = [...new Set(terms(text))]
  const mentions = numberMentions(text)
  const notes: string[] = []
  const empty = { terms: queryTerms, mentions, candidates: [], notes }
  if (!queryTerms.length) return empty
  let scored = scoreProducts(store, queryTerms)
  if (!scored.length || scored[0].score < MIN_SCORE) return empty

  // Cobertura: si algún producto coincide con 2+ términos, quedan solo los que cubren más términos.
  const maxMatched = Math.max(...scored.map((s) => s.matched))
  if (maxMatched >= 2) {
    const before = scored.length
    scored = scored.filter((s) => s.matched === maxMatched)
    if (scored.length < before) notes.push(`cobertura: ${maxMatched} de ${queryTerms.length} términos`)
  }

  const top = scored[0].score
  let cands: ScoredId[] = scored
    .filter((s) => s.score >= Math.max(MIN_SCORE, RELATIVE_CUTOFF * top))
    .map(({ id, score }) => ({ id, score }))
  cands = applyFacetMentions(store, cands, queryTerms, notes)
  cands = applyOptionMentions(store, cands, queryTerms, attributeNumbers(mentions), notes)
  return { terms: queryTerms, mentions, candidates: cands, notes }
}
