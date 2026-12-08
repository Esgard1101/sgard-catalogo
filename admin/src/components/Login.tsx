import { useState, type FormEvent } from 'react'
import { api, ApiError, setToken } from '../lib/api'
import { supabase } from '../lib/supabase'
import { rangeStart } from '../hooks/useOrders'

export function Login({ storeName, onLogin }: { storeName: string; onLogin: () => void }) {
  const [email, setEmail] = useState('')
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const secret = value.trim()
    if (!secret || (supabase && !email.trim())) return
    setBusy(true)
    setError(null)
    try {
      if (supabase) {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password: secret })
        if (authError) throw new ApiError(401, 'Correo o contraseña incorrectos.')
        try {
          await api.listOrders(rangeStart('today', Date.now()))
        } catch (err) {
          await supabase.auth.signOut()
          if (err instanceof ApiError && err.status === 401) throw new ApiError(403, 'Esta cuenta no tiene acceso a la tienda.')
          throw err
        }
      } else {
        await api.listOrders(rangeStart('today', Date.now()), secret)
        setToken(secret)
      }
      onLogin()
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 && !supabase ? 'Token incorrecto.' : (err as Error).message)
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
        {supabase && (
          <label className="field">
            <span>Correo</span>
            <input
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoFocus
            />
          </label>
        )}
        <label className="field">
          <span>{supabase ? 'Contraseña' : 'Token de acceso'}</span>
          <input
            type="password"
            autoComplete="current-password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoFocus={!supabase}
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
