// Every call to the Suugaku API lives here (DESIGN.md §6 / docs/API.md).
import type {
  AttemptBody,
  Challenge,
  CompleteResult,
  Curriculum,
  Daily,
  Lesson,
  Me,
  ParentStatus,
  Profile,
  Report,
  UnitDetail,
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

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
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
    throw new ApiError(res.status, obj.error || `Terjadi kesalahan (${res.status}).`, obj.code ?? null)
  }
  return data as T
}

export const isNoProfile = (e: unknown) => e instanceof ApiError && e.status === 401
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
  logout: () => request<void>('DELETE', '/api/session'),

  // Student
  me: () => request<Me>('GET', '/api/me'),
  curriculum: () => request<Curriculum>('GET', '/api/curriculum'),
  unit: (id: string) => request<UnitDetail>('GET', `/api/units/${encodeURIComponent(id)}`),
  lesson: (id: string) => request<Lesson>('GET', `/api/lessons/${encodeURIComponent(id)}`),
  challenge: (id: string) => request<Challenge>('GET', `/api/challenges/${encodeURIComponent(id)}`),
  daily: () => request<Daily>('GET', '/api/daily'),
  attempt: (a: AttemptBody) => request<unknown>('POST', '/api/attempts', a),
  completeLesson: (id: string, correct: number, total: number) =>
    request<CompleteResult>('POST', `/api/lessons/${encodeURIComponent(id)}/complete`, { correct, total }),
  completeChallenge: (id: string, score: number, max_score: number) =>
    request<CompleteResult>('POST', `/api/challenges/${encodeURIComponent(id)}/complete`, { score, max_score }),

  // Parent
  parentStatus: () => request<ParentStatus>('GET', '/api/parent/status'),
  setPin: (pin: string, current_pin?: string) =>
    request<ParentStatus>('POST', '/api/parent/pin', current_pin ? { pin, current_pin } : { pin }),
  unlock: (pin: string) => request<ParentStatus>('POST', '/api/parent/unlock', { pin }),
  lock: () => request<ParentStatus>('POST', '/api/parent/lock'),
  report: (profileId: string) => request<Report>('GET', `/api/parent/report/${encodeURIComponent(profileId)}`),
}
