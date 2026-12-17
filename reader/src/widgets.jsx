import React, { useEffect, useState, useRef, createContext, useContext } from 'react'
import {
  Waypoints,
  FileCode2,
  Table2,
  ChevronDown,
  Check,
  Copy,
  Maximize,
  Minimize,
  Plus,
  Minus,
  RotateCcw,
  Download,
} from 'lucide-react'
export const Theme = createContext('light'),
  Media = createContext([])
export async function host(op, payload = '') {
  const api = await window.bunReady
  const result = await new Promise((done) => api.request(op, JSON.stringify(payload), done))
  const data = JSON.parse(result)
  if (data.notice) throw Error(data.notice)
  return data
}
export function Button({ name, icon: Icon, children, ...props }) {
  return (
    <button {...props} type="button" title={name} aria-label={name}>
      {Icon && <Icon size={17} strokeWidth={1.85} aria-hidden />}
      {children}
    </button>
  )
}
export function CopyButton({ text, name = 'Copy', showName = false }) {
  const [receipt, set] = useState(null)
  const label = receipt?.text === text ? receipt?.label : ''
  useEffect(() => {
    if (!receipt) return
    const id = setTimeout(() => set(null), 1800)
    return () => clearTimeout(id)
  }, [receipt])
  return (
    <Button
      name={label || name}
      icon={label === 'Copied' ? Check : Copy}
      onClick={async () => {
        try {
          await host('copy', text)
          set({ text, label: 'Copied' })
        } catch {
          set({ text, label: 'Copy failed' })
        }
      }}
    >
      {label ? <span role="status">{label}</span> : showName && name}
    </Button>
  )
}
export function Table({ columns, rows }) {
  return (
    <div className="scroll table" tabIndex="0">
      <table>
        <thead>
          <tr>
            {columns.map((s, i) => (
              <th key={i} scope="col">
                {s}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((s, j) => (
                <td key={j}>{s}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
export function Zoom({ children, svg, title, natural, extra }) {
  const [zoom, set] = useState(1),
    [full, toggle] = useState(false),
    drag = useRef(),
    box = useRef(),
    win = useRef()
  useEffect(() => {
    if (full) win.current.showModal()
  }, [full])
  const content = (
    <>
      <div className="tools">
        <strong>{title}</strong>
        <Button name="Zoom out" disabled={zoom <= 0.5} icon={Minus} onClick={() => set(zoom - 0.25)} />
        <Button name="Reset zoom" onClick={() => set(1)}>
          {zoom * 100}%
        </Button>
        <Button name="Zoom in" disabled={zoom >= 6} icon={Plus} onClick={() => set(zoom + 0.25)} />
        {svg && (
          <Button
            name="Export SVG"
            icon={Download}
            onClick={() =>
              host('export', svg)
                .then((r) => {
                  if (r.file) alert('Saved to Downloads · ' + r.file)
                })
                .catch(() => alert('Export failed'))
            }
          />
        )}
        <Button
          name={full ? 'Close fullscreen' : 'Fullscreen'}
          icon={full ? Minimize : Maximize}
          onClick={() => toggle(!full)}
        />
      </div>
      <div
        className="viewport"
        style={{ '--zoom': zoom }}
        ref={box}
        tabIndex="0"
        onPointerDown={(e) => {
          if (e.pointerType === 'touch' || e.target.closest('button, [role=button], .drawing g')) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = [e.clientX + box.current.scrollLeft, e.clientY + box.current.scrollTop]
        }}
        onLostPointerCapture={() => (drag.current = null)}
        onPointerMove={(e) => {
          if (drag.current) box.current.scrollTo(drag.current[0] - e.clientX, drag.current[1] - e.clientY)
        }}
      >
        <div
          style={{
            position: 'relative',
            width: zoom * 100 + '%',
            maxWidth: natural ? natural * zoom * (full ? 1.7 : 1) : undefined,
            margin: 'auto',
          }}
        >
          {children}
        </div>
      </div>
    </>
  )
  return full ? (
    <dialog ref={win} onClose={() => toggle(false)}>
      {content}
      {extra}
    </dialog>
  ) : (
    <figure>
      {content}
      {extra}
    </figure>
  )
}
// Bounded to this off-the-record web view. Never cache full-resolution media.
const previews = new Map()
export function rememberThumb(id, data) {
  if (!id || !data) return
  previews.set(id, 'data:image/jpeg;base64,' + data)
  if (previews.size > 12) previews.delete(previews.keys().next().value)
}
export function Photo({ id, alt, regions = [], thumb = false }) {
  const [src, set] = useState(() => (thumb ? previews.get(id) || '' : '')),
    [pick, select] = useState(0)
  useEffect(() => {
    let active = true
    if (thumb && previews.has(id)) {
      set(previews.get(id))
      return
    }
    set('')
    if (id)
      host(thumb ? 'thumb' : 'image', id)
        .then((v) => {
          if (thumb) rememberThumb(id, v.data)
          if (active) set('data:image/jpeg;base64,' + v.data)
        })
        .catch(() => active && set('failed'))
    return () => {
      active = false
    }
  }, [id, thumb])
  if (!id || src === 'failed') return <small>Image unavailable</small>
  if (!src) return <small>Loading…</small>
  const img = <img draggable={false} src={src} loading="lazy" alt={alt} />
  if (thumb) return img
  return (
    <>
      <Zoom title={alt}>
        {img}
        {regions.map(({ x, y, w, h, label }, i) => (
          <button
            key={i}
            className={'mark ' + (i === pick ? 'picked' : '')}
            aria-label={label}
            style={{ top: y + '%', left: x + '%', width: w + '%', height: h + '%' }}
            onClick={() => select(i)}
          >
            {i + 1}
          </button>
        ))}
      </Zoom>
      {regions.map(({ label }, i) => (
        <button key={i} aria-pressed={i === pick} onClick={() => select(i)}>
          {i + 1}. {label}
        </button>
      ))}
    </>
  )
}
export function Attachment(b) {
  return <Photo {...b} id={useContext(Media)[b.index]} />
}
export function Inspector({ kind = 'table', label, count, open = false, children }) {
  const Icon = kind === 'graph' ? Waypoints : kind === 'source' ? FileCode2 : Table2
  return (
    <details className={'inspector ' + kind} open={open}>
      <summary>
        <Icon size={16} />
        <span>{label}</span>
        {count && <small>{count}</small>}
        <ChevronDown size={15} />
      </summary>
      <div className="inspection">{children}</div>
    </details>
  )
}
// Rejected payloads can still carry useful prose. Treat every field as text.
function readable(text) {
  const clip = (v) => (typeof v === 'string' ? v.trim().slice(0, 1800) : '')
  try {
    const d = JSON.parse(text.slice(0, 120000))
    if (!d || typeof d !== 'object') return {}
    const title = clip(d.title)
    const body = [d.text, d.caption, d.body, d.description, d.explanation, d.alt].map(clip).find(Boolean)
    const list = [d.parts, d.nodes, d.items, d.steps, d.events, d.entities].find(Array.isArray) || []
    const items = list
      .slice(0, 32)
      .map((x) => [clip(x?.label) || clip(x?.name) || clip(x?.tex), clip(x?.why) || clip(x?.note) || clip(x?.text) || clip(x?.description)])
      .filter(([a, b]) => a || b)
    return { title, body, items }
  } catch {
    // Recover only complete, individually decodable strings. Never interpret
    // partial data as executable markup, diagram instructions or a valid block.
    let title = ''
    const items = []
    const field = /(?:^|[{,])\s*"(title|why|caption|text|body|description|note|explanation|alt|label|name)"\s*:\s*("(?:[^"\\]|\\.)*")/g
    for (const [, key, literal] of text.slice(0, 120000).matchAll(field)) {
      let value
      try {
        value = clip(JSON.parse(literal))
      } catch {
        continue
      }
      if (!value) continue
      if (key === 'title' && !title) title = value
      else if (key === 'label' || key === 'name') items.push([value, ''])
      else if (items.length && !items.at(-1)[1]) items.at(-1)[1] = value
      else items.push(['', value])
      if (items.length === 40) break
    }
    return { title, items }
  }
}
export function Fallback({ text = '', issue }) {
  const { title, body, items = [] } = readable(text)
  return (
    <div className="problem">
      {title && <h4>{title}</h4>}
      {issue && <p>{issue}</p>}
      {body && <p>{body}</p>}
      {items.length > 0 && (
        <dl>
          {items.map(([a, b], i) => (
            <div key={i}>
              <dt>{a}</dt>
              <dd>{b}</dd>
            </div>
          ))}
        </dl>
      )}
      {!issue && !body && !items.length && <p>This part was incomplete or could not be displayed.</p>}
      <Inspector kind="source" label="Original source">
        <CopyButton text={text} name="Copy source" />
        <pre>{text.slice(0, 120000)}</pre>
      </Inspector>
    </div>
  )
}
export class Guard extends React.Component {
  state = { broken: false }
  static getDerivedStateFromError() {
    return { broken: true }
  }
  render() {
    return this.state.broken ? <Fallback text={JSON.stringify(this.props.data)} /> : this.props.children
  }
}
