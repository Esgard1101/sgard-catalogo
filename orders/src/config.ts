import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

export interface Config {
  port: number
  adminToken: string
  serviceToken: string
  corsOrigins: string[]
  dataDir: string
  allowSimulator: boolean
  publicRatePerMinute: number
  trustProxy: boolean
  tzOffsetMinutes: number
}

// Lee .env si existe (sin sobrescribir variables ya definidas) y valida lo mínimo.
export function loadConfig(cwd = process.cwd()): Config {
  const envFile = resolve(cwd, '.env')
  if (existsSync(envFile)) process.loadEnvFile(envFile)
  const env = process.env

  const adminToken = env.ADMIN_TOKEN ?? ''
  if (adminToken.length < 16) {
    throw new Error('ADMIN_TOKEN debe tener al menos 16 caracteres. Copia .env.example como .env.')
  }
  return {
    port: Number(env.PORT ?? 8787),
    adminToken,
    serviceToken: env.SERVICE_TOKEN ?? '',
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
  }
}
