import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import {
  _resetSpeechForTest,
  buildFeedbackReadText,
  getSpeakingOwner,
  installSpeechUnlock,
  isAutoReadEnabled,
  setAutoReadEnabled,
  speak,
  speakAuto,
  splitSpeechChunks,
  stopAutoSpeaking,
  stopSpeaking,
  subscribeAutoRead,
  subscribeSpeaking,
  toggleAutoRead,
} from './speech'

interface FakeVoice {
  lang: string
  name: string
  localService?: boolean
}

class FakeUtterance {
  text: string
  lang = ''
  rate = 1
  volume = 1
  voice: FakeVoice | null = null
  onstart: (() => void) | null = null
  onend: (() => void) | null = null
  onerror: (() => void) | null = null

  constructor(text: string) {
    this.text = text
  }
}

function installFakeSpeech({
  voices = [{ lang: 'id-ID', name: 'Indonesian', localService: true }],
  cancelFiresError = false,
  paused = false,
}: {
  voices?: FakeVoice[]
  cancelFiresError?: boolean
  paused?: boolean
} = {}) {
  const spoken: FakeUtterance[] = []
  let cancelCount = 0
  let resumeCount = 0
  let current: FakeUtterance | null = null
  const winListeners = new Map<string, Set<() => void>>()

  const speechSynthesis = {
    speaking: false,
    pending: false,
    paused,
    getVoices: () => voices,
    cancel: () => {
      cancelCount += 1
      const prev = current
      current = null
      speechSynthesis.speaking = false
      speechSynthesis.pending = false
      if (cancelFiresError && prev?.onerror) {
        prev.onerror()
      }
    },
    resume: () => {
      resumeCount += 1
      speechSynthesis.paused = false
    },
    speak: (u: FakeUtterance) => {
      current = u
      speechSynthesis.speaking = true
      spoken.push(u)
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  }

  const store = new Map<string, string>()
  const localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v)
    },
    removeItem: (k: string) => {
      store.delete(k)
    },
  }

  const g = globalThis as unknown as { window?: Record<string, unknown> }
  const prevWindow = g.window
  g.window = {
    speechSynthesis,
    SpeechSynthesisUtterance: FakeUtterance,
    localStorage,
    addEventListener: (type: string, fn: () => void) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set())
      winListeners.get(type)!.add(fn)
    },
    removeEventListener: (type: string, fn: () => void) => {
      winListeners.get(type)?.delete(fn)
    },
  }

  return {
    spoken,
    store,
    speechSynthesis,
    get cancelCount() {
      return cancelCount
    },
    get resumeCount() {
      return resumeCount
    },
    dispatchWindow(type: string) {
      const fns = [...(winListeners.get(type) ?? [])]
      for (const fn of fns) fn()
    },
    restore() {
      if (prevWindow === undefined) delete g.window
      else g.window = prevWindow
    },
  }
}

describe('speech synthesis & owner tracking', () => {
  let cleanup: (() => void) | null = null

  beforeEach(() => {
    _resetSpeechForTest()
  })

  afterEach(() => {
    cleanup?.()
    cleanup = null
    _resetSpeechForTest()
  })

  test('safe no-op when speechSynthesis is unavailable', () => {
    expect(() => {
      speak('Halo dunia', 'btn-1')
      speakAuto('Halo otomatis', 'btn-1', 50)
      stopSpeaking('btn-1')
      stopAutoSpeaking()
      stopSpeaking()
    }).not.toThrow()
    expect(getSpeakingOwner()).toBeNull()
  })

  test('safe no-op when speakable text is empty', () => {
    const env = installFakeSpeech()
    cleanup = env.restore

    speak('   ', 'btn-1')
    speakAuto('   ', 'btn-1', 10)
    expect(env.spoken.length).toBe(0)
    expect(env.cancelCount).toBe(0)
    expect(getSpeakingOwner()).toBeNull()
  })

  test('prefers local Indonesian voices over network voices and avoids unnecessary cancel when idle', () => {
    const env = installFakeSpeech({
      voices: [
        { lang: 'en-US', name: 'English', localService: true },
        { lang: 'id-ID', name: 'Google Network ID', localService: false },
        { lang: 'id_ID', name: 'Local Bahasa Indonesia', localService: true },
      ],
      paused: true,
    })
    cleanup = env.restore

    const events: (string | null)[] = []
    const unsub = subscribeSpeaking(() => events.push(getSpeakingOwner()))

    speak('3 × 4 = 12', 'prompt-btn')
    expect(env.cancelCount).toBe(0)
    expect(env.resumeCount).toBe(1)
    expect(getSpeakingOwner()).toBe('prompt-btn')
    expect(env.spoken.length).toBe(1)
    expect(env.spoken[0].text).toBe('3 kali 4 sama dengan 12')
    expect(env.spoken[0].lang).toBe('id-ID')
    expect(env.spoken[0].rate).toBe(0.9)
    expect(env.spoken[0].voice?.name).toBe('Local Bahasa Indonesia')

    env.spoken[0].onend?.()
    expect(getSpeakingOwner()).toBeNull()

    speak('Petunjuk pertama', 'hint-1')
    expect(getSpeakingOwner()).toBe('hint-1')
    env.spoken[1].onerror?.()
    expect(getSpeakingOwner()).toBeNull()

    unsub()
    expect(events).toEqual(['prompt-btn', null, 'hint-1', null])
  })

  test('stopSpeaking(ownerId) only cancels matching owner; stopSpeaking() cancels unconditionally', () => {
    const env = installFakeSpeech()
    cleanup = env.restore

    speak('Soal pertama', 'prompt-btn')
    const cancelsAfterStart = env.cancelCount

    stopSpeaking('hint-btn')
    expect(env.cancelCount).toBe(cancelsAfterStart)
    expect(getSpeakingOwner()).toBe('prompt-btn')

    stopSpeaking('prompt-btn')
    expect(env.cancelCount).toBe(cancelsAfterStart + 1)
    expect(getSpeakingOwner()).toBeNull()

    speak('Penjelasan', 'feedback-btn')
    const cancelsBeforeGlobal = env.cancelCount
    stopSpeaking()
    expect(env.cancelCount).toBe(cancelsBeforeGlobal + 1)
    expect(getSpeakingOwner()).toBeNull()
  })

  test('stale onend/onerror from a cancelled utterance never clears a newer utterance', () => {
    const env = installFakeSpeech({ cancelFiresError: true })
    cleanup = env.restore

    speak('Pertama', 'owner-1')
    const first = env.spoken[0]

    speak('Kedua', 'owner-2')
    expect(env.cancelCount).toBe(1)
    expect(getSpeakingOwner()).toBe('owner-2')

    first.onend?.()
    expect(getSpeakingOwner()).toBe('owner-2')

    env.spoken[1].onend?.()
    expect(getSpeakingOwner()).toBeNull()
  })

  test('chunks long text (>160 chars) into sequential utterances and clears owner only after last chunk', () => {
    const env = installFakeSpeech()
    cleanup = env.restore

    const longText =
      'Kalimat pertama menjelaskan cara menghitung dengan teliti dan sabar setiap hari. ' +
      'Kalimat kedua memberikan contoh langkah yang sangat jelas untuk siswa sekolah dasar. ' +
      'Kalimat ketiga menyimpulkan jawabannya!'

    expect(splitSpeechChunks(longText).length).toBe(3)

    speak(longText, 'feedback:p1')
    expect(env.spoken.length).toBe(3)
    expect(getSpeakingOwner()).toBe('feedback:p1')

    // Ending earlier chunks does not clear active owner
    env.spoken[0].onstart?.()
    env.spoken[0].onend?.()
    expect(getSpeakingOwner()).toBe('feedback:p1')

    env.spoken[1].onstart?.()
    env.spoken[1].onend?.()
    expect(getSpeakingOwner()).toBe('feedback:p1')

    // Ending last chunk clears active owner
    env.spoken[2].onstart?.()
    env.spoken[2].onend?.()
    expect(getSpeakingOwner()).toBeNull()
  })

  test('watchdog fallback clears active owner if onend never fires', async () => {
    const env = installFakeSpeech()
    cleanup = env.restore

    const origSetTimeout = globalThis.setTimeout
    const scheduled: { fn: () => void; ms: number }[] = []
    globalThis.setTimeout = ((fn: () => void, ms?: number) => {
      scheduled.push({ fn, ms: ms ?? 0 })
      return scheduled.length as unknown as ReturnType<typeof setTimeout>
    }) as typeof setTimeout
    const origClearTimeout = globalThis.clearTimeout
    globalThis.clearTimeout = (() => {}) as typeof clearTimeout

    try {
      speak('Halo', 'btn-stuck')
      expect(getSpeakingOwner()).toBe('btn-stuck')
      const watchdog = scheduled.find((t) => t.ms >= 2000)
      expect(watchdog).toBeDefined()
      watchdog!.fn()
      expect(getSpeakingOwner()).toBeNull()
    } finally {
      globalThis.setTimeout = origSetTimeout
      globalThis.clearTimeout = origClearTimeout
    }
  })

  test('installSpeechUnlock queues speakAuto until first user gesture, then unlocks and flushes latest', () => {
    const env = installFakeSpeech()
    cleanup = env.restore

    installSpeechUnlock()

    speakAuto('Soal lama', 'prompt:1', 150)
    speakAuto('Soal terbaru', 'prompt:2', 150)
    expect(env.spoken.length).toBe(0)
    expect(getSpeakingOwner()).toBeNull()

    env.dispatchWindow('pointerdown')
    // Silent space unlock utterance + flushed latest auto-read
    expect(env.spoken.length).toBe(2)
    expect(env.spoken[0].text).toBe(' ')
    expect(env.spoken[0].volume).toBe(0)
    expect(env.spoken[1].text).toBe('Soal terbaru')
    expect(getSpeakingOwner()).toBe('prompt:2')
  })

  test('speakAuto respects delayMs and cancels cleanly on stopSpeaking(ownerId) or manual speak', async () => {
    const env = installFakeSpeech()
    cleanup = env.restore

    speakAuto('Umpan balik', 'feedback:p1', 25)
    expect(env.spoken.length).toBe(0)

    // Matching owner cancels pending delayed auto-read before it fires
    stopSpeaking('feedback:p1')
    await new Promise((r) => setTimeout(r, 40))
    expect(env.spoken.length).toBe(0)

    // Delayed auto-read fires when not cancelled
    speakAuto('Petunjuk satu', 'hint:p1:0', 15)
    expect(env.spoken.length).toBe(0)
    await new Promise((r) => setTimeout(r, 35))
    expect(env.spoken.length).toBe(1)
    expect(env.spoken[0].text).toBe('Petunjuk satu')
    expect(getSpeakingOwner()).toBe('hint:p1:0')
  })

  test('buildFeedbackReadText joins parts cleanly without double punctuation', () => {
    expect(buildFeedbackReadText('Hebat! Kamu teliti sekali.', null, '3 × 4 = 12.')).toBe('Hebat! Kamu teliti sekali. 3 × 4 = 12.')
    expect(buildFeedbackReadText('Hampir! Coba lagi ya!', null, null)).toBe('Hampir! Coba lagi ya!')
    expect(buildFeedbackReadText('Belum tepat.', '12', 'Karena 3 × 4 = 12')).toBe('Belum tepat. Jawabannya: 12. Karena 3 × 4 = 12.')
    expect(buildFeedbackReadText('Benar', null, null)).toBe('Benar.')
  })

  test('stopAutoSpeaking stops auto-read without cancelling manual ReadAloud playback', () => {
    const env = installFakeSpeech()
    cleanup = env.restore

    speakAuto('Otomatis', 'prompt:p1', 0)
    expect(getSpeakingOwner()).toBe('prompt:p1')
    stopAutoSpeaking()
    expect(getSpeakingOwner()).toBeNull()

    speak('Manual', 'prompt:p1')
    expect(getSpeakingOwner()).toBe('prompt:p1')
    const cancelsBefore = env.cancelCount
    stopAutoSpeaking()
    expect(env.cancelCount).toBe(cancelsBefore)
    expect(getSpeakingOwner()).toBe('prompt:p1')
  })
})

describe('auto-read preference', () => {
  let cleanup: (() => void) | null = null

  beforeEach(() => {
    _resetSpeechForTest()
  })

  afterEach(() => {
    cleanup?.()
    cleanup = null
    _resetSpeechForTest()
  })

  test('defaults to false when localStorage is unavailable', () => {
    expect(isAutoReadEnabled()).toBe(false)
  })

  test('persists to localStorage and notifies subscribers on set/toggle', () => {
    const env = installFakeSpeech()
    cleanup = env.restore

    expect(isAutoReadEnabled()).toBe(false)

    let calls = 0
    const off = subscribeAutoRead(() => {
      calls += 1
    })

    setAutoReadEnabled(true)
    expect(isAutoReadEnabled()).toBe(true)
    expect(env.store.get('suugaku:auto-read')).toBe('on')

    expect(toggleAutoRead()).toBe(false)
    expect(isAutoReadEnabled()).toBe(false)
    expect(env.store.get('suugaku:auto-read')).toBe('off')

    expect(toggleAutoRead()).toBe(true)
    expect(isAutoReadEnabled()).toBe(true)
    expect(calls).toBe(3)

    off()
    setAutoReadEnabled(false)
    expect(calls).toBe(3)
  })

  test('reads stored "on" preference on fresh init', () => {
    const env = installFakeSpeech()
    cleanup = env.restore
    env.store.set('suugaku:auto-read', 'on')

    _resetSpeechForTest()
    expect(isAutoReadEnabled()).toBe(true)
  })

  test('handles throwing localStorage gracefully', () => {
    const g = globalThis as unknown as { window?: Record<string, unknown> }
    const prevWindow = g.window
    g.window = {
      localStorage: {
        getItem() {
          throw new Error('SecurityError')
        },
        setItem() {
          throw new Error('QuotaExceededError')
        },
      },
    }
    cleanup = () => {
      if (prevWindow === undefined) delete g.window
      else g.window = prevWindow
    }

    expect(isAutoReadEnabled()).toBe(false)
    expect(() => setAutoReadEnabled(true)).not.toThrow()
    expect(isAutoReadEnabled()).toBe(true)
  })
})
