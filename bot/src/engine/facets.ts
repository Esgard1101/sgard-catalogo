import type { Product } from '@sgard/core'
import type { ScoredId } from './state'

// Elección de la pregunta que más reduce la incertidumbre entre candidatos.

export const OTHER = '__otro__'
export const MIN_GAIN = 0.5
export const MAX_VALUES = 10

export interface FacetGroup {
  value: string
  ids: string[]
  mass: number
}

export interface FacetChoice {
  key: string
  gain: number
  groups: FacetGroup[]
}

function entropy(ps: number[]): number {
  return ps.reduce((h, p) => (p > 0 ? h - p * Math.log2(p) : h), 0)
}

// Ganancia de información de preguntar por `key`: H(C) − Σ P(v)·H(C|v), con P proporcional al puntaje.
// Los candidatos sin la faceta forman el grupo "otro".
export function facetGain(cands: ScoredId[], products: Map<string, Product>, key: string): FacetChoice | null {
  const total = cands.reduce((sum, c) => sum + c.score, 0)
  if (total <= 0) return null
  const groups = new Map<string, FacetGroup>()
  let present = 0
  for (const c of cands) {
    const v = products.get(c.id)?.facets?.[key]
    if (v !== undefined) present++
    const value = v ?? OTHER
    const g = groups.get(value) ?? { value, ids: [], mass: 0 }
    g.ids.push(c.id)
    g.mass += c.score
    groups.set(value, g)
  }
  if (present < 2 || groups.size < 2 || groups.size > MAX_VALUES) return null
  const score = new Map(cands.map((c) => [c.id, c.score]))
  const hC = entropy(cands.map((c) => c.score / total))
  let hCgivenV = 0
  for (const g of groups.values()) {
    hCgivenV += (g.mass / total) * entropy(g.ids.map((id) => (score.get(id) ?? 0) / g.mass))
  }
  const sorted = [...groups.values()].sort(
    (a, b) =>
      (a.value === OTHER ? 1 : 0) - (b.value === OTHER ? 1 : 0) || b.mass - a.mass || a.value.localeCompare(b.value),
  )
  return { key, gain: hC - hCgivenV, groups: sorted }
}

// Mejor faceta aún no preguntada. Empates: la que tiene pregunta configurada y luego la de menos valores.
export function bestFacet(
  cands: ScoredId[],
  products: Map<string, Product>,
  asked: string[],
  preferred: string[] = [],
): FacetChoice | null {
  const keys: string[] = []
  for (const c of cands) {
    for (const k of Object.keys(products.get(c.id)?.facets ?? {})) {
      if (!keys.includes(k) && !asked.includes(k)) keys.push(k)
    }
  }
  let best: FacetChoice | null = null
  for (const key of keys) {
    const choice = facetGain(cands, products, key)
    if (!choice) continue
    if (!best || choice.gain > best.gain + 1e-9) {
      best = choice
      continue
    }
    if (Math.abs(choice.gain - best.gain) <= 1e-9) {
      const pc = preferred.includes(choice.key) ? 1 : 0
      const pb = preferred.includes(best.key) ? 1 : 0
      if (pc > pb || (pc === pb && choice.groups.length < best.groups.length)) best = choice
    }
  }
  return best && best.gain >= MIN_GAIN ? best : null
}
