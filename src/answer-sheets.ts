import { z } from 'zod'
import { marks, questionTypes, testSchema, type Group, type PracticeTest } from './model'

const answer = z.union([
  z.object({ n: z.number().int().min(1).max(40), keys: z.array(z.string().min(1)).min(1) }),
  z.object({ n: z.number().int().min(1).max(39), either: z.array(z.string().min(1)).length(2) }),
])
const option = z.tuple([z.string(), z.string()])
const clip = { page: z.number().int().positive().optional(), box: z.array(z.number()).length(4).optional() }
const writtenPart = z.object({
  title: z.string(), sub: z.string().optional(),
  passage: z.array(z.object({ id: z.string().optional(), kind: z.enum(['heading', 'note', 'image']).optional(), text: z.string(), ...clip })),
  groups: z.array(z.object({
    from: z.number(), to: z.number(), type: z.enum(questionTypes), instructions: z.array(z.string()),
    options: z.array(option), optionsTitle: z.string().optional(),
    body: z.array(z.object({ kind: z.enum(['text', 'heading', 'bullet', 'subbullet', 'example', 'row', 'head', 'image']), text: z.string().optional(), cells: z.array(z.string()).optional(), ...clip })),
    questions: z.array(z.object({ n: z.number(), text: z.string(), options: z.array(option) })),
    why: z.record(z.string(), z.object({ evidence: z.string(), text: z.string(), clip: z.array(z.number()).length(2).optional() })).optional(),
  })),
})
type WrittenPart = z.infer<typeof writtenPart>
const answerFile = z.object({
  format: z.literal('margin-answers-1'),
  books: z.array(z.object({
    volume: z.number().int(),
    tests: z.array(z.object({
      test: z.number().int(), skill: z.enum(['Reading', 'Listening']),
      pages: z.array(z.number().int().positive()).min(1), audio: z.array(z.number().nonnegative()).length(4).optional(), answers: z.array(answer),
      text: z.array(writtenPart).optional(),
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

const named = (options: [string, string][]) => options.length ? { options: options.map(([id]) => id), optionText: Object.fromEntries(options) } : {}

/** Joins the text taken from the book with the answer keys. */
function writtenGroups(part: WrittenPart, rows: Row[]): Group[] {
  const sections = part.passage.flatMap(item => item.id ? [item.id] : [])
  return part.groups.map(({ from, to, type, instructions, options, optionsTitle, body, questions, why }) => ({
    id: `g${from}`, type, instructions: instructions.join('\n'), body, optionsTitle, ...named(options),
    questions: rows.filter(row => row.n >= from && row.n <= to).map(({ n, keys, pair }) => {
      const own = questions.find(item => item.n === n)
      const gap = `[[${n}]]`
      const holder = body.map(item => item.text ?? item.cells?.find(cell => cell.includes(gap)) ?? '').find(item => item.includes(gap))
      const reason = why?.[n]
      return {
        id: `q${n}`, number: n, keys: keys.map(key => verdicts[key] ?? key),
        prompt: own?.text.replace(gap, '____') ?? holder?.replace(/<br>/g, ' ').replace(/\[\[(\d+)\]\]/g, (_, other) => Number(other) === n ? '____' : '…') ?? `Question ${n}`,
        ...named(own?.options ?? []), ...(pair && { select: 2 }),
        ...(type === 'Matching Information' && !options.length && sections.length && { options: sections }),
        ...(reason && { evidence: reason.evidence || undefined, explanation: reason.text }),
        ...(reason?.clip && { segment: { start: reason.clip[0], end: reason.clip[1], text: reason.evidence } }),
      }
    }),
  }))
}

/** Turns the extracted answer keys into tests that are read from the source PDF. */
export function buildAnswerSheets(raw: string): PracticeTest[] {
  const { books } = answerFile.parse(JSON.parse(raw))
  return books.sort((a, b) => b.volume - a.volume).flatMap(({ volume, tests }) => tests.map(({ test, skill, pages, audio, answers, text }) => {
    // Pairs of letters share one set of choices. A pair of words stays as two typed answers.
    const rows = answers.flatMap((row): Row[] => 'keys' in row ? [row]
      : letters(row.either) ? [{ n: row.n, keys: row.either, pair: true }]
        : [{ n: row.n, keys: row.either }, { n: row.n + 1, keys: row.either }])
    const parts = ends[skill].map((end, index) => {
      const start = index ? ends[skill][index - 1] : 0
      const own = rows.filter(row => row.n > start && row.n <= end)
      const written = text?.[index]
      const name = `${skill === 'Reading' ? 'Passage' : 'Part'} ${index + 1}`
      if (!written) return { id: `part${index + 1}`, title: name, paragraphs: [], groups: buildGroups(own) }
      return {
        id: `part${index + 1}`, title: written.title || name, subtitle: written.sub || undefined,
        paragraphs: written.passage.map(({ id, ...item }, at) => ({ ...item, id: id || `p${at + 1}` })), groups: writtenGroups(written, own),
      }
    })
    const built = testSchema.parse({
      id: `cambridge-${volume}-${test}-${skill.toLowerCase()}`, title: `Cambridge ${volume} · Test ${test} ${skill}`,
      skill, track: 'Academic', book: volume, source: text ? 'Full test from the book' : 'Answer sheet with the source PDF', full: true,
      minutes: skill === 'Reading' ? 60 : 40, sheet: { volume, pages, starts: audio, written: Boolean(text) }, parts,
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
