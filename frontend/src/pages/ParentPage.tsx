import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { ArrowLeft, Check, ChevronRight, Clock, Flag, KeyRound, Lightbulb, Lock, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { api, isParentLocked } from '../api'
import type { Answer, AttemptResponse, AttemptSource, Domain, ProblemReport, Profile, RecentAttempt, Report, Visual as VisualData } from '../types'
import { errorMessage, useAsync } from '../lib/useAsync'
import { answerKeyLabel, formatAttemptResponse } from '../lib/answer'
import { domainSwatch } from '../lib/colors'
import { dayMonth, durationLabel, levelsLabel, minutesLabel, pct, shortDay, slowThresholdMsForLevel } from '../lib/format'
import { STAGES } from '../lib/stage'
import { Avatar, Button, ConfirmDialog, Dialog, EmptyState, ErrorState, IconButton, Loading, SkeletonBlock, Stars, ThemeScope } from '../components/ui'
import { SetPin, UnlockPin } from '../components/PinGate'
import { PinPad } from '../components/PinPad'
import { ProfileForm } from '../components/ProfileForm'
import { MathText } from '../components/MathText'
import { Visual } from '../components/Visual'
import { AccountSettings } from '../components/AccountSettings'
import { DiscussionPromptCard } from '../components/DiscussionPromptCard'
import { printPaths } from './printSources'

export function ParentPage() {
  const navigate = useNavigate()
  const status = useAsync(() => api.parentStatus(), [])

  const back = () => navigate(-1)

  let body
  if (status.loading) body = <Loading />
  else if (status.error || !status.data) body = <ErrorState message={errorMessage(status.error)} onRetry={status.reload} />
  else if (!status.data.unlocked)
    body = (
      <GateCard title="Area orang tua" text="Masukkan PIN untuk melihat laporan dan mengatur profil.">
        <UnlockPin onUnlocked={status.reload} />
      </GateCard>
    )
  else body = <Dashboard pinSet={status.data.pin_set} onLocked={status.reload} onBack={back} />

  return (
    <ThemeScope stage="sd-akhir">
      {(!status.data || !status.data.unlocked) && (
        <header className="flex items-center gap-4 border-b border-line bg-surface px-4 py-4 sm:px-8">
          <IconButton label="Kembali" size={44} onClick={back}>
            <ArrowLeft aria-hidden className="h-5 w-5" />
          </IconButton>
          <h1 className="m-0 text-xl font-bold text-ink">Area Orang Tua</h1>
        </header>
      )}
      {body}
    </ThemeScope>
  )
}

function GateCard({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <main className="flex min-h-[80dvh] items-center justify-center px-4 py-10">
      <div className="flex w-full max-w-[440px] flex-col items-center gap-6 rounded-card bg-surface p-8 text-center ring-line">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-sky-tint">
          <ShieldCheck aria-hidden className="h-7 w-7 text-sky" />
        </span>
        <div className="flex flex-col gap-2">
          <h2 className="m-0 text-2xl font-bold text-ink">{title}</h2>
          <p className="m-0 text-base text-ink-2">{text}</p>
        </div>
        {children}
      </div>
    </main>
  )
}

type Tab = 'laporan' | 'profil' | 'pengaturan' | 'akun'

function Dashboard({ pinSet, onLocked, onBack }: { pinSet: boolean; onLocked: () => void; onBack: () => void }) {
  const [settingPin, setSettingPin] = useState(false)
  const profiles = useAsync(() => api.profiles(), [])
  const [selected, setSelected] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('laporan')
  const list = profiles.data ?? []
  const current = list.find((p) => p.id === selected) ?? list[0]

  useEffect(() => {
    if (!selected && list[0]) setSelected(list[0].id)
  }, [list, selected])

  const lock = async () => {
    await api.lock().catch(() => undefined)
    onLocked()
  }

  return (
    <>
      <header className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-4 py-4 sm:gap-4 sm:px-8">
        <IconButton label="Kembali" size={44} onClick={onBack}>
          <ArrowLeft aria-hidden className="h-5 w-5" />
        </IconButton>
        <h1 className="m-0 text-xl font-bold text-ink">Area Orang Tua</h1>
        <div className="flex-1" />
        {list.length > 0 && tab === 'laporan' && (
          <div role="tablist" aria-label="Pilih profil" className="order-last flex w-full gap-1 overflow-x-auto rounded-[10px] bg-surface-2 p-1 sm:order-none sm:w-auto">
            {list.map((p) => (
              <button
                key={p.id}
                role="tab"
                type="button"
                aria-selected={current?.id === p.id}
                onClick={() => setSelected(p.id)}
                className={`min-h-10 whitespace-nowrap rounded-[8px] px-3.5 text-sm font-semibold transition ${current?.id === p.id ? 'bg-surface text-ink shadow-sm' : 'text-ink-2'}`}
              >
                <span aria-hidden>{p.avatar}</span> {p.name} · Kelas {p.grade}
              </button>
            ))}
          </div>
        )}
        {pinSet && (
        <button type="button" onClick={lock} className="flex min-h-10 items-center gap-1.5 rounded-[8px] bg-transparent px-3 text-sm font-semibold text-ink-2 ring-line hover:bg-surface-2">
          <Lock aria-hidden className="h-4 w-4" /> Kunci
        </button>
        )}
      </header>

      <nav role="tablist" aria-label="Bagian" className="flex gap-1 overflow-x-auto px-4 pt-5 sm:px-8">
        {(
          [
            ['laporan', 'Laporan'],
            ['profil', 'Kelola profil'],
            ['pengaturan', 'Pengaturan'],
            ['akun', 'Akun'],
          ] as [Tab, string][]
        ).map(([t, label]) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`min-h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition ${tab === t ? 'bg-ink text-white' : 'bg-transparent text-ink-2 hover:bg-surface-2'}`}
          >
            {label}
          </button>
        ))}
      </nav>

      <main className="flex flex-col gap-6 p-4 sm:p-8">
        {!pinSet && (
          <div role="note" className="flex flex-wrap items-center gap-4 rounded-card bg-star-tint p-4 sm:p-5">
            <ShieldCheck aria-hidden className="h-6 w-6 shrink-0 text-star-ink" />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-base font-semibold text-ink">PIN orang tua belum dibuat</span>
              <span className="text-sm text-ink-2">Tanpa PIN, siapa pun bisa membuka area ini dan mengubah profil. Buat PIN 4 angka sekarang.</span>
            </div>
            <Button size="sm" onClick={() => setSettingPin(true)}>
              <KeyRound aria-hidden className="h-4 w-4" /> Buat PIN
            </Button>
          </div>
        )}
        <Dialog open={settingPin} onClose={() => setSettingPin(false)} title="Buat PIN orang tua">
          <SetPin
            onDone={() => {
              setSettingPin(false)
              onLocked()
            }}
          />
        </Dialog>
        {profiles.error ? (
          <ErrorState full={false} message={errorMessage(profiles.error)} onRetry={profiles.reload} />
        ) : profiles.loading ? (
          <Loading full={false} />
        ) : tab === 'profil' ? (
          <ManageProfiles profiles={list} reload={profiles.reload} onLocked={onLocked} />
        ) : tab === 'pengaturan' ? (
          <Settings pinSet={pinSet} />
        ) : tab === 'akun' ? (
          <AccountSettings />
        ) : current ? (
          <ReportView key={current.id} profile={current} onLocked={onLocked} />
        ) : (
          <EmptyState icon="👋" title="Belum ada profil" message="Tambahkan profil anak di bagian Kelola profil." action={<Button size="md" onClick={() => setTab('profil')}>Kelola profil</Button>} />
        )}
      </main>
    </>
  )
}

// ------------------------------------------------------------------ report

interface ReportDraft {
  problemId: string
  prompt: string
  answer?: Answer | null
  attemptId?: number | null
  profileId: string
  childResponse?: AttemptResponse | null
}

interface ProblemPreview {
  origin: 'weak' | 'recent'
  problemId: string
  prompt: string
  visual?: VisualData | null
  answer?: Answer | null
  explanation?: string | null
  domain?: string | null
  level?: number | null
  lessonTitle?: string | null
  attemptId?: number | null
  response?: AttemptResponse | null
  result?: RecentAttempt['result'] | null
  firstTry?: boolean | null
  hintsUsed?: number | null
  durationMs?: number | null
  source?: AttemptSource | null
  timestamp?: string | null
  attempts?: number
  misses?: number
  box?: number | null
}

const SOURCE_LABELS: Record<AttemptSource, string> = {
  lesson: 'Pelajaran',
  practice: 'Latihan',
  daily: 'Latihan harian',
  challenge: 'Tantangan',
  simulasi: 'Simulasi',
}

function attemptStatusPill(
  result: RecentAttempt['result'] | null | undefined,
  firstTry: boolean | null | undefined,
): { label: string; bg: string; color: string } | null {
  if (!result) return null
  if (result === 'correct' && firstTry) {
    return { label: 'Benar', bg: 'var(--success-tint)', color: 'var(--success-ink)' }
  }
  if (result === 'correct') {
    return { label: 'Benar (coba 2)', bg: 'var(--star-tint)', color: 'var(--star-ink)' }
  }
  if (result.startsWith('self_')) {
    return { label: 'Dinilai sendiri', bg: 'var(--sky-tint)', color: 'var(--ink)' }
  }
  return { label: 'Salah', bg: 'var(--warn-tint)', color: 'var(--warn-ink)' }
}

function formatDateTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function promptSnippet(s: string): string {
  const plain = s.replace(/\$/g, '').replace(/\s+/g, ' ').trim()
  return plain.length > 40 ? `${plain.slice(0, 40)}…` : plain
}

function ReportView({ profile, onLocked }: { profile: Profile; onLocked: () => void }) {
  const report = useAsync(() => api.report(profile.id), [profile.id])
  const reports = useAsync(() => api.parentReports(), [])
  const curriculum = useAsync(() => api.curriculum().catch(() => null), [])
  const [preview, setPreview] = useState<ProblemPreview | null>(null)
  const [reportDraft, setReportDraft] = useState<ReportDraft | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if ((report.error && isParentLocked(report.error)) || (reports.error && isParentLocked(reports.error))) onLocked()
  }, [report.error, reports.error, onLocked])

  if (report.loading)
    return (
      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <SkeletonBlock key={i} className="h-[120px]" />
          ))}
        </div>
        <SkeletonBlock className="h-[420px]" />
      </div>
    )
  if (report.error || !report.data) return <ErrorState full={false} message={errorMessage(report.error)} onRetry={report.reload} />
  const r: Report = report.data
  const domains = curriculum.data?.domains ?? fallbackDomains(r)
  const days = r.recent_days
  const activeDays = days.filter((d) => d.active).length
  const attempts = days.reduce((s, d) => s + d.attempts, 0)
  const correct = days.reduce((s, d) => s + d.correct, 0)
  const minutes = days.reduce((s, d) => s + d.duration_ms, 0)

  const scopedReports = reports.data?.filter((rep) => rep.profile_id === profile.id || rep.profile_id == null)

  return (
    <div className="flex flex-col gap-6">
      {notice && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-card bg-success-tint px-4 py-3 text-sm font-medium text-success-ink">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="rounded bg-transparent px-2 py-0.5 text-xs font-semibold text-success-ink hover:bg-surface/50"
          >
            Tutup
          </button>
        </div>
      )}

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4" aria-label="Ringkasan 14 hari">
        <Kpi label="Hari aktif (14 hari)" value={String(activeDays)} note={activeDays >= 10 ? 'rutin sekali' : activeDays >= 5 ? 'cukup teratur' : 'ayo ajak belajar sedikit tiap hari'} tone={activeDays >= 5 ? 'success' : 'warn'} />
        <Kpi label="Soal dikerjakan (14 hari)" value={String(attempts)} note={attempts ? `${pct(correct / attempts)} benar di percobaan pertama` : 'belum ada soal'} />
        <Kpi label="Rentetan" value={`${r.streak ?? 0} hari`} note={`waktu belajar ${minutesLabel(minutes)}`} />
        <Kpi
          label="Bintang terkumpul"
          value={String(r.stars_total ?? 0)}
          note={
            r.simulasi && r.simulasi.length > 0
              ? `${r.lessons.length} pelajaran · ${r.simulasi.length} simulasi selesai`
              : `${r.lessons.length} pelajaran selesai`
          }
        />
      </section>

      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        <SkillMap report={r} domains={domains} />
        <div className="flex flex-col gap-6 xl:w-[420px]">
          <WeakList report={r} domains={domains} profileId={profile.id} onPreview={setPreview} onReport={setReportDraft} />
          <ActivityBars report={r} />
          <WorksheetPicker />
        </div>
      </div>

      {r.simulasi && r.simulasi.length > 0 && <SimulasiResultsList report={r} />}

      <LessonSignalsList report={r} domains={domains} />

      <RecentAttemptsList report={r} domains={domains} profileId={profile.id} onPreview={setPreview} onReport={setReportDraft} />

      <ReportedProblemsList
        reports={scopedReports}
        loading={reports.loading}
        error={reports.error}
        domains={domains}
        onRetry={reports.reload}
        onDeleted={() => {
          setNotice('Laporan soal dihapus.')
          reports.reload()
        }}
        onLocked={onLocked}
      />

      <ProblemPreviewDialog
        preview={preview}
        domains={domains}
        profileId={profile.id}
        onClose={() => setPreview(null)}
        onReport={(draft) => {
          setPreview(null)
          setReportDraft(draft)
        }}
      />

      <ReportProblemDialog
        draft={reportDraft}
        onClose={() => setReportDraft(null)}
        onSubmitted={() => {
          setReportDraft(null)
          setNotice('Laporan soal berhasil disimpan.')
          reports.reload()
        }}
        onLocked={onLocked}
      />
    </div>
  )
}

function fallbackDomains(r: Report): Domain[] {
  const ids = [...new Set(r.skill_map.map((c) => c.domain))]
  return ids.map((id) => ({ id, title: id, color: 'sky', icon: '', description: '' }))
}

function SimulasiResultsList({ report }: { report: Report }) {
  const items = report.simulasi ?? []
  if (items.length === 0) return null
  return (
    <section className="flex flex-col gap-3.5 rounded-card bg-surface p-6 ring-line" aria-labelledby="simulasi-report">
      <div className="flex flex-col gap-0.5">
        <h2 id="simulasi-report" className="m-0 text-lg font-bold text-ink">
          Simulasi campuran
        </h2>
        <p className="m-0 text-[13px] text-ink-2">Skor terbaik dan bintang dari simulasi gaya lomba</p>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {items.map((s) => (
          <div
            key={s.id}
            className="flex items-center justify-between gap-4 rounded-[12px] bg-surface-2 px-4 py-3"
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-sm font-semibold text-ink">{s.title}</span>
              <span className="text-xs text-ink-2">
                {levelsLabel(s.levels)} · {formatDateTime(s.completed_at)}
              </span>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <Stars value={s.stars} size={16} />
              <span className="text-xs font-bold text-ink">
                {s.best_score} / {s.max_score} poin
              </span>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

function Kpi({ label, value, note, tone }: { label: string; value: string; note: string; tone?: 'success' | 'warn' }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-card bg-surface p-5 ring-line">
      <span className="text-[13px] font-semibold text-ink-2">{label}</span>
      <span className="text-[30px] font-bold text-ink">{value}</span>
      <span className="text-[13px]" style={{ color: tone === 'success' ? 'var(--success)' : tone === 'warn' ? 'var(--warn)' : 'var(--ink-2)' }}>
        {note}
      </span>
    </div>
  )
}

function SkillMap({ report, domains }: { report: Report; domains: Domain[] }) {
  const levels = STAGES.flatMap((s) => s.levels)
  const opacityFor = (m: number) => (m <= 0 ? 0 : m < 0.25 ? 0.15 : m < 0.5 ? 0.35 : m < 0.75 ? 0.6 : m < 1 ? 0.85 : 1)
  return (
    <section className="flex min-w-0 flex-1 flex-col gap-3.5 rounded-card bg-surface p-6 ring-line" aria-labelledby="skillmap">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 id="skillmap" className="m-0 text-lg font-bold text-ink">
            Peta keterampilan
          </h2>
          <p className="m-0 text-[13px] text-ink-2">Penguasaan per bidang dan level</p>
        </div>
        <div className="flex items-center gap-1 text-xs text-ink-2" aria-hidden>
          0%
          {[0.15, 0.35, 0.6, 0.85, 1].map((o) => (
            <span key={o} className="h-3 w-[18px] rounded-[3px]" style={{ background: 'var(--sky)', opacity: o }} />
          ))}
          100%
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] table-fixed border-separate border-spacing-[6px]" aria-describedby="skillmap-note">
          <thead>
            <tr>
              <th className="w-[150px]" />
              {levels.map((l) => (
                <th key={l} scope="col" className="text-xs font-semibold text-ink-3">
                  {l}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {domains.map((d) => {
              const sw = domainSwatch(domains, d.id)
              return (
                <tr key={d.id}>
                  <th scope="row" className="whitespace-nowrap text-left text-sm font-medium text-ink">
                    <span aria-hidden className="mr-2.5 inline-block h-2.5 w-2.5 rounded-full" style={{ background: sw.main }} />
                    {d.title}
                  </th>
                  {levels.map((l) => {
                    const cell = report.skill_map.find((c) => c.domain === d.id && c.level === l)
                    if (!cell) return <td key={l} aria-label="belum tersedia" className="h-10 rounded-[6px] bg-surface-2" style={{ boxShadow: 'inset 0 0 0 1px var(--line)' }} />
                    const o = opacityFor(cell.mastery)
                    const label = `${d.title} level ${l}: penguasaan ${pct(cell.mastery)}, ${cell.attempts} soal${cell.accuracy != null ? `, ${pct(cell.accuracy)} benar` : ''}`
                    return (
                      <td key={l} title={label} aria-label={label} className="relative h-10 overflow-hidden rounded-[6px]" style={{ background: sw.tint, boxShadow: `inset 0 0 0 1px ${o > 0 ? sw.main : 'var(--line)'}` }}>
                        <span aria-hidden className="absolute inset-0" style={{ background: sw.main, opacity: o }} />
                        {cell.attempts > 0 && (
                          <span aria-hidden className="relative block text-center text-[11px] font-bold" style={{ color: o >= 0.6 ? '#fff' : sw.text }}>
                            {Math.round(cell.mastery * 100)}
                          </span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p id="skillmap-note" className="m-0 text-xs text-ink-3">
        Sel abu-abu = konten belum tersedia. Sel berwarna muda = sudah ada konten tetapi belum dikuasai. Angka = persen penguasaan.
      </p>
    </section>
  )
}

function WeakList({
  report,
  domains,
  profileId,
  onPreview,
  onReport,
}: {
  report: Report
  domains: Domain[]
  profileId: string
  onPreview: (preview: ProblemPreview) => void
  onReport: (draft: ReportDraft) => void
}) {
  const items = report.weak_problems.slice(0, 6)
  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-6 ring-line" aria-labelledby="weak">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 id="weak" className="m-0 text-lg font-bold text-ink">
            Perlu perhatian
          </h2>
          {items.length > 0 && (
            <p className="m-0 text-[13px] text-ink-2">Ketuk soal untuk melihat gambar, jawaban, dan pembahasan</p>
          )}
        </div>
        {report.weak_problems.length > 0 && (
          <Button variant="secondary" size="md" aria-label="Cetak lembar soal yang sering salah" onClick={() => openPrint(printPaths.weak(profileId))}>
            Cetak
          </Button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="m-0 text-sm text-ink-2">Belum ada soal yang sering salah. Bagus!</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {items.map((w) => {
            const sw = domainSwatch(domains, w.domain)
            const dt = domains.find((d) => d.id === w.domain)?.title ?? w.domain
            const childAns = w.answer ? formatAttemptResponse(w.last_response, w.answer) : null
            const keyAns = w.answer ? answerKeyLabel(w.answer) : null
            return (
              <li key={w.problem_id} className="flex items-start gap-2 border-b border-line py-2 last:border-b-0">
                <button
                  type="button"
                  onClick={() =>
                    onPreview({
                      origin: 'weak',
                      problemId: w.problem_id,
                      prompt: w.prompt,
                      visual: w.visual,
                      answer: w.answer,
                      explanation: w.explanation,
                      domain: w.domain,
                      level: w.level,
                      lessonTitle: w.lesson_title,
                      attemptId: w.last_attempt_id,
                      response: w.last_response,
                      result: w.last_result,
                      firstTry: w.last_first_try,
                      hintsUsed: w.last_hints_used,
                      durationMs: w.last_duration_ms,
                      source: w.last_source,
                      timestamp: w.last_miss_at ?? w.last_attempt_at,
                      attempts: w.attempts,
                      misses: w.misses,
                      box: w.box,
                    })
                  }
                  className="group flex min-w-0 flex-1 items-start gap-3 rounded-[10px] bg-transparent p-2 text-left transition hover:bg-surface-2"
                >
                  <span aria-hidden className="w-[3px] self-stretch rounded-full" style={{ background: sw.main }} />
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <MathText className="line-clamp-2 text-[15px] font-medium text-ink" text={w.prompt} />
                    <span className="text-xs text-ink-3">
                      {[dt, w.level ? `L${w.level}` : null, w.lesson_title].filter(Boolean).join(' · ')}
                    </span>
                    {(childAns || keyAns) && (
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-2">
                        {childAns && (
                          <span>
                            Jawaban anak: <strong className="font-semibold text-ink"><MathText text={childAns} /></strong>
                          </span>
                        )}
                        {childAns && keyAns && <span aria-hidden className="text-ink-3">·</span>}
                        {keyAns && (
                          <span>
                            Kunci: <strong className="font-semibold text-ink"><MathText text={keyAns} /></strong>
                          </span>
                        )}
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-1 pt-0.5">
                    <span className="whitespace-nowrap text-xs font-semibold text-warn">{w.misses}× salah</span>
                    <ChevronRight aria-hidden className="h-4 w-4 text-ink-3 transition group-hover:translate-x-0.5 group-hover:text-ink" />
                  </span>
                  <span className="sr-only"> — Lihat detail</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onReport({
                      problemId: w.problem_id,
                      prompt: w.prompt,
                      answer: w.answer,
                      attemptId: w.last_attempt_id,
                      profileId,
                      childResponse: w.last_response,
                    })
                  }
                  className="mt-2 inline-flex shrink-0 items-center gap-1 rounded-[6px] bg-transparent px-2 py-1 text-xs font-medium text-ink-3 transition hover:bg-surface-2 hover:text-ink"
                  aria-label={`Laporkan soal: ${promptSnippet(w.prompt)}`}
                >
                  <Flag aria-hidden className="h-3.5 w-3.5" /> Lapor
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function LessonSignalsList({ report, domains }: { report: Report; domains: Domain[] }) {
  const [expanded, setExpanded] = useState(false)
  const items = report.lesson_signals ?? []
  const flaggedCount = items.filter((s) => s.hint_heavy || s.slow).length
  const visible = expanded ? items : items.slice(0, 6)

  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-6 ring-line" aria-labelledby="lesson-signals">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="lesson-signals" className="m-0 text-lg font-bold text-ink">
              Catatan per pelajaran
            </h2>
            {flaggedCount > 0 && (
              <span
                className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold"
                style={{ background: 'var(--star-tint)', color: 'var(--star-ink)' }}
              >
                {flaggedCount} perlu pendampingan
              </span>
            )}
          </div>
          <p className="m-0 text-[13px] text-ink-2">
            Pemakaian petunjuk dan tempo pengerjaan tiap pelajaran (ditandai setelah minimal 3 soal)
          </p>
        </div>
        {items.length > 6 && (
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="rounded-[8px] bg-surface-2 px-3 py-1.5 text-xs font-semibold text-ink-2 transition hover:text-ink"
          >
            {expanded ? 'Ringkas' : `Lihat semua (${items.length})`}
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="m-0 text-sm text-ink-2">Belum ada pelajaran yang dikerjakan.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {visible.map((s) => {
            const sw = domainSwatch(domains, s.domain)
            const dt = domains.find((d) => d.id === s.domain)?.title ?? s.domain
            const avgHintsLabel = s.avg_hints.toLocaleString('id-ID', { maximumFractionDigits: 1 })
            return (
              <li
                key={s.lesson_id}
                className="flex items-stretch gap-3 border-b border-line py-3 last:border-b-0"
              >
                <span aria-hidden className="w-[3px] shrink-0 self-stretch rounded-full" style={{ background: sw.main }} />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[15px] font-semibold text-ink">{s.title}</span>
                        {s.completed ? (
                          <Stars value={s.stars} size={14} label={`${s.stars} dari 3 bintang`} />
                        ) : (
                          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-ink-2">
                            Sedang dikerjakan
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-ink-3">
                        {[dt, s.level ? `L${s.level}` : null, s.unit_title].filter(Boolean).join(' · ')}
                      </span>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-ink-2">
                        <span>
                          {s.hint_attempts} dari {s.attempts} soal pakai petunjuk (rata-rata {avgHintsLabel})
                        </span>
                        {s.median_duration_ms != null && (
                          <>
                            <span aria-hidden className="text-ink-3">·</span>
                            <span>Median {durationLabel(s.median_duration_ms)}</span>
                          </>
                        )}
                      </div>
                    </div>
                    {(s.hint_heavy || s.slow) && (
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:justify-end">
                        {s.hint_heavy && (
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                            style={{ background: 'var(--star-tint)', color: 'var(--star-ink)' }}
                          >
                            <Lightbulb aria-hidden className="h-3.5 w-3.5" /> Sering pakai petunjuk
                          </span>
                        )}
                        {s.slow && (
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                            style={{ background: 'var(--warn-tint)', color: 'var(--warn-ink)' }}
                          >
                            <Clock aria-hidden className="h-3.5 w-3.5" /> Butuh waktu lama
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  {s.discussion_prompt && (
                    <DiscussionPromptCard
                      variant="compact"
                      defaultOpen={s.hint_heavy || s.slow}
                      prompt={s.discussion_prompt}
                    />
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function RecentAttemptsList({
  report,
  domains,
  profileId,
  onPreview,
  onReport,
}: {
  report: Report
  domains: Domain[]
  profileId: string
  onPreview: (preview: ProblemPreview) => void
  onReport: (draft: ReportDraft) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const items = report.recent_attempts ?? []
  const visible = expanded ? items : items.slice(0, 10)
  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-6 ring-line" aria-labelledby="recent-attempts">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 id="recent-attempts" className="m-0 text-lg font-bold text-ink">
            Soal terakhir
          </h2>
          <p className="m-0 text-[13px] text-ink-2">Riwayat jawaban terbaru anak · ketuk soal untuk melihat pembahasan</p>
        </div>
        {items.length > 10 && (
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="rounded-[8px] bg-surface-2 px-3 py-1.5 text-xs font-semibold text-ink-2 transition hover:text-ink"
          >
            {expanded ? 'Ringkas' : `Lihat semua (${items.length})`}
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="m-0 text-sm text-ink-2">Belum ada soal yang dikerjakan.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {visible.map((a) => {
            const sw = domainSwatch(domains, a.domain)
            const dt = domains.find((d) => d.id === a.domain)?.title ?? a.domain
            const childAns = formatAttemptResponse(a.response, a.answer)
            const keyAns = answerKeyLabel(a.answer)
            const statusPill = attemptStatusPill(a.result, a.first_try)
            const slowAttempt = a.duration_ms >= slowThresholdMsForLevel(a.level)
            return (
              <li key={a.id} className="flex items-start gap-2 border-b border-line py-2 last:border-b-0">
                <button
                  type="button"
                  onClick={() =>
                    onPreview({
                      origin: 'recent',
                      problemId: a.problem_id,
                      prompt: a.prompt,
                      visual: a.visual,
                      answer: a.answer,
                      explanation: a.explanation,
                      domain: a.domain,
                      level: a.level,
                      lessonTitle: a.lesson_title,
                      attemptId: a.id,
                      response: a.response,
                      result: a.result,
                      firstTry: a.first_try,
                      hintsUsed: a.hints_used,
                      durationMs: a.duration_ms,
                      source: a.source,
                      timestamp: a.created_at,
                    })
                  }
                  className="group flex min-w-0 flex-1 items-start gap-3 rounded-[10px] bg-transparent p-2 text-left transition hover:bg-surface-2"
                >
                  <span aria-hidden className="w-[3px] self-stretch rounded-full" style={{ background: sw.main }} />
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <MathText className="line-clamp-2 text-[15px] font-medium text-ink" text={a.prompt} />
                    <span className="text-xs text-ink-3">
                      {[dt, a.level ? `L${a.level}` : null, a.lesson_title, formatDateTime(a.created_at)].filter(Boolean).join(' · ')}
                    </span>
                    {(childAns || keyAns || a.hints_used > 0 || a.duration_ms > 0) && (
                      <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-ink-2">
                        {childAns && (
                          <span>
                            Jawaban anak: <strong className="font-semibold text-ink"><MathText text={childAns} /></strong>
                          </span>
                        )}
                        {childAns && keyAns && <span aria-hidden className="text-ink-3">·</span>}
                        {keyAns && (
                          <span>
                            Kunci: <strong className="font-semibold text-ink"><MathText text={keyAns} /></strong>
                          </span>
                        )}
                        {a.hints_used > 0 && (
                          <span className="inline-flex items-center gap-1 font-medium text-star-ink">
                            <Lightbulb aria-hidden className="h-3 w-3" /> {a.hints_used} petunjuk
                          </span>
                        )}
                        {a.duration_ms > 0 && (
                          <span className={`inline-flex items-center gap-1 ${slowAttempt ? 'font-medium text-warn-ink' : 'text-ink-3'}`}>
                            <Clock aria-hidden className="h-3 w-3" /> {durationLabel(a.duration_ms)}
                          </span>
                        )}
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 pt-0.5">
                    {statusPill && (
                      <span
                        className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold"
                        style={{ background: statusPill.bg, color: statusPill.color }}
                      >
                        {statusPill.label}
                      </span>
                    )}
                    <ChevronRight aria-hidden className="h-4 w-4 text-ink-3 transition group-hover:translate-x-0.5 group-hover:text-ink" />
                  </span>
                  <span className="sr-only"> — Lihat detail</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onReport({
                      problemId: a.problem_id,
                      prompt: a.prompt,
                      answer: a.answer,
                      attemptId: a.id,
                      profileId,
                      childResponse: a.response,
                    })
                  }
                  className="mt-2 inline-flex shrink-0 items-center gap-1 rounded-[6px] bg-transparent px-2 py-1 text-xs font-medium text-ink-3 transition hover:bg-surface-2 hover:text-ink"
                  aria-label={`Laporkan soal: ${promptSnippet(a.prompt)}`}
                >
                  <Flag aria-hidden className="h-3.5 w-3.5" /> Lapor
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function ProblemPreviewDialog({
  preview,
  domains,
  profileId,
  onClose,
  onReport,
}: {
  preview: ProblemPreview | null
  domains: Domain[]
  profileId: string
  onClose: () => void
  onReport: (draft: ReportDraft) => void
}) {
  const sw = preview ? domainSwatch(domains, preview.domain) : null
  const domainTitle = preview ? (domains.find((d) => d.id === preview.domain)?.title ?? preview.domain) : null
  const childAns = preview?.answer ? formatAttemptResponse(preview.response, preview.answer) : null
  const keyAns = preview?.answer ? answerKeyLabel(preview.answer) : null
  const statusPill = preview ? attemptStatusPill(preview.result, preview.firstTry) : null
  const tries = preview?.response?.tries ?? []

  const choiceTriesByIndex = new Map<number, number[]>()
  tries.forEach((t, idx) => {
    if (t.type === 'choice' && Number.isInteger(t.index) && t.index >= 0) {
      const arr = choiceTriesByIndex.get(t.index) ?? []
      arr.push(idx + 1)
      choiceTriesByIndex.set(t.index, arr)
    }
  })

  const tryBadgeLabel = (tryNums: number[]) =>
    tries.length > 1 ? `Coba ${tryNums.join(', ')}` : 'Jawaban anak'

  return (
    <Dialog open={preview !== null} onClose={onClose} title="Detail soal" size="lg" labelledBy="problem-preview-title">
      {preview && sw && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: sw.main }} />
                {[domainTitle, preview.level ? `L${preview.level}` : null].filter(Boolean).join(' · ')}
              </span>
              {preview.lessonTitle && (
                <>
                  <span aria-hidden className="text-ink-3">·</span>
                  <span>{preview.lessonTitle}</span>
                </>
              )}
              {preview.source && (
                <>
                  <span aria-hidden className="text-ink-3">·</span>
                  <span>{SOURCE_LABELS[preview.source]}</span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {statusPill && (
                <span
                  className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  style={{ background: statusPill.bg, color: statusPill.color }}
                >
                  {statusPill.label}
                </span>
              )}
              {preview.origin === 'weak' && preview.misses != null && preview.attempts != null && (
                <span
                  className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  style={{ background: 'var(--warn-tint)', color: 'var(--warn-ink)' }}
                >
                  {preview.misses}× salah dari {preview.attempts}× coba
                </span>
              )}
              {preview.origin === 'weak' && preview.box != null && (
                <span className="inline-flex items-center rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-ink-2">
                  Kotak ulasan {preview.box}
                </span>
              )}
              {preview.hintsUsed != null && (
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  style={
                    preview.hintsUsed > 0
                      ? { background: 'var(--star-tint)', color: 'var(--star-ink)' }
                      : { background: 'var(--surface-2)', color: 'var(--ink-2)' }
                  }
                >
                  <Lightbulb aria-hidden className="h-3.5 w-3.5" />
                  {preview.hintsUsed > 0 ? `${preview.hintsUsed} petunjuk` : 'Tanpa petunjuk'}
                </span>
              )}
              {preview.durationMs != null && preview.durationMs > 0 && (
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  style={
                    preview.durationMs >= slowThresholdMsForLevel(preview.level)
                      ? { background: 'var(--warn-tint)', color: 'var(--warn-ink)' }
                      : { background: 'var(--surface-2)', color: 'var(--ink-2)' }
                  }
                >
                  <Clock aria-hidden className="h-3.5 w-3.5" />
                  {durationLabel(preview.durationMs)}
                </span>
              )}
              {preview.timestamp && (
                <span className="text-xs text-ink-3">
                  {preview.origin === 'weak' ? 'Salah terakhir: ' : ''}
                  {formatDateTime(preview.timestamp)}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-4 rounded-card bg-surface-2/60 p-4 ring-line">
            <MathText as="p" className="m-0 text-base font-medium leading-relaxed text-ink" text={preview.prompt} />
            {preview.visual && (
              <div className="flex justify-center">
                <Visual visual={preview.visual} size="md" />
              </div>
            )}

            {preview.answer?.type === 'choice' && (() => {
              const ans = preview.answer
              return (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" aria-label="Pilihan jawaban">
                  {ans.options.map((opt, idx) => {
                    const isCorrect = idx === ans.correct
                    const childTryNums = choiceTriesByIndex.get(idx) ?? []
                    const isChosen = childTryNums.length > 0
                    const borderStyle = isCorrect
                      ? '2px solid var(--success)'
                      : isChosen
                        ? '2px solid var(--warn)'
                        : '1px solid var(--line)'
                    const bgStyle = isCorrect
                      ? 'var(--success-tint)'
                      : isChosen
                        ? 'var(--warn-tint)'
                        : 'var(--surface)'
                    return (
                      <div
                        key={idx}
                        className="flex flex-col gap-1.5 rounded-[12px] px-3.5 py-2.5 text-sm"
                        style={{ background: bgStyle, border: borderStyle }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <MathText className="font-medium text-ink" text={opt} />
                          {isCorrect && <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-success" />}
                        </div>
                        {(isCorrect || isChosen) && (
                          <div className="flex flex-wrap gap-1">
                            {isCorrect && (
                              <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold text-success-ink">
                                Kunci
                              </span>
                            )}
                            {isChosen && (
                              <span
                                className={`rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold ${isCorrect ? 'text-success-ink' : 'text-warn-ink'}`}
                              >
                                {tryBadgeLabel(childTryNums)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )
            })()}

            {preview.answer?.type === 'choice_visual' && (() => {
              const ans = preview.answer
              return (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2" aria-label="Pilihan gambar">
                  {ans.options.map((opt, idx) => {
                    const isCorrect = idx === ans.correct
                    const childTryNums = choiceTriesByIndex.get(idx) ?? []
                    const isChosen = childTryNums.length > 0
                    const borderStyle = isCorrect
                      ? '2px solid var(--success)'
                      : isChosen
                        ? '2px solid var(--warn)'
                        : '1px solid var(--line)'
                    const bgStyle = isCorrect
                      ? 'var(--success-tint)'
                      : isChosen
                        ? 'var(--warn-tint)'
                        : 'var(--surface)'
                    return (
                      <div
                        key={idx}
                        className="flex flex-col items-center gap-2 overflow-x-auto rounded-[12px] p-3"
                        style={{ background: bgStyle, border: borderStyle }}
                      >
                        <div className="flex w-full items-center justify-between gap-1 text-xs">
                          <span className="font-semibold text-ink-2">Pilihan {idx + 1}</span>
                          <div className="flex flex-wrap gap-1">
                            {isCorrect && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold text-success-ink">
                                <Check aria-hidden className="h-3 w-3" /> Kunci
                              </span>
                            )}
                            {isChosen && (
                              <span
                                className={`rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold ${isCorrect ? 'text-success-ink' : 'text-warn-ink'}`}
                              >
                                {tryBadgeLabel(childTryNums)}
                              </span>
                            )}
                          </div>
                        </div>
                        <Visual visual={opt} size="sm" framed={false} />
                      </div>
                    )
                  })}
                </div>
              )
            })()}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1 rounded-[12px] bg-surface-2 p-3.5">
              <span className="text-xs font-semibold text-ink-2">
                Jawaban anak
                {preview.origin === 'weak' ? ' (salah terakhir)' : ''}
              </span>
              {childAns ? (
                <div className="text-base font-semibold text-ink">
                  <MathText text={childAns} />
                </div>
              ) : (
                <span className="text-sm italic text-ink-3">Jawaban tidak tersimpan</span>
              )}
              {tries.length > 1 && (
                <span className="text-xs text-ink-3">{tries.length} percobaan berurutan</span>
              )}
            </div>

            <div className="flex flex-col gap-1 rounded-[12px] bg-success-tint/60 p-3.5">
              <span className="text-xs font-semibold text-success-ink">Kunci jawaban</span>
              {keyAns ? (
                <div className="text-base font-semibold text-ink">
                  <MathText text={keyAns} />
                </div>
              ) : (
                <span className="text-sm text-ink-3">—</span>
              )}
              {preview.answer?.type === 'text' && preview.answer.accept.length > 1 && (
                <span className="text-xs text-ink-2">
                  Juga diterima: {preview.answer.accept.slice(1).join(', ')}
                </span>
              )}
            </div>
          </div>

          {preview.explanation ? (
            <div className="flex flex-col gap-1.5 rounded-[12px] bg-sky-tint/50 p-4">
              <span className="text-xs font-bold uppercase tracking-wide text-ink-2">Pembahasan</span>
              <MathText as="p" className="m-0 text-sm leading-relaxed text-ink" text={preview.explanation} />
            </div>
          ) : (
            <p className="m-0 text-xs italic text-ink-3">Pembahasan tertulis belum tersedia untuk soal ini.</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <Button
              variant="ghost"
              size="sm"
              type="button"
              onClick={() =>
                onReport({
                  problemId: preview.problemId,
                  prompt: preview.prompt,
                  answer: preview.answer,
                  attemptId: preview.attemptId,
                  profileId,
                  childResponse: preview.response,
                })
              }
            >
              <Flag aria-hidden className="h-4 w-4" /> Laporkan soal
            </Button>
            <Button variant="primary" size="md" type="button" onClick={onClose} autoFocus>
              Tutup
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  )
}

function ReportedProblemsList({
  reports,
  loading,
  error,
  domains,
  onRetry,
  onDeleted,
  onLocked,
}: {
  reports: ProblemReport[] | undefined
  loading: boolean
  error: unknown
  domains: Domain[]
  onRetry: () => void
  onDeleted: () => void
  onLocked: () => void
}) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const handleDelete = async (id: number) => {
    setDeletingId(id)
    setDeleteError(null)
    try {
      await api.deleteParentReport(id)
      setConfirmDeleteId(null)
      onDeleted()
    } catch (e) {
      if (isParentLocked(e)) {
        onLocked()
        return
      }
      setDeleteError(errorMessage(e))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-6 ring-line" aria-labelledby="reported-problems">
      <div className="flex flex-col gap-0.5">
        <h2 id="reported-problems" className="m-0 text-lg font-bold text-ink">
          Soal dilaporkan
        </h2>
        <p className="m-0 text-[13px] text-ink-2">Daftar soal yang ditandai untuk diperiksa ulang</p>
      </div>
      {deleteError && (
        <p role="alert" className="m-0 rounded-card bg-warn-tint px-3.5 py-2.5 text-sm text-warn-ink">
          {deleteError}
        </p>
      )}
      {loading && !reports ? (
        <SkeletonBlock className="h-[88px]" />
      ) : error ? (
        <ErrorState full={false} message={errorMessage(error)} onRetry={onRetry} />
      ) : !reports || reports.length === 0 ? (
        <p className="m-0 text-sm text-ink-2">Belum ada soal yang dilaporkan.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {reports.map((rep) => {
            const sw = domainSwatch(domains, rep.domain)
            const dt = domains.find((d) => d.id === rep.domain)?.title ?? rep.domain
            const childAns = rep.answer ? formatAttemptResponse(rep.attempt_response, rep.answer) : null
            const keyAns = rep.answer ? answerKeyLabel(rep.answer) : null
            const labelText = rep.prompt ?? rep.problem_id
            const confirming = confirmDeleteId === rep.id
            const busyRow = deletingId === rep.id
            return (
              <li key={rep.id} className="flex items-start gap-3 border-b border-line py-3 last:border-b-0">
                <span aria-hidden className="w-[3px] self-stretch rounded-full" style={{ background: sw.main }} />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <MathText className="text-[15px] font-medium text-ink" text={labelText} />
                  <span className="text-xs text-ink-3">
                    {[rep.profile_name, dt, rep.level ? `L${rep.level}` : null, rep.lesson_title, formatDateTime(rep.created_at)]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  {(childAns || keyAns) && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-2">
                      {childAns && (
                        <span>
                          Jawaban anak: <strong className="font-semibold text-ink"><MathText text={childAns} /></strong>
                        </span>
                      )}
                      {childAns && keyAns && <span aria-hidden className="text-ink-3">·</span>}
                      {keyAns && (
                        <span>
                          Kunci: <strong className="font-semibold text-ink"><MathText text={keyAns} /></strong>
                        </span>
                      )}
                    </div>
                  )}
                  {rep.note && (
                    <p className="m-0 rounded-[8px] bg-surface-2 px-3 py-2 text-sm text-ink-2">{rep.note}</p>
                  )}
                </div>
                {confirming ? (
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                    <Button
                      variant="warn"
                      size="sm"
                      disabled={busyRow}
                      onClick={() => void handleDelete(rep.id)}
                      aria-label={`Konfirmasi hapus laporan: ${promptSnippet(labelText)}`}
                    >
                      {busyRow ? 'Menghapus…' : 'Ya, hapus'}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busyRow}
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      Batal
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={deletingId !== null}
                    onClick={() => setConfirmDeleteId(rep.id)}
                    className="shrink-0 text-warn-ink max-sm:px-2.5"
                    aria-label={`Hapus laporan: ${promptSnippet(labelText)}`}
                  >
                    <Trash2 aria-hidden className="h-4 w-4" />
                    <span className="hidden sm:inline">Hapus</span>
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function ReportProblemDialog({
  draft,
  onClose,
  onSubmitted,
  onLocked,
}: {
  draft: ReportDraft | null
  onClose: () => void
  onSubmitted: () => void
  onLocked: () => void
}) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setNote('')
    setError(null)
    setBusy(false)
  }, [draft])

  const childAns = draft?.answer ? formatAttemptResponse(draft.childResponse, draft.answer) : null
  const keyAns = draft?.answer ? answerKeyLabel(draft.answer) : null

  const submit = async () => {
    if (!draft) return
    setBusy(true)
    setError(null)
    try {
      await api.createParentReport({
        problem_id: draft.problemId,
        profile_id: draft.profileId,
        attempt_id: draft.attemptId ?? undefined,
        note: note.trim() || undefined,
      })
      onSubmitted()
    } catch (e) {
      if (isParentLocked(e)) {
        onLocked()
        return
      }
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={draft !== null}
      onClose={() => {
        if (!busy) onClose()
      }}
      title="Laporkan soal"
    >
      {draft && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 rounded-[10px] bg-surface-2 p-3.5 text-sm">
            <MathText className="font-medium text-ink" text={draft.prompt} />
            {(childAns || keyAns) && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-2">
                {childAns && (
                  <span>
                    Jawaban anak: <strong className="font-semibold text-ink"><MathText text={childAns} /></strong>
                  </span>
                )}
                {childAns && keyAns && <span aria-hidden className="text-ink-3">·</span>}
                {keyAns && (
                  <span>
                    Kunci: <strong className="font-semibold text-ink"><MathText text={keyAns} /></strong>
                  </span>
                )}
              </div>
            )}
          </div>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
            <span>Catatan (opsional)</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Misal: kunci jawaban salah, kalimat membingungkan..."
              className="w-full resize-y rounded-[10px] border border-line bg-surface px-3.5 py-2.5 font-body text-sm text-ink placeholder:text-ink-3 focus:border-ink focus:outline-none"
            />
            <span className="self-end text-xs font-normal text-ink-3">{note.length}/500</span>
          </label>
          {error && (
            <p role="alert" className="m-0 rounded-card bg-warn-tint px-3.5 py-2.5 text-sm text-warn-ink">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="secondary" size="md" type="button" onClick={onClose} disabled={busy}>
              Batal
            </Button>
            <Button variant="primary" size="md" type="button" onClick={() => void submit()} disabled={busy}>
              <Flag aria-hidden className="h-4 w-4" /> {busy ? 'Mengirim…' : 'Kirim laporan'}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  )
}

function ActivityBars({ report }: { report: Report }) {
  const days = report.recent_days
  const useMinutes = days.some((d) => d.duration_ms > 0)
  const val = (d: (typeof days)[number]) => (useMinutes ? d.duration_ms / 60000 : d.attempts)
  const max = Math.max(1, ...days.map(val))
  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-6 ring-line" aria-labelledby="activity">
      <h2 id="activity" className="m-0 text-lg font-bold text-ink">
        Aktivitas 14 hari
      </h2>
      <div className="flex h-[150px] items-end gap-1.5" role="list" aria-label={useMinutes ? 'Menit belajar per hari' : 'Soal per hari'}>
        {days.map((d) => {
          const v = val(d)
          const h = v > 0 ? Math.max(8, (v / max) * 140) : 4
          const label = `${dayMonth(d.day)}: ${useMinutes ? minutesLabel(d.duration_ms) : `${d.attempts} soal`}`
          return (
            <div key={d.day} role="listitem" aria-label={label} title={label} className="flex flex-1 flex-col items-center justify-end gap-1">
              <span className="w-full rounded-[4px]" style={{ height: h, background: v > 0 ? 'var(--sky)' : 'var(--surface-2)' }} />
            </div>
          )
        })}
      </div>
      <div className="flex gap-1.5" aria-hidden>
        {days.map((d) => (
          <span key={d.day} className="flex-1 text-center text-[10px] text-ink-3">
            {shortDay(d.day).slice(0, 1)}
          </span>
        ))}
      </div>
      <p className="m-0 text-xs text-ink-3">{useMinutes ? 'Menit belajar per hari' : 'Jumlah soal per hari'}</p>
    </section>
  )
}

// ------------------------------------------------------------------ manage profiles

function ManageProfiles({ profiles, reload, onLocked }: { profiles: Profile[]; reload: () => void; onLocked: () => void }) {
  const [editing, setEditing] = useState<Profile | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Profile | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handle = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
      setEditing(null)
      setDeleting(null)
      reload()
    } catch (e) {
      if (isParentLocked(e)) onLocked()
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex max-w-[760px] flex-col gap-4" aria-label="Kelola profil">
      {profiles.length === 0 && <p className="m-0 text-ink-2">Belum ada profil.</p>}
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {profiles.map((p) => (
          <li key={p.id} className="flex items-center gap-4 rounded-card bg-surface p-4 ring-line">
            <Avatar emoji={p.avatar} size={52} />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-base font-semibold text-ink">{p.name}</span>
              <span className="text-sm text-ink-2">Kelas {p.grade}</span>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setEditing(p)} aria-label={`Ubah ${p.name}`}>
              <Pencil aria-hidden className="h-4 w-4" /> Ubah
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setDeleting(p)} aria-label={`Hapus ${p.name}`} className="text-warn-ink">
              <Trash2 aria-hidden className="h-4 w-4" /> Hapus
            </Button>
          </li>
        ))}
      </ul>
      <div>
        <Button size="md" onClick={() => setEditing('new')}>
          <Plus aria-hidden className="h-5 w-5" /> Tambah profil
        </Button>
      </div>
      {error && !editing && (
        <p role="alert" className="m-0 rounded-card bg-warn-tint px-4 py-3 text-warn-ink">
          {error}
        </p>
      )}

      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Profil baru' : 'Ubah profil'}>
        {editing && (
          <ProfileForm
            initial={editing === 'new' ? undefined : editing}
            submitLabel={editing === 'new' ? 'Buat profil' : 'Simpan'}
            busy={busy}
            error={error}
            onCancel={() => setEditing(null)}
            onSubmit={(input) => handle(() => (editing === 'new' ? api.createProfile(input) : api.updateProfile(editing.id, input)))}
          />
        )}
      </Dialog>
      <ConfirmDialog
        open={deleting !== null}
        title={`Hapus profil ${deleting?.name ?? ''}?`}
        message="Semua kemajuan, bintang, dan riwayat jawaban profil ini akan terhapus dan tidak bisa dikembalikan."
        confirmLabel={busy ? 'Menghapus…' : 'Ya, hapus'}
        tone="warn"
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && handle(() => api.deleteProfile(deleting.id))}
      />
    </section>
  )
}

// ------------------------------------------------------------------ settings

function Settings({ pinSet }: { pinSet: boolean }) {
  const [changing, setChanging] = useState<'closed' | 'current' | 'new'>('closed')
  const [currentPin, setCurrentPin] = useState('')
  const [done, setDone] = useState(false)

  return (
    <section className="flex max-w-[760px] flex-col gap-4" aria-label="Pengaturan">
      {pinSet && (
      <div className="flex items-center gap-4 rounded-card bg-surface p-5 ring-line">
        <KeyRound aria-hidden className="h-6 w-6 shrink-0 text-ink-2" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-base font-semibold text-ink">PIN orang tua</span>
          <span className="text-sm text-ink-2">{done ? 'PIN berhasil diganti.' : 'Ganti PIN 4 angka untuk area ini.'}</span>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setChanging('current')}>
          Ganti PIN
        </Button>
      </div>
      )}
      <Dialog open={changing !== 'closed'} onClose={() => setChanging('closed')} title="Ganti PIN">
        {changing === 'current' ? (
          <PinPad
            label="Masukkan PIN lama"
            onComplete={(pin) => {
              setCurrentPin(pin)
              setChanging('new')
            }}
          />
        ) : changing === 'new' ? (
          <SetPin
            currentPin={currentPin}
            onDone={() => {
              setChanging('closed')
              setDone(true)
            }}
          />
        ) : null}
      </Dialog>
      <p className="m-0 text-xs text-ink-3">Kunci area orang tua setelah selesai supaya anak tidak bisa mengubah profil.</p>
    </section>
  )
}

function openPrint(path: string) {
  window.open(path, '_blank', 'noopener')
}

function WorksheetPicker() {
  const list = useAsync(() => api.parentChallenges(), [])
  const levels = [...new Set((list.data ?? []).map((c) => c.level))].sort((a, b) => a - b)
  const [level, setLevel] = useState<number | null>(null)
  const lvl = level ?? levels[0] ?? null
  const options = (list.data ?? []).filter((c) => c.level === lvl)
  const [picked, setPicked] = useState<string>('')
  const selected = options.find((c) => c.id === picked) ?? options[0]

  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-6 ring-line" aria-labelledby="worksheets">
      <div className="flex flex-col gap-0.5">
        <h2 id="worksheets" className="m-0 text-lg font-bold text-ink">
          Lembar kerja
        </h2>
        <p className="m-0 text-[13px] text-ink-2">Cetak Tantangan untuk latihan di kertas. Kunci jawaban ada di halaman terakhir.</p>
      </div>
      {list.loading ? (
        <p className="m-0 text-ink-2">Memuat tantangan…</p>
      ) : list.error || !list.data ? (
        <div className="flex items-center gap-3">
          <p className="m-0 text-ink-2">{errorMessage(list.error)}</p>
          <Button variant="secondary" size="md" onClick={list.reload}>
            Coba lagi
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
            Level
            <select
              className="h-11 rounded-[10px] bg-surface px-3 ring-line"
              value={lvl ?? ''}
              onChange={(e) => {
                setLevel(Number(e.target.value))
                setPicked('')
              }}
            >
              {levels.map((l) => (
                <option key={l} value={l}>
                  Level {l}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-[240px] flex-1 flex-col gap-1 text-sm font-semibold text-ink">
            Tantangan
            <select className="h-11 rounded-[10px] bg-surface px-3 ring-line" value={selected?.id ?? ''} onChange={(e) => setPicked(e.target.value)}>
              {options.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.unit_title} · {c.title} ({c.problem_count} soal)
                </option>
              ))}
            </select>
          </label>
          <Button variant="primary" size="md" disabled={!selected} onClick={() => selected && openPrint(printPaths.challenge(selected.id))}>
            Cetak
          </Button>
        </div>
      )}
    </section>
  )
}
