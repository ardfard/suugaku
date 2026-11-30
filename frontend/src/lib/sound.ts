const STORAGE_KEY = 'suugaku:sound'

// Pentatonic scale frequencies (C5, D5, E5, G5, A5, C6, D6, E6, G6, A6)
// Used for musical keypad feedback so tapping numbers feels playful and harmonious.
export const KEYPAD_SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0]

let ctx: AudioContext | null = null
let master: GainNode | null = null
let enabledCache: boolean | null = null
const listeners = new Set<() => void>()

function readStoredPreference(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return true
    const v = window.localStorage.getItem(STORAGE_KEY)
    return v !== 'off'
  } catch {
    return true
  }
}

export function isSoundEnabled(): boolean {
  if (enabledCache === null) enabledCache = readStoredPreference()
  return enabledCache
}

export function setSoundEnabled(on: boolean): void {
  enabledCache = on
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off')
    }
  } catch {
    // ignore storage errors in private browsing
  }
  listeners.forEach((fn) => fn())
}

export function toggleSound(): boolean {
  const next = !isSoundEnabled()
  setSoundEnabled(next)
  if (next) sfx.toggleOn()
  return next
}

/** Reset cached state (useful for tests). */
export function _resetSoundForTest(): void {
  enabledCache = null
  ctx = null
  master = null
}

/** Subscribe to mute/unmute changes. Returns an unsubscribe function. */
export function subscribeSound(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** Pitch multiplier for answer streaks: climbs gently by semitone, capped at +5 semitones. */
export function streakPitch(streak: number): number {
  const steps = Math.max(0, Math.min(5, Math.floor(streak)))
  return Math.pow(2, steps / 12)
}

function getContext(): { ac: AudioContext; out: GainNode } | null {
  if (typeof window === 'undefined') return null
  const Ctor =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try {
    if (ctx && ctx.state === 'closed') {
      ctx = null
      master = null
    }
    if (!ctx) {
      ctx = new Ctor()
      const comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -14
      comp.knee.value = 18
      comp.ratio.value = 4
      comp.attack.value = 0.005
      comp.release.value = 0.1
      master = ctx.createGain()
      master.gain.value = 0.72
      master.connect(comp)
      comp.connect(ctx.destination)
    }
    if (ctx.state !== 'running') {
      void ctx.resume().catch(() => undefined)
    }
    return master ? { ac: ctx, out: master } : null
  } catch {
    return null
  }
}

interface ToneOpts {
  freq: number
  freqEnd?: number
  delay?: number
  duration?: number
  gain?: number
  type?: OscillatorType
  harmonic?: number
  cutoff?: number
}

/** Synthesize a single warm marimba/bell-like note with clean attack & exponential release. */
function playTone(ac: AudioContext, out: GainNode, opts: ToneOpts) {
  const now = ac.currentTime + (opts.delay ?? 0)
  const dur = opts.duration ?? 0.14
  const vol = opts.gain ?? 0.18

  const osc = ac.createOscillator()
  osc.type = opts.type ?? 'triangle'
  osc.frequency.setValueAtTime(opts.freq, now)
  if (opts.freqEnd !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), now + dur)
  }

  const env = ac.createGain()
  env.gain.setValueAtTime(0.0001, now)
  env.gain.linearRampToValueAtTime(vol, now + 0.008)
  env.gain.exponentialRampToValueAtTime(0.0001, now + dur)

  const filter = ac.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(opts.cutoff ?? 3200, now)

  osc.connect(filter)
  filter.connect(env)
  env.connect(out)

  osc.start(now)
  osc.stop(now + dur + 0.02)

  // Optional crisp overtone for bell/sparkle shimmer
  if (opts.harmonic) {
    const over = ac.createOscillator()
    over.type = 'sine'
    over.frequency.setValueAtTime(opts.freq * opts.harmonic, now)
    const oEnv = ac.createGain()
    oEnv.gain.setValueAtTime(0.0001, now)
    oEnv.gain.linearRampToValueAtTime(vol * 0.28, now + 0.006)
    oEnv.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.65)
    over.connect(oEnv)
    oEnv.connect(out)
    over.start(now)
    over.stop(now + dur + 0.02)
  }
}

function run(fn: (ac: AudioContext, out: GainNode) => void, ignoreMute = false) {
  if (!ignoreMute && !isSoundEnabled()) return
  const audio = getContext()
  if (!audio) return
  try {
    fn(audio.ac, audio.out)
  } catch {
    // never break UI on audio glitches
  }
}

export const sfx = {
  /** Soft wooden marimba pop. Pass a digit (0-9) for playful pentatonic keypad pitches. */
  tap(digit?: number) {
    run((ac, out) => {
      const base =
        digit !== undefined && Number.isFinite(digit)
          ? KEYPAD_SCALE[((Math.abs(Math.round(digit)) % KEYPAD_SCALE.length) + KEYPAD_SCALE.length) % KEYPAD_SCALE.length] * 0.65
          : 440
      playTone(ac, out, { freq: base, freqEnd: base * 0.88, duration: 0.065, gain: 0.13, type: 'triangle', cutoff: 2200 })
    })
  },

  /** Muted low wooden tick for deleting/backspacing. */
  backspace() {
    run((ac, out) => {
      playTone(ac, out, { freq: 290, freqEnd: 210, duration: 0.06, gain: 0.11, type: 'sine', cutoff: 1400 })
    })
  },

  /** Crisp bubbly pluck when selecting an answer card or profile. */
  select() {
    run((ac, out) => {
      playTone(ac, out, { freq: 392, freqEnd: 554.37, duration: 0.08, gain: 0.14, type: 'sine', cutoff: 2800 })
    })
  },

  /** Light ascending pluck for next step / next question / revealing an example line. */
  step() {
    run((ac, out) => {
      playTone(ac, out, { freq: 440, duration: 0.09, gain: 0.11, type: 'triangle', cutoff: 2600 })
      playTone(ac, out, { freq: 587.33, delay: 0.045, duration: 0.11, gain: 0.11, type: 'sine', cutoff: 3000 })
    })
  },

  /** Gentle descending pluck when stepping backwards. */
  back() {
    run((ac, out) => {
      playTone(ac, out, { freq: 493.88, duration: 0.08, gain: 0.09, type: 'sine', cutoff: 2000 })
      playTone(ac, out, { freq: 392, delay: 0.04, duration: 0.09, gain: 0.09, type: 'sine', cutoff: 1800 })
    })
  },

  /** Twinkling curiosity chime when revealing a hint. */
  hint() {
    run((ac, out) => {
      playTone(ac, out, { freq: 783.99, duration: 0.22, gain: 0.14, type: 'sine', harmonic: 2, cutoff: 4200 })
      playTone(ac, out, { freq: 1046.5, delay: 0.09, duration: 0.28, gain: 0.14, type: 'sine', harmonic: 2, cutoff: 4600 })
    })
  },

  /** Joyful sparkling arpeggio for a correct answer. Gently rises in pitch with streaks! */
  correct(streak = 0) {
    run((ac, out) => {
      const m = streakPitch(streak)
      const notes = [523.25, 659.25, 783.99, 1046.5]
      notes.forEach((n, i) => {
        playTone(ac, out, {
          freq: n * m,
          delay: i * 0.055,
          duration: i === notes.length - 1 ? 0.34 : 0.16,
          gain: i === notes.length - 1 ? 0.18 : 0.14,
          type: 'triangle',
          harmonic: 2,
          cutoff: 4500,
        })
      })
    })
  },

  /** Warm, gentle, non-punishing marimba dip when encouraging a retry. */
  retry() {
    run((ac, out) => {
      playTone(ac, out, { freq: 349.23, duration: 0.14, gain: 0.14, type: 'sine', cutoff: 1600 })
      playTone(ac, out, { freq: 293.66, delay: 0.1, duration: 0.2, gain: 0.14, type: 'sine', cutoff: 1400 })
    })
  },

  /** Calm, warm resolution notes when showing the explanation after a miss. */
  reveal() {
    run((ac, out) => {
      playTone(ac, out, { freq: 392.0, duration: 0.16, gain: 0.12, type: 'triangle', cutoff: 1800 })
      playTone(ac, out, { freq: 329.63, delay: 0.09, duration: 0.18, gain: 0.12, type: 'triangle', cutoff: 1800 })
      playTone(ac, out, { freq: 392.0, delay: 0.18, duration: 0.28, gain: 0.11, type: 'sine', cutoff: 2000 })
    })
  },

  /** Crystalline star ding synced to each earned star popping on SessionResult. */
  star(index: number) {
    run((ac, out) => {
      const freqs = [880, 1108.73, 1318.51]
      const f = freqs[Math.max(0, Math.min(freqs.length - 1, index))]
      playTone(ac, out, { freq: f, duration: 0.32, gain: 0.16, type: 'sine', harmonic: 2, cutoff: 5200 })
    })
  },

  /** Celebratory session-complete fanfare tailored to earned stars (or null = daily trophy). */
  fanfare(stars: number | null) {
    run((ac, out) => {
      if (stars === null || stars >= 3) {
        // Triumphant major fanfare + warm final chord
        const melody: [number, number, number][] = [
          [523.25, 0.0, 0.14],
          [659.25, 0.09, 0.14],
          [783.99, 0.18, 0.14],
          [1046.5, 0.28, 0.45],
        ]
        for (const [f, d, dur] of melody) {
          playTone(ac, out, { freq: f, delay: d, duration: dur, gain: 0.16, type: 'triangle', harmonic: 2, cutoff: 4800 })
        }
        // Final sparkle chord
        playTone(ac, out, { freq: 659.25, delay: 0.28, duration: 0.42, gain: 0.09, type: 'sine', cutoff: 3600 })
        playTone(ac, out, { freq: 783.99, delay: 0.28, duration: 0.42, gain: 0.09, type: 'sine', cutoff: 3600 })
      } else if (stars === 2) {
        // Cheerful upbeat chime
        const melody: [number, number, number][] = [
          [523.25, 0.0, 0.14],
          [659.25, 0.1, 0.16],
          [783.99, 0.2, 0.36],
        ]
        for (const [f, d, dur] of melody) {
          playTone(ac, out, { freq: f, delay: d, duration: dur, gain: 0.15, type: 'triangle', harmonic: 2, cutoff: 4200 })
        }
      } else {
        // Warm encouraging finish
        const melody: [number, number, number][] = [
          [392.0, 0.0, 0.16],
          [523.25, 0.11, 0.18],
          [659.25, 0.22, 0.36],
        ]
        for (const [f, d, dur] of melody) {
          playTone(ac, out, { freq: f, delay: d, duration: dur, gain: 0.13, type: 'sine', harmonic: 2, cutoff: 3200 })
        }
      }
    })
  },

  /** Cheerful inviting chime when entering a profile or starting an adventure. */
  whoosh() {
    run((ac, out) => {
      playTone(ac, out, { freq: 392.0, freqEnd: 523.25, duration: 0.14, gain: 0.12, type: 'sine', cutoff: 2600 })
      playTone(ac, out, { freq: 523.25, freqEnd: 659.25, delay: 0.07, duration: 0.18, gain: 0.12, type: 'triangle', cutoff: 3200 })
    })
  },

  /** Brief confirmation chirp played when re-enabling sound. */
  toggleOn() {
    run((ac, out) => {
      playTone(ac, out, { freq: 523.25, duration: 0.09, gain: 0.13, type: 'sine', cutoff: 3000 })
      playTone(ac, out, { freq: 783.99, delay: 0.055, duration: 0.14, gain: 0.13, type: 'sine', cutoff: 3400 })
    }, true)
  },
}
