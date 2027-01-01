import { useMemo, useState } from 'react'
import { Activity, ArrowDownRight, ArrowRight, ArrowUpRight, BookOpen, Clock3, Focus, Headphones, LibraryBig, Target } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { type Attempt, type PracticeTest, type QuestionType, type Skill, earned } from './model'
import { insightRows, nextTip, reviewQueue, weaknesses } from './insights'
import { useStudy } from './persistence'
import { Button, PageHeading } from './ui'

const samples = [
  { name: 'Sentence Completion', accuracy: 95 },
  { name: 'True / False / Not Given', accuracy: 92 },
  { name: 'Multiple Choice', accuracy: 85 },
  { name: 'Matching Information', accuracy: 72 },
  { name: 'Matching Headings', accuracy: 58 },
] satisfies { name: QuestionType; accuracy: number }[]

const pct = (n: number) => `${Math.round(n)}%`
type OnStart = (test: PracticeTest, mode: 'Exam' | 'Learning', type?: QuestionType) => void

export function Dashboard({ onStart, verbose = false, showSignIn = false }: { onStart: OnStart; verbose?: boolean; showSignIn?: boolean }) {
  const { attempts, tests, words, prefs } = useStudy()
  const [skill, setSkill] = useState<Skill>('Reading')
  const scores = useMemo(() => insightRows(attempts, tests), [attempts, tests])
  const skillScores = scores.filter(score => score.test.skill === skill)
  const actual = weaknesses(scores, skill)
  const illustrative = !verbose && !actual.length && skill === 'Reading'
  const metrics = illustrative ? samples : actual
  const open = tests.filter(test => test.skill === skill && !prefs.reserved.includes(test.id) && !prefs.reserved.includes(`book-${test.book}`))
  const practice = open[0]
  const weakness = [...metrics].reverse().find(row => row.accuracy < 100)
  const target = weakness && open.find(test => test.parts.some(part => part.groups.some(g => g.type === weakness.name)))
  const accuracy = actual.length ? actual.reduce((sum, row) => sum + row.right, 0) / actual.reduce((sum, row) => sum + row.total, 0) * 100 : null
  const attemptsWithBand = skillScores.filter(s => s.estimated != null && s.unseen)
  const latest = attemptsWithBand.at(-1)?.estimated ?? null
  const dueQuestions = [...reviewQueue(scores, prefs.intervals).values()].filter(entry => entry.due <= Date.now()).length
  const dueWords = words.filter(word => word.due <= Date.now()).length
  const unfinished = [...attempts].reverse().find(a => !a.submitted && tests.some(t => t.id === a.testId))
  const resumeTest = unfinished && tests.find(t => t.id === unfinished.testId)
  return <>
    <PageHeading title={verbose ? 'Performance analytics' : 'Study dashboard'} subtitle={verbose ? 'Track what changes with timing, question type, and a second look.' : 'See where you’re improving and what to practise next.'} actions={!verbose && <>
      <Button variant="outline" asChild><a href="#library"><LibraryBig size={16} /> Test library</a></Button>
      {showSignIn && <Button asChild><a href="#signin">Sign in</a></Button>}
    </>} />
    {!verbose && <div className="practice-banner">
      <div>
        <div className="feature-label"><BookOpen size={15} /> {resumeTest ? `${resumeTest.skill} · In progress` : 'Academic Reading · Practice set'}</div>
        <h2>{resumeTest?.title ?? 'Your next practice session'}</h2>
        <p>{resumeTest && unfinished ? `${Object.values(unfinished.answers).filter(x => Array.isArray(x) ? x.length : x.trim()).length} of ${unfinished.questionIds.length} answered` : '3 passages · 40 questions · 60 minutes'}</p>
      </div>
      <div className="practice-banner-action">
        {unfinished ? <Button asChild><a href={`#attempt/${unfinished.id}`}>Resume session <ArrowRight size={17} /></a></Button>
          : <Button onClick={() => onStart(tests.find(t => t.id === 'original-reading-01')!, 'Exam')}>Start Reading <ArrowRight size={17} /></Button>}
      </div>
    </div>}
    <div className="dashboard-grid">
      <section className="panel weaknesses" aria-labelledby="weakness-title">
        <header className="panel-header">
          <div className="section-heading"><Activity size={19} /><h2 id="weakness-title">Weakness dashboard</h2></div>
          <div className="segmented" aria-label="Skill">
            {(['Reading', 'Listening'] as const).map(item => <button key={item} type="button" onClick={() => setSkill(item)} aria-pressed={item === skill}>{item}</button>)}
          </div>
        </header>
        <div className="metrics">
          <div><span>{skill} accuracy</span><strong>{illustrative ? '82.5%' : accuracy == null ? '—' : pct(accuracy)}</strong></div>
          <div><span>Estimated band</span><strong>{illustrative ? '7.5' : latest?.toFixed(1) ?? '—'}</strong></div>
          {illustrative && <span className="sample-label">Sample data</span>}
        </div>
        <div className="weakness-body">
          <h3>Accuracy by question type</h3>
          {metrics.length ? metrics.map(row => <div className="accuracy-row" key={row.name}>
            <div><span>{row.name}</span><strong>{pct(row.accuracy)}</strong></div>
            <progress max={100} value={row.accuracy} aria-label={row.name} data-tone={row.accuracy < 65 ? 'low' : row.accuracy < 80 ? 'mid' : 'high'} />
          </div>) : <div className="empty-inline"><p>Complete a {skill.toLowerCase()} session to see accuracy by question type.</p>{practice && <Button size="small" variant="outline" onClick={() => onStart(practice, 'Learning')}>Try {skill.toLowerCase()} <ArrowRight size={15} /></Button>}</div>}
        </div>
      </section>
      <div className="study-sidebar">
        <section className="panel recommendation">
          <div className="section-heading"><Focus size={19} /><h2>What to practise</h2></div>
          {weakness ? <>
            <div className="focus-score"><ArrowDownRight size={16} /> {pct(weakness.accuracy)} accuracy {illustrative && <span>· sample</span>}</div>
            <h3>{weakness.name}</h3>
            <p>{nextTip(weakness.name)}</p>
            {target && <Button variant="outline" onClick={() => onStart(target, 'Learning', weakness.name)}>Practise this type <ArrowRight size={16} /></Button>}
          </> : <p>{metrics.length ? 'Keep testing with fresh questions to see what needs more practice.' : 'Your next practice suggestion will appear after your first session.'}</p>}
        </section>
        <section className="panel study-record">
          <div className="section-heading"><Target size={19} /><h2>Study record</h2></div>
          <dl>
            <div><dt>Sessions completed</dt><dd>{scores.length}</dd></div>
            <div><dt>Study time</dt><dd>{Math.round(scores.reduce((total, s) => total + (s.attempt.elapsed ?? 0), 0) / 60)} min</dd></div>
            <div><dt>Target band</dt><dd><a className="inline-link" href="#settings">{prefs.target.toFixed(1)}</a></dd></div>
            <div><dt>Questions due</dt><dd><a className="inline-link" href="#review/due">{dueQuestions}</a></dd></div>
            <div><dt>Words due</dt><dd><a className="inline-link" href="#vocabulary">{dueWords}</a></dd></div>
          </dl>
          {!verbose && <a className="inline-link" href="#analytics">Performance analytics <ArrowUpRight size={14} /></a>}
        </section>
      </div>
    </div>
    {verbose ? <AnalyticsDetails scores={skillScores} skill={skill} /> : <Recent attempts={attempts} tests={tests} />}
  </>
}

function Recent({ attempts, tests }: { attempts: Attempt[]; tests: PracticeTest[] }) {
  const recent = insightRows(attempts, tests).reverse().slice(0, 4)
  return <section className="panel recent">
    <header className="panel-header"><div className="section-heading"><Clock3 size={18} /><h2>Recent activity</h2></div><a href="#review" className="inline-link">Review center <ArrowUpRight size={14} /></a></header>
    {recent.length ? recent.map(({ attempt, test, raw, total }) => <a className="recent-row" href={`#result/${attempt.id}`} key={attempt.id}>
      {test.skill === 'Reading' ? <BookOpen size={17} /> : <Headphones size={17} />} <strong>{test.title}</strong>
      <span>{attempt.mode}</span><span>{attempt.mode === 'Exam' && !attempt.revealed ? 'Blind review available' : `${raw}/${total}`}</span><ArrowRight size={16} />
    </a>) : <div className="recent-empty">Your completed practice sessions will appear here.</div>}
  </section>
}

function AnalyticsDetails({ scores, skill }: { scores: ReturnType<typeof insightRows>; skill: Skill }) {
  const firstExams = scores.filter(s => s.unseen && s.estimated !== null)
  const chart = firstExams.map(s => ({ date: new Date(s.attempt.submitted!).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), band: s.estimated }))
  const grades = firstExams.flatMap(s => s.estimated == null ? [] : [s.estimated])
  const recent = grades.slice(-5)
  const average = recent.length ? (recent.reduce((sum, value) => sum + value, 0) / recent.length).toFixed(1) : '—'
  const groups = weaknesses(scores, skill)
  const blind = scores.filter(s => s.attempt.blind?.submitted)
  const change = blind.reduce((sum, s) => sum + s.rows.reduce((total, row) => total + earned(row.q, row.group, s.attempt.blind?.answers[row.q.id]), 0) - s.raw, 0)
  const share = (items: typeof scores[number]['rows']) => pct(items.reduce((sum, row) => sum + (row.assisted ? 0 : row.earned), 0) / items.reduce((sum, row) => sum + row.marks, 0) * 100)
  const timing = (timed: boolean) => {
    const rows = scores.filter(s => Boolean(s.attempt.deadline) === timed).flatMap(s => s.rows)
    return rows.length ? share(rows) : '—'
  }
  const rows = scores.flatMap(s => s.rows)
  const parts = [...new Set(rows.map(row => row.index))].sort((a, b) => a - b)
  const errors = new Map<string, number>()
  rows.flatMap(row => row.errors).forEach(error => errors.set(error, (errors.get(error) ?? 0) + 1))
  return <div className="analytics-details">
    <section className="panel detail-panel">
      <h2>{skill} band progression</h2>
      <p className="muted">First attempts on full, unseen exams. Band estimates are indicative.</p>
      <div className="analytics-metrics"><span>Recent average <strong>{average}</strong></span><span>Highest <strong>{grades.length ? Math.max(...grades).toFixed(1) : '—'}</strong></span></div>
      {chart.length ? <div className="chart" role="img" aria-label={`Band progression: ${chart.map(row => `${row.date}, ${row.band}`).join('; ')}`}><ResponsiveContainer width="100%" height={250}><LineChart data={chart} margin={{ left: 0, right: 25, top: 12, bottom: 6 }}>
        <CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="date" tickLine={false} /><YAxis domain={[0, 9]} allowDecimals={false} tickLine={false} /><Tooltip /><Line dataKey="band" stroke="var(--accent)" strokeWidth={3} dot={{ r: 4 }} />
      </LineChart></ResponsiveContainer></div> : <p className="empty-inline">Complete a full unseen exam to start the chart.</p>}
    </section>
    <section className="panel detail-panel">
      <h2>Practice breakdown</h2>
      <dl className="detail-list">
        <div><dt>Timed accuracy</dt><dd>{timing(true)}</dd></div>
        <div><dt>Untimed accuracy</dt><dd>{timing(false)}</dd></div>
        <div><dt>Average blind review change</dt><dd>{blind.length ? `${(change / blind.length).toFixed(1)} answers` : '—'}</dd></div>
        <div><dt>Questions answered with assistance</dt><dd>{rows.filter(row => row.assisted).length}</dd></div>
        <div><dt>Low-confidence answers</dt><dd>{rows.filter(row => row.confidence === 'Low').length}</dd></div>
        <div><dt>Repeat sessions</dt><dd>{scores.filter(s => !s.unseen).length}</dd></div>
        {parts.map(index => {
          const items = rows.filter(row => row.index === index)
          return <div key={index}><dt>{skill === 'Reading' ? 'Passage' : 'Part'} {index + 1} accuracy</dt><dd>{share(items)}</dd></div>
        })}
      </dl>
      {groups.length > 0 && <><h3>Average time by question type</h3><dl className="detail-list">{groups.map(row => <div key={row.name}><dt>{row.name}</dt><dd>{Math.round(row.seconds / row.total)} s</dd></div>)}</dl></>}
      {errors.size > 0 && <><h3>Most frequent errors</h3><dl className="detail-list">{[...errors].sort((a, b) => b[1] - a[1]).map(([error, count]) => <div key={error}><dt>{error}</dt><dd>{count}</dd></div>)}</dl></>}
    </section>
  </div>
}
