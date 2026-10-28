import type { Checkout, Product, ResolvedLine, Store } from '@sgard/core'
import { addItem, buildOrderMessage, cartTotal, formatPEN, resolveLines, setQty, storeInfo } from '@sgard/core'
import type { Choice, Effect, EngineDeps, EngineResult, IncomingBody, IncomingMessage, Outgoing, Session } from '../types'
import type { Hint, ScoredId } from './state'
import { detectIntent, stripCheckout, type RuleIntent } from './intents'
import { facetValueMatches, matchOptions, productById, productMap, searchProducts } from './search'
import { bestFacet, OTHER, type FacetChoice } from './facets'
import { attributeNumbers, fold, numberMentions, pickQuantity, terms } from './text'
import { capitalize, enforceLimits, firstName, NUM, trunc, unitPlural } from './render'

export { violations } from './render'
export { searchProducts } from './search'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const STEP_TTL = 24 * HOUR
const CART_TTL = 48 * HOUR
const MAX_IDS = 20
const LLM_MIN_CONFIDENCE = 0.6
const MAX_FACET_QUESTIONS = 2

interface Ctx {
  store: Store
  s: Session
  msg: IncomingMessage
  deps: EngineDeps
  now: number
  out: Outgoing[]
  effects: Effect[]
  trace: string[]
  greeted: boolean
}

const MENU_CHOICES: Choice[] = [
  { id: 'menu:products', title: 'Ver productos' },
  { id: 'menu:info', title: 'Horario y ubicación' },
  { id: 'menu:human', title: 'Hablar con alguien' },
]

const AFTER_ADD: Choice[] = [
  { id: 'cart:add_more', title: 'Agregar otro' },
  { id: 'cart:view', title: 'Ver pedido' },
  { id: 'cart:checkout', title: 'Finalizar' },
]

export function newSession(chatId: string, storeSlug: string, now: number): Session {
  return {
    version: 1,
    chatId,
    storeSlug,
    step: { name: 'idle' },
    cart: [],
    checkout: {},
    lastMessageIds: [],
    createdAt: now,
    updatedAt: now,
  }
}

export async function handleMessage(
  store: Store,
  session: Session | null,
  msg: IncomingMessage,
  deps: EngineDeps,
): Promise<EngineResult> {
  if (session && session.lastMessageIds.includes(msg.messageId)) {
    return { session, replies: [], effects: [], trace: [`mensaje repetido (${msg.messageId}): ignorado`] }
  }
  const now = deps.now()
  const s: Session = session ? (JSON.parse(JSON.stringify(session)) as Session) : newSession(msg.chatId, store.slug, now)
  const ctx: Ctx = { store, s, msg, deps, now, out: [], effects: [], trace: [], greeted: false }
  s.lastMessageIds = [...s.lastMessageIds, msg.messageId].slice(-MAX_IDS)
  if (session) expire(ctx)

  if (s.handoffUntil !== undefined) {
    const active = s.handoffUntil > now
    if (active && !wantsBot(msg.body)) {
      ctx.trace.push(`derivado a una persona: el bot no responde (quedan ${Math.ceil((s.handoffUntil - now) / MINUTE)} min)`)
      s.updatedAt = now
      return { session: s, replies: [], effects: [], trace: ctx.trace }
    }
    ctx.trace.push(active ? 'el cliente volvió al asistente' : 'terminó el tiempo de derivación')
    s.handoffUntil = undefined
    if (active) {
      showMenu(ctx, '¡Aquí estoy de nuevo! 🤖 ¿En qué te ayudo?')
      return finish(ctx, false)
    }
  }

  switch (msg.body.kind) {
    case 'text':
      await onText(ctx, msg.body.text)
      break
    case 'choice':
      await onChoice(ctx, msg.body.id)
      break
    case 'location':
      onLocation(ctx, msg.body)
      break
    case 'unsupported':
      ctx.trace.push(`mensaje no soportado: ${msg.body.type}`)
      say(ctx, 'Por ahora solo leo texto. ¿Me lo escribes? 🙏')
      break
  }
  return finish(ctx, !session)
}

function finish(ctx: Ctx, isNew: boolean): EngineResult {
  if (isNew && !ctx.greeted && ctx.out.length) {
    ctx.out.unshift({ kind: 'text', text: `¡Hola! 👋 Soy el asistente de *${ctx.store.name}*.` })
  }
  ctx.s.updatedAt = ctx.now
  return { session: ctx.s, replies: enforceLimits(ctx.out), effects: ctx.effects, trace: ctx.trace }
}

function expire(ctx: Ctx) {
  const idle = ctx.now - ctx.s.updatedAt
  if (idle > CART_TTL) {
    ctx.s.cart = []
    ctx.s.step = { name: 'idle' }
    ctx.trace.push('sesión inactiva más de 48 h: carrito reiniciado')
  } else if (idle > STEP_TTL && ctx.s.step.name !== 'idle') {
    ctx.s.step = { name: 'idle' }
    ctx.trace.push('sesión inactiva más de 24 h: vuelve al inicio')
  }
}

function wantsBot(body: IncomingBody): boolean {
  if (body.kind === 'choice') return body.id === 'menu:main'
  if (body.kind !== 'text') return false
  const f = fold(body.text).replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim()
  return /^(bot|menu|menu principal|asistente|volver al (bot|asistente))$/.test(f)
}

// ===== Salida =====

function say(ctx: Ctx, text: string) {
  ctx.out.push({ kind: 'text', text })
}

function buttons(ctx: Ctx, text: string, choices: Choice[]) {
  ctx.out.push({ kind: 'buttons', text, choices: choices.map(({ id, title }) => ({ id, title })) })
}

function list(ctx: Ctx, text: string, button: string, title: string, rows: Choice[]) {
  ctx.out.push({ kind: 'list', text, button, sections: [{ title, rows }] })
}

function idle(ctx: Ctx) {
  ctx.s.step = { name: 'idle' }
}

// ===== Texto libre =====

const GLOBAL_INTENTS = new Set(['human', 'cancel', 'menu'])

async function onText(ctx: Ctx, raw: string) {
  const text = raw.trim().slice(0, 1000)
  if (!text) {
    notUnderstood(ctx)
    return
  }
  const rule = detectIntent(text, ctx.store)
  ctx.trace.push(`intención (reglas): ${rule ? `${rule.intent} (${rule.confidence})` : 'ninguna'}`)
  if (rule && GLOBAL_INTENTS.has(rule.intent)) {
    await route(ctx, rule, text)
    return
  }
  if (ctx.s.step.name !== 'idle' && (await answerStep(ctx, text, rule))) return
  if (rule && rule.intent !== 'greeting' && rule.intent !== 'thanks') {
    await route(ctx, rule, text)
    return
  }
  if (trySearch(ctx, text)) return
  if (rule) {
    await route(ctx, rule, text)
    return
  }
  if (await tryUnderstander(ctx, text)) return
  if (await tryAnswerer(ctx, text)) return
  if (terms(text).length) noResults(ctx, text)
  else notUnderstood(ctx)
}

async function route(ctx: Ctx, rule: RuleIntent, text: string) {
  switch (rule.intent) {
    case 'human':
      handoff(ctx, 'el cliente pidió hablar con una persona')
      return
    case 'cancel':
      cancelAny(ctx)
      return
    case 'menu':
      showMenu(ctx, '¿En qué te ayudo?')
      return
    case 'browse':
      showCategories(ctx)
      return
    case 'view_cart':
      showCart(ctx)
      return
    case 'checkout':
      if (!validCart(ctx).length) {
        if (repromptPending(ctx)) return
        const rest = stripCheckout(text)
        if (terms(rest).length && trySearch(ctx, rest)) return
      }
      startCheckout(ctx)
      return
    case 'clear_cart':
      clearCart(ctx)
      return
    case 'remove_item':
      removeItem(ctx, rule.target ?? '')
      return
    case 'info_hours':
      infoHours(ctx)
      return
    case 'info_location':
      infoLocation(ctx)
      return
    case 'info_delivery':
      infoDelivery(ctx)
      return
    case 'info_payment':
      infoPayment(ctx)
      return
    case 'faq':
      faq(ctx, rule.faqId)
      return
    case 'greeting':
      showMenu(ctx)
      return
    case 'thanks':
      say(ctx, '¡De nada! 😊 Si necesitas algo más, escríbeme.')
      return
    case 'search': {
      const query = rule.query ?? text
      if (!trySearch(ctx, query)) noResults(ctx, query)
      return
    }
    case 'unknown':
      notUnderstood(ctx)
      return
  }
}

// Respuestas al paso en curso (elegir, variante, cantidad, datos del pedido). false = no aplica.
async function answerStep(ctx: Ctx, text: string, rule: RuleIntent | null): Promise<boolean> {
  const st = ctx.s.step
  const f = fold(text).replace(/[^a-z0-9\s#]/g, ' ').replace(/\s+/g, ' ').trim()
  switch (st.name) {
    case 'pick': {
      const num = f.match(/^(?:el |la |opcion |numero |nro |#)?([1-3])$/)
      if (num) {
        const id = st.candidates[Number(num[1]) - 1]
        if (id) {
          selectProduct(ctx, id, st.hint, false)
          return true
        }
      }
      if (/^(ninguno|ninguna|ninguno de esos|ninguna de esas|otro|otra|no es ninguno|no)$/.test(f)) {
        idle(ctx)
        showCategories(ctx, 'Ok. Cuéntame con otras palabras qué buscas, o elige una categoría:')
        return true
      }
      // Por nombre ("la stilson") o por atributos ("la de pared"); el texto nuevo aporta cantidad y opciones.
      const id = bestByName(ctx, st.candidates, text) ?? onlyMatch(ctx, st.candidates, text)
      if (id) {
        selectProduct(ctx, id, mergeHint(st.hint, text), false)
        return true
      }
      return false
    }
    case 'disambiguate': {
      const q = terms(text)
      const byId = productMap(ctx.store)
      const values = new Set(st.candidates.map((c) => byId.get(c.id)?.facets?.[st.facet] ?? OTHER))
      const matches = [...values].filter((v) => v !== OTHER && facetValueMatches(v, q))
      if (matches.length === 1) {
        applyFacet(ctx, st.facet, matches[0])
        return true
      }
      if (values.has(OTHER) && /^(otro|otra|ninguno|ninguna)$/.test(f)) {
        applyFacet(ctx, st.facet, OTHER)
        return true
      }
      return false
    }
    case 'variant': {
      const p = productById(ctx.store, st.productId)
      const g = p?.optionGroups?.find((grp) => !st.selections[grp.id])
      if (!p || !g) return false
      const nums = numberMentions(text).map((m) => m.value)
      const sel = matchOptions({ ...p, optionGroups: [g] }, terms(text), nums)
      if (!sel[g.id]) return false
      ctx.trace.push(`opción por texto: ${g.name} = ${sel[g.id]}`)
      continueProduct(ctx, p, { ...st.selections, ...sel }, st.hint)
      return true
    }
    case 'quantity': {
      const p = productById(ctx.store, st.productId)
      if (!p) return false
      let qty = pickQuantity(numberMentions(text), p.unit)
      if (!qty && /^(un|una|uno)$/.test(f)) qty = 1
      if (!qty) return false
      addProduct(ctx, p, st.selections, qty)
      return true
    }
    case 'checkout_name': {
      if (rule && rule.intent !== 'greeting') return false
      const name = cleanName(text)
      if (!name) return false
      ctx.s.checkout.name = name
      askMode(ctx)
      return true
    }
    case 'checkout_mode': {
      if (/\b(recojo|recoger|recogo|recojer|tienda|paso|voy)\b/.test(f)) {
        setMode(ctx, 'pickup')
        return true
      }
      if (/\b(delivery|domicilio|envio|enviar|envien|llevar|lleven|traer|casa)\b/.test(f)) {
        setMode(ctx, 'delivery')
        return true
      }
      return false
    }
    case 'checkout_address': {
      if (rule && rule.intent !== 'greeting' && rule.intent !== 'thanks' && rule.intent !== 'info_location') return false
      const address = cleanText(text.replace(/^\s*(mi )?direcci[oó]n( es)?\s*:?\s*/i, '')).slice(0, 160)
      if (address.length < 4) {
        say(ctx, 'La dirección parece incompleta. Escribe calle, número y una referencia.')
        return true
      }
      ctx.s.checkout.address = address
      askConfirm(ctx)
      return true
    }
    case 'checkout_confirm': {
      if (/^(si|sii|confirmar|confirmo|confirma|ok|okey|dale|listo|de acuerdo|correcto|esta bien|perfecto|ya)\b/.test(f)) {
        await confirmOrder(ctx)
        return true
      }
      if (/^(no|nop)\b/.test(f)) {
        cancelCheckout(ctx)
        return true
      }
      if (/\b(editar|cambiar|corregir|modificar)\b/.test(f)) {
        editCheckout(ctx)
        return true
      }
      return false
    }
    case 'idle':
      return false
  }
}

// ===== Botones y listas =====

async function onChoice(ctx: Ctx, id: string) {
  const parts = id.split(':')
  const [kind, a = '', b = '', c = ''] = parts
  ctx.trace.push(`opción elegida: ${id}`)
  switch (kind) {
    case 'menu':
      if (a === 'products') showCategories(ctx)
      else if (a === 'info') infoSummary(ctx)
      else if (a === 'human') handoff(ctx, 'el cliente pidió hablar con una persona')
      else showMenu(ctx, '¿En qué te ayudo?')
      return
    case 'cat':
      showCategory(ctx, a, Number(b) || 0)
      return
    case 'prod': {
      const st = ctx.s.step
      const fromPick = st.name === 'pick' && st.candidates.includes(a)
      const hint = st.name === 'pick' || st.name === 'disambiguate' ? st.hint : undefined
      selectProduct(ctx, a, hint, !fromPick)
      return
    }
    case 'facet':
      applyFacet(ctx, a, parts.slice(2).join(':'))
      return
    case 'opt':
      chooseOption(ctx, a, b, c)
      return
    case 'qty':
      chooseQuantity(ctx, Number(a))
      return
    case 'cart':
      if (a === 'view') showCart(ctx)
      else if (a === 'add_more') addMore(ctx)
      else if (a === 'checkout') startCheckout(ctx)
      else if (a === 'clear') clearCart(ctx)
      else stale(ctx)
      return
    case 'co':
      if (a === 'name' && b === 'profile') nameFromProfile(ctx)
      else if (a === 'name') askName(ctx)
      else if (a === 'mode' && (b === 'pickup' || b === 'delivery')) setMode(ctx, b)
      else if (a === 'mode') askMode(ctx)
      else if (a === 'confirm') await confirmOrder(ctx)
      else if (a === 'edit') editCheckout(ctx)
      else if (a === 'cancel') cancelCheckout(ctx)
      else stale(ctx)
      return
    default:
      stale(ctx)
  }
}

function onLocation(ctx: Ctx, body: Extract<IncomingBody, { kind: 'location' }>) {
  if (ctx.s.step.name === 'checkout_address') {
    const label = body.address ?? body.name ?? 'Ubicación compartida'
    ctx.s.checkout.address = trunc(`${label} (${body.latitude.toFixed(5)}, ${body.longitude.toFixed(5)})`, 160)
    ctx.trace.push('dirección tomada de la ubicación compartida')
    askConfirm(ctx)
    return
  }
  say(ctx, 'Gracias por tu ubicación 📍. Si es para un delivery, primero arma tu pedido y al finalizar te la pido.')
}

// ===== Búsqueda y desambiguación =====

function trySearch(ctx: Ctx, query: string, quantity?: number): boolean {
  const r = searchProducts(ctx.store, query)
  ctx.trace.push(`búsqueda «${trunc(query, 60)}»: términos [${r.terms.join(', ')}]`)
  for (const note of r.notes) ctx.trace.push(note)
  if (!r.candidates.length) {
    ctx.trace.push('sin candidatos')
    return false
  }
  ctx.trace.push(
    `candidatos: ${r.candidates
      .slice(0, 6)
      .map((c) => `${c.id} ${c.score.toFixed(1)}`)
      .join(' · ')}`,
  )
  const hint: Hint = { terms: r.terms, mentions: quantity ? [{ value: quantity }] : r.mentions }
  resolveCandidates(ctx, r.candidates, [], query, hint)
  return true
}

function resolveCandidates(ctx: Ctx, cands: ScoredId[], asked: string[], query: string, hint: Hint) {
  if (!cands.length) {
    noResults(ctx, query)
    return
  }
  if (cands.length === 1 || cands[0].score >= 2 * cands[1].score) {
    ctx.trace.push(`producto directo: ${cands[0].id}`)
    selectProduct(ctx, cands[0].id, hint, true)
    return
  }
  if (cands.length <= 3) {
    pickByImage(ctx, cands, hint, query)
    return
  }
  const preferred = Object.keys(ctx.store.bot?.facetQuestions ?? {})
  const choice = asked.length < MAX_FACET_QUESTIONS ? bestFacet(cands, productMap(ctx.store), asked, preferred) : null
  if (choice) {
    askFacet(ctx, choice, cands, asked, query, hint)
    return
  }
  ctx.trace.push('ninguna faceta separa bien: elección por imagen')
  pickByImage(ctx, cands.slice(0, 3), hint, query)
}

function pickByImage(ctx: Ctx, cands: ScoredId[], hint: Hint, query: string) {
  const products = cands
    .slice(0, 3)
    .map((c) => productById(ctx.store, c.id))
    .filter((p): p is Product => !!p)
  ctx.s.step = { name: 'pick', candidates: products.map((p) => p.id), hint }
  ctx.trace.push(`elección por imagen: ${products.map((p) => p.id).join(', ')}`)
  products.forEach((p, i) => {
    ctx.out.push({
      kind: 'image',
      imageKey: p.image,
      icon: p.icon,
      caption: `${NUM[i]} *${p.name}* — ${priceLine(p)}${p.description ? `\n${p.description}` : ''}`,
    })
  })
  buttons(
    ctx,
    `Encontré estas opciones para «${shown(query)}». ¿Cuál de estos es? Toca una opción o escribe el número.`,
    products.map((p, i) => ({ id: `prod:${p.id}`, title: `${i + 1}. ${p.name}` })),
  )
}

function askFacet(ctx: Ctx, choice: FacetChoice, cands: ScoredId[], asked: string[], query: string, hint: Hint) {
  ctx.s.step = { name: 'disambiguate', query, candidates: cands, asked: [...asked, choice.key], facet: choice.key, hint }
  ctx.trace.push(
    `pregunta: ${choice.key} (ganancia ${choice.gain.toFixed(2)} bits; ${choice.groups
      .map((g) => `${g.value === OTHER ? 'otro' : g.value}=${g.ids.length}`)
      .join(', ')})`,
  )
  const question = ctx.store.bot?.facetQuestions?.[choice.key] ?? '¿Cuál de estos buscas?'
  const options: Choice[] = choice.groups.map((g) => ({
    id: `facet:${choice.key}:${g.value}`,
    title: g.value === OTHER ? 'Otro' : capitalize(g.value),
    description: `${g.ids.length} producto${g.ids.length === 1 ? '' : 's'}`,
  }))
  const text = `Encontré ${cands.length} productos para «${shown(query)}». ${question}`
  if (options.length <= 3) buttons(ctx, text, options)
  else list(ctx, text, 'Ver opciones', capitalize(choice.key), options)
}

function applyFacet(ctx: Ctx, key: string, value: string) {
  const st = ctx.s.step
  if (st.name !== 'disambiguate') {
    stale(ctx)
    return
  }
  const byId = productMap(ctx.store)
  const filtered = st.candidates.filter((c) => {
    const v = byId.get(c.id)?.facets?.[key]
    return value === OTHER ? v === undefined : v === value
  })
  ctx.trace.push(`respuesta ${key} = ${value === OTHER ? 'otro' : value}: ${st.candidates.length} → ${filtered.length}`)
  resolveCandidates(ctx, filtered.length ? filtered : st.candidates, st.asked, st.query, st.hint)
}

function onlyMatch(ctx: Ctx, ids: string[], text: string): string | undefined {
  const inside = searchProducts(ctx.store, text).candidates.filter((c) => ids.includes(c.id))
  return inside.length === 1 ? inside[0].id : undefined
}

function mergeHint(hint: Hint, text: string): Hint {
  const mentions = numberMentions(text)
  return { terms: [...new Set([...hint.terms, ...terms(text)])], mentions: mentions.length ? mentions : hint.mentions }
}

// Consulta para mostrar al cliente, sin saludo ni signos sueltos.
function shown(query: string): string {
  const q = query
    .trim()
    .replace(/^(hola|buenas|buenos d[ií]as|buenas tardes|buenas noches)[\s,!.]*/i, '')
    .replace(/^[¿¡\s]+|[?!.\s]+$/g, '')
  return trunc(q || query.trim(), 40)
}

// Si el cliente quiere cerrar con el carrito vacío pero dejó un producto a medio elegir, se lo recordamos.
function repromptPending(ctx: Ctx): boolean {
  const st = ctx.s.step
  if (st.name !== 'quantity' && st.name !== 'variant') return false
  const p = productById(ctx.store, st.productId)
  if (!p) return false
  say(ctx, `Aún no agregué *${p.name}* a tu pedido.`)
  continueProduct(ctx, p, st.selections, st.name === 'variant' ? st.hint : undefined)
  return true
}

function bestByName(ctx: Ctx, ids: string[], text: string): string | undefined {
  const q = terms(text)
  if (!q.length) return undefined
  const scored = ids
    .map((id) => {
      const p = productById(ctx.store, id)
      const name = p ? terms(p.name) : []
      return { id, n: q.filter((t) => name.includes(t)).length }
    })
    .filter((x) => x.n > 0)
    .sort((x, y) => y.n - x.n)
  if (!scored.length || (scored[1] && scored[1].n === scored[0].n)) return undefined
  return scored[0].id
}

// ===== Producto, variantes, cantidad =====

function minPrice(p: Product): number {
  return p.price + (p.optionGroups ?? []).reduce((sum, g) => sum + Math.min(...g.options.map((o) => o.priceDelta)), 0)
}

function hasVariablePrice(p: Product): boolean {
  return (p.optionGroups ?? []).some((g) => new Set(g.options.map((o) => o.priceDelta)).size > 1)
}

function priceLine(p: Product): string {
  return `${hasVariablePrice(p) ? 'desde ' : ''}${formatPEN(minPrice(p))} / ${p.unit}`
}

function describeSelections(p: Product, selections: Record<string, string>): string {
  return (p.optionGroups ?? [])
    .filter((g) => selections[g.id])
    .map((g) => `${g.name}: ${g.options.find((o) => o.id === selections[g.id])?.name ?? ''}`)
    .join(', ')
}

function selectProduct(ctx: Ctx, productId: string, hint: Hint | undefined, showImage: boolean) {
  const p = productById(ctx.store, productId)
  if (!p || !p.active) {
    say(ctx, 'Ese producto ya no está disponible.')
    showCategories(ctx)
    return
  }
  const selections = hint ? matchOptions(p, hint.terms, attributeNumbers(hint.mentions)) : {}
  if (Object.keys(selections).length) ctx.trace.push(`pre-llenado de opciones: ${describeSelections(p, selections)}`)
  if (showImage) {
    ctx.out.push({
      kind: 'image',
      imageKey: p.image,
      icon: p.icon,
      caption: `*${p.name}*\n${priceLine(p)}${p.description ? `\n${p.description}` : ''}`,
    })
  }
  continueProduct(ctx, p, selections, hint)
}

function continueProduct(ctx: Ctx, p: Product, selections: Record<string, string>, hint: Hint | undefined) {
  const missing = (p.optionGroups ?? []).find((g) => !selections[g.id])
  if (missing) {
    ctx.s.step = { name: 'variant', productId: p.id, selections, hint }
    const options = missing.options.map((o) => ({
      id: `opt:${p.id}:${missing.id}:${o.id}`,
      title: `${o.name}${o.priceDelta ? ` +${formatPEN(o.priceDelta)}` : ''}`,
      description: `${formatPEN(p.price + o.priceDelta)} / ${p.unit}`,
    }))
    const text = `*${p.name}*\nElige ${missing.name.toLowerCase()}:`
    if (options.length <= 3) buttons(ctx, text, options)
    else list(ctx, text, `Elegir ${missing.name.toLowerCase()}`, missing.name, options)
    return
  }
  const qty = hint ? pickQuantity(hint.mentions, p.unit) : undefined
  if (qty) {
    ctx.trace.push(`pre-llenado de cantidad: ${qty}`)
    addProduct(ctx, p, selections, qty)
    return
  }
  ctx.s.step = { name: 'quantity', productId: p.id, selections }
  const unit = fold(p.unit)
  const picks = unit === 'metro' ? [5, 10, 20] : unit === 'kg' ? [1, 2, 5] : [1, 2, 3]
  const opts = describeSelections(p, selections)
  buttons(
    ctx,
    `¿Qué cantidad de *${p.name}*${opts ? ` (${opts})` : ''} necesitas? Elige o escribe el número (en ${unitPlural(p.unit, 2)}).`,
    picks.map((n) => ({ id: `qty:${n}`, title: `${n} ${unitPlural(p.unit, n)}` })),
  )
}

function chooseOption(ctx: Ctx, productId: string, groupId: string, optionId: string) {
  const p = productById(ctx.store, productId)
  const g = p?.optionGroups?.find((grp) => grp.id === groupId)
  if (!p || !g || !g.options.some((o) => o.id === optionId)) {
    stale(ctx)
    return
  }
  const st = ctx.s.step
  const same = st.name === 'variant' && st.productId === productId
  continueProduct(ctx, p, { ...(same ? st.selections : {}), [groupId]: optionId }, same ? st.hint : undefined)
}

function chooseQuantity(ctx: Ctx, qty: number) {
  const st = ctx.s.step
  const p = st.name === 'quantity' ? productById(ctx.store, st.productId) : undefined
  if (st.name !== 'quantity' || !p || !(qty >= 1)) {
    stale(ctx)
    return
  }
  addProduct(ctx, p, st.selections, qty)
}

function addProduct(ctx: Ctx, p: Product, selections: Record<string, string>, qty: number) {
  const item = { productId: p.id, selections, qty }
  const line = resolveLines(ctx.store, [item])[0]
  if (!line) {
    stale(ctx)
    return
  }
  ctx.s.cart = addItem(ctx.s.cart, item)
  idle(ctx)
  const total = cartTotal(resolveLines(ctx.store, ctx.s.cart))
  const opts = line.options.map((o) => `${o.group}: ${o.option.name}`).join(', ')
  ctx.trace.push(`agregado: ${line.qty} × ${p.id}${opts ? ` (${opts})` : ''}`)
  buttons(
    ctx,
    `✅ Agregué ${line.qty} ${unitPlural(p.unit, line.qty)} de *${p.name}*${opts ? ` (${opts})` : ''} — ${formatPEN(line.subtotal)}\nTotal del pedido: *${formatPEN(total)}*\n\n¿Algo más?`,
    AFTER_ADD,
  )
}

// ===== Carrito =====

function validCart(ctx: Ctx) {
  return ctx.s.cart.filter((l) => resolveLines(ctx.store, [l]).length > 0)
}

function cartText(lines: ResolvedLine[], title: string): string {
  const rows = lines.map((l, i) => {
    const opts = l.options.map((o) => `${o.group}: ${o.option.name}`).join(', ')
    return `${i + 1}. ${l.qty} ${unitPlural(l.product.unit, l.qty)} de ${l.product.name}${opts ? ` (${opts})` : ''} — ${formatPEN(l.subtotal)}`
  })
  return `🧾 *${title}*\n${rows.join('\n')}\n\nTotal referencial: *${formatPEN(cartTotal(lines))}*`
}

function emptyCart(ctx: Ctx) {
  idle(ctx)
  buttons(ctx, 'Tu pedido está vacío. Escribe lo que necesitas o mira los productos:', [
    { id: 'menu:products', title: 'Ver productos' },
  ])
}

function showCart(ctx: Ctx) {
  ctx.s.cart = validCart(ctx)
  const lines = resolveLines(ctx.store, ctx.s.cart)
  if (!lines.length) {
    emptyCart(ctx)
    return
  }
  idle(ctx)
  const choices: Choice[] = [
    { id: 'cart:checkout', title: 'Finalizar' },
    { id: 'cart:add_more', title: 'Agregar otro' },
    { id: 'cart:clear', title: 'Vaciar' },
  ]
  const body = cartText(lines, 'Tu pedido')
  if (body.length > 900) {
    say(ctx, body)
    buttons(ctx, '¿Qué hacemos?', choices)
  } else {
    buttons(ctx, `${body}\n\n¿Qué hacemos?`, choices)
  }
}

function addMore(ctx: Ctx) {
  idle(ctx)
  buttons(ctx, '¿Qué más necesitas? Escríbelo (por ejemplo: «2 brochas») o mira los productos:', [
    { id: 'menu:products', title: 'Ver productos' },
    { id: 'cart:view', title: 'Ver pedido' },
  ])
}

function clearCart(ctx: Ctx) {
  ctx.s.cart = []
  idle(ctx)
  buttons(ctx, 'Listo, vacié tu pedido. ¿Qué necesitas?', [{ id: 'menu:products', title: 'Ver productos' }])
}

function removeItem(ctx: Ctx, target: string) {
  const lines = resolveLines(ctx.store, validCart(ctx))
  if (!lines.length) {
    emptyCart(ctx)
    return
  }
  const f = fold(target).replace(/[^a-z0-9\s#]/g, ' ').trim()
  const m = f.match(/^(?:el |la |linea |producto |numero |nro |#)?(\d{1,2})$/)
  let index = m ? Number(m[1]) - 1 : -1
  if (!m) {
    const id = bestByName(ctx, [...new Set(lines.map((l) => l.product.id))], target)
    const matches = lines.filter((l) => l.product.id === id)
    if (matches.length === 1) index = lines.indexOf(matches[0])
  }
  const line = lines[index]
  if (!line) {
    say(ctx, 'No encontré ese producto en tu pedido. Escribe «quitar» y el número de la línea, por ejemplo «quitar 2».')
    showCart(ctx)
    return
  }
  ctx.s.cart = setQty(ctx.s.cart, line.key, 0)
  ctx.trace.push(`quitado: ${line.key}`)
  say(ctx, `Quité ${line.product.name} de tu pedido.`)
  showCart(ctx)
}

// ===== Cierre del pedido =====

function cleanText(text: string): string {
  return text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
}

function cleanName(text: string): string {
  return cleanText(text)
    .replace(/^(hola|buenas|buenos dias|buenas tardes|buenas noches)[,!.\s]*/i, '')
    .replace(/^(soy|me llamo|mi nombre es|a nombre de)\s+/i, '')
    .slice(0, 80)
    .trim()
}

function startCheckout(ctx: Ctx) {
  ctx.s.cart = validCart(ctx)
  if (!ctx.s.cart.length) {
    emptyCart(ctx)
    return
  }
  const suggested = ctx.s.checkout.name ?? (ctx.msg.profileName ? cleanName(ctx.msg.profileName) : undefined)
  ctx.s.step = { name: 'checkout_name', suggested: suggested || undefined }
  ctx.trace.push('cierre: nombre')
  if (suggested) {
    buttons(ctx, '¿A nombre de quién va el pedido?', [
      { id: 'co:name:profile', title: `A nombre de ${firstName(suggested)}` },
      { id: 'co:name:other', title: 'Otro nombre' },
    ])
  } else {
    say(ctx, '¿A nombre de quién va el pedido? Escribe tu nombre.')
  }
}

function askName(ctx: Ctx) {
  ctx.s.step = { name: 'checkout_name' }
  say(ctx, 'Escribe el nombre para el pedido:')
}

function nameFromProfile(ctx: Ctx) {
  const st = ctx.s.step
  const name = (st.name === 'checkout_name' && st.suggested) || ctx.s.checkout.name || ctx.msg.profileName
  if (!name) {
    askName(ctx)
    return
  }
  ctx.s.checkout.name = cleanName(name)
  askMode(ctx)
}

function askMode(ctx: Ctx) {
  if (!validCart(ctx).length) {
    emptyCart(ctx)
    return
  }
  ctx.s.step = { name: 'checkout_mode' }
  const info = storeInfo(ctx.store)
  const extra: string[] = []
  const pickup = ctx.store.settings.pickupAddress ?? info.address
  if (pickup) extra.push(`🏪 Recojo: ${pickup}`)
  if (info.deliveryNote) extra.push(`🚚 Delivery: ${info.deliveryNote}`)
  buttons(ctx, `¿Cómo quieres recibir tu pedido?${extra.length ? `\n${extra.join('\n')}` : ''}`, [
    { id: 'co:mode:pickup', title: 'Recojo en tienda' },
    { id: 'co:mode:delivery', title: 'Delivery' },
  ])
}

function setMode(ctx: Ctx, mode: 'pickup' | 'delivery') {
  ctx.s.checkout.mode = mode
  ctx.trace.push(`cierre: entrega = ${mode}`)
  if (mode === 'pickup') {
    askConfirm(ctx)
    return
  }
  ctx.s.step = { name: 'checkout_address' }
  say(ctx, 'Escribe la dirección de entrega (calle, número y una referencia) o comparte tu ubicación 📍.')
}

function askConfirm(ctx: Ctx) {
  ctx.s.cart = validCart(ctx)
  const lines = resolveLines(ctx.store, ctx.s.cart)
  const c = ctx.s.checkout
  if (!lines.length) {
    emptyCart(ctx)
    return
  }
  if (!c.name) {
    startCheckout(ctx)
    return
  }
  if (!c.mode) {
    askMode(ctx)
    return
  }
  if (c.mode === 'delivery' && !c.address) {
    setMode(ctx, 'delivery')
    return
  }
  ctx.s.step = { name: 'checkout_confirm' }
  const summary = `${cartText(lines, 'Revisa tu pedido')}\n👤 ${c.name}\n${
    c.mode === 'delivery' ? `🚚 Delivery a ${c.address}` : '🏪 Recojo en tienda'
  }`
  const question = 'La tienda te confirmará stock, pago y entrega. ¿Envío el pedido?'
  const choices: Choice[] = [
    { id: 'co:confirm', title: 'Confirmar' },
    { id: 'co:edit', title: 'Editar' },
    { id: 'co:cancel', title: 'Cancelar' },
  ]
  if (summary.length + question.length > 950) {
    say(ctx, summary)
    buttons(ctx, question, choices)
  } else {
    buttons(ctx, `${summary}\n\n${question}`, choices)
  }
}

async function confirmOrder(ctx: Ctx) {
  if (ctx.s.step.name !== 'checkout_confirm') {
    askConfirm(ctx)
    return
  }
  const cart = validCart(ctx)
  const lines = resolveLines(ctx.store, cart)
  if (!lines.length) {
    emptyCart(ctx)
    return
  }
  const c = ctx.s.checkout
  const checkout: Checkout = {
    name: c.name ?? '',
    mode: c.mode ?? 'pickup',
    address: c.mode === 'delivery' ? (c.address ?? '') : '',
    note: c.note ?? '',
  }
  try {
    const created = await ctx.deps.createOrder({ storeSlug: ctx.store.slug, lines: cart, checkout })
    ctx.effects.push({
      kind: 'order_created',
      order: created,
      summary: buildOrderMessage(ctx.store, lines, checkout, created.number),
    })
    ctx.s.cart = []
    ctx.s.checkout = { name: c.name, mode: c.mode, address: c.address }
    idle(ctx)
    ctx.trace.push(`pedido registrado: ${created.number} (${created.id})`)
    say(
      ctx,
      `📦 Pedido *${created.number}* enviado a la tienda.\nTe confirmarán stock, pago y entrega por este chat. ¡Gracias, ${firstName(checkout.name)}!`,
    )
  } catch (error) {
    ctx.trace.push(`error al registrar el pedido: ${error instanceof Error ? error.message : String(error)}`)
    say(ctx, 'Uy, no pude registrar tu pedido en este momento 😔. Tu carrito sigue guardado.')
    handoff(ctx, 'error al registrar el pedido')
  }
}

function editCheckout(ctx: Ctx) {
  idle(ctx)
  buttons(ctx, '¿Qué quieres cambiar?', [
    { id: 'cart:view', title: 'Productos' },
    { id: 'co:name:other', title: 'Nombre' },
    { id: 'co:mode:ask', title: 'Entrega' },
  ])
}

function cancelCheckout(ctx: Ctx) {
  idle(ctx)
  buttons(ctx, 'Listo, no envié nada. Tu pedido sigue guardado.', [
    { id: 'cart:view', title: 'Ver pedido' },
    { id: 'menu:products', title: 'Ver productos' },
  ])
}

function cancelAny(ctx: Ctx) {
  const step = ctx.s.step.name
  if (step.startsWith('checkout')) {
    cancelCheckout(ctx)
    return
  }
  if (step !== 'idle') {
    idle(ctx)
    buttons(ctx, 'Listo, lo dejé ahí. ¿Qué más necesitas?', [
      { id: 'menu:products', title: 'Ver productos' },
      { id: 'cart:view', title: 'Ver pedido' },
    ])
    return
  }
  if (validCart(ctx).length) {
    buttons(ctx, '¿Quieres vaciar tu pedido?', [
      { id: 'cart:clear', title: 'Sí, vaciar' },
      { id: 'cart:view', title: 'No, ver pedido' },
    ])
    return
  }
  showMenu(ctx, 'No hay nada que cancelar. ¿En qué te ayudo?')
}

// ===== Información, menú y derivación =====

function showMenu(ctx: Ctx, intro?: string) {
  ctx.greeted = true
  idle(ctx)
  const greeting = intro ?? ctx.store.bot?.greeting ?? `¡Hola! 👋 Soy el asistente de *${ctx.store.name}*.`
  buttons(
    ctx,
    `${greeting}\n\nEscribe lo que buscas (por ejemplo: «3 tubos de 1/2 para agua») o elige una opción:`,
    MENU_CHOICES,
  )
  if (ctx.deps.catalogUrl) {
    ctx.out.push({ kind: 'link', text: 'También puedes armar tu pedido en el catálogo web:', url: ctx.deps.catalogUrl })
  }
}

function showCategories(ctx: Ctx, intro = 'Estas son nuestras categorías. Elige una:') {
  const active = ctx.store.products.filter((p) => p.active)
  const rows: Choice[] = ctx.store.categories
    .map((c) => ({ c, n: active.filter((p) => p.categoryId === c.id).length }))
    .filter(({ n }) => n > 0)
    .map(({ c, n }) => ({
      id: `cat:${c.id}:0`,
      title: `${c.icon ? `${c.icon} ` : ''}${c.name}`,
      description: `${n} producto${n === 1 ? '' : 's'}`,
    }))
  if (!rows.length) {
    say(ctx, 'Por ahora no hay productos publicados.')
    return
  }
  list(ctx, intro, 'Ver categorías', 'Categorías', rows)
}

function showCategory(ctx: Ctx, categoryId: string, page: number) {
  const cat = ctx.store.categories.find((c) => c.id === categoryId)
  const items = ctx.store.products.filter((p) => p.active && p.categoryId === categoryId)
  if (!cat || !items.length) {
    showCategories(ctx)
    return
  }
  const size = items.length <= 10 ? 10 : 9
  const start = Math.max(0, page) * size
  const pageItems = items.slice(start, start + size)
  if (!pageItems.length) {
    showCategory(ctx, categoryId, 0)
    return
  }
  const rows: Choice[] = pageItems.map((p) => ({
    id: `prod:${p.id}`,
    title: p.name,
    description: `${priceLine(p)}${p.description ? ` · ${p.description}` : ''}`,
  }))
  if (start + size < items.length) {
    rows.push({ id: `cat:${cat.id}:${page + 1}`, title: 'Ver más ➡️', description: `Más productos de ${cat.name}` })
  }
  list(ctx, `*${cat.icon ? `${cat.icon} ` : ''}${cat.name}*\nElige un producto:`, 'Ver productos', cat.name, rows)
}

function infoHours(ctx: Ctx) {
  const { hours } = storeInfo(ctx.store)
  say(ctx, hours ? `🕒 Nuestro horario: ${hours}` : 'No tengo el horario registrado. Si quieres, te comunico con una persona.')
}

function infoLocation(ctx: Ctx) {
  const info = storeInfo(ctx.store)
  if (info.location) {
    ctx.out.push({
      kind: 'location',
      latitude: info.location.latitude,
      longitude: info.location.longitude,
      name: ctx.store.name,
      address: info.address ?? ctx.store.name,
    })
  }
  if (info.address) say(ctx, `📍 Estamos en: ${info.address}${info.mapsUrl ? `\n${info.mapsUrl}` : ''}`)
  else if (!info.location) say(ctx, 'No tengo la dirección registrada. Si quieres, te comunico con una persona.')
}

function infoDelivery(ctx: Ctx) {
  const info = storeInfo(ctx.store)
  if (!info.deliveryNote) {
    buttons(ctx, 'Consulta el delivery con una persona del equipo.', [{ id: 'menu:human', title: 'Hablar con alguien' }])
    return
  }
  const pickup = ctx.store.settings.pickupAddress ?? info.address
  say(ctx, `🚚 ${info.deliveryNote}${pickup ? `\nTambién puedes recoger en tienda: ${pickup}` : ''}`)
}

function infoPayment(ctx: Ctx) {
  const { payments } = storeInfo(ctx.store)
  say(
    ctx,
    payments.length
      ? `💳 Medios de pago: ${payments.join(', ')}. El pago se coordina con la tienda al confirmar tu pedido.`
      : 'El pago se coordina con una persona del equipo al confirmar tu pedido.',
  )
}

function infoSummary(ctx: Ctx) {
  const info = storeInfo(ctx.store)
  const lines = [`*${ctx.store.name}*`]
  if (info.hours) lines.push(`🕒 ${info.hours}`)
  if (info.address) lines.push(`📍 ${info.address}`)
  if (info.deliveryNote) lines.push(`🚚 ${info.deliveryNote}`)
  if (info.payments.length) lines.push(`💳 ${info.payments.join(', ')}`)
  if (info.location) {
    ctx.out.push({
      kind: 'location',
      latitude: info.location.latitude,
      longitude: info.location.longitude,
      name: ctx.store.name,
      address: info.address ?? ctx.store.name,
    })
  }
  buttons(ctx, `${lines.join('\n')}\n\n¿Te ayudo con algo más?`, [
    { id: 'menu:products', title: 'Ver productos' },
    { id: 'menu:human', title: 'Hablar con alguien' },
  ])
}

function faq(ctx: Ctx, faqId?: string) {
  const entry = storeInfo(ctx.store).faq.find((f) => f.id === faqId)
  if (!entry) {
    notUnderstood(ctx)
    return
  }
  ctx.trace.push(`pregunta frecuente: ${entry.id}`)
  say(ctx, entry.answer)
}

function handoff(ctx: Ctx, reason: string) {
  const hours = ctx.store.bot?.handoffHours ?? 2
  ctx.s.handoffUntil = ctx.now + hours * HOUR
  idle(ctx)
  ctx.effects.push({ kind: 'handoff_requested', reason })
  ctx.trace.push(`derivación a una persona por ${hours} h: ${reason}`)
  const info = storeInfo(ctx.store)
  say(
    ctx,
    `Te comunico con una persona del equipo 🙋. Te responderán por este chat${
      info.hours ? ` en nuestro horario (${info.hours})` : ''
    }.\nSi quieres volver al asistente, escribe «menú».`,
  )
}

function stale(ctx: Ctx) {
  idle(ctx)
  buttons(ctx, 'Esa opción ya no está disponible. Escribe lo que necesitas o elige una opción:', MENU_CHOICES)
}

function noResults(ctx: Ctx, query: string) {
  idle(ctx)
  showCategories(ctx, `No encontré «${shown(query)}» 🤔. Prueba con otra palabra o elige una categoría:`)
}

function notUnderstood(ctx: Ctx) {
  buttons(
    ctx,
    'No te entendí bien 🤔. Escribe lo que buscas (por ejemplo: «cemento» o «3 tubos de 1/2 para agua») o elige una opción:',
    MENU_CHOICES,
  )
}

// ===== Respaldo con LLM (opcional) =====

async function tryUnderstander(ctx: Ctx, text: string): Promise<boolean> {
  if (!ctx.deps.understander) return false
  try {
    const u = await ctx.deps.understander.understand({ store: ctx.store, session: ctx.s, text })
    if (!u || u.intent === 'unknown' || u.confidence < LLM_MIN_CONFIDENCE) {
      ctx.trace.push(`LLM sin respuesta útil${u ? ` (${u.intent}, ${u.confidence.toFixed(2)})` : ''}`)
      return false
    }
    ctx.trace.push(`intención (LLM): ${u.intent} (${u.confidence.toFixed(2)})`)
    if (u.intent === 'search' || (u.intent === 'browse' && u.productQuery)) {
      const query = u.productQuery?.trim() || text
      if (!trySearch(ctx, query, u.quantity)) noResults(ctx, query)
      return true
    }
    await route(ctx, { intent: u.intent, confidence: u.confidence, faqId: u.faqId }, text)
    return true
  } catch (error) {
    ctx.trace.push(`LLM falló: ${error instanceof Error ? error.message : String(error)}`)
    return false
  }
}

async function tryAnswerer(ctx: Ctx, text: string): Promise<boolean> {
  if (!ctx.deps.answerer) return false
  try {
    const answer = await ctx.deps.answerer.answer({ store: ctx.store, question: text })
    if (!answer || !answer.trim()) return false
    ctx.trace.push('respuesta libre (LLM) con datos de la tienda')
    say(ctx, answer.trim())
    return true
  } catch (error) {
    ctx.trace.push(`LLM falló: ${error instanceof Error ? error.message : String(error)}`)
    return false
  }
}
