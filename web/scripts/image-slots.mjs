// Espacios de imagen de una tienda (clave, archivo destino, tamaño y prompt base).
// Compartido por image-manifest.mjs (IMAGENES.md) y generate-images.mjs (Codex).
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

export const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const STYLE =
  'sin texto, sin logos, sin marcas comerciales, sin personas reconocibles, sin marcas de agua'

export function loadStore(slug) {
  return JSON.parse(readFileSync(join(root, '../core/src/data', `${slug}.json`), 'utf8'))
}

// Textos por rubro. Se pueden reemplazar con marca/<slug>/prompts.json (mismas claves).
// Los valores por defecto corresponden a la ferretería de la primera demo.
const DEFAULT_PROMPTS = {
  heroScene:
    'composición de herramientas y materiales de ferretería sobre superficie de madera clara, luz cálida lateral',
  promoBackground: 'fondo crema liso',
  categoryBusiness: 'una ferretería',
  categoryColors: 'colores cálidos ámbar y naranja',
  categoryBackground: 'fondo transparente o crema liso',
  productBackground: 'fondo crema cálido liso',
  galleryView2: 'vista de detalle en primer plano (textura, costuras o acabado)',
  galleryView3: 'vista posterior o de costado del producto completo',
}

export function loadPrompts(slug) {
  const file = join(root, 'marca', slug, 'prompts.json')
  return { ...DEFAULT_PROMPTS, ...(existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}) }
}

export function buildSlots(slug) {
  const store = loadStore(slug)
  const t = loadPrompts(slug)
  const slots = []
  const add = (key, size, ratio, prompt) =>
    slots.push({ key, file: `src/assets/img/${slug}/${key}.jpg`, size, ratio, prompt })

  const landing = store.landing ?? {}
  if (landing.heroImage) {
    add(
      landing.heroImage,
      '1200x900',
      '4:3',
      `Fotografía de portada para ${store.name} (${store.tagline}): ${t.heroScene}, espacio vacío en la mitad inferior para texto, estilo editorial moderno; ${STYLE}.`,
    )
  }
  if (landing.promo?.image) {
    add(
      landing.promo.image,
      '600x600',
      '1:1',
      `Fotografía de producto para la promoción "${landing.promo.title}" (${landing.promo.text ?? ''}), objetos agrupados y centrados, ${t.promoBackground}, luz suave de estudio; ${STYLE}.`,
    )
  }
  for (const c of store.categories) {
    if (!c.image) continue
    add(
      c.image,
      '256x256',
      '1:1',
      `Ícono 3D estilo clay que represente la categoría "${c.name}" de ${t.categoryBusiness}, un solo objeto centrado, ${t.categoryColors}, ${t.categoryBackground}; ${STYLE}.`,
    )
  }
  for (const p of store.products) {
    if (!p.image) continue
    const variants = (p.optionGroups ?? []).map((g) => g.name.toLowerCase()).join(', ')
    // Si hay grupo de color, se fija el primero para que la foto principal y la galería coincidan.
    const color = p.optionGroups?.find((g) => g.id === 'color')?.options.find((o) => o.available !== false)?.name
    const colorText = color ? `, en color ${color.toLowerCase()}` : ''
    add(
      p.image,
      '800x800',
      '1:1',
      `Fotografía de catálogo e-commerce de "${p.name}"${p.description ? ` (${p.description})` : ''}, producto genérico aislado y centrado${colorText}, ${t.productBackground}, luz suave de estudio, sombra suave${variants ? `, mostrar una sola variante neutra (${variants})` : ''}; ${STYLE}.`,
    )
    // Galería: otras vistas del mismo producto, con el mismo fondo y la misma variante que la principal.
    const views = [t.galleryView2, t.galleryView3]
    ;(p.images ?? []).forEach((key, i) =>
      add(
        key,
        '800x800',
        '1:1',
        `Segunda fotografía de catálogo del mismo producto "${p.name}"${p.description ? ` (${p.description})` : ''}: ${views[i] ?? views[0]}${colorText}. Misma variante, mismo color, mismo fondo (${t.productBackground}) y misma luz que la foto principal; ${STYLE}.`,
      ),
    )
  }
  return { store, slots }
}
