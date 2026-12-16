import React, { useState, useEffect, useContext, useRef } from 'react'
import mermaid from 'mermaid'
import purify from 'dompurify'
import { Theme, Zoom } from './widgets'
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
                  primaryColor: '#203b50',
                  primaryTextColor: '#e2e7ec',
                  primaryBorderColor: '#5897c5',
                  lineColor: '#a3b1be',
                  edgeLabelBackground: '#1b1e23',
                  secondaryColor: '#18433d',
                  tertiaryColor: '#2b3340',
                  darkMode: true,
                }
              : {
                  primaryColor: '#e9f3fb',
                  primaryTextColor: '#17384e',
                  primaryBorderColor: '#6a9dbd',
                  lineColor: '#607b8e',
                  edgeLabelBackground: '#fcfcfb',
                  secondaryColor: '#e3f4ef',
                  tertiaryColor: '#f1f4f6',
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
        if (active) set(cleaned)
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
      <details open={error}>
        <summary>{error ? 'Diagram unavailable · ' : ''}Nodes and connections</summary>
        <ul>
          {b.nodes.map((n) => (
            <li key={n.id}>
              {n.label} {n.detail?.join(' · ')}
            </li>
          ))}
        </ul>
        <ol>
          {b.edges.map((e, i) => (
            <li key={i}>
              {names[e.from]} → {names[e.to]} {e.label}
            </li>
          ))}
        </ol>
      </details>
    </>
  )
}
