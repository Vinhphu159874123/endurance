import { useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Bookmark, Check, Clock3, Download, Headphones, Search, Trash2, Upload } from 'lucide-react'
import { catalog, catalogSource, flatten, questionTypes, testSchema, totalMarks, type Attempt, type PracticeTest, type QuestionType } from './model'
import { originalTests } from './practice-data'
import { deleteMaterial, loadSourceFile, loadSourcePdf, restoreMaterial, saveMaterial, updatePrefs, uploadAnswerSheets, useStudy } from './persistence'
import { insightRows } from './insights'
import { BookSource, useSourceBooks } from './source-books'
import { Button, ConfirmDelete, Modal, Notice, PageHeading } from './ui'
import { begin } from './workspace'

export type Plan = { test: PracticeTest; mode: Attempt['mode']; type?: QuestionType; ids?: string[] }

export function SessionPlan({ plan, close }: { plan: Plan; close: () => void }) {
  const { test, mode, type, ids } = plan
  const [scope, setScope] = useState('all')
  const [questionType, setQuestionType] = useState<QuestionType | ''>(type ?? '')
  const [timing, setTiming] = useState(mode === 'Exam' ? 'standard' : 'untimed')
  const [custom, setCustom] = useState(15)
  const [loading, setLoading] = useState(false)
  const [problem, setProblem] = useState('')
  const rows = flatten(test, ids).filter(row => (scope === 'all' || row.part.id === scope) && (!questionType || row.group.type === questionType))
  const includedTypes = [...new Set(flatten(test, ids).map(row => row.group.type))]
  const parts = test.parts.filter(part => !ids || flatten(test, ids).some(row => row.part === part))
  const minutes = timing === 'standard' ? test.minutes : timing === 'custom' ? custom : undefined
  return <Modal open onChange={open => { if (!open) close() }} title={mode === 'Exam' ? 'Start exam' : 'Set up practice'} description={test.title}>
    <form className="field-stack" onSubmit={async e => {
      e.preventDefault()
      if (test.sheet) {
        // Fetch the book first so that the download does not use up exam time.
        setLoading(true)
        setProblem('')
        const pictures = test.parts.some(part => [...part.paragraphs, ...part.groups.flatMap(group => group.body ?? [])].some(item => item.kind === 'image'))
        try { await Promise.all([(!test.sheet.written || pictures) && loadSourcePdf(test.sheet.volume), test.audio && loadSourceFile(test.audio)]) }
        catch { setProblem('The book or recording could not be opened. Check your connection and try again.'); setLoading(false); return }
      }
      begin(test, mode, { ids: rows.map(row => row.q.id), minutes })
      close()
    }}>
      {mode === 'Learning' && <>
        <label>Section<select value={scope} onChange={e => setScope(e.target.value)}><option value="all">{ids ? 'Selected questions' : 'Entire test'}</option>{parts.map((part, index) => <option value={part.id} key={part.id}>{test.skill === 'Reading' ? 'Passage' : 'Part'} {index + 1} · {part.title}</option>)}</select></label>
        <label>Question type<select value={questionType} onChange={e => setQuestionType(e.target.value as QuestionType | '')}><option value="">All types</option>{includedTypes.map(item => <option key={item}>{item}</option>)}</select></label>
        <label>Time limit<select value={timing} onChange={e => setTiming(e.target.value)}><option value="untimed">Untimed</option><option value="custom">Custom time limit</option><option value="standard">Standard time limit</option></select></label>
        {timing === 'custom' && <label>Minutes<input type="number" min={1} max={180} required value={custom || ''} onChange={e => setCustom(Number(e.target.value))} /></label>}
      </>}
      <p className="plan-summary"><Clock3 size={16} /> {totalMarks(rows)} questions · {minutes ? `${minutes} min` : 'Untimed'}</p>
      {problem && <Notice>{problem}</Notice>}
      <div className="dialog-actions"><Button type="button" variant="outline" onClick={close}>Cancel</Button><Button disabled={loading || !rows.length || (timing === 'custom' && !custom)} type="submit">{loading ? test.audio ? 'Loading book and audio…' : 'Loading PDF…' : `Begin ${mode === 'Exam' ? 'exam' : 'practice'}`} <ArrowRight size={16} /></Button></div>
    </form>
  </Modal>
}

export function Library({ mode, section, onPlan, isAdmin }: { isAdmin?: boolean; mode?: Attempt['mode']; section?: string; onPlan: (plan: Plan) => void }) {
  const { attempts, tests, prefs } = useStudy()
  const volume = !mode ? catalog.find(item => String(item.number) === section) : undefined
  const showCatalog = !mode && section === 'cambridge'
  const [term, setTerm] = useState('')
  const [skill, setSkill] = useState('')
  const [track, setTrack] = useState('')
  const [book, setBook] = useState('')
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [importOpen, setImportOpen] = useState(false)
  const [deleting, setDeleting] = useState<PracticeTest>()
  const { owner, books, error: sourceError } = useSourceBooks(Boolean(volume || showCatalog))
  const scores = insightRows(attempts, tests)
  function reserve(id: string) {
    void updatePrefs({ reserved: prefs.reserved.includes(id) ? prefs.reserved.filter(item => item !== id) : [...prefs.reserved, id] })
  }
  const collection = volume ? tests.filter(test => test.book === volume.number) : tests
  const listed = collection.filter(test => {
    const session = attempts.filter(a => a.testId === test.id)
    const results = scores.filter(score => score.test.id === test.id)
    const reserved = prefs.reserved.includes(test.id) || prefs.reserved.includes(`book-${test.book}`)
    return (!mode || mode !== 'Learning' || !reserved) && (!skill || test.skill === skill) && (!track || test.track === track) &&
      (!book || (book === 'original' ? !test.book : String(test.book) === book)) &&
      (!type || flatten(test).some(row => row.group.type === type)) &&
      (!term || `${test.title} ${test.source} ${test.book ?? ''}`.toLowerCase().includes(term.toLowerCase().trim())) &&
      (!status || (status === 'unseen' && !session.length) || (status === 'completed' && results.length > 0) ||
        (status === 'active' && session.some(a => !a.submitted)) || (status === 'reserved' && reserved) ||
        (status === 'incorrect' && results.some(s => s.rows.some(row => !row.right))) ||
        (status === 'target' && results.some(s => (s.estimated ?? 0) >= prefs.target)))
  })
  return <>
    {volume && <a className="inline-link library-back" href="#library/cambridge"><ArrowLeft size={15} /> Cambridge catalog</a>}
    <PageHeading title={volume ? `Cambridge IELTS ${volume.number}` : mode ? `${mode} mode` : 'Test library'} subtitle={volume ? `Academic · ${volume.year}` : mode === 'Exam' ? 'Choose a timed Reading or Listening session.' : mode === 'Learning' ? 'Practise a passage, part, or question type at your own pace.' : 'Open a practice set or import your authorized materials.'}
      actions={<Button onClick={() => setImportOpen(true)}><Upload size={16} /> Import test</Button>} />
    {!mode && !volume && <nav className="library-tabs" aria-label="Library view">
      <a href="#library" aria-current={!showCatalog ? 'page' : undefined}>Available tests <span>{tests.length}</span></a>
      <a href="#library/cambridge" aria-current={showCatalog ? 'page' : undefined}>Cambridge catalog <span>{catalog.length}</span></a>
    </nav>}
    {volume && <BookSource key={`${owner}/${volume.number}`} volume={volume.number} owner={owner} book={books.find(book => book.volume === volume.number)} error={sourceError} />}
    {!showCatalog ? <section className="panel library-panel">
      {(!volume || collection.length > 0) && <div className="library-filters">
        <label className="search"><Search size={16} /><input type="search" aria-label="Search tests" placeholder="Search tests" value={term} onChange={e => setTerm(e.target.value)} /></label>
        <select aria-label="Skill" value={skill} onChange={e => setSkill(e.target.value)}><option value="">All skills</option><option>Reading</option><option>Listening</option></select>
        <select aria-label="Track" value={track} onChange={e => setTrack(e.target.value)}><option value="">All tracks</option><option>Academic</option><option>General Training</option></select>
        {!volume && <select aria-label="Volume" value={book} onChange={e => setBook(e.target.value)}><option value="">All volumes</option><option value="original">Original practice</option>{catalog.map(item => <option key={item.number} value={item.number}>Cambridge {item.number}</option>)}</select>}
        <select aria-label="Question type" value={type} onChange={e => setType(e.target.value)}><option value="">All question types</option>{questionTypes.map(item => <option key={item}>{item}</option>)}</select>
        <select aria-label="Progress" value={status} onChange={e => setStatus(e.target.value)}><option value="">Any progress</option><option value="unseen">Unseen</option><option value="active">In progress</option><option value="completed">Completed</option><option value="incorrect">Previously incorrect</option><option value="target">Band {prefs.target.toFixed(1)}+</option><option value="reserved">Reserved</option></select>
      </div>}
      {listed.length ? listed.map(test => {
        const last = scores.filter(s => s.test.id === test.id).at(-1)
        const active = attempts.find(a => a.testId === test.id && !a.submitted && (!mode || a.mode === mode))
        const reserved = prefs.reserved.includes(test.id) || prefs.reserved.includes(`book-${test.book}`)
        return <article className="test-row" key={test.id}>
          <div className="test-icon">{test.skill === 'Reading' ? <BookOpen size={22} /> : <Headphones size={22} />}</div>
          <div className="test-row-title"><h2>{test.title}</h2><p>{test.track} · {test.skill} · {totalMarks(flatten(test))} questions · {test.minutes} min</p>
            <div className="test-description">{test.source}{reserved && ' · Reserved for mocks'}{last && ` · Last score ${last.raw}/${last.total}`}</div></div>
          <div className="test-actions">
            <Button size="icon" variant="quiet" aria-label={`${prefs.reserved.includes(test.id) ? 'Unreserve' : 'Reserve'} ${test.title}`} aria-pressed={prefs.reserved.includes(test.id)} onClick={() => reserve(test.id)}><Bookmark size={17} /></Button>
            {!test.sheet && !originalTests.some(item => item.id === test.id) && <Button size="icon" variant="quiet" aria-label={`Delete ${test.title}`} onClick={() => setDeleting(test)}><Trash2 size={17} /></Button>}
            {active && <Button size="small" variant="outline" asChild><a href={`#attempt/${active.id}`}>Resume</a></Button>}
            {mode !== 'Exam' && !reserved && <Button size="small" variant={mode === 'Learning' ? 'primary' : 'outline'} onClick={() => onPlan({ test, mode: 'Learning', type: type as QuestionType || undefined })}>Practise</Button>}
            {mode !== 'Learning' && <Button size="small" onClick={() => onPlan({ test, mode: 'Exam' })}>{last || active ? 'New exam' : 'Start exam'} <ArrowRight size={15} /></Button>}
          </div>
        </article>
      }) : volume && !collection.length
        ? <div className="empty-inline library-empty">
          <h2>No interactive tests for this volume</h2>
          <p>Open an original practice set to study in exam or learning mode.</p>
          <Button asChild variant="outline"><a href="#library">Browse available tests <ArrowRight size={15} /></a></Button>
        </div>
        : <div className="empty-inline library-empty"><p>No available tests match these filters.</p><Button variant="outline" onClick={() => { setTerm(''); setSkill(''); setTrack(''); setBook(''); setType(''); setStatus('') }}>Clear filters</Button></div>}
    </section> : <section className="panel library-panel">
      <header className="panel-header"><div><h2>Cambridge IELTS Academic</h2><p className="muted">Volumes 12–21</p></div><a className="inline-link" href="https://www.cambridgeenglish.org/exams-and-tests/ielts/preparation/" target="_blank" rel="noreferrer">Publisher <ArrowUpRight size={15} /></a></header>
      {catalog.map(item => {
        const count = tests.filter(t => t.book === item.number).length
        const hasBook = books.some(book => book.volume === item.number)
        const id = `book-${item.number}`
        return <article key={item.number} className="catalog-row">
          <a className="catalog-volume" href={`#library/${item.number}`}>
            <BookOpen size={18} aria-hidden="true" />
            <strong>Cambridge IELTS {item.number}</strong>
            <span className="catalog-year">{item.year}</span>
            <span className="catalog-status">{count ? `${count} ${count === 1 ? 'test' : 'tests'}` : hasBook ? 'PDF available' : owner === 'guest' ? 'Sign in for PDF' : 'No tests added'}</span>
            <ArrowRight size={16} aria-hidden="true" />
          </a>
          <Button variant="quiet" size="icon" aria-label={`${prefs.reserved.includes(id) ? 'Unreserve' : 'Reserve'} volume ${item.number}`} aria-pressed={prefs.reserved.includes(id)} onClick={() => reserve(id)}><Bookmark size={17} /></Button>
        </article>
      })}
      {isAdmin && <AnswerUpload />}
      <div className="catalog-source"><a className="inline-link" href={catalogSource} target="_blank" rel="noreferrer">Edition list <ArrowUpRight size={14} /></a></div>
    </section>}
    {deleting && <ConfirmDelete title="Delete this test?" description={`“${deleting.title}” and its audio and images will be removed, including any private cloud copy. Its past sessions are hidden until you import the same test again.`}
      onConfirm={() => deleteMaterial(deleting.id)} close={() => setDeleting(undefined)} />}
    {importOpen && <ImportTest volume={volume?.number} close={() => setImportOpen(false)} />}
  </>
}

function AnswerUpload() {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  return <div className="answer-upload">
    <label>Answer keys for every member<input type="file" accept=".json,application/json" disabled={busy} onChange={async event => {
      const input = event.currentTarget
      const file = input.files?.[0]
      if (!file) return
      setBusy(true)
      setMessage('Uploading…')
      try { setMessage(`${await uploadAnswerSheets(file)} answer sheets are ready.`) }
      catch (error) { setMessage(error instanceof Error && !('issues' in error) ? error.message : 'This is not a valid answer key file.') }
      finally { setBusy(false); input.value = '' }
    }} /></label>
    {message && <p role="status">{message}</p>}
  </div>
}

function ImportTest({ volume, close }: { volume?: number; close: () => void }) {
  const owner = useStudy(state => state.owner)
  const [manifest, setManifest] = useState<File>()
  const [media, setMedia] = useState<File[]>([])
  const [cloud, setCloud] = useState(false)
  const [restore, setRestore] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!manifest) return
    setError('')
    setBusy(true)
    try {
      const result = testSchema.safeParse(JSON.parse(await manifest.text()))
      if (!result.success) throw new Error(result.error.issues.slice(0, 8).map(issue => [issue.path.join('.'), issue.message].filter(Boolean).join(' · ')).join(' '))
      const test = result.data
      if (volume && test.book && test.book !== volume) throw new Error(`This test belongs to Cambridge IELTS ${test.book}. Open that volume to import it.`)
      if (volume) test.book = volume
      const images = test.parts.flatMap(part => part.groups.flatMap(group => group.image ? [group.image] : []))
      const needed = new Set([...images, ...(test.audio ? [test.audio] : [])])
      const files = [...needed].map(name => {
        const file = media.find(file => file.name === name)
        if (!file || !file.size) throw new Error(`Add the referenced file “${name}”.`)
        if (images.includes(name) && !/^image\/(png|jpeg|webp|gif|svg\+xml|avif)$/.test(file.type)) throw new Error(`“${name}” must be a supported image.`)
        if (name === test.audio && !file.type.startsWith('audio/')) throw new Error(`“${name}” must be an audio file.`)
        return file
      })
      await saveMaterial(test, files, cloud)
      close()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Import failed. Check the file and try again.')
    } finally {
      setBusy(false)
    }
  }
  function example() {
    const test = originalTests[0]
    const data = { ...test, id: 'example-private-test', title: 'Example imported test' }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'example-test.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <Modal open onChange={open => { if (!open && !busy) close() }} title={volume ? `Import into Cambridge IELTS ${volume}` : 'Import a private test'} description="Add the test JSON and any audio or images it references.">
    <form className="field-stack" onSubmit={submit}>
      <label>Test JSON<input type="file" accept=".json,application/json" required onChange={e => setManifest(e.target.files?.[0])} /></label>
      <label>Audio and images<input type="file" accept="audio/*,image/*" multiple onChange={e => setMedia(Array.from(e.target.files ?? []))} /></label>
      {owner !== 'guest' && <label className="check-label"><input type="checkbox" checked={cloud} onChange={e => setCloud(e.target.checked)} /> Keep a private cloud copy</label>}
      <Button type="button" variant="quiet" className="self-start" size="small" onClick={example}><Download size={15} /> Download example JSON</Button>
      <div className="dialog-actions"><Button disabled={busy} type="submit">{busy ? 'Importing…' : 'Import test'} <Check size={16} /></Button></div>
    </form>
    {owner !== 'guest' && <form className="restore-form" onSubmit={async e => {
      e.preventDefault()
      setError(''); setBusy(true)
      try { await restoreMaterial(restore.trim(), raw => testSchema.parse(raw)); close() }
      catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not restore the test.') }
      finally { setBusy(false) }
    }}><label>Restore a private test<input required value={restore} onChange={e => setRestore(e.target.value)} placeholder="Test ID" /></label><Button type="submit" variant="outline" disabled={busy}>Restore</Button></form>}
    {error && <Notice>{error}</Notice>}
  </Modal>
}
