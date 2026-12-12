// Every call to the Suugaku API lives here (DESIGN.md §6 / docs/API.md).
import { AUTH_PATHS, loginPath } from './lib/auth'
import type {
  AttemptBody,
  AttemptResponse,
  AuthConfig,
  AuthMe,
  Challenge,
  ParentChallenge,
  ParentChallengeSummary,
  CompleteResult,
  Curriculum,
  Daily,
  Lesson,
  Me,
  ParentStatus,
  ProblemReport,
  Profile,
  Report,
  SimulasiDetail,
  SimulasiSummary,
  StickerAlbum,
  UnitDetail,
  User,
} from './types'

export class ApiError extends Error {
  status: number
  code: string | null
  constructor(status: number, message: string, code: string | null = null) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** Account-session expiry (401 `unauthenticated`) is handled in one place. */
type UnauthenticatedHandler = () => void
let onUnauthenticated: UnauthenticatedHandler = () => {
  // Fallback before the router has registered its handler.
  if (typeof window === 'undefined') return
  const { pathname, search, hash } = window.location
  if (AUTH_PATHS.includes(pathname)) return
  window.location.assign(loginPath(pathname + search + hash))
}

/** Registered by AuthProvider so redirects go through the router. Returns an unregister fn. */
export function setUnauthenticatedHandler(h: UnauthenticatedHandler): () => void {
  const prev = onUnauthenticated
  onUnauthenticated = h
  return () => {
    onUnauthenticated = prev
  }
}

export const isUnauthenticated = (e: unknown) => e instanceof ApiError && e.status === 401 && e.code === 'unauthenticated'

interface RequestOpts {
  /** Don't trigger the global /masuk redirect on 401 unauthenticated (auth calls handle it). */
  noAuthRedirect?: boolean
}

async function request<T>(method: string, path: string, body?: unknown, opts: RequestOpts = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? { Accept: 'application/json' } : { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'Tidak bisa terhubung ke server. Periksa koneksi, lalu coba lagi.', 'network')
  }
  if (res.status === 204) return undefined as T
  const text = await res.text()
  let data: unknown = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = null
    }
  }
  if (!res.ok) {
    const obj = (data ?? {}) as { error?: string; code?: string }
    const err = new ApiError(res.status, obj.error || `Terjadi kesalahan (${res.status}).`, obj.code ?? null)
    if (!opts.noAuthRedirect && isUnauthenticated(err)) onUnauthenticated()
    throw err
  }
  return data as T
}

export const isNoProfile = (e: unknown) => e instanceof ApiError && e.status === 401 && e.code !== 'unauthenticated'
export const isParentLocked = (e: unknown) =>
  e instanceof ApiError && e.status === 403 && (e.code === 'parent_locked' || e.code === null)

export const api = {
  health: () => request<{ status: string }>('GET', '/healthz'),

  // Profiles & session
  profiles: () => request<Profile[]>('GET', '/api/profiles'),
  createProfile: (p: { name: string; avatar: string; grade: number }) => request<Profile>('POST', '/api/profiles', p),
  updateProfile: (id: string, p: Partial<{ name: string; avatar: string; grade: number }>) =>
    request<Profile>('PATCH', `/api/profiles/${encodeURIComponent(id)}`, p),
  deleteProfile: (id: string) => request<void>('DELETE', `/api/profiles/${encodeURIComponent(id)}`),
  selectProfile: (profile_id: string) => request<Profile>('POST', '/api/session', { profile_id }),
  /** Forget the selected child profile (back to the picker). Not the account logout. */
  leaveProfile: () => request<void>('DELETE', '/api/session'),

  // Account (DESIGN.md §6b)
  auth: {
    register: (email: string, password: string) =>
      request<{ user: User }>('POST', '/api/auth/register', { email, password }, { noAuthRedirect: true }),
    login: (email: string, password: string) =>
      request<{ user: User }>('POST', '/api/auth/login', { email, password }, { noAuthRedirect: true }),
    logout: () => request<void>('POST', '/api/auth/logout', undefined, { noAuthRedirect: true }),
    me: () => request<AuthMe>('GET', '/api/auth/me', undefined, { noAuthRedirect: true }),
    password: (current_password: string, new_password: string) =>
      request<void>('POST', '/api/auth/password', { current_password, new_password }),
    config: () => request<AuthConfig>('GET', '/api/auth/config', undefined, { noAuthRedirect: true }),
  },

  // Student
  me: () => request<Me>('GET', '/api/me'),
  stickers: () => request<StickerAlbum>('GET', '/api/stickers'),
  curriculum: () => request<Curriculum>('GET', '/api/curriculum'),
  unit: (id: string) => request<UnitDetail>('GET', `/api/units/${encodeURIComponent(id)}`),
  lesson: (id: string) => request<Lesson>('GET', `/api/lessons/${encodeURIComponent(id)}`),
  challenge: (id: string) => request<Challenge>('GET', `/api/challenges/${encodeURIComponent(id)}`),
  simulasiList: () => request<SimulasiSummary[]>('GET', '/api/simulasi'),
  simulasi: (id: string) => request<SimulasiDetail>('GET', `/api/simulasi/${encodeURIComponent(id)}`),
  daily: () => request<Daily>('GET', '/api/daily'),
  attempt: (a: AttemptBody) => request<unknown>('POST', '/api/attempts', a),
  reportProblem: (body: { problem_id: string; attempt_id?: number; response?: AttemptResponse | null; note?: string }) =>
    request<ProblemReport>('POST', '/api/reports', body),
  completeLesson: (id: string, correct: number, total: number) =>
    request<CompleteResult>('POST', `/api/lessons/${encodeURIComponent(id)}/complete`, { correct, total }),
  completeChallenge: (id: string, score: number, max_score: number) =>
    request<CompleteResult>('POST', `/api/challenges/${encodeURIComponent(id)}/complete`, { score, max_score }),
  completeSimulasi: (id: string, score: number, max_score: number) =>
    request<CompleteResult>('POST', `/api/simulasi/${encodeURIComponent(id)}/complete`, { score, max_score }),

  // Parent
  parentStatus: () => request<ParentStatus>('GET', '/api/parent/status'),
  setPin: (pin: string, current_pin?: string) =>
    request<ParentStatus>('POST', '/api/parent/pin', current_pin ? { pin, current_pin } : { pin }),
  unlock: (pin: string) => request<ParentStatus>('POST', '/api/parent/unlock', { pin }),
  lock: () => request<ParentStatus>('POST', '/api/parent/lock'),
  report: (profileId: string) => request<Report>('GET', `/api/parent/report/${encodeURIComponent(profileId)}`),
  parentChallenges: () => request<ParentChallengeSummary[]>('GET', '/api/parent/challenges'),
  parentChallenge: (id: string) => request<ParentChallenge>('GET', `/api/parent/challenges/${encodeURIComponent(id)}`),
  parentReports: () => request<ProblemReport[]>('GET', '/api/parent/reports'),
  createParentReport: (body: {
    problem_id: string
    profile_id?: string
    attempt_id?: number
    response?: AttemptResponse | null
    note?: string
  }) => request<ProblemReport>('POST', '/api/parent/reports', body),
  deleteParentReport: (id: number) => request<void>('DELETE', `/api/parent/reports/${encodeURIComponent(String(id))}`),
}
