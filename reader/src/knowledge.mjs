import { z } from 'zod'
const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,35}$/)
const label = z.string().trim().min(1).max(180)
const note = z.string().max(2400).optional()
const props = z.record(label, z.union([label, z.number().finite(), z.boolean()]))
const coord = z.number().min(0).max(100)
const point = z.tuple([coord, coord])
export const knowledge = {
  basis: z.enum(['established', 'illustrative', 'simplified', 'hypothetical', 'interpretation']),
  assumptions: note,
  entities: z
    .array(
      z.strictObject({
        id,
        label,
        note,
        parent: id.optional(),
        at: point.optional(),
        shape: z.enum(['circle', 'square', 'diamond']).optional(),
        props: props.optional(),
      }),
    )
    .min(1)
    .max(38),
  edges: z
    .array(
      z.strictObject({
        from: id,
        to: id,
        via: z.array(point).min(1).max(48).optional(),
        label,
        note,
        directed: z.boolean().optional(),
      }),
    )
    .max(70)
    .optional(),
  events: z
    .array(z.strictObject({ when: label, label, note, ids: z.array(id).min(1).max(38) }))
    .max(80)
    .optional(),
}
export const passage = {
  role: z.enum(['glossary', 'faq', 'distinction', 'examples', 'references', 'takeaways']),
  subtitle: note,
  items: z
    .array(z.strictObject({ label, text: z.string().min(1).max(6000) }))
    .min(1)
    .max(32),
}
export function consistent({ entities, edges = [], events = [] }) {
  const byId = new Map(entities.map((e) => [e.id, e]))
  if (byId.size !== entities.length) return false
  for (const node of entities) {
    if (node.shape && !node.at) return false
    if (Object.keys(node.props || {}).length > 16) return false
    const seen = new Set([node.id])
    let p = node.parent
    while (p) {
      if (seen.has(p) || !byId.has(p)) return false
      seen.add(p)
      p = byId.get(p).parent
    }
  }
  return (
    edges.every(
      (e) =>
        byId.has(e.from) && byId.has(e.to) && (!e.via || Boolean(byId.get(e.from).at && byId.get(e.to).at)),
    ) && events.every((e) => new Set(e.ids).size === e.ids.length && e.ids.every((k) => byId.has(k)))
  )
}
export function indexKnowledge({ entities, edges = [], events = [] }) {
  const byId = new Map(entities.map((e) => [e.id, e]))
  const links = [
    ...edges,
    ...entities.filter((e) => e.parent).map((e) => ({ from: e.parent, to: e.id, label: 'contains' })),
  ]
  const related = new Map(entities.map((e) => [e.id, links.filter((l) => l.from === e.id || l.to === e.id)]))
  const keys = [...new Set(entities.flatMap((e) => Object.keys(e.props || {})))]
  const order = []
  function visit(parent, level) {
    for (const e of entities.filter((n) => n.parent === parent)) {
      order.push({ ...e, level })
      visit(e.id, level + 1)
    }
  }
  visit(undefined, 0)
  const views = [
    ...(entities.some((e) => e.at) ? ['Map'] : []),
    ...(links.length ? ['Relationships'] : []),
    ...(events.length ? ['Timeline'] : []),
    'Index',
    ...(!links.length ? ['Relationships'] : []),
    ...(entities.length > 1 ? ['Compare'] : []),
  ]
  return { byId, links, edges, related, keys, order, views, events }
}
