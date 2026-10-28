import { useState, type FormEvent } from 'react'
import { api, ApiError, setToken } from '../lib/api'
import { rangeStart } from '../hooks/useOrders'

export function Login({ storeName, onLogin }: { storeName: string; onLogin: (token: string) => void }) {
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const token = value.trim()
    if (!token) return
    setBusy(true)
    setError(null)
    try {
      await api.listOrders(rangeStart('today', Date.now()), token)
      setToken(token)
      onLogin(token)
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? 'Token incorrecto.' : (err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="login">
      <form className="login-card glass glass-blur" onSubmit={submit}>
        <span className="logo-mark" aria-hidden="true">
          📦
        </span>
        <h1>Panel de pedidos</h1>
        <p className="muted">{storeName}</p>
        <label className="field">
          <span>Token de acceso</span>
          <input
            type="password"
            autoComplete="current-password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
          />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Verificando…' : 'Entrar'}
        </button>
      </form>
    </main>
  )
}
