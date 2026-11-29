import { useEffect } from 'react'
import { Volume2 } from 'lucide-react'
import type { Theme } from '../types'
import { readAloudRemajaEnabled, speak, stopSpeaking, useSpeechSupported } from '../lib/speech'

/** 🔊 button. Hidden when the browser has no Indonesian voice, and in remaja unless enabled. */
export function ReadAloud({ text, theme, size = 48 }: { text: string; theme: Theme; size?: number }) {
  const supported = useSpeechSupported()
  useEffect(() => () => stopSpeaking(), [text])
  if (!supported) return null
  if (theme === 'remaja' && !readAloudRemajaEnabled()) return null
  return (
    <button
      type="button"
      onClick={() => speak(text)}
      aria-label="Bacakan"
      title="Bacakan"
      style={{ width: size, height: size }}
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-sky-tint text-ink transition hover:brightness-95"
    >
      <Volume2 aria-hidden width={size * 0.54} height={size * 0.54} />
    </button>
  )
}
