import { describe, expect, it } from 'vitest'
import { planGlass, shouldDowngrade, specularPosition } from './glass'

describe('calidad glass', () => {
  it('usa full en equipos capaces y respeta reducir movimiento', () => {
    expect(planGlass({ cores: 8, memoryGB: 8, supportsBackdrop: true })).toEqual({ quality: 'full', animate: true })
    expect(planGlass({ cores: 8, reducedMotion: true })).toEqual({ quality: 'full', animate: false })
  })

  it('baja a lite con poca memoria, ahorro de datos, sin soporte o transparencia reducida', () => {
    expect(planGlass({ memoryGB: 2 }).quality).toBe('lite')
    expect(planGlass({ saveData: true }).quality).toBe('lite')
    expect(planGlass({ supportsBackdrop: false }).quality).toBe('lite')
    expect(planGlass({ reducedTransparency: true })).toEqual({ quality: 'lite', animate: false })
  })

  it('degrada solo si la mediana de cuadros supera el presupuesto', () => {
    expect(shouldDowngrade(Array(30).fill(16.7))).toBe(false)
    expect(shouldDowngrade(Array(30).fill(33))).toBe(true)
    // Picos aislados no cuentan
    expect(shouldDowngrade([...Array(25).fill(16), 120, 150, 200])).toBe(false)
    // Muestra insuficiente
    expect(shouldDowngrade([40, 40, 40])).toBe(false)
  })

  it('calcula y limita la posición del brillo', () => {
    const rect = { left: 100, top: 100, width: 200, height: 100 }
    expect(specularPosition({ x: 200, y: 150 }, rect)).toEqual({ x: 50, y: 50 })
    expect(specularPosition({ x: 0, y: 500 }, rect)).toEqual({ x: 0, y: 100 })
    expect(specularPosition({ x: 0, y: 0 }, { left: 0, top: 0, width: 0, height: 0 })).toEqual({ x: 50, y: 0 })
  })
})
