// Calidad del efecto glass según el dispositivo.
// "full": blur real (backdrop-filter) en capas fijas y fondo animado.
// "lite": misma estética con transparencias sin blur y fondo estático; para celulares de gama baja.

export type GlassQuality = 'full' | 'lite'

export interface DeviceSignals {
  cores?: number
  memoryGB?: number
  saveData?: boolean
  reducedTransparency?: boolean
  reducedMotion?: boolean
  supportsBackdrop?: boolean
}

export interface GlassPlan {
  quality: GlassQuality
  animate: boolean
}

export function planGlass(s: DeviceSignals): GlassPlan {
  const weak =
    s.supportsBackdrop === false ||
    s.reducedTransparency === true ||
    s.saveData === true ||
    (s.memoryGB !== undefined && s.memoryGB <= 2) ||
    (s.cores !== undefined && s.cores <= 2)
  const quality: GlassQuality = weak ? 'lite' : 'full'
  return { quality, animate: quality === 'full' && !s.reducedMotion }
}

// Con calidad "full" se miden los primeros cuadros. Si la mediana supera ~22 ms (< 45 fps),
// el dispositivo no sostiene el blur y se baja a "lite".
export const FRAME_BUDGET_MS = 22

export function shouldDowngrade(frameDeltas: number[], budget = FRAME_BUDGET_MS): boolean {
  const valid = frameDeltas.filter((d) => d > 0 && d < 1000)
  if (valid.length < 10) return false
  const sorted = [...valid].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  return median > budget
}

// Posición del brillo especular dentro de un elemento, en porcentaje y limitada al rango 0–100.
export function specularPosition(
  pointer: { x: number; y: number },
  rect: { left: number; top: number; width: number; height: number },
): { x: number; y: number } {
  const clamp = (v: number) => Math.min(100, Math.max(0, v))
  if (rect.width <= 0 || rect.height <= 0) return { x: 50, y: 0 }
  return {
    x: clamp(((pointer.x - rect.left) / rect.width) * 100),
    y: clamp(((pointer.y - rect.top) / rect.height) * 100),
  }
}
