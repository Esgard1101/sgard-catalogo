import { buildWhatsAppUrl, type InterestEvent, type ProFeature } from '@sgard/core'
import { STORE_SLUG } from './api'

const BASE = ((import.meta.env.VITE_ORDERS_API_URL as string | undefined) ?? 'http://localhost:8787').replace(/\/$/, '')

// Contacto de ventas de SGARD (no de la tienda). Configurable en .env.local.
export const SALES_WHATSAPP = (import.meta.env.VITE_SALES_WHATSAPP as string | undefined) ?? ''
export const SALES_PHONE = (import.meta.env.VITE_SALES_PHONE as string | undefined) ?? ''

export interface ProMeta {
  icon: string
  label: string
  title: string
  pitch: string
  bullets: string[]
}

export const PRO_META: Record<ProFeature, ProMeta> = {
  'bot-ia': {
    icon: '🤖',
    label: 'Bot con IA',
    title: 'Bot de WhatsApp con IA',
    pitch: 'Responde a tus clientes las 24 horas y arma el pedido por ti.',
    bullets: [
      'Contesta precios, horario y ubicación al toque',
      'Muestra fotos de productos y pregunta "¿cuál de estos?"',
      'El pedido llega directo a este panel',
    ],
  },
  clientes: {
    icon: '👥',
    label: 'Clientes',
    title: 'Clientes y recompra',
    pitch: 'Sabe quién te compra, cada cuánto y a quién volver a escribir.',
    bullets: [
      'Historial de pedidos por cliente',
      'Lista de quienes no compran hace tiempo',
      'Mensaje listo para WhatsApp o Instagram',
    ],
  },
  reportes: {
    icon: '📊',
    label: 'Reportes',
    title: 'Reportes y Excel',
    pitch: 'Tus ventas claras, sin armar cuadros a mano.',
    bullets: [
      'Productos más pedidos y horas fuertes',
      'Cierre del día en un toque',
      'Exporta a Excel o PDF',
    ],
  },
}

export function salesWhatsAppUrl(feature: ProFeature): string | null {
  if (!SALES_WHATSAPP) return null
  return buildWhatsAppUrl(
    SALES_WHATSAPP,
    `Hola, vi el panel de SGARD y quiero el 50% de descuento en "${PRO_META[feature].title}".`,
  )
}

// Medición: si falla no interrumpe al usuario.
export function trackInterest(feature: ProFeature, event: Exclude<InterestEvent, 'submit'>): void {
  fetch(`${BASE}/v1/interest/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ feature, event }),
    keepalive: true,
  }).catch(() => {})
}

export async function sendLead(feature: ProFeature, phone: string): Promise<void> {
  let res: Response
  try {
    res = await fetch(`${BASE}/v1/interest/leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ feature, phone, source: STORE_SLUG }),
    })
  } catch {
    throw new Error('No pudimos guardar tu número. Escríbenos por WhatsApp y te atendemos.')
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string }
    throw new Error(body.error ?? 'No pudimos guardar tu número. Intenta de nuevo.')
  }
}
