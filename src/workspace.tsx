import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronLeft, ChevronRight, Clock3, Flag, Headphones, Highlighter, Lightbulb, Play, Volume2 } from 'lucide-react'
import { answered, choices, correct, flatten, marks, numberLabel, totalMarks, type Annotation, type Answer, type Attempt, type Group, type PracticeTest, type Question } from './model'
import { advanceReview, insightRows, reviewQueue } from './insights'
import { updateAttempt, updatePrefs, updateWord, useStudy } from './persistence'
import { GroupText, MarkColors, Marked, selectedMarks, type Mark } from './book-text'
import { Soundtrack } from './interstellar'
import { ThemeToggle } from './theme'
import { BookPicture } from './pdf-pages'
import { SheetAudio, SheetSource } from './source-books'
import { Button, Modal, Notice, QuestionImage, useMedia } from './ui'

const defaultDate = () => Date.now()
// Longer gaps between checkpoints mean the device slept or the tab was inactive.
const longestGap = 15
// A tall screen shows the passage above the questions instead of beside them.
const stacked = '(max-width: 900px) and (orientation: portrait)'
const timeText = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

export function QuestionInput({ group, q, answer, onChange, hideChoices }: { group: Group; q: Question; answer?: Answer; onChange: (answer: Answer) => void; hideChoices?: boolean }) {
  const options = choices(group, q)
  const words = q.optionText ?? group.optionText ?? {}
  if (hideChoices && group.type === 'Matching Headings') return <p className="muted">Write a paragraph summary to unlock the headings.</p>
  if (!options.length) return <div className="typed-answer">
    <input aria-label={`Question ${q.number} answer`} value={typeof answer === 'string' ? answer : ''} onChange={event => onChange(event.target.value)} placeholder="Enter your answer" autoComplete="off" spellCheck={false} />
    {q.maxWords && <small>Maximum {q.maxWords} words</small>}
  </div>
  if (group.type.startsWith('Matching')) return <select aria-label={`Question ${q.number} answer`} value={typeof answer === 'string' ? answer : ''} onChange={event => onChange(event.target.value)}>
    <option value="">Select an answer</option>{options.map(option => <option key={option} value={option}>{option}{words[option] && `  ${words[option]}`}</option>)}
  </select>
  const multiple = group.type === 'Multiple Answers'
  const selected = Array.isArray(answer) ? answer : []
  return <div role="group" aria-label={`Question ${q.number} choices`} className={options.length === 3 && /Not Given/.test(group.type) ? 'inline-options' : 'stacked-options'}>
    {multiple && <small>Choose {q.select ?? 2} answers</small>}
    {options.map(option => {
      const active = multiple ? selected.includes(option) : answer === option
      return <label key={option} data-active={active}><input type={multiple ? 'checkbox' : 'radio'} name={`answer-${q.id}`} checked={active}
        disabled={multiple && !active && selected.length >= (q.select ?? 2)}
        onChange={() => onChange(multiple ? active ? selected.filter(choice => choice !== option) : [...selected, option] : option)} /> {words[option] ? <span><b>{option}</b> {words[option]}</span> : option}</label>
    })}
  </div>
}

export function begin(test: PracticeTest, mode: Attempt['mode'], options: { ids?: string[]; minutes?: number }) {
  const questions = flatten(test, options.ids)
  if (!questions.length) return
  const started = Date.now()
  const attempt: Attempt = {
    id: crypto.randomUUID(), testId: test.id, mode, questionIds: questions.map(row => row.q.id),
    focus: questions[0].q.id, answers: {}, flags: [], started,
    deadline: options.minutes && !(mode === 'Exam' && test.audio) ? started + options.minutes * 60_000 : undefined,
    assisted: {}, confidence: {}, seconds: {}, annotations: [], summaries: {}, reviews: {},
  }
  void updateAttempt(attempt)
  location.hash = `attempt/${attempt.id}`
}

function liveAttempt(id: string) {
  return useStudy.getState().attempts.find(attempt => attempt.id === id)
}

export function Workspace({ test, attempt, blind = false }: { test: PracticeTest; attempt: Attempt; blind?: boolean }) {
  const prefs = useStudy(state => state.prefs)
  const [now, setNow] = useState(defaultDate)
  const [confirm, setConfirm] = useState(false)
  const [selection, setSelection] = useState<{ marks: Mark[]; term: string; context: string } | null>(null)
  const [openMark, setOpenMark] = useState<Annotation>()
  const [split, setSplit] = useState(prefs.split)
  const [bookPage, setBookPage] = useState(false)
  const [note, setNote] = useState('')
  const [hideHeadings, setHideHeadings] = useState(false)
  const [annotationMessage, setAnnotationMessage] = useState('')
  const [cue, setCue] = useState<{ start: number; end: number; text: string }>()
  const [jumpTarget, setJumpTarget] = useState('')
  const questionPanel = useRef<HTMLDivElement>(null)
  const passagePanel = useRef<HTMLDivElement>(null)
  const columns = useRef<HTMLDivElement>(null)
  const timing = useRef({ question: attempt.focus, at: Date.now() })
  const rows = flatten(test, attempt.questionIds)
  const active = rows.find(row => row.q.id === attempt.focus) ?? rows[0]
  const inPart = rows.filter(row => row.part.id === active.part.id)
  const visibleParts = test.parts.filter(part => rows.some(row => row.part === part))
  const answers = blind ? attempt.blind?.answers ?? {} : attempt.answers
  const learning = !blind && attempt.mode === 'Learning'
  const { sheet } = test
  const written = sheet?.written
  const scanned = sheet && !written
  const examAudio = Boolean(test.audio) && !blind && !learning
  const twoPanels = test.skill === 'Reading' || Boolean(scanned)
  const partName = test.skill === 'Reading' ? 'Passage' : 'Part'
  const available = !(examAudio && !attempt.audioStarted)
  const remaining = !blind && attempt.deadline != null ? Math.max(0, Math.ceil((attempt.deadline - now) / 1000)) : undefined
  const totalQuestions = totalMarks(rows)
  const totalAnswered = rows.reduce((sum, { q, group }) => {
    const answer = answers[q.id]
    return sum + (Array.isArray(answer) ? Math.min(answer.length, marks(q, group)) : Number(answered(answer)))
  }, 0)

  function patch(change: (current: Attempt) => Attempt) {
    const current = liveAttempt(attempt.id)
    if (!current || (blind ? current.blind?.submitted : current.submitted)) return
    void updateAttempt(change(current))
  }

  function withTime(current: Attempt, next: string, stop = Date.now()) {
    if (blind || !available) return { ...current, focus: next }
    const time = timing.current
    const until = Math.min(stop, current.deadline ?? stop)
    const seconds = Math.min(longestGap, Math.max(0, (until - time.at) / 1000))
    timing.current = { question: next, at: stop }
    return { ...current, focus: next, seconds: { ...current.seconds, [time.question]: (current.seconds[time.question] ?? 0) + seconds } }
  }

  // Answering a due question correctly without help moves its next review further away.
  function advanceDueReviews(finished: Attempt) {
    const { attempts, tests, prefs } = useStudy.getState()
    const queue = reviewQueue(insightRows(attempts.filter(a => a.id !== finished.id), tests), prefs.intervals)
    for (const { q, group } of rows) {
      const entry = queue.get(`${test.id}/${q.id}`)
      if (!entry || entry.due > Date.now() || finished.assisted[q.id] || finished.flags.includes(q.id) || !correct(q, group, finished.answers[q.id])) continue
      const earlier = liveAttempt(entry.score.attempt.id)
      if (earlier) void updateAttempt({ ...earlier, reviews: { ...earlier.reviews, [q.id]: advanceReview(earlier.reviews[q.id], prefs.intervals) } })
    }
  }

  function submit() {
    const current = liveAttempt(attempt.id)
    if (!current) return
    const timestamp = Date.now()
    if (blind && current.blind && !current.blind.submitted) {
      void updateAttempt({ ...current, revealed: true, blind: { ...current.blind, submitted: timestamp } })
    } else if (!blind && !current.submitted) {
      const started = current.audioStarted ?? current.started
      const finished = withTime(current, current.focus, timestamp)
      // An untimed session can stay open for days, so count the time spent on its questions.
      const elapsed = Math.floor(current.deadline
        ? Math.max(0, (Math.min(timestamp, current.deadline) - started) / 1000)
        : Object.values(finished.seconds).reduce((sum, seconds) => sum + seconds, 0))
      void updateAttempt({ ...finished, submitted: timestamp, elapsed })
      if (learning) advanceDueReviews(finished)
    }
    location.hash = `result/${current.id}`
  }

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(interval)
  }, [])
  useEffect(() => {
    if (remaining === 0) submit()
  }, [remaining])
  useEffect(() => {
    if (blind || !available) return
    const checkpoint = () => {
      if (document.hidden) {
        timing.current.at = Date.now()
        return
      }
      const current = liveAttempt(attempt.id)
      if (current && !current.submitted) void updateAttempt(withTime(current, current.focus))
    }
    timing.current = { question: active.q.id, at: Date.now() }
    const id = setInterval(checkpoint, 5000)
    window.addEventListener('pagehide', checkpoint)
    return () => {
      clearInterval(id)
      window.removeEventListener('pagehide', checkpoint)
      checkpoint()
    }
  }, [attempt.id, blind, available])
  useEffect(() => {
    if (!jumpTarget) return
    const node = questionPanel.current?.querySelector<HTMLElement>(`[data-question="${jumpTarget}"]`)
    const section = node?.closest('.question-group')
    // The first question of a group brings its instructions along.
    if (section?.querySelector('[data-question]') === node) section?.scrollIntoView({ block: 'start' })
    else node?.scrollIntoView({ block: 'nearest' })
    ;(node?.querySelector<HTMLElement>('.gap-input') ?? node)?.focus({ preventScroll: true })
    setJumpTarget('')
  }, [jumpTarget, active.part.id])
  useEffect(() => {
    if (passagePanel.current) passagePanel.current.scrollTop = 0
    document.querySelector('.number-groups [data-current]')?.scrollIntoView({ block: 'nearest', inline: 'start' })
    setSelection(null)
    setOpenMark(undefined)
    setNote('')
    setCue(undefined)
  }, [active.part.id])

  function go(id: string) {
    patch(current => withTime(current, id))
    setJumpTarget(id)
  }

  function changeAnswer(id: string, answer: Answer) {
    patch(current => {
      const next = withTime(current, id)
      return blind && current.blind
        ? { ...next, blind: { ...current.blind, answers: { ...current.blind.answers, [id]: answer } } }
        : { ...next, answers: { ...current.answers, [id]: answer } }
    })
  }

  function captureSelection() {
    const found = columns.current && selectedMarks(columns.current, active.part.id)
    if (found) { setOpenMark(undefined); setSelection(found) }
  }

  // Phones and tablets select text with handles, which send no mouse events.
  const partId = useRef(active.part.id)
  partId.current = active.part.id
  const capture = useRef(captureSelection)
  capture.current = captureSelection
  useEffect(() => {
    if (!matchMedia('(pointer: coarse)').matches) return
    let timer: ReturnType<typeof setTimeout>
    const changed = () => {
      clearTimeout(timer)
      timer = setTimeout(() => capture.current(), 300)
    }
    document.addEventListener('selectionchange', changed)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('selectionchange', changed)
    }
  }, [])

  // Enter highlights the selected text, unless the key belongs to a field or button.
  const highlight = useRef(addMarks)
  highlight.current = addMarks
  useEffect(() => {
    const pressed = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target instanceof Element && event.target.closest('input:not([type=radio], [type=checkbox]), textarea, select, button, a, [role=dialog]')) return
      const found = columns.current && selectedMarks(columns.current, partId.current)
      if (!found) return
      event.preventDefault()
      highlight.current(found.marks)
    }
    document.addEventListener('keydown', pressed)
    return () => document.removeEventListener('keydown', pressed)
  }, [])

  function addMarks(marks: Mark[]) {
    const added = marks.map(mark => ({ ...mark, note: note.trim(), color: prefs.marker }))
    patch(current => ({ ...current, annotations: [...current.annotations.filter(a => !added.some(mark => a.part === mark.part && a.paragraph === mark.paragraph && a.end > mark.start && a.start < mark.end)), ...added] }))
    setSelection(null)
    setNote('')
    window.getSelection()?.removeAllRanges()
    setAnnotationMessage('Highlight saved')
  }

  function pickColor(color: string) {
    void updatePrefs({ marker: color })
    if (!openMark) return
    patch(current => ({ ...current, annotations: current.annotations.map(a => a.part === openMark.part && a.paragraph === openMark.paragraph && a.start === openMark.start ? { ...a, color } : a) }))
    setOpenMark({ ...openMark, color })
  }

  function saveWord(term: string, context: string) {
    if (!term.trim()) return
    if (useStudy.getState().words.some(word => word.term.toLowerCase() === term.trim().toLowerCase())) {
      setSelection(null)
      setAnnotationMessage('Already in vocabulary')
      return
    }
    void updateWord({ id: crypto.randomUUID(), term: term.trim(), context, source: test.title, meaning: '', speech: '', pronunciation: '', vietnamese: '', synonyms: '', collocations: '', paraphrases: '', notes: '', repetitions: 0, due: Date.now(), history: [] })
    setSelection(null)
    setAnnotationMessage('Saved to vocabulary')
  }

  const confidence = blind ? attempt.blind?.confidence ?? {} : attempt.confidence
  const marked = { part: active.part.id, marks: attempt.annotations, onMark: (mark: Annotation) => { setSelection(null); setOpenMark(mark) } }

  function resize(value: number, save = false) {
    const next = Math.round(Math.min(72, Math.max(28, value)))
    setSplit(next)
    if (save) void updatePrefs({ split: next })
  }

  function flagButton(q: Question) {
    const flagged = attempt.flags.includes(q.id)
    return <Button size="icon" variant="quiet" aria-label={`${flagged ? 'Unflag' : 'Flag'} question ${q.number}`} aria-pressed={flagged} className={flagged ? 'flag-active' : ''} onClick={() => patch(current => ({ ...withTime(current, q.id), flags: flagged ? current.flags.filter(id => id !== q.id) : [...current.flags, q.id] }))}><Flag size={16} /></Button>
  }

  function questionTools(q: Question, group: Group) {
    const level = attempt.assisted[q.id] ?? 0
    // Book tests have no written hints, so help starts at the evidence when there is some.
    const next = !sheet ? level + 1 : q.evidence && level < 3 ? 3 : 4
    return <>
      {(learning || blind) && <div className="question-tools">
        <label className="confidence">Confidence <select aria-label={`Question ${q.number} confidence`} value={confidence[q.id] ?? ''} onChange={e => {
          const value = e.target.value
          patch(current => blind && current.blind ? { ...current, blind: { ...current.blind, confidence: { ...current.blind.confidence, [q.id]: value } } } : { ...current, confidence: { ...current.confidence, [q.id]: value } })
        }}><option value="">Set level</option><option>Low</option><option>Medium</option><option>High</option></select></label>
        {learning && level < 4 && <Button size="small" variant="quiet" onClick={() => patch(current => ({ ...withTime(current, q.id), assisted: { ...current.assisted, [q.id]: next } }))}><Lightbulb size={15} /> {['Get a hint', 'Find the source', 'Show evidence', 'Reveal answer'][next - 1]}</Button>}
      </div>}
      {learning && level > 0 && <div className="hint-box">
        {!sheet && <><p>{q.hint ?? (test.skill === 'Reading' ? 'Identify the key idea in the question and look for the same meaning in the passage.' : 'Listen for a paraphrase of the words around the gap, then check the form of your answer.')}</p>
        {level >= 2 && (q.paragraph ? <p>Look at paragraph <strong>{q.paragraph}</strong>.</p> : q.segment ? <Button size="small" variant="outline" onClick={() => setCue({ ...q.segment! })}><Play size={14} /> Play relevant segment</Button> : <p>Look for the detail that distinguishes this answer from the alternatives.</p>)}</>}
        {sheet && level >= 3 && q.segment && test.audio && <Button size="small" variant="outline" onClick={() => setCue({ ...q.segment! })}><Play size={14} /> Play relevant segment</Button>}
        {level >= 3 && (!sheet || q.evidence) && <blockquote>{q.evidence ?? active.part.paragraphs.find(p => p.id === q.paragraph)?.text ?? 'No supporting excerpt was supplied for this question.'}</blockquote>}
        {level >= 4 && <p><strong>{q.keys.join(group.type === 'Multiple Answers' ? ' + ' : ' / ')}</strong>{q.explanation && ` · ${q.explanation}`}{answered(answers[q.id]) && ` · ${correct(q, group, answers[q.id]) ? 'Your answer is correct' : 'Your answer differs'}`}</p>}
      </div>}
    </>
  }

  return <div className="workspace" data-skill={twoPanels ? 'Reading' : test.skill} data-sheet={scanned || undefined} data-written={written || undefined}>
    <header className="work-header">
      <Button variant="quiet" asChild size="icon"><a href={blind ? `#result/${attempt.id}` : '#library'} aria-label="Leave session"><ArrowLeft size={19} /></a></Button>
      <div className="work-title">{test.skill === 'Reading' ? <BookOpen size={19} /> : <Headphones size={19} />}<div><strong>{test.title}</strong><span>{test.skill} · {blind ? 'Blind review' : `${attempt.mode} mode`}</span></div></div>
      <div className="workspace-adjust">
        {!scanned && <label>Text size <input aria-label="Reading text size" type="range" min="14" max="26" value={prefs.textSize} onChange={e => void updatePrefs({ textSize: Number(e.target.value) })} /></label>}
        {written && <Button size="small" variant="outline" onClick={() => setBookPage(true)}><BookOpen size={15} /> Book page</Button>}
        {test.skill === 'Reading' && <Soundtrack />}
        <ThemeToggle />
      </div>
      {remaining !== undefined && <div className="timer" data-urgent={remaining < 300} aria-label="Time remaining"><Clock3 size={16} />{timeText(remaining)}</div>}
      <Button variant="outline" disabled={!available} onClick={() => setConfirm(true)}>{blind ? 'Submit revision' : 'Submit session'}</Button>
    </header>
    {test.skill === 'Listening' && !test.audio && !blind && <SheetAudio />}
    {test.audio && (examAudio || learning) && <AudioDesk start={sheet?.starts?.[test.parts.indexOf(active.part)]} test={test} attempt={attempt} exam={examAudio} transcript={active.part.transcript ?? []} cue={cue} onWord={saveWord}
      onStart={() => patch(current => {
        const start = Date.now()
        return { ...current, audioStarted: start, deadline: start + test.minutes * 60_000 }
      })} />}
    {available && <div className={twoPanels ? 'workspace-columns' : 'workspace-columns listening-questions'} ref={columns} onMouseUp={captureSelection} onKeyUp={captureSelection} style={{ '--split': `${split}%`, '--passage-size': `${prefs.textSize}px` } as React.CSSProperties}>
      {scanned && <SheetSource volume={sheet.volume} page={sheet.pages[active.index] ?? sheet.pages[0]} />}
      {test.skill === 'Reading' && !scanned && <div className="passage-panel" ref={passagePanel} tabIndex={0} aria-label="Reading passage">
        <div className="passage-meta">{partName} {active.index + 1}</div>
        <h1>{active.part.title}</h1>
        {active.part.subtitle && <p className="passage-subtitle">{active.part.subtitle}</p>}
        {learning && !written && <label className="check-label"><input type="checkbox" checked={hideHeadings} onChange={event => setHideHeadings(event.target.checked)} /> Write summaries before choosing headings</label>}
        {active.part.paragraphs.map(paragraph => {
          const text = <Marked {...marked} id={paragraph.id} text={paragraph.text} />
          if (paragraph.kind === 'image') return sheet && paragraph.page && paragraph.box && <BookPicture key={paragraph.id} volume={sheet.volume} page={paragraph.page} box={paragraph.box} alt={paragraph.text} />
          if (paragraph.kind === 'heading') return <h2 className="passage-heading" key={paragraph.id}>{text}</h2>
          if (paragraph.kind === 'note') return <p className="passage-note" key={paragraph.id}>{text}</p>
          const letter = /^[A-Z]$/.test(paragraph.id)
          return <div className="paragraph" key={paragraph.id} data-plain={!letter || undefined}>
            {letter && <b>{paragraph.id}</b>}
            <p>{text}</p>
            {learning && letter && !written && <details className="summary-box" open={hideHeadings || undefined}><summary>Paragraph {paragraph.id} summary</summary><textarea aria-label={`Paragraph ${paragraph.id} summary`} value={attempt.summaries[`${active.part.id}/${paragraph.id}`] ?? ''} onChange={e => patch(current => ({ ...current, summaries: { ...current.summaries, [`${active.part.id}/${paragraph.id}`]: e.target.value } }))} placeholder="Summarise the main idea in one sentence." /></details>}
          </div>
        })}
      </div>}
      {twoPanels && <div className="panel-divider" role="separator" tabIndex={0} aria-label="Resize the passage" aria-valuenow={split} aria-valuemin={28} aria-valuemax={72}
        onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={e => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          const box = columns.current!.getBoundingClientRect()
          resize(matchMedia(stacked).matches ? (e.clientY - box.top) / box.height * 100 : (e.clientX - box.left) / box.width * 100)
        }}
        onPointerUp={() => resize(split, true)}
        onKeyDown={e => {
          const step = { ArrowLeft: -3, ArrowUp: -3, ArrowRight: 3, ArrowDown: 3 }[e.key]
          if (step) { e.preventDefault(); resize(split + step, true) }
        }} />}
      <div className="question-panel" ref={questionPanel} aria-label="Questions" tabIndex={0}>
        {active.part.groups.map(group => {
          const questions = inPart.filter(row => row.group === group)
          if (!questions.length) return null
          const text = JSON.stringify(group.body ?? [])
          const gaps = questions.filter(({ q }) => text.includes(`[[${q.number}]]`))
          const inGap = gaps.find(row => row.q.id === active.q.id)
          const listed = Object.entries(group.optionText ?? {}).filter(([, words]) => words)
          return <section className="question-group" key={group.id}>
            <div className="passage-meta">Questions {(() => {
              const first = questions[0].q.number
              const last = questions.at(-1)!.q
              const end = last.number + marks(last, group) - 1
              return end > first ? `${first}–${end}` : first
            })()}</div>
            <h2>{group.type}</h2>
            {!scanned && <div className="group-instructions">{group.instructions.split('\n').map((line, index) => <p key={index}><Marked {...marked} id={`${group.id}-i${index}`} text={line} /></p>)}</div>}
            {group.image && <QuestionImage testId={test.id} name={group.image} alt={group.imageAlt!} />}
            {listed.length > 0 && <div className="option-list">{group.optionsTitle && <h3>{group.optionsTitle}</h3>}{listed.map(([id, words]) => <p key={id}><b>{id}</b><Marked {...marked} id={`${group.id}-o${id}`} text={words} /></p>)}</div>}
            <GroupText {...marked} group={group} volume={sheet?.volume} gap={number => {
              const row = questions.find(({ q }) => q.number === number)
              if (!row) return <span className="gap-closed">({number}) ……</span>
              const { q } = row
              const value = answers[q.id]
              const options = choices(group, q)
              const props = { className: 'gap-input', 'aria-label': `Question ${number} answer`, value: typeof value === 'string' ? value : '', onFocus: () => { if (active.q.id !== q.id) patch(current => withTime(current, q.id)) } }
              return <span className="gap" data-question={q.id} data-flagged={attempt.flags.includes(q.id) || undefined}><b>{number}</b>{options.length
                ? <select {...props} onChange={e => changeAnswer(q.id, e.target.value)}><option value="">…</option>{options.map(option => <option key={option}>{option}</option>)}</select>
                : <input {...props} onChange={e => changeAnswer(q.id, e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} />}</span>
            }} />
            {inGap && <div className="gap-tools"><span className="question-no">{numberLabel(inGap.q, group)}</span>{flagButton(inGap.q)}{questionTools(inGap.q, group)}</div>}
            {questions.filter(row => !gaps.includes(row)).map(({ q }) => <div className="question" data-question={q.id} tabIndex={-1} key={q.id}>
              <div className="question-prompt"><span className="question-no">{numberLabel(q, group)}</span><p className={scanned ? 'sr-only' : undefined}><Marked {...marked} id={q.id} text={q.prompt} /></p>
                {flagButton(q)}
              </div>
              <div className="question-body">
                <QuestionInput group={group} q={q} answer={answers[q.id]} onChange={answer => changeAnswer(q.id, answer)} hideChoices={hideHeadings && !(attempt.summaries[`${active.part.id}/${q.paragraph}`] ?? '').trim()} />
                {questionTools(q, group)}
              </div>
            </div>)}
          </section>
        })}
      </div>
    </div>}
    <span className="sr-only" aria-live="polite">{annotationMessage}</span>
    {(selection || openMark) && <form className="selection-bar" onSubmit={event => { event.preventDefault(); if (selection) addMarks(selection.marks) }}>
      {selection ? <>
        <span><Highlighter size={16} /> {selection.term.trim().slice(0, 32)}</span>
        <MarkColors value={prefs.marker} onPick={pickColor} />
        <Button size="small" type="submit">Highlight<kbd aria-hidden="true">Enter</kbd></Button>
        <input aria-label="Annotation note" placeholder="Optional note" value={note} onChange={e => setNote(e.target.value)} />
        {learning && <><Button size="small" variant="outline" type="button" onClick={() => saveWord(selection.term, selection.context)}>Save word</Button><a className="inline-link" href={`https://dictionary.cambridge.org/search/english/direct/?q=${encodeURIComponent(selection.term.trim())}`} target="_blank" rel="noreferrer">Dictionary</a></>}
      </> : openMark && <>
        <span><Highlighter size={16} /> {openMark.note || 'Highlight'}</span>
        <MarkColors value={openMark.color ?? prefs.marker} onPick={pickColor} />
        <Button size="small" variant="outline" type="button" onClick={() => {
          patch(current => ({ ...current, annotations: current.annotations.filter(a => !(a.part === openMark.part && a.paragraph === openMark.paragraph && a.start === openMark.start)) }))
          setOpenMark(undefined)
        }}>Remove highlight</Button>
      </>}
      <Button size="small" variant="quiet" type="button" onClick={() => { setSelection(null); setOpenMark(undefined) }}>Close</Button>
    </form>}
    <footer className="question-nav">
      <div className="question-nav-main">
        <div className="number-groups" aria-label={`${partName} navigation`}>{visibleParts.map(part => {
          const own = rows.filter(row => row.part.id === part.id)
          const current = part.id === active.part.id
          return <div key={part.id} data-current={current || undefined}>
            <button type="button" className="part-button" aria-label={`${partName} ${test.parts.indexOf(part) + 1}`} aria-pressed={current} disabled={!available} onClick={() => go(own[0].q.id)}>{partName} {test.parts.indexOf(part) + 1}{!current && <small>{own.filter(({ q }) => answered(answers[q.id])).length}/{own.length}</small>}</button>
            {current && <div>{own.map(({ q, group }) => {
              const flagged = attempt.flags.includes(q.id)
              const complete = answered(answers[q.id])
              return <button type="button" key={q.id} onClick={() => go(q.id)} disabled={!available} aria-current={q.id === active.q.id ? 'step' : undefined} data-answered={complete} data-flagged={flagged} aria-label={`Question ${q.number}, ${complete ? 'answered' : 'unanswered'}${flagged ? ', flagged' : ''}`}>{numberLabel(q, group)}</button>
            })}</div>}
          </div>
        })}</div>
        <span className="legend-progress"><Check size={14} /> {totalAnswered}/{totalQuestions} answered</span>
        <div className="step-buttons">
          <Button variant="outline" size="icon" aria-label="Previous question" disabled={!available || active.q.id === rows[0].q.id} onClick={() => go(rows[rows.indexOf(active) - 1].q.id)}><ChevronLeft size={18} /></Button>
          <Button variant="outline" size="icon" aria-label="Next question" disabled={!available || active.q.id === rows.at(-1)?.q.id} onClick={() => go(rows[rows.indexOf(active) + 1].q.id)}><ChevronRight size={18} /></Button>
        </div>
      </div>
    </footer>
    {bookPage && sheet && <Modal title={`Cambridge IELTS ${sheet.volume}`} description="The original page, in case a word in the text looks wrong." open onChange={setBookPage}><SheetSource volume={sheet.volume} page={sheet.pages[active.index] ?? sheet.pages[0]} /></Modal>}
    <Modal title={blind ? 'Submit blind review?' : 'Submit this session?'} description={`${totalAnswered} of ${totalQuestions} questions answered.`} open={confirm} onChange={setConfirm}>
      <div className="dialog-actions"><Button variant="outline" onClick={() => setConfirm(false)}>Keep working</Button><Button onClick={submit}>Submit <ArrowRight size={16} /></Button></div>
    </Modal>
  </div>
}

function AudioDesk({ test, attempt, exam, transcript, cue, start, onStart, onWord }: {
  start?: number; test: PracticeTest; attempt: Attempt; exam: boolean; transcript: NonNullable<PracticeTest['parts'][number]['transcript']>;
  cue?: { start: number; end: number; text: string }; onStart: () => void; onWord: (term: string, context: string) => void;
}) {
  const media = useMedia(test.id, test.audio)
  const audio = useRef<HTMLAudioElement>(null)
  const [hasSound, setHasSound] = useState(false)
  const [problem, setProblem] = useState('')
  const [speed, setSpeed] = useState('1')
  const [position, setPosition] = useState(0)
  const [showText, setShowText] = useState(false)
  const [loop, setLoop] = useState({ start: 0, end: 0, enabled: false })
  const [exercise, setExercise] = useState<'listen' | 'dictation' | 'shadowing'>('listen')
  const [dictation, setDictation] = useState('')
  const [dictationSegment, setDictationSegment] = useState('')
  const [showDictationKey, setShowDictationKey] = useState(false)
  const [word, setWord] = useState('')
  const segment = useRef<{ start: number; end: number } | undefined>(undefined)
  const resumed = useRef(false)

  function playExam() {
    const element = audio.current
    if (!element) return
    const start = attempt.audioStarted ? (Date.now() - attempt.audioStarted) / 1000 : 0
    if (attempt.audioStarted && element.duration && start >= element.duration) {
      setPosition(element.duration)
      setProblem('')
      return
    }
    element.currentTime = start
    void element.play().then(() => {
      if (!attempt.audioStarted) onStart()
      setProblem('')
    }).catch(() => setProblem('Select Play recording to allow audio on this device.'))
  }

  function playSegment(start: number, end: number) {
    if (!audio.current) return
    segment.current = { start, end }
    audio.current.currentTime = start
    void audio.current.play().catch(() => setProblem('Could not play this audio segment.'))
  }

  useEffect(() => {
    if (cue && !exam) playSegment(cue.start, cue.end)
  }, [cue, exam])
  // Opening another part of an answer sheet moves the recording to it.
  useEffect(() => {
    if (audio.current && !exam && start !== undefined) { segment.current = undefined; audio.current.currentTime = start }
  }, [start, exam, media.src])
  useEffect(() => {
    if (audio.current && !exam) audio.current.playbackRate = Number(speed)
  }, [speed, exam, media.src])

  function soundCheck() {
    if (!audio.current) return
    const player = audio.current
    player.currentTime = 0
    void player.play().then(() => { setHasSound(true); setProblem('') }).catch(() => setProblem('The sound check could not play.'))
  }

  return <section className="audio-desk" aria-label="Listening audio">
    <div className="audio-heading"><Volume2 size={18} /><strong>{exam ? 'Exam recording' : 'Listening studio'}</strong>{exam && attempt.audioStarted && <span className="muted">{timeText(Math.floor(position))} elapsed in recording</span>}</div>
    {media.error && <Notice>{media.error}</Notice>}
    {problem && <Notice>{problem}</Notice>}
    {media.src && <audio ref={audio} src={media.src} controls={!exam} preload="metadata"
      onError={() => setProblem('The recording could not be loaded.')}
      onLoadedMetadata={() => {
        if (exam && attempt.audioStarted && !resumed.current) {
          resumed.current = true
          playExam()
        }
      }}
      onPause={() => {
        const player = audio.current
        if (exam && attempt.audioStarted && player && !player.ended && player.currentTime < player.duration - 0.5) {
          void player.play().catch(() => setProblem('Playback was interrupted. Select Play recording to rejoin it.'))
        }
      }}
      onTimeUpdate={event => {
        const player = event.currentTarget
        setPosition(player.currentTime)
        if (exam && !attempt.audioStarted && player.currentTime >= 4) { player.pause(); player.currentTime = 0 }
        if (!exam && loop.enabled && player.currentTime >= loop.end) player.currentTime = loop.start
        else if (!exam && segment.current && player.currentTime >= segment.current.end) { player.pause(); segment.current = undefined }
      }} />}
    {exam && !attempt.audioStarted && <div className="audio-controls">
      <Button variant="outline" disabled={!media.src} onClick={soundCheck}><Volume2 size={16} /> {hasSound ? 'Repeat headphone check' : 'Check headphones'}</Button>
      <Button disabled={!media.src} onClick={playExam}><Play size={16} /> Start recording</Button>
      <p className="muted">Starting the recording opens the questions and starts the timer.</p>
    </div>}
    {exam && attempt.audioStarted && problem && media.src && <Button variant="outline" onClick={playExam}><Play size={16} /> Play recording</Button>}
    {!exam && <>
      <div className="audio-controls">
        <label>Speed <select value={speed} onChange={e => setSpeed(e.target.value)}>{['0.75', '0.9', '1', '1.15', '1.25', '1.5'].map(value => <option key={value} value={value}>{value}×</option>)}</select></label>
        <Button size="small" variant="outline" onClick={() => setLoop({ ...loop, start: position, enabled: false })}>Set A ({loop.start.toFixed(1)}s)</Button>
        <Button size="small" variant="outline" onClick={() => setLoop({ ...loop, end: position, enabled: false })}>Set B ({loop.end.toFixed(1)}s)</Button>
        <Button size="small" variant={loop.enabled ? 'primary' : 'outline'} disabled={loop.end <= loop.start} onClick={() => {
          if (!loop.enabled && audio.current) { segment.current = undefined; audio.current.currentTime = loop.start }
          setLoop({ ...loop, enabled: !loop.enabled })
        }}>{loop.enabled ? 'Stop loop' : 'A–B loop'}</Button>
        {!!transcript.length && <><Button size="small" variant="quiet" onClick={() => setShowText(!showText)}>{showText ? 'Hide' : 'Show'} transcript</Button>
          <label>Practice <select value={exercise} onChange={e => { const value = e.target.value as typeof exercise; setExercise(value); setDictation(''); setDictationSegment(''); setShowDictationKey(false); setShowText(value === 'shadowing') }}><option value="listen">Listen</option><option value="dictation">Dictation</option><option value="shadowing">Shadowing</option></select></label></>}
      </div>
      {exercise === 'shadowing' && <p className="muted">Choose a segment and speak alongside the recording. Lower the speed as needed.</p>}
      {exercise === 'dictation' && <div className="dictation">
        <label>Segment <select value={dictationSegment} onChange={e => {
          const value = e.target.value
          setDictationSegment(value)
          setShowDictationKey(false)
          setDictation('')
          if (value) {
            const item = transcript[Number(value) - 1]
            playSegment(item.start, item.end)
          }
        }}><option value="">Choose and play</option>{transcript.map((item, index) => <option value={index + 1} key={item.start}>Segment {index + 1} · {timeText(Math.floor(item.start))}</option>)}</select></label>
        <textarea aria-label="Dictation response" placeholder="Type what you hear" value={dictation} onChange={e => setDictation(e.target.value)} />
        <Button size="small" variant="outline" disabled={!dictationSegment || !dictation.trim()} onClick={() => setShowDictationKey(true)}>Compare with transcript</Button>
        {showDictationKey && dictationSegment && <p>{transcript[Number(dictationSegment) - 1].text}</p>}
      </div>}
      {showText && !!transcript.length && <div className="transcript">{transcript.map(item => <div key={item.start} data-active={position >= item.start && position < item.end}>
        <Button size="small" variant="quiet" onClick={() => playSegment(item.start, item.end)}><Play size={14} /> {timeText(Math.floor(item.start))}</Button>
        <p onMouseUp={() => setWord(window.getSelection()?.toString().trim() ?? '')}>{item.text}</p>
        {word && item.text.includes(word) && <Button size="small" variant="outline" onClick={() => { onWord(word, item.text); setWord('') }}>Save “{word}”</Button>}
      </div>)}</div>}
    </>}
  </section>
}
