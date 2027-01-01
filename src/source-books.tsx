import { useEffect, useState } from 'react'
import { ArrowUpRight, BookOpen, FileText } from 'lucide-react'
import { needsPdfPages, PdfPages } from './pdf-pages'
import { loadSourcePdf, supabase, useStudy } from './persistence'
import { Button, Notice } from './ui'

export type SourceBook = { volume: number; pages: number; text_pages: number }

export function useSourceBooks(enabled: boolean) {
  const owner = useStudy(state => state.owner)
  const [result, setResult] = useState<{ owner: string; books: SourceBook[]; error?: string }>()
  useEffect(() => {
    if (!enabled || !supabase || owner === 'guest') return
    let active = true
    const load = async () => {
      try {
        const { data, error } = await supabase!.from('study_source_books').select('volume,pages,text_pages').order('volume')
        if (active) setResult({ owner, books: data ?? [], error: error ? 'Could not load the source library.' : undefined })
      } catch {
        if (active) setResult({ owner, books: [], error: 'Could not load the source library.' })
      }
    }
    void load()
    window.addEventListener('online', load)
    return () => { active = false; window.removeEventListener('online', load) }
  }, [enabled, owner])
  const visible = result?.owner === owner ? result : undefined
  return { owner, books: visible?.books ?? [], error: visible?.error }
}

export function BookSource({ volume, book, owner, error }: { volume: number; book?: SourceBook; owner: string; error?: string }) {
  const [document, setDocument] = useState<File>()
  const [loading, setLoading] = useState(false)
  const [failure, setFailure] = useState('')
  const [src, setSrc] = useState('')
  useEffect(() => {
    if (!document) return
    const link = URL.createObjectURL(document)
    setSrc(link)
    return () => URL.revokeObjectURL(link)
  }, [document])

  async function openPdf() {
    if (!supabase) return
    setLoading(true)
    setFailure('')
    try {
      setDocument(new File([await loadSourcePdf(volume)], `Cambridge IELTS ${volume} Academic.pdf`, { type: 'application/pdf' }))
    } catch {
      setFailure('The PDF could not be opened. Try again when you are connected.')
    } finally {
      setLoading(false)
    }
  }

  if (!book && owner !== 'guest' && !error) return null
  return <section className="panel book-source">
    <header className="panel-header">
      <div>
        <div className="section-heading"><BookOpen size={17} /><h2>Source book</h2></div>
        {book && <p className="muted">{book.pages} PDF pages</p>}
        {!book && owner === 'guest' && <p className="muted">Use your approved account to access source books.</p>}
      </div>
      {owner === 'guest' ? <Button asChild variant="outline" size="small"><a href={`#signin/library/${volume}`}>Sign in</a></Button> : book && (src
        ? <Button asChild variant="outline" size="small"><a href={src} target="_blank" rel="noreferrer">Open in new tab <ArrowUpRight size={15} /></a></Button>
        : <Button onClick={() => void openPdf()} disabled={loading} size="small"><FileText size={15} /> {loading ? 'Loading PDF…' : 'Open PDF'}</Button>)}
    </header>
    {(failure || error) && <Notice>{failure || error}</Notice>}
    {needsPdfPages ? document && <div className="book-pdf"><PdfPages file={document} /></div>
      : src && <iframe className="book-pdf" src={src} title={`Cambridge IELTS ${volume} Academic PDF`} />}
  </section>
}

/** The book beside an answer sheet, opened at the page where the current part starts. */
export function SheetSource({ volume, page }: { volume: number; page: number }) {
  const [book, setBook] = useState<Blob>()
  const [src, setSrc] = useState('')
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let link = ''
    let done = false
    setFailed(false)
    loadSourcePdf(volume).then(file => {
      if (done) return
      const pdf = new Blob([file], { type: 'application/pdf' })
      link = URL.createObjectURL(pdf)
      setBook(pdf)
      setSrc(link)
    }).catch(() => { if (!done) setFailed(true) })
    return () => { done = true; if (link) URL.revokeObjectURL(link) }
  }, [volume, tries])
  const target = `${src}#navpanes=0&view=FitH&page=${page}`
  return <section className="sheet-source" aria-label="Source book">
    <header><span>Cambridge IELTS {volume} · PDF page {page}</span>{src && <a className="inline-link" href={target} target="_blank" rel="noreferrer">Open in new tab <ArrowUpRight size={14} /></a>}</header>
    {failed ? <div className="empty-inline"><p>The book could not be opened. Check your connection.</p><Button size="small" variant="outline" onClick={() => setTries(tries + 1)}>Try again</Button></div>
      : needsPdfPages && book ? <PdfPages file={book} page={page} />
        : src ? <iframe key={target} src={target} title={`Cambridge IELTS ${volume} PDF`} /> : <p className="empty-inline" role="status">Loading PDF…</p>}
  </section>
}

/** Plays a recording the learner already has on this device. Nothing is uploaded. */
export function SheetAudio() {
  const [src, setSrc] = useState('')
  useEffect(() => () => { if (src) URL.revokeObjectURL(src) }, [src])
  return <section className="audio-desk sheet-audio" aria-label="Listening audio">
    <label>Recording from this device <input type="file" accept="audio/*" onChange={event => {
      const file = event.target.files?.[0]
      setSrc(file ? URL.createObjectURL(file) : '')
    }} /></label>
    {src && <audio controls src={src} />}
  </section>
}
