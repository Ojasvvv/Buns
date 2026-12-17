import React, { useId, useMemo } from 'react'
import { Graph } from 'dagre-d3-es/src/graphlib/index.js'
import { layout } from 'dagre-d3-es/src/dagre/layout.js'
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n - 1) + '…')
function arrange({ order, links }) {
  const ids = new Map(order.map((n, i) => [n.id, 'node' + i]))
  // Compare both orientations against a compact landscape viewport.
  function make(rankdir) {
    const g = new Graph({ multigraph: true })
    g.setGraph({ rankdir, nodesep: 26, ranksep: 42, marginx: 18, marginy: 18 })
    for (const n of order)
      g.setNode(ids.get(n.id), { width: Math.max(94, Math.min(178, 34 + 8 * n.label.length)), height: 42 })
    links.forEach((l, i) =>
      g.setEdge(
        ids.get(l.from),
        ids.get(l.to),
        { width: Math.min(152, 14 + 7 * l.label.length), height: 22, labelpos: 'c', index: i },
        String(i),
      ),
    )
    layout(g)
    const { width, height } = g.graph()
    return {
      width,
      height,
      score: Math.max(width / 610, height / 300),
      nodes: order.map((n) => ({ ...n, ...g.node(ids.get(n.id)) })),
      edges: g.edges().map((e) => ({ ...g.edge(e), ...links[g.edge(e).index] })),
    }
  }
  try {
    const a = make('LR'),
      b = make('TB')
    return a.score < b.score ? a : b
  } catch {
    return null
  }
}
function path(points) {
  const first = points[0]
  let d = 'M' + first.x + ',' + first.y
  for (let i = 1; i < points.length; i++) {
    const p = points[i],
      next = points[i + 1]
    d += !next
      ? 'L' + p.x + ',' + p.y
      : ' Q' + p.x + ',' + p.y + ' ' + (p.x + next.x) / 2 + ',' + (p.y + next.y) / 2
  }
  return d
}
export default function Network({ model, selected, choose }) {
  const graph = useMemo(() => arrange(model), [model])
  const uid = 'net' + useId().replace(/[^a-z0-9]/gi, '')
  if (!graph) return null
  const { width, height, nodes, edges } = graph
  return (
    <div className="network scroll" tabIndex="0">
      <svg
        viewBox={'0 0 ' + width + ' ' + height}
        style={{
          minWidth: width * 0.92,
          width: '100%',
          maxWidth: 'min(' + width * 1.25 + 'px,' + (47 * width) / height + 'vh)',
        }}
        aria-label="Relationship map"
      >
        <defs>
          {['accent', 'muted'].map((t) => (
            <marker
              key={t}
              id={uid + t}
              viewBox="0 0 10 10"
              refX="10"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path d="M0 0L10 5L0 10L2 5Z" fill={'var(--' + t + ')'} />
            </marker>
          ))}
        </defs>
        {edges.map((e, i) => {
          const active = selected === e.from || selected === e.to
          const tone = active ? 'accent' : 'muted'
          return (
            <path
              key={i}
              d={path(e.points)}
              fill="none"
              stroke={'var(--' + tone + ')'}
              strokeWidth={active ? 2.4 : 1.6}
              opacity={active ? 1 : 0.63}
              markerEnd={e.directed === false ? undefined : 'url(#' + uid + tone + ')'}
            />
          )
        })}
        {edges.map((e, i) => (
          <g key={i} transform={'translate(' + e.x + ' ' + e.y + ')'}>
            <title>{e.label}</title>
            <rect x={-e.width / 2} y="-10" width={e.width} height="20" fill="var(--code)" rx="5" />
            <text y="4" fontSize="12" fill="var(--muted)">
              {cut(e.label, 19)}
            </text>
          </g>
        ))}
        {nodes.map((n, i) => {
          const tone = ['mint', 'gold', 'orchid', 'coral'][i % 4]
          return (
            <g
              key={n.id}
              role="button"
              tabIndex="0"
              aria-label={n.label}
              aria-pressed={selected === n.id}
              transform={'translate(' + n.x + ' ' + n.y + ')'}
              style={{ '--tone': 'var(--' + tone + ')' }}
              onClick={() => choose(n.id)}
              onKeyDown={(e) => {
                if (['Enter', ' '].includes(e.key)) {
                  e.preventDefault()
                  choose(n.id)
                }
              }}
            >
              <title>{n.label}</title>
              <rect x={-n.width / 2} y="-21" width={n.width} height="42" rx="12" />
              <text y="5" fontWeight="600" fontSize="14">
                {cut(n.label, 18)}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
