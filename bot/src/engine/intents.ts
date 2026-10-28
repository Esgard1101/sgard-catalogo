import type { Store } from '@sgard/core'
import type { Intent } from '../types'
import { fold } from './text'

// Detección de intención por palabras clave, en orden de prioridad. "search" no se decide aquí:
// depende de que el índice encuentre productos.

export interface RuleIntent {
  intent: Intent
  confidence: number
  target?: string
  faqId?: string
  query?: string
}

export function cleanText(text: string): string {
  return fold(text)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const CHECKOUT_SRC =
  '\\b(finalizar|finaliza|finalizo|terminar|eso es todo|es todo|seria todo|enviar (el |mi )?pedido|hacer (el |un |mi )?pedido|confirmar (el |mi )?pedido|cerrar (el )?pedido)\\b'

// Lo que queda de un mensaje de cierre ("quiero hacer un pedido de 3 tubos" → "quiero de 3 tubos").
export function stripCheckout(text: string): string {
  return cleanText(text).replace(new RegExp(CHECKOUT_SRC, 'g'), ' ').replace(/\s+/g, ' ').trim()
}

const FIRST: [Intent, RegExp][] = [
  ['human', /\b(asesora?|humano|operadora?|vendedora?|encargad[oa]|persona|hablar con alguien)\b/],
  ['checkout', new RegExp(CHECKOUT_SRC)],
  ['view_cart', /\b(ver (mi |el )?(pedido|carrito)|mi pedido|mi carrito|carrito|que llevo|resumen)\b/],
  ['clear_cart', /\b(vaciar|vacia (el |mi )?(pedido|carrito)|borrar todo|limpiar (el |mi )?(pedido|carrito)|empezar de nuevo)\b/],
]

// "Cancelar" también significa "pagar" en Perú: solo cuenta al inicio de un mensaje corto.
const CANCEL = /^(cancelar|cancela|cancelalo|cancelar pedido|anular|anula)\b/
const REMOVE = /^(quitar|quita|quitame|quitale|elimina|eliminar|sacar|saca|sacame|borrar|borra|retira|retirar)\b\s*(.*)$/
const MENU = /^(menu|ver menu|menu principal|inicio|opciones|ayuda|empezar|volver|bot|asistente)$/

const LATER: [Intent, RegExp][] = [
  ['browse', /\b(ver productos|ver (el )?catalogo|que (venden|tienen|productos tienen)|categorias|catalogo)\b|^productos?$/],
  ['info_hours', /\b(horarios?|a que hora|hora|horas|abren|abierto|abiertos|cierran|cerrado|atienden|atencion)\b/],
  ['info_location', /\b(donde|ubicacion|ubican|ubicados?|direccion|como llego|local|mapa)\b/],
  ['info_delivery', /\b(delivery|deliverys|envio|envios|envian|despacho|despachan|reparto|reparten|llevan|traen|domicilio)\b/],
  ['info_payment', /\b(pago|pagos|pagar|yape|yapear|plin|tarjetas?|transferencia|efectivo|deposito|aceptan)\b/],
]

const GREETING = /\b(hola|holi|holis|buenas|buenos dias|buenas tardes|buenas noches|hey|alo|saludos)\b/
const THANKS = /\b(gracias|grax|muchas gracias|mil gracias)\b/

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function detectIntent(text: string, store: Store): RuleIntent | null {
  const c = cleanText(text)
  if (!c) return null
  for (const [intent, re] of FIRST) if (re.test(c)) return { intent, confidence: 0.9 }
  if (CANCEL.test(c) && c.split(' ').length <= 4) return { intent: 'cancel', confidence: 0.9 }
  const rm = c.match(REMOVE)
  if (rm) return { intent: 'remove_item', confidence: 0.9, target: rm[2] }
  if (MENU.test(c)) return { intent: 'menu', confidence: 0.9 }
  for (const [intent, re] of LATER) if (re.test(c)) return { intent, confidence: 0.85 }
  for (const f of store.settings.faq ?? []) {
    const hit = f.keywords.some((k) => new RegExp(`\\b${escapeRe(cleanText(k))}(es|s)?\\b`).test(c))
    if (hit) return { intent: 'faq', confidence: 0.85, faqId: f.id }
  }
  if (GREETING.test(c)) return { intent: 'greeting', confidence: 0.8 }
  if (THANKS.test(c)) return { intent: 'thanks', confidence: 0.8 }
  return null
}
