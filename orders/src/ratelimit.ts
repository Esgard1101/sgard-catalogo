// Cubeta de fichas por clave (IP): permite ráfagas cortas y limita el promedio por minuto.
export class RateLimiter {
  private readonly buckets = new Map<string, { tokens: number; updated: number }>()
  private readonly perMinute: number
  private readonly burst: number

  constructor(perMinute: number, burst = perMinute) {
    this.perMinute = perMinute
    this.burst = burst
  }

  take(key: string, now: number): boolean {
    const bucket = this.buckets.get(key) ?? { tokens: this.burst, updated: now }
    const refill = ((now - bucket.updated) / 60_000) * this.perMinute
    bucket.tokens = Math.min(this.burst, bucket.tokens + Math.max(0, refill))
    bucket.updated = now
    const allowed = bucket.tokens >= 1
    if (allowed) bucket.tokens -= 1
    this.buckets.set(key, bucket)
    if (this.buckets.size > 10_000) this.prune(now)
    return allowed
  }

  private prune(now: number): void {
    for (const [key, b] of this.buckets) {
      if (now - b.updated > 10 * 60_000) this.buckets.delete(key)
    }
  }
}
