import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { getStore } from '@sgard/core'
import { createApp } from './app'
import { supabaseAuth, tokenAuth, type AdminAuth } from './auth'
import type { Config } from './config'
import { EventHub } from './events'
import { JsonFileInterestStore, type InterestRepository } from './interest'
import { RateLimiter } from './ratelimit'
import { JsonFileOrderRepository, type OrderRepository } from './repository'
import { OrderService } from './service'
import { createServiceClient, SupabaseInterestStore, SupabaseOrderRepository } from './supabase'

export interface Backend {
  mode: 'supabase' | 'json'
  repo: OrderRepository
  interest: InterestRepository
  auth: AdminAuth
  // Borra los pedidos de una tienda (solo demo).
  reset: (storeSlug: string) => Promise<void>
}

// Supabase si hay SUPABASE_URL + SUPABASE_SECRET_KEY; si no, archivos JSON locales.
export function createBackend(config: Config, now: () => number): Backend {
  if (config.supabase) {
    const db = createServiceClient(config.supabase.url, config.supabase.secretKey)
    const repo = new SupabaseOrderRepository(db)
    const viaSession = supabaseAuth(db, now)
    const viaToken = config.adminToken ? tokenAuth(config.adminToken) : null
    return {
      mode: 'supabase',
      repo,
      interest: new SupabaseInterestStore(db),
      auth: async (token, slug) => (viaToken ? await viaToken(token, slug) : false) || viaSession(token, slug),
      reset: (slug) => repo.reset(slug),
    }
  }
  const file = join(config.dataDir, 'orders.json')
  return {
    mode: 'json',
    repo: new JsonFileOrderRepository(file),
    interest: new JsonFileInterestStore(join(config.dataDir, 'interest.json')),
    auth: tokenAuth(config.adminToken),
    reset: async () => {
      const { rm } = await import('node:fs/promises')
      await rm(file, { force: true })
    },
  }
}

export const newOrderId = () => `ord_${randomUUID().replace(/-/g, '').slice(0, 16)}`

// Arma el manejador HTTP completo (servidor local o función de Vercel).
export function createHandler(config: Config) {
  const now = () => Date.now()
  const backend = createBackend(config, now)
  const hub = new EventHub()
  const service = new OrderService({
    repo: backend.repo,
    hub,
    getStore,
    now,
    newId: newOrderId,
    tzOffsetMinutes: config.tzOffsetMinutes,
  })
  const handler = createApp({
    config,
    service,
    hub,
    limiter: new RateLimiter(config.publicRatePerMinute),
    interest: backend.interest,
    interestLimiter: new RateLimiter(30),
    auth: backend.auth,
    now,
  })
  return { handler, backend }
}
