import { describe, expect, it } from 'vitest'
import { formatPeruMobile, isProFeature, normalizePeruMobile } from './interest'

describe('celular peruano', () => {
  it('acepta formatos comunes y devuelve 51 + 9 dígitos', () => {
    expect(normalizePeruMobile('926735829')).toBe('51926735829')
    expect(normalizePeruMobile('926 735 829')).toBe('51926735829')
    expect(normalizePeruMobile('+51 926-735-829')).toBe('51926735829')
    expect(normalizePeruMobile('51926735829')).toBe('51926735829')
  })

  it('rechaza fijos, longitudes incorrectas y texto', () => {
    expect(normalizePeruMobile('014567890')).toBeNull()
    expect(normalizePeruMobile('92673582')).toBeNull()
    expect(normalizePeruMobile('9267358290')).toBeNull()
    expect(normalizePeruMobile('hola')).toBeNull()
  })

  it('formatea para mostrar', () => {
    expect(formatPeruMobile('51926735829')).toBe('+51 926 735 829')
  })

  it('valida funciones conocidas', () => {
    expect(isProFeature('bot-ia')).toBe(true)
    expect(isProFeature('stock')).toBe(false)
  })
})
