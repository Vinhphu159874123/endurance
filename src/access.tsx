import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Check, CircleUserRound, RefreshCw } from 'lucide-react'
import { supabase } from './persistence'
import { Button, Notice, PageHeading } from './ui'

type MemberStatus = 'pending' | 'approved' | 'declined'
type Access = { status: MemberStatus; is_admin: boolean; owner_setup_available: boolean }
type Member = { user_id: string; email: string; status: MemberStatus; is_admin: boolean; requested_at: string }

export function useAccess(userId?: string) {
  const [data, setData] = useState<{ userId: string; access?: Access; error?: string }>()
  const refresh = useCallback(async () => {
    if (!userId || !supabase) return
    const cache = `margin-membership/${userId}`
    if (!navigator.onLine) {
      const saved = localStorage.getItem(cache)
      if (saved) setData({ userId, access: JSON.parse(saved) })
      else setData({ userId, error: 'Connect to the internet to check your account status.' })
      return
    }
    try {
      const { data, error } = await supabase.rpc('get_study_access').maybeSingle()
      if (error) throw error
      if (!data) throw new Error('No account request was found. Sign out and sign in again.')
      const access = data as Access
      localStorage.setItem(cache, JSON.stringify(access))
      setData({ userId, access })
    } catch (error) {
      // Keep an approved session open through a dropped request. The database still checks every read and write.
      const saved = localStorage.getItem(cache)
      setData({ userId, access: saved ? JSON.parse(saved) : undefined, error: error instanceof Error ? error.message : 'Could not check your account status.' })
    }
  }, [userId])
  useEffect(() => {
    if (!userId) return
    void refresh()
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refresh)
    const interval = setInterval(refresh, 15_000)
    return () => {
      window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refresh)
      clearInterval(interval)
    }
  }, [userId, refresh])
  return { ...(data?.userId === userId ? data : undefined), refresh }
}

export function AccessGate({ access, email, error, refresh }: {
  access?: Access; email?: string; error?: string; refresh: () => Promise<void>
}) {
  const [claim, setClaim] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)

  async function claimOwner(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setProblem('')
    try {
      const { error } = await supabase.rpc('claim_study_owner', { setup_code: claim.trim() })
      if (error) {
        setProblem(error.message)
        return
      }
      setClaim('')
      await refresh()
    } catch {
      setProblem('Could not claim ownership. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    try {
      const result = await supabase?.auth.signOut({ scope: 'local' })
      if (result?.error) setProblem(result.error.message)
      else location.hash = 'dashboard'
    } catch {
      setProblem('Could not sign out. Try again.')
    }
  }

  return <section className="panel access-gate">
    <CircleUserRound size={24} />
    <PageHeading title={access?.status === 'declined' ? 'Request declined' : access ? 'Waiting for approval' : 'Checking your account'} subtitle={email} />
    <p>{access?.status === 'declined' ? 'Contact the study owner if you need them to reconsider your request.' : access ? 'The study owner will review your request. Check back after they approve it.' : 'Endurance is checking whether your account has been approved.'}</p>
    {(error || problem) && <Notice>{problem || error}</Notice>}
    <div className="action-row">
      <Button variant="outline" onClick={() => void refresh()}><RefreshCw size={15} /> Check status</Button>
      <Button variant="quiet" onClick={() => void signOut()}>Sign out</Button>
    </div>
    {access?.owner_setup_available && <details className="owner-setup">
      <summary>Owner setup</summary>
      <form className="field-stack" onSubmit={claimOwner}>
        <label>One-time setup code<input type="password" autoComplete="off" value={claim} onChange={event => setClaim(event.target.value)} required /></label>
        <Button type="submit" disabled={busy} className="self-start">{busy ? 'Claiming…' : 'Open owner workspace'}</Button>
      </form>
    </details>}
  </section>
}

export function MemberApprovals() {
  const [members, setMembers] = useState<Member[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')
  const load = useCallback(async () => {
    if (!supabase) return
    try {
      const { data, error } = await supabase.from('study_members').select('user_id,email,status,is_admin,requested_at').order('requested_at', { ascending: false })
      if (error) throw error
      setMembers(data)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not load account requests.')
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { void load() }, [load])

  async function decide(userId: string, decision: 'approved' | 'declined') {
    if (!supabase) return
    setBusyId(userId)
    setError('')
    try {
      const { error } = await supabase.rpc('decide_study_member', { member_id: userId, decision })
      if (error) throw error
      await load()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not update this request.')
    } finally {
      setBusyId('')
    }
  }

  return <>
    <PageHeading title="Account approvals" subtitle="Approve the people you want to admit to the study workspace." actions={<Button variant="outline" onClick={() => void load()}><RefreshCw size={15} /> Refresh requests</Button>} />
    {error && <Notice>{error}</Notice>}
    <section className="panel" aria-label="Account requests">
      {loading ? <p className="empty-inline" role="status">Loading requests…</p> : members.length ? members.map(member => <article className="review-history" key={member.user_id}>
        <CircleUserRound size={18} />
        <div><strong>{member.email}</strong><p>{member.is_admin ? 'Owner' : `${member.status[0].toUpperCase()}${member.status.slice(1)}`} · {new Date(member.requested_at).toLocaleDateString()}</p></div>
        {!member.is_admin && member.status !== 'approved' && <Button size="small" disabled={Boolean(busyId)} onClick={() => void decide(member.user_id, 'approved')}><Check size={15} /> Approve</Button>}
        {!member.is_admin && member.status !== 'declined' && <Button variant="outline" size="small" disabled={Boolean(busyId)} onClick={() => void decide(member.user_id, 'declined')}>{member.status === 'approved' ? 'Revoke' : 'Decline'}</Button>}
      </article>) : <p className="empty-inline">No account requests yet.</p>}
    </section>
  </>
}
