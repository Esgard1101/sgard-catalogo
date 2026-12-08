import { getStore, type Store } from '@sgard/core'

export { DEFAULT_STORE, storeSlugFromUrl } from '@sgard/core'

// Punto único de lectura del catálogo. Fase 0: datos de @sgard/core. Fase 1: fetch al microservicio.
export async function getCatalog(slug: string): Promise<Store | null> {
  const store = getStore(slug)
  if (!store) return null
  const envPhone = import.meta.env.VITE_WHATSAPP_NUMBER as string | undefined
  return { ...store, whatsapp: envPhone || store.whatsapp }
}
