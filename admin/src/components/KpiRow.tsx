import { formatPEN, type OrdersSummary } from '@sgard/core'
import { compactNumber } from '../lib/format'

export function KpiRow({ summary, rangeLabel }: { summary: OrdersSummary; rangeLabel: string }) {
  return (
    <section className="kpis" aria-label="Indicadores">
      <article className="kpi glass">
        <span className="kpi-label">Pedidos {rangeLabel}</span>
        <strong className="kpi-value">{compactNumber(summary.count)}</strong>
        <span className="kpi-sub">{summary.byStatus.cancelado} cancelados</span>
      </article>
      <article className="kpi glass">
        <span className="kpi-label">Monto referencial</span>
        <strong className="kpi-value">{formatPEN(summary.total)}</strong>
        <span className="kpi-sub">Sin pedidos cancelados</span>
      </article>
      <article className="kpi glass">
        <span className="kpi-label">Ticket promedio</span>
        <strong className="kpi-value">{formatPEN(summary.averageTicket)}</strong>
        <span className="kpi-sub">Por pedido</span>
      </article>
      <article className="kpi glass">
        <span className="kpi-label">Por atender</span>
        <strong className="kpi-value">{summary.pending}</strong>
        <span className="kpi-sub">
          <span className="status-dot tone-warning" aria-hidden="true" /> Nuevos sin confirmar
        </span>
      </article>
    </section>
  )
}
