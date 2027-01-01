import { createHash, randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const codePath = 'private/owner-setup.txt'
const sqlPath = 'private/owner-setup.sql'
await mkdir('private', { recursive: true })
try {
  await writeFile(codePath, randomBytes(32).toString('base64url') + '\n', { flag: 'wx', mode: 0o600 })
} catch (error) {
  if (error.code !== 'EEXIST') throw error
}
const code = (await readFile(codePath, 'utf8')).trim()
if (!/^[A-Za-z0-9_-]{43}$/.test(code)) throw new Error('The existing setup code has an invalid format.')
const digest = createHash('sha256').update(code).digest('hex')
const sql = `insert into public.study_owner_setup(code_digest)
select '${digest}'
where not exists (select 1 from public.study_members where is_admin)
on conflict (singleton) do nothing;
`
await writeFile(sqlPath, sql, { mode: 0o600 })
console.log(`Run ${sqlPath} once and keep ${codePath} private.`)
