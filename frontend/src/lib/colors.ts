import type { Domain, DomainColor } from '../types'

export interface Swatch {
  main: string
  tint: string
  /** Text color on white/tint with WCAG AA contrast. */
  text: string
}

export const DOMAIN_COLORS: Record<DomainColor, Swatch> = {
  coral: { main: '#E8604F', tint: '#FDE9E5', text: '#C2412F' },
  amber: { main: '#E39B12', tint: '#FDF1D9', text: '#9A6400' },
  lime: { main: '#5FA82E', tint: '#EAF5DF', text: '#437A1E' },
  teal: { main: '#12948F', tint: '#DDF3F1', text: '#0D7571' },
  sky: { main: '#2F86D8', tint: '#E1EFFC', text: '#1F6CB5' },
  violet: { main: '#7A5BE0', tint: '#EEE9FC', text: '#6243C9' },
  pink: { main: '#D9518F', tint: '#FBE6F0', text: '#B83672' },
}

const FALLBACK: Swatch = { main: '#5A6378', tint: '#F4EEE3', text: '#5A6378' }

export function swatch(color: string | null | undefined): Swatch {
  return (color && DOMAIN_COLORS[color as DomainColor]) || FALLBACK
}

export function domainSwatch(domains: Domain[] | undefined, id: string | null | undefined): Swatch {
  const d = domains?.find((x) => x.id === id)
  return swatch(d?.color)
}

const AVATAR_TINTS = ['#E1EFFC', '#DDF3F1', '#FDF1D9', '#EEE9FC', '#FBE6F0', '#EAF5DF', '#FDE9E5']
const AVATAR_RINGS = ['#2F86D8', '#12948F', '#E39B12', '#7A5BE0', '#D9518F', '#5FA82E', '#E8604F']

export function avatarColors(seed: string): { tint: string; ring: string } {
  let h = 0
  for (const ch of seed) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0
  const i = h % AVATAR_TINTS.length
  return { tint: AVATAR_TINTS[i], ring: AVATAR_RINGS[i] }
}

export const AVATARS = ['🦊', '🐼', '🐯', '🐨', '🐸', '🦁', '🐰', '🐻', '🐧', '🦉', '🐙', '🦄', '🐢', '🐳', '🦖', '🐝']
