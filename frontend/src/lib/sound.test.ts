import { beforeEach, describe, expect, test } from 'bun:test'
import { _resetSoundForTest, isSoundEnabled, KEYPAD_SCALE, setSoundEnabled, sfx, streakPitch, subscribeSound, toggleSound } from './sound'

describe('sound preferences & helpers', () => {
  beforeEach(() => {
    _resetSoundForTest()
  })

  test('defaults to enabled when localStorage is unavailable', () => {
    expect(isSoundEnabled()).toBe(true)
  })

  test('setSoundEnabled and toggleSound flip state and notify subscribers', () => {
    let calls = 0
    const off = subscribeSound(() => {
      calls += 1
    })
    setSoundEnabled(false)
    expect(isSoundEnabled()).toBe(false)
    expect(toggleSound()).toBe(true)
    expect(isSoundEnabled()).toBe(true)
    expect(toggleSound()).toBe(false)
    expect(isSoundEnabled()).toBe(false)
    expect(calls).toBe(3)
    off()
    setSoundEnabled(true)
    expect(calls).toBe(3)
  })

  test('streakPitch rises monotonically and caps at +5 semitones', () => {
    expect(streakPitch(0)).toBe(1)
    expect(streakPitch(-2)).toBe(1)
    expect(streakPitch(1)).toBeGreaterThan(1)
    expect(streakPitch(3)).toBeGreaterThan(streakPitch(2))
    expect(streakPitch(5)).toBeCloseTo(Math.pow(2, 5 / 12), 6)
    expect(streakPitch(12)).toBeCloseTo(streakPitch(5), 6)
  })

  test('KEYPAD_SCALE covers digits 0-9 in ascending order', () => {
    expect(KEYPAD_SCALE.length).toBe(10)
    for (let i = 1; i < KEYPAD_SCALE.length; i++) {
      expect(KEYPAD_SCALE[i]).toBeGreaterThan(KEYPAD_SCALE[i - 1])
    }
  })

  test('all sfx methods are safe no-ops without Web Audio API', () => {
    setSoundEnabled(true)
    expect(() => {
      sfx.tap()
      sfx.tap(0)
      sfx.tap(9)
      sfx.backspace()
      sfx.select()
      sfx.step()
      sfx.back()
      sfx.hint()
      sfx.correct(0)
      sfx.correct(4)
      sfx.retry()
      sfx.reveal()
      sfx.star(0)
      sfx.star(2)
      sfx.fanfare(3)
      sfx.fanfare(2)
      sfx.fanfare(1)
      sfx.fanfare(null)
      sfx.whoosh()
      sfx.toggleOn()
    }).not.toThrow()
  })

  test('resumes interrupted AudioContext and recreates closed AudioContext', () => {
    let created = 0
    let resumed = 0
    let currentState = 'interrupted'

    const makeParam = () => ({
      value: 0,
      setValueAtTime() {},
      linearRampToValueAtTime() {},
      exponentialRampToValueAtTime() {},
    })

    class FakeAudioContext {
      currentTime = 0
      destination = {}
      constructor() {
        created += 1
      }
      get state() {
        return currentState
      }
      resume() {
        resumed += 1
        currentState = 'running'
        return Promise.resolve()
      }
      createDynamicsCompressor() {
        return { threshold: makeParam(), knee: makeParam(), ratio: makeParam(), attack: makeParam(), release: makeParam(), connect() {} }
      }
      createGain() {
        return { gain: makeParam(), connect() {} }
      }
      createOscillator() {
        return { type: 'sine', frequency: makeParam(), connect() {}, start() {}, stop() {} }
      }
      createBiquadFilter() {
        return { type: 'lowpass', frequency: makeParam(), connect() {} }
      }
    }

    const g = globalThis as unknown as { window?: Record<string, unknown> }
    const prevWindow = g.window
    g.window = { AudioContext: FakeAudioContext }
    try {
      setSoundEnabled(true)
      sfx.tap()
      expect(created).toBe(1)
      expect(resumed).toBe(1)

      // Simulate iOS Safari moving context to 'interrupted' on background
      currentState = 'interrupted'
      sfx.tap()
      expect(created).toBe(1)
      expect(resumed).toBe(2)

      // Simulate closed context — should recreate cleanly
      currentState = 'closed'
      sfx.tap()
      expect(created).toBe(2)
    } finally {
      if (prevWindow === undefined) delete g.window
      else g.window = prevWindow
    }
  })
})
