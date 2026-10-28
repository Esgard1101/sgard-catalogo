import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  formatPEN,
  getStore,
  summarizeOrders,
  type Order,
  type OrderChannel,
  type OrderStatus,
} from '@sgard/core'
import { LiquidBackground, useGlassLight, useGlassQuality } from '@sgard/ui'
import { devToken, getToken, setToken, STORE_SLUG } from './lib/api'
import { CHANNEL_META, CHANNELS, TZ_OFFSET_MINUTES } from './lib/format'
import { playChime, primeSound } from './lib/sound'
import { useOrders, type Range } from './hooks/useOrders'
import { Login } from './components/Login'
import { KpiRow } from './components/KpiRow'
import { HourlyChart } from './components/HourlyChart'
import { ChannelBar } from './components/ChannelBar'
import { OrderBoard } from './components/OrderBoard'
import { OrderDrawer } from './components/OrderDrawer'

const store = getStore(STORE_SLUG)
const RANGES: { id: Range; label: string; inline: string }[] = [
  { id: 'today', label: 'Hoy', inline: 'hoy' },
  { id: '7d', label: '7 días', inline: 'en 7 días' },
  { id: '30d', label: '30 días', inline: 'en 30 días' },
]

function initialToken(): string | null {
  const saved = getToken()
  if (saved) return saved
  const dev = devToken()
  if (dev) setToken(dev)
  return dev
}

export default function App() {
  useGlassQuality()
  useGlassLight()
  const [token, setTokenState] = useState(initialToken)

  useEffect(() => primeSound(), [])
  useEffect(() => {
    if (store) {
      document.documentElement.style.setProperty('--primary', store.theme.primary)
      document.documentElement.style.setProperty('--primary-text', store.theme.primaryText)
    }
  }, [])

  const logout = useCallback(() => {
    setToken(null)
    setTokenState(null)
  }, [])

  return (
    <>
      <LiquidBackground />
      {token ? (
        <Dashboard onLogout={logout} />
      ) : (
        <Login storeName={store?.name ?? STORE_SLUG} onLogin={setTokenState} />
      )}
    </>
  )
}

interface Toast {
  id: string
  text: string
}

function Dashboard({ onLogout }: { onLogout: () => void }) {
  const [range, setRange] = useState<Range>('today')
  const [channel, setChannel] = useState<OrderChannel | 'all'>('all')
  const [query, setQuery] = useState('')
  const [showCancelled, setShowCancelled] = useState(false)
  const [sound, setSound] = useState(true)
  const [openId, setOpenId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])

  const pushToast = useCallback((text: string) => {
    const id = `${Date.now()}-${Math.random()}`
    setToasts((prev) => [...prev.slice(-2), { id, text }])
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5000)
  }, [])

  const onCreated = useCallback(
    (order: Order) => {
      setNow(Date.now())
      pushToast(`🛎️ Nuevo pedido ${order.number} · ${order.customer.name} · ${formatPEN(order.total)}`)
      if (sound) playChime()
    },
    [pushToast, sound],
  )

  const { orders, loading, error, live, fresh, changeStatus } = useOrders({
    range,
    onCreated,
    onUnauthorized: onLogout,
  })

  // Un solo recorte de datos para indicadores, gráficos y tablero (los números siempre coinciden).
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return orders.filter(
      (o) =>
        (channel === 'all' || o.channel === channel) &&
        (!q || o.number.includes(q) || o.customer.name.toLowerCase().includes(q)),
    )
  }, [orders, channel, query])
  const summary = useMemo(() => summarizeOrders(visible, TZ_OFFSET_MINUTES), [visible])
  const rangeInfo = RANGES.find((r) => r.id === range)!
  const opened = openId ? orders.find((o) => o.id === openId) ?? null : null

  useEffect(() => {
    document.title = summary.pending ? `(${summary.pending}) Panel de pedidos` : 'Panel de pedidos'
  }, [summary.pending])

  const advance = async (order: Order, status: OrderStatus) => {
    setBusyId(order.id)
    try {
      await changeStatus(order.id, status)
    } catch (e) {
      pushToast(`⚠️ ${(e as Error).message}`)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="shell">
      <aside className="side glass glass-blur" aria-label="Secciones">
        <div className="side-brand">
          <span className="logo-mark" aria-hidden="true">
            📦
          </span>
          <div>
            <strong>SGARD</strong>
            <span className="muted">Panel del negocio</span>
          </div>
        </div>
        <nav className="side-nav">
          <span className="side-item active" aria-current="page">
            <span aria-hidden="true">🧾</span> Pedidos
          </span>
          <span className="side-item disabled" aria-disabled="true">
            <span aria-hidden="true">🧰</span> Productos <em>Próximamente</em>
          </span>
          <span className="side-item disabled" aria-disabled="true">
            <span aria-hidden="true">💬</span> Bot WhatsApp <em>Próximamente</em>
          </span>
          <span className="side-item disabled" aria-disabled="true">
            <span aria-hidden="true">⚙️</span> Ajustes <em>Próximamente</em>
          </span>
        </nav>
        {store?.demo && <p className="side-note">Demo con negocio y pedidos ficticios.</p>}
      </aside>

      <main className="main">
        <header className="topbar glass glass-blur">
          <div>
            <h1>Pedidos</h1>
            <p className="muted">{store?.name ?? STORE_SLUG}</p>
          </div>
          <div className="topbar-actions">
            <span className={`live live-${live}`} role="status">
              <span className="live-dot" aria-hidden="true" />
              {live === 'live' ? 'En vivo' : live === 'connecting' ? 'Conectando…' : 'Reconectando…'}
            </span>
            <button
              type="button"
              className="icon-btn glass"
              onClick={() => setSound((s) => !s)}
              aria-pressed={sound}
              aria-label={sound ? 'Silenciar avisos' : 'Activar sonido de avisos'}
            >
              <span aria-hidden="true">{sound ? '🔔' : '🔕'}</span>
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout}>
              Salir
            </button>
          </div>
        </header>

        <div className="filters" role="toolbar" aria-label="Filtros">
          <div className="segmented glass" role="radiogroup" aria-label="Rango">
            {RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                role="radio"
                aria-checked={range === r.id}
                className={range === r.id ? 'seg-btn active' : 'seg-btn'}
                onClick={() => setRange(r.id)}
              >
                {r.label}
              </button>
            ))}
          </div>
          <select
            className="select glass"
            value={channel}
            onChange={(e) => setChannel(e.target.value as OrderChannel | 'all')}
            aria-label="Canal"
          >
            <option value="all">Todos los canales</option>
            {CHANNELS.map((c) => (
              <option key={c} value={c}>
                {CHANNEL_META[c].label}
              </option>
            ))}
          </select>
          <label className="search-box glass">
            <span aria-hidden="true">🔍</span>
            <input
              type="search"
              placeholder="N.º de pedido o cliente"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Buscar pedidos"
            />
          </label>
          <label className="toggle">
            <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} />
            Ver cancelados
          </label>
        </div>

        {error && (
          <p className="banner-error" role="alert">
            {error}
          </p>
        )}

        <div className={loading && orders.length ? 'content refetching' : 'content'}>
          <KpiRow summary={summary} rangeLabel={rangeInfo.inline} />
          <section className="charts">
            <HourlyChart
              byHour={summary.byHour}
              title={range === 'today' ? 'Pedidos por hora' : 'Pedidos por hora del día'}
            />
            <ChannelBar byChannel={summary.byChannel} />
          </section>
          <OrderBoard
            orders={visible}
            fresh={fresh}
            now={now}
            showCancelled={showCancelled}
            busyId={busyId}
            onOpen={(o) => setOpenId(o.id)}
            onAdvance={advance}
          />
        </div>
      </main>

      {opened && (
        <OrderDrawer order={opened} busy={busyId === opened.id} onClose={() => setOpenId(null)} onChange={advance} />
      )}

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast glass glass-blur">
            {t.text}
          </div>
        ))}
      </div>
    </div>
  )
}
