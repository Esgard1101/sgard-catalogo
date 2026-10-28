import type { OrderChannel, OrderStatus } from '@sgard/core'

export const TZ = 'America/Lima'
export const TZ_OFFSET_MINUTES = -300

export const CHANNELS: OrderChannel[] = ['catalog', 'whatsapp', 'simulator']

export const CHANNEL_META: Record<OrderChannel, { label: string; icon: string; series: string }> = {
  catalog: { label: 'Catálogo', icon: '🛒', series: 'var(--series-1)' },
  whatsapp: { label: 'WhatsApp', icon: '💬', series: 'var(--series-2)' },
  simulator: { label: 'Simulador', icon: '🧪', series: 'var(--series-3)' },
}

type Tone = 'warning' | 'neutral' | 'good' | 'critical'

export const STATUS_META: Record<OrderStatus, { icon: string; tone: Tone; action: string }> = {
  nuevo: { icon: '●', tone: 'warning', action: 'Nuevo' },
  confirmado: { icon: '✓', tone: 'neutral', action: 'Confirmar' },
  preparando: { icon: '⏳', tone: 'neutral', action: 'Preparar' },
  listo: { icon: '📦', tone: 'neutral', action: 'Marcar listo' },
  entregado: { icon: '✔', tone: 'good', action: 'Entregar' },
  cancelado: { icon: '✕', tone: 'critical', action: 'Cancelar' },
}

const clockFmt = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false })
const dayFmt = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, day: 'numeric', month: 'short' })

export function clock(ts: number): string {
  return clockFmt.format(ts)
}

export function timeAgo(ts: number, now: number): string {
  const minutes = Math.floor((now - ts) / 60_000)
  if (minutes < 1) return 'ahora'
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `hace ${hours} h`
  return `${dayFmt.format(ts)}, ${clock(ts)}`
}

export function hourLabel(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`
}

const compact = new Intl.NumberFormat('es-PE', { notation: 'compact', maximumFractionDigits: 1 })

export function compactNumber(n: number): string {
  return n < 1000 ? String(n) : compact.format(n)
}
