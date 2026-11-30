import { useEffect, useState } from 'react'
import { Delete } from 'lucide-react'
import { sfx } from '../lib/sound'

/** 4-digit PIN entry with on-screen keypad and keyboard support. */
export function PinPad({
  onComplete,
  disabled,
  error,
  label,
}: {
  onComplete: (pin: string) => void
  disabled?: boolean
  error?: string | null
  label: string
}) {
  const [pin, setPin] = useState('')

  useEffect(() => {
    if (error) sfx.retry()
  }, [error])

  const press = (k: string) => {
    if (disabled) return
    if (k === 'back') {
      if (pin.length > 0) sfx.backspace()
      return setPin(pin.slice(0, -1))
    }
    if (pin.length >= 4) return
    sfx.tap(Number(k))
    const next = pin + k
    setPin(next)
    if (next.length === 4)
      setTimeout(() => {
        setPin('')
        onComplete(next)
      }, 120)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') press('back')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="flex flex-col items-center gap-5">
      <p className="m-0 font-body text-lg text-ink-2" id="pin-label">
        {label}
      </p>
      <div className={`flex gap-4 ${error ? 'anim-nudge' : ''}`} role="img" aria-labelledby="pin-label" aria-label={`${pin.length} dari 4 angka`}>
        {[0, 1, 2, 3].map((i) => {
          const filled = i < pin.length
          return (
            <span
              key={filled ? `${i}-on` : `${i}-off`}
              className={`h-5 w-5 rounded-full transition ${filled ? 'anim-pop-sm' : ''}`}
              style={{ background: filled ? 'var(--ink)' : 'transparent', boxShadow: 'inset 0 0 0 2px var(--ink-3)' }}
            />
          )
        })}
      </div>
      {error && (
        <p role="alert" className="m-0 font-body font-bold text-warn-ink">
          {error}
        </p>
      )}
      <div className="grid grid-cols-3 gap-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back'].map((k, i) =>
          k === '' ? (
            <span key={i} />
          ) : (
            <button
              key={i}
              type="button"
              disabled={disabled}
              onClick={() => press(k)}
              aria-label={k === 'back' ? 'Hapus' : k}
              className="flex h-16 w-20 items-center justify-center rounded-card bg-surface font-fredoka text-2xl font-semibold text-ink ring-line transition hover:bg-surface-2 active:scale-95 disabled:opacity-50"
            >
              {k === 'back' ? <Delete aria-hidden className="h-6 w-6" /> : k}
            </button>
          ),
        )}
      </div>
    </div>
  )
}
