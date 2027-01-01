import { createClient } from '@supabase/supabase-js'
import Dexie, { type Table } from 'dexie'
import { ZodError } from 'zod'
import { create } from 'zustand'
import { buildAnswerSheets } from './answer-sheets'
import { testSchema, type Attempt, type PracticeTest, type Vocabulary } from './model'
import { originalTests } from './practice-data'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
// Read before the client consumes the sign-in details in the URL.
const authLink = new URLSearchParams(location.hash.slice(1))
export const openedRecoveryLink = authLink.get('type') === 'recovery' && authLink.has('access_token')
export const authLinkError = authLink.get('error_description') ?? ''
export const supabase = url && key ? createClient(url, key, { global: { fetch: fetchWithFreshSession } }) : null

/** A device with a slow clock keeps using an expired session. When the server rejects it, this gets a new one and tries once more. */
async function fetchWithFreshSession(input: RequestInfo | URL, init?: RequestInit) {
  const response = await fetch(input, init)
  const headers = new Headers(init?.headers)
  const used = headers.get('Authorization')
  const address = input instanceof Request ? input.url : String(input)
  if (!supabase || !used || ![400, 401, 403].includes(response.status) || address.includes('/auth/v1/')) return response
  const reason = await response.clone().text().catch(() => '')
  if (!/jwt expired|"?exp\\?"? claim/i.test(reason)) return response
  const { data: { session } } = await supabase.auth.getSession()
  const fresh = session && `Bearer ${session.access_token}` !== used ? session : (await supabase.auth.refreshSession()).data.session
  if (!fresh) return response
  headers.set('Authorization', `Bearer ${fresh.access_token}`)
  return fetch(input, { ...init, headers })
}

export type Preferences = { theme: 'light' | 'dark' | 'system'; textSize: number; split: number; intervals: number[]; reserved: string[]; target: number; marker: string }
export const defaults: Preferences = { theme: 'system', textSize: 17, split: 50, intervals: [1, 3, 7, 14], reserved: [], target: 8.5, marker: '#f2c811' }
type Deleted = { deleted: true }
type Progress = Attempt | Vocabulary | Preferences | Deleted
type Kind = 'attempt' | 'word' | 'settings'
type Entry = {
  owner: string; kind: Kind; id: string; value: Progress; revision: number; pending: number;
}
type Material = { owner: string; id: string; test: PracticeTest; shared: boolean }
type Media = { owner: string; testId: string; name: string; file: Blob }

class StudyDB extends Dexie {
  progress!: Table<Entry>
  materials!: Table<Material, [string, string]>
  media!: Table<Media>
  constructor() {
    super('margin-study')
    this.version(1).stores({
      progress: '[owner+kind+id],owner,[owner+pending]',
      materials: '[owner+id],owner',
      media: '[owner+testId+name],owner',
    })
  }
}
const db = new StudyDB()

type State = {
  owner: string; ready: boolean; attempts: Attempt[]; words: Vocabulary[];
  prefs: Preferences; tests: PracticeTest[]; status: string;
}
export const useStudy = create<State>(() => ({
  owner: 'guest', ready: false, attempts: [], words: [], prefs: defaults, tests: originalTests, status: '',
}))

const sourceBucket = 'study-source-books'
const answersFile = 'cambridge-answers.txt'
let parsedSheets: { raw: string; tests: PracticeTest[] } = { raw: '', tests: [] }

async function cachedSheets(owner: string) {
  const saved = await db.media.get([owner, 'cambridge', answersFile])
  if (!saved) return []
  const raw = await saved.file.text()
  if (raw !== parsedSheets.raw) {
    try { parsedSheets = { raw, tests: buildAnswerSheets(raw) } } catch { return [] }
  }
  return parsedSheets.tests
}

let writes = 0
let writing: Promise<unknown> = Promise.resolve()

async function read(owner: string) {
  let stored: Entry[], materials: Material[], sheets: PracticeTest[], seen: number
  // Reading during a write would put an older answer back on screen, so wait and read again.
  do {
    await writing
    seen = writes
    ;[stored, materials, sheets] = await Promise.all([
      db.progress.where('owner').equals(owner).toArray(),
      db.materials.where('owner').equals(owner).toArray(),
      cachedSheets(owner),
    ])
    if (useStudy.getState().owner !== owner) return
  } while (seen !== writes)
  const entries = stored.filter(entry => !('deleted' in entry.value))
  useStudy.setState({
    ready: true, tests: [...originalTests, ...materials.map(material => material.test), ...sheets],
    attempts: entries.filter(e => e.kind === 'attempt').map(e => e.value as Attempt),
    words: entries.filter(e => e.kind === 'word').map(e => e.value as Vocabulary),
    prefs: { ...defaults, ...(entries.find(e => e.kind === 'settings')?.value as Preferences | undefined) },
  })
}

export async function switchOwner(owner: string) {
  if (owner !== useStudy.getState().owner || !useStudy.getState().ready) {
    useStudy.setState({ owner, ready: false, attempts: [], words: [], tests: originalTests, prefs: defaults, status: '' })
    await read(owner)
    void loadCloudTests().catch(() => {})
    void loadAnswerSheets().catch(() => {})
  }
  queueSync()
}

async function write(kind: Kind, id: string, value: Progress, owner: string) {
  writes += 1
  const saved = db.transaction('rw', db.progress, async () => {
    const previous = await db.progress.get([owner, kind, id])
    await db.progress.put({ owner, kind, id, value, revision: Math.max(Date.now(), (previous?.revision ?? 0) + 1), pending: owner === 'guest' ? 0 : 1 })
  })
  writing = Promise.allSettled([writing, saved])
  await saved
  queueSync()
}

// Deletions stay as markers so that other devices remove the record when they sync.
export function deleteAttempt(id: string) {
  const { owner, attempts } = useStudy.getState()
  useStudy.setState({ attempts: attempts.filter(a => a.id !== id) })
  return write('attempt', id, { deleted: true }, owner)
}

export function deleteWord(id: string) {
  const { owner, words } = useStudy.getState()
  useStudy.setState({ words: words.filter(w => w.id !== id) })
  return write('word', id, { deleted: true }, owner)
}

export function updateAttempt(attempt: Attempt) {
  const { owner, attempts } = useStudy.getState()
  useStudy.setState({ attempts: [...attempts.filter(a => a.id !== attempt.id), attempt] })
  return write('attempt', attempt.id, attempt, owner)
}

export function updateWord(word: Vocabulary) {
  const { owner, words } = useStudy.getState()
  useStudy.setState({ words: [...words.filter(w => w.id !== word.id), word] })
  return write('word', word.id, word, owner)
}

export function updatePrefs(prefs: Partial<Preferences>) {
  const { owner, prefs: current } = useStudy.getState()
  const value = { ...current, ...prefs }
  useStudy.setState({ prefs: value })
  return write('settings', 'preferences', value, owner)
}

let syncTimer: ReturnType<typeof setTimeout>
let syncing = false
export function queueSync(delay = 750) {
  if (!supabase) return
  clearTimeout(syncTimer)
  syncTimer = setTimeout(() => void sync(), delay)
}

async function sync() {
  const { owner } = useStudy.getState()
  if (!supabase || owner === 'guest' || !navigator.onLine) return
  if (syncing) {
    queueSync()
    return
  }
  syncing = true
  useStudy.setState({ status: 'Syncing…' })
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (session?.user.id !== owner) return
    const pending = await db.progress.where('[owner+pending]').equals([owner, 1]).toArray()
    for (const entry of pending) {
      if (useStudy.getState().owner !== owner) return
      const { error } = await supabase.rpc('save_study_progress', {
        record_kind: entry.kind, record_id: entry.id, record_payload: entry.value, record_revision: entry.revision,
      })
      if (error) throw error
      await db.transaction('rw', db.progress, async () => {
        const current = await db.progress.get([owner, entry.kind, entry.id])
        if (current?.revision === entry.revision) await db.progress.update([owner, entry.kind, entry.id], { pending: 0 })
      })
    }
    // Compare revisions first so that each sync downloads only the records that changed elsewhere.
    const local = new Map((await db.progress.where('owner').equals(owner).toArray()).map(e => [`${e.kind}/${e.id}`, e.revision]))
    const changed: Record<Kind, string[]> = { attempt: [], word: [], settings: [] }
    const size = 500
    for (let start = 0; ; start += size) {
      if (useStudy.getState().owner !== owner) return
      const { data, error } = await supabase.from('study_progress').select('kind,id,revision')
        .eq('user_id', owner).order('kind').order('id').range(start, start + size - 1)
      if (error) throw error
      for (const row of data as { kind: Kind; id: string; revision: number }[]) {
        if (Number(row.revision) > (local.get(`${row.kind}/${row.id}`) ?? -1)) changed[row.kind].push(row.id)
      }
      if (data.length < size) break
    }
    const remote: { kind: Kind; id: string; payload: Progress; revision: number }[] = []
    for (const kind of ['attempt', 'word', 'settings'] as const) {
      for (let start = 0; start < changed[kind].length; start += 50) {
        if (useStudy.getState().owner !== owner) return
        const { data, error } = await supabase.from('study_progress').select('kind,id,payload,revision')
          .eq('user_id', owner).eq('kind', kind).in('id', changed[kind].slice(start, start + 50))
        if (error) throw error
        remote.push(...data)
      }
    }
    if (remote.length) await db.transaction('rw', db.progress, async () => {
      for (const record of remote) {
        const current = await db.progress.get([owner, record.kind, record.id])
        if (!current || (!current.pending && Number(record.revision) >= current.revision)) {
          await db.progress.put({ owner, kind: record.kind, id: record.id, revision: Number(record.revision), value: record.payload, pending: 0 })
        }
      }
    })
    if (remote.length) await read(owner)
    if (useStudy.getState().owner === owner) useStudy.setState({ status: 'Synced' })
  } catch {
    if (useStudy.getState().owner === owner) useStudy.setState({ status: 'Saved locally · sync pending' })
    queueSync(30_000)
  } finally {
    syncing = false
  }
}

export async function saveMaterial(test: PracticeTest, files: File[], copyToCloud: boolean) {
  const { owner, tests } = useStudy.getState()
  if (tests.some(item => item.id === test.id)) throw new Error('This test ID already exists. Use a new ID for another version.')
  const paths = files.map(file => ({ file, path: `${owner}/${test.id}/${file.name}` }))
  if (copyToCloud) {
    if (!supabase || owner === 'guest') throw new Error('Sign in before saving a private cloud copy.')
    const storage = supabase.storage.from('private-materials')
    for (const { path, file } of paths) {
      const { error } = await storage.upload(path, file, { upsert: true })
      if (error) throw error
    }
    const { error } = await storage.upload(`${owner}/${test.id}/test.json`, new Blob([JSON.stringify(test)], { type: 'application/json' }), { upsert: true })
    if (error) throw error
  }
  await db.transaction('rw', db.materials, db.media, async () => {
    await db.materials.add({ owner, id: test.id, test, shared: copyToCloud })
    await db.media.bulkPut(files.map(file => ({ owner, testId: test.id, name: file.name, file })))
  })
  await read(owner)
}

export async function loadAnswerSheets() {
  const { owner } = useStudy.getState()
  if (!supabase || owner === 'guest' || !navigator.onLine) return
  const { data, error } = await supabase.storage.from(sourceBucket).download(answersFile)
  if (error) throw error
  const saved = await db.media.get([owner, 'cambridge', answersFile])
  if (saved && await saved.file.text() === await data.text()) return
  await db.media.put({ owner, testId: 'cambridge', name: answersFile, file: data })
  await read(owner)
}

/** Owner only: the storage policies reject anyone else. */
export async function uploadAnswerSheets(file: File) {
  if (!supabase) return 0
  const raw = await file.text()
  const { length } = buildAnswerSheets(raw)
  const { error } = await supabase.storage.from(sourceBucket).upload(answersFile, new Blob([raw], { type: 'text/plain' }), { upsert: true, contentType: 'text/plain' })
  if (error) throw error
  await loadAnswerSheets()
  return length
}

/** Downloads a source book or recording once, then opens the copy kept on this device. */
export async function loadSourceFile(name: string) {
  const { owner } = useStudy.getState()
  const saved = await db.media.get([owner, 'cambridge', name])
  if (saved) return saved.file
  if (!supabase || owner === 'guest') throw new Error('Sign in to open this file.')
  const { data, error } = await supabase.storage.from(sourceBucket).download(name)
  if (error) throw error
  // A full disk should not stop the file from opening.
  await db.media.put({ owner, testId: 'cambridge', name, file: data }).catch(() => {})
  return data
}

export const loadSourcePdf = (volume: number) => loadSourceFile(`cambridge-${volume}.pdf`)

export async function deleteMaterial(id: string) {
  const { owner } = useStudy.getState()
  const material = await db.materials.get([owner, id])
  if (!material) return
  if (material.shared) {
    if (!supabase || !navigator.onLine) throw new Error('Connect to the internet to delete the cloud copy of this test.')
    const storage = supabase.storage.from('private-materials')
    const directory = `${owner}/${id}`
    const { data: files, error } = await storage.list(directory, { limit: 1000 })
    if (error) throw error
    if (files.length) {
      const { error } = await storage.remove(files.map(file => `${directory}/${file.name}`))
      if (error) throw error
      // Storage reports success even when a policy blocks the deletion.
      const { data: left, error: checkError } = await storage.list(directory, { limit: 1 })
      if (checkError) throw checkError
      if (left.length) throw new Error('The cloud copy could not be deleted. Ask the study owner to apply the latest database migration.')
    }
  }
  await db.transaction('rw', db.materials, db.media, async () => {
    await db.materials.delete([owner, id])
    await db.media.where('owner').equals(owner).and(item => item.testId === id).delete()
  })
  await read(owner)
}

async function guestRecords(owner: string) {
  const [guest, existing] = await Promise.all([
    db.progress.where('owner').equals('guest').and(entry => entry.kind !== 'settings' && !('deleted' in entry.value)).toArray(),
    db.progress.where('owner').equals(owner).toArray(),
  ])
  const known = new Set(existing.map(entry => `${entry.kind}/${entry.id}`))
  return guest.filter(entry => !known.has(`${entry.kind}/${entry.id}`))
}

export async function countGuestRecords() {
  const { owner } = useStudy.getState()
  return owner === 'guest' ? 0 : (await guestRecords(owner)).length
}

/** Copies guest sessions, words, and imported tests into the signed-in workspace. The guest copy stays. */
export async function copyGuestProgress() {
  const { owner } = useStudy.getState()
  if (owner === 'guest') return
  await db.transaction('rw', db.progress, db.materials, db.media, async () => {
    const entries = await guestRecords(owner)
    await db.progress.bulkPut(entries.map(entry => ({ ...entry, owner, pending: 1 })))
    for (const material of await db.materials.where('owner').equals('guest').toArray()) {
      if (await db.materials.get([owner, material.id])) continue
      await db.materials.add({ ...material, owner, shared: false })
      const media = await db.media.where('owner').equals('guest').and(item => item.testId === material.id).toArray()
      await db.media.bulkPut(media.map(item => ({ ...item, owner })))
    }
  })
  await read(owner)
  queueSync()
}

const testDirectory = /^[a-zA-Z0-9_-]{1,80}$/

export async function loadCloudTests() {
  const { owner } = useStudy.getState()
  if (!supabase || owner === 'guest' || !navigator.onLine) return
  const { data: { session } } = await supabase.auth.getSession()
  if (session?.user.id !== owner) return
  const storage = supabase.storage.from('private-materials')
  const cached = await db.materials.where('owner').equals(owner).primaryKeys()
  const existing = new Set([...originalTests.map(test => test.id), ...cached.map(([, id]) => id)])
  const pageSize = 100
  let found = false
  for (let offset = 0; useStudy.getState().owner === owner; offset += pageSize) {
    const { data, error } = await storage.list(owner, { limit: pageSize, offset, sortBy: { column: 'name', order: 'asc' } })
    if (error) throw error
    for (const folder of data) {
      const id = folder.name
      if (folder.id || !testDirectory.test(id) || existing.has(id)) continue
      if (useStudy.getState().owner !== owner) break
      const { data: manifest } = await storage.download(`${owner}/${id}/test.json`)
      if (!manifest) continue
      try {
        const test = testSchema.parse(JSON.parse(await manifest.text()))
        if (test.id !== id) continue
        await db.transaction('rw', db.materials, async () => {
          if (await db.materials.get([owner, id])) return
          await db.materials.add({ owner, id, test, shared: true })
          found = true
        })
      } catch (error) {
        if (!(error instanceof SyntaxError || error instanceof ZodError)) throw error
      }
    }
    if (data.length < pageSize) break
  }
  if (found) await read(owner)
}

export async function restoreMaterial(id: string, parse: (raw: unknown) => PracticeTest) {
  const { owner, tests } = useStudy.getState()
  if (!supabase || owner === 'guest') throw new Error('Sign in to restore private material.')
  if (!testDirectory.test(id)) throw new Error('Enter a valid test ID.')
  if (tests.some(test => test.id === id)) throw new Error('This test is already available on this device.')
  const storage = supabase.storage.from('private-materials')
  const { data, error } = await storage.download(`${owner}/${id}/test.json`)
  if (error) throw error
  const test = parse(JSON.parse(await data.text()))
  if (test.id !== id) throw new Error('The stored test ID did not match.')
  await db.materials.add({ owner, id, test, shared: true })
  await read(owner)
}

export async function resolveMedia(owner: string, testId: string, name: string) {
  if (originalTests.some(t => t.id === testId)) return new URL(name, new URL(import.meta.env.BASE_URL, location.href)).href
  if (useStudy.getState().tests.find(t => t.id === testId)?.sheet) return URL.createObjectURL(await loadSourceFile(name))
  const local = await db.media.get([owner, testId, name])
  if (local) return URL.createObjectURL(local.file)
  const material = await db.materials.get([owner, testId])
  if (!material?.shared || !supabase) throw new Error('The referenced file is unavailable on this device.')
  const { data, error } = await supabase.storage.from('private-materials').download(`${owner}/${testId}/${name}`)
  if (error) throw error
  await db.media.put({ owner, testId, name, file: data })
  return URL.createObjectURL(data)
}
