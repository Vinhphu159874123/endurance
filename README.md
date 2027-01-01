# Endurance · IELTS practice

Endurance is a local-first Academic Reading and Listening workspace. Try the original full Reading test or short narrated Listening exercise, review mistakes, and track accuracy by question type.

## Start locally

Use Node.js 24.

```sh
npm ci
npm run dev
```

Guest progress and imported material are saved in this browser’s IndexedDB. `npm run build` builds the installable PWA. To check offline behaviour, use `npm run preview`, load the app once, and wait for service worker installation before going offline.

## Enable per-user accounts

1. Create or select a Supabase project. Apply the [progress](supabase/migrations/20270101000000_study.sql), [approval](supabase/migrations/20270101000100_study_approval.sql), [source library](supabase/migrations/20270101000200_cambridge_source_books.sql), and [test deletion](supabase/migrations/20270101000300_delete_private_materials.sql) migrations in order using the SQL Editor or Supabase CLI.
2. Copy `.env.example` to `.env.local`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from the project’s Connect dialog. Restart Vite.
3. In Supabase Auth, enable email and password sign-in. Set the production Site URL and allow the exact local and production app URLs as redirect URLs, including the GitHub Pages project path and trailing slash when applicable. Configure custom SMTP if users outside your Supabase team need confirmation emails. [Supabase email delivery](https://supabase.com/docs/guides/auth/auth-smtp)
4. For a manually approved workspace, turn off Confirm email in **Authentication → Sign In / Providers**. Run `npm run owner:setup` and run the resulting `private/owner-setup.sql` once. Create your account and enter the code from `private/owner-setup.txt` under **Owner setup** on the approval screen. Keep the text file private. The code expires when used.
5. Ask your friend to create their own account. Open **Account approvals** as owner and approve the request after checking who submitted it. Your friend can use **Check status** to open their workspace.

Signed-in snapshots sync per attempt or vocabulary entry. If the same record is edited on two devices, the newer revision wins. Guest and signed-in workspaces have separate progress. After signing in, use **Settings → Copy to my account** to bring guest progress over.

Password reset links use the same redirect URLs and email delivery as sign-up confirmation. Without custom SMTP, Supabase sends them only to members of your Supabase team. A signed-in member can change their password in **Settings** without email.

Row-level security restricts progress and the private Storage bucket to each account. The browser uses the publishable key. For an authorized personal copy across devices, choose **Keep a private cloud copy** on import. Endurance loads saved tests when you sign in on another device. You can also restore a test by ID from the import dialog. Imported media is cached as it is opened.

## Add authorized test material

The library records Cambridge IELTS Academic volumes 12–21. Use your own authorized files. Keep PDFs, answer keys, extracted text, and audio under the ignored `private/` directory. Include only material you have permission to share in any deployment.

Approved members can open preloaded PDFs from each volume in **Test library → Cambridge catalog**. The shared source catalog is stored in PostgreSQL and files live in the private `study-source-books` bucket. A source PDF is ready to read as uploaded. Exam and learning modes use separately structured tests.

```sh
npm run extract -- private/reading.pdf
npm run extract -- private/reading.docx private/reading-from-docx.txt
```

The PDF extractor preserves page boundaries and flags pages with no embedded text. Run OCR on your private scan first if needed, then check the extracted text against the source. Tables, diagrams, and multi-column passages need a layout check. The DOCX extractor produces raw text.

1. In **Test library → Import test**, download the example JSON as a template. The schema lives in [src/model.ts](src/model.ts).
2. Structure the extracted material into the fields in the template. Supply the real question numbers. A Multiple Answers question takes one number for each answer to select, so “Questions 21 and 22, choose TWO” is a single entry with `number` 21 and `select` 2, and the next entry is 23. Add group instructions, answer keys, accepted variants, and attribution. Choose exact filenames for audio and image references. Add transcript time ranges or evidence when available.
3. Select the JSON and its referenced media in **Import test**. A full test must contain 40 questions in three Reading passages or four Listening parts. A Listening test uses one continuous recording, including any preparation intervals, with `minutes` covering the full session and answer-checking time.

## Answer sheets beside a source book

An answer sheet shows the source PDF next to 40 answer boxes with a timer, then scores the attempt and adds it to Performance. The owner opens **Test library → Cambridge catalog → Answer keys for every member** and selects the answer key JSON (format `margin-answers-1`, described in [src/answer-sheets.ts](src/answer-sheets.ts)). It is stored in the private `study-source-books` bucket, so no migration is needed. Keep the file under `private/`.

The first session from a volume downloads its PDF and keeps a copy on the device. Some phone browsers cannot show a PDF inside a page; use **Open in new tab** there.

A Listening sheet can also play its recording. Run [20270101000400_allow_source_recordings.sql](supabase/migrations/20270101000400_allow_source_recordings.sql), upload the recording to `study-source-books` as `cambridge-<volume>-<test>.m4a`, and add `"audio": [0, 448, 854, 1281]` to that test in the answer key file, with the second at which each part starts. Exam mode plays it once; learning mode jumps to the selected part. Without `audio`, each person selects a recording from their own device.

## Share the app

For **GitHub Pages**, create a repository with this project as its root and choose **GitHub Actions** as the Pages source. Add the two Supabase values as repository Actions variables before the [deploy workflow](.github/workflows/pages.yml) runs.

For **Vercel**, import the repository and choose Vite. Set the same two environment variables in the project and deploy. The app uses hash routing, so direct links work on static hosting.

Share the hosted app URL with your friend. Each person can sign in and import the material they are authorized to use.

## Sources

- [Cambridge English IELTS preparation](https://www.cambridgeenglish.org/exams-and-tests/ielts/preparation/)
- [Edition list supplied for the catalog](https://onthiielts.com.vn/tron-bo-cambridge-practice-tests-for-ielts/)
- [IELTS band scoring guidance](https://ielts.org/take-a-test/your-results/ielts-scoring-in-detail)
