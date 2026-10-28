// Imágenes por convención: src/assets/img/<tienda>/<clave>.<webp|avif|jpg|jpeg|png>
// Ej.: clave "products/tubo-pvc-agua" en la tienda "ferreteria-demo".
// Si el archivo no existe todavía, se muestra el marcador (sin peticiones 404).
// Fase 1: la API devolverá URLs absolutas, que pasan sin cambios.

const files = import.meta.glob('../assets/img/**/*.{webp,avif,jpg,jpeg,png}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

const PRIORITY = ['avif', 'webp', 'jpg', 'jpeg', 'png']

function buildIndex(entries: Record<string, string>): Map<string, string> {
  const index = new Map<string, { url: string; rank: number }>()
  for (const [path, url] of Object.entries(entries)) {
    const match = path.match(/assets\/img\/(.+)\.([a-z]+)$/)
    if (!match) continue
    const [, key, ext] = match
    const rank = PRIORITY.indexOf(ext)
    const current = index.get(key)
    if (!current || rank < current.rank) index.set(key, { url, rank })
  }
  return new Map([...index].map(([k, v]) => [k, v.url]))
}

const index = buildIndex(files)

export function resolveImage(storeSlug: string, key?: string): string | undefined {
  if (!key) return undefined
  if (/^(https?:)?\/\//.test(key) || key.startsWith('/')) return key
  return index.get(`${storeSlug}/${key}`)
}

export const __test = { buildIndex }
