import { useSyncExternalStore } from 'react'
import { speakable } from './math'

const AUTO_READ_STORAGE_KEY = 'suugaku:auto-read'
const CHUNK_THRESHOLD = 160
const START_RETRY_MS = 600

let activeOwner: string | null = null
let activeWasAuto = false
let activeToken = 0
let currentUtterances: SpeechSynthesisUtterance[] = [] // strong ref avoids Chrome GC dropping onend
let watchdogTimer: ReturnType<typeof setTimeout> | undefined
let startCheckTimer: ReturnType<typeof setTimeout> | undefined
const speakingListeners = new Set<() => void>()

let pendingAutoToken = 0
let pendingAutoOwner: string | null = null
let pendingDelayTimer: ReturnType<typeof setTimeout> | undefined
let pendingUnlockSpeak: (() => void) | null = null
let unlockInstalled = false
let unlocked = false
let removeUnlockListeners: (() => void) | null = null

let autoReadCache: boolean | null = null
const autoReadListeners = new Set<() => void>()

let speechSupportedCache: boolean | null = null
const supportListeners = new Set<() => void>()
let removeVoicesListener: (() => void) | null = null

function getSynth(): SpeechSynthesis | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !window.speechSynthesis) return null
  return window.speechSynthesis
}

function getUtteranceCtor(): typeof SpeechSynthesisUtterance | undefined {
  if (typeof window === 'undefined') return undefined
  return (
    (window as unknown as { SpeechSynthesisUtterance?: typeof SpeechSynthesisUtterance }).SpeechSynthesisUtterance ??
    globalThis.SpeechSynthesisUtterance
  )
}

function isIndonesianVoice(v: SpeechSynthesisVoice): boolean {
  return v.lang.toLowerCase().replace('_', '-').startsWith('id')
}

function pickIndonesianVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | undefined {
  const voices = synth.getVoices().filter(isIndonesianVoice)
  if (voices.length === 0) return undefined
  // Prefer local voices to avoid Chrome's ~15s network-voice cutoff and offline failures.
  return voices.sort((a, b) => Number(Boolean(b.localService)) - Number(Boolean(a.localService)))[0]
}

function hasIndonesianVoice(): boolean {
  const synth = getSynth()
  if (!synth) return false
  return synth.getVoices().some(isIndonesianVoice)
}

function getSpeechSupportedSnapshot(): boolean {
  if (speechSupportedCache === null) speechSupportedCache = hasIndonesianVoice()
  return speechSupportedCache
}

function subscribeSpeechSupported(fn: () => void): () => void {
  supportListeners.add(fn)
  if (!removeVoicesListener) {
    const synth = getSynth()
    if (synth) {
      const update = () => {
        const next = hasIndonesianVoice()
        if (next === speechSupportedCache) return
        speechSupportedCache = next
        supportListeners.forEach((cb) => cb())
      }
      speechSupportedCache = hasIndonesianVoice()
      synth.addEventListener('voiceschanged', update)
      removeVoicesListener = () => {
        synth.removeEventListener('voiceschanged', update)
        removeVoicesListener = null
      }
    }
  }
  return () => {
    supportListeners.delete(fn)
    if (supportListeners.size === 0 && removeVoicesListener) {
      removeVoicesListener()
      speechSupportedCache = null
    }
  }
}

/** True when the browser can speak Indonesian. Voices load asynchronously. */
export function useSpeechSupported(): boolean {
  return useSyncExternalStore(subscribeSpeechSupported, getSpeechSupportedSnapshot, () => false)
}

function setActiveOwner(owner: string | null): void {
  if (activeOwner === owner) return
  activeOwner = owner
  speakingListeners.forEach((fn) => fn())
}

export function getSpeakingOwner(): string | null {
  return activeOwner
}

export function subscribeSpeaking(fn: () => void): () => void {
  speakingListeners.add(fn)
  return () => {
    speakingListeners.delete(fn)
  }
}

export function useSpeakingOwner(): string | null {
  return useSyncExternalStore(subscribeSpeaking, getSpeakingOwner, () => null)
}

export function splitSpeechChunks(text: string): string[] {
  if (text.length <= CHUNK_THRESHOLD) return [text]
  const parts = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
  return parts.length > 0 ? parts : [text]
}

/** Combine feedback title, revealed answer, and explanation cleanly without double punctuation. */
export function buildFeedbackReadText(
  title: string,
  correctText: string | null,
  explanation: string | null,
): string {
  return [title, correctText ? `Jawabannya: ${correctText}` : null, explanation]
    .map((part) => part?.trim() ?? '')
    .filter(Boolean)
    .map((part) => (/[.!?]$/.test(part) ? part : `${part}.`))
    .join(' ')
}

function clearSpeechTimers(): void {
  if (watchdogTimer !== undefined) {
    clearTimeout(watchdogTimer)
    watchdogTimer = undefined
  }
  if (startCheckTimer !== undefined) {
    clearTimeout(startCheckTimer)
    startCheckTimer = undefined
  }
}

function clearPendingAuto(): void {
  if (pendingDelayTimer !== undefined) {
    clearTimeout(pendingDelayTimer)
    pendingDelayTimer = undefined
  }
  pendingUnlockSpeak = null
  pendingAutoOwner = null
}

/**
 * Install one-time capture listeners so iOS Safari unlocks speechSynthesis
 * on the first user gesture and flushes any queued auto-read.
 */
export function installSpeechUnlock(): void {
  if (unlockInstalled || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return
  unlockInstalled = true
  const go = () => {
    if (unlocked) return
    unlocked = true
    removeUnlockListeners?.()
    removeUnlockListeners = null

    const synth = getSynth()
    const Utterance = getUtteranceCtor()
    if (synth && Utterance) {
      try {
        const u = new Utterance(' ')
        u.volume = 0
        synth.speak(u)
      } catch {
        // ignore unlock errors
      }
    }
    const cb = pendingUnlockSpeak
    pendingUnlockSpeak = null
    pendingAutoOwner = null
    cb?.()
  }
  window.addEventListener('pointerdown', go, { capture: true, once: true })
  window.addEventListener('keydown', go, { capture: true, once: true })
  removeUnlockListeners = () => {
    window.removeEventListener('pointerdown', go, { capture: true })
    window.removeEventListener('keydown', go, { capture: true })
  }
}

function speakNow(text: string, ownerId: string | undefined, isAuto: boolean): void {
  const synth = getSynth()
  const Utterance = getUtteranceCtor()
  if (!synth || !Utterance) return

  const spoken = speakable(text)
  if (!spoken) return

  pendingAutoToken += 1
  clearPendingAuto()
  clearSpeechTimers()

  const token = ++activeToken
  if (synth.speaking || synth.pending || currentUtterances.length > 0) {
    synth.cancel()
  }
  if (synth.paused) {
    synth.resume()
  }

  const chunks = splitSpeechChunks(spoken)
  const voice = pickIndonesianVoice(synth)

  const finish = () => {
    if (activeToken !== token) return
    clearSpeechTimers()
    currentUtterances = []
    activeWasAuto = false
    setActiveOwner(null)
  }

  const armWatchdog = (chunkText: string) => {
    if (watchdogTimer !== undefined) clearTimeout(watchdogTimer)
    watchdogTimer = setTimeout(finish, 2000 + chunkText.length * 110)
  }

  const utterances = chunks.map((chunk, idx) => {
    const u = new Utterance(chunk)
    u.lang = 'id-ID'
    if (voice) u.voice = voice
    u.rate = 0.9
    u.onstart = () => {
      if (activeToken !== token) return
      if (idx === 0 && startCheckTimer !== undefined) {
        clearTimeout(startCheckTimer)
        startCheckTimer = undefined
      }
      armWatchdog(chunk)
    }
    if (idx === chunks.length - 1) {
      u.onend = finish
    }
    u.onerror = finish
    return u
  })

  currentUtterances = utterances
  activeWasAuto = isAuto
  setActiveOwner(ownerId ?? null)
  armWatchdog(chunks[0])

  try {
    for (const u of utterances) {
      synth.speak(u)
    }
  } catch {
    finish()
    return
  }

  startCheckTimer = setTimeout(() => {
    startCheckTimer = undefined
    if (activeToken !== token) return
    if (!synth.speaking) {
      try {
        if (synth.paused) synth.resume()
        for (const u of utterances) {
          synth.speak(u)
        }
      } catch {
        finish()
      }
    }
  }, START_RETRY_MS)
}

/** Manual user-initiated read-aloud. */
export function speak(text: string, ownerId?: string): void {
  unlocked = true
  speakNow(text, ownerId, false)
}

/**
 * Automatic read-aloud for SD Awal.
 * Queues until the first gesture if `installSpeechUnlock()` hasn't unlocked yet;
 * otherwise waits `delayMs` so sound effects finish cleanly before speech starts.
 */
export function speakAuto(text: string, ownerId?: string, delayMs = 0): void {
  const synth = getSynth()
  const Utterance = getUtteranceCtor()
  if (!synth || !Utterance) return

  const spoken = speakable(text)
  if (!spoken) return

  const autoToken = ++pendingAutoToken
  clearPendingAuto()
  pendingAutoOwner = ownerId ?? null

  if (unlockInstalled && !unlocked) {
    pendingUnlockSpeak = () => {
      if (pendingAutoToken !== autoToken) return
      speakNow(text, ownerId, true)
    }
    return
  }

  if (delayMs > 0) {
    pendingDelayTimer = setTimeout(() => {
      pendingDelayTimer = undefined
      if (pendingAutoToken !== autoToken) return
      speakNow(text, ownerId, true)
    }, delayMs)
    return
  }

  speakNow(text, ownerId, true)
}

export function stopSpeaking(ownerId?: string): void {
  if (ownerId !== undefined) {
    if (pendingAutoOwner === ownerId) {
      pendingAutoToken += 1
      clearPendingAuto()
    }
    if (activeOwner !== ownerId) return
  } else {
    pendingAutoToken += 1
    clearPendingAuto()
  }

  activeToken += 1
  clearSpeechTimers()
  currentUtterances = []
  activeWasAuto = false
  setActiveOwner(null)

  const synth = getSynth()
  if (synth) synth.cancel()
}

/** Stop any pending or currently playing auto-read without cancelling manual ReadAloud playback. */
export function stopAutoSpeaking(): void {
  pendingAutoToken += 1
  clearPendingAuto()
  if (!activeWasAuto) return
  stopSpeaking()
}

function readStoredAutoRead(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false
    return window.localStorage.getItem(AUTO_READ_STORAGE_KEY) === 'on'
  } catch {
    return false
  }
}

export function isAutoReadEnabled(): boolean {
  if (autoReadCache === null) autoReadCache = readStoredAutoRead()
  return autoReadCache
}

export function setAutoReadEnabled(on: boolean): void {
  autoReadCache = on
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(AUTO_READ_STORAGE_KEY, on ? 'on' : 'off')
    }
  } catch {
    // ignore storage errors in private browsing
  }
  autoReadListeners.forEach((fn) => fn())
}

export function toggleAutoRead(): boolean {
  const next = !isAutoReadEnabled()
  setAutoReadEnabled(next)
  return next
}

export function subscribeAutoRead(fn: () => void): () => void {
  autoReadListeners.add(fn)
  return () => {
    autoReadListeners.delete(fn)
  }
}

export function useAutoReadEnabled(): boolean {
  return useSyncExternalStore(subscribeAutoRead, isAutoReadEnabled, () => false)
}

/** Reset cached state and active timers (useful for tests). */
export function _resetSpeechForTest(): void {
  clearSpeechTimers()
  clearPendingAuto()
  removeUnlockListeners?.()
  removeUnlockListeners = null
  removeVoicesListener?.()
  removeVoicesListener = null
  activeOwner = null
  activeWasAuto = false
  activeToken = 0
  pendingAutoToken = 0
  currentUtterances = []
  unlockInstalled = false
  unlocked = false
  autoReadCache = null
  speechSupportedCache = null
  speakingListeners.clear()
  autoReadListeners.clear()
  supportListeners.clear()
}
