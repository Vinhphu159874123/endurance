import { Fragment, type CSSProperties, type ReactNode } from 'react'
import type { Annotation, Group } from './model'
import { BookPicture } from './pdf-pages'

export type Mark = Omit<Annotation, 'note' | 'color'>
type Marks = { part: string; marks: Annotation[]; onMark: (mark: Annotation) => void }

/** Text that can be highlighted. `id` stays the same between visits so that saved highlights find their place. */
export function Marked({ id, text, part, marks, onMark }: Marks & { id: string; text: string }) {
  const own = marks.filter(mark => mark.part === part && mark.paragraph === id).sort((a, b) => a.start - b.start)
  return <span data-paragraph={id}>{own.map((mark, index) => <Fragment key={mark.start}>
    {text.slice(own[index - 1]?.end ?? 0, mark.start)}
    <mark title={mark.note || 'Highlight'} data-note={mark.note ? true : undefined} style={mark.color ? { '--mark': mark.color } as CSSProperties : undefined} onClick={() => { if (window.getSelection()?.isCollapsed !== false) onMark(mark) }}>{text.slice(mark.start, mark.end)}</mark>
  </Fragment>)}{text.slice(own.at(-1)?.end ?? 0)}</span>
}

const markColors = [['Yellow', '#f2c811'], ['Green', '#4fc36b'], ['Blue', '#4aa8f0'], ['Pink', '#f272a8'], ['Orange', '#f79433']]

export function MarkColors({ value, onPick }: { value: string; onPick: (color: string) => void }) {
  const custom = !markColors.some(([, color]) => color === value)
  // Keeping the mouse press from moving focus leaves the selected text selected.
  return <div className="mark-colors" role="group" aria-label="Highlight color">
    {markColors.map(([name, color]) => <button type="button" key={color} title={name} aria-label={name} aria-pressed={value === color} style={{ background: color }} onMouseDown={e => e.preventDefault()} onClick={() => onPick(color)} />)}
    <input type="color" title="Custom color" aria-label="Custom color" data-chosen={custom || undefined} value={value} onChange={e => onPick(e.target.value)} />
  </div>
}

/** The highlighted ranges of a selection, which may run over several paragraphs. */
export function selectedMarks(root: HTMLElement, part: string): { marks: Mark[]; term: string; context: string } | null {
  const selected = window.getSelection()
  if (!selected?.rangeCount || selected.isCollapsed) return null
  const range = selected.getRangeAt(0)
  const marks: Mark[] = []
  const terms: string[] = []
  let context = ''
  for (const node of root.querySelectorAll<HTMLElement>('[data-paragraph]')) {
    if (!range.intersectsNode(node)) continue
    const inside = document.createRange()
    inside.selectNodeContents(node)
    const before = inside.cloneRange()
    if (range.compareBoundaryPoints(Range.START_TO_START, inside) > 0) inside.setStart(range.startContainer, range.startOffset)
    if (range.compareBoundaryPoints(Range.END_TO_END, inside) < 0) inside.setEnd(range.endContainer, range.endOffset)
    const term = inside.toString()
    if (!term.trim()) continue
    before.setEnd(inside.startContainer, inside.startOffset)
    const start = before.toString().length
    marks.push({ part, paragraph: node.dataset.paragraph!, start, end: start + term.length })
    terms.push(term)
    context ||= node.textContent ?? ''
  }
  return marks.length ? { marks, term: terms.join(' '), context } : null
}

/** Notes, summaries, tables, and pictures of a question group, with the answer boxes inside the text. */
export function GroupText({ group, volume, gap, ...marked }: Marks & { group: Group; volume?: number; gap: (number: number) => ReactNode }) {
  const rich = (id: string, text: string) => text.split(/(\[\[\d+\]\]|<br>)/).map((piece, index) => {
    const number = /^\[\[(\d+)\]\]$/.exec(piece)?.[1]
    return number ? <Fragment key={index}>{gap(Number(number))}</Fragment> : piece === '<br>' ? <br key={index} /> : piece && <Marked key={index} {...marked} id={`${id}-${index}`} text={piece} />
  })
  const lines = group.body ?? []
  const shown: ReactNode[] = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    const id = `${group.id}-b${index}`
    if (line.kind === 'row' || line.kind === 'head') {
      const first = index
      while (index + 1 < lines.length && /^(row|head)$/.test(lines[index + 1].kind)) index += 1
      shown.push(<div className="book-table" key={id}><table><tbody>{lines.slice(first, index + 1).map((row, at) => <tr key={at}>{row.cells?.map((cell, column) => {
        const Cell = row.kind === 'head' ? 'th' : 'td'
        return <Cell key={column}>{rich(`${group.id}-b${first + at}-c${column}`, cell)}</Cell>
      })}</tr>)}</tbody></table></div>)
    } else if (line.kind === 'image') {
      if (volume && line.page && line.box) shown.push(<BookPicture key={id} volume={volume} page={line.page} box={line.box} alt={line.text ?? 'Diagram'} />)
    } else if (line.kind === 'heading') shown.push(<h3 key={id}>{rich(id, line.text ?? '')}</h3>)
    else shown.push(<p key={id} data-kind={line.kind}>{line.kind === 'example' && <b>Example </b>}{rich(id, line.text ?? '')}</p>)
  }
  return shown.length ? <div className="group-text" data-type={group.type}>{shown}</div> : null
}
