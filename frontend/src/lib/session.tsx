import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { api, isNoProfile } from '../api'
import type { Curriculum, Me } from '../types'
import { ErrorState, Loading } from '../components/ui'
import { errorMessage } from './useAsync'

interface SessionCtx {
  me: Me
  curriculum: Curriculum | null
  refresh: () => Promise<void>
}

const Ctx = createContext<SessionCtx | null>(null)

export function useSession(): SessionCtx {
  const v = useContext(Ctx)
  if (!v) throw new Error('useSession outside RequireProfile')
  return v
}

/** Student routes: loads /api/me (+ curriculum for domain colors). 401 → profile picker. */
export function RequireProfile({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null)
  const [curriculum, setCurriculum] = useState<Curriculum | null>(null)
  const [error, setError] = useState<unknown>(null)
  const location = useLocation()

  const refresh = useCallback(async () => {
    try {
      const [m, c] = await Promise.all([api.me(), api.curriculum().catch(() => null)])
      setMe(m)
      if (c) setCurriculum(c)
      setError(null)
    } catch (e) {
      setError(e)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  if (error && isNoProfile(error)) return <Navigate to="/profil" replace state={{ from: location.pathname }} />
  if (error && !me) return <ErrorState message={errorMessage(error)} onRetry={() => void refresh()} />
  if (!me) return <Loading />
  return <Ctx.Provider value={{ me, curriculum, refresh }}>{children}</Ctx.Provider>
}
