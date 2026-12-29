import { useEffect, useRef, useState } from 'react'
import { Timer } from 'lucide-react'
import { COUNTDOWN_LOW_MS, clockLabel } from '../../lib/countdown'

const CHIP =
  'inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3 font-fredoka text-base font-semibold transition duration-150 active:scale-95 sm:h-12 sm:px-4 sm:text-lg'

/** Offer shown on the first problem while the timer is off. */
export function CountdownOffer({ minutes, onStart }: { minutes: number; onStart: () => void }) {
  return (
    <button
      type="button"
      onClick={onStart}
      aria-label={`Pakai timer ${minutes} menit`}
      title={`Pakai timer ${minutes} menit`}
      className={`${CHIP} bg-surface text-ink-2 ring-line hover:bg-surface-2`}
    >
      <Timer aria-hidden className="h-5 w-5" />
      <span className="hidden sm:inline">Timer</span> {minutes}
      <span className="hidden sm:inline">mnt</span>
    </button>
  )
}

/**
 * Running countdown. Keeps its own tick state so the problem card doesn't
 * re-render every second, and reads the wall clock so a throttled background
 * tab or a sleeping tablet still ends on time.
 */
export function CountdownChip({ endsAt, onExpire, onClick }: { endsAt: number; onExpire: () => void; onClick: () => void }) {
  const [left, setLeft] = useState(() => endsAt - Date.now())
  const expire = useRef(onExpire)
  useEffect(() => {
    expire.current = onExpire
  }, [onExpire])

  useEffect(() => {
    let id = 0
    const tick = () => {
      window.clearTimeout(id)
      const ms = endsAt - Date.now()
      setLeft(ms)
      if (ms <= 0) {
        document.removeEventListener('visibilitychange', tick)
        expire.current()
        return
      }
      // wake just after the displayed second changes
      id = window.setTimeout(tick, (ms % 1000) + 10)
    }
    document.addEventListener('visibilitychange', tick)
    tick()
    return () => {
      window.clearTimeout(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [endsAt])

  const low = left <= COUNTDOWN_LOW_MS
  return (
    <>
      <button
        type="button"
        onClick={onClick}
        aria-label={`Sisa waktu ${clockLabel(left)}. Matikan timer`}
        title="Matikan timer"
        className={`${CHIP} tabular-nums ${low ? 'bg-star-tint text-star-ink' : 'bg-surface text-ink ring-line hover:bg-surface-2'}`}
      >
        <Timer aria-hidden className="h-5 w-5" />
        {clockLabel(left)}
      </button>
      <span className="sr-only" aria-live="polite">
        {low && left > 0 ? 'Sisa waktu kurang dari 5 menit.' : ''}
      </span>
    </>
  )
}
