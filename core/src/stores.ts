import type { Store } from './types'
import ferreteriaDemo from './data/ferreteria-demo.json'
import regalosDemo from './data/regalos-demo.json'
import ropaDemo from './data/ropa-demo.json'
import restauranteDemo from './data/restaurante-demo.json'

// Registro de tiendas. Fase 0: JSON en el repositorio. Fase 1: base de datos del microservicio.
const registry: Record<string, Store> = {
  [ferreteriaDemo.slug]: ferreteriaDemo as unknown as Store,
  [regalosDemo.slug]: regalosDemo as unknown as Store,
  [ropaDemo.slug]: ropaDemo as unknown as Store,
  [restauranteDemo.slug]: restauranteDemo as unknown as Store,
}

export const DEFAULT_STORE = ferreteriaDemo.slug

// Tienda que pide la URL: `?tienda=<slug>` tiene prioridad; si no, el primer tramo de la ruta
// (/regalos o /regalos-demo). Sin ruta, la tienda por defecto. Una ruta desconocida se devuelve
// tal cual para que la app muestre "Tienda no encontrada".
export function storeSlugFromUrl(pathname: string, search = ''): string {
  const fromQuery = new URLSearchParams(search).get('tienda')
  if (fromQuery) return fromQuery
  const segment = decodeURIComponent(pathname.split('/').find(Boolean) ?? '')
  if (!segment || segment.endsWith('.html')) return DEFAULT_STORE
  const store = Object.values(registry).find((s) => s.path === segment || s.slug === segment)
  return store?.slug ?? segment
}

export function getStore(slug: string): Store | null {
  return registry[slug] ?? null
}

export function listStores(): Store[] {
  return Object.values(registry)
}
