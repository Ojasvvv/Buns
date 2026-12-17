import { z } from 'zod'
const label = z.string().trim().min(1).max(120),
  value = z.number().finite().min(-1e15).max(1e15)
const x = z.number().min(-300).max(1200),
  y = z.number().min(-150).max(600)
const size = z.number().positive().max(600)
const path = z
  .array(z.tuple([x, y]))
  .min(2)
  .max(80)
const mark = z.union([
  z.tuple([z.enum(['oval', 'ring', 'box']), x, y, size, size]),
  z.tuple([z.literal('dot'), x, y, size]),
  z.tuple([z.enum(['line', 'curve', 'beads', 'arrow', 'band']), z.number().positive().max(40), path]),
  z.tuple([z.literal('area'), z.literal(0), path.min(3)]),
])
const part = z.strictObject({
  label: z.string().trim().min(1).max(300),
  note: z.string().min(1).max(1200),
  tone: z.enum(['coral', 'gold', 'mint', 'orchid', 'ivory']),
  marks: z.array(mark).min(1).max(48),
})
const axis = z.array(label).min(1).max(36)
export const visual = {
  illustration: { caption: z.string().max(1000), parts: z.array(part).min(1).max(8) },
  heatmap: {
    columns: axis,
    rows: axis,
    values: z.array(z.array(value).min(1).max(36)).min(1).max(36),
    unit: label.optional(),
  },
  flow: {
    links: z
      .array(z.strictObject({ from: label, to: label, value: value.positive() }))
      .min(1)
      .max(60),
    unit: label.optional(),
  },
}
export function checkVisual(d) {
  if (d.type === 'heatmap')
    return (
      d.values.length === d.rows.length &&
      d.values.every((r) => r.length === d.columns.length) &&
      [d.rows, d.columns].every((a) => new Set(a).size === a.length)
    )
  if (d.type === 'illustration')
    return (
      d.parts.flatMap((p) => p.marks).reduce((n, m) => n + (Array.isArray(m[2]) ? m[2].length : 1), 0) <= 1600
    )
  const next = new Map()
  for (const { from, to } of d.links) {
    if (!next.has(from)) next.set(from, [])
    next.get(from).push(to)
  }
  const visiting = new Set(),
    done = new Set()
  function visit(node) {
    if (visiting.has(node)) return false
    if (done.has(node)) return true
    visiting.add(node)
    if (!(next.get(node) || []).every(visit)) return false
    visiting.delete(node)
    done.add(node)
    return true
  }
  return [...next.keys()].every(visit)
}
// A graph-shaped flow is accepted only when every edge is explicitly quantified.
const alternate = z.strictObject({
  v: z.literal(1),
  type: z.literal('flow'),
  title: z.string().optional(),
  unit: label.optional(),
  nodes: z.array(z.strictObject({ id: label, label, detail: z.array(label).max(8).optional() })).max(60),
  edges: z
    .array(z.strictObject({ from: label, to: label, label: z.string().regex(/^\d+(?:\.\d+)?$/) }))
    .max(60),
})
export function flowShape(obj) {
  if (!alternate.safeParse(obj).success) return obj
  const { nodes, edges, ...rest } = obj
  const names = new Map(nodes.map((n) => [n.id, n.label]))
  if (names.size !== nodes.length || new Set(names.values()).size !== nodes.length) return obj
  return {
    ...rest,
    links: edges.map((e) => ({ from: names.get(e.from), to: names.get(e.to), value: Number(e.label) })),
  }
}

// Normalize compact path groups. Each expanded mark still goes through the
// ordinary per-part schema, geometry limits and overall complexity budget.
export function expandPaths(obj) {
  if (!Array.isArray(obj.parts)) return obj
  for (const part of obj.parts) {
    if (!Array.isArray(part?.marks)) continue
    part.marks = part.marks.flatMap((mark) => {
      if (
        !Array.isArray(mark) ||
        mark.length < 4 ||
        !['curve', 'line', 'beads', 'band', 'area', 'arrow'].includes(mark[0])
      )
        return [mark]
      return mark.slice(2).map((points) => [mark[0], mark[1], points])
    })
  }
  return obj
}
