import { useEffect, useMemo, useState } from 'react'
import {
  addItem,
  buildWhatsAppUrl,
  cartCount,
  needsConfiguration,
  normalizePhone,
  parseStoredLines,
  resolveLines,
  setQty,
  sizeGuideFor,
  type CartLine,
  type Checkout,
  type Product,
  type Store,
} from '@sgard/core'
import { LiquidBackground, useGlassLight, useGlassQuality } from '@sgard/ui'
import { getCatalog, storeSlugFromUrl } from './lib/catalog'
import { usePersistentState } from './hooks/usePersistentState'
import { BentoHero } from './components/BentoHero'
import { CategoryRail } from './components/CategoryRail'
import { ProductCard } from './components/ProductCard'
import { BottomNav } from './components/BottomNav'
import { CartSheet } from './components/CartSheet'
import { ProductSheet } from './components/ProductSheet'

const EMPTY_CHECKOUT: Checkout = { name: '', mode: 'pickup', address: '', note: '' }

// Se recuerdan los datos de quien compra; la fecha, la hora y quien recibe cambian en cada pedido.
function parseCheckout(raw: unknown): Checkout {
  if (typeof raw !== 'object' || raw === null) return EMPTY_CHECKOUT
  const r = raw as Partial<Checkout>
  return {
    name: typeof r.name === 'string' ? r.name : '',
    mode: r.mode === 'delivery' ? 'delivery' : 'pickup',
    address: typeof r.address === 'string' ? r.address : '',
    note: '',
    ...(typeof r.zoneId === 'string' ? { zoneId: r.zoneId } : {}),
  }
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(-2)
    .map((w) => w[0].toUpperCase())
    .join('')
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

function scrollToId(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
}

export default function App() {
  const [store, setStore] = useState<Store | null>(null)
  const [notFound, setNotFound] = useState(false)
  useGlassQuality()
  useGlassLight()

  useEffect(() => {
    const slug = storeSlugFromUrl(location.pathname, location.search)
    getCatalog(slug).then((s) => (s ? setStore(s) : setNotFound(true)))
  }, [])

  return (
    <>
      <LiquidBackground />
      {notFound && <p className="empty">Tienda no encontrada.</p>}
      {!notFound && !store && <p className="empty">Cargando…</p>}
      {store && <Catalog store={store} />}
    </>
  )
}

function Catalog({ store }: { store: Store }) {
  const [lines, setLines] = usePersistentState<CartLine[]>(`cart:v1:${store.slug}`, [], parseStoredLines)
  const [checkout, setCheckout] = usePersistentState<Checkout>('checkout:v1', EMPTY_CHECKOUT, parseCheckout)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string | null>(null)
  const [cartOpen, setCartOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [configuring, setConfiguring] = useState<Product | null>(null)

  useEffect(() => {
    document.title = store.demo ? `${store.name} (demo)` : store.name
    const root = document.documentElement.style
    root.setProperty('--primary', store.theme.primary)
    root.setProperty('--primary-text', store.theme.primaryText)
    for (const [prop, value] of [
      ['--theme-accent', store.theme.accent],
      ['--theme-accent-dark', store.theme.accentDark],
    ] as const) {
      if (value) root.setProperty(prop, value)
      else root.removeProperty(prop)
    }
  }, [store])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 1800)
    return () => clearTimeout(t)
  }, [toast])

  const logo = initials(store.name)
  const resolved = useMemo(() => resolveLines(store, lines), [store, lines])
  const count = cartCount(resolved)
  const phone = normalizePhone(store.whatsapp)
  const contactUrl = phone ? buildWhatsAppUrl(phone, `Hola ${store.name}, tengo una consulta.`) : null

  const q = normalize(query.trim())
  const products = useMemo(
    () =>
      store.products.filter(
        (p) => p.active && (!q || normalize(`${p.name} ${p.description ?? ''}`).includes(q)),
      ),
    [store, q],
  )
  const featured = store.products.filter((p) => p.active && p.featured)
  const sections = store.categories
    .filter((c) => !category || c.id === category)
    .map((c) => ({ category: c, items: products.filter((p) => p.categoryId === c.id) }))
    .filter((s) => s.items.length > 0)
  const browsing = !q && !category

  const addToCart = (line: CartLine, name: string) => {
    setLines((prev) => addItem(prev, line))
    setToast(`${name} agregado`)
  }

  const selectCategory = (id: string | null) => {
    setQuery('')
    setCategory(id)
    scrollToId('catalogo')
  }

  return (
    <>
      {store.demo && (
        <div className="demo-banner">
          Demo con negocio y precios ficticios ·{' '}
          <a href="https://www.instagram.com/sgard.ai/" target="_blank" rel="noopener">
            ¿Quieres uno para tu negocio?
          </a>
        </div>
      )}

      <header className="top glass glass-blur">
        <div className="top-row">
          <div className="brand">
            {store.logo ? (
              <img className="logo logo-img" src={store.logo} alt="" aria-hidden="true" />
            ) : (
              <span className="logo" aria-hidden="true">
                {logo}
              </span>
            )}
            <div>
              {store.landing?.greeting && <p className="greeting">{store.landing.greeting}</p>}
              <p className="brand-name">{store.name}</p>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn glass"
            onClick={() => setCartOpen(true)}
            aria-label={`Ver pedido, ${count} productos`}
          >
            <span aria-hidden="true">🛍️</span>
            {count > 0 && <span className="badge">{count}</span>}
          </button>
        </div>
        <label className="search glass">
          <span aria-hidden="true">🔍</span>
          <input
            type="search"
            placeholder={store.landing?.searchPlaceholder ?? 'Busca un producto…'}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              if (e.target.value) setCategory(null)
            }}
            aria-label="Buscar productos"
          />
        </label>
      </header>

      <main>
        {!q && (
          <BentoHero
            store={store}
            onStart={() => scrollToId('catalogo')}
            onPromo={(id) => selectCategory(id ?? null)}
          />
        )}

        <div id="catalogo" className="anchor" />
        {!q && <CategoryRail store={store} active={category} onSelect={selectCategory} />}

        {browsing && featured.length > 0 && (
          <section className="block">
            <h2 className="block-title">Lo más pedido</h2>
            <div className="h-rail">
              {featured.map((p) => (
                <ProductCard
                  key={p.id}
                  storeSlug={store.slug}
                  product={p}
                  variant="rail"
                  onAdd={(line) => addToCart(line, p.name)}
                  onConfigure={setConfiguring}
                  configurable={needsConfiguration(p, store)}
                />
              ))}
            </div>
          </section>
        )}

        {q && (
          <p className="result-count">
            {products.length} resultado{products.length === 1 ? '' : 's'} para “{query.trim()}”
          </p>
        )}
        {products.length === 0 && <p className="empty">No encontramos productos con ese nombre.</p>}

        {sections.map(({ category: c, items }) => (
          <section key={c.id} className="block">
            <h2 className="block-title">
              <span aria-hidden="true">{c.icon}</span> {c.name}
            </h2>
            <div className="grid">
              {items.map((p) => (
                <ProductCard
                  key={p.id}
                  storeSlug={store.slug}
                  product={p}
                  onAdd={(line) => addToCart(line, p.name)}
                  onConfigure={setConfiguring}
                  configurable={needsConfiguration(p, store)}
                />
              ))}
            </div>
          </section>
        ))}
      </main>

      <footer className="foot muted">Hecho por SGARD · Catálogo con pedido por WhatsApp</footer>

      {toast && (
        <div className="toast glass glass-blur" role="status">
          ✓ {toast}
        </div>
      )}

      <BottomNav
        count={count}
        onHome={() => {
          setQuery('')
          setCategory(null)
          window.scrollTo({ top: 0, behavior: 'smooth' })
        }}
        onCatalog={() => selectCategory(null)}
        onCart={() => setCartOpen(true)}
        onPromo={() => {
          setQuery('')
          scrollToId('promo')
        }}
        contactUrl={contactUrl}
      />

      {configuring && (
        <ProductSheet
          storeSlug={store.slug}
          product={configuring}
          sizeGuide={sizeGuideFor(store, configuring)}
          onAdd={(line) => addToCart(line, configuring.name)}
          onClose={() => setConfiguring(null)}
        />
      )}

      {cartOpen && (
        <CartSheet
          store={store}
          cart={lines}
          lines={resolved}
          checkout={checkout}
          onCheckoutChange={setCheckout}
          onQtyChange={(key, qty) => setLines((prev) => setQty(prev, key, qty))}
          onClear={() => {
            setLines([])
            setCartOpen(false)
          }}
          onClose={() => setCartOpen(false)}
        />
      )}
    </>
  )
}
