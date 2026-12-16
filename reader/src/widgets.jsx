import React, { useEffect, useState, useRef, createContext, useContext } from 'react'
import { Check, Copy, Maximize, Minimize, Plus, Minus, RotateCcw, Download } from 'lucide-react'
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
export function CopyButton({ text, name = 'Copy' }) {
  const [label, set] = useState('')
  useEffect(() => {
    if (label) {
      let id = setTimeout(() => set(''), 1800)
      return () => clearTimeout(id)
    }
  }, [label])
  return (
    <Button
      name={label || name}
      icon={label === 'Copied' ? Check : Copy}
      onClick={async () => {
        try {
          await host('copy', text)
          set('Copied')
        } catch {
          set('Copy failed')
        }
      }}
    >
      {label && <span role="status">{label}</span>}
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
export function Zoom({ children, svg, title, natural }) {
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
        ref={box}
        tabIndex="0"
        onPointerDown={(e) => {
          if (e.pointerType === 'touch' || e.target.closest('button')) return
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
    </dialog>
  ) : (
    <figure>{content}</figure>
  )
}
export function Photo({ id, alt, regions = [], thumb = false }) {
  const [src, set] = useState(''),
    [pick, select] = useState(0)
  useEffect(() => {
    let active = true
    set('')
    if (id)
      host(thumb ? 'thumb' : 'image', id)
        .then((v) => {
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
export function Fallback({ text, issue }) {
  return (
    <details className="problem">
      <summary>{issue || 'Unsupported or incomplete block'} · View source</summary>
      <pre>{text?.slice(0, 120000)}</pre>
    </details>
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
