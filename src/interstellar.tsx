import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { Button } from './ui'

/** A four-slab robot in the spirit of TARS. The outer slabs step forward when its button is hovered. */
export function Tars({ size = 22 }: { size?: number }) {
  return <svg className="tars" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true">
    <g className="tars-step"><rect x="2.5" y="3" width="4.4" height="18" rx=".7" /><path d="M2.5 15h4.4" /></g>
    <rect x="6.9" y="3" width="10.2" height="18" rx=".7" />
    <path d="M12 9.6V21M6.9 9.6h10.2" />
    <path className="tars-screen" d="M8.9 5.4h6.2v2.2H8.9z" fill="currentColor" stroke="none" />
    <g className="tars-step tars-step-late"><rect x="17.1" y="3" width="4.4" height="18" rx=".7" /><path d="M17.1 15h4.4" /></g>
  </svg>
}

// The label blocks its soundtrack from YouTube players on other sites, so this uses Spotify. It is contacted only after the player is opened.
const soundtrack = 'https://open.spotify.com/embed/album/3B61kSKTxlY36cYgzvf3cP'

/** Plays the learner's own music files in a loop. They never leave this device. */
function OwnMusic() {
  const [files, setFiles] = useState<File[]>([])
  const [track, setTrack] = useState(0)
  const [src, setSrc] = useState('')
  const file = files[track]
  useEffect(() => {
    if (!file) return
    const link = URL.createObjectURL(file)
    setSrc(link)
    return () => URL.revokeObjectURL(link)
  }, [file])
  return <div className="own-music">
    {src && <audio src={src} controls autoPlay loop={files.length === 1} onEnded={() => setTrack((track + 1) % files.length)} />}
    <label>{src ? file.name : 'Spotify plays previews unless you are signed in. Or play your own files:'}<input type="file" accept="audio/*" multiple onChange={event => { setFiles([...event.target.files ?? []]); setTrack(0) }} /></label>
  </div>
}

export function Soundtrack() {
  const [open, setOpen] = useState(false)
  const [shift, setShift] = useState({ x: 0, y: 0 })
  const panel = useRef<HTMLElement>(null)
  const grab = useRef<{ x: number; y: number } | undefined>(undefined)

  function move(dx: number, dy: number) {
    const box = panel.current?.getBoundingClientRect()
    if (!box) return
    const inside = (by: number, start: number, end: number, limit: number) => Math.min(Math.max(by, 8 - start), Math.max(8 - start, limit - 8 - end))
    setShift(({ x, y }) => ({ x: x + inside(dx, box.left, box.right, innerWidth), y: y + inside(dy, box.top, box.bottom, innerHeight) }))
  }

  return <>
    <Button className="soundtrack-toggle" size="small" variant="outline" aria-expanded={open} onClick={() => { setOpen(!open); setShift({ x: 0, y: 0 }) }}><Tars size={17} /> {open ? 'Stop music' : 'Play music'}</Button>
    {open && <section ref={panel} className="soundtrack" aria-label="Interstellar soundtrack" style={{ translate: `${shift.x}px ${shift.y}px` }}>
      <header tabIndex={0} role="group" aria-label="Move the player with the arrow keys"
        onPointerDown={e => {
          if ((e.target as HTMLElement).closest('button')) return
          e.currentTarget.setPointerCapture(e.pointerId)
          grab.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerMove={e => {
          if (!grab.current) return
          move(e.clientX - grab.current.x, e.clientY - grab.current.y)
          grab.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerUp={() => { grab.current = undefined }}
        onPointerCancel={() => { grab.current = undefined }}
        onKeyDown={e => {
          const step = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[e.key]
          if (step && e.target === e.currentTarget) { e.preventDefault(); move(step[0], step[1]) }
        }}>
        <span><Tars size={16} /> Interstellar · Hans Zimmer</span>
        <Button size="icon" variant="quiet" aria-label="Stop music and close" onClick={() => setOpen(false)}><X size={15} /></Button>
      </header>
      <iframe src={soundtrack} title="Interstellar soundtrack on Spotify" allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin" />
      <OwnMusic />
    </section>}
  </>
}

export function Footer() {
  return <footer className="app-footer">
    <Tars size={26} />
    <div>
      <p className="app-footer-title">Inspired by Interstellar</p>
      <p>Murphy’s law, the way Cooper tells it: whatever can happen, will happen. Your target band can too, so keep going.</p>
      <p><small>A fan-made study project, not affiliated with the film.</small></p>
    </div>
  </footer>
}
