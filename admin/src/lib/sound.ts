// Aviso sonoro sin archivos: dos tonos cortos con WebAudio.
// Los navegadores solo permiten audio después de una interacción, así que el contexto
// se crea con el primer clic o tecla.
let ctx: AudioContext | null = null

export function primeSound(): void {
  const unlock = () => {
    try {
      ctx ??= new AudioContext()
      void ctx.resume()
    } catch {
      ctx = null
    }
  }
  window.addEventListener('pointerdown', unlock, { once: true })
  window.addEventListener('keydown', unlock, { once: true })
}

export function playChime(): void {
  if (!ctx || ctx.state !== 'running') return
  const start = ctx.currentTime
  for (const [i, freq] of [880, 1320].entries()) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq
    const t = start + i * 0.14
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35)
    osc.connect(gain).connect(ctx.destination)
    osc.start(t)
    osc.stop(t + 0.4)
  }
}
