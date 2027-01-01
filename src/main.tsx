import { useEffect, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import type { Session } from '@supabase/supabase-js'
import { BookA, BookOpen, ChartNoAxesCombined, CircleUserRound, ClipboardCheck, FlaskConical, LayoutDashboard, LibraryBig, LogOut, Settings2, UsersRound } from 'lucide-react'
import '@fontsource-variable/atkinson-hyperlegible-next'
import '@fontsource-variable/source-serif-4'
import '@fontsource-variable/bodoni-moda/opsz.css'
import { Footer, Tars } from './interstellar'
import './styles.css'
import { Dashboard } from './dashboard'
import { AccessGate, MemberApprovals, useAccess } from './access'
import type { PracticeTest } from './model'
import { Library, SessionPlan, type Plan } from './library'
import { Result, ReviewCenter, VocabularyBank } from './review'
import { Workspace } from './workspace'
import { MarkColors } from './book-text'
import { ThemeToggle, useTheme } from './theme'
import { authLinkError, copyGuestProgress, countGuestRecords, loadAnswerSheets, loadCloudTests, openedRecoveryLink, queueSync, supabase, switchOwner, updatePrefs, useStudy } from './persistence'
import { Button, Modal, Notice, PageHeading } from './ui'

const navigation = [
  { id: 'dashboard', title: 'Dashboard', icon: LayoutDashboard },
  { id: 'library', title: 'Test library', icon: LibraryBig },
  { id: 'exam', title: 'Exam mode', icon: ClipboardCheck },
  { id: 'learning', title: 'Learning mode', icon: FlaskConical },
  { id: 'review', title: 'Review center', icon: BookOpen },
  { id: 'vocabulary', title: 'Vocabulary bank', icon: BookA },
  { id: 'analytics', title: 'Performance', icon: ChartNoAxesCombined },
  { id: 'settings', title: 'Settings', icon: Settings2 },
] as const
const routeFromHash = () => location.hash.slice(1).split('/').filter(Boolean)
const logo = new URL('endurance.svg', new URL(import.meta.env.BASE_URL, location.href)).href

function App() {
  const { owner, ready, prefs, status, tests, attempts } = useStudy()
  const [route, setRoute] = useState(routeFromHash)
  const [plan, setPlan] = useState<Plan>()
  const [account, setAccount] = useState(Boolean(authLinkError))
  const [linkError, setLinkError] = useState(authLinkError)
  const [recovering, setRecovering] = useState(openedRecoveryLink)
  const [session, setSession] = useState<Session | null>(null)
  const [authReady, setAuthReady] = useState(!supabase)
  const [storageError, setStorageError] = useState('')
  const [routePage = 'dashboard', routeId, returnSection] = route
  const accountRoute = routePage === 'signin' || routePage === 'signup'
  const backToLibrary = accountRoute && routeId === 'library'
  const page = accountRoute ? backToLibrary ? 'library' : 'dashboard' : routePage
  const id = backToLibrary ? returnSection : routeId
  const membership = useAccess(session?.user.id)
  const blocked = session && membership.access?.status !== 'approved'
  const activeOwner = session && !blocked ? session.user.id : 'guest'

  useEffect(() => {
    const routeChanged = () => { setRoute(routeFromHash()); window.scrollTo(0, 0) }
    const sync = () => queueSync(0)
    const reconnect = () => { sync(); void loadCloudTests().catch(() => {}); void loadAnswerSheets().catch(() => {}) }
    window.addEventListener('hashchange', routeChanged)
    window.addEventListener('online', reconnect)
    window.addEventListener('focus', sync)
    const sub = supabase?.auth.onAuthStateChange((event, updated) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      setSession(updated)
      setAuthReady(true)
    })
    return () => {
      sub?.data.subscription.unsubscribe()
      window.removeEventListener('hashchange', routeChanged)
      window.removeEventListener('online', reconnect)
      window.removeEventListener('focus', sync)
    }
  }, [])

  useEffect(() => {
    if (!authReady) return
    void switchOwner(activeOwner).catch(() => setStorageError('Could not open local storage. Check your browser’s site storage settings and reload.'))
  }, [authReady, activeOwner])

  useTheme()

  const attempt = attempts.find(a => a.id === id)
  const test = tests.find(t => t.id === attempt?.testId)
  const active = authReady && !blocked && owner === activeOwner && attempt && test && ((page === 'attempt' && !attempt.submitted) || (page === 'blind' && attempt.blind && !attempt.blind.submitted && !attempt.revealed))
  const start = (test: PracticeTest, mode: AttemptMode, type?: Plan['type']) => setPlan({ test, mode, type })
  return <>
    <a className="skip-link" href="#main-content" onClick={e => { e.preventDefault(); document.getElementById('main-content')?.focus() }}>Skip to content</a>
    {!active && !blocked && <aside className="app-nav">
      <a href="#dashboard" className="brand"><img src={logo} width="40" height="40" alt="" /><span><strong>Endurance</strong><small>VP with Luv</small></span></a>
      <nav aria-label="Main navigation">
        {navigation.map(({ id, title, icon: Icon }) => <a key={id} href={`#${id}`} aria-current={id === page || (id === 'review' && page === 'result') ? 'page' : undefined}><Icon size={18} strokeWidth={1.8} /><span>{title}</span><Tars size={18} /></a>)}
        {membership.access?.is_admin && <a href="#approvals" aria-current={page === 'approvals' ? 'page' : undefined}><UsersRound size={18} strokeWidth={1.8} /><span>Account approvals</span><Tars size={18} /></a>}
      </nav>
      <div className="profile">
        <button type="button" onClick={() => setAccount(true)}>
          <CircleUserRound size={21} strokeWidth={1.6} />
          <span><strong>{session?.user.email ?? 'Guest workspace'}</strong><small>{session ? status || 'Signed in' : supabase ? 'Sign in to sync' : 'Saved on this device'}</small></span>
        </button>
        <ThemeToggle />
      </div>
    </aside>}
    <main id="main-content" tabIndex={-1} className={blocked ? 'gate-main' : active ? 'focused-main' : 'app-main'}>
      {blocked ? <AccessGate access={membership.access} email={session.user.email} error={membership.error} refresh={membership.refresh} />
        : storageError ? <Notice>{storageError}</Notice> : !authReady || !ready || owner !== activeOwner ? <p className="loading" role="status">Opening your workspace…</p>
        : active && test ? <Workspace key={`${owner}/${page}/${attempt.id}`} test={test} attempt={attempt} blind={page === 'blind'} />
          : page === 'dashboard' ? <Dashboard onStart={start} showSignIn={Boolean(supabase && !session)} />
            : page === 'analytics' ? <Dashboard key="analytics" onStart={start} verbose />
              : page === 'library' || page === 'exam' || page === 'learning' ? <Library key={`${page}/${id ?? ''}`} section={page === 'library' ? id : undefined} mode={page === 'exam' ? 'Exam' : page === 'learning' ? 'Learning' : undefined} onPlan={setPlan} isAdmin={membership.access?.is_admin} />
                : page === 'review' ? <ReviewCenter key={id} onPlan={setPlan} initialView={id} />
                  : page === 'vocabulary' ? <VocabularyBank />
                    : page === 'settings' ? <Settings key={owner} session={session} onAccount={() => setAccount(true)} />
                      : page === 'approvals' && membership.access?.is_admin ? <MemberApprovals />
                      : attempt && test && attempt.submitted ? <Result test={test} attempt={attempt} onPlan={setPlan} />
                        : <><PageHeading title="Session unavailable" subtitle="Open the test library or sign in to the account that owns this session." /><Button asChild><a href="#library">Test library</a></Button></>}
      {!active && <Footer />}
    </main>
    {plan && !blocked && <SessionPlan key={`${plan.test.id}/${plan.mode}`} plan={plan} close={() => setPlan(undefined)} />}
    {recovering && session && <Modal title="Choose a new password" description={session.user.email ?? ''} open onChange={open => { if (!open) setRecovering(false) }}>
      <PasswordForm done={() => setRecovering(false)} />
    </Modal>}
    {(account || accountRoute) && authReady && !blocked && !(recovering && session) && <Account key={routePage} session={session} initiallyCreating={routePage === 'signup'} linkError={linkError} close={() => {
      setAccount(false)
      if (linkError) { setLinkError(''); location.hash = 'dashboard' }
      if (accountRoute) location.hash = backToLibrary ? `library/${id ?? ''}` : 'dashboard'
    }} />}
  </>
}
type AttemptMode = Plan['mode']

function PasswordForm({ done }: { done?: () => void }) {
  const [password, setPassword] = useState('')
  const [repeated, setRepeated] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  return <form className="field-stack" onSubmit={async event => {
    event.preventDefault()
    if (!supabase) return
    if (password !== repeated) { setMessage('The passwords don’t match.'); return }
    setBusy(true)
    setMessage('')
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      setPassword('')
      setRepeated('')
      setMessage('Password changed.')
      done?.()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not change the password. Try again.')
    } finally {
      setBusy(false)
    }
  }}>
    <label>New password<input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
    <label>Repeat new password<input type="password" required minLength={8} autoComplete="new-password" value={repeated} onChange={e => setRepeated(e.target.value)} /></label>
    <Button type="submit" className="self-start" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</Button>
    {message && <p role="status">{message}</p>}
  </form>
}

function Account({ session, initiallyCreating, linkError, close }: { session: Session | null; initiallyCreating: boolean; linkError: string; close: () => void }) {
  const [create, setCreate] = useState(initiallyCreating)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState(linkError)
  const [busy, setBusy] = useState(false)
  async function resetPassword() {
    if (!supabase) return
    if (!email.trim()) { setMessage('Enter your email first, then select Forgot password.'); return }
    setBusy(true)
    setMessage('')
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: new URL(location.pathname, location.origin).href })
      if (error) throw error
      setMessage('If this account exists, a reset link is on its way. Open it on this device.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not send the reset link. Try again.')
    } finally {
      setBusy(false)
    }
  }
  async function authenticate(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setMessage('')
    try {
      const credentials = { email: email.trim(), password }
      const result = create ? await supabase.auth.signUp({
        ...credentials, options: { emailRedirectTo: new URL(location.pathname, location.origin).href },
      }) : await supabase.auth.signInWithPassword(credentials)
      if (result.error) throw result.error
      if (result.data.session) close()
      else setMessage('Confirm your email, then return to Endurance to sign in.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not connect. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return <Modal title={session ? 'Your account' : create ? 'Request an account' : 'Sign in'} description={session ? session.user.email ?? 'Signed in' : create ? 'The study owner will review your account request.' : 'Use your approved account to sync progress across devices.'} open onChange={open => { if (!open) close() }}>
    {session ? <div className="dialog-actions"><Button variant="outline" disabled={busy} onClick={async () => {
      setBusy(true)
      const result = await supabase?.auth.signOut({ scope: 'local' })
      setBusy(false)
      if (result?.error) setMessage(result.error.message)
      else { location.hash = 'dashboard'; close() }
    }}><LogOut size={16} /> Sign out</Button></div> : supabase ? <form className="field-stack" onSubmit={authenticate}>
      <label>Email<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label>Password<input type="password" required minLength={create ? 8 : 1} autoComplete={create ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} /></label>
      {!create && <button type="button" className="inline-link self-start" disabled={busy} onClick={() => void resetPassword()}>Forgot password?</button>}
      <div className="dialog-actions"><Button variant="quiet" type="button" onClick={() => { setCreate(!create); setMessage('') }}>{create ? 'Use existing account' : 'Create account'}</Button><Button type="submit" disabled={busy}>{busy ? 'Connecting…' : create ? 'Sign up' : 'Sign in'}</Button></div>
    </form> : <Notice>Cloud login needs a connected Supabase project. You can study with local progress in the guest workspace.</Notice>}
    {message && <Notice>{message}</Notice>}
  </Modal>
}

function Settings({ session, onAccount }: { session: Session | null; onAccount: () => void }) {
  const prefs = useStudy(state => state.prefs)
  const [intervals, setIntervals] = useState(prefs.intervals.join(', '))
  const [status, setStatus] = useState('')
  const [guestCount, setGuestCount] = useState(0)
  const [copyStatus, setCopyStatus] = useState('')
  useEffect(() => { void countGuestRecords().then(setGuestCount).catch(() => {}) }, [])
  async function copyGuest() {
    try {
      await copyGuestProgress()
      setCopyStatus(`${guestCount} guest ${guestCount === 1 ? 'record' : 'records'} copied to your account.`)
      setGuestCount(0)
    } catch {
      setCopyStatus('Could not copy the guest progress. Try again.')
    }
  }
  return <>
    <PageHeading title="Settings" subtitle="Manage your account, reading layout, and study schedule." />
    <div className="settings-grid">
      <section className="panel detail-panel">
        <h2>Appearance</h2>
        <div className="field-stack">
          <label>Theme<select value={prefs.theme} onChange={e => void updatePrefs({ theme: e.target.value as typeof prefs.theme })}><option value="system">Use system setting</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
          <label>Reading text size · {prefs.textSize}px<input type="range" min={14} max={24} value={prefs.textSize} onChange={e => void updatePrefs({ textSize: Number(e.target.value) })} /></label>
          <label>Passage panel width · {prefs.split}%<input type="range" min={28} max={72} value={prefs.split} onChange={e => void updatePrefs({ split: Number(e.target.value) })} /></label>
          <div>Highlight color<MarkColors value={prefs.marker} onPick={marker => void updatePrefs({ marker })} /></div>
        </div>
      </section>
      <section className="panel detail-panel">
        <h2>Study goal</h2>
        <div className="field-stack"><label>Target band<select value={prefs.target} onChange={e => void updatePrefs({ target: Number(e.target.value) })}>{[5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9].map(value => <option key={value} value={value}>{value.toFixed(1)}</option>)}</select></label></div>
        <h2 className="settings-subheading">Review schedule</h2>
        <form className="field-stack" onSubmit={e => {
          e.preventDefault()
          const days = intervals.split(',').map(value => Number(value.trim()))
          if (days.some((value, index) => !Number.isInteger(value) || value < 1 || value > 365 || (index > 0 && value <= days[index - 1]))) {
            setStatus('Enter increasing whole numbers from 1 to 365, separated by commas.')
            return
          }
          void updatePrefs({ intervals: days })
          setStatus('Review intervals saved.')
        }}><label>Intervals in days<input value={intervals} onChange={e => setIntervals(e.target.value)} placeholder="1, 3, 7, 14" /></label><Button type="submit" className="self-start">Save intervals</Button>{status && <p role="status">{status}</p>}</form>
      </section>
      <section className="panel detail-panel">
        <h2>Account</h2>
        <p>{session?.user.email ?? 'Guest progress is saved in this browser.'}</p>
        <Button variant="outline" onClick={onAccount}>{session ? 'Manage account' : 'Sign in'}</Button>
        {guestCount > 0 && <div className="settings-block">
          <h3>Guest progress on this device</h3>
          <p>{guestCount} {guestCount === 1 ? 'session or word' : 'sessions and words'} saved before signing in. Copy them only if they’re yours.</p>
          <Button variant="outline" onClick={() => void copyGuest()}>Copy to my account</Button>
        </div>}
        {copyStatus && <p role="status">{copyStatus}</p>}
        {session && <details className="settings-block"><summary>Change password</summary><PasswordForm /></details>}
      </section>
    </div>
  </>
}

// The saved offline copy opens first. When a newer version has been saved, show it, but never reload during a test.
if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
  let waiting = false
  const show = () => { if (waiting && !/^#(attempt|blind)\//.test(location.hash)) location.reload() }
  navigator.serviceWorker.addEventListener('controllerchange', () => { waiting = true; show() })
  window.addEventListener('hashchange', show)
  // Phones keep a tab open for days, so look again whenever it comes back.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void navigator.serviceWorker.getRegistration().then(found => found?.update()).catch(() => {})
  })
}

createRoot(document.getElementById('root')!).render(<App />)
