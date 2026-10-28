import { describe, expect, it } from 'vitest'
import { getStore, type Store } from '@sgard/core'
import { matchOptions, productMap, searchProducts } from './search'
import { bestFacet } from './facets'

const store = getStore('ferreteria-demo') as Store
const ids = (text: string) => searchProducts(store, text).candidates.map((c) => c.id)
const sorted = (text: string) => ids(text).sort()

describe('búsqueda por campos semánticos', () => {
  it('encuentra las tres llaves para una consulta ambigua', () => {
    expect(sorted('¿tienen llave?')).toEqual(['llave-francesa', 'llave-paso', 'llave-stilson'])
  })

  it('prefiere el producto que cubre todos los términos', () => {
    expect(ids('llave de tubo')).toEqual(['llave-stilson'])
    expect(ids('tubo para agua')).toEqual(['tubo-pvc-agua'])
    expect(sorted('pintura para metal')).toEqual(['pintura-anticorrosiva', 'pintura-esmalte'])
  })

  it('usa la faceta tipo y las opciones mencionadas', () => {
    expect(sorted('tubo')).toEqual(['tubo-pvc-agua', 'tubo-pvc-desague', 'tubo-pvc-electrico'])
    expect(ids('cable rojo')).toEqual(['cable-thw'])
  })

  it('tolera errores de tipeo y yeísmo', () => {
    expect(ids('cemeto')).toEqual(['cemento-42'])
    expect(sorted('yaves')).toEqual(['llave-francesa', 'llave-paso', 'llave-stilson'])
  })

  it('devuelve vacío si nada coincide', () => {
    expect(ids('computadora')).toEqual([])
    expect(ids('quiero')).toEqual([])
  })

  it('pre-llena opciones por texto o por número de medida', () => {
    const desague = store.products.find((p) => p.id === 'tubo-pvc-desague')!
    const cable = store.products.find((p) => p.id === 'cable-thw')!
    expect(matchOptions(desague, [], [4])).toEqual({ medida: '4' })
    expect(matchOptions(cable, ['rojo', '12awg'])).toEqual({ calibre: '12', color: 'rojo' })
  })
})

describe('ganancia de información', () => {
  const pvc = ['tubo-pvc-agua', 'tubo-pvc-desague', 'codo-pvc', 'tubo-pvc-electrico'].map((id) => ({ id, score: 1 }))

  it('elige la faceta que más separa a los candidatos', () => {
    const best = bestFacet(pvc, productMap(store), [])
    expect(best?.key).toBe('uso')
    expect(best?.gain).toBeCloseTo(1.5, 5)
    expect(best?.groups.map((g) => g.value)).toEqual(['agua', 'desagüe', 'electricidad'])
  })

  it('no repite facetas y respeta la ganancia mínima', () => {
    expect(bestFacet(pvc, productMap(store), ['uso'])?.key).toBe('tipo')
    expect(bestFacet(pvc, productMap(store), ['uso', 'tipo'])).toBeNull()
  })
})
