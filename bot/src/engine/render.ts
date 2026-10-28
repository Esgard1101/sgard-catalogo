import { WA_LIMITS, type Choice, type Outgoing } from '../types'

// Utilidades de redacción y el último filtro que garantiza los límites de WhatsApp.

export const NUM = ['1️⃣', '2️⃣', '3️⃣']

export function trunc(text: string, max: number): string {
  if (text.length <= max) return text
  let out = ''
  for (const ch of text) {
    if (out.length + ch.length > max - 1) break
    out += ch
  }
  return `${out}…`
}

export function capitalize(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text
}

const PLURALS: Record<string, string> = {
  unidad: 'unidades',
  galón: 'galones',
  galon: 'galones',
  kg: 'kg',
  metro: 'metros',
  bolsa: 'bolsas',
  varilla: 'varillas',
}

export function unitPlural(unit: string, n: number): string {
  if (n === 1) return unit
  return PLURALS[unit] ?? (/[aeiou]$/i.test(unit) ? `${unit}s` : `${unit}es`)
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? ''
}

function uniqueChoices(choices: Choice[], titleMax: number, withDescription: number | null): Choice[] {
  const titles = new Set<string>()
  const ids = new Set<string>()
  const out: Choice[] = []
  choices.forEach((c, i) => {
    const id = c.id.slice(0, WA_LIMITS.choiceId)
    if (ids.has(id)) return
    let title = trunc(c.title, titleMax)
    if (titles.has(title)) title = trunc(`${i + 1}. ${c.title}`, titleMax)
    ids.add(id)
    titles.add(title)
    const choice: Choice = { id, title }
    if (withDescription !== null && c.description) choice.description = trunc(c.description, withDescription)
    out.push(choice)
  })
  return out
}

export function enforceLimits(out: Outgoing[]): Outgoing[] {
  return out.flatMap((m): Outgoing[] => {
    switch (m.kind) {
      case 'text':
        return [{ ...m, text: trunc(m.text, WA_LIMITS.text) }]
      case 'image':
        return [{ ...m, caption: trunc(m.caption, WA_LIMITS.caption) }]
      case 'buttons': {
        const choices = uniqueChoices(m.choices, WA_LIMITS.buttonTitle, null).slice(0, WA_LIMITS.buttons)
        if (!choices.length) return [{ kind: 'text', text: trunc(m.text, WA_LIMITS.text) }]
        const msg: Outgoing = { kind: 'buttons', text: trunc(m.text, WA_LIMITS.interactiveBody), choices }
        if (m.header) msg.header = trunc(m.header, WA_LIMITS.header)
        if (m.footer) msg.footer = trunc(m.footer, WA_LIMITS.footer)
        return [msg]
      }
      case 'list': {
        let budget: number = WA_LIMITS.listRows
        const sections = m.sections
          .slice(0, WA_LIMITS.listSections)
          .map((s) => {
            const rows = uniqueChoices(s.rows, WA_LIMITS.rowTitle, WA_LIMITS.rowDescription).slice(0, budget)
            budget -= rows.length
            return { title: trunc(s.title, WA_LIMITS.sectionTitle), rows }
          })
          .filter((s) => s.rows.length > 0)
        if (!sections.length) return [{ kind: 'text', text: trunc(m.text, WA_LIMITS.text) }]
        const msg: Outgoing = {
          kind: 'list',
          text: trunc(m.text, WA_LIMITS.interactiveBody),
          button: trunc(m.button, WA_LIMITS.listButton),
          sections,
        }
        if (m.header) msg.header = trunc(m.header, WA_LIMITS.header)
        if (m.footer) msg.footer = trunc(m.footer, WA_LIMITS.footer)
        return [msg]
      }
      case 'location':
        return [{ ...m, name: trunc(m.name, 100), address: trunc(m.address, 300) }]
      case 'link':
        return [{ ...m, text: trunc(m.text, WA_LIMITS.text - m.url.length - 1) }]
    }
  })
}

// Infracciones de límites (para pruebas y depuración).
export function violations(out: Outgoing[]): string[] {
  const v: string[] = []
  const checkChoices = (choices: Choice[], titleMax: number, descMax: number | null, where: string) => {
    const titles = new Set<string>()
    const ids = new Set<string>()
    for (const c of choices) {
      if (c.title.length > titleMax) v.push(`${where}: título largo «${c.title}»`)
      if (c.id.length > WA_LIMITS.choiceId) v.push(`${where}: id largo`)
      if (descMax !== null && c.description && c.description.length > descMax) v.push(`${where}: descripción larga`)
      if (descMax === null && c.description) v.push(`${where}: los botones no llevan descripción`)
      if (titles.has(c.title)) v.push(`${where}: título repetido «${c.title}»`)
      if (ids.has(c.id)) v.push(`${where}: id repetido «${c.id}»`)
      titles.add(c.title)
      ids.add(c.id)
    }
  }
  for (const m of out) {
    switch (m.kind) {
      case 'text':
        if (m.text.length > WA_LIMITS.text) v.push('texto largo')
        if (!m.text.trim()) v.push('texto vacío')
        break
      case 'image':
        if (m.caption.length > WA_LIMITS.caption) v.push('caption largo')
        break
      case 'buttons':
        if (m.text.length > WA_LIMITS.interactiveBody) v.push('cuerpo de botones largo')
        if (m.choices.length < 1 || m.choices.length > WA_LIMITS.buttons) v.push(`botones: ${m.choices.length}`)
        checkChoices(m.choices, WA_LIMITS.buttonTitle, null, 'botón')
        break
      case 'list': {
        const rows = m.sections.flatMap((s) => s.rows)
        if (m.text.length > WA_LIMITS.interactiveBody) v.push('cuerpo de lista largo')
        if (m.button.length > WA_LIMITS.listButton) v.push('botón de lista largo')
        if (rows.length < 1 || rows.length > WA_LIMITS.listRows) v.push(`filas: ${rows.length}`)
        for (const s of m.sections) if (s.title.length > WA_LIMITS.sectionTitle) v.push('título de sección largo')
        checkChoices(rows, WA_LIMITS.rowTitle, WA_LIMITS.rowDescription, 'fila')
        break
      }
      case 'location':
      case 'link':
        break
    }
  }
  return v
}
