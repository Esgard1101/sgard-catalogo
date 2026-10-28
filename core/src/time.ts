const DAY = 86_400_000

// Inicio del día local (offset fijo en minutos respecto a UTC; Perú = -300).
export function startOfLocalDay(ts: number, offsetMinutes: number): number {
  const offset = offsetMinutes * 60_000
  return Math.floor((ts + offset) / DAY) * DAY - offset
}

export function localHour(ts: number, offsetMinutes: number): number {
  return new Date(ts + offsetMinutes * 60_000).getUTCHours()
}
