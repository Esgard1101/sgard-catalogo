import { useEffect } from 'react'
import { planGlass, shouldDowngrade, specularPosition, type DeviceSignals } from './glass'

const PROBE_FRAMES = 45

function readSignals(): DeviceSignals {
  const nav = navigator as Navigator & {
    deviceMemory?: number
    connection?: { saveData?: boolean }
  }
  return {
    cores: nav.hardwareConcurrency,
    memoryGB: nav.deviceMemory,
    saveData: nav.connection?.saveData,
    reducedTransparency: matchMedia('(prefers-reduced-transparency: reduce)').matches,
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    supportsBackdrop: CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)'),
  }
}

// Decide la calidad al cargar y, si arranca en "full", mide fluidez para degradar a "lite".
// Se expresa con clases en <html>: glass-lite y glass-still.
export function useGlassQuality() {
  useEffect(() => {
    const root = document.documentElement
    const plan = planGlass(readSignals())
    root.classList.toggle('glass-lite', plan.quality === 'lite')
    root.classList.toggle('glass-still', !plan.animate)
    if (plan.quality === 'lite') return

    const deltas: number[] = []
    let last = performance.now()
    let raf = requestAnimationFrame(function tick(now) {
      deltas.push(now - last)
      last = now
      if (deltas.length < PROBE_FRAMES) {
        raf = requestAnimationFrame(tick)
      } else if (shouldDowngrade(deltas.slice(5))) {
        root.classList.add('glass-lite', 'glass-still')
      }
    })
    return () => cancelAnimationFrame(raf)
  }, [])
}

// Brillo especular que sigue al puntero o al dedo sobre cualquier elemento .glass.
// Un solo listener delegado y como máximo una escritura de estilo por cuadro.
export function useGlassLight() {
  useEffect(() => {
    let raf = 0
    let pending: { el: HTMLElement; x: number; y: number } | null = null

    const onMove = (e: PointerEvent) => {
      if (document.documentElement.classList.contains('glass-lite')) return
      const el = (e.target as Element | null)?.closest<HTMLElement>('.glass')
      if (!el) return
      pending = { el, x: e.clientX, y: e.clientY }
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        if (!pending) return
        const pos = specularPosition(pending, pending.el.getBoundingClientRect())
        pending.el.style.setProperty('--mx', `${pos.x}%`)
        pending.el.style.setProperty('--my', `${pos.y}%`)
        pending = null
      })
    }

    document.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('pointerdown', onMove, { passive: true })
    return () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerdown', onMove)
      cancelAnimationFrame(raf)
    }
  }, [])
}
