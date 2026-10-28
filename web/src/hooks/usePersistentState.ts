import { useEffect, useState } from 'react'

// Estado guardado en localStorage. Si el almacenamiento falla (modo privado, bloqueado), funciona solo en memoria.
export function usePersistentState<T>(key: string, initial: T, parse: (raw: unknown) => T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      return raw ? parse(JSON.parse(raw)) : initial
    } catch {
      return initial
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // sin persistencia
    }
  }, [key, value])

  return [value, setValue] as const
}
