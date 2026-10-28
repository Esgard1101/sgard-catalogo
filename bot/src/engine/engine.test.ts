import { describe, expect, it, vi } from 'vitest'
import { getStore, type Store } from '@sgard/core'
import type { EngineDeps, EngineResult, IncomingBody, OrderRequest, Outgoing, Session } from '../types'
import { handleMessage, violations } from './index'

const store = getStore('ferreteria-demo') as Store

type Buttons = Extract<Outgoing, { kind: 'buttons' }>
type ListMsg = Extract<Outgoing, { kind: 'list' }>

function harness(extra: Partial<EngineDeps> = {}, profileName?: string) {
  let clock = 1_800_000_000_000
  let n = 0
  let session: Session | null = null
  const all: Outgoing[] = []
  const createOrder = vi.fn(async (_req: OrderRequest) => ({ id: 'ord_1', number: '#0001' }))
  const deps: EngineDeps = { now: () => clock, createOrder, ...extra }
  const send = async (body: IncomingBody | string, messageId?: string): Promise<EngineResult> => {
    const b: IncomingBody = typeof body === 'string' ? { kind: 'text', text: body } : body
    const r = await handleMessage(
      store,
      session,
      { chatId: '51900000000', messageId: messageId ?? `m${++n}`, timestamp: clock, profileName, body: b },
      deps,
    )
    session = r.session
    all.push(...r.replies)
    return r
  }
  return {
    send,
    choose: (id: string) => send({ kind: 'choice', id }),
    createOrder,
    session: () => session!,
    advance: (ms: number) => {
      clock += ms
    },
    clean: () => expect(violations(all)).toEqual([]),
  }
}

const buttonsOf = (r: EngineResult) => r.replies.find((m): m is Buttons => m.kind === 'buttons')
const listOf = (r: EngineResult) => r.replies.find((m): m is ListMsg => m.kind === 'list')
const texts = (r: EngineResult) =>
  r.replies
    .map((m) => (m.kind === 'text' || m.kind === 'buttons' || m.kind === 'list' ? m.text : m.kind === 'image' ? m.caption : ''))
    .join('\n')

describe('motor conversacional', () => {
  it('saluda con el menú', async () => {
    const h = harness()
    const r = await h.send('hola')
    const b = buttonsOf(r)!
    expect(b.text).toContain('Ferretería La Llave')
    expect(b.choices.map((c) => c.id)).toEqual(['menu:products', 'menu:info', 'menu:human'])
    h.clean()
  })

  it('resuelve una consulta ambigua mostrando 3 imágenes', async () => {
    const h = harness()
    const r = await h.send('¿tienen llave?')
    expect(r.replies.filter((m) => m.kind === 'image')).toHaveLength(3)
    const b = buttonsOf(r)!
    expect(b.text).toContain('¿Cuál de estos es?')
    expect(b.choices.map((c) => c.id).sort()).toEqual(['prod:llave-francesa', 'prod:llave-paso', 'prod:llave-stilson'])
    expect(h.session().step.name).toBe('pick')

    const sel = await h.choose('prod:llave-stilson')
    expect(sel.replies.some((m) => m.kind === 'image')).toBe(false)
    expect(h.session().step).toMatchObject({ name: 'quantity', productId: 'llave-stilson' })

    const add = await h.send('2')
    expect(texts(add)).toContain('Agregué 2 unidades de *Llave stilson 14"*')
    expect(h.session().cart).toEqual([{ productId: 'llave-stilson', selections: {}, qty: 2 }])
    h.clean()
  })

  it('pregunta por la faceta con más ganancia cuando hay más de 3 candidatos', async () => {
    const h = harness()
    const r = await h.send('pvc')
    expect(r.trace.some((t) => t.startsWith('pregunta: uso'))).toBe(true)
    const facetIds = buttonsOf(r)!.choices.map((c) => c.id)
    expect(facetIds[0]).toBe('facet:uso:agua')
    expect(facetIds.sort()).toEqual(['facet:uso:agua', 'facet:uso:desagüe', 'facet:uso:electricidad'])

    const r2 = await h.send('para agua')
    expect(r2.replies.filter((m) => m.kind === 'image')).toHaveLength(2)
    expect(h.session().step).toMatchObject({ name: 'pick' })

    const r3 = await h.send('1')
    expect(h.session().step.name).toBe('variant')
    expect(buttonsOf(r3)!.text).toContain('Elige medida')
    h.clean()
  })

  it('pre-llena producto, medida y cantidad desde una sola frase', async () => {
    const h = harness()
    const r = await h.send('quiero 3 tubos de media para agua')
    expect(texts(r)).toContain('Agregué 3 unidades de *Tubo PVC agua 5 m* (Medida: 1/2") — S/ 23.70')
    expect(h.session().cart).toEqual([{ productId: 'tubo-pvc-agua', selections: { medida: '1-2' }, qty: 3 }])
    h.clean()
  })

  it('tolera errores de tipeo', async () => {
    const h = harness()
    await h.send('cemeto')
    expect(h.session().step).toMatchObject({ name: 'quantity', productId: 'cemento-42' })
    h.clean()
  })

  it('responde horario, ubicación y preguntas frecuentes', async () => {
    const h = harness()
    expect(texts(await h.send('¿a qué hora abren?'))).toContain('Lun a sáb')
    expect(texts(await h.send('¿dónde están?'))).toContain('Dirección ficticia')
    expect(texts(await h.send('¿hacen factura?'))).toContain('factura electrónica')
    expect(texts(await h.send('¿aceptan yape?'))).toContain('Yape')
    h.clean()
  })

  it('cierra el pedido completo y llama a createOrder', async () => {
    const h = harness({}, 'Ana Pérez')
    await h.send('2 bolsas de cemento')
    expect(h.session().cart).toEqual([{ productId: 'cemento-42', selections: {}, qty: 2 }])

    const name = await h.send('finalizar')
    expect(buttonsOf(name)!.choices[0]).toEqual({ id: 'co:name:profile', title: 'A nombre de Ana' })
    await h.choose('co:name:profile')
    await h.choose('co:mode:delivery')
    expect(h.session().step.name).toBe('checkout_address')
    const confirm = await h.send('Av. Siempre Viva 123, frente al parque')
    expect(buttonsOf(confirm)!.text).toContain('Delivery a Av. Siempre Viva 123')

    const done = await h.choose('co:confirm')
    expect(h.createOrder).toHaveBeenCalledWith({
      storeSlug: 'ferreteria-demo',
      lines: [{ productId: 'cemento-42', selections: {}, qty: 2 }],
      checkout: { name: 'Ana Pérez', mode: 'delivery', address: 'Av. Siempre Viva 123, frente al parque', note: '' },
    })
    expect(done.effects).toEqual([
      expect.objectContaining({ kind: 'order_created', order: { id: 'ord_1', number: '#0001' } }),
    ])
    expect(texts(done)).toContain('Pedido *#0001*')
    expect(h.session().cart).toEqual([])
    h.clean()
  })

  it('deriva a una persona si falla el registro del pedido', async () => {
    const h = harness({
      createOrder: async () => {
        throw new Error('sin conexión')
      },
    })
    await h.send('1 martillo')
    await h.send('finalizar')
    await h.send('Luis')
    await h.choose('co:mode:pickup')
    const r = await h.choose('co:confirm')
    expect(r.effects).toEqual([{ kind: 'handoff_requested', reason: 'error al registrar el pedido' }])
    expect(h.session().cart).toHaveLength(1)
    h.clean()
  })

  it('ignora mensajes repetidos y respeta la derivación a una persona', async () => {
    const h = harness()
    await h.send('hola', 'dup')
    expect((await h.send('hola', 'dup')).replies).toEqual([])

    const r = await h.send('quiero hablar con una persona')
    expect(r.effects).toEqual([{ kind: 'handoff_requested', reason: 'el cliente pidió hablar con una persona' }])
    expect((await h.send('¿hola?')).replies).toEqual([])
    const back = await h.send('menú')
    expect(buttonsOf(back)!.choices[0].id).toBe('menu:products')

    await h.send('asesor')
    h.advance(3 * 60 * 60 * 1000)
    expect((await h.send('cemento')).replies.length).toBeGreaterThan(0)
    h.clean()
  })

  it('navega por categorías, variantes en lista y cantidad por botón', async () => {
    const h = harness()
    const cats = listOf(await h.choose('menu:products'))!
    expect(cats.sections[0].rows).toHaveLength(6)
    const elec = listOf(await h.choose('cat:electricidad:0'))!
    expect(elec.sections[0].rows.map((r) => r.id)).toContain('prod:cable-thw')
    const calibre = buttonsOf(await h.choose('prod:cable-thw'))!
    expect(calibre.choices.map((c) => c.title)).toEqual(['14 AWG', '12 AWG +S/ 0.70'])
    const colors = listOf(await h.choose('opt:cable-thw:calibre:12'))!
    expect(colors.sections[0].rows).toHaveLength(4)
    const color = await h.choose('opt:cable-thw:color:negro')
    expect(buttonsOf(color)!.choices.map((c) => c.id)).toEqual(['qty:5', 'qty:10', 'qty:20'])
    const add = await h.choose('qty:10')
    expect(texts(add)).toContain('Agregué 10 metros de *Cable THW* (Calibre: 12 AWG, Color: Negro) — S/ 25.00')
    h.clean()
  })

  it('quita líneas, muestra el pedido y pide escribir si llega un audio', async () => {
    const h = harness()
    await h.send('2 brochas')
    await h.send('1 martillo')
    const removed = await h.send('quitar 1')
    expect(texts(removed)).toContain('Quité Brocha 3"')
    expect(h.session().cart.map((l) => l.productId)).toEqual(['martillo-16oz'])
    expect(texts(await h.send({ kind: 'unsupported', type: 'audio' }))).toContain('solo leo texto')
    h.clean()
  })

  it('elige entre imágenes por nombre y aprovecha los datos nuevos del texto', async () => {
    const h = harness()
    await h.send('cable')
    const r = await h.send('necesito 20 metros de cable thw rojo calibre 12')
    expect(texts(r)).toContain('Agregué 20 metros de *Cable THW* (Calibre: 12 AWG, Color: Rojo) — S/ 50.00')
    h.clean()
  })

  it('recuerda el producto pendiente si el cliente quiere cerrar sin agregarlo', async () => {
    const h = harness()
    await h.send('cemento')
    const r = await h.send('eso es todo')
    expect(texts(r)).toContain('Aún no agregué *Cemento Portland Tipo I 42.5 kg*')
    expect(h.session().step).toMatchObject({ name: 'quantity', productId: 'cemento-42' })
    h.clean()
  })

  it('cierra el pedido respondiendo con texto y muestra categorías al pedir productos', async () => {
    const h = harness()
    expect(listOf(await h.send('productos'))!.button).toBe('Ver categorías')
    await h.send('3 brochas')
    await h.send('ya terminé, eso es todo')
    await h.send('soy Carmen')
    await h.send('paso a recoger')
    expect(h.session().step.name).toBe('checkout_confirm')
    const done = await h.send('sí')
    expect(texts(done)).toContain('¡Gracias, Carmen!')
    expect(h.createOrder.mock.calls[0][0].checkout).toEqual({ name: 'Carmen', mode: 'pickup', address: '', note: '' })
    h.clean()
  })

  it('usa el LLM solo como respaldo', async () => {
    const understand = vi.fn(async () => ({ intent: 'search' as const, productQuery: 'cemento', quantity: 4, confidence: 0.9 }))
    const h = harness({ understander: { understand } })
    const r = await h.send('asdfgh')
    expect(understand).toHaveBeenCalledTimes(1)
    expect(texts(r)).toContain('Agregué 4 bolsas de *Cemento Portland Tipo I 42.5 kg*')

    await h.send('¿a qué hora abren?')
    expect(understand).toHaveBeenCalledTimes(1)

    const answer = vi.fn(async () => 'Sí, tenemos estacionamiento para clientes (demo).')
    const h2 = harness({ answerer: { answer } })
    expect(texts(await h2.send('¿tienen estacionamiento?'))).toContain('estacionamiento para clientes')
    h.clean()
    h2.clean()
  })
})
