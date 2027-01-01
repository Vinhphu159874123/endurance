import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { ArrowUpRight, Minus, X } from 'lucide-react'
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

type Grab = { x: number; y: number; box: DOMRect; shift: { x: number; y: number }; size: { width: number; height: number } }
const edges = [['top', 0, -1], ['right', 1, 0], ['bottom', 0, 1], ['left', -1, 0], ['top-left', -1, -1], ['top-right', 1, -1], ['bottom-left', -1, 1], ['bottom-right', 1, 1]] as const

export function Soundtrack() {
  const [open, setOpen] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [size, setSize] = useState({ width: 300, height: 152 })
  const [shift, setShift] = useState({ x: 0, y: 0 })
  const panel = useRef<HTMLElement>(null)
  const grab = useRef<Grab | undefined>(undefined)
  const pulledTop = useRef(false)
  const slim = size.height === 80
  // Spotify cuts off its controls in a narrow frame, so a narrow panel shows a wider frame scaled down.
  // The slim panel keeps a 7px rim for dragging, clear of the play button.
  const shown = size.width - (slim ? 16 : 2)
  const scale = Math.min(1, shown / (slim ? 420 : 298))

  const limit = (value: number, low: number, high: number) => Math.min(Math.max(value, low), Math.max(low, high))

  function move(from: Grab, dx: number, dy: number) {
    setShift({
      x: from.shift.x + limit(dx, 8 - from.box.left, innerWidth - 8 - from.box.right),
      y: from.shift.y + limit(dy, 8 - from.box.top, innerHeight - 8 - from.box.bottom),
    })
  }

  /** Moves the sides named by `across` and `down` (-1 for left or top, 1 for right or bottom) and leaves the others in place. */
  function resize(from: Grab, across: number, down: number, dx: number, dy: number) {
    const width = across ? limit(from.size.width + across * dx, 220, from.size.width + (across > 0 ? innerWidth - 8 - from.box.right : from.box.left - 8)) : from.size.width
    const wanted = from.size.height + down * dy
    const room = from.size.height + (down > 0 ? innerHeight - 8 - from.box.bottom : from.box.top - 8)
    // Spotify draws its player at these heights and leaves the rest of other frames empty.
    const height = !down ? from.size.height : wanted >= 250 && room >= 352 ? limit(wanted, 352, room) : wanted >= 115 ? 152 : 80
    setSize({ width, height })
    if (across < 0) setShift(({ y }) => ({ x: from.shift.x + from.size.width - width, y }))
  }

  // A panel resized from its top edge keeps its lower edge in place. Its height is known only once it is drawn.
  useLayoutEffect(() => {
    const from = grab.current
    const box = panel.current?.getBoundingClientRect()
    if (!from || !box || !pulledTop.current) return
    const gap = from.box.bottom - box.bottom
    if (Math.abs(gap) > .5) setShift(({ x, y }) => ({ x, y: y + gap }))
  }, [size])

  const drag = (apply: (from: Grab, dx: number, dy: number) => void, top = false) => {
    const start = (x: number, y: number) => {
      pulledTop.current = top
      return grab.current = { x, y, box: panel.current!.getBoundingClientRect(), shift, size }
    }
    // The Spotify frame would take the pointer when a side is dragged across it.
    const end = () => { grab.current = undefined; delete panel.current?.dataset.dragging }
    return {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.target !== e.currentTarget && (e.target as HTMLElement).closest('button')) return
        e.currentTarget.setPointerCapture(e.pointerId)
        start(e.clientX, e.clientY)
        panel.current!.dataset.dragging = ''
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => { if (grab.current) apply(grab.current, e.clientX - grab.current.x, e.clientY - grab.current.y) },
      onPointerUp: end,
      onPointerCancel: end,
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
        const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
        if (!step || e.target !== e.currentTarget) return
        e.preventDefault()
        // A taller step moves on to the next height that Spotify supports.
        const by = e.currentTarget.tagName === 'BUTTON' ? 100 : 24
        apply(start(0, 0), step[0] * 24, step[1] * by)
      },
    }
  }

  /** Browsers often keep the Spotify login from a player inside another site, which then plays only previews. Its own window has the login. */
  function openWindow() {
    if (window.open(soundtrack, 'endurance-soundtrack', 'popup,width=420,height=560')) setOpen(false)
  }

  function toggle() {
    if (open) { setHidden(!hidden); return }
    setOpen(true)
    setHidden(false)
    setShift({ x: 0, y: 0 })
  }

  return <>
    <Button className="soundtrack-toggle" size="small" variant="outline" aria-expanded={open && !hidden} onClick={toggle}><Tars size={17} /> {!open ? 'Play music' : hidden ? 'Show music' : 'Hide music'}</Button>
    {open && <section ref={panel} className="soundtrack" aria-label="Interstellar soundtrack" data-hidden={hidden || undefined} data-slim={slim || undefined} inert={hidden} style={{ translate: `${shift.x}px ${shift.y}px`, width: size.width }}>
      <header tabIndex={0} role="group" aria-label="Move the player with the arrow keys"
        {...drag(move)}>
        <span><Tars size={16} /> Interstellar · Hans Zimmer</span>
        <div>
          <Button size="icon" variant="quiet" aria-label="Hide the player and keep playing" title="Hide, keep playing" onClick={() => setHidden(true)}><Minus size={15} /></Button>
          <Button size="icon" variant="quiet" aria-label="Stop music and close" title="Stop and close" onClick={() => setOpen(false)}><X size={15} /></Button>
        </div>
      </header>
      <div className="soundtrack-frame" style={{ height: size.height * scale }}><iframe style={{ width: shown / scale, height: size.height, scale }} src={soundtrack} title="Interstellar soundtrack on Spotify" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" /></div>
      <details className="soundtrack-note">
        <summary>Hearing only short previews?</summary>
        <p><a className="inline-link" href={soundtrack.replace('/embed', '')} target="_blank" rel="noreferrer">Log in to Spotify</a>, then close and reopen this player. If that does not help, play it in its own window.</p>
        <Button size="small" variant="outline" onClick={openWindow}>Open window <ArrowUpRight size={14} /></Button>
      </details>
      {edges.map(([name, across, down]) => {
        const Handle = name === 'bottom-right' ? 'button' : 'div'
        return <Handle key={name} className="soundtrack-edge" data-edge={name} {...(Handle === 'button' && { type: 'button' as const, 'aria-label': 'Resize the player with the arrow keys', title: 'Drag any edge to resize' })} {...drag((from, dx, dy) => resize(from, across, down, dx, dy), down < 0)} />
      })}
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
