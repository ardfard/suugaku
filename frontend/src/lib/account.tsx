// Account session (DESIGN.md §6b): who is logged in, and route guards.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import { api, isUnauthenticated, setUnauthenticatedHandler } from '../api'
import type { User } from '../types'
import { ErrorState, Loading, ThemeScope } from '../components/ui'
import { errorMessage } from './useAsync'
import { AUTH_PATHS, loginPath, sanitizeNext } from './auth'

type AuthState =
  | { status: 'loading' }
  | { status: 'authed'; user: User; registrationOpen: boolean }
  | { status: 'anon' }
  | { status: 'error'; error: unknown }

interface AuthCtx {
  state: AuthState
  user: User | null
  /** After a successful login/register. */
  signedIn: (user: User) => void
  /** Clear client state after logout (the caller navigates). */
  signedOut: () => void
  recheck: () => Promise<void>
}

const Ctx = createContext<AuthCtx | null>(null)

export function useAuth(): AuthCtx {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth outside AuthProvider')
  return v
}

/** Loads /api/auth/me once and turns any 401 `unauthenticated` into a redirect to /masuk?next=… */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' })
  const navigate = useNavigate()
  const location = useLocation()
  const locRef = useRef(location)
  locRef.current = location

  const recheck = useCallback(async () => {
    setState((s) => (s.status === 'authed' ? s : { status: 'loading' }))
    try {
      const me = await api.auth.me()
      setState({ status: 'authed', user: me.user, registrationOpen: me.registration_open })
    } catch (e) {
      setState(isUnauthenticated(e) ? { status: 'anon' } : { status: 'error', error: e })
    }
  }, [])

  useEffect(() => {
    void recheck()
  }, [recheck])

  useEffect(
    () =>
      setUnauthenticatedHandler(() => {
        setState({ status: 'anon' })
        const { pathname, search, hash } = locRef.current
        if (AUTH_PATHS.includes(pathname)) return
        navigate(loginPath(pathname + search + hash), { replace: true })
      }),
    [navigate],
  )

  const signedIn = useCallback((user: User) => {
    setState((s) => ({ status: 'authed', user, registrationOpen: s.status === 'authed' ? s.registrationOpen : false }))
  }, [])
  const signedOut = useCallback(() => setState({ status: 'anon' }), [])

  const user = state.status === 'authed' ? state.user : null
  return <Ctx.Provider value={{ state, user, signedIn, signedOut, recheck }}>{children}</Ctx.Provider>
}

function AuthPending({ state, retry }: { state: AuthState; retry: () => void }) {
  return (
    <ThemeScope stage="sd-awal">
      {state.status === 'error' ? <ErrorState message={errorMessage(state.error)} onRetry={retry} /> : <Loading />}
    </ThemeScope>
  )
}

/** Everything except /masuk and /daftar: needs a logged-in account before any profile data loads. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { state, recheck } = useAuth()
  const location = useLocation()
  if (state.status === 'anon') return <Navigate to={loginPath(location.pathname + location.search + location.hash)} replace />
  if (state.status !== 'authed') return <AuthPending state={state} retry={() => void recheck()} />
  return <>{children}</>
}

/**
 * /masuk and /daftar: logged-in users go on to `next` (default: the profile
 * picker). This is also how the forms leave after a successful login.
 */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { state, recheck } = useAuth()
  const [params] = useSearchParams()
  if (state.status === 'authed') return <Navigate to={sanitizeNext(params.get('next'))} replace />
  if (state.status === 'loading') return <AuthPending state={state} retry={() => void recheck()} />
  // 'error' (server unreachable) still shows the form; submitting reports the problem.
  return <>{children}</>
}
