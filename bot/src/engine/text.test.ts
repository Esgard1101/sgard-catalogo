import { describe, expect, it } from 'vitest'
import { attributeNumbers, editDistance, normalize, numberMentions, pickQuantity, terms } from './text'

describe('normalización de texto', () => {
  it('convierte medidas, números en palabras y decimales', () => {
    expect(normalize('Quiero tres tubos de media')).toBe('quiero 3 tubos de 1/2in')
    expect(normalize('tubo de tres cuartos')).toBe('tubo de 3/4in')
    expect(normalize('llave 1/2"')).toBe('llave 1/2in')
    expect(normalize('stilson de 14 pulgadas')).toBe('stilson de 14in')
    expect(normalize('cable calibre 12')).toBe('cable 12awg')
    expect(normalize('media docena de focos')).toBe('6 de focos')
    expect(normalize('cemento 42.5 kg')).toBe('cemento 42d5 kg')
    expect(normalize('treinta y cinco clavos')).toBe('35 clavos')
  })

  it('lleva singular, plural, yeísmo y seseo al mismo término', () => {
    expect(terms('llaves')).toEqual(terms('llave'))
    expect(terms('yave')).toEqual(terms('llave'))
    expect(terms('tuvo')).toEqual(terms('tubo'))
    expect(terms('colores')).toEqual(terms('color'))
    expect(terms('semento')).toEqual(terms('cemento'))
    expect(terms('quiero un tubo para agua')).toEqual(['tubo', 'agua'])
  })

  it('distingue cantidades de medidas', () => {
    const q = (text: string, unit?: string) => pickQuantity(numberMentions(text), unit)
    expect(q('quiero 3 tubos de media')).toBe(3)
    expect(q('10 metros de cable', 'metro')).toBe(10)
    expect(q('tubo de 5 m', 'unidad')).toBeUndefined()
    expect(q('tubo de 4')).toBeUndefined()
    expect(q('un par de brochas')).toBe(2)
    expect(q('cinco')).toBe(5)
    expect(attributeNumbers(numberMentions('tubo de desague de 4'))).toEqual([4])
  })

  it('mide la distancia de edición con transposición y corte temprano', () => {
    expect(editDistance('semeto', 'semento', 1)).toBe(1)
    expect(editDistance('tbuo', 'tubo', 1)).toBe(1)
    expect(editDistance('martillo', 'tornillo', 1)).toBe(2)
  })
})
