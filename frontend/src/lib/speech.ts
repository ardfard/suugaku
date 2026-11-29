import { useEffect, useState } from 'react'
import { speakable } from './math'

const SETTING_KEY = 'suugaku.readAloudRemaja'

function hasIndonesianVoice(): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false
  return window.speechSynthesis.getVoices().some((v) => v.lang.toLowerCase().replace('_', '-').startsWith('id'))
}

/** True when the browser can speak Indonesian. Voices load asynchronously. */
export function useSpeechSupported(): boolean {
  const [ok, setOk] = useState(hasIndonesianVoice)
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    const update = () => setOk(hasIndonesianVoice())
    update()
    window.speechSynthesis.addEventListener('voiceschanged', update)
    return () => window.speechSynthesis.removeEventListener('voiceschanged', update)
  }, [])
  return ok
}

export function speak(text: string) {
  if (!('speechSynthesis' in window)) return
  const synth = window.speechSynthesis
  synth.cancel()
  const u = new SpeechSynthesisUtterance(speakable(text))
  u.lang = 'id-ID'
  const voice = synth.getVoices().find((v) => v.lang.toLowerCase().replace('_', '-').startsWith('id'))
  if (voice) u.voice = voice
  u.rate = 0.9
  synth.speak(u)
}

export function stopSpeaking() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
}

/** Remaja hides read-aloud unless enabled in the parent settings (stored on this device). */
export function readAloudRemajaEnabled(): boolean {
  try {
    return localStorage.getItem(SETTING_KEY) === '1'
  } catch {
    return false
  }
}

export function setReadAloudRemaja(on: boolean) {
  try {
    localStorage.setItem(SETTING_KEY, on ? '1' : '0')
  } catch {
    /* storage unavailable */
  }
}
