export interface InkPoint {
  /** X coordinate (normalized by capture width when captured via `reduceInkSession`). */
  x: number
  /** Y coordinate (normalized by capture width when captured via `reduceInkSession`). */
  y: number
  pressure: number
}

export interface InkStroke {
  points: InkPoint[]
  isPen: boolean
}

export interface InkCoord {
  x: number
  y: number
}

export interface QuadSegment {
  from: InkCoord
  control: InkCoord
  to: InkCoord
  width: number
}

export interface CanvasMetrics {
  cssWidth: number
  cssHeight: number
  pixelWidth: number
  pixelHeight: number
  dpr: number
}

export type InkPointerType = 'pen' | 'touch' | 'mouse' | (string & {})

export interface InkSessionState {
  strokes: InkStroke[]
  activeStroke: InkStroke | null
  activePointerId: number | null
  activePointerType: InkPointerType | null
  /** True once any pen event has been seen in this session; suppresses subsequent touch drawing. */
  penSeen: boolean
  /** Metadata of the most recently committed touch stroke for retroactive palm rejection. */
  lastTouchStrokeAt: number | null
  lastTouchStrokeIndex: number | null
}

export interface InkPointerEffects {
  activatePen: boolean
  capturePointerId: number | null
  releasePointerId: number | null
  strokesChanged: boolean
  needsFullRedraw: boolean
  needsIncrementalDraw: boolean
}

export interface InkReduceResult {
  state: InkSessionState
  effects: InkPointerEffects
}

export interface InkSample {
  x: number
  y: number
  pressure: number
}

export type InkSessionAction =
  | {
      type: 'down'
      pointerId: number
      pointerType: InkPointerType
      button: number
      x: number
      y: number
      pressure: number
      cssWidth: number
      active: boolean
      disabled: boolean
      isInteractiveTarget: boolean
      now: number
    }
  | {
      type: 'move'
      pointerId: number
      samples: readonly InkSample[]
      cssWidth: number
    }
  | {
      type: 'up'
      pointerId: number
      x: number
      y: number
      pressure: number
      cssWidth: number
      now: number
    }
  | {
      type: 'cancel'
      pointerId: number
      now: number
    }
  | {
      type: 'disable'
      now: number
    }
  | {
      type: 'syncStrokes'
      strokes: InkStroke[]
    }

/** High-contrast sky blue pen ink, matching `--sky` in `index.css`. */
export const DEFAULT_INK_COLOR = '#2F86D8'
export const DEFAULT_STROKE_WIDTH = 3.5
export const MIN_PEN_WIDTH = 2.5
export const MAX_PEN_WIDTH = 6
export const MIN_POINT_DISTANCE = 1
export const MIN_PEN_POINT_DISTANCE = 1.5
export const PALM_REJECTION_WINDOW_MS = 300
export const MAX_DPR = 3

export const INTERACTIVE_SELECTOR =
  'button, a, input, textarea, select, label, summary, [role="button"], [tabindex]:not([tabindex="-1"]), [contenteditable], [data-ink-ignore]'

export const PEN_THROUGH_SELECTOR = '[data-ink-pen-through]'

export interface ClosestTarget {
  closest(selector: string): unknown
}

/**
 * Returns true if the event target is an interactive UI control that should receive
 * normal clicks/taps rather than starting an ink stroke.
 *
 * Elements marked with `data-ink-pen-through` (e.g. countable emoji/dot tiles) remain
 * interactive for touch/mouse, while stylus (`pen`) strokes pass through to auto-activate Coret ink.
 */
export function isInkInteractiveTarget(
  target: ClosestTarget | null | undefined,
  pointerType: InkPointerType,
): boolean {
  if (!target || typeof target.closest !== 'function') return false
  if (pointerType === 'pen' && Boolean(target.closest(PEN_THROUGH_SELECTOR))) {
    return Boolean(target.closest('[data-ink-ignore]'))
  }
  return Boolean(target.closest(INTERACTIVE_SELECTOR))
}

const EMPTY_EFFECTS: InkPointerEffects = {
  activatePen: false,
  capturePointerId: null,
  releasePointerId: null,
  strokesChanged: false,
  needsFullRedraw: false,
  needsIncrementalDraw: false,
}

export function createInkSessionState(strokes: InkStroke[] = []): InkSessionState {
  return {
    strokes,
    activeStroke: null,
    activePointerId: null,
    activePointerType: null,
    penSeen: false,
    lastTouchStrokeAt: null,
    lastTouchStrokeIndex: null,
  }
}

/**
 * Computes stroke width in CSS pixels.
 * Uses smooth clamped stylus pressure (2.5–6px) when `isPen` and `pressure > 0`,
 * falling back to a clean ~3.5px default for finger, mouse, or pressure-less pens.
 */
export function strokeWidth(pressure: number, isPen: boolean): number {
  if (!isPen || !Number.isFinite(pressure) || pressure <= 0) {
    return DEFAULT_STROKE_WIDTH
  }
  const clamped = Math.min(1, Math.max(0, pressure))
  return MIN_PEN_WIDTH + (MAX_PEN_WIDTH - MIN_PEN_WIDTH) * clamped
}

/**
 * Normalizes and lightly low-pass filters stylus pressure.
 * Carries forward `prevPressure` whenever a sample reports `pressure <= 0`
 * (e.g. `pointerup` or dropped coalesced samples), preventing fat end blobs.
 */
export function resolvePenPressure(rawPressure: number, prevPressure?: number): number {
  const validPrev = prevPressure !== undefined && Number.isFinite(prevPressure) && prevPressure > 0 ? prevPressure : 0
  if (!Number.isFinite(rawPressure) || rawPressure <= 0) {
    return validPrev
  }
  const clamped = Math.min(1, rawPressure)
  return validPrev > 0 ? 0.7 * validPrev + 0.3 * clamped : clamped
}

/** Averages all positive finite pressure values, returning 0 if none are positive. */
function blendPressures(...values: number[]): number {
  let sum = 0
  let count = 0
  for (const v of values) {
    if (Number.isFinite(v) && v > 0) {
      sum += v
      count += 1
    }
  }
  return count > 0 ? sum / count : 0
}

export function pointDistance(a: InkCoord, b: InkCoord): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

export function midpoint(a: InkCoord, b: InkCoord): InkCoord {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

/** Normalizes CSS pixel coordinates relative to container width for resize/rotation invariance. */
export function normalizeCoord(x: number, y: number, cssWidth: number): InkCoord {
  if (!Number.isFinite(cssWidth) || cssWidth <= 0) {
    return { x, y }
  }
  return { x: x / cssWidth, y: y / cssWidth }
}

/** Returns true if `next` is valid and moves far enough from `last` to avoid sub-pixel jitter. */
export function shouldAddPoint(last: InkPoint | undefined, next: InkPoint, minDistance = MIN_POINT_DISTANCE): boolean {
  if (!Number.isFinite(next.x) || !Number.isFinite(next.y)) return false
  if (!last) return true
  return pointDistance(last, next) >= minDistance
}

/** Pure point-decimation append: skips near-zero jitter (< minDistance). */
export function appendPoint(points: readonly InkPoint[], next: InkPoint, minDistance = MIN_POINT_DISTANCE): InkPoint[] {
  const last = points[points.length - 1]
  if (!shouldAddPoint(last, next, minDistance)) {
    return points as InkPoint[]
  }
  return [...points, next]
}

function minDistanceNormalized(isPen: boolean, cssWidth: number): number {
  const px = isPen ? MIN_PEN_POINT_DISTANCE : MIN_POINT_DISTANCE
  return Number.isFinite(cssWidth) && cssWidth > 0 ? px / cssWidth : px
}

/** Pure pointer, palm-rejection, and stroke-lifecycle state machine for `InkOverlay`. */
export function reduceInkSession(state: InkSessionState, action: InkSessionAction): InkReduceResult {
  switch (action.type) {
    case 'down': {
      if (action.disabled) return { state, effects: EMPTY_EFFECTS }
      if (action.pointerType === 'mouse' && action.button !== 0) return { state, effects: EMPTY_EFFECTS }
      if (action.isInteractiveTarget) return { state, effects: EMPTY_EFFECTS }

      const isPen = action.pointerType === 'pen'
      const isTouch = action.pointerType === 'touch'

      if (!action.active && !isPen) {
        return { state, effects: EMPTY_EFFECTS }
      }

      // Palm rejection: once a pen is seen, ignore subsequent touch drawing.
      if (isTouch && state.penSeen) {
        return { state, effects: EMPTY_EFFECTS }
      }

      let releasePointerId: number | null = null
      let preempted = false
      if (state.activePointerId !== null) {
        // If a pen lands while a touch stroke is in flight, discard the touch stroke and take over.
        if (isPen && state.activePointerType === 'touch') {
          releasePointerId = state.activePointerId
          preempted = true
        } else {
          return { state, effects: EMPTY_EFFECTS }
        }
      }

      // Retroactive palm rejection: drop a touch stroke committed just before the pen landed.
      let strokes = state.strokes
      let strokesChanged = false
      let lastTouchStrokeAt = state.lastTouchStrokeAt
      let lastTouchStrokeIndex = state.lastTouchStrokeIndex
      if (
        isPen &&
        lastTouchStrokeAt !== null &&
        lastTouchStrokeIndex !== null &&
        action.now - lastTouchStrokeAt <= PALM_REJECTION_WINDOW_MS &&
        lastTouchStrokeIndex >= 0 &&
        lastTouchStrokeIndex < strokes.length
      ) {
        strokes = [...strokes.slice(0, lastTouchStrokeIndex), ...strokes.slice(lastTouchStrokeIndex + 1)]
        strokesChanged = true
        lastTouchStrokeAt = null
        lastTouchStrokeIndex = null
      }

      const norm = normalizeCoord(action.x, action.y, action.cssWidth)
      const pressure = isPen ? resolvePenPressure(action.pressure, undefined) : 0
      const firstPoint: InkPoint = { x: norm.x, y: norm.y, pressure }
      const nextState: InkSessionState = {
        strokes,
        activeStroke: { points: [firstPoint], isPen },
        activePointerId: action.pointerId,
        activePointerType: action.pointerType,
        penSeen: state.penSeen || isPen,
        lastTouchStrokeAt,
        lastTouchStrokeIndex,
      }

      const needsFullRedraw = preempted || strokesChanged
      return {
        state: nextState,
        effects: {
          activatePen: !action.active && isPen,
          capturePointerId: action.pointerId,
          releasePointerId,
          strokesChanged,
          needsFullRedraw,
          needsIncrementalDraw: !needsFullRedraw,
        },
      }
    }

    case 'move': {
      if (state.activePointerId !== action.pointerId || !state.activeStroke) {
        return { state, effects: EMPTY_EFFECTS }
      }

      const isPen = state.activeStroke.isPen
      const minDist = minDistanceNormalized(isPen, action.cssWidth)
      let points = state.activeStroke.points
      for (const sample of action.samples) {
        const norm = normalizeCoord(sample.x, sample.y, action.cssWidth)
        const last = points[points.length - 1]
        const pressure = isPen ? resolvePenPressure(sample.pressure, last?.pressure) : 0
        points = appendPoint(points, { x: norm.x, y: norm.y, pressure }, minDist)
      }

      if (points === state.activeStroke.points) {
        return { state, effects: EMPTY_EFFECTS }
      }

      return {
        state: {
          ...state,
          activeStroke: { ...state.activeStroke, points },
        },
        effects: {
          ...EMPTY_EFFECTS,
          needsIncrementalDraw: true,
        },
      }
    }

    case 'up': {
      if (state.activePointerId !== action.pointerId || !state.activeStroke) {
        return { state, effects: EMPTY_EFFECTS }
      }

      const isPen = state.activeStroke.isPen
      const minDist = minDistanceNormalized(isPen, action.cssWidth)
      const last = state.activeStroke.points[state.activeStroke.points.length - 1]
      const norm = normalizeCoord(action.x, action.y, action.cssWidth)
      const pressure = isPen ? resolvePenPressure(action.pressure, last?.pressure) : 0
      const points = appendPoint(state.activeStroke.points, { x: norm.x, y: norm.y, pressure }, minDist)
      const finished: InkStroke = { points, isPen }
      const strokes = [...state.strokes, finished]
      const wasTouch = state.activePointerType === 'touch'

      return {
        state: {
          strokes,
          activeStroke: null,
          activePointerId: null,
          activePointerType: null,
          penSeen: state.penSeen,
          lastTouchStrokeAt: wasTouch ? action.now : state.lastTouchStrokeAt,
          lastTouchStrokeIndex: wasTouch ? strokes.length - 1 : state.lastTouchStrokeIndex,
        },
        effects: {
          ...EMPTY_EFFECTS,
          releasePointerId: action.pointerId,
          strokesChanged: true,
          needsFullRedraw: true,
        },
      }
    }

    case 'cancel': {
      if (state.activePointerId !== action.pointerId || !state.activeStroke) {
        return { state, effects: EMPTY_EFFECTS }
      }

      const strokes = [...state.strokes, state.activeStroke]
      const wasTouch = state.activePointerType === 'touch'

      return {
        state: {
          strokes,
          activeStroke: null,
          activePointerId: null,
          activePointerType: null,
          penSeen: state.penSeen,
          lastTouchStrokeAt: wasTouch ? action.now : state.lastTouchStrokeAt,
          lastTouchStrokeIndex: wasTouch ? strokes.length - 1 : state.lastTouchStrokeIndex,
        },
        effects: {
          ...EMPTY_EFFECTS,
          releasePointerId: action.pointerId,
          strokesChanged: true,
          needsFullRedraw: true,
        },
      }
    }

    case 'disable': {
      if (!state.activeStroke) {
        return { state, effects: EMPTY_EFFECTS }
      }

      const releasePointerId = state.activePointerId
      const strokes = [...state.strokes, state.activeStroke]
      const wasTouch = state.activePointerType === 'touch'

      return {
        state: {
          strokes,
          activeStroke: null,
          activePointerId: null,
          activePointerType: null,
          penSeen: state.penSeen,
          lastTouchStrokeAt: wasTouch ? action.now : state.lastTouchStrokeAt,
          lastTouchStrokeIndex: wasTouch ? strokes.length - 1 : state.lastTouchStrokeIndex,
        },
        effects: {
          ...EMPTY_EFFECTS,
          releasePointerId,
          strokesChanged: true,
          needsFullRedraw: true,
        },
      }
    }

    case 'syncStrokes': {
      if (action.strokes === state.strokes) {
        return { state, effects: EMPTY_EFFECTS }
      }
      const keepTouchMeta =
        state.lastTouchStrokeIndex !== null &&
        state.lastTouchStrokeIndex < action.strokes.length &&
        action.strokes[state.lastTouchStrokeIndex] === state.strokes[state.lastTouchStrokeIndex]
      return {
        state: {
          ...state,
          strokes: action.strokes,
          lastTouchStrokeAt: keepTouchMeta ? state.lastTouchStrokeAt : null,
          lastTouchStrokeIndex: keepTouchMeta ? state.lastTouchStrokeIndex : null,
        },
        effects: {
          ...EMPTY_EFFECTS,
          needsFullRedraw: true,
        },
      }
    }
  }
}

/**
 * Converts a multi-point stroke into C1-continuous quadratic curve segments
 * passing through consecutive midpoints with blended adjacent pressures.
 * Pass `scale` (current container CSS width) when points are normalized.
 */
export function buildSmoothSegments(stroke: InkStroke, scale = 1): QuadSegment[] {
  const pts = stroke.points
  if (pts.length < 2) return []

  const pt = (i: number): InkCoord => ({ x: pts[i].x * scale, y: pts[i].y * scale })

  if (pts.length === 2) {
    const p0 = pt(0)
    const p1 = pt(1)
    const pressure = blendPressures(pts[0].pressure, pts[1].pressure)
    return [
      {
        from: p0,
        control: midpoint(p0, p1),
        to: p1,
        width: strokeWidth(pressure, stroke.isPen),
      },
    ]
  }

  const segments: QuadSegment[] = []
  const p0 = pt(0)
  const p1 = pt(1)
  const firstMid = midpoint(p0, p1)
  segments.push({
    from: p0,
    control: midpoint(p0, firstMid),
    to: firstMid,
    width: strokeWidth(blendPressures(pts[0].pressure, pts[1].pressure), stroke.isPen),
  })

  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pt(i - 1)
    const cur = pt(i)
    const next = pt(i + 1)
    const prevMid = midpoint(prev, cur)
    const nextMid = midpoint(cur, next)
    segments.push({
      from: prevMid,
      control: cur,
      to: nextMid,
      width: strokeWidth(
        blendPressures(pts[i - 1].pressure, pts[i].pressure, pts[i].pressure, pts[i + 1].pressure),
        stroke.isPen,
      ),
    })
  }

  const lastIdx = pts.length - 1
  const prevLast = pt(lastIdx - 1)
  const last = pt(lastIdx)
  const lastMid = midpoint(prevLast, last)
  segments.push({
    from: lastMid,
    control: midpoint(lastMid, last),
    to: last,
    width: strokeWidth(blendPressures(pts[lastIdx - 1].pressure, pts[lastIdx].pressure), stroke.isPen),
  })

  return segments
}

/** Computes crisp DPR-scaled backing store dimensions for a CSS-sized canvas. */
export function computeCanvasMetrics(
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio = 1,
  maxDpr = MAX_DPR,
): CanvasMetrics {
  const w = Number.isFinite(cssWidth) && cssWidth > 0 ? cssWidth : 0
  const h = Number.isFinite(cssHeight) && cssHeight > 0 ? cssHeight : 0
  const rawDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1
  const dpr = Math.min(maxDpr, Math.max(1, rawDpr))
  return {
    cssWidth: w,
    cssHeight: h,
    pixelWidth: Math.round(w * dpr),
    pixelHeight: Math.round(h * dpr),
    dpr,
  }
}

/** Resolves `--sky` from CSS custom properties, falling back to `#2F86D8`. */
export function resolveInkColor(el?: Element | null): string {
  try {
    if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
      return DEFAULT_INK_COLOR
    }
    const target = el ?? (typeof document !== 'undefined' ? document.documentElement : null)
    if (!target) return DEFAULT_INK_COLOR
    const value = window.getComputedStyle(target).getPropertyValue('--sky').trim()
    return value || DEFAULT_INK_COLOR
  } catch {
    return DEFAULT_INK_COLOR
  }
}

export type InkCanvasContext = Pick<
  CanvasRenderingContext2D,
  | 'beginPath'
  | 'arc'
  | 'fill'
  | 'moveTo'
  | 'quadraticCurveTo'
  | 'stroke'
  | 'fillStyle'
  | 'strokeStyle'
  | 'lineWidth'
  | 'lineCap'
  | 'lineJoin'
>

/** Renders a single complete stroke (dot for 1-point tap, smooth quadratic curve for multi-point). */
export function drawStroke(ctx: InkCanvasContext, stroke: InkStroke, color = DEFAULT_INK_COLOR, scale = 1): void {
  const pts = stroke.points
  if (pts.length === 0) return

  if (pts.length === 1) {
    const p = pts[0]
    const radius = strokeWidth(p.pressure, stroke.isPen) / 2
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(p.x * scale, p.y * scale, radius, 0, Math.PI * 2)
    ctx.fill()
    return
  }

  const segments = buildSmoothSegments(stroke, scale)
  if (segments.length === 0) return

  ctx.strokeStyle = color
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  if (!stroke.isPen) {
    ctx.lineWidth = DEFAULT_STROKE_WIDTH
    ctx.beginPath()
    ctx.moveTo(segments[0].from.x, segments[0].from.y)
    for (const seg of segments) {
      ctx.quadraticCurveTo(seg.control.x, seg.control.y, seg.to.x, seg.to.y)
    }
    ctx.stroke()
    return
  }

  for (const seg of segments) {
    ctx.lineWidth = seg.width
    ctx.beginPath()
    ctx.moveTo(seg.from.x, seg.from.y)
    ctx.quadraticCurveTo(seg.control.x, seg.control.y, seg.to.x, seg.to.y)
    ctx.stroke()
  }
}

/**
 * Incrementally draws only newly finalized midpoint segments of an in-flight stroke
 * onto the existing canvas bitmap, returning the updated `drawnCount`.
 */
export function drawStrokeIncremental(
  ctx: InkCanvasContext,
  stroke: InkStroke,
  drawnCount: number,
  color = DEFAULT_INK_COLOR,
  scale = 1,
): number {
  const pts = stroke.points
  if (pts.length === 0 || pts.length <= drawnCount) return pts.length

  if (pts.length === 1) {
    const p = pts[0]
    const radius = strokeWidth(p.pressure, stroke.isPen) / 2
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(p.x * scale, p.y * scale, radius, 0, Math.PI * 2)
    ctx.fill()
    return 1
  }

  const pt = (i: number): InkCoord => ({ x: pts[i].x * scale, y: pts[i].y * scale })

  ctx.strokeStyle = color
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  if (drawnCount < 2) {
    const p0 = pt(0)
    const p1 = pt(1)
    const firstMid = midpoint(p0, p1)
    const ctrl = midpoint(p0, firstMid)
    ctx.lineWidth = strokeWidth(blendPressures(pts[0].pressure, pts[1].pressure), stroke.isPen)
    ctx.beginPath()
    ctx.moveTo(p0.x, p0.y)
    ctx.quadraticCurveTo(ctrl.x, ctrl.y, firstMid.x, firstMid.y)
    ctx.stroke()
  }

  const startIdx = Math.max(1, drawnCount - 1)
  for (let i = startIdx; i < pts.length - 1; i++) {
    const prev = pt(i - 1)
    const cur = pt(i)
    const next = pt(i + 1)
    const prevMid = midpoint(prev, cur)
    const nextMid = midpoint(cur, next)
    ctx.lineWidth = strokeWidth(
      blendPressures(pts[i - 1].pressure, pts[i].pressure, pts[i].pressure, pts[i + 1].pressure),
      stroke.isPen,
    )
    ctx.beginPath()
    ctx.moveTo(prevMid.x, prevMid.y)
    ctx.quadraticCurveTo(cur.x, cur.y, nextMid.x, nextMid.y)
    ctx.stroke()
  }

  return pts.length
}
