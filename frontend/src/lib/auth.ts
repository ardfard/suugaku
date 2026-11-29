// Pure helpers for the account screens (DESIGN.md §6b). No React, no fetch,
// so they run in bun test.

export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 128

/** Error codes the auth endpoints return (DESIGN.md §6b). */
export type AuthErrorCode =
  | 'invalid_credentials'
  | 'email_taken'
  | 'registration_closed'
  | 'weak_password'
  | 'invalid_email'
  | 'rate_limited'
  | 'unauthenticated'
  | 'network'

const MESSAGES: Record<AuthErrorCode, string> = {
  invalid_credentials: 'Email atau kata sandi salah.',
  email_taken: 'Email ini sudah terdaftar. Coba masuk saja.',
  registration_closed: 'Pendaftaran sedang ditutup.',
  weak_password: `Kata sandi minimal ${PASSWORD_MIN} karakter (paling banyak ${PASSWORD_MAX}).`,
  invalid_email: 'Format email belum benar. Contoh: nama@contoh.id',
  rate_limited: 'Terlalu banyak percobaan. Tunggu beberapa menit, lalu coba lagi.',
  unauthenticated: 'Sesi sudah berakhir. Silakan masuk lagi.',
  network: 'Tidak bisa terhubung ke server. Periksa koneksi, lalu coba lagi.',
}

export const GENERIC_ERROR = 'Terjadi kesalahan. Coba lagi sebentar.'

/** Which form field an error belongs to, so the input can be outlined. */
export type ErrorField = 'email' | 'password' | null

export function authErrorField(code: string | null | undefined): ErrorField {
  if (code === 'email_taken' || code === 'invalid_email') return 'email'
  if (code === 'weak_password') return 'password'
  return null
}

/**
 * Indonesian message for an auth error. Accepts an error code, or any error
 * object carrying `code`/`status`/`message` (e.g. ApiError).
 */
export function authErrorMessage(err: unknown): string {
  let code: string | null = null
  let status = 0
  let message: string | null = null
  if (typeof err === 'string') code = err
  else if (err && typeof err === 'object') {
    const o = err as { code?: unknown; status?: unknown; message?: unknown }
    if (typeof o.code === 'string') code = o.code
    if (typeof o.status === 'number') status = o.status
    if (typeof o.message === 'string') message = o.message
  }
  if (code && code in MESSAGES) return MESSAGES[code as AuthErrorCode]
  if (status === 429) return MESSAGES.rate_limited
  if (status >= 500) return 'Server sedang bermasalah. Coba lagi sebentar.'
  return message || GENERIC_ERROR
}

// Deliberately loose: one @, something on both sides, a dot in the domain.
// The server is the authority; this only catches typos early.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Client-side email check. Returns an error message or null. */
export function checkEmail(email: string): string | null {
  const v = email.trim()
  if (!v) return 'Email wajib diisi.'
  if (!EMAIL_RE.test(v)) return MESSAGES.invalid_email
  return null
}

/** Client-side password check (length only, NIST 800-63B). */
export function checkPassword(password: string, { forLogin = false } = {}): string | null {
  if (!password) return 'Kata sandi wajib diisi.'
  if (forLogin) return null // never hint at the rules for an existing password
  if ([...password].length < PASSWORD_MIN) return `Kata sandi minimal ${PASSWORD_MIN} karakter.`
  if ([...password].length > PASSWORD_MAX) return `Kata sandi paling banyak ${PASSWORD_MAX} karakter.`
  return null
}

export const AUTH_PATHS = ['/masuk', '/daftar']

/**
 * Sanitize the `next` redirect target. Only same-origin relative paths are
 * allowed ("/peta", "/unit/x?y=1#z"); anything else falls back to `fallback`.
 * Rejects protocol-relative ("//evil"), backslash tricks ("/\\evil"),
 * absolute URLs, control characters, and loops back into the auth pages.
 */
export function sanitizeNext(raw: string | null | undefined, fallback = '/profil'): string {
  if (typeof raw !== 'string') return fallback
  const v = raw.trim()
  if (!v.startsWith('/')) return fallback
  if (v.startsWith('//') || v.startsWith('/\\')) return fallback
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(v)) return fallback
  let url: URL
  try {
    url = new URL(v, 'http://suugaku.invalid')
  } catch {
    return fallback
  }
  if (url.origin !== 'http://suugaku.invalid') return fallback
  if (AUTH_PATHS.includes(url.pathname)) return fallback
  return url.pathname + url.search + url.hash
}

/** "/masuk?next=…" for the given intended path (omits `next` when pointless). */
export function loginPath(intended?: string | null): string {
  const next = sanitizeNext(intended, '')
  return next && next !== '/profil' ? `/masuk?next=${encodeURIComponent(next)}` : '/masuk'
}
