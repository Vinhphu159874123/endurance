import { z } from 'zod'
import { marks, testSchema, type Group, type PracticeTest } from './model'

const answer = z.union([
  z.object({ n: z.number().int().min(1).max(40), keys: z.array(z.string().min(1)).min(1) }),
  z.object({ n: z.number().int().min(1).max(39), either: z.array(z.string().min(1)).length(2) }),
])
const answerFile = z.object({
  format: z.literal('margin-answers-1'),
  books: z.array(z.object({
    volume: z.number().int(),
    tests: z.array(z.object({
      test: z.number().int(), skill: z.enum(['Reading', 'Listening']),
      pages: z.array(z.number().int().positive()).min(1), audio: z.array(z.number().nonnegative()).length(4).optional(), answers: z.array(answer),
    })),
  })),
})
type Row = { n: number; keys: string[]; pair?: boolean }

const verdicts: Record<string, string> = { TRUE: 'True', FALSE: 'False', YES: 'Yes', NO: 'No', 'NOT GIVEN': 'Not Given' }
const ends = { Reading: [13, 26, 40], Listening: [10, 20, 30, 40] }
const letters = (keys: string[]) => keys.every(key => /^[A-Z]$/.test(key))

function kind({ keys, pair }: Row) {
  if (pair) return 'Multiple Answers'
  if (keys[0] in verdicts) return 'verdict'
  if (/^[ivx]+$/.test(keys[0])) return 'Matching Headings'
  return letters(keys) ? 'Letter Answer' : 'Written Answer'
}

function buildGroups(rows: Row[]): Group[] {
  const runs: { kind: ReturnType<typeof kind>; rows: Row[] }[] = []
  for (const row of rows) {
    const type = kind(row)
    if (runs.at(-1)?.kind === type) runs.at(-1)!.rows.push(row)
    else runs.push({ kind: type, rows: [row] })
  }
  return runs.map(run => {
    const opinion = run.rows.some(row => row.keys[0] === 'YES' || row.keys[0] === 'NO')
    const type = run.kind === 'verdict' ? opinion ? 'Yes / No / Not Given' : 'True / False / Not Given' : run.kind
    return {
      id: `g${run.rows[0].n}`, type, instructions: 'Read the question in the book.',
      questions: run.rows.map(({ n, keys, pair }) => ({
        id: `q${n}`, number: n, prompt: pair ? `Questions ${n} and ${n + 1}` : `Question ${n}`,
        keys: keys.map(key => verdicts[key] ?? key),
        ...(pair ? { select: 2, options: [...(keys.some(key => key > 'E') ? 'ABCDEFGHIJ' : 'ABCDE')] } : {}),
      })),
    }
  })
}

/** Turns the extracted answer keys into tests that are read from the source PDF. */
export function buildAnswerSheets(raw: string): PracticeTest[] {
  const { books } = answerFile.parse(JSON.parse(raw))
  return books.sort((a, b) => b.volume - a.volume).flatMap(({ volume, tests }) => tests.map(({ test, skill, pages, audio, answers }) => {
    // Pairs of letters share one set of choices. A pair of words stays as two typed answers.
    const rows = answers.flatMap((row): Row[] => 'keys' in row ? [row]
      : letters(row.either) ? [{ n: row.n, keys: row.either, pair: true }]
        : [{ n: row.n, keys: row.either }, { n: row.n + 1, keys: row.either }])
    const parts = ends[skill].map((end, index) => {
      const start = index ? ends[skill][index - 1] : 0
      return {
        id: `part${index + 1}`, title: `${skill === 'Reading' ? 'Passage' : 'Part'} ${index + 1}`, paragraphs: [],
        groups: buildGroups(rows.filter(row => row.n > start && row.n <= end)),
      }
    })
    const built = testSchema.parse({
      id: `cambridge-${volume}-${test}-${skill.toLowerCase()}`, title: `Cambridge ${volume} · Test ${test} ${skill}`,
      skill, track: 'Academic', book: volume, source: 'Answer sheet with the source PDF', full: true,
      minutes: skill === 'Reading' ? 60 : 40, sheet: { volume, pages, starts: audio }, parts,
      ...(audio && { audio: `cambridge-${volume}-${test}.m4a` }),
    })
    if (built.parts.some((part, index) => {
      const last = part.groups.at(-1)!
      const q = last.questions.at(-1)!
      return q.number + marks(q, last) - 1 !== ends[skill][index]
    })) throw new Error(`Cambridge ${volume} Test ${test} ${skill} has questions in the wrong part.`)
    return built
  }))
}
