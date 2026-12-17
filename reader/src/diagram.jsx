import React, { useState, useEffect, useContext, useRef } from 'react'
import mermaid from 'mermaid'
import purify from 'dompurify'
import { Theme, Zoom, Inspector } from './widgets'
let counter = 0,
  queue = Promise.resolve()
const label = (s) =>
  s
    ?.replace(/[<>]/g, (c) => (c === '<' ? ' less than ' : ' greater than '))
    .replace(/[^\p{L}\p{N} _.,+()/?=−→≤≥-]/gu, ' ')
    .trim()
    .slice(0, 72) || '•'
function definition({ type, nodes, edges, direction }) {
  const ids = new Map(nodes.map((n, i) => [n.id, 'N' + i]))
  if (type === 'sequence_diagram')
    return [
      'sequenceDiagram',
      ...nodes.map((n) => 'participant ' + ids.get(n.id) + ' as ' + label(n.label)),
      ...edges.map((e) => ids.get(e.from) + '->>' + ids.get(e.to) + ': ' + label(e.label || 'message')),
    ].join('\n')
  if (type === 'class_diagram')
    return [
      'classDiagram',
      ...nodes.flatMap((n) => [
        'class ' + ids.get(n.id) + '["' + label(n.label) + '"]',
        ...(n.detail || []).map((d) => ids.get(n.id) + ' : ' + label(d)),
      ]),
      ...edges.map(
        (e) => ids.get(e.from) + ' --> ' + ids.get(e.to) + (e.label ? ' : ' + label(e.label) : ''),
      ),
    ].join('\n')
  if (type === 'state_diagram')
    return [
      'stateDiagram-v2',
      ...nodes.map((n) => 'state "' + label(n.label) + '" as ' + ids.get(n.id)),
      ...edges.map(
        (e) => ids.get(e.from) + ' --> ' + ids.get(e.to) + (e.label ? ' : ' + label(e.label) : ''),
      ),
    ].join('\n')
  const entity = type === 'er_diagram'
  return [
    'flowchart ' + (direction || 'TB'),
    ...nodes.map(
      (n) =>
        ids.get(n.id) +
        (entity ? '[("' : '["') +
        label(n.label) +
        (n.detail ? ' · ' + n.detail.map(label).join(' · ') : '') +
        (entity ? '")]' : '"]'),
    ),
    ...edges.map(
      (e) => ids.get(e.from) + ' -->' + (e.label ? '|"' + label(e.label) + '"|' : '') + ' ' + ids.get(e.to),
    ),
  ].join('\n')
}
export default function Diagram(b) {
  const mode = useContext(Theme),
    [src, set] = useState(''),
    [error, fail] = useState(false),
    target = useRef()
  useEffect(() => {
    let active = true
    queue = queue
      .then(async () => {
        if (!active) return
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          htmlLabels: false,
          flowchart: { htmlLabels: false, curve: 'basis' },
          theme: 'base',
          themeVariables:
            mode === 'dark'
              ? {
                  primaryColor: '#452a26',
                  primaryTextColor: '#f8ebda',
                  primaryBorderColor: '#e88769',
                  lineColor: '#c5b59e',
                  edgeLabelBackground: '#1d1b1a',
                  secondaryColor: '#263e34',
                  tertiaryColor: '#3c3223',
                  darkMode: true,
                }
              : {
                  primaryColor: '#ffe6d7',
                  primaryTextColor: '#402619',
                  primaryBorderColor: '#ad573a',
                  lineColor: '#796654',
                  edgeLabelBackground: '#fffaf1',
                  secondaryColor: '#e0f1df',
                  tertiaryColor: '#f4ecd9',
                },
          fontFamily: 'Noto Sans, sans-serif',
          suppressErrorRendering: true,
          maxEdges: 80,
        })
        const { svg } = await mermaid.render('fig' + ++counter, definition(b), target.current)
        const cleaned = purify.sanitize(svg, {
          USE_PROFILES: { svg: true, svgFilters: true },
          FORBID_TAGS: ['script', 'foreignObject', 'a', 'image', 'use', 'animate', 'set'],
          FORBID_ATTR: ['href', 'xlink:href'],
        })
        if (!cleaned.includes('<svg') || !cleaned.includes('<text')) throw Error('Diagram layout')
        const doc = new DOMParser().parseFromString(cleaned, 'image/svg+xml')
        for (const label of doc.querySelectorAll('.edgeLabel text')) {
          label.style.paintOrder = 'stroke'
          label.style.stroke = mode === 'dark' ? '#191715' : '#fffaf1'
          label.style.strokeWidth = '6px'
          label.style.strokeLinejoin = 'round'
        }
        for (const rect of doc.querySelectorAll('.node rect')) {
          rect.setAttribute('rx', '10')
          rect.setAttribute('ry', '10')
        }
        if (active) set(new XMLSerializer().serializeToString(doc.documentElement))
      })
      .catch(() => active && fail(true))
    return () => {
      active = false
    }
  }, [mode, b.nodes, b.edges])
  const names = Object.fromEntries(b.nodes.map((n) => [n.id, n.label]))
  const width = Number(src.match(/viewBox="[-\d.]+ [-\d.]+ ([\d.]+)/)?.[1] || 500)
  return (
    <>
      <div className="measure" ref={target} aria-hidden />
      {src ? (
        <Zoom
          title={b.title || b.type.replaceAll('_', ' ')}
          svg={src}
          natural={Math.max(200, Math.round(width * 1.14 + 24))}
        >
          <img
            alt={b.title || b.type}
            draggable={false}
            src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src)}
          />
        </Zoom>
      ) : (
        !error && <p role="status">Laying out diagram…</p>
      )}
      <Inspector
        open={error}
        kind="graph"
        label={error ? 'Diagram in words' : 'Explore diagram'}
        count={b.nodes.length + ' nodes · ' + b.edges.length + ' links'}
      >
        <div className="nodeList">
          {b.nodes.map((n, i) => (
            <div key={n.id}>
              <span className="nodeName">
                <i style={{ background: 'var(--' + ['mint', 'gold', 'orchid', 'coral'][i % 4] + ')' }} />
                {n.label}
              </span>
              {n.detail?.length > 0 && <small>{n.detail.join(' · ')}</small>}
              {b.edges
                .filter((e) => e.from === n.id)
                .map((e, j) => (
                  <div key={j} className="nodeLink">
                    <span aria-hidden="true">↳</span>
                    {e.label && <span>{e.label}</span>}
                    <b>{names[e.to]}</b>
                  </div>
                ))}
            </div>
          ))}
        </div>
      </Inspector>
    </>
  )
}
