import { useEffect, useId, useState, type CSSProperties } from 'react'
import { AudioLines, Square, Volume2 } from 'lucide-react'
import {
  speak,
  stopAutoSpeaking,
  stopSpeaking,
  toggleAutoRead,
  useAutoReadEnabled,
  useSpeakingOwner,
  useSpeechSupported,
} from '../lib/speech'

export type ReadAloudTone = 'sky' | 'hint' | 'success' | 'warn'

const TONES: Record<ReadAloudTone, { idle: string; active: string }> = {
  sky: {
    idle: 'bg-sky-tint text-ink ring-1 ring-[color-mix(in_srgb,var(--sky)_40%,transparent)]',
    active: 'bg-sky-tint text-ink ring-2 ring-ink',
  },
  hint: {
    idle: 'bg-surface/90 text-[var(--hint-ink)] ring-1 ring-[color-mix(in_srgb,var(--hint-ink)_35%,transparent)]',
    active: 'bg-surface text-[var(--hint-ink)] ring-2 ring-[var(--hint-ink)]',
  },
  success: {
    idle: 'bg-surface/90 text-success-ink ring-1 ring-[color-mix(in_srgb,var(--success-ink)_35%,transparent)]',
    active: 'bg-surface text-success-ink ring-2 ring-success-ink',
  },
  warn: {
    idle: 'bg-surface/90 text-warn-ink ring-1 ring-[color-mix(in_srgb,var(--warn-ink)_35%,transparent)]',
    active: 'bg-surface text-warn-ink ring-2 ring-warn-ink',
  },
}

function sizeVars(size: number, mobileSize?: number): CSSProperties {
  return {
    ['--sz' as string]: `${size}px`,
    ['--sz-sm' as string]: `${mobileSize ?? size}px`,
  }
}

/** 🔊 button with play/stop toggle. Hidden when the browser has no Indonesian voice. */
export function ReadAloud({
  text,
  size = 48,
  mobileSize,
  label = 'Bacakan',
  tone = 'sky',
  ownerId,
  className = '',
}: {
  text: string
  size?: number
  mobileSize?: number
  label?: string
  tone?: ReadAloudTone
  ownerId?: string
  className?: string
}) {
  const fallbackId = useId()
  const id = ownerId ?? fallbackId
  const supported = useSpeechSupported()
  const [pulse, setPulse] = useState(0)
  const speaking = useSpeakingOwner() === id

  useEffect(() => () => stopSpeaking(id), [id, text])

  if (!supported) return null

  const toneClasses = speaking ? TONES[tone].active : TONES[tone].idle

  return (
    <button
      type="button"
      onClick={() => {
        if (speaking) {
          stopSpeaking(id)
          return
        }
        setPulse((p) => p + 1)
        speak(text, id)
      }}
      aria-label={label}
      aria-pressed={speaking}
      title={speaking ? 'Hentikan suara' : label}
      style={sizeVars(size, mobileSize)}
      className={`inline-flex h-[var(--sz-sm)] w-[var(--sz-sm)] shrink-0 items-center justify-center rounded-full transition-transform duration-150 hover:scale-105 hover:brightness-95 active:scale-90 sm:h-[var(--sz)] sm:w-[var(--sz)] ${toneClasses} ${className}`}
    >
      {speaking ? (
        <Square aria-hidden fill="currentColor" strokeWidth={2.5} className="h-[36%] w-[36%] anim-pop-sm" />
      ) : (
        <Volume2 key={pulse} aria-hidden className={`h-[54%] w-[54%] ${pulse > 0 ? 'anim-pop-sm' : ''}`} />
      )}
    </button>
  )
}

/**
 * Opt-in auto-read toggle for SD Awal sessions and lessons.
 * Hidden when the browser has no Indonesian voice.
 */
export function AutoReadToggle({
  size = 48,
  mobileSize,
  className = '',
}: {
  size?: number
  mobileSize?: number
  className?: string
}) {
  const supported = useSpeechSupported()
  const autoRead = useAutoReadEnabled()

  if (!supported) return null

  return (
    <button
      type="button"
      onClick={() => {
        const next = toggleAutoRead()
        if (!next) stopAutoSpeaking()
      }}
      aria-label="Bacakan otomatis"
      aria-pressed={autoRead}
      title={autoRead ? 'Bacakan otomatis aktif' : 'Bacakan otomatis mati'}
      style={sizeVars(size, mobileSize)}
      className={`relative inline-flex h-[var(--sz-sm)] w-[var(--sz-sm)] shrink-0 items-center justify-center rounded-full transition-transform duration-150 active:scale-90 sm:h-[var(--sz)] sm:w-[var(--sz)] ${
        autoRead
          ? 'bg-sky-tint text-ink ring-2 ring-ink hover:brightness-95'
          : 'bg-surface text-ink-3 ring-line hover:bg-surface-2'
      } ${className}`}
    >
      <AudioLines aria-hidden className={`h-[48%] w-[48%] ${autoRead ? 'anim-pop-sm' : ''}`} />
      {autoRead && (
        <span
          aria-hidden
          className="pointer-events-none absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-sky ring-2 ring-surface"
        />
      )}
    </button>
  )
}
