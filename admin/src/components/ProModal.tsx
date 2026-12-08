import { useEffect, useRef, useState, type FormEvent } from 'react'
import { formatPeruMobile, normalizePeruMobile, type ProFeature } from '@sgard/core'
import { PRO_META, SALES_PHONE, salesWhatsAppUrl, sendLead, trackInterest } from '../lib/pro'

interface Props {
  feature: ProFeature
  onClose: () => void
}

// Puerta falsa: la función aún no existe; se mide el interés y se reserva el descuento con su WhatsApp.
export function ProModal({ feature, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [savedPhone, setSavedPhone] = useState<string | null>(null)
  const meta = PRO_META[feature]
  const waUrl = salesWhatsAppUrl(feature)

  // Sin cleanup: close() dispararía onClose (StrictMode monta dos veces); al desmontar sale del top layer solo.
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const phone = normalizePeruMobile(value)
    if (!phone) {
      setError('Escribe tu celular de 9 dígitos (empieza con 9).')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await sendLead(feature, phone)
      setSavedPhone(phone)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const whatsappLink = (label: string, primary: boolean) =>
    waUrl && (
      <a
        className={primary ? 'btn btn-wsp pro-wsp' : 'link'}
        href={waUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => trackInterest(feature, 'whatsapp')}
      >
        {label}
      </a>
    )

  return (
    <dialog
      ref={ref}
      className="pro-modal glass glass-blur"
      aria-labelledby="pro-title"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="pro-body">
        <header className="pro-head">
          <span className="pro-badge" aria-hidden="true">
            <span className="pro-crown">👑</span>
            <span className="pro-text">PRO</span>
          </span>
          <button type="button" className="btn-close" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </header>

        <div className="pro-hero">
          <span className="pro-icon" aria-hidden="true">
            {meta.icon}
          </span>
          <h2 id="pro-title">{meta.title}</h2>
          <p>{meta.pitch}</p>
        </div>

        <ul className="pro-bullets">
          {meta.bullets.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>

        {savedPhone ? (
          <div className="pro-done" role="status">
            <strong>¡Listo! Tu 50% está reservado.</strong>
            <p className="muted">
              Te escribiremos al {formatPeruMobile(savedPhone)} apenas {meta.title} esté disponible.
            </p>
            {whatsappLink('Escríbenos ahora por WhatsApp', true)}
            {SALES_PHONE && (
              <a className="link" href={`tel:+${SALES_PHONE}`}>
                o llámanos al {formatPeruMobile(SALES_PHONE)}
              </a>
            )}
          </div>
        ) : (
          <form className="pro-form" onSubmit={submit} noValidate>
            <p className="pro-offer">
              Estamos terminando esta función. Déjanos tu WhatsApp y te reservamos <strong>50% de descuento</strong> en
              el plan PRO cuando la lancemos.
            </p>
            <label className="field">
              <span>Tu WhatsApp</span>
              <span className="phone-field">
                <span className="phone-prefix" aria-hidden="true">
                  +51
                </span>
                <input
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  placeholder="9XX XXX XXX"
                  maxLength={15}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  aria-invalid={!!error}
                  aria-describedby={error ? 'pro-error' : undefined}
                  autoFocus
                />
              </span>
            </label>
            {error && (
              <p id="pro-error" className="form-error" role="alert">
                {error} {error.includes('WhatsApp') && whatsappLink('Abrir WhatsApp', false)}
              </p>
            )}
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Guardando…' : 'Reservar mi 50%'}
            </button>
            <p className="pro-consent">
              Solo usaremos tu número para escribirte sobre SGARD PRO. Pide que lo borremos cuando quieras.
            </p>
          </form>
        )}
      </div>
    </dialog>
  )
}
