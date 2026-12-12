import { lazy, Suspense, type ReactElement } from 'react'
import { BrowserRouter, Link, Route, Routes } from 'react-router'
import { RequireProfile } from './lib/session'
import { AuthProvider, GuestOnly, RequireAuth } from './lib/account'
import { LoginPage, RegisterPage } from './pages/AuthPages'
import { ProfilePicker } from './pages/ProfilePicker'
import { Home } from './pages/Home'
import { CurriculumMap } from './pages/CurriculumMap'
import { UnitPage } from './pages/UnitPage'
import { LessonPlayer } from './pages/LessonPlayer'
import { ChallengePage, DailyPage } from './pages/PracticePages'
import { SimulasiList } from './pages/SimulasiList'
import { SimulasiPlayer } from './pages/SimulasiPlayer'
import { StickersPage } from './pages/StickersPage'
import { ParentPage } from './pages/ParentPage'
import { PrintChallengePage, PrintWeakPage } from './pages/PrintPages'
import { EmptyState, ThemeScope } from './components/ui'

const DevGallery = import.meta.env.DEV ? lazy(() => import('./pages/DevGallery')) : null

function account(el: ReactElement) {
  return <RequireAuth>{el}</RequireAuth>
}

function student(el: ReactElement) {
  return account(<RequireProfile>{el}</RequireProfile>)
}

function guest(el: ReactElement) {
  return <GuestOnly>{el}</GuestOnly>
}

function NotFound() {
  return (
    <ThemeScope stage="sd-awal">
      <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col justify-center px-4">
        <EmptyState
          icon="🧭"
          title="Halaman tidak ditemukan"
          message="Sepertinya kamu tersesat. Ayo kembali ke beranda."
          action={
            <Link to="/" className="rounded-card bg-ink px-6 py-3 font-display text-lg font-semibold text-white no-underline">
              Ke beranda
            </Link>
          }
        />
      </main>
    </ThemeScope>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/masuk" element={guest(<LoginPage />)} />
          <Route path="/daftar" element={guest(<RegisterPage />)} />
          <Route path="/profil" element={account(<ProfilePicker />)} />
          <Route path="/orang-tua" element={account(<ParentPage />)} />
          <Route path="/orang-tua/cetak/lemah/:profileId" element={account(<PrintWeakPage />)} />
          <Route path="/orang-tua/cetak/tantangan/:id" element={account(<PrintChallengePage />)} />
          <Route path="/" element={student(<Home />)} />
          <Route path="/peta" element={student(<CurriculumMap />)} />
          <Route path="/unit/:id" element={student(<UnitPage />)} />
          <Route path="/pelajaran/:id" element={student(<LessonPlayer />)} />
          <Route path="/latihan-harian" element={student(<DailyPage />)} />
          <Route path="/tantangan/:id" element={student(<ChallengePage />)} />
          <Route path="/simulasi" element={student(<SimulasiList />)} />
          <Route path="/simulasi/:id" element={student(<SimulasiPlayer />)} />
          <Route path="/stiker" element={student(<StickersPage />)} />
          {DevGallery && (
            <Route
              path="/dev"
              element={
                <Suspense fallback={null}>
                  <DevGallery />
                </Suspense>
              }
            />
          )}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
