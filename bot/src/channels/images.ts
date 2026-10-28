import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

// WhatsApp solo acepta JPG y PNG en mensajes de imagen; WebP/AVIF se quedan para la web.
const EXTENSIONS = ['jpg', 'jpeg', 'png'] as const
const SAFE_KEY = /^[a-z0-9-]+(\/[a-z0-9-]+)*$/

export const CONTENT_TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' }

// Busca la imagen de una clave ("products/tubo-pvc-agua") en la carpeta compartida con el catálogo.
export function findImageFile(imagesDir: string, storeSlug: string, key: string): { path: string; ext: string } | null {
  if (!SAFE_KEY.test(storeSlug) || !SAFE_KEY.test(key)) return null
  const root = resolve(imagesDir)
  for (const ext of EXTENSIONS) {
    const path = resolve(join(root, storeSlug, `${key}.${ext}`))
    if (path.startsWith(root) && existsSync(path)) return { path, ext }
  }
  return null
}

export function imageUrlResolver(imagesDir: string, publicBaseUrl: string | undefined, storeSlug: string) {
  return (key: string): string | null => {
    if (!publicBaseUrl?.startsWith('https://')) return null
    const file = findImageFile(imagesDir, storeSlug, key)
    return file ? `${publicBaseUrl.replace(/\/$/, '')}/img/${storeSlug}/${key}.${file.ext}` : null
  }
}
