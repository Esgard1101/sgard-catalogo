import { WA_LIMITS, type Outgoing } from '../types'

// Desde octubre de 2026 WhatsApp cobra cada mensaje de servicio pasado el cupo gratuito,
// así que se juntan respuestas sin cambiar lo que el cliente lee:
//   texto + texto          → un solo texto
//   texto + botones/lista  → el texto pasa al cuerpo del mensaje interactivo
// Imágenes y ubicaciones no se fusionan.
export function compactReplies(replies: Outgoing[]): Outgoing[] {
  const out: Outgoing[] = []
  for (const reply of replies) {
    const prev = out.at(-1)
    if (prev?.kind === 'text' && reply.kind === 'text') {
      const text = `${prev.text}\n\n${reply.text}`
      if (text.length <= WA_LIMITS.text) {
        out[out.length - 1] = { kind: 'text', text }
        continue
      }
    }
    if (prev?.kind === 'text' && (reply.kind === 'buttons' || reply.kind === 'list')) {
      const text = `${prev.text}\n\n${reply.text}`
      if (text.length <= WA_LIMITS.interactiveBody) {
        out[out.length - 1] = { ...reply, text }
        continue
      }
    }
    out.push(reply)
  }
  return out
}
