import { correctAnswerText } from '../../lib/answer'
import type { Answer } from '../../types'

export function optionLetter(i: number): string {
  return String.fromCharCode(65 + i)
}

/** One-line answer for the printed key (may contain $…$ math: render with MathText). */
export function answerKeyText(answer: Answer): string {
  if (answer.type === 'choice_visual') return optionLetter(answer.correct)
  const text = correctAnswerText(answer) ?? ''
  return answer.type === 'choice' ? `${optionLetter(answer.correct)}. ${text}` : text
}
