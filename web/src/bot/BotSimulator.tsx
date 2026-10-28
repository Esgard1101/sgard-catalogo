import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { getStore, type Store } from '@sgard/core'
import { LiquidBackground, useGlassLight, useGlassQuality } from '@sgard/ui'
import type { Choice, Effect, IncomingBody, Outgoing } from '@sgard/bot/types'
import { DEFAULT_STORE } from '../lib/catalog'
import { Media } from '../components/Media'
import { createTransport } from './transport'

type Entry =
  | { id: string; from: 'user'; text: string; at: number }
  | { id: string; from: 'bot'; reply: Outgoing; at: number; answered?: boolean }

interface Turn {
  id: string
  input: string
  trace: string[]
  effects: Effect[]
}

const SUGGESTIONS = [
  '¿Tienen llave?',
  'Quiero 3 tubos de media para agua',
  'pvc',
  '¿A qué hora abren?',
  '¿Hacen factura?',
  'Hablar con alguien',
]

const ADMIN_URL = import.meta.env.VITE_ADMIN_URL as string | undefined
const clockFmt = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false })
let seq = 0
const nextId = () => `${Date.now()}-${++seq}`

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(-2)
    .map((w) => w[0].toUpperCase())
    .join('')
}

// Formato de WhatsApp: *negrita* y _cursiva_ (sin HTML: React escapa el texto).
function WaText({ text }: { text: string }) {
  const parts = text.split(/(\*[^*\n]+\*|_[^_\n]+_)/g)
  return (
    <>
      {parts.map((p, i) =>
        /^\*[^*]+\*$/.test(p) ? (
          <strong key={i}>{p.slice(1, -1)}</strong>
        ) : /^_[^_]+_$/.test(p) ? (
          <em key={i}>{p.slice(1, -1)}</em>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  )
}

export function BotSimulator() {
  useGlassQuality()
  useGlassLight()
  const store = getStore(new URLSearchParams(location.search).get('tienda') ?? DEFAULT_STORE)
  if (!store) return <p className="sim-empty">Tienda no encontrada.</p>
  return <Simulator store={store} />
}

function Simulator({ store }: { store: Store }) {
  const transport = useMemo(() => createTransport(store), [store])
  const [entries, setEntries] = useState<Entry[]>([])
  const [turns, setTurns] = useState<Turn[]>([])
  const [text, setText] = useState('')
  const [profileName, setProfileName] = useState('Ana')
  const [typing, setTyping] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [openList, setOpenList] = useState<Extract<Outgoing, { kind: 'list' }> | null>(null)
  const [showTrace, setShowTrace] = useState(true)
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    document.title = `Asistente WhatsApp · ${store.name} (demo)`
    document.documentElement.style.setProperty('--primary', store.theme.primary)
    document.documentElement.style.setProperty('--primary-text', store.theme.primaryText)
  }, [store])

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' })
  }, [entries, typing])

  const orders = turns.flatMap((t) => t.effects.flatMap((e) => (e.kind === 'order_created' ? [e] : [])))

  const send = async (body: IncomingBody, shown: string) => {
    if (typing) return
    setError(null)
    setOpenList(null)
    setEntries((prev) => [
      ...prev.map((e) => (e.from === 'bot' ? { ...e, answered: true } : e)),
      { id: nextId(), from: 'user', text: shown, at: Date.now() },
    ])
    setTyping(true)
    try {
      const [result] = await Promise.all([
        transport.send(body, profileName),
        new Promise((r) => setTimeout(r, 450)),
      ])
      setEntries((prev) => [
        ...prev,
        ...result.replies.map((reply) => ({ id: nextId(), from: 'bot' as const, reply, at: Date.now() })),
      ])
      setTurns((prev) => [...prev, { id: nextId(), input: shown, trace: result.trace, effects: result.effects }])
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setTyping(false)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const value = text.trim()
    if (!value) return
    setText('')
    void send({ kind: 'text', text: value }, value)
  }

  const choose = (choice: Choice) => void send({ kind: 'choice', id: choice.id, title: choice.title }, choice.title)

  const reset = () => {
    transport.reset()
    setEntries([])
    setTurns([])
    setError(null)
  }

  return (
    <>
      <LiquidBackground />
      <main className="sim">
        <section className="phone glass glass-blur" aria-label="Chat de WhatsApp simulado">
          <header className="wa-head">
            <span className="wa-avatar" aria-hidden="true">
              {initials(store.name)}
            </span>
            <div className="wa-title">
              <strong>{store.name}</strong>
              <span>{typing ? 'escribiendo…' : 'Asistente automático · demo'}</span>
            </div>
            <button type="button" className="wa-reset" onClick={reset} aria-label="Reiniciar conversación">
              ↺
            </button>
          </header>

          <div className="wa-body" ref={scroller}>
            <p className="wa-notice">
              🔒 Simulación de WhatsApp con un negocio ficticio. Los pedidos llegan al panel como “Simulador”.
            </p>
            {entries.length === 0 && (
              <p className="wa-hint">Escribe un mensaje o toca una sugerencia para empezar.</p>
            )}
            {entries.map((e) =>
              e.from === 'user' ? (
                <div key={e.id} className="bubble out">
                  <span className="bubble-text">{e.text}</span>
                  <time>{clockFmt.format(e.at)} ✓✓</time>
                </div>
              ) : (
                <BotBubble
                  key={e.id}
                  reply={e.reply}
                  at={e.at}
                  storeSlug={store.slug}
                  disabled={Boolean(e.answered) || typing}
                  onChoose={choose}
                  onOpenList={setOpenList}
                />
              ),
            )}
            {typing && (
              <div className="bubble in typing" aria-label="El asistente está escribiendo">
                <span />
                <span />
                <span />
              </div>
            )}
            {error && (
              <p className="wa-error" role="alert">
                {error}
              </p>
            )}
          </div>

          <div className="wa-suggest" aria-label="Sugerencias">
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" className="chip-sug" disabled={typing} onClick={() => void send({ kind: 'text', text: s }, s)}>
                {s}
              </button>
            ))}
          </div>

          <form className="wa-input" onSubmit={submit}>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Escribe un mensaje"
              aria-label="Mensaje"
              maxLength={500}
            />
            <button type="submit" className="wa-send" aria-label="Enviar" disabled={!text.trim() || typing}>
              ➤
            </button>
          </form>

          {openList && (
            <div className="wa-sheet-backdrop" onClick={() => setOpenList(null)}>
              <div className="wa-sheet" role="dialog" aria-modal="true" aria-label={openList.button} onClick={(e) => e.stopPropagation()}>
                <header>
                  <button type="button" onClick={() => setOpenList(null)} aria-label="Cerrar">
                    ✕
                  </button>
                  <strong>{openList.button}</strong>
                </header>
                {openList.sections.map((section) => (
                  <section key={section.title}>
                    <h3>{section.title}</h3>
                    {section.rows.map((row) => (
                      <button key={row.id} type="button" className="wa-row" onClick={() => choose(row)}>
                        <span>
                          <strong>{row.title}</strong>
                          {row.description && <small>{row.description}</small>}
                        </span>
                        <span className="radio" aria-hidden="true" />
                      </button>
                    ))}
                  </section>
                ))}
              </div>
            </div>
          )}
        </section>

        <aside className="sim-side glass" aria-label="Cómo decide el bot">
          <header className="side-head">
            <h2>Cómo decide el bot</h2>
            <label className="trace-toggle">
              <input type="checkbox" checked={showTrace} onChange={(e) => setShowTrace(e.target.checked)} /> Ver detalle
            </label>
          </header>
          <p className="muted">
            Motor {transport.mode === 'local' ? 'en el navegador (solo reglas)' : 'en el servidor del bot'} · mismo código
            que responde en WhatsApp.
          </p>
          <label className="name-field">
            <span>Tu nombre en WhatsApp</span>
            <input value={profileName} onChange={(e) => setProfileName(e.target.value.slice(0, 40))} />
          </label>

          {orders.length > 0 && (
            <section className="side-orders">
              <h3>Pedidos creados</h3>
              {orders.map((o) => (
                <div key={o.order.id} className="side-order">
                  <strong>📦 Pedido {o.order.number}</strong>
                  <pre>{o.summary}</pre>
                </div>
              ))}
              {ADMIN_URL && (
                <a className="btn btn-primary btn-sm" href={ADMIN_URL} target="_blank" rel="noopener">
                  Ver en el panel
                </a>
              )}
            </section>
          )}

          {showTrace && (
            <ol className="trace">
              {turns.length === 0 && <li className="muted">Aquí verás intención, candidatos y preguntas elegidas.</li>}
              {[...turns].reverse().map((t) => (
                <li key={t.id}>
                  <strong>“{t.input}”</strong>
                  <ul>
                    {t.trace.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}
        </aside>
      </main>
    </>
  )
}

function BotBubble({
  reply,
  at,
  storeSlug,
  disabled,
  onChoose,
  onOpenList,
}: {
  reply: Outgoing
  at: number
  storeSlug: string
  disabled: boolean
  onChoose: (choice: Choice) => void
  onOpenList: (list: Extract<Outgoing, { kind: 'list' }>) => void
}) {
  const time = <time>{clockFmt.format(at)}</time>
  switch (reply.kind) {
    case 'text':
      return (
        <div className="bubble in">
          <span className="bubble-text">
            <WaText text={reply.text} />
          </span>
          {time}
        </div>
      )
    case 'link':
      return (
        <div className="bubble in">
          <span className="bubble-text">
            <WaText text={reply.text} />{' '}
            <a href={reply.url} target="_blank" rel="noopener">
              {reply.url}
            </a>
          </span>
          {time}
        </div>
      )
    case 'image':
      return (
        <div className="bubble in bubble-image">
          <Media storeSlug={storeSlug} imageKey={reply.imageKey} icon={reply.icon} label={reply.caption} className="wa-media" />
          <span className="bubble-text">
            <WaText text={reply.caption} />
          </span>
          {time}
        </div>
      )
    case 'location':
      return (
        <div className="bubble in">
          <div className="wa-map" aria-hidden="true">
            📍
          </div>
          <span className="bubble-text">
            <strong>{reply.name}</strong>
            <br />
            {reply.address}
          </span>
          {time}
        </div>
      )
    case 'buttons':
      return (
        <div className="bubble-group">
          <div className="bubble in">
            {reply.header && <strong className="bubble-header">{reply.header}</strong>}
            <span className="bubble-text">
              <WaText text={reply.text} />
            </span>
            {reply.footer && <small className="bubble-footer">{reply.footer}</small>}
            {time}
          </div>
          <div className="wa-buttons">
            {reply.choices.map((c) => (
              <button key={c.id} type="button" disabled={disabled} onClick={() => onChoose(c)}>
                ↩ {c.title}
              </button>
            ))}
          </div>
        </div>
      )
    case 'list':
      return (
        <div className="bubble-group">
          <div className="bubble in">
            {reply.header && <strong className="bubble-header">{reply.header}</strong>}
            <span className="bubble-text">
              <WaText text={reply.text} />
            </span>
            {time}
          </div>
          <div className="wa-buttons">
            <button type="button" disabled={disabled} onClick={() => onOpenList(reply)}>
              ☰ {reply.button}
            </button>
          </div>
        </div>
      )
  }
}
