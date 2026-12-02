import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { Eraser, Undo2 } from 'lucide-react'
import {
  DEFAULT_INK_COLOR,
  INTERACTIVE_SELECTOR,
  computeCanvasMetrics,
  createInkSessionState,
  drawStroke,
  drawStrokeIncremental,
  isInkInteractiveTarget,
  reduceInkSession,
  resolveInkColor,
  type CanvasMetrics,
  type InkSample,
  type InkSessionAction,
  type InkStroke,
} from '../../lib/ink'
import { sfx } from '../../lib/sound'

export { INTERACTIVE_SELECTOR }

export interface InkOverlayProps {
  active: boolean
  strokes: InkStroke[]
  onStrokesChange: (strokes: InkStroke[]) => void
  onPenActivate?: () => void
  hasVisual: boolean
  disabled?: boolean
  /** Optional vertical offset class for the floating undo/clear pill (defaults to `top-2`). */
  toolbarTopClass?: string
  className?: string
  children: ReactNode
}

export function InkOverlay({
  active,
  strokes,
  onStrokesChange,
  onPenActivate,
  hasVisual,
  disabled = false,
  toolbarTopClass = 'top-2',
  className = '',
  children,
}: InkOverlayProps) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const onStrokesChangeRef = useRef(onStrokesChange)
  const onPenActivateRef = useRef(onPenActivate)
  const sessionRef = useRef(createInkSessionState(strokes))
  const penDownRef = useRef(false)
  const inkColorRef = useRef(DEFAULT_INK_COLOR)
  const metricsRef = useRef<CanvasMetrics>({ cssWidth: 0, cssHeight: 0, pixelWidth: 0, pixelHeight: 0, dpr: 1 })
  const strokeRectRef = useRef<{ left: number; top: number; width: number } | null>(null)
  const drawnPointCountRef = useRef(0)
  const rafIdRef = useRef<number | null>(null)
  const pendingFullRedrawRef = useRef(false)
  const pendingIncrementalRef = useRef(false)

  onStrokesChangeRef.current = onStrokesChange
  onPenActivateRef.current = onPenActivate

  const interactive = active && !disabled
  const showScribbleSpace = !hasVisual && (active || strokes.length > 0)
  const showToolbar = strokes.length > 0 && !disabled

  const redrawNow = useCallback(() => {
    pendingFullRedrawRef.current = false
    pendingIncrementalRef.current = false
    const canvas = canvasRef.current
    if (!canvas) return
    const { cssWidth, cssHeight, pixelWidth, pixelHeight, dpr } = metricsRef.current
    if (pixelWidth <= 0 || pixelHeight <= 0 || cssWidth <= 0) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, cssWidth, cssHeight)

    const color = inkColorRef.current
    const { strokes: committed, activeStroke } = sessionRef.current
    for (const stroke of committed) {
      drawStroke(ctx, stroke, color, cssWidth)
    }
    if (activeStroke) {
      drawStroke(ctx, activeStroke, color, cssWidth)
      drawnPointCountRef.current = activeStroke.points.length
    } else {
      drawnPointCountRef.current = 0
    }
  }, [])

  const flushDraw = useCallback(() => {
    rafIdRef.current = null
    if (pendingFullRedrawRef.current) {
      redrawNow()
      return
    }
    if (!pendingIncrementalRef.current) return
    pendingIncrementalRef.current = false

    const activeStroke = sessionRef.current.activeStroke
    const canvas = canvasRef.current
    if (!activeStroke || !canvas) return
    const { cssWidth, pixelWidth, pixelHeight, dpr } = metricsRef.current
    if (pixelWidth <= 0 || pixelHeight <= 0 || cssWidth <= 0) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawnPointCountRef.current = drawStrokeIncremental(
      ctx,
      activeStroke,
      drawnPointCountRef.current,
      inkColorRef.current,
      cssWidth,
    )
  }, [redrawNow])

  const scheduleDraw = useCallback(
    (full: boolean) => {
      if (full) pendingFullRedrawRef.current = true
      else pendingIncrementalRef.current = true
      if (rafIdRef.current !== null) return
      rafIdRef.current = requestAnimationFrame(flushDraw)
    },
    [flushDraw],
  )

  const syncSize = useCallback(() => {
    const wrapper = wrapperRef.current
    const canvas = canvasRef.current
    if (!wrapper || !canvas) return

    inkColorRef.current = resolveInkColor(wrapper)
    strokeRectRef.current = null

    const rect = wrapper.getBoundingClientRect()
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
    const next = computeCanvasMetrics(rect.width, rect.height, dpr)
    const prev = metricsRef.current
    metricsRef.current = next

    if (canvas.width !== next.pixelWidth || canvas.height !== next.pixelHeight) {
      canvas.width = next.pixelWidth
      canvas.height = next.pixelHeight
      redrawNow()
    } else if (prev.dpr !== next.dpr || prev.cssWidth !== next.cssWidth || prev.cssHeight !== next.cssHeight) {
      redrawNow()
    }
  }, [redrawNow])

  const dispatch = useCallback(
    (action: InkSessionAction, captureTarget?: HTMLDivElement | null) => {
      const { state, effects } = reduceInkSession(sessionRef.current, action)
      sessionRef.current = state
      penDownRef.current = Boolean(state.activeStroke?.isPen)

      if (!state.activeStroke) {
        strokeRectRef.current = null
        drawnPointCountRef.current = 0
      } else if (action.type === 'down') {
        drawnPointCountRef.current = 0
      }

      if (effects.releasePointerId !== null && captureTarget) {
        try {
          if (captureTarget.hasPointerCapture?.(effects.releasePointerId)) {
            captureTarget.releasePointerCapture(effects.releasePointerId)
          }
        } catch {
          // ignore synthetic or already-released capture errors
        }
      }

      if (effects.capturePointerId !== null && captureTarget) {
        try {
          captureTarget.setPointerCapture(effects.capturePointerId)
        } catch {
          // ignore synthetic event capture failures
        }
      }

      if (effects.activatePen) {
        onPenActivateRef.current?.()
      }

      if (effects.strokesChanged) {
        onStrokesChangeRef.current(state.strokes)
      }

      if (effects.needsFullRedraw) {
        redrawNow()
      } else if (effects.needsIncrementalDraw) {
        scheduleDraw(false)
      }

      return effects
    },
    [redrawNow, scheduleDraw],
  )

  // ResizeObserver + window resize
  useEffect(() => {
    syncSize()
    const wrapper = wrapperRef.current
    let observer: ResizeObserver | null = null
    if (wrapper && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => syncSize())
      observer.observe(wrapper)
    }
    window.addEventListener('resize', syncSize)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', syncSize)
    }
  }, [syncSize])

  // Watch DPR changes that happen without a resize (e.g. moving window across displays or browser zoom)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    let mq: MediaQueryList | null = null
    const onChange = () => {
      mq?.removeEventListener('change', onChange)
      syncSize()
      arm()
    }
    const arm = () => {
      const dpr = window.devicePixelRatio || 1
      mq = window.matchMedia(`(resolution: ${dpr}dppx)`)
      mq.addEventListener('change', onChange)
    }
    arm()
    return () => {
      mq?.removeEventListener('change', onChange)
    }
  }, [syncSize])

  // Non-passive touch listeners so first-stroke pen auto-activation does not scroll/cancel on iPadOS & Android
  useEffect(() => {
    const el = wrapperRef.current
    if (!el) return
    const onTouch = (ev: TouchEvent) => {
      const raw = ev.target as Node | null
      const target = raw && 'closest' in raw ? (raw as Element) : raw?.parentElement ?? null
      const stylus = Array.from(ev.changedTouches).some(
        (t) => (t as Touch & { touchType?: string }).touchType === 'stylus',
      )
      const isPenTouch = penDownRef.current || stylus
      if (isInkInteractiveTarget(target, isPenTouch ? 'pen' : 'touch')) return
      if (isPenTouch) {
        ev.preventDefault()
      }
    }
    el.addEventListener('touchstart', onTouch, { passive: false })
    el.addEventListener('touchmove', onTouch, { passive: false })
    return () => {
      el.removeEventListener('touchstart', onTouch)
      el.removeEventListener('touchmove', onTouch)
    }
  }, [])

  // Cancel any pending rAF on unmount
  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = null
      }
    }
  }, [])

  // Sync externally mutated strokes (undo, clear, problem reset)
  useEffect(() => {
    dispatch({ type: 'syncStrokes', strokes })
  }, [strokes, dispatch])

  // Commit any in-flight stroke cleanly when disabled flips to true
  useEffect(() => {
    if (!disabled) return
    dispatch({ type: 'disable', now: performance.now() }, wrapperRef.current)
  }, [disabled, dispatch])

  const getStrokeRect = () => {
    if (strokeRectRef.current && strokeRectRef.current.width > 0) {
      return strokeRectRef.current
    }
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    const cached = { left: rect.left, top: rect.top, width: rect.width }
    strokeRectRef.current = cached
    return cached
  }

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const target = e.target as Element | null
    const isInteractiveTarget = isInkInteractiveTarget(target, e.pointerType)

    if (metricsRef.current.pixelWidth <= 0 || metricsRef.current.pixelHeight <= 0) {
      syncSize()
    }

    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0) return

    const effects = dispatch(
      {
        type: 'down',
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        button: e.button,
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        pressure: e.pressure,
        cssWidth: rect.width,
        active,
        disabled,
        isInteractiveTarget,
        now: performance.now(),
      },
      e.currentTarget,
    )

    if (effects.capturePointerId !== null) {
      strokeRectRef.current = { left: rect.left, top: rect.top, width: rect.width }
      e.preventDefault()
    }
  }

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (sessionRef.current.activePointerId !== e.pointerId || !sessionRef.current.activeStroke) return

    const rect = getStrokeRect()
    if (!rect || rect.width <= 0) return

    const nativeEvent = e.nativeEvent
    const coalesced = typeof nativeEvent.getCoalescedEvents === 'function' ? nativeEvent.getCoalescedEvents() : []
    const rawSamples = coalesced.length > 0 ? coalesced : [nativeEvent]
    const samples: InkSample[] = rawSamples.map((s) => ({
      x: s.clientX - rect.left,
      y: s.clientY - rect.top,
      pressure: s.pressure,
    }))

    dispatch({
      type: 'move',
      pointerId: e.pointerId,
      samples,
      cssWidth: rect.width,
    })
  }

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (sessionRef.current.activePointerId !== e.pointerId || !sessionRef.current.activeStroke) return
    const rect = getStrokeRect()
    const cssWidth = rect && rect.width > 0 ? rect.width : metricsRef.current.cssWidth
    const x = rect ? e.clientX - rect.left : 0
    const y = rect ? e.clientY - rect.top : 0

    dispatch(
      {
        type: 'up',
        pointerId: e.pointerId,
        x,
        y,
        pressure: e.pressure,
        cssWidth,
        now: performance.now(),
      },
      e.currentTarget,
    )
  }

  const handlePointerCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    dispatch(
      {
        type: 'cancel',
        pointerId: e.pointerId,
        now: performance.now(),
      },
      e.currentTarget,
    )
  }

  const handleUndo = () => {
    if (strokes.length === 0) return
    sfx.tap()
    onStrokesChange(strokes.slice(0, -1))
  }

  const handleClear = () => {
    if (strokes.length === 0) return
    sfx.tap()
    onStrokesChange([])
  }

  const activeFrameClass = interactive
    ? hasVisual
      ? 'touch-none ring-2 ring-sky/40 ring-offset-4 ring-offset-bg'
      : 'touch-none outline-2 outline-dashed outline-sky/45 outline-offset-4'
    : ''

  return (
    <div
      ref={wrapperRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={handlePointerCancel}
      onContextMenu={(e) => {
        if (interactive) e.preventDefault()
      }}
      className={`relative isolate select-none [-webkit-touch-callout:none] rounded-card-lg ${showScribbleSpace ? 'min-h-[180px] pb-36' : ''} ${activeFrameClass} ${className}`}
    >
      <span className="sr-only" role="status" aria-live="polite">
        {interactive ? 'Mode coret aktif' : ''}
      </span>
      {children}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={`absolute inset-0 z-10 h-full w-full rounded-card-lg ${
          interactive ? 'pointer-events-auto touch-none cursor-crosshair' : 'pointer-events-none'
        }`}
      />
      {showToolbar && (
        <div
          data-ink-ignore
          className={`absolute right-2 ${toolbarTopClass} z-20 flex items-center gap-1 rounded-full bg-surface/95 p-1 shadow-sm ring-line backdrop-blur-xs anim-pop-sm`}
        >
          <button
            type="button"
            onClick={handleUndo}
            aria-label="Urungkan coretan terakhir"
            title="Urungkan coretan terakhir"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-2 transition hover:bg-surface-2 hover:text-ink active:scale-90"
          >
            <Undo2 aria-hidden className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            onClick={handleClear}
            aria-label="Hapus semua coretan"
            title="Hapus semua coretan"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-2 transition hover:bg-surface-2 hover:text-ink active:scale-90"
          >
            <Eraser aria-hidden className="h-[18px] w-[18px]" />
          </button>
        </div>
      )}
    </div>
  )
}
