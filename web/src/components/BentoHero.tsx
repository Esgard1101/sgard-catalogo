import type { Store } from '@sgard/core'
import { Media } from './Media'

interface Props {
  store: Store
  onStart: () => void
  onPromo: (categoryId?: string) => void
}

// Portada en bento grid: una pieza grande (titular + acción) y pocas piezas cortas.
// Máximo 5 piezas para no saturar antes del catálogo.
export function BentoHero({ store, onStart, onPromo }: Props) {
  const landing = store.landing
  if (!landing) return null
  const highlights = (landing.highlights ?? []).slice(0, 3)

  return (
    <section className="bento" aria-labelledby="hero-title">
      <article className="tile tile-hero glass">
        <Media
          storeSlug={store.slug}
          imageKey={landing.heroImage}
          icon={landing.heroIcon ?? '🛍️'}
          label={`Portada de ${store.name}`}
          className="tile-hero-media"
          eager
        />
        <div className="tile-hero-body">
          <span className="eyebrow">{store.name}</span>
          <h1 id="hero-title" className="hero-title">
            {landing.headline}
          </h1>
          {landing.subheadline && <p className="hero-sub">{landing.subheadline}</p>}
          <button type="button" className="btn btn-primary btn-arrow" onClick={onStart}>
            {landing.cta ?? 'Ver catálogo'}
            <span aria-hidden="true">→</span>
          </button>
        </div>
      </article>

      {highlights.map((h) => (
        <article key={h.title} className="tile tile-small glass">
          <span className="tile-icon" aria-hidden="true">
            {h.icon}
          </span>
          <strong>{h.title}</strong>
          <p className="muted">{h.text}</p>
        </article>
      ))}

      {(landing.hours || landing.address) && (
        <article className="tile tile-info glass">
          {landing.hours && (
            <p>
              <span aria-hidden="true">🕒</span> {landing.hours}
            </p>
          )}
          {landing.address && (
            <p>
              <span aria-hidden="true">📍</span> {landing.address}
            </p>
          )}
        </article>
      )}

      {landing.promo && (
        <article className="tile tile-promo glass" id="promo">
          <div className="tile-promo-body">
            {landing.promo.eyebrow && <span className="eyebrow">{landing.promo.eyebrow}</span>}
            <strong className="promo-title">{landing.promo.title}</strong>
            {landing.promo.text && <p className="muted">{landing.promo.text}</p>}
            <button
              type="button"
              className="btn btn-primary btn-arrow btn-sm"
              onClick={() => onPromo(landing.promo?.categoryId)}
            >
              {landing.promo.cta ?? 'Ver más'}
              <span aria-hidden="true">→</span>
            </button>
          </div>
          <Media
            storeSlug={store.slug}
            imageKey={landing.promo.image}
            icon={landing.promo.icon ?? '✨'}
            label={landing.promo.title}
            className="tile-promo-media"
          />
        </article>
      )}
    </section>
  )
}
