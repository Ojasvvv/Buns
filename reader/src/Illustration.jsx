import React, { useId, useState, useMemo } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Zoom, Button } from './widgets'
function stroke(points, smooth) {
  let d = 'M' + points[0]
  for (let i = 1; i < points.length; i++) {
    const a = points[i],
      b = points[i + 1]
    d += smooth && b ? ' Q' + a + ' ' + [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : ' L' + a
  }
  return d
}
function Mark({ mark, base }) {
  const [kind, x, y, w, h] = mark
  const fill = 'url(#' + base + ')'
  const shade = 'url(#' + base + '-grain)'
  if (kind === 'ring')
    return <ellipse cx={x} cy={y} rx={w} ry={h} fill="none" stroke="currentColor" strokeWidth="2.3" />
  if (['dot', 'oval', 'box', 'area'].includes(kind)) {
    const shape =
      kind === 'area' ? (
        <path d={stroke(y, false) + 'Z'} />
      ) : kind === 'box' ? (
        <rect x={x} y={y} width={w} height={h} rx={Math.min(w, h, 10) / 5} />
      ) : (
        <ellipse cx={x} cy={y} rx={w} ry={h ?? w} />
      )
    return (
      <>
        <g fill={fill} stroke="currentColor" strokeWidth="1.2">
          {shape}
        </g>
        <g fill={shade}>{shape}</g>
      </>
    )
  }
  const d = stroke(y, kind !== 'line' && kind !== 'arrow')
  if (kind === 'band')
    return (
      <g fill="none" stroke="currentColor">
        <path d={d} strokeWidth={x} opacity=".24" />
        <path d={d} strokeWidth={x} strokeDasharray="1.3 4.5" opacity=".8" />
        <path d={d} strokeWidth="1.5" />
      </g>
    )
  if (kind === 'arrow') {
    const a = y.at(-2),
      b = y.at(-1),
      angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI
    return (
      <g>
        <path fill="none" stroke="currentColor" d={d} strokeWidth={x} />
        <path
          d="M1 0L-11 -5L-9 0L-11 5Z"
          fill="currentColor"
          transform={'translate(' + b + ') rotate(' + angle + ') scale(' + Math.min(3, 1 + x / 10) + ')'}
        />
      </g>
    )
  }
  return (
    <path
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={x}
      strokeDasharray={kind === 'beads' ? '0.1 ' + x * 1.7 : undefined}
      d={d}
    />
  )
}
// Callouts live outside the mark. Keep them separated even on concentric sections.
function frame(parts) {
  let left = 460,
    right = 140,
    top = 260,
    bottom = 40
  function include(x, y, rx, ry) {
    left = Math.min(left, x - rx - 4)
    right = Math.max(right, x + rx + 4)
    top = Math.min(top, y - ry - 4)
    bottom = Math.max(bottom, y + ry + 4)
  }
  for (const [kind, x, y, w, h] of parts.flatMap((p) => p.marks)) {
    if (Array.isArray(y)) for (const [a, b] of y) include(a, b, x / 2, x / 2)
    else if (kind === 'box') include(x + w / 2, y + h / 2, w / 2, h / 2)
    else include(x, y, w, h ?? w)
  }
  left -= 42
  right += 42
  top -= 20
  bottom += 20
  return { left, right, top, bottom, box: [left, top, right - left, bottom - top].join(' ') }
}
function positions(parts, { left, right, top, bottom }) {
  const placed = []
  return parts.map(({ marks: [[kind, x, y, w, h]] }, i) => {
    let [a, b] = Array.isArray(y)
      ? y[Math.floor((y.length - 1) / 2)]
      : kind === 'box'
        ? [x + w / 2, y + h / 2]
        : [x, y]
    if (kind === 'ring' || kind === 'oval') {
      const theta = i * 2.4 - 0.4
      a += w * Math.cos(theta)
      b += h * Math.sin(theta)
    }
    let best,
      score = Infinity
    for (let j = 0; j < 24; j++) {
      const angle = (j * Math.PI) / 12,
        dx = Math.cos(angle),
        dy = Math.sin(angle)
      const px = Math.max(left + 16, Math.min(right - 16, a + dx * 54)),
        py = Math.max(top + 16, Math.min(bottom - 16, b + dy * 44))
      const cost =
        Math.abs(54 - Math.hypot(px - a, py - b)) +
        placed.filter(([u, v]) => Math.hypot(u - px, v - py) < 37).length * 120
      if (cost < score) {
        score = cost
        best = [px, py]
      }
    }
    placed.push(best)
    return [a, b, ...best]
  })
}
export default function Illustration({ parts, title, caption, partial }) {
  const id = 'ink' + useId().replace(/[^a-z0-9]/gi, '')
  const [pick, select] = useState(0),
    [hover, preview] = useState(null)
  const active = hover ?? pick
  const bounds = useMemo(() => frame(parts), [parts])
  const pins = useMemo(() => positions(parts, bounds), [parts, bounds])
  const part = parts[active] || parts[0]
  const explanation = (
    <div className="plateNote" aria-live="polite" style={{ '--tone': 'var(--' + part.tone + ')' }}>
      <div className="partHead">
        <h5>{part.label}</h5>
        {parts.length > 1 && (
          <div className="partControls">
            <Button
              icon={ChevronLeft}
              name="Previous part"
              onClick={() => {
                preview(null)
                select((pick + parts.length - 1) % parts.length)
              }}
            />
            <span>
              {active + 1} / {parts.length}
            </span>
            <Button
              icon={ChevronRight}
              name="Next part"
              onClick={() => {
                preview(null)
                select((pick + 1) % parts.length)
              }}
            />
          </div>
        )}
      </div>
      <p>{part.note}</p>
    </div>
  )
  return (
    <div className="plate">
      <Zoom
        extra={explanation}
        title={(title || 'Illustration') + (partial ? ' · Drawing…' : '')}
        natural={800}
      >
        <svg viewBox={bounds.box} className="drawing" role="group" aria-label={title || caption}>
          <defs>
            {parts.map((p, i) => (
              <React.Fragment key={i}>
                <radialGradient id={id + i} cx="35%" cy="23%" r="85%">
                  <stop stopColor={'var(--' + p.tone + ')'} stopOpacity=".92" />
                  <stop offset=".75" stopColor={'var(--' + p.tone + ')'} stopOpacity=".46" />
                  <stop offset="1" stopColor={'var(--' + p.tone + ')'} stopOpacity=".18" />
                </radialGradient>
                <pattern
                  id={id + i + '-grain'}
                  width="5"
                  height="5"
                  patternUnits="userSpaceOnUse"
                  patternTransform={'rotate(' + (30 + i * 13) + ')'}
                >
                  <path d="M0 0V5" stroke={'var(--' + p.tone + ')'} opacity=".5" strokeWidth="1.2" />
                </pattern>
              </React.Fragment>
            ))}
          </defs>
          {parts.map((p, i) => (
            <g
              key={i}
              style={{ color: 'var(--' + p.tone + ')', opacity: hover === null || hover === i ? 1 : 0.24 }}
              onPointerEnter={() => preview(i)}
              onPointerLeave={() => preview(null)}
              onClick={() => select(i)}
            >
              <title>{p.label}</title>
              {p.marks.map((m, j) => (
                <Mark mark={m} key={j} base={id + i} />
              ))}
            </g>
          ))}
          {pins.map(([a, b, x, y], i) => (
            <g
              key={i}
              role="button"
              tabIndex="0"
              aria-pressed={i === pick}
              aria-label={parts[i].label}
              style={{ color: 'var(--' + parts[i].tone + ')' }}
              onPointerEnter={() => preview(i)}
              onPointerLeave={() => preview(null)}
              onClick={() => select(i)}
              onKeyDown={(e) => {
                if (['Enter', ' '].includes(e.key)) {
                  e.preventDefault()
                  select(i)
                }
              }}
            >
              <path d={'M' + a + ' ' + b + 'L' + x + ' ' + y} stroke="var(--paper)" strokeWidth="3" />
              <path d={'M' + a + ' ' + b + 'L' + x + ' ' + y} stroke="currentColor" strokeWidth="1.35" />
              <circle cx={a} cy={b} r="3" stroke="var(--paper)" fill="currentColor" />
              <circle
                cx={x}
                cy={y}
                r="15"
                fill={active === i ? 'currentColor' : 'var(--paper)'}
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <text
                x={x}
                y={y + 5}
                fontSize="17"
                fontWeight="700"
                textAnchor="middle"
                fill={active === i ? 'var(--paper)' : 'currentColor'}
              >
                {i + 1}
              </text>
            </g>
          ))}
        </svg>
      </Zoom>
      <div className="legendKeys">
        {parts.map((p, i) => (
          <button
            key={i}
            aria-pressed={i === pick}
            style={{ '--tone': 'var(--' + p.tone + ')' }}
            onClick={() => select(i)}
            onPointerEnter={() => preview(i)}
            onPointerLeave={() => preview(null)}
          >
            <b>{i + 1}</b>
            {p.label}
          </button>
        ))}
      </div>
      <small>{caption}</small>
    </div>
  )
}
