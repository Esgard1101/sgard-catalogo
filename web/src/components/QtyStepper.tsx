interface Props {
  value: number
  min: number
  max: number
  label: string
  onChange: (value: number) => void
}

export function QtyStepper({ value, min, max, label, onChange }: Props) {
  return (
    <div className="stepper">
      <button
        type="button"
        aria-label={`Quitar uno de ${label}`}
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        aria-label={`Cantidad de ${label}`}
        onChange={(e) => {
          if (e.target.value === '') return
          const n = Math.floor(Number(e.target.value))
          if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)))
        }}
      />
      <button
        type="button"
        aria-label={`Agregar uno de ${label}`}
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        +
      </button>
    </div>
  )
}
