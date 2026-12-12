import { useEffect, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router'
import { ApiError, api, isParentLocked } from '../api'
import { UnlockPin } from '../components/PinGate'
import { Worksheet, formatPrintDate, type WorksheetProblem } from '../components/print/Worksheet'
import { Button, EmptyState, ErrorState, Loading, ThemeScope } from '../components/ui'
import { errorMessage, useAsync } from '../lib/useAsync'
import { challengeToWorksheet, weakToWorksheet } from './printSources'

interface Sheet {
  title: string
  subtitle?: string
  childName?: string
  problems: WorksheetProblem[]
  workSpace: 'sm' | 'lg'
}

/** Shared shell: parent lock, loading and error states, and the screen-only toolbar. */
function PrintShell({ load, notFound, empty, deps }: { load: () => Promise<Sheet>; notFound: string; empty: string; deps: unknown[] }) {
  const navigate = useNavigate()
  const status = useAsync(() => api.parentStatus(), [])
  const unlocked = status.data?.unlocked === true
  const sheet = useAsync<Sheet | null>(() => (unlocked ? load() : Promise.resolve(null)), [unlocked, ...deps])
  const locked403 = isParentLocked(sheet.error)
  const reloadStatus = status.reload
  useEffect(() => {
    if (locked403) reloadStatus()
  }, [locked403, reloadStatus])

  const back = () => navigate('/orang-tua')
  const close = () => {
    window.close()
    // window.close() is a no-op for tabs the script did not open; fall back.
    setTimeout(back, 150)
  }

  let body: ReactNode
  if (status.loading) body = <Loading />
  else if (status.error || !status.data) body = <ErrorState message={errorMessage(status.error)} onRetry={status.reload} />
  else if (!unlocked)
    body = (
      <main className="mx-auto flex min-h-dvh max-w-[420px] flex-col justify-center gap-4 px-4">
        <h1 className="m-0 text-xl font-bold text-ink">Area Orang Tua</h1>
        <p className="m-0 text-ink-2">Masukkan PIN untuk mencetak lembar kerja.</p>
        <UnlockPin onUnlocked={status.reload} />
      </main>
    )
  else if (sheet.loading || (!sheet.data && !sheet.error) || locked403) body = <Loading label="Menyiapkan lembar kerja…" />
  else if (sheet.error) {
    const nf = sheet.error instanceof ApiError && sheet.error.status === 404
    body = (
      <ErrorState
        title={nf ? notFound : undefined}
        message={nf ? undefined : errorMessage(sheet.error)}
        onRetry={nf ? undefined : sheet.reload}
        action={<Button variant="secondary" size="md" onClick={back}>Kembali ke Area Orang Tua</Button>}
      />
    )
  } else if (!sheet.data || sheet.data.problems.length === 0)
    body = (
      <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col justify-center px-4">
        <EmptyState icon="📄" title={empty} action={<Button variant="secondary" size="md" onClick={back}>Kembali ke Area Orang Tua</Button>} />
      </main>
    )
  else
    body = (
      <>
        <div className="no-print sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3">
          <p className="m-0 text-sm text-ink-2">Pratinjau lembar kerja. Kunci jawaban ada di halaman terakhir.</p>
          <div className="flex gap-2">
            <Button variant="secondary" size="md" onClick={close}>Tutup</Button>
            <Button variant="primary" size="md" onClick={() => window.print()}>Cetak</Button>
          </div>
        </div>
        <div className="bg-white px-4 py-6">
          <Worksheet {...sheet.data} />
        </div>
      </>
    )

  return <ThemeScope stage="sd-awal">{body}</ThemeScope>
}

export function PrintWeakPage() {
  const { profileId = '' } = useParams()
  return (
    <PrintShell
      deps={[profileId]}
      notFound="Profil tidak ditemukan"
      empty="Belum ada soal yang sering salah"
      load={async () => {
        const r = await api.report(profileId)
        const problems = weakToWorksheet(r.weak_problems)
        return {
          title: 'Latihan Soal yang Sering Salah',
          subtitle: `${r.profile.name} · ${problems.length} soal · ${formatPrintDate(new Date())}`,
          childName: r.profile.name,
          problems,
          workSpace: 'sm',
        }
      }}
    />
  )
}

export function PrintChallengePage() {
  const { id = '' } = useParams()
  return (
    <PrintShell
      deps={[id]}
      notFound="Tantangan tidak ditemukan"
      empty="Belum ada soal di tantangan ini"
      load={async () => {
        const ch = await api.parentChallenge(id)
        const problems = challengeToWorksheet(ch)
        return {
          title: ch.title,
          subtitle: `${ch.unit_title ?? ch.unit} · Level ${ch.level} · ${problems.length} soal · ${ch.max_score} poin`,
          problems,
          workSpace: 'lg',
        }
      }}
    />
  )
}
