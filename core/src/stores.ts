import type { Store } from './types'
import ferreteriaDemo from './data/ferreteria-demo.json'

// Registro de tiendas. Fase 0: JSON en el repositorio. Fase 1: base de datos del microservicio.
const registry: Record<string, Store> = {
  [ferreteriaDemo.slug]: ferreteriaDemo as unknown as Store,
}

export const DEFAULT_STORE = ferreteriaDemo.slug

export function getStore(slug: string): Store | null {
  return registry[slug] ?? null
}

export function listStores(): Store[] {
  return Object.values(registry)
}
