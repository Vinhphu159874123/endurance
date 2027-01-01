import { band, correct, flatten, type Attempt, type PracticeTest, type QuestionType, type Skill } from './model'

export type Score = ReturnType<typeof insightRows>[number]

export function insightRows(attempts: Attempt[], tests: PracticeTest[]) {
  const first = new Set<string>()
  return attempts.filter(a => a.submitted).sort((a, b) => a.submitted! - b.submitted!).flatMap(attempt => {
    const test = tests.find(t => t.id === attempt.testId)
    if (!test) return []
    const rows = flatten(test, attempt.questionIds).map(row => ({
      ...row,
      right: correct(row.q, row.group, attempt.answers[row.q.id]),
      assisted: attempt.assisted[row.q.id] ?? 0,
      seconds: attempt.seconds[row.q.id] ?? 0,
      confidence: attempt.confidence[row.q.id] ?? '',
      errors: attempt.reviews[row.q.id]?.errors ?? [],
    }))
    const raw = rows.filter(row => row.right).length
    const unseen = rows.every(row => !first.has(`${test.id}/${row.q.id}`))
    rows.forEach(row => first.add(`${test.id}/${row.q.id}`))
    const estimated = test.full && rows.length === 40 && attempt.mode === 'Exam' ? band(raw, test.skill, test.track) : null
    return [{ test, attempt, rows, raw, estimated, unseen }]
  })
}

export function weaknesses(scores: Score[], skill: Skill) {
  const counts = new Map<QuestionType, { right: number; total: number; seconds: number }>()
  for (const score of scores.filter(s => s.test.skill === skill)) {
    for (const row of score.rows) {
      const tally = counts.get(row.group.type) ?? { right: 0, total: 0, seconds: 0 }
      tally.total += 1
      tally.right += Number(row.right && !row.assisted)
      tally.seconds += row.seconds
      counts.set(row.group.type, tally)
    }
  }
  return [...counts.entries()].map(([name, counts]) => ({ name, ...counts, accuracy: counts.right / counts.total * 100 }))
    .sort((a, b) => b.accuracy - a.accuracy)
}

export const nextTips: Partial<Record<QuestionType, string>> = {
  'Matching Headings': 'Summarise each paragraph in one sentence before looking at the heading choices.',
  'Matching Information': 'Underline the distinguishing detail in each question, then scan for its paraphrase.',
  'True / False / Not Given': 'Find evidence that confirms or contradicts each statement. If the evidence is absent, choose Not Given.',
  'Yes / No / Not Given': 'Locate the writer’s position and compare the strength of the claim with the statement.',
  'Multiple Choice': 'Predict an answer from the evidence, then check each option for a detail that changes its meaning.',
}

export function nextTip(type: QuestionType) {
  return nextTips[type] ?? 'Start with an untimed set. Mark the evidence for each answer before moving on.'
}
