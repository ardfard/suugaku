import type { Answer, Visual as V } from '../../types'
import { MathText } from '../MathText'
import { Visual } from '../Visual'
import { answerKeyText, optionLetter } from './answerKey'

export interface WorksheetProblem {
  id: string
  prompt: string
  visual: V | null
  answer: Answer
  explanation: string | null
  points?: number
}

const dateFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })

export const formatPrintDate = (d: Date): string => dateFmt.format(d)

function AnswerArea({ answer }: { answer: Answer }) {
  switch (answer.type) {
    case 'choice': {
      const short = answer.options.every((o) => o.length <= 12)
      return (
        <ol className={`ws-options m-0 list-none gap-x-6 gap-y-1 p-0 ${short ? 'flex flex-wrap' : 'grid grid-cols-2'}`}>
          {answer.options.map((o, i) => (
            <li key={i} className="flex items-baseline gap-1.5">
              <span aria-hidden>○</span>
              <b>{optionLetter(i)}.</b>
              <MathText text={o} />
            </li>
          ))}
        </ol>
      )
    }
    case 'choice_visual':
      return (
        <ol className="ws-options m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3">
          {answer.options.map((v, i) => (
            <li key={i} className="flex items-start gap-1.5">
              <b>{optionLetter(i)}.</b>
              <Visual visual={v} size="sm" framed={false} />
            </li>
          ))}
        </ol>
      )
    case 'fraction':
      return (
        <div className="flex items-center gap-2">
          <span>Jawaban:</span>
          <span className="ws-fraction inline-flex flex-col items-center">
            <span className="block h-7 w-10 border border-black" />
            <span className="my-1 block h-0 w-12 border-t-2 border-black" />
            <span className="block h-7 w-10 border border-black" />
          </span>
        </div>
      )
    case 'number':
      return (
        <p className="m-0">
          Jawaban: <span className="inline-block w-32 border-b border-black" /> {answer.unit ?? ''}
        </p>
      )
    case 'text':
      return (
        <p className="m-0">
          Jawaban: <span className="inline-block w-56 border-b border-black" />
        </p>
      )
  }
}

/** Paper worksheet: problems, then an answer key starting on a new page. Never prints hints. */
export function Worksheet({
  title,
  subtitle,
  childName,
  problems,
  workSpace = 'sm',
  printedOn = new Date(),
}: {
  title: string
  subtitle?: string
  childName?: string
  problems: WorksheetProblem[]
  workSpace?: 'sm' | 'lg'
  printedOn?: Date
}) {
  const space = workSpace === 'lg' ? 'h-[35mm]' : 'h-[15mm]'
  return (
    <article className="worksheet mx-auto max-w-[180mm] bg-white text-[12.5pt] leading-snug text-black">
      <header className="mb-4 border-b-2 border-black pb-3">
        <h1 className="m-0 text-[18pt] font-bold">{title}</h1>
        {subtitle && <p className="m-0 mt-1">{subtitle}</p>}
        <p className="m-0 mt-3 flex gap-8">
          <span>
            Nama: {childName ? <b>{childName}</b> : <span className="inline-block w-48 border-b border-black" />}
          </span>
          <span>
            Tanggal: <span className="inline-block w-36 border-b border-black" />
          </span>
        </p>
      </header>

      <ol className="m-0 list-none p-0">
        {problems.map((p, i) => (
          <li key={p.id} className="ws-problem mb-5">
            <p className="m-0 mb-2">
              <b>{i + 1}.</b> <MathText text={p.prompt} />
              {p.points != null && <span className="ml-1">({p.points} poin)</span>}
            </p>
            {p.visual && (
              <div className="ws-visual mb-2 max-h-[80mm] overflow-hidden">
                <Visual visual={p.visual} size={p.visual.kind === 'svg' ? 'md' : 'sm'} framed={false} />
              </div>
            )}
            <AnswerArea answer={p.answer} />
            <div className={space} aria-hidden />
          </li>
        ))}
      </ol>

      <section className="ws-key mt-8">
        <h2 className="m-0 mb-3 border-b-2 border-black pb-2 text-[15pt] font-bold">Kunci Jawaban</h2>
        <ol className="m-0 list-none p-0">
          {problems.map((p, i) => (
            <li key={p.id} className="ws-problem mb-3">
              <p className="m-0">
                <b>{i + 1}.</b> <MathText as="b" text={answerKeyText(p.answer)} />
              </p>
              {p.explanation && <MathText as="p" className="m-0 mt-0.5" text={p.explanation} />}
            </li>
          ))}
        </ol>
      </section>

      <footer className="no-print mt-6 text-[10pt] text-ink-3">suugaku · dicetak {formatPrintDate(printedOn)}</footer>
    </article>
  )
}
