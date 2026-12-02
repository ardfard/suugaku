import { describe, expect, test } from 'bun:test'
import {
  DEFAULT_INK_COLOR,
  DEFAULT_STROKE_WIDTH,
  INTERACTIVE_SELECTOR,
  MAX_PEN_WIDTH,
  MIN_PEN_WIDTH,
  PEN_THROUGH_SELECTOR,
  appendPoint,
  buildSmoothSegments,
  computeCanvasMetrics,
  createInkSessionState,
  drawStroke,
  drawStrokeIncremental,
  isInkInteractiveTarget,
  midpoint,
  normalizeCoord,
  pointDistance,
  reduceInkSession,
  resolveInkColor,
  resolvePenPressure,
  shouldAddPoint,
  strokeWidth,
  type ClosestTarget,
  type InkCanvasContext,
  type InkPoint,
  type InkStroke,
} from './ink'

function makeMockCtx() {
  const calls: string[] = []
  const widths: number[] = []
  const ctx: InkCanvasContext = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    lineCap: 'butt',
    lineJoin: 'miter',
    beginPath: () => calls.push('beginPath'),
    arc: (x, y, r) => calls.push(`arc:${x.toFixed(1)},${y.toFixed(1)},${r.toFixed(2)}`),
    fill: () => calls.push('fill'),
    moveTo: (x, y) => calls.push(`moveTo:${x.toFixed(1)},${y.toFixed(1)}`),
    quadraticCurveTo: (_cx, _cy, x, y) => calls.push(`quad:${x.toFixed(1)},${y.toFixed(1)}`),
    stroke: () => {
      widths.push(ctx.lineWidth)
      calls.push('stroke')
    },
  }
  return { ctx, calls, widths }
}

describe('ink stroke width & pressure smoothing', () => {
  test('uses clean default width for finger and mouse regardless of pressure', () => {
    expect(strokeWidth(0, false)).toBe(DEFAULT_STROKE_WIDTH)
    expect(strokeWidth(0.5, false)).toBe(DEFAULT_STROKE_WIDTH)
    expect(strokeWidth(1, false)).toBe(DEFAULT_STROKE_WIDTH)
    expect(strokeWidth(0.2, false)).toBe(DEFAULT_STROKE_WIDTH)
  })

  test('falls back to default width for pen when pressure is zero or invalid', () => {
    expect(strokeWidth(0, true)).toBe(DEFAULT_STROKE_WIDTH)
    expect(strokeWidth(-0.5, true)).toBe(DEFAULT_STROKE_WIDTH)
    expect(strokeWidth(Number.NaN, true)).toBe(DEFAULT_STROKE_WIDTH)
  })

  test('scales smoothly and stays clamped within [2.5, 6] for pressure-aware stylus', () => {
    const light = strokeWidth(0.05, true)
    const medium = strokeWidth(0.5, true)
    const heavy = strokeWidth(1, true)
    const over = strokeWidth(2.5, true)

    expect(light).toBeGreaterThanOrEqual(MIN_PEN_WIDTH)
    expect(medium).toBeGreaterThan(light)
    expect(heavy).toBeGreaterThan(medium)
    expect(heavy).toBeCloseTo(MAX_PEN_WIDTH, 6)
    expect(over).toBeCloseTo(MAX_PEN_WIDTH, 6)
  })

  test('resolvePenPressure carries forward prior non-zero pressure on 0 and low-pass smooths changes', () => {
    expect(resolvePenPressure(0, undefined)).toBe(0)
    expect(resolvePenPressure(0.2, undefined)).toBeCloseTo(0.2, 6)
    // Carrying forward on 0 (e.g. pointerup or dropped coalesced sample)
    expect(resolvePenPressure(0, 0.2)).toBeCloseTo(0.2, 6)
    expect(resolvePenPressure(-1, 0.3)).toBeCloseTo(0.3, 6)
    // Low-pass filter 0.7 * prev + 0.3 * cur
    expect(resolvePenPressure(0.8, 0.2)).toBeCloseTo(0.7 * 0.2 + 0.3 * 0.8, 6)
    // Clamps > 1 before smoothing
    expect(resolvePenPressure(2.0, 0.5)).toBeCloseTo(0.7 * 0.5 + 0.3 * 1.0, 6)
  })
})

describe('point decimation & geometry', () => {
  test('computes euclidean distance, midpoint, and normalized coords accurately', () => {
    expect(pointDistance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5)
    expect(midpoint({ x: 10, y: 20 }, { x: 30, y: 60 })).toEqual({ x: 20, y: 40 })
    expect(normalizeCoord(100, 50, 400)).toEqual({ x: 0.25, y: 0.125 })
    expect(normalizeCoord(10, 20, 0)).toEqual({ x: 10, y: 20 })
  })

  test('accepts first point and rejects sub-pixel jitter < 1px', () => {
    const p0: InkPoint = { x: 10, y: 10, pressure: 0.5 }
    expect(shouldAddPoint(undefined, p0)).toBe(true)
    expect(shouldAddPoint(p0, { x: 10.4, y: 10.4, pressure: 0.5 })).toBe(false)
    expect(shouldAddPoint(p0, { x: 10.9, y: 10, pressure: 0.5 })).toBe(false)
    expect(shouldAddPoint(p0, { x: 11, y: 10, pressure: 0.5 })).toBe(true)
    expect(shouldAddPoint(p0, { x: Number.NaN, y: 20, pressure: 0.5 })).toBe(false)
  })

  test('appendPoint returns same array on jitter and appends when beyond threshold', () => {
    const p0: InkPoint = { x: 5, y: 5, pressure: 0.4 }
    const start = appendPoint([], p0)
    expect(start).toEqual([p0])

    const jitter = appendPoint(start, { x: 5.3, y: 5.4, pressure: 0.4 })
    expect(jitter).toBe(start)

    const moved = appendPoint(start, { x: 7, y: 5, pressure: 0.6 })
    expect(moved).toHaveLength(2)
    expect(moved[1]).toEqual({ x: 7, y: 5, pressure: 0.6 })
  })
})

describe('midpoint quadratic smoothing & normalized scaling', () => {
  test('returns empty segments for 0 or 1 points', () => {
    expect(buildSmoothSegments({ points: [], isPen: false })).toEqual([])
    expect(buildSmoothSegments({ points: [{ x: 4, y: 8, pressure: 0.5 }], isPen: true })).toEqual([])
  })

  test('builds a single segment for 2 points including zero-pressure fallback', () => {
    const bothPositive = buildSmoothSegments({
      isPen: true,
      points: [
        { x: 0, y: 0, pressure: 0.2 },
        { x: 10, y: 20, pressure: 0.8 },
      ],
    })
    expect(bothPositive).toHaveLength(1)
    expect(bothPositive[0].from).toEqual({ x: 0, y: 0 })
    expect(bothPositive[0].control).toEqual({ x: 5, y: 10 })
    expect(bothPositive[0].to).toEqual({ x: 10, y: 20 })
    expect(bothPositive[0].width).toBeCloseTo(strokeWidth(0.5, true), 6)

    // One pressure is 0: uses the positive pressure instead of falling back to 3.5px
    const mixedZero = buildSmoothSegments({
      isPen: true,
      points: [
        { x: 0, y: 0, pressure: 0.15 },
        { x: 10, y: 0, pressure: 0 },
      ],
    })
    expect(mixedZero[0].width).toBeCloseTo(strokeWidth(0.15, true), 6)
  })

  test('builds continuous midpoint-smoothed segments with blended pressures for 3+ points', () => {
    const stroke: InkStroke = {
      isPen: true,
      points: [
        { x: 0, y: 0, pressure: 0.2 },
        { x: 10, y: 0, pressure: 0.5 },
        { x: 20, y: 10, pressure: 0.9 },
        { x: 30, y: 10, pressure: 0.4 },
      ],
    }
    const segs = buildSmoothSegments(stroke)
    expect(segs).toHaveLength(4)
    expect(segs[0].from).toEqual({ x: 0, y: 0 })
    expect(segs[0].to).toEqual({ x: 5, y: 0 })
    expect(segs[1].from).toEqual(segs[0].to)
    expect(segs[1].control).toEqual({ x: 10, y: 0 })
    expect(segs[1].to).toEqual({ x: 15, y: 5 })
    expect(segs[2].from).toEqual(segs[1].to)
    expect(segs[2].control).toEqual({ x: 20, y: 10 })
    expect(segs[2].to).toEqual({ x: 25, y: 10 })
    expect(segs[3].from).toEqual(segs[2].to)
    expect(segs[3].to).toEqual({ x: 30, y: 10 })

    // Mixed zero/non-zero pressure mid-stroke does not jump to DEFAULT_STROKE_WIDTH
    const mixed = buildSmoothSegments({
      isPen: true,
      points: [
        { x: 0, y: 0, pressure: 0.1 },
        { x: 10, y: 0, pressure: 0 },
        { x: 20, y: 0, pressure: 0.1 },
      ],
    })
    for (const seg of mixed) {
      expect(seg.width).toBeCloseTo(strokeWidth(0.1, true), 6)
    }
  })

  test('scales normalized stroke coordinates cleanly across container width resize', () => {
    const stroke: InkStroke = {
      isPen: false,
      points: [
        { x: 0.25, y: 0.1, pressure: 0 },
        { x: 0.5, y: 0.2, pressure: 0 },
        { x: 0.75, y: 0.3, pressure: 0 },
      ],
    }
    const at400 = buildSmoothSegments(stroke, 400)
    const at800 = buildSmoothSegments(stroke, 800)

    expect(at400[0].from).toEqual({ x: 100, y: 40 })
    expect(at400[at400.length - 1].to).toEqual({ x: 300, y: 120 })
    expect(at800[0].from).toEqual({ x: 200, y: 80 })
    expect(at800[at800.length - 1].to).toEqual({ x: 600, y: 240 })
  })
})

describe('canvas DPR metrics, color resolution & drawing', () => {
  test('computeCanvasMetrics scales pixels by clamped DPR including fractional Android DPR', () => {
    expect(computeCanvasMetrics(400, 200, 2)).toEqual({
      cssWidth: 400,
      cssHeight: 200,
      pixelWidth: 800,
      pixelHeight: 400,
      dpr: 2,
    })

    // Fractional DPR (e.g. 2.625 on Pixel/Android tablets)
    expect(computeCanvasMetrics(412, 200, 2.625)).toEqual({
      cssWidth: 412,
      cssHeight: 200,
      pixelWidth: Math.round(412 * 2.625),
      pixelHeight: Math.round(200 * 2.625),
      dpr: 2.625,
    })

    // Clamps DPR above maxDpr (3) and below 1
    expect(computeCanvasMetrics(100, 50, 5).dpr).toBe(3)
    expect(computeCanvasMetrics(100, 50, 5).pixelWidth).toBe(300)
    expect(computeCanvasMetrics(100, 50, 0).dpr).toBe(1)
    expect(computeCanvasMetrics(-10, Number.NaN, 2)).toEqual({
      cssWidth: 0,
      cssHeight: 0,
      pixelWidth: 0,
      pixelHeight: 0,
      dpr: 2,
    })
  })

  test('resolveInkColor reads CSS --sky when DOM is available and falls back otherwise', () => {
    expect(resolveInkColor()).toBe(DEFAULT_INK_COLOR)

    const g = globalThis as unknown as {
      window?: { getComputedStyle?: (el: unknown) => { getPropertyValue: (name: string) => string } }
      document?: { documentElement?: Record<string, unknown> }
    }
    const prevWindow = g.window
    const prevDoc = g.document
    try {
      g.document = { documentElement: {} }
      g.window = {
        getComputedStyle: () => ({
          getPropertyValue: (name: string) => (name === '--sky' ? ' #123456 ' : ''),
        }),
      }
      expect(resolveInkColor()).toBe('#123456')

      // Empty CSS value falls back cleanly
      g.window = {
        getComputedStyle: () => ({
          getPropertyValue: () => '   ',
        }),
      }
      expect(resolveInkColor()).toBe(DEFAULT_INK_COLOR)
    } finally {
      if (prevWindow === undefined) delete g.window
      else g.window = prevWindow
      if (prevDoc === undefined) delete g.document
      else g.document = prevDoc
    }
  })

  test('drawStroke renders single-point dots, continuous non-pen paths, and variable-width pen segments', () => {
    const { ctx, calls } = makeMockCtx()

    drawStroke(ctx, { isPen: false, points: [{ x: 0.25, y: 0.5, pressure: 0.5 }] }, DEFAULT_INK_COLOR, 400)
    expect(ctx.fillStyle).toBe(DEFAULT_INK_COLOR)
    expect(calls).toEqual(['beginPath', `arc:100.0,200.0,${(DEFAULT_STROKE_WIDTH / 2).toFixed(2)}`, 'fill'])

    calls.length = 0
    drawStroke(ctx, {
      isPen: false,
      points: [
        { x: 0, y: 0, pressure: 0 },
        { x: 10, y: 0, pressure: 0 },
        { x: 20, y: 10, pressure: 0 },
      ],
    })
    expect(ctx.lineCap).toBe('round')
    expect(ctx.lineJoin).toBe('round')
    expect(calls.filter((c) => c.startsWith('quad:'))).toHaveLength(3)
    expect(calls.filter((c) => c === 'stroke')).toHaveLength(1)

    calls.length = 0
    drawStroke(ctx, {
      isPen: true,
      points: [
        { x: 0, y: 0, pressure: 0.2 },
        { x: 10, y: 0, pressure: 0.8 },
        { x: 20, y: 10, pressure: 0.5 },
      ],
    })
    expect(calls.filter((c) => c.startsWith('quad:'))).toHaveLength(3)
    expect(calls.filter((c) => c === 'stroke')).toHaveLength(3)
  })

  test('drawStrokeIncremental only draws newly finalized segments per call', () => {
    const { ctx, calls } = makeMockCtx()
    const stroke: InkStroke = { isPen: true, points: [{ x: 0, y: 0, pressure: 0.4 }] }

    let drawn = drawStrokeIncremental(ctx, stroke, 0)
    expect(drawn).toBe(1)
    expect(calls.filter((c) => c === 'fill')).toHaveLength(1)

    // Second point draws p0 -> mid(0, 1)
    calls.length = 0
    stroke.points.push({ x: 10, y: 0, pressure: 0.4 })
    drawn = drawStrokeIncremental(ctx, stroke, drawn)
    expect(drawn).toBe(2)
    expect(calls.filter((c) => c === 'stroke')).toHaveLength(1)

    // Third & fourth points arrive together in one frame -> 2 new interior segments
    calls.length = 0
    stroke.points.push({ x: 20, y: 5, pressure: 0.5 }, { x: 30, y: 10, pressure: 0.6 })
    drawn = drawStrokeIncremental(ctx, stroke, drawn)
    expect(drawn).toBe(4)
    expect(calls.filter((c) => c === 'stroke')).toHaveLength(2)

    // Calling again with no new points is a no-op
    calls.length = 0
    drawn = drawStrokeIncremental(ctx, stroke, drawn)
    expect(drawn).toBe(4)
    expect(calls).toHaveLength(0)
  })
})

describe('pointer state machine & palm rejection (reduceInkSession)', () => {
  const baseDown = {
    type: 'down' as const,
    pointerId: 1,
    pointerType: 'pen' as const,
    button: 0,
    x: 100,
    y: 50,
    pressure: 0.3,
    cssWidth: 400,
    active: false,
    disabled: false,
    isInteractiveTarget: false,
    now: 1000,
  }

  test('inactive + pen on non-interactive auto-activates and starts stroke', () => {
    const s0 = createInkSessionState()
    const { state, effects } = reduceInkSession(s0, baseDown)
    expect(effects.activatePen).toBe(true)
    expect(effects.capturePointerId).toBe(1)
    expect(state.penSeen).toBe(true)
    expect(state.activeStroke?.isPen).toBe(true)
    expect(state.activeStroke?.points).toEqual([{ x: 0.25, y: 0.125, pressure: 0.3 }])
  })

  test('inactive + pen on interactive target is ignored', () => {
    const s0 = createInkSessionState()
    const { state, effects } = reduceInkSession(s0, { ...baseDown, isInteractiveTarget: true })
    expect(effects.activatePen).toBe(false)
    expect(effects.capturePointerId).toBeNull()
    expect(state.activeStroke).toBeNull()
    expect(state.penSeen).toBe(false)
  })

  test('active + interactive target is ignored so ReadAloud and floating controls remain clickable', () => {
    const s0 = createInkSessionState()
    const { state, effects } = reduceInkSession(s0, {
      ...baseDown,
      active: true,
      pointerType: 'touch',
      isInteractiveTarget: true,
    })
    expect(effects.capturePointerId).toBeNull()
    expect(state.activeStroke).toBeNull()
  })

  test('inactive + touch or mouse is ignored', () => {
    const s0 = createInkSessionState()
    const rTouch = reduceInkSession(s0, { ...baseDown, pointerType: 'touch' })
    expect(rTouch.state.activeStroke).toBeNull()
    expect(rTouch.effects.activatePen).toBe(false)

    const rMouse = reduceInkSession(s0, { ...baseDown, pointerType: 'mouse' })
    expect(rMouse.state.activeStroke).toBeNull()
    expect(rMouse.effects.activatePen).toBe(false)
  })

  test('palm rejection: pen preempts active touch stroke, drops recent touch stroke (<300ms), and ignores touch after pen seen', () => {
    let state = createInkSessionState()

    // 1. Palm (touch) lands first while drawing mode is active
    const palmDown = reduceInkSession(state, {
      ...baseDown,
      pointerId: 10,
      pointerType: 'touch',
      active: true,
      now: 1000,
    })
    state = palmDown.state
    expect(state.activePointerId).toBe(10)
    expect(state.activeStroke?.isPen).toBe(false)

    // Second touch pointer while touch is active is ignored
    const secondTouch = reduceInkSession(state, {
      ...baseDown,
      pointerId: 11,
      pointerType: 'touch',
      active: true,
      now: 1020,
    })
    expect(secondTouch.state.activePointerId).toBe(10)
    expect(secondTouch.effects.capturePointerId).toBeNull()

    // 2. Pen lands while palm touch stroke is still active -> palm stroke discarded, pen takes over
    const penTakeover = reduceInkSession(state, {
      ...baseDown,
      pointerId: 20,
      pointerType: 'pen',
      active: true,
      x: 200,
      y: 80,
      pressure: 0.4,
      now: 1050,
    })
    state = penTakeover.state
    expect(penTakeover.effects.releasePointerId).toBe(10)
    expect(penTakeover.effects.capturePointerId).toBe(20)
    expect(penTakeover.effects.needsFullRedraw).toBe(true)
    expect(state.strokes).toHaveLength(0) // discarded palm stroke was NOT committed
    expect(state.activePointerId).toBe(20)
    expect(state.activeStroke?.isPen).toBe(true)
    expect(state.penSeen).toBe(true)

    // Finish pen stroke
    state = reduceInkSession(state, {
      type: 'up',
      pointerId: 20,
      x: 220,
      y: 80,
      pressure: 0,
      cssWidth: 400,
      now: 1100,
    }).state
    expect(state.strokes).toHaveLength(1)

    // 3. Subsequent touch pointer is ignored now that penSeen === true
    const ignoredTouch = reduceInkSession(state, {
      ...baseDown,
      pointerId: 30,
      pointerType: 'touch',
      active: true,
      now: 1500,
    })
    expect(ignoredTouch.state.activeStroke).toBeNull()
    expect(ignoredTouch.effects.capturePointerId).toBeNull()

    // 4. Retroactive palm drop: a touch stroke committed within 300ms before first pen is removed
    let fresh = createInkSessionState()
    fresh = reduceInkSession(fresh, {
      ...baseDown,
      pointerId: 40,
      pointerType: 'touch',
      active: true,
      now: 2000,
    }).state
    fresh = reduceInkSession(fresh, {
      type: 'up',
      pointerId: 40,
      x: 105,
      y: 50,
      pressure: 0,
      cssWidth: 400,
      now: 2050,
    }).state
    expect(fresh.strokes).toHaveLength(1)

    const penAfterPalm = reduceInkSession(fresh, {
      ...baseDown,
      pointerId: 41,
      pointerType: 'pen',
      active: true,
      now: 2200, // 150ms after touch stroke commit (< 300ms)
    })
    expect(penAfterPalm.effects.strokesChanged).toBe(true)
    expect(penAfterPalm.effects.needsFullRedraw).toBe(true)
    expect(penAfterPalm.state.strokes).toHaveLength(0)
    expect(penAfterPalm.state.activeStroke?.isPen).toBe(true)

    // Touch stroke committed > 300ms earlier is NOT dropped
    let older = createInkSessionState()
    older = reduceInkSession(older, {
      ...baseDown,
      pointerId: 50,
      pointerType: 'touch',
      active: true,
      now: 3000,
    }).state
    older = reduceInkSession(older, {
      type: 'up',
      pointerId: 50,
      x: 105,
      y: 50,
      pressure: 0,
      cssWidth: 400,
      now: 3050,
    }).state
    const penMuchLater = reduceInkSession(older, {
      ...baseDown,
      pointerId: 51,
      pointerType: 'pen',
      active: true,
      now: 3500, // 450ms later (> 300ms)
    })
    expect(penMuchLater.state.strokes).toHaveLength(1)
  })

  test('pointercancel followed by lostpointercapture commits exactly once', () => {
    let state = reduceInkSession(createInkSessionState(), { ...baseDown, active: true }).state
    const rCancel = reduceInkSession(state, { type: 'cancel', pointerId: 1, now: 1050 })
    expect(rCancel.effects.strokesChanged).toBe(true)
    expect(rCancel.state.strokes).toHaveLength(1)
    expect(rCancel.state.activeStroke).toBeNull()

    // Secondary lostpointercapture / up fires after releasePointerCapture -> no-op
    const rLost = reduceInkSession(rCancel.state, { type: 'cancel', pointerId: 1, now: 1051 })
    expect(rLost.effects.strokesChanged).toBe(false)
    expect(rLost.state.strokes).toHaveLength(1)
  })

  test('disabled mid-stroke commits the in-flight stroke once', () => {
    let state = reduceInkSession(createInkSessionState(), { ...baseDown, active: true }).state
    state = reduceInkSession(state, {
      type: 'move',
      pointerId: 1,
      cssWidth: 400,
      samples: [{ x: 120, y: 50, pressure: 0.3 }],
    }).state

    const rDisable1 = reduceInkSession(state, { type: 'disable', now: 1100 })
    expect(rDisable1.effects.strokesChanged).toBe(true)
    expect(rDisable1.effects.releasePointerId).toBe(1)
    expect(rDisable1.state.strokes).toHaveLength(1)
    expect(rDisable1.state.activeStroke).toBeNull()

    // Calling disable or up again does not double-commit
    const rDisable2 = reduceInkSession(rDisable1.state, { type: 'disable', now: 1101 })
    expect(rDisable2.effects.strokesChanged).toBe(false)
    expect(rDisable2.state.strokes).toHaveLength(1)
  })

  test('pointerup with pressure 0 carries forward previous light pen pressure (no wide tail blob)', () => {
    let state = reduceInkSession(createInkSessionState(), {
      ...baseDown,
      active: true,
      x: 40,
      y: 40,
      pressure: 0.15,
    }).state

    state = reduceInkSession(state, {
      type: 'move',
      pointerId: 1,
      cssWidth: 400,
      samples: [
        { x: 60, y: 40, pressure: 0.15 },
        { x: 80, y: 40, pressure: 0.12 },
        { x: 100, y: 40, pressure: 0 }, // transient zero coalesced sample
      ],
    }).state

    const up = reduceInkSession(state, {
      type: 'up',
      pointerId: 1,
      x: 120,
      y: 40,
      pressure: 0, // spec always sets pointerup pressure = 0
      cssWidth: 400,
      now: 1200,
    })

    expect(up.state.strokes).toHaveLength(1)
    const committed = up.state.strokes[0]
    const segments = buildSmoothSegments(committed, 400)
    expect(segments.length).toBeGreaterThanOrEqual(3)

    const lastWidth = segments[segments.length - 1].width
    const prevWidth = segments[segments.length - 2].width
    expect(lastWidth).toBeLessThanOrEqual(prevWidth + 1e-6)
    expect(lastWidth).toBeLessThan(DEFAULT_STROKE_WIDTH)
  })

  test('applies 1.5px decimation for pen strokes and normalizes coordinates cleanly', () => {
    let state = reduceInkSession(createInkSessionState(), {
      ...baseDown,
      active: true,
      x: 100,
      y: 100,
      cssWidth: 400,
    }).state

    // 1.2px move is skipped for pen (< 1.5px)
    const smallMove = reduceInkSession(state, {
      type: 'move',
      pointerId: 1,
      cssWidth: 400,
      samples: [{ x: 101.2, y: 100, pressure: 0.3 }],
    })
    expect(smallMove.effects.needsIncrementalDraw).toBe(false)
    expect(smallMove.state.activeStroke?.points).toHaveLength(1)

    // 2px move is accepted (>= 1.5px)
    const realMove = reduceInkSession(state, {
      type: 'move',
      pointerId: 1,
      cssWidth: 400,
      samples: [{ x: 102, y: 100, pressure: 0.3 }],
    })
    expect(realMove.effects.needsIncrementalDraw).toBe(true)
    expect(realMove.state.activeStroke?.points).toHaveLength(2)
  })
})

describe('interactive target filtering & stylus pen-through (isInkInteractiveTarget)', () => {
  const makeTarget = (matches: readonly string[]): ClosestTarget => ({
    closest: (selector: string) => (matches.includes(selector) ? {} : null),
  })

  test('lets stylus pen pass through data-ink-pen-through buttons while keeping touch and mouse interactive', () => {
    const countableBtn = makeTarget([INTERACTIVE_SELECTOR, PEN_THROUGH_SELECTOR])

    expect(isInkInteractiveTarget(countableBtn, 'pen')).toBe(false)
    expect(isInkInteractiveTarget(countableBtn, 'touch')).toBe(true)
    expect(isInkInteractiveTarget(countableBtn, 'mouse')).toBe(true)

    // End-to-end with reduceInkSession: inactive pen on countable tile auto-activates Coret ink
    const penResult = reduceInkSession(createInkSessionState(), {
      type: 'down',
      pointerId: 7,
      pointerType: 'pen',
      button: 0,
      x: 80,
      y: 60,
      pressure: 0.4,
      cssWidth: 400,
      active: false,
      disabled: false,
      isInteractiveTarget: isInkInteractiveTarget(countableBtn, 'pen'),
      now: 1000,
    })
    expect(penResult.effects.activatePen).toBe(true)
    expect(penResult.effects.capturePointerId).toBe(7)
    expect(penResult.state.activeStroke?.isPen).toBe(true)

    // Finger tap on the same tile while ink is inactive stays interactive (toggles cross-off)
    const touchResult = reduceInkSession(createInkSessionState(), {
      type: 'down',
      pointerId: 8,
      pointerType: 'touch',
      button: 0,
      x: 80,
      y: 60,
      pressure: 0,
      cssWidth: 400,
      active: false,
      disabled: false,
      isInteractiveTarget: isInkInteractiveTarget(countableBtn, 'touch'),
      now: 1000,
    })
    expect(touchResult.effects.activatePen).toBe(false)
    expect(touchResult.effects.capturePointerId).toBeNull()
    expect(touchResult.state.activeStroke).toBeNull()
  })

  test('keeps regular buttons (e.g. Ulang tanda) and data-ink-ignore interactive even for stylus pen', () => {
    const resetBtn = makeTarget([INTERACTIVE_SELECTOR])
    expect(isInkInteractiveTarget(resetBtn, 'pen')).toBe(true)
    expect(isInkInteractiveTarget(resetBtn, 'touch')).toBe(true)
    expect(isInkInteractiveTarget(resetBtn, 'mouse')).toBe(true)

    const ignoredControl = makeTarget([INTERACTIVE_SELECTOR, PEN_THROUGH_SELECTOR, '[data-ink-ignore]'])
    expect(isInkInteractiveTarget(ignoredControl, 'pen')).toBe(true)
  })

  test('returns false for non-interactive elements and nullish/non-element targets', () => {
    const plainDiv = makeTarget([])
    expect(isInkInteractiveTarget(plainDiv, 'pen')).toBe(false)
    expect(isInkInteractiveTarget(plainDiv, 'touch')).toBe(false)
    expect(isInkInteractiveTarget(null, 'pen')).toBe(false)
    expect(isInkInteractiveTarget(undefined, 'touch')).toBe(false)
    expect(isInkInteractiveTarget({} as ClosestTarget, 'pen')).toBe(false)
  })
})
