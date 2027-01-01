import { z } from 'zod'

export const questionTypes = [
  'True / False / Not Given', 'Yes / No / Not Given', 'Matching Headings',
  'Matching Information', 'Matching Features', 'Matching Sentence Endings',
  'Multiple Choice', 'Multiple Answers', 'Sentence Completion', 'Summary Completion',
  'Note Completion', 'Table Completion', 'Flowchart Completion', 'Diagram Labelling',
  'Short Answer', 'Letter Answer', 'Written Answer',
] as const

const identifier = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/)
const text = z.string().trim().min(1)
const asset = z.string().regex(/^[\w.-]+$/).refine(name => name !== '.' && name !== '..')
const segment = z.object({ start: z.number().min(0), end: z.number().positive(), text })
// A framed part of a source book page, such as a map. The box is left, top, right, bottom as fractions of the page.
const clip = { page: z.number().int().positive().optional(), box: z.array(z.number().min(0).max(1)).length(4).optional() }
const optionText = z.record(z.string(), z.string()).optional()
/** One line of a question text. `[[7]]` marks the gap for question 7. */
const line = z.object({ kind: z.enum(['text', 'heading', 'bullet', 'subbullet', 'example', 'row', 'head', 'image']), text: z.string().optional(), cells: z.array(z.string()).optional(), ...clip })
const question = z.object({
  id: identifier, number: z.number().int().positive(), prompt: text,
  options: z.array(text).min(2).optional(), keys: z.array(text).min(1),
  maxWords: z.number().int().positive().optional(), select: z.number().int().min(2).optional(),
  hint: text.optional(), evidence: text.optional(), paragraph: identifier.optional(),
  explanation: text.optional(), segment: segment.optional(), optionText,
})
const group = z.object({
  id: identifier, type: z.enum(questionTypes), instructions: text,
  options: z.array(text).min(2).optional(), image: asset.optional(), imageAlt: text.optional(),
  optionText, optionsTitle: text.optional(), body: z.array(line).optional(),
  questions: z.array(question).min(1),
})
const part = z.object({
  id: identifier, title: text, subtitle: text.optional(),
  paragraphs: z.array(z.object({ id: identifier, text, kind: z.enum(['heading', 'note', 'image']).optional(), ...clip })),
  groups: z.array(group).min(1), transcript: z.array(segment).optional(),
})

export const testSchema = z.object({
  id: identifier, title: text, skill: z.enum(['Reading', 'Listening']),
  track: z.enum(['Academic', 'General Training']), book: z.number().int().positive().optional(),
  source: text, full: z.boolean(), minutes: z.number().int().min(1).max(180),
  audio: asset.optional(),
  // An answer sheet has no text of its own. Its questions are read from the source PDF, one start page per part or one for all.
  // `written` means its text was taken from the book, so it can be read without the PDF.
  // For Listening, `starts` holds the second at which each part begins in the recording.
  sheet: z.object({ volume: z.number().int().positive(), pages: z.array(z.number().int().positive()).min(1), starts: z.array(z.number().nonnegative()).optional(), written: z.boolean().optional() }).optional(),
  parts: z.array(part).min(1),
}).superRefine((test, ctx) => {
  const issue = (message: string) => ctx.addIssue({ code: 'custom', message })
  const rows = flatten(test)
  const questions = rows.map(row => row.q)
  const ids = [
    ...questions.map(q => q.id), ...test.parts.map(p => p.id),
    ...test.parts.flatMap(p => p.groups.map(g => g.id)),
  ]
  if (new Set(ids).size !== ids.length) issue('Part, group, and question IDs must be unique.')
  let next = 1
  for (const { q, group } of rows) {
    if (q.number !== next) {
      issue(`Question ${q.number} should be numbered ${next}. Number questions consecutively from 1. A Multiple Answers question uses one number per selected answer.`)
      break
    }
    next += marks(q, group)
  }
  if (test.full && (next !== 41 || test.parts.length !== (test.skill === 'Reading' ? 3 : 4))) {
    issue('Full tests require 40 questions and three Reading passages or four Listening parts.')
  }
  if (test.skill === 'Listening' && !test.audio && !test.sheet) issue('Listening tests require an audio filename.')
  for (const part of test.parts) {
    if (test.skill === 'Reading' && !part.paragraphs.length && !test.sheet) issue('Reading passages require paragraph text.')
    const paragraphs = new Set(part.paragraphs.map(p => p.id))
    if (paragraphs.size !== part.paragraphs.length) issue('Paragraph IDs must be unique within a passage.')
    const segments = [...(part.transcript ?? []), ...part.groups.flatMap(g => g.questions.flatMap(q => q.segment ? [q.segment] : []))]
    if (segments.some(s => s.end <= s.start)) issue('Audio end times must follow their start times.')
    for (const group of part.groups) {
      if (group.image && !group.imageAlt) issue('Images need alternative text.')
      for (const q of group.questions) {
        const options = choices(group, q)
        if (q.paragraph && !paragraphs.has(q.paragraph)) issue(`Question ${q.number} references a missing paragraph.`)
        if ((group.type.startsWith('Matching') || group.type.startsWith('Multiple')) && !options.length && !test.sheet) issue(`Question ${q.number} needs choices.`)
        if (options.length && q.keys.some(key => !options.includes(key))) issue(`Question ${q.number} has an answer outside its choices.`)
        if (new Set(options).size !== options.length) issue(`Question ${q.number} has duplicate choices.`)
        if (group.type === 'Multiple Answers' && q.keys.length !== (q.select ?? 2)) issue(`Question ${q.number} needs one key per selected option.`)
      }
    }
  }
})

export type PracticeTest = z.infer<typeof testSchema>
export type Question = z.infer<typeof question>
export type Group = z.infer<typeof group>
export type QuestionType = Group['type']
export type Skill = PracticeTest['skill']
export type Line = z.infer<typeof line>
export type Answer = string | string[]
export type Answers = Record<string, Answer>
export type Mode = 'Exam' | 'Learning'
export type Annotation = { part: string; paragraph: string; start: number; end: number; note: string; color?: string }
export type Review = { notes: string; errors: string[]; repetitions: number; due?: number }
export type Attempt = {
  id: string; testId: string; mode: Mode; questionIds: string[]; answers: Answers; flags: string[];
  focus: string; started: number; deadline?: number; submitted?: number; elapsed?: number;
  assisted: Record<string, number>; confidence: Record<string, string>; seconds: Record<string, number>;
  annotations: Annotation[]; summaries: Record<string, string>;
  blind?: { answers: Answers; confidence: Record<string, string>; submitted?: number };
  revealed?: boolean; reviews: Record<string, Review>; audioPosition?: number; audioStarted?: number;
}
export type Vocabulary = {
  id: string; term: string; context: string; source: string; meaning: string; speech: string;
  pronunciation: string; vietnamese: string; synonyms: string; collocations: string;
  paraphrases: string; notes: string; repetitions: number; due: number; history: number[];
}

export function choices(group: Pick<Group, 'type' | 'options'>, q: Pick<Question, 'options'>) {
  if (group.type === 'True / False / Not Given') return ['True', 'False', 'Not Given']
  if (group.type === 'Yes / No / Not Given') return ['Yes', 'No', 'Not Given']
  return q.options ?? group.options ?? []
}

export function flatten(test: PracticeTest, ids?: string[]) {
  return test.parts.flatMap((part, index) => part.groups.flatMap(group => group.questions
    .filter(q => !ids || ids.includes(q.id)).map(q => ({ part, index, group, q }))))
}

/** IELTS gives one question number and one mark to each selected answer. */
export function marks(q: Pick<Question, 'select'>, group: Pick<Group, 'type'>) {
  return group.type === 'Multiple Answers' ? q.select ?? 2 : 1
}

export function totalMarks(rows: { q: Question; group: Group }[]) {
  return rows.reduce((sum, { q, group }) => sum + marks(q, group), 0)
}

export function numberLabel(q: Question, group: Group) {
  const count = marks(q, group)
  return count > 1 ? `${q.number}–${q.number + count - 1}` : String(q.number)
}

export function answered(answer?: Answer) {
  return Array.isArray(answer) ? answer.length > 0 : Boolean(answer?.trim())
}

const normalize = (value: string) => value.normalize('NFKC').trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ')

export function correct(q: Question, group: Group, answer?: Answer) {
  if (!answered(answer)) return false
  if (group.type === 'Multiple Answers') {
    return Array.isArray(answer) && answer.length === q.keys.length &&
      new Set(answer).size === answer.length && q.keys.every(key => answer.includes(key))
  }
  if (typeof answer !== 'string') return false
  const value = normalize(answer)
  return q.keys.some(key => normalize(key) === value)
}

export function earned(q: Question, group: Group, answer?: Answer) {
  if (group.type !== 'Multiple Answers') return Number(correct(q, group, answer))
  if (!Array.isArray(answer) || answer.length > marks(q, group)) return 0
  return q.keys.filter(key => answer.includes(key)).length
}

export function band(raw: number, skill: Skill, track: PracticeTest['track']) {
  const scores = skill === 'Listening' ? [39, 37, 35, 32, 30, 26, 23, 18, 16, 13, 11, 8, 6]
    : track === 'Academic' ? [39, 37, 35, 33, 30, 27, 23, 19, 15, 13, 10, 8, 6]
      : [40, 39, 37, 36, 34, 32, 30, 27, 23, 19, 15, 12, 9]
  const index = scores.findIndex(cutoff => raw >= cutoff)
  return index < 0 ? null : 9 - index / 2
}

export const readingErrors = ['Vocabulary gap', 'Missed paraphrase', 'Failed to locate information', 'Sentence structure', 'Main idea', 'Logical inference', 'False vs. Not Given', 'Supporting detail', 'Time pressure', 'Overthinking', 'Careless mistake']
export const listeningErrors = ['Vocabulary gap', 'Word recognition', 'Connected speech', 'Missed paraphrase', 'Distractor', 'Concentration', 'Spelling', 'Singular/plural', 'Word count', 'Question preview']

export const catalogSource = 'https://onthiielts.com.vn/tron-bo-cambridge-practice-tests-for-ielts/'
export const catalog = Array.from({ length: 10 }, (_, i) => ({ number: 21 - i, year: 2026 - i }))
