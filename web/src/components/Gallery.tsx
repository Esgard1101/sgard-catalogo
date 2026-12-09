import { useRef, useState } from 'react'
import type { Product } from '@sgard/core'
import { Media } from './Media'

interface Props {
  storeSlug: string
  product: Product
}

// Fotos del producto en carrusel deslizable (scroll-snap, sin librerías) con puntos de posición.
export function Gallery({ storeSlug, product }: Props) {
  const keys = [product.image, ...(product.images ?? [])]
  const [current, setCurrent] = useState(0)
  const track = useRef<HTMLDivElement>(null)

  const go = (i: number) => {
    const el = track.current
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' })
  }

  return (
    <div className="ps-gallery">
      <div
        className="ps-gallery-track"
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget
          setCurrent(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)))
        }}
      >
        {keys.map((key, i) => (
          <Media
            key={`${key}-${i}`}
            storeSlug={storeSlug}
            imageKey={key}
            icon={product.icon}
            label={`${product.name}, foto ${i + 1} de ${keys.length}`}
            className="ps-media ps-slide"
            eager={i === 0}
          />
        ))}
      </div>
      <div className="ps-dots">
        {keys.map((key, i) => (
          <button
            key={`${key}-${i}`}
            type="button"
            className={i === current ? 'dot on' : 'dot'}
            aria-label={`Ver foto ${i + 1}`}
            aria-current={i === current || undefined}
            onClick={() => go(i)}
          />
        ))}
      </div>
    </div>
  )
}
