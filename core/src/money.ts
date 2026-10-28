const formatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

// Formato fijo "S/ 1,234.50" con espacio normal, apto para el mensaje de WhatsApp.
export function formatPEN(cents: number): string {
  return `S/ ${formatter.format(cents / 100)}`
}
