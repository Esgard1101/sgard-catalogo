import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

export interface Config {
  port: number
  adminToken: string
  serviceToken: string
  // Dueño de SGARD: lee interesados de las funciones PRO. Vacío = lectura deshabilitada.
  ownerToken: string
  corsOrigins: string[]
  dataDir: string
  allowSimulator: boolean
  publicRatePerMinute: number
  trustProxy: boolean
  tzOffsetMinutes: number
  // Con Supabase los datos viven en Postgres y el panel entra con Supabase Auth.
  supabase: { url: string; secretKey: string } | null
}

// Lee .env si existe (sin sobrescribir variables ya definidas) y valida lo mínimo.
export function loadConfig(cwd = process.cwd()): Config {
  const envFile = resolve(cwd, '.env')
  if (existsSync(envFile)) process.loadEnvFile(envFile)
  const env = process.env

  const supabase =
    env.SUPABASE_URL && env.SUPABASE_SECRET_KEY ? { url: env.SUPABASE_URL, secretKey: env.SUPABASE_SECRET_KEY } : null
  // Sin Supabase el panel entra con ADMIN_TOKEN; con Supabase es opcional (acceso de emergencia/local).
  const adminToken = env.ADMIN_TOKEN ?? ''
  if (!supabase && adminToken.length < 16) {
    throw new Error('ADMIN_TOKEN debe tener al menos 16 caracteres (o configura SUPABASE_URL y SUPABASE_SECRET_KEY).')
  }
  return {
    port: Number(env.PORT ?? 8787),
    adminToken: adminToken.length >= 16 ? adminToken : '',
    serviceToken: env.SERVICE_TOKEN ?? '',
    ownerToken: (env.OWNER_TOKEN ?? '').length >= 16 ? env.OWNER_TOKEN! : '',
    corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:5173,http://localhost:5174')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    dataDir: resolve(cwd, env.DATA_DIR ?? '.data'),
    allowSimulator: env.ALLOW_SIMULATOR === 'true',
    publicRatePerMinute: Number(env.PUBLIC_RATE_PER_MINUTE ?? 10),
    trustProxy: env.TRUST_PROXY === 'true',
    // Perú no usa horario de verano: UTC-5 todo el año.
    tzOffsetMinutes: Number(env.TZ_OFFSET_MINUTES ?? -300),
    supabase,
  }
}
