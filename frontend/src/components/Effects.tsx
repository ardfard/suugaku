import { useEffect, useRef, useState } from 'react'
import { Music } from 'lucide-react'
import { isSoundEnabled, subscribeSound, toggleSound } from '../lib/sound'

function useSoundEnabled(): [boolean, () => void] {
  const [on, setOn] = useState(isSoundEnabled)
  useEffect(() => {
    setOn(isSoundEnabled())
    return subscribeSound(() => setOn(isSoundEnabled()))
  }, [])
  return [on, toggleSound]
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Sound effects toggle button.
 * Uses a musical note (with a slash when muted) so kids can easily tell it apart
 * from the sky-blue speaker button used for "Bacakan" (ReadAloud).
 */
export function SoundToggle({
  size = 48,
  mobileSize,
  className = '',
}: {
  size?: number
  mobileSize?: number
  className?: string
}) {
  const [enabled, toggle] = useSoundEnabled()
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Efek suara"
      aria-pressed={enabled}
      title={enabled ? 'Efek suara aktif' : 'Efek suara mati'}
      style={{
        ['--sz' as string]: `${size}px`,
        ['--sz-sm' as string]: `${mobileSize ?? size}px`,
      }}
      className={`relative inline-flex h-[var(--sz-sm)] w-[var(--sz-sm)] shrink-0 items-center justify-center rounded-full bg-surface ring-line transition-transform duration-150 hover:bg-surface-2 active:scale-90 sm:h-[var(--sz)] sm:w-[var(--sz)] ${
        enabled ? 'text-ink' : 'text-ink-3'
      } ${className}`}
    >
      <Music aria-hidden className={`h-[46%] w-[46%] ${enabled ? 'anim-pop-sm' : ''}`} />
      {!enabled && (
        <span
          aria-hidden
          className="pointer-events-none absolute h-[2.5px] w-[58%] -rotate-45 rounded-full bg-ink-3"
        />
      )}
    </button>
  )
}

/**
 * Lightweight radial sparkle burst anchored inside a `relative` parent.
 * Great for micro-delight on correct checkmarks or earned badges.
 */
const SPARKLES: { angle: number; dist: number; size: number; color: string; delay: number }[] = [
  { angle: -90, dist: 38, size: 9, color: 'var(--star)', delay: 0 },
  { angle: -38, dist: 42, size: 7, color: 'var(--success)', delay: 25 },
  { angle: 12, dist: 36, size: 8, color: 'var(--sky)', delay: 50 },
  { angle: 65, dist: 40, size: 7, color: 'var(--star)', delay: 30 },
  { angle: 130, dist: 38, size: 8, color: 'var(--coral)', delay: 15 },
  { angle: 185, dist: 42, size: 7, color: 'var(--violet)', delay: 40 },
  { angle: 230, dist: 36, size: 9, color: 'var(--star)', delay: 20 },
]

export function SparkleBurst({ spread = 1 }: { spread?: number }) {
  return (
    <span aria-hidden className="sparkle-burst pointer-events-none absolute inset-0 flex items-center justify-center">
      {SPARKLES.map((s, i) => {
        const rad = (s.angle * Math.PI) / 180
        const tx = Math.round(Math.cos(rad) * s.dist * spread)
        const ty = Math.round(Math.sin(rad) * s.dist * spread)
        return (
          <span
            key={i}
            className="sparkle-dot absolute rounded-full"
            style={{
              width: s.size,
              height: s.size,
              background: s.color,
              animationDelay: `${s.delay}ms`,
              ['--tx' as string]: `${tx}px`,
              ['--ty' as string]: `${ty}px`,
            }}
          />
        )
      })}
    </span>
  )
}

/**
 * Canvas confetti celebration using Suugaku's domain color palette.
 * Automatically disabled when `prefers-reduced-motion: reduce` is active.
 */
const CONFETTI_COLORS = ['#F5B301', '#E8604F', '#2F86D8', '#7A5BE0', '#12948F', '#5FA82E', '#D9518F']

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  shape: 'rect' | 'circle' | 'star'
  rot: number
  vrot: number
  wobble: number
  wobbleSpeed: number
  alpha: number
  life: number
  maxLife: number
}

function drawFourPointStar(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : r * 0.42
    const a = (i * Math.PI) / 4
    const x = Math.cos(a) * rad
    const y = Math.sin(a) * rad
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
  ctx.fill()
}

export function ConfettiBurst({ intensity = 'big' }: { intensity?: 'big' | 'medium' | 'gentle' }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (prefersReducedMotion()) return
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    let w = window.innerWidth
    let h = window.innerHeight
    const resize = () => {
      w = window.innerWidth
      h = window.innerHeight
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)

    const count = intensity === 'big' ? 95 : intensity === 'medium' ? 58 : 30
    const shapes: Particle['shape'][] = ['rect', 'circle', 'star']
    const particles: Particle[] = []

    const spawn = (originX: number, originY: number, angleCenter: number, spread: number, n: number) => {
      for (let i = 0; i < n; i++) {
        const angle = angleCenter + (Math.random() - 0.5) * spread
        const speed = 7 + Math.random() * (intensity === 'big' ? 11 : 8)
        particles.push({
          x: originX + (Math.random() - 0.5) * 40,
          y: originY + (Math.random() - 0.5) * 20,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 2,
          size: 5 + Math.random() * 6,
          color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
          shape: shapes[Math.floor(Math.random() * shapes.length)],
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.22,
          wobble: Math.random() * Math.PI * 2,
          wobbleSpeed: 0.08 + Math.random() * 0.08,
          alpha: 1,
          life: 0,
          maxLife: 110 + Math.random() * 75,
        })
      }
    }

    // Two playful side-center cannons aimed upward
    spawn(w * 0.28, h * 0.42, -Math.PI * 0.42, 0.9, Math.ceil(count / 2))
    spawn(w * 0.72, h * 0.42, -Math.PI * 0.58, 0.9, Math.floor(count / 2))

    const hasRoundRect = typeof ctx.roundRect === 'function'
    let raf = 0
    const tick = () => {
      try {
        ctx.clearRect(0, 0, w, h)
        let alive = false
        for (const p of particles) {
          p.life += 1
          if (p.life > p.maxLife || p.y > h + 40) continue
          alive = true
          p.vy += 0.24 // gravity
          p.vx *= 0.988 // air drag
          p.vy *= 0.992
          p.wobble += p.wobbleSpeed
          p.x += p.vx + Math.sin(p.wobble) * 0.75
          p.y += p.vy
          p.rot += p.vrot
          const fadeStart = p.maxLife * 0.65
          p.alpha = p.life > fadeStart ? Math.max(0, 1 - (p.life - fadeStart) / (p.maxLife - fadeStart)) : 1

          ctx.save()
          ctx.globalAlpha = p.alpha
          ctx.translate(p.x, p.y)
          ctx.rotate(p.rot)
          ctx.fillStyle = p.color
          if (p.shape === 'rect') {
            const flutter = Math.cos(p.wobble)
            ctx.scale(1, Math.max(0.25, Math.abs(flutter)))
            ctx.beginPath()
            if (hasRoundRect) {
              ctx.roundRect(-p.size * 0.7, -p.size * 0.45, p.size * 1.4, p.size * 0.9, 2.5)
            } else {
              ctx.rect(-p.size * 0.7, -p.size * 0.45, p.size * 1.4, p.size * 0.9)
            }
            ctx.fill()
          } else if (p.shape === 'circle') {
            ctx.beginPath()
            ctx.arc(0, 0, p.size * 0.48, 0, Math.PI * 2)
            ctx.fill()
          } else {
            drawFourPointStar(ctx, p.size * 0.78)
          }
          ctx.restore()
        }
        if (alive) raf = requestAnimationFrame(tick)
      } catch {
        ctx.clearRect(0, 0, w, h)
      }
    }

    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
    }
  }, [intensity])

  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-40 h-full w-full" />
}
