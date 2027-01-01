import { useState } from 'react'
import { ArrowRight, BookOpen, Check, ChevronDown, Clock3, Headphones, ListChecks, NotebookPen, RotateCcw } from 'lucide-react'
import { answered, band, correct, flatten, listeningErrors, readingErrors, type Answer, type Attempt, type PracticeTest, type Vocabulary } from './model'
import { updateAttempt, updateWord, useStudy } from './persistence'
import { Button, PageHeading, QuestionImage, useMedia } from './ui'
import { insightRows } from './insights'
import type { Plan } from './library'

const day = 86_400_000
const answerText = (answer?: Answer) => Array.isArray(answer) ? answer.join(' + ') || 'Unanswered' : answer?.trim() || 'Unanswered'

export function Result({ test, attempt, onPlan }: { test: PracticeTest; attempt: Attempt; onPlan: (plan: Plan) => void }) {
  const intervals = useStudy(state => state.prefs.intervals)
  const rows = flatten(test, attempt.questionIds)
  const locked = attempt.mode === 'Exam' && !attempt.revealed
  const score = rows.filter(({ q, group }) => correct(q, group, attempt.answers[q.id])).length
  const independent = rows.filter(({ q, group }) => !attempt.assisted[q.id] && correct(q, group, attempt.answers[q.id])).length
  const revised = attempt.blind?.submitted ? rows.filter(({ q, group }) => correct(q, group, attempt.blind?.answers[q.id])).length : undefined
  const estimate = test.full && rows.length === 40 && attempt.mode === 'Exam' ? band(score, test.skill, test.track) : null
  const wrong = rows.filter(({ q, group }) => !correct(q, group, attempt.answers[q.id]))
  function blindReview() {
    if (!attempt.blind) void updateAttempt({ ...attempt, blind: { answers: { ...attempt.answers }, confidence: { ...attempt.confidence } } })
    location.hash = `blind/${attempt.id}`
  }
  return <>
    <PageHeading title={locked ? 'Exam submitted' : 'Session review'} subtitle={`${test.title} · ${test.skill} · ${attempt.mode} mode`} actions={<Button variant="outline" asChild><a href="#review">Review center <ArrowRight size={15} /></a></Button>} />
    {locked ? <section className="panel detail-panel blind-intro">
      <div className="section-heading"><ListChecks size={21} /><h2>Take a second look</h2></div>
      <p>Revisit flagged or uncertain questions before seeing the answer key. Your original answers stay saved.</p>
      <p className="muted">{rows.filter(({ q }) => answered(attempt.answers[q.id])).length}/{rows.length} answered · {attempt.flags.length} flagged</p>
      <div className="action-row"><Button onClick={blindReview}>{attempt.blind ? 'Resume blind review' : 'Start blind review'} <ArrowRight size={16} /></Button><Button variant="outline" onClick={() => void updateAttempt({ ...attempt, revealed: true })}>Reveal results</Button></div>
    </section> : <>
      <section className="panel result-summary">
        <div><span>Correct</span><strong>{score}<small> / {rows.length}</small></strong></div>
        <div><span>Independently correct</span><strong>{independent}<small> / {rows.length}</small></strong></div>
        <div><span>{revised === undefined ? 'Estimated band' : 'Blind review score'}</span><strong>{revised ?? estimate?.toFixed(1) ?? '—'}{revised !== undefined && <small> / {rows.length}</small>}</strong></div>
        <div><span>Elapsed</span><strong>{Math.floor((attempt.elapsed ?? 0) / 60)}<small> min</small></strong></div>
      </section>
      <div className="review-heading"><h2>Question review</h2>{wrong.length > 0 && <Button variant="outline" size="small" onClick={() => onPlan({ test, mode: 'Learning', ids: wrong.map(row => row.q.id) })}><RotateCcw size={15} /> Practise incorrect</Button>}</div>
      <div className="review-list">
        {rows.map(({ q, group, part }) => {
          const value = attempt.answers[q.id]
          const good = correct(q, group, value)
          const blindCorrect = revised === undefined ? undefined : correct(q, group, attempt.blind?.answers[q.id])
          const confidence = attempt.blind?.submitted ? attempt.blind.confidence[q.id] : attempt.confidence[q.id]
          const state = !answered(value) ? 'Unanswered' : good ? 'Correct' : 'Incorrect'
          const suggested = blindCorrect === undefined ? '' : !good && blindCorrect ? 'Possible timing or decision-making issue.'
            : !good && !blindCorrect ? 'Consider checking comprehension, vocabulary, or reasoning.'
              : good && !blindCorrect ? 'Possible overthinking during revision.' : confidence === 'Low' ? 'Check whether a knowledge gap affected confidence.' : ''
          const record = attempt.reviews[q.id] ?? { notes: '', errors: [], repetitions: 0 }
          return <details className="panel review-question" key={q.id}>
            <summary><span className="review-number">{q.number}</span><span><strong>{q.prompt}</strong><small>{group.type}</small></span>
              <span className="review-state" data-state={state}>{state}</span><ChevronDown size={17} /></summary>
            <div className="review-question-body">
              <div className="review-answers"><div><span>Your answer</span><strong>{answerText(value)}</strong></div><div><span>Answer key</span><strong>{q.keys.join(group.type === 'Multiple Answers' ? ' + ' : ' / ')}</strong></div>{revised !== undefined && <div><span>Revised answer</span><strong>{answerText(attempt.blind?.answers[q.id])}</strong></div>}</div>
              <p className="muted">{Math.round(attempt.seconds[q.id] ?? 0)} seconds in focus · {confidence ? `${confidence} confidence` : 'Confidence unrecorded'} · {attempt.assisted[q.id] ? `Assistance level ${attempt.assisted[q.id] + 1}/5` : 'Independent'}</p>
              {suggested && <p>{suggested}</p>}
              {group.image && <QuestionImage testId={test.id} name={group.image} alt={group.imageAlt!} />}
              {(q.evidence || q.paragraph) && <blockquote>{q.evidence ?? part.paragraphs.find(p => p.id === q.paragraph)?.text}</blockquote>}
              {q.explanation && <p>{q.explanation}</p>}
              {q.segment && test.audio && <ReviewClip test={test} segment={q.segment} />}
              <label className="review-note">Personal notes<textarea placeholder="What led to your answer?" value={record.notes} onChange={e => void updateAttempt({ ...attempt, reviews: { ...attempt.reviews, [q.id]: { ...record, notes: e.target.value } } })} /></label>
              <fieldset><legend>Error categories</legend><div className="error-list">{(test.skill === 'Reading' ? readingErrors : listeningErrors).map(error => <label className="check-label" key={error}>
                <input type="checkbox" checked={record.errors.includes(error)} onChange={() => void updateAttempt({ ...attempt, reviews: { ...attempt.reviews, [q.id]: { ...record, errors: record.errors.includes(error) ? record.errors.filter(item => item !== error) : [...record.errors, error] } } })} /> {error}
              </label>)}</div></fieldset>
              {(!good || attempt.flags.includes(q.id)) && <div className="schedule-row"><Button size="small" variant="outline" onClick={() => {
                const interval = intervals[Math.min(record.repetitions + 1, intervals.length - 1)]
                void updateAttempt({ ...attempt, reviews: { ...attempt.reviews, [q.id]: { ...record, repetitions: record.repetitions + 1, due: Date.now() + interval * day } } })
              }}><Check size={15} /> Mark reviewed</Button>
              <span className="muted">Due {new Date(record.due ?? (attempt.submitted ?? Date.now()) + intervals[0] * day).toLocaleDateString()}</span></div>}
            </div>
          </details>
        })}
      </div>
    </>}
  </>
}

function ReviewClip({ test, segment }: { test: PracticeTest; segment: { start: number; end: number } }) {
  const { src, error } = useMedia(test.id, test.audio)
  const [active, setActive] = useState(false)
  return <div className="review-audio">
    {!active && <Button size="small" onClick={() => setActive(true)} variant="outline" disabled={!src}><Headphones size={15} /> Replay evidence</Button>}
    {error && <span>{error}</span>}
    {active && src && <audio controls src={src} onLoadedMetadata={e => { e.currentTarget.currentTime = segment.start; void e.currentTarget.play().catch(() => {}) }} onTimeUpdate={e => { if (e.currentTarget.currentTime >= segment.end) e.currentTarget.pause() }} />}
  </div>
}

export function ReviewCenter({ onPlan }: { onPlan: (plan: Plan) => void }) {
  const { attempts, tests, prefs } = useStudy()
  const [view, setView] = useState('history')
  const [skill, setSkill] = useState('')
  const scores = insightRows(attempts, tests).filter(s => !skill || s.test.skill === skill).reverse()
  const now = Date.now()
  const eligible = scores.filter(s => s.attempt.mode === 'Learning' || s.attempt.revealed)
  return <>
    <PageHeading title="Review center" subtitle="Revisit mistakes, flagged questions, and past sessions." />
    <div className="review-heading">
      <div className="library-tabs">{[['history', 'Session history'], ['due', 'Due for review'], ['wrong', 'Error log'], ['flagged', 'Flagged']].map(([value, name]) => <button key={value} onClick={() => setView(value)} aria-pressed={view === value}>{name}</button>)}</div>
      <select aria-label="Review skill" value={skill} onChange={e => setSkill(e.target.value)}><option value="">All skills</option><option>Reading</option><option>Listening</option></select>
    </div>
    <section className="panel">
      {view === 'history' ? scores.length ? scores.map(({ attempt, test, raw, rows, unseen }) => <a href={`#result/${attempt.id}`} className="review-history" key={attempt.id}>
        {test.skill === 'Reading' ? <BookOpen size={19} /> : <Headphones size={19} />}
        <div><strong>{test.title}</strong><p>{new Date(attempt.submitted!).toLocaleDateString()} · {attempt.mode} · {unseen ? 'First exposure' : 'Repeat'}</p></div>
        <span>{attempt.mode === 'Exam' && !attempt.revealed ? 'Blind review available' : `${raw}/${rows.length}`}</span><ArrowRight size={17} />
      </a>) : <div className="empty-inline">Complete a practice session to start your review history.</div> : (() => {
        const entries = eligible.flatMap(({ attempt, test, rows }) => {
          const selected = rows.filter(row => view === 'wrong' ? !row.right
            : view === 'flagged' ? attempt.flags.includes(row.q.id)
              : (!row.right || attempt.flags.includes(row.q.id)) && (attempt.reviews[row.q.id]?.due ?? attempt.submitted! + prefs.intervals[0] * day) <= now)
          return selected.length ? [{ attempt, test, selected }] : []
        })
        return entries.length ? entries.map(({ attempt, test, selected }) => <div className="review-history" key={attempt.id}>
          <NotebookPen size={19} /><div><strong>{test.title}</strong><p>{selected.length} questions · {selected.map(row => row.q.number).join(', ')}</p></div>
          <Button variant="outline" size="small" asChild><a href={`#result/${attempt.id}`}>Review</a></Button>
          <Button size="small" onClick={() => onPlan({ test, mode: 'Learning', ids: selected.map(row => row.q.id) })}>Practise <ArrowRight size={15} /></Button>
        </div>) : <div className="empty-inline">{view === 'due' ? 'No questions due for review.' : 'No questions match this view.'}</div>
      })()}
    </section>
  </>
}

const wordFields = [
  ['term', 'Word or phrase'], ['meaning', 'Meaning'], ['speech', 'Part of speech'],
  ['pronunciation', 'Pronunciation'], ['vietnamese', 'Vietnamese'], ['synonyms', 'Synonyms'],
  ['collocations', 'Collocations'], ['paraphrases', 'IELTS paraphrases'], ['source', 'Source test or question'],
  ['context', 'Context sentence'], ['notes', 'Notes'],
] as const

export function VocabularyBank() {
  const { words, prefs } = useStudy()
  const [editing, setEditing] = useState<Vocabulary>()
  const [flash, setFlash] = useState(false)
  const [showAnswer, setShowAnswer] = useState(false)
  const [query, setQuery] = useState('')
  const due = words.filter(word => word.due <= Date.now()).sort((a, b) => a.due - b.due)
  const card = flash ? due[0] : undefined
  const filtered = words.filter(word => `${word.term} ${word.meaning}`.toLowerCase().includes(query.toLowerCase().trim()))
  function newWord() {
    setEditing({ id: crypto.randomUUID(), term: '', meaning: '', speech: '', pronunciation: '', vietnamese: '', synonyms: '', collocations: '', paraphrases: '', source: '', context: '', notes: '', repetitions: 0, due: Date.now(), history: [] })
  }
  function schedule(word: Vocabulary, remember: boolean) {
    const index = remember ? word.repetitions : 0
    const now = Date.now()
    const days = prefs.intervals[Math.min(index, prefs.intervals.length - 1)]
    void updateWord({ ...word, repetitions: remember ? index + 1 : 0, due: now + days * day, history: [...word.history, now] })
    setShowAnswer(false)
  }
  return <>
    <PageHeading title="Vocabulary bank" subtitle="Keep useful words and practise recalling them in context." actions={<><Button variant="outline" onClick={() => { setFlash(!flash); setShowAnswer(false) }}>{flash ? 'Close flashcards' : `Review flashcards (${due.length})`}</Button><Button onClick={newWord}>Add word</Button></>} />
    {flash && <div className="panel detail-panel flashcard">
      <div className="section-heading"><Clock3 size={18} /><h2>{card ? `${due.length} cards due` : 'Review complete'}</h2></div>
      {card ? <><p className="flashcard-term">{card.term}</p>{card.context && <blockquote>{card.context}</blockquote>}
        {showAnswer ? <><p>{card.meaning || 'Meaning is blank. Open the word to add a definition.'}</p><div className="action-row"><Button variant="outline" onClick={() => schedule(card, false)}>Review again</Button><Button onClick={() => schedule(card, true)}>Remembered <Check size={16} /></Button></div></> : <Button onClick={() => setShowAnswer(true)}>Show meaning</Button>}</> : <p className="muted">Cards will reappear when their next review is due.</p>}
    </div>}
    {editing && <form className="panel detail-panel word-form" onSubmit={e => { e.preventDefault(); void updateWord({ ...editing, term: editing.term.trim() }); setEditing(undefined) }}>
      <h2>{words.some(word => word.id === editing.id) ? 'Edit entry' : 'New entry'}</h2>
      <div className="word-fields">{wordFields.map(([field, label]) => <label key={field}>{label}{field === 'context' || field === 'notes'
        ? <textarea value={editing[field]} onChange={e => setEditing({ ...editing, [field]: e.target.value })} />
        : <input value={editing[field]} required={field === 'term'} onChange={e => setEditing({ ...editing, [field]: e.target.value })} />}</label>)}</div>
      {!!editing.history.length && <p className="muted">Reviewed {editing.history.length} times. Last reviewed {new Date(editing.history.at(-1)!).toLocaleDateString()}.</p>}
      <div className="action-row"><Button variant="outline" type="button" onClick={() => setEditing(undefined)}>Cancel</Button><Button disabled={!editing.term.trim()} type="submit">Save entry <Check size={16} /></Button></div>
    </form>}
    <div className="panel">
      <div className="panel-header"><h2>Saved words</h2><input type="search" aria-label="Search vocabulary" placeholder="Search vocabulary" value={query} onChange={e => setQuery(e.target.value)} /></div>
      {filtered.length ? filtered.map(word => <div className="review-history" key={word.id}>
        <BookOpen size={17} /><div><strong>{word.term}</strong><p>{word.meaning || word.source}</p></div><span>{word.due <= Date.now() ? 'Due today' : new Date(word.due).toLocaleDateString()}</span>
        <Button variant="outline" size="small" onClick={() => setEditing({ ...word })}>Edit</Button>
      </div>) : <div className="empty-inline">{query ? 'No matching entries.' : 'Select words during practice or add one here.'}</div>}
    </div>
  </>
}
