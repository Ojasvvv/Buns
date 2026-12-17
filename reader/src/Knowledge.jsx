import Network from './Network'
import React, { useMemo, useState } from 'react'
import { indexKnowledge } from './knowledge.mjs'
function Entry({ node, choose, selected }) {
  return (
    <button className="entity" aria-pressed={selected === node.id} onClick={() => choose(node.id)}>
      {node.label}
    </button>
  )
}
function Relationships({ model, selected, choose, named = false }) {
  const node = model.byId.get(selected)
  return (
    <div className="relations">
      {(named || node.note || node.props) && (
        <div className="focusNode">
          {named && <strong>{node.label}</strong>}
          {node.note && <p>{node.note}</p>}
          {node.props && (
            <dl>
              {Object.entries(node.props).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{String(v)}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
      {model.related.get(selected).map((edge, i) => {
        const out = edge.from === selected
        return (
          <div className="relation" key={i}>
            <span aria-label={edge.directed === false ? 'mutual' : out ? 'outgoing' : 'incoming'}>
              {edge.directed === false ? '↔' : out ? '→' : '←'}
            </span>
            <div>
              {edge.label}
              {edge.note && <small>{edge.note}</small>}
            </div>
            <Entry node={model.byId.get(out ? edge.to : edge.from)} choose={choose} selected={selected} />
          </div>
        )
      })}
      {model.events
        .filter((e) => e.ids.includes(selected))
        .map((e, i) => (
          <div className="moment" key={i}>
            <time>{e.when}</time> {e.label}
            {e.note && <small>{e.note}</small>}
          </div>
        ))}
    </div>
  )
}
function Timeline({ model, choose, selected }) {
  return (
    <ol className="timeline">
      {model.events.map((e, i) => (
        <li key={i}>
          <time>{e.when}</time>
          <div>
            <strong>{e.label}</strong>
            {e.note && <p>{e.note}</p>}
            {e.ids.map((id) => (
              <Entry key={id} node={model.byId.get(id)} choose={choose} selected={selected} />
            ))}
          </div>
        </li>
      ))}
    </ol>
  )
}
function Index({ model, choose, selected }) {
  return model.order.map((e) => (
    <div className="indexRow" key={e.id} style={{ marginInlineStart: Math.min(6, e.level) * 12 }}>
      <Entry node={e} choose={choose} selected={selected} />
      {e.note && <span>{e.note}</span>}
    </div>
  ))
}
function Compare({ model }) {
  return (
    <div className="scroll table" tabIndex="0">
      <table>
        <thead>
          <tr>
            <th>Entity</th>
            {model.keys.map((k) => (
              <th key={k}>{k}</th>
            ))}
            <th>Details</th>
          </tr>
        </thead>
        <tbody>
          {model.order.map((e) => (
            <tr key={e.id}>
              <th scope="row">{e.label}</th>
              {model.keys.map((k) => (
                <td key={k}>{e.props && Object.hasOwn(e.props, k) ? String(e.props[k]) : '—'}</td>
              ))}
              <td>
                {e.note ||
                  model.related
                    .get(e.id)
                    .map(
                      (link) =>
                        model.byId.get(link.from).label +
                        ' ' +
                        link.label +
                        ' ' +
                        model.byId.get(link.to).label,
                    )
                    .join(' · ') ||
                  '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
function MapView({ model, selected, choose }) {
  const marks = model.order.filter((e) => e.at)
  const point = ([x, y]) => [x * 5.4, 300 - y * 3]
  return (
    <>
      <div className="scroll">
        <svg className="atlas" viewBox="-35 -34 610 380" aria-label="Relative positions on a 0 to 100 grid">
          {[0, 25, 50, 75, 100].map((t) => (
            <g key={t}>
              <path
                d={'M' + t * 5.4 + ' 0v300 M0 ' + (300 - 3 * t) + 'h540'}
                stroke="var(--line)"
                fill="none"
              />
              <text x={5.4 * t} y={330}>
                {t}
              </text>
              <text x={-20} y={305 - 3 * t}>
                {t}
              </text>
            </g>
          ))}
          {model.edges.map((edge, i) => {
            const a = model.byId.get(edge.from).at,
              b = model.byId.get(edge.to).at
            if (!a || !b) return null
            const focus = edge.from === selected || edge.to === selected
            return (
              <polyline
                key={i}
                points={[a, ...(edge.via || []), b].map((p) => point(p).join(',')).join(' ')}
                stroke={focus ? 'var(--accent)' : 'var(--muted)'}
                strokeWidth={focus ? 3 : 1.5}
                fill="none"
              >
                <title>{edge.label}</title>
              </polyline>
            )
          })}
          {marks.map((node, i) => {
            const [x, y] = point(node.at)
            return (
              <g
                key={node.id}
                tabIndex="0"
                role="button"
                aria-label={node.label}
                aria-pressed={node.id === selected}
                onClick={() => choose(node.id)}
                onKeyDown={(e) => {
                  if (['Enter', ' '].includes(e.key)) {
                    e.preventDefault()
                    choose(node.id)
                  }
                }}
                transform={'translate(' + x + ' ' + y + ')'}
              >
                <title>{node.label}</title>
                {node.shape === 'square' ? (
                  <rect x="-10" y="-10" width="20" height="20" />
                ) : node.shape === 'diamond' ? (
                  <path d="M0 -13L13 0L0 13L-13 0Z" />
                ) : (
                  <circle r="11" />
                )}
                <text y="5">{i + 1}</text>
              </g>
            )
          })}
        </svg>
      </div>
      <div className="mapKey">
        {marks.map((e, i) => (
          <button key={e.id} aria-pressed={selected === e.id} onClick={() => choose(e.id)}>
            {i + 1} · {e.label}
          </button>
        ))}
      </div>
      <Relationships named model={model} selected={selected} choose={choose} />
    </>
  )
}
const views = { Map: MapView, Index, Timeline, Relationships, Compare }
export default function Knowledge(b) {
  const model = useMemo(() => indexKnowledge(b), [b.entities, b.edges, b.events])
  const [selected, select] = useState(b.entities.find((e) => e.at)?.id || b.entities[0].id)
  const [view, show] = useState(model.views[0])
  const View = views[view]
  function choose(id) {
    select(id)
    if (view !== 'Map' || !model.byId.get(id).at) show('Relationships')
  }
  return (
    <figure className="knowledge">
      <div className="views">
        {model.views.map((v) => (
          <button key={v} aria-pressed={view === v} onClick={() => show(v)}>
            {v}
          </button>
        ))}
      </div>
      {view === 'Relationships' && (
        <select aria-label="Inspect entity" value={selected} onChange={(e) => choose(e.target.value)}>
          {model.order.map((e) => (
            <option key={e.id} value={e.id}>
              {e.label}
            </option>
          ))}
        </select>
      )}
      {view === 'Relationships' && model.links.length > 0 && (
        <Network model={model} selected={selected} choose={choose} />
      )}
      <View model={model} choose={choose} selected={selected} />
      <figcaption>
        {b.basis === 'established' ? 'Presented as factual' : b.basis[0].toUpperCase() + b.basis.slice(1)}
        {b.assumptions && ' · ' + b.assumptions}
      </figcaption>
    </figure>
  )
}
