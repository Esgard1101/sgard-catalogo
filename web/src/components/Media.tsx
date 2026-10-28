import { resolveImage } from '../lib/images'

interface Props {
  storeSlug: string
  imageKey?: string
  icon?: string
  label: string
  className: string
  eager?: boolean
}

// Imagen si ya existe el archivo; si no, marcador con ícono y la clave del espacio (data-slot)
// para que el agente de imágenes sepa qué archivo generar.
export function Media({ storeSlug, imageKey, icon, label, className, eager }: Props) {
  const src = resolveImage(storeSlug, imageKey)
  if (src) {
    return (
      <div className={className}>
        <img src={src} alt={label} loading={eager ? 'eager' : 'lazy'} decoding="async" />
      </div>
    )
  }
  return (
    <div
      className={`${className} placeholder`}
      data-slot={imageKey}
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
    >
      <span aria-hidden="true">{icon}</span>
    </div>
  )
}
