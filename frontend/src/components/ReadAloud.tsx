import { useEffect } from 'react'
import { Volume2 } from 'lucide-react'
import { speak, stopSpeaking, useSpeechSupported } from '../lib/speech'

/** 🔊 button. Hidden when the browser has no Indonesian voice. */
export function ReadAloud({ text, size = 48 }: { text: string; size?: number }) {
  const supported = useSpeechSupported()
  useEffect(() => () => stopSpeaking(), [text])
  if (!supported) return null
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
