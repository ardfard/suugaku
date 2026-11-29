import { useState } from 'react'
import { api, ApiError } from '../api'
import { PinPad } from './PinPad'
import { errorMessage } from '../lib/useAsync'

function pinError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'wrong_pin') return 'PIN salah. Coba lagi.'
    if (e.code === 'rate_limited') return 'Terlalu banyak percobaan. Tunggu sekitar satu menit.'
  }
  return errorMessage(e)
}

/** Unlock with an existing PIN. */
export function UnlockPin({ onUnlocked }: { onUnlocked: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <PinPad
      label="Masukkan PIN orang tua (4 angka)"
      disabled={busy}
      error={error}
      onComplete={async (pin) => {
        setBusy(true)
        setError(null)
        try {
          await api.unlock(pin)
          onUnlocked()
        } catch (e) {
          setError(pinError(e))
        } finally {
          setBusy(false)
        }
      }}
    />
  )
}

/** Create (or change) the parent PIN: enter twice. */
export function SetPin({ currentPin, onDone }: { currentPin?: string; onDone: () => void }) {
  const [first, setFirst] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <PinPad
      key={first ? 'confirm' : 'first'}
      label={first ? 'Ketik PIN yang sama sekali lagi' : 'Buat PIN baru (4 angka)'}
      disabled={busy}
      error={error}
      onComplete={async (pin) => {
        if (!first) {
          setFirst(pin)
          setError(null)
          return
        }
        if (pin !== first) {
          setFirst(null)
          setError('PIN tidak sama. Ulangi dari awal, ya.')
          return
        }
        setBusy(true)
        try {
          await api.setPin(pin, currentPin)
          onDone()
        } catch (e) {
          setFirst(null)
          setError(pinError(e))
        } finally {
          setBusy(false)
        }
      }}
    />
  )
}
