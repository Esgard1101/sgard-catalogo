import type { FaqEntry, GeoPoint, Store } from './types'

// Datos de atención del negocio en un solo lugar (los usan el bot y la portada).
export interface StoreInfo {
  name: string
  hours?: string
  address?: string
  deliveryNote?: string
  payments: string[]
  faq: FaqEntry[]
  location?: GeoPoint
  mapsUrl?: string
}

export function storeInfo(store: Store): StoreInfo {
  return {
    name: store.name,
    hours: store.landing?.hours,
    address: store.landing?.address ?? store.settings.pickupAddress,
    deliveryNote: store.settings.deliveryNote,
    payments: store.settings.payments ?? [],
    faq: store.settings.faq ?? [],
    location: store.settings.location,
    mapsUrl: store.settings.mapsUrl,
  }
}
