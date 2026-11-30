import { useEffect, useState } from 'react'
import { Volume2 } from 'lucide-react'
import { speak, stopSpeaking, useSpeechSupported } from '../lib/speech'

/** 🔊 button. Hidden when the browser has no Indonesian voice. */
export function ReadAloud({ text, size = 48 }: { text: string; size?: number }) {
  const supported = useSpeechSupported()
  const [pulse, setPulse] = useState(0)
  useEffect(() => () => stopSpeaking(), [text])
  if (!supported) return null
  return (
    <button
      type="button"
      onClick={() => {
        setPulse((p) => p + 1)
        speak(text)
      }}
      aria-label="Bacakan"
      title="Bacakan"
      style={{ width: size, height: size }}
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-sky-tint text-ink transition-transform duration-150 hover:scale-105 hover:brightness-95 active:scale-90"
    >
      <Volume2 key={pulse} aria-hidden width={size * 0.54} height={size * 0.54} className={pulse > 0 ? 'anim-pop-sm' : ''} />
    </button>
  )
}
