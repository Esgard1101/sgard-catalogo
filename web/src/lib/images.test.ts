import { describe, expect, it } from 'vitest'
import { __test, resolveImage } from './images'

describe('imágenes', () => {
  it('indexa por tienda/clave y prefiere avif > webp > jpg > png', () => {
    const index = __test.buildIndex({
      '../assets/img/demo/products/a.png': '/a.png',
      '../assets/img/demo/products/a.webp': '/a.webp',
      '../assets/img/demo/hero.jpg': '/hero.jpg',
    })
    expect(index.get('demo/products/a')).toBe('/a.webp')
    expect(index.get('demo/hero')).toBe('/hero.jpg')
  })

  it('sin archivo devuelve undefined; URLs absolutas pasan sin cambios', () => {
    expect(resolveImage('ferreteria-demo', 'products/no-existe')).toBeUndefined()
    expect(resolveImage('ferreteria-demo', undefined)).toBeUndefined()
    expect(resolveImage('x', 'https://cdn.example.com/a.webp')).toBe('https://cdn.example.com/a.webp')
    expect(resolveImage('x', '/img/a.webp')).toBe('/img/a.webp')
  })
})
