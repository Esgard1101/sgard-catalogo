// Genera IMAGENES.md: lista de espacios de imagen de una tienda con ruta destino, tamaño y prompt.
// Uso: node scripts/image-manifest.mjs [slug]   (por defecto ferreteria-demo)
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildSlots, root } from './image-slots.mjs'

const slug = process.argv[2] ?? 'ferreteria-demo'
const { store, slots } = buildSlots(slug)

const rows = slots
  .map((s) => `| \`${s.key}\` | \`${s.file}\` | ${s.size} (${s.ratio}) | ${s.prompt.replace(/\|/g, '/')} |`)
  .join('\n')

const md = `# Imágenes pendientes — ${store.name}

Generado por \`npm run images:manifest\` desde \`core/src/data/${slug}.json\`. No editar a mano.

## Cómo usarlo

Automático (usa tu plan de ChatGPT vía Codex CLI, sin API key): \`node scripts/generate-images.mjs --key hero\`. Estilo de marca en \`marca/${slug}/BRIEF.md\`; fotos de referencia en \`marca/${slug}/estilo/\` y \`marca/${slug}/referencias/<clave>.jpg\`.

Manual:

1. Genera cada imagen con el prompt de la tabla.
2. Guárdala en la ruta indicada, en \`.jpg\`: sirve para la web y para el bot de WhatsApp (que solo acepta JPG o PNG de hasta 5 MB). Si quieres una versión más liviana para la web, agrega además un \`.webp\` con el mismo nombre.
3. Recarga la app: la imagen reemplaza al marcador automáticamente (no hay que tocar el JSON).
4. Peso objetivo: ≤ 120 KB por producto, ≤ 250 KB la portada.

Las imágenes son ilustrativas de una demo con negocio ficticio. No usar fotos de marcas reales ni de otros catálogos.

| Clave | Archivo | Tamaño | Prompt |
| --- | --- | --- | --- |
${rows}

Total: ${slots.length} imágenes.
`

writeFileSync(join(root, 'IMAGENES.md'), md)
console.log(`IMAGENES.md: ${slots.length} espacios para ${slug}`)
