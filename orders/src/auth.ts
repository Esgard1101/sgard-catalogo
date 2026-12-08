import type { SupabaseClient } from '@supabase/supabase-js'
import { safeEqual } from './http'

// Decide si un token puede administrar una tienda.
export type AdminAuth = (token: string | null, storeSlug: string) => Promise<boolean>

// Modo local: un único ADMIN_TOKEN para el panel.
export const tokenAuth =
  (adminToken: string): AdminAuth =>
  async (token) =>
    safeEqual(token, adminToken)

const CACHE_MS = 60_000

// Modo Supabase: el panel envía el access token de su sesión; se valida y se busca su membresía.
// Caché corta para no consultar Auth en cada petición (el token expira por sí solo).
export function supabaseAuth(db: SupabaseClient, now: () => number): AdminAuth {
  const cache = new Map<string, { slugs: Set<string>; until: number }>()

  return async (token, storeSlug) => {
    if (!token) return false
    const hit = cache.get(token)
    if (hit && hit.until > now()) return hit.slugs.has(storeSlug)

    const { data, error } = await db.auth.getUser(token)
    if (error || !data.user) return false
    const members = await db.from('store_members').select('store_slug').eq('user_id', data.user.id)
    if (members.error) throw new Error(`[supabase] ${members.error.message}`)
    const slugs = new Set((members.data as { store_slug: string }[]).map((m) => m.store_slug))

    if (cache.size > 500) cache.clear()
    cache.set(token, { slugs, until: now() + CACHE_MS })
    return slugs.has(storeSlug)
  }
}
