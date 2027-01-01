import { useEffect, useRef, useState } from 'react'
import { ZoomIn, ZoomOut } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { loadSourcePdf } from './persistence'
import { Button } from './ui'

const agent = navigator.userAgent
/** iPads, iPhones and Android browsers show only the first page of an embedded PDF, or nothing. */
export const needsPdfPages = navigator.pdfViewerEnabled === false || /iPad|iPhone|Android/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)

const zooms = [1, 1.25, 1.5, 2, 2.5]
// Safari refuses to draw a canvas with more pixels than this.
const largestCanvas = 16_000_000

async function openPdf(file: Blob) {
  const [pdfjs, data] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.min.mjs'), file.arrayBuffer()])
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  return pdfjs.getDocument({ data, wasmUrl: new URL('pdf/', new URL(import.meta.env.BASE_URL, location.href)).href })
}

// The pictures of one book share a single open copy of it.
let opened: { volume: number; pdf: Promise<PDFDocumentProxy> } | undefined
function bookPdf(volume: number) {
  if (opened?.volume !== volume) {
    void opened?.pdf.then(pdf => pdf.loadingTask.destroy()).catch(() => {})
    const pdf = loadSourcePdf(volume).then(openPdf).then(task => task.promise)
    opened = { volume, pdf }
    pdf.catch(() => { if (opened?.pdf === pdf) opened = undefined })
  }
  return opened!.pdf
}

/** A map or diagram cut out of a source book page. */
export function BookPicture({ volume, page, box, alt }: { volume: number; page: number; box: number[]; alt: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(false)
  const [left, top, right, bottom] = box
  useEffect(() => {
    let done = false
    let drawing: { cancel: () => void } | undefined
    void (async () => {
      const sheet = await (await bookPdf(volume)).getPage(page)
      const target = canvas.current
      if (done || !target) return
      const base = sheet.getViewport({ scale: 1 })
      const scale = 1500 / (base.width * (right - left))
      const viewport = sheet.getViewport({ scale, offsetX: -left * base.width * scale, offsetY: -top * base.height * scale })
      target.width = 1500
      target.height = Math.round(base.height * (bottom - top) * scale)
      const task = sheet.render({ canvas: target, viewport })
      drawing = task
      await task.promise
    })().catch(() => { if (!done) setFailed(true) })
    return () => { done = true; drawing?.cancel() }
  }, [volume, page, left, top, right, bottom])
  return failed ? <p className="empty-inline" role="alert">This picture could not be loaded: {alt}</p> : <canvas ref={canvas} className="book-picture" role="img" aria-label={alt} />
}

export function PdfPages({ file, page = 1 }: { file: Blob; page?: number }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>()
  const [ratio, setRatio] = useState(1.414)
  const [failed, setFailed] = useState(false)
  const [zoom, setZoom] = useState(0)
  const scroller = useRef<HTMLDivElement>(null)
  const position = useRef({ page, offset: 0 })

  useEffect(() => {
    let done = false
    let close: (() => unknown) | undefined
    void (async () => {
      const task = await openPdf(file)
      close = () => task.destroy()
      if (done) { close(); return }
      const loaded = await task.promise
      const size = (await loaded.getPage(1)).getViewport({ scale: 1 })
      if (done) return
      setRatio(size.height / size.width)
      setPdf(loaded)
    })().catch(() => { if (!done) setFailed(true) })
    return () => { done = true; void close?.() }
  }, [file])

  useEffect(() => { position.current = { page, offset: 0 } }, [page])

  // Draws the pages near the visible area and clears the rest, so a long scanned book does not fill the memory.
  useEffect(() => {
    const root = scroller.current
    if (!pdf || !root) return
    const drawing = new Map<Element, { cancel: () => void }>()
    async function draw(slot: HTMLElement) {
      const sheet = await pdf!.getPage(Number(slot.dataset.page))
      const base = sheet.getViewport({ scale: 1 })
      slot.style.aspectRatio = `${base.width} / ${base.height}`
      if (!drawing.has(slot)) return
      const width = slot.clientWidth * Math.min(devicePixelRatio || 1, 2)
      const scale = Math.min(width / base.width, Math.sqrt(largestCanvas / (base.width * base.height)))
      const canvas = document.createElement('canvas')
      const viewport = sheet.getViewport({ scale })
      canvas.width = Math.floor(viewport.width)
      canvas.height = Math.floor(viewport.height)
      const task = sheet.render({ canvas, viewport })
      drawing.set(slot, task)
      await task.promise
      slot.replaceChildren(canvas)
    }
    const observer = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting && !drawing.has(target)) {
          drawing.set(target, { cancel: () => {} })
          void draw(target as HTMLElement).catch(() => {})
        } else if (!isIntersecting && drawing.has(target)) {
          drawing.get(target)!.cancel()
          drawing.delete(target)
          const canvas = target.querySelector('canvas')
          // Safari frees canvas memory only once the canvas is empty.
          if (canvas) { canvas.width = 0; canvas.remove() }
        }
      }
    }, { root, rootMargin: '60% 0px' })
    const slots = [...root.querySelectorAll<HTMLElement>('[data-page]')]
    for (const slot of slots) observer.observe(slot)
    const { page: current, offset } = position.current
    const start = slots[current - 1]
    if (start) root.scrollTop = start.offsetTop + offset * start.offsetHeight
    return () => {
      observer.disconnect()
      for (const task of drawing.values()) task.cancel()
      for (const slot of slots) slot.replaceChildren()
    }
  }, [pdf, page, zoom])

  if (failed) return <p className="empty-inline" role="alert">This PDF could not be shown here. Open it in a new tab.</p>
  return <div className="pdf-pages">
    <div className="pdf-zoom">
      <Button size="icon" variant="outline" aria-label="Zoom out" disabled={!zoom} onClick={() => setZoom(zoom - 1)}><ZoomOut size={17} /></Button>
      <Button size="icon" variant="outline" aria-label="Zoom in" disabled={zoom === zooms.length - 1} onClick={() => setZoom(zoom + 1)}><ZoomIn size={17} /></Button>
    </div>
    <div className="pdf-scroll" ref={scroller} tabIndex={0} aria-label="PDF pages" onScroll={event => {
      const root = event.currentTarget
      const slot = [...root.querySelectorAll<HTMLElement>('[data-page]')].findLast(item => item.offsetTop <= root.scrollTop + 1)
      if (slot) position.current = { page: Number(slot.dataset.page), offset: (root.scrollTop - slot.offsetTop) / slot.offsetHeight }
    }}>
      {pdf ? Array.from({ length: pdf.numPages }, (_, index) => <div key={index} data-page={index + 1} style={{ width: `${zooms[zoom] * 100}%`, aspectRatio: 1 / ratio }} />) : <p className="empty-inline" role="status">Loading PDF…</p>}
    </div>
  </div>
}
