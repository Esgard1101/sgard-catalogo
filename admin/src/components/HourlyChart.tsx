import { useState } from 'react'
import { hourLabel } from '../lib/format'

const BAND = 36
const PLOT_H = 140
const AXIS_W = 30
const AXIS_H = 22
const TOP = 16

function niceMax(n: number): number {
  if (n <= 4) return 4
  const step = Math.pow(10, Math.floor(Math.log10(n)))
  return Math.ceil(n / step) * step
}

// Columnas de una sola serie (sin leyenda: el título la nombra). Tooltip por columna,
// foco por teclado y tabla equivalente para leer valores sin pasar el mouse.
export function HourlyChart({ byHour, title }: { byHour: number[]; title: string }) {
  const [hover, setHover] = useState<number | null>(null)
  const withData = byHour.flatMap((v, h) => (v > 0 ? [h] : []))
  const first = Math.min(8, ...withData)
  const last = Math.max(20, ...withData)
  const hours = Array.from({ length: last - first + 1 }, (_, i) => first + i)
  const max = niceMax(Math.max(0, ...byHour))
  // Etiqueta selectiva: solo la primera hora con el valor máximo.
  const peakHour = byHour.indexOf(Math.max(0, ...byHour))
  const width = AXIS_W + hours.length * BAND
  const height = TOP + PLOT_H + AXIS_H
  const y = (v: number) => TOP + PLOT_H - (v / max) * PLOT_H
  const barW = Math.min(24, BAND * 0.6)

  return (
    <article className="card chart-card glass">
      <header className="card-head">
        <h2>{title}</h2>
        <span className="muted">Hora de Perú</span>
      </header>
      <div className="chart-wrap" onPointerLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${width} ${height}`} className="chart" role="group" aria-label={title}>
          {[0, max / 2, max].map((t) => (
            <g key={t}>
              <line x1={AXIS_W} x2={width} y1={y(t)} y2={y(t)} className={t === 0 ? 'axis' : 'grid'} />
              <text x={AXIS_W - 6} y={y(t) + 4} className="tick" textAnchor="end">
                {Number.isInteger(t) ? t : t.toFixed(1)}
              </text>
            </g>
          ))}
          {hours.map((h, i) => {
            const v = byHour[h] ?? 0
            const x = AXIS_W + i * BAND
            const top = y(v)
            const r = Math.min(4, (TOP + PLOT_H - top) / 2)
            const label = `${hourLabel(h)}: ${v} ${v === 1 ? 'pedido' : 'pedidos'}`
            return (
              <g
                key={h}
                tabIndex={0}
                role="img"
                aria-label={label}
                className={hover === h ? 'col active' : 'col'}
                onPointerEnter={() => setHover(h)}
                onFocus={() => setHover(h)}
                onBlur={() => setHover(null)}
              >
                <rect x={x} y={TOP} width={BAND} height={PLOT_H} className="hit" />
                {v > 0 && (
                  <path
                    className="bar"
                    d={`M${x + (BAND - barW) / 2},${TOP + PLOT_H} V${top + r} q0,-${r} ${r},-${r} H${x + (BAND + barW) / 2 - r} q${r},0 ${r},${r} V${TOP + PLOT_H} Z`}
                  />
                )}
                {v > 0 && h === peakHour && (
                  <text x={x + BAND / 2} y={top - 6} className="cap-label" textAnchor="middle">
                    {v}
                  </text>
                )}
                {(h % 2 === 0 || hours.length <= 10) && (
                  <text x={x + BAND / 2} y={height - 6} className="tick" textAnchor="middle">
                    {h}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
        {hover !== null && (
          <div
            className="tooltip"
            style={{ left: `${((AXIS_W + (hours.indexOf(hover) + 0.5) * BAND) / width) * 100}%` }}
            role="status"
          >
            <strong>{byHour[hover] ?? 0}</strong> pedidos
            <span>{hourLabel(hover)}</span>
          </div>
        )}
      </div>
      <details className="table-view">
        <summary>Ver tabla</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Hora</th>
              <th scope="col">Pedidos</th>
            </tr>
          </thead>
          <tbody>
            {hours.map((h) => (
              <tr key={h}>
                <td>{hourLabel(h)}</td>
                <td>{byHour[h] ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </article>
  )
}
