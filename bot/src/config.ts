import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

export interface BotConfig {
  port: number
  storeSlug: string
  catalogUrl?: string
  publicBaseUrl?: string
  imagesDir: string
  dataDir: string
  whatsapp: {
    token: string
    phoneNumberId: string
    verifyToken: string
    appSecret: string
    apiVersion: string
  }
  orders: { url: string; serviceToken: string }
  admin: { phone?: string; template?: string; language: string }
  llm: { enabled: boolean; model: string; effort: 'low' | 'medium' | 'high'; perChatPerHour: number }
  simulator: { enabled: boolean; origins: string[] }
  devAllowUnsigned: boolean
}

export function loadBotConfig(cwd = process.cwd()): BotConfig {
  const envFile = resolve(cwd, '.env')
  if (existsSync(envFile)) process.loadEnvFile(envFile)
  const env = process.env
  const effort = env.CLAUDE_EFFORT
  return {
    port: Number(env.PORT ?? 8788),
    storeSlug: env.STORE_SLUG ?? 'ferreteria-demo',
    catalogUrl: env.CATALOG_URL || undefined,
    publicBaseUrl: env.PUBLIC_BASE_URL || undefined,
    imagesDir: resolve(cwd, env.IMAGES_DIR ?? '../web/src/assets/img'),
    dataDir: resolve(cwd, env.DATA_DIR ?? '.data'),
    whatsapp: {
      token: env.WHATSAPP_TOKEN ?? '',
      phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID ?? '',
      verifyToken: env.WHATSAPP_VERIFY_TOKEN ?? '',
      appSecret: env.WHATSAPP_APP_SECRET ?? '',
      apiVersion: env.WHATSAPP_API_VERSION ?? 'v25.0',
    },
    orders: { url: (env.ORDERS_API_URL ?? 'http://localhost:8787').replace(/\/$/, ''), serviceToken: env.ORDERS_SERVICE_TOKEN ?? '' },
    admin: { phone: env.ADMIN_WHATSAPP || undefined, template: env.ADMIN_TEMPLATE || undefined, language: env.ADMIN_TEMPLATE_LANG ?? 'es' },
    llm: {
      enabled: env.LLM_ENABLED === 'true',
      model: env.CLAUDE_MODEL ?? 'claude-opus-5-5',
      effort: effort === 'medium' || effort === 'high' ? effort : 'low',
      perChatPerHour: Number(env.LLM_CALLS_PER_CHAT_HOUR ?? 20),
    },
    simulator: {
      enabled: env.SIMULATOR_ENABLED === 'true',
      origins: (env.SIMULATOR_ORIGINS ?? 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
    },
    devAllowUnsigned: env.DEV_ALLOW_UNSIGNED === 'true',
  }
}
