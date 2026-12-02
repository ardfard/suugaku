// Dev-only gallery (route /dev, not included in production builds):
// every visual kind plus sample problems for each answer type. Use
// ?mode=player&level=1 for SD Awal, level=4 for SD Akhir.
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import type { Problem, Visual as V } from '../types'
import { sfx } from '../lib/sound'
import { ConfettiBurst, SoundToggle } from '../components/Effects'
import { Visual } from '../components/Visual'
import { Button, ThemeScope } from '../components/ui'
import { ProblemSession } from '../components/problem/ProblemSession'
import type { Domain } from '../types'

const VISUALS: V[] = [
  { kind: 'emoji_row', items: ['🍎', '🍌', '🍎', '🍌', '❓'] },
  { kind: 'emoji_grid', rows: [['⭐', '⭐', '⭐'], ['🌙', '🌙', '']] },
  { kind: 'dots', groups: [2, 3, 5, 7] },
  { kind: 'ten_frame', filled: 13, total: 20 },
  { kind: 'number_line', from: 0, to: 10, marks: [3, 7], jumps: [[3, 5], [5, 7]] },
  { kind: 'base_ten', hundreds: 1, tens: 3, ones: 4 },
  { kind: 'balance', left: ['🍎', '🍎'], right: ['🍌'], tilt: 'left' },
  { kind: 'clock', hour: 3, minute: 30 },
  { kind: 'coins', items: [500, 200, 100, 1000, 2000, 5000] },
  { kind: 'table', header: ['Hari', 'Kue'], rows: [['Senin', '3'], ['Selasa', '$\\frac{1}{2}$']] },
  { kind: 'svg', svg: '<svg viewBox="0 0 200 160" fill="none" stroke="currentColor" stroke-width="3" onload="alert(1)"><script>alert(2)</script><polygon points="100,10 10,150 190,150"/></svg>' },
]

const DOMAINS: Domain[] = [{ id: 'bilangan', title: 'Bilangan', color: 'sky', icon: '🔢', description: '' }]

const SAMPLES: Problem[] = [
  { id: 'dev-n', prompt: 'Lampu A berkedip setiap 6 detik dan lampu B setiap 8 detik. Keduanya berkedip bersama pada detik ke-0. Pada detik ke berapa mereka berkedip bersama lagi untuk pertama kali?', answer: { type: 'number', value: 24 }, hints: ['Tulis kelipatan 6 dan kelipatan 8. Cari bilangan yang ada di kedua daftar.', 'Kelipatan 6: 6, 12, 18, 24, ...', 'KPK(6, 8) = ?'], explanation: 'KPK(6, 8) = 24, jadi detik ke-24.', difficulty: 2, source: 'Terinspirasi OSN SD' },
  { id: 'dev-f', prompt: 'Sederhanakan $\\frac{6}{8}$.', answer: { type: 'fraction', numerator: 3, denominator: 4 }, hints: ['Bagi dengan FPB.'], explanation: '$\\frac{6}{8} = \\frac{3}{4}$.', difficulty: 1 },
  { id: 'dev-t', prompt: 'Bangun dengan tiga sisi disebut ...', answer: { type: 'text', accept: ['segitiga'] }, hints: ['Tiga = tri.'], explanation: 'Segitiga.', difficulty: 1 },
  { id: 'dev-c5', prompt: 'Berapa banyak bilangan prima kurang dari 20?', answer: { type: 'choice', options: ['6', '7', '8', '9', '10'], correct: 2 }, hints: ['2, 3, 5, 7, ...'], explanation: '2, 3, 5, 7, 11, 13, 17, 19.', difficulty: 3, points: 5 },
  { id: 'dev-cv', prompt: 'Mana yang berikutnya? 🔴🔵🔴🔵🔴 ...', answer: { type: 'choice_visual', options: [{ kind: 'emoji_row', items: ['🔴'] }, { kind: 'emoji_row', items: ['🔵'] }], correct: 1 }, hints: ['Lihat warnanya bergantian.'], explanation: 'Setelah 🔴 datang 🔵.', difficulty: 1 },
]

export default function DevGallery() {
  const [params] = useSearchParams()
  const level = Number(params.get('level') ?? 4)
  const [mode, setMode] = useState<'visuals' | 'player'>(params.get('mode') === 'player' ? 'player' : 'visuals')
  const [confettiKey, setConfettiKey] = useState(0)
  if (mode === 'player')
    return (
      <ProblemSession
        problems={SAMPLES.map((p) => ({ problem: p, level, domain: 'bilangan', tags: ['Gaya OSN SD'], points: p.points }))}
        source="practice"
        domains={DOMAINS}
        onExit={() => setMode('visuals')}
        onFinish={() => setMode('visuals')}
      />
    )
  return (
    <ThemeScope stage="sd-awal">
      {confettiKey > 0 && <ConfettiBurst key={confettiKey} intensity="big" />}
      <main className="flex flex-col gap-6 p-8">
        <div className="flex flex-wrap items-center gap-3 rounded-card bg-surface p-4 ring-line">
          <SoundToggle />
          <Button size="sm" onClick={() => setMode('player')}>Player</Button>
          <Button size="sm" variant="secondary" onClick={() => sfx.tap(3)}>Tap</Button>
          <Button size="sm" variant="secondary" onClick={() => sfx.select()}>Select</Button>
          <Button size="sm" variant="secondary" onClick={() => sfx.hint()}>Hint</Button>
          <Button size="sm" variant="success" onClick={() => sfx.correct(0)}>Correct</Button>
          <Button size="sm" variant="success" onClick={() => sfx.correct(4)}>Streak</Button>
          <Button size="sm" variant="warn" onClick={() => sfx.retry()}>Retry</Button>
          <Button size="sm" variant="secondary" onClick={() => sfx.reveal()}>Reveal</Button>
          <Button
            size="sm"
            variant="star"
            onClick={() => {
              setConfettiKey((k) => k + 1)
              sfx.fanfare(3)
            }}
          >
            Fanfare + Confetti
          </Button>
        </div>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {VISUALS.map((v) => (
            <div key={v.kind} className="flex flex-col gap-2">
              <code>{v.kind}</code>
              <Visual visual={v} interactive />
            </div>
          ))}
        </div>
      </main>
    </ThemeScope>
  )
}
