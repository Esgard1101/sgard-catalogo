// Espacios de imagen de una tienda (clave, archivo destino, tamaño y prompt base).
// Compartido por image-manifest.mjs (IMAGENES.md) y generate-images.mjs (Codex).
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

export const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const STYLE =
  'sin texto, sin logos, sin marcas comerciales, sin personas reconocibles, sin marcas de agua'

export function loadStore(slug) {
  return JSON.parse(readFileSync(join(root, '../core/src/data', `${slug}.json`), 'utf8'))
}

export function buildSlots(slug) {
  const store = loadStore(slug)
  const slots = []
  const add = (key, size, ratio, prompt) =>
    slots.push({ key, file: `src/assets/img/${slug}/${key}.jpg`, size, ratio, prompt })

  const landing = store.landing ?? {}
  if (landing.heroImage) {
    add(
      landing.heroImage,
      '1200x900',
      '4:3',
      `Fotografía de portada para ${store.name} (${store.tagline}): composición de herramientas y materiales de ferretería sobre superficie de madera clara, luz cálida lateral, espacio vacío en la mitad inferior para texto, estilo editorial moderno; ${STYLE}.`,
    )
  }
  if (landing.promo?.image) {
    add(
      landing.promo.image,
      '600x600',
      '1:1',
      `Fotografía de producto para la promoción "${landing.promo.title}" (${landing.promo.text ?? ''}), objetos agrupados y centrados, fondo crema liso, luz suave de estudio; ${STYLE}.`,
    )
  }
  for (const c of store.categories) {
    if (!c.image) continue
    add(
      c.image,
      '256x256',
      '1:1',
      `Ícono 3D estilo clay que represente la categoría "${c.name}" de una ferretería, un solo objeto centrado, colores cálidos ámbar y naranja, fondo transparente o crema liso; ${STYLE}.`,
    )
  }
  for (const p of store.products) {
    if (!p.image) continue
    const variants = (p.optionGroups ?? []).map((g) => g.name.toLowerCase()).join(', ')
    add(
      p.image,
      '800x800',
      '1:1',
      `Fotografía de catálogo e-commerce de "${p.name}"${p.description ? ` (${p.description})` : ''}, producto genérico aislado y centrado, fondo crema cálido liso, luz suave de estudio, sombra suave${variants ? `, mostrar una sola variante neutra (${variants})` : ''}; ${STYLE}.`,
    )
  }
  return { store, slots }
}
