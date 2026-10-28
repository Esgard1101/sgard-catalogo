import { useState } from 'react'
import type { OrderChannel } from '@sgard/core'
import { CHANNEL_META, CHANNELS } from '../lib/format'

// Parte del total por canal: barra apilada con separación de 2 px, leyenda con números
// visibles (el color nunca va solo) y tooltip por segmento.
export function ChannelBar({ byChannel }: { byChannel: Record<OrderChannel, number> }) {
  const [hover, setHover] = useState<OrderChannel | null>(null)
  const total = CHANNELS.reduce((sum, c) => sum + byChannel[c], 0)
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0)
  const present = CHANNELS.filter((c) => byChannel[c] > 0)

  return (
    <article className="card glass">
      <header className="card-head">
        <h2>Origen de pedidos</h2>
        <span className="muted">{total} en total</span>
      </header>
      {total === 0 ? (
        <p className="empty">Sin pedidos en este rango.</p>
      ) : (
        <div className="stack-wrap" onPointerLeave={() => setHover(null)}>
          <div className="stack" role="img" aria-label="Pedidos por canal">
            {present.map((c) => (
              <span
                key={c}
                className={hover === c ? 'seg active' : 'seg'}
                style={{ flexGrow: byChannel[c], background: CHANNEL_META[c].series }}
                tabIndex={0}
                aria-label={`${CHANNEL_META[c].label}: ${byChannel[c]} (${pct(byChannel[c])} %)`}
                onPointerEnter={() => setHover(c)}
                onFocus={() => setHover(c)}
                onBlur={() => setHover(null)}
              />
            ))}
          </div>
          {hover && (
            <div className="tooltip tooltip-static" role="status">
              <strong>{byChannel[hover]}</strong> pedidos · {pct(byChannel[hover])} %
              <span>{CHANNEL_META[hover].label}</span>
            </div>
          )}
        </div>
      )}
      <ul className="legend">
        {CHANNELS.map((c) => (
          <li key={c}>
            <span className="swatch" style={{ background: CHANNEL_META[c].series }} aria-hidden="true" />
            <span>
              {CHANNEL_META[c].icon} {CHANNEL_META[c].label}
            </span>
            <strong>{byChannel[c]}</strong>
            <span className="muted">{pct(byChannel[c])} %</span>
          </li>
        ))}
      </ul>
    </article>
  )
}
