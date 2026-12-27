// Content and API types. Content shapes follow docs/DESIGN.md §5,
// response shapes follow §6 (and src/routes.rs).

export type Stage = 'sd-awal' | 'sd-akhir'
export type DomainColor = 'coral' | 'amber' | 'lime' | 'teal' | 'sky' | 'violet' | 'pink'

export interface Domain {
  id: string
  title: string
  color: DomainColor
  icon: string
  description: string
}

// ---- Visuals ----
export type Visual =
  | { kind: 'emoji_row'; items: string[] }
  | { kind: 'emoji_grid'; rows: string[][] }
  | { kind: 'dots'; groups: number[] }
  | { kind: 'ten_frame'; filled: number; total: number }
  | { kind: 'number_line'; from: number; to: number; marks?: number[]; jumps?: [number, number][] }
  | { kind: 'base_ten'; hundreds?: number; tens: number; ones: number }
  | { kind: 'balance'; left: string[]; right: string[]; tilt: 'left' | 'right' | 'even' }
  | { kind: 'clock'; hour: number; minute: number }
  | { kind: 'coins'; items: number[] }
  | { kind: 'table'; header: string[]; rows: string[][] }
  | { kind: 'svg'; svg: string }

// ---- Answers ----
export type Answer =
  | { type: 'choice'; options: string[]; correct: number }
  | { type: 'choice_visual'; options: Visual[]; correct: number }
  | { type: 'number'; value: number; unit?: string }
  | { type: 'fraction'; numerator: number; denominator: number }
  | { type: 'text'; accept: string[] }

export interface Problem {
  id: string
  prompt: string
  visual?: Visual | null
  answer: Answer
  hints: string[]
  explanation?: string | null
  difficulty: number
  source?: string | null
  skill?: string | null
  /** Challenge problems only. */
  points?: number
}

export type Step =
  | { type: 'explain'; text: string; visual?: Visual | null }
  | { type: 'example'; problem: string; visual?: Visual | null; solution: string[] }
  | { type: 'check'; problem: Problem }

// ---- API ----
export interface Profile {
  id: string
  name: string
  avatar: string
  grade: number
}

export interface LessonRef {
  id: string
  title: string
  unit_id: string
  unit_title?: string | null
  domain?: string | null
  level: number
  stage: Stage
  stars: number
  completed: boolean
}

export interface Me {
  profile: Profile
  stage: Stage
  streak: number
  active_today?: boolean
  stars_total: number
  due_reviews: number
  stickers_earned?: number
  stickers_total?: number
  last_lesson?: LessonRef | null
}

export type StickerCategory = 'effort' | 'mastery'

export interface StickerItem {
  id: string
  title: string
  description: string
  emoji: string
  category: StickerCategory
  earned: boolean
  progress: number
  target: number
}

export interface StickerAlbum {
  stickers: StickerItem[]
  earned_count: number
  total_count: number
}

export interface UnitSummary {
  id: string
  domain: string
  level: number
  stage: Stage
  title: string
  description: string
  competitions: string[]
  lesson_count: number
  challenge_count: number
  lessons_completed?: number
  mastery: number
  stars: number
  max_stars?: number
}

export interface Curriculum {
  domains: Domain[]
  units: UnitSummary[]
}

export interface UnitLesson {
  id: string
  title: string
  summary: string
  skills?: string[]
  step_count: number
  practice_count: number
  stars: number
  completed: boolean
  best_correct?: number | null
  total?: number | null
}

export interface UnitChallenge {
  id: string
  title: string
  level: number
  time_limit_minutes?: number | null
  problem_count: number
  max_score: number
  stars: number
  completed: boolean
  best_score?: number | null
}

/** GET /api/parent/challenges item (content only, no progress). */
export interface ParentChallengeSummary {
  id: string
  title: string
  level: number
  stage: Stage
  domain: string
  domain_title?: string | null
  unit_id: string
  unit_title: string
  problem_count: number
  max_score: number
}

/** GET /api/parent/challenges/{id}: challenge content with answers, for printing. */
export interface ParentChallenge {
  id: string
  unit: string
  level: number
  title: string
  stage: Stage
  domain?: string | null
  domain_title?: string | null
  unit_title?: string | null
  max_score: number
  problems: Problem[]
}

export interface UnitDetail {
  id: string
  domain: string
  domain_title?: string | null
  color?: DomainColor | null
  level: number
  stage: Stage
  title: string
  description: string
  competitions: string[]
  mastery: number
  stars: number
  max_stars?: number
  lessons_completed?: number
  lessons: UnitLesson[]
  challenges: UnitChallenge[]
}

export interface Lesson {
  id: string
  unit: string
  title: string
  summary: string
  skills: string[]
  discussion_prompt?: string | null
  steps: Step[]
  practice: Problem[]
  level: number
  stage: Stage
  domain?: string | null
  unit_title?: string | null
  stars?: number
  completed?: boolean
}

export interface Challenge {
  id: string
  unit: string
  level: number
  title: string
  time_limit_minutes?: number | null
  problems: Problem[]
  stage: Stage
  domain?: string | null
  unit_title?: string | null
  max_score?: number
  stars?: number
  completed?: boolean
  best_score?: number | null
}

export interface DailyProblem extends Problem {
  lesson_id?: string | null
  challenge_id?: string | null
  unit_id?: string | null
  domain?: string | null
  level: number
  stage?: Stage
  reason?: 'review' | 'new' | 'refresh'
  box?: number | null
  review_problem_id?: string | null
}

export interface Daily {
  size?: number
  review_count?: number
  new_count?: number
  refresh_count?: number
  problems: DailyProblem[]
}

export interface SimulasiSectionSummary {
  title: string
  points: number
  problem_count: number
}

export interface SimulasiSummary {
  id: string
  title: string
  description: string
  levels: number[]
  stage: Stage
  time_limit_minutes?: number | null
  problem_count: number
  max_points: number
  sections: SimulasiSectionSummary[]
  stars: number
  completed: boolean
  best_score?: number | null
  best_total?: number | null
  completed_at?: string | null
}

export interface SimulasiProblem extends Problem {
  points: number
  lesson_id?: string | null
  challenge_id?: string | null
  unit_id?: string | null
  domain?: string | null
  level: number
  stage?: Stage
}

export interface SimulasiSection {
  title: string
  points: number
  problems: SimulasiProblem[]
}

export interface SimulasiDetail {
  id: string
  title: string
  description: string
  levels: number[]
  stage: Stage
  time_limit_minutes?: number | null
  problem_count: number
  max_points: number
  stars: number
  completed: boolean
  best_score?: number | null
  best_total?: number | null
  completed_at?: string | null
  sections: SimulasiSection[]
}

export type AttemptSource = 'lesson' | 'practice' | 'daily' | 'challenge' | 'simulasi'
export type AttemptResult = 'correct' | 'incorrect'

export type StoredResponse =
  | { type: 'choice'; index: number }
  | { type: 'number'; value: string }
  | { type: 'fraction'; numerator: string; denominator: string }
  | { type: 'text'; value: string }

export interface AttemptResponse {
  tries: StoredResponse[]
}

export interface AttemptBody {
  problem_id: string
  lesson_id?: string | null
  unit_id?: string | null
  source: AttemptSource
  result: AttemptResult
  first_try: boolean
  hints_used: number
  duration_ms: number
  response?: AttemptResponse | null
  review_problem_id?: string | null
}

export interface CompleteResult {
  stars: number
  best_stars?: number
  previous_stars?: number | null
  new_best?: boolean
}

export interface ParentStatus {
  pin_set: boolean
  unlocked: boolean
}

export interface SkillCell {
  domain: string
  level: number
  stage?: Stage
  mastery: number
  attempts: number
  correct?: number
  accuracy?: number | null
  lesson_count?: number
  lessons_completed?: number
  unit_ids?: string[]
}

export interface WeakProblem {
  problem_id: string
  prompt: string
  visual?: Visual | null
  answer?: Answer
  explanation?: string | null
  lesson_id?: string | null
  lesson_title?: string | null
  challenge_id?: string | null
  unit_id?: string | null
  domain?: string | null
  level?: number | null
  attempts: number
  misses: number
  last_attempt_at?: string
  last_attempt_id?: number | null
  last_response?: AttemptResponse | null
  last_source?: AttemptSource | null
  last_result?: AttemptResult | 'self_full' | 'self_partial' | 'self_none' | null
  last_first_try?: boolean | null
  last_hints_used?: number | null
  last_duration_ms?: number | null
  last_miss_at?: string | null
  box?: number | null
}

export interface RecentAttempt {
  id: number
  problem_id: string
  prompt: string
  visual?: Visual | null
  answer: Answer
  explanation?: string | null
  lesson_id?: string | null
  lesson_title?: string | null
  challenge_id?: string | null
  unit_id?: string | null
  domain?: string | null
  level?: number | null
  source: AttemptSource
  result: AttemptResult | 'self_full' | 'self_partial' | 'self_none'
  first_try: boolean
  hints_used: number
  duration_ms: number
  response?: AttemptResponse | null
  created_at: string
}

export interface LessonSignal {
  lesson_id: string
  title: string
  unit_id: string
  unit_title?: string | null
  domain?: string | null
  level?: number | null
  attempts: number
  hint_attempts: number
  total_hints: number
  avg_hints: number
  timed_attempts: number
  median_duration_ms?: number | null
  avg_duration_ms?: number | null
  hint_heavy: boolean
  slow: boolean
  completed: boolean
  stars: number
  discussion_prompt?: string | null
  last_attempt_at: string
}

export interface ProblemReport {
  id: number
  profile_id?: string | null
  profile_name?: string | null
  problem_id: string
  attempt_id?: number | null
  attempt_response?: AttemptResponse | null
  note: string
  created_at: string
  resolved_at?: string | null
  prompt?: string | null
  answer?: Answer | null
  domain?: string | null
  level?: number | null
  lesson_id?: string | null
  lesson_title?: string | null
}

export interface RecentDay {
  day: string
  active: boolean
  attempts: number
  correct: number
  duration_ms: number
}

export interface ReportLesson {
  lesson_id: string
  title: string
  unit_id: string
  unit_title?: string | null
  domain?: string | null
  level?: number | null
  stars: number
  best_correct: number
  total: number
  completed_at: string
}

export interface ReportSimulasi {
  id: string
  title: string
  levels: number[]
  stars: number
  best_score: number
  max_score: number
  completed_at: string
}

export interface Report {
  profile: Profile
  stage?: Stage
  streak?: number
  stars_total?: number
  skill_map: SkillCell[]
  weak_problems: WeakProblem[]
  recent_attempts: RecentAttempt[]
  lesson_signals?: LessonSignal[]
  recent_days: RecentDay[]
  lessons: ReportLesson[]
  challenges?: unknown[]
  simulasi?: ReportSimulasi[]
}

// ---- Account (DESIGN.md §6b) ----
export interface User {
  id: string
  email: string
}

export interface AuthMe {
  user: User
  registration_open: boolean
}

export interface AuthConfig {
  registration_open: boolean
}
