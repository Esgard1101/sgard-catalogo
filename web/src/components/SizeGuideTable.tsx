import type { SizeGuide } from '@sgard/core'

// Guía de tallas plegable: no ocupa espacio hasta que el comprador la abre.
export function SizeGuideTable({ guide }: { guide: SizeGuide }) {
  return (
    <details className="size-guide">
      <summary>📏 {guide.name}</summary>
      <div className="size-guide-scroll">
        <table>
          <thead>
            <tr>
              {guide.columns.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {guide.rows.map((row) => (
              <tr key={row[0]}>
                {row.map((cell, i) =>
                  i === 0 ? (
                    <th key={i} scope="row">
                      {cell}
                    </th>
                  ) : (
                    <td key={i}>{cell}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {guide.note && <p className="muted">{guide.note}</p>}
    </details>
  )
}
