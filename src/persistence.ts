import { createClient } from '@supabase/supabase-js'
import Dexie, { type Table } from 'dexie'
import { ZodError } from 'zod'
import { create } from 'zustand'
import { testSchema, type Attempt, type PracticeTest, type Vocabulary } from './model'
import { originalTests } from './practice-data'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const supabase = url && key ? createClient(url, key) : null

export type Preferences = { theme: 'light' | 'dark' | 'system'; textSize: number; split: number; intervals: number[]; reserved: string[] }
export const defaults: Preferences = { theme: 'system', textSize: 17, split: 50, intervals: [1, 3, 7, 14], reserved: [] }
type Progress = Attempt | Vocabulary | Preferences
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

async function read(owner: string) {
  const [entries, materials] = await Promise.all([
    db.progress.where('owner').equals(owner).toArray(),
    db.materials.where('owner').equals(owner).toArray(),
  ])
  if (useStudy.getState().owner !== owner) return
  useStudy.setState({
    ready: true, tests: [...originalTests, ...materials.map(material => material.test)],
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
  }
  queueSync()
}

async function write(kind: Kind, id: string, value: Progress, owner: string) {
  await db.transaction('rw', db.progress, async () => {
    const previous = await db.progress.get([owner, kind, id])
    await db.progress.put({ owner, kind, id, value, revision: Math.max(Date.now(), (previous?.revision ?? 0) + 1), pending: owner === 'guest' ? 0 : 1 })
  })
  queueSync()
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
    const remote: { kind: Kind; id: string; payload: Progress; revision: number }[] = []
    const size = 200
    for (let start = 0; ; start += size) {
      if (useStudy.getState().owner !== owner) return
      const { data, error } = await supabase.from('study_progress').select('kind,id,payload,revision')
        .eq('user_id', owner).order('kind').order('id').range(start, start + size - 1)
      if (error) throw error
      remote.push(...data)
      if (data.length < size) break
    }
    await db.transaction('rw', db.progress, async () => {
      for (const record of remote) {
        const current = await db.progress.get([owner, record.kind, record.id])
        if (!current || (!current.pending && Number(record.revision) >= current.revision)) {
          await db.progress.put({ owner, kind: record.kind, id: record.id, revision: Number(record.revision), value: record.payload, pending: 0 })
        }
      }
    })
    await read(owner)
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
  const local = await db.media.get([owner, testId, name])
  if (local) return URL.createObjectURL(local.file)
  const material = await db.materials.get([owner, testId])
  if (!material?.shared || !supabase) throw new Error('The referenced file is unavailable on this device.')
  const { data, error } = await supabase.storage.from('private-materials').download(`${owner}/${testId}/${name}`)
  if (error) throw error
  await db.media.put({ owner, testId, name, file: data })
  return URL.createObjectURL(data)
}
