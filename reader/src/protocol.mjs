import { boundaries } from './stream.mjs'
import { expandPaths, visual, checkVisual, flowShape } from './visual.mjs'
import { knowledge, passage, consistent } from './knowledge.mjs'
import { z } from 'zod'
const s = z.string().min(1).max(6000),
  short = z.string().min(1).max(180),
  num = z.number().finite().min(-1e15).max(1e15)
const idx = z.number().int().min(0).max(4095),
  value = z.union([num, short]),
  arr = (x, max = 64) => z.array(x).min(1).max(max),
  o = z.strictObject
const pct = num.min(0).max(100),
  pos = idx.min(1),
  id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_]{0,35}$/)
const file = o({
  name: short,
  language: short.optional(),
  source: z.string().max(96000),
  highlight: arr(pos, 200).optional(),
  notes: arr(o({ line: pos, text: s, level: z.enum(['info', 'warning', 'error']).optional() })).optional(),
})
const fields = {
  ...visual,
  knowledge,
  passage,
  text: { text: s },
  paragraph: { text: s },
  heading: { text: short, level: idx.min(1).max(5).optional() },
  code: { files: arr(file, 12) },
  code_diff: { before: z.string().max(24000), after: z.string().max(24000), file: short.optional() },
  terminal_output: {
    command: s,
    output: z.string().max(24000),
    error: s.optional(),
    exit: z.int().optional(),
  },
  file_tree: { paths: arr(short, 160) },
  math: { tex: s, number: short.optional() },
  equation_derivation: { steps: arr(o({ tex: s, why: s }), 40) },
  callout: {
    text: s,
    tone: z.enum(['definition', 'warning', 'tip', 'insight', 'note', 'mistake', 'summary']).optional(),
  },
  comparison: { items: arr(o({ label: short, text: s }), 6) },
  timeline: {
    events: arr(
      o({ when: short, label: short, text: s.optional(), duration: num.positive().optional() }),
      80,
    ),
  },
  table: { columns: arr(short, 16), rows: arr(arr(value, 16), 500) },
  chart: {
    kind: z.enum(['bar', 'line', 'area', 'scatter', 'pie', 'histogram', 'time', 'comparison']),
    unit: short.optional(),
    xLabel: short.optional(),
    yLabel: short.optional(),
    labels: arr(value, 500),
    series: arr(o({ name: short, values: arr(num, 500) }), 10),
  },
  step_by_step: { steps: arr(o({ label: short, text: s }), 64) },
  memory_visualization: {
    cells: arr(o({ address: short, value, group: short.optional(), note: s.optional() }), 160),
  },
  quiz: { question: s, choices: arr(s, 8).min(2), correct: idx, explanation: s },
  expandable_section: { body: s },
  image: { index: idx.max(3), alt: short },
  image_annotation: {
    index: idx.max(3),
    alt: short,
    regions: arr(o({ x: pct, y: pct, w: pct.positive(), h: pct.positive(), label: short }), 20),
  },
}
export const graphs = [
  'diagram',
  'flowchart',
  'sequence_diagram',
  'class_diagram',
  'architecture_diagram',
  'state_diagram',
  'er_diagram',
  'dependency_graph',
  'concept_map',
  'decision_tree',
  'network_diagram',
]
for (const kind of graphs)
  fields[kind] = {
    nodes: arr(o({ id, label: short, detail: arr(short, 8).optional() }), 38),
    edges: z.array(o({ from: id, to: id, label: short.optional() })).max(70),
    direction: z.enum(['LR', 'TB']).optional(),
  }
export const schemas = Object.fromEntries(
  Object.entries(fields).map(([type, shape]) => [
    type,
    o({ v: z.literal(1), type: z.literal(type), title: short.optional(), ...shape }),
  ]),
)
export function valid(d) {
  const k = d?.type
  if (!Object.hasOwn(schemas, k) || !schemas[k].safeParse(d).success) return false
  if (Object.hasOwn(visual, k)) return checkVisual(d)
  if (k === 'knowledge') return consistent(d)
  if (graphs.includes(k)) {
    const ids = new Set(d.nodes.map((x) => x.id))
    return ids.size === d.nodes.length && d.edges.every((x) => ids.has(x.from) && ids.has(x.to))
  }
  if (k === 'table') return d.rows.every((r) => r.length === d.columns.length)
  if (k === 'quiz') return d.correct < d.choices.length
  if (k === 'code')
    return d.files.every((f) => {
      const n = f.source.split('\n').length
      return (
        (!f.notes || f.notes.every((m) => m.line <= n)) && (!f.highlight || f.highlight.every((i) => i <= n))
      )
    })
  if (k === 'image_annotation') return d.regions.every((r) => r.x + r.w <= 100 && r.y + r.h <= 100)
  if (k === 'chart')
    return (
      d.series.every((r) => r.values.length === d.labels.length) &&
      (d.kind !== 'pie' ||
        (d.series.length === 1 &&
          d.series[0].values.every((x) => x >= 0) &&
          d.series[0].values.some((x) => x > 0))) &&
      (d.kind !== 'scatter' || d.labels.every((x) => typeof x === 'number')) &&
      (d.kind !== 'time' || d.labels.every((x) => Number.isFinite(typeof x === 'number' ? x : Date.parse(x))))
    )
  return true
}
// Only normalize quoted TeX values in math blocks. Keep JSON escaping in
// prose and code untouched, including literal examples of this protocol.
function mathFields(raw) {
  if (!/"type"\s*:\s*"(?:math|equation_derivation)"/.test(raw)) return raw
  return raw.replace(
    /([{,]\s*)"tex(?:"\s*(?::\s*)?|\s+)"((?:[^"\\]|\\.)*)"/g,
    (_, before, value) => {
      const tex = value.replace(/\\+/g, (run, i) => {
        const next = i + run.length
        if (run.length !== 1 && run.length !== 3) return run
        if (!/[a-zA-Z]/.test(value.charAt(next)) || /^u[0-9a-f]{4}/i.test(value.slice(next, next + 5))) return run
        return '\\\\'
      })
      return before + '"tex":"' + tex + '"'
    },
  )
}

export function decode(raw) {
  if (raw.length > 120000) return null
  try {
    raw = mathFields(raw)
    const closing = []
    let quote = false,
      escape = false
    const figure = /"type"\s*:\s*"illustration"/.test(raw)
    let start = 0,
      fixed = '',
      repairs = 0
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i]
      if (escape) {
        escape = false
        continue
      }
      if (quote && c === '\\') {
        escape = true
        continue
      }
      if (c === '"') quote = !quote
      else if (!quote && '{['.includes(c)) {
        closing.push(c === '{' ? '}' : ']')
        if (closing.length > 16) return null
      } else if (!quote && '}]'.includes(c)) {
        if (figure && c === '}' && closing.at(-1) === ']' && closing.at(-2) === '}' && repairs < 3) {
          closing.pop()
          fixed += raw.slice(start, i) + ']'
          start = i
          repairs++
        }
        if (closing.pop() !== c) return null
        // Ignore one redundant object closer only after a complete root.
        // The resulting object still has to pass every schema and semantic check.
        if (!closing.length && c === '}' && /^\s*}\s*$/.test(raw.slice(i + 1))) {
          raw = raw.slice(0, i + 1)
          break
        }
        if (!closing.length && figure && /^\s*\]\s*}\s*$/.test(raw.slice(i + 1))) {
          raw = raw.slice(0, i + 1)
          repairs++
        }
      }
    }
    // Only complete unambiguous missing containers at the end of a closed fence.
    if (quote || closing.length > 3) return null
    let obj = JSON.parse(fixed + raw.slice(start) + closing.reverse().join(''))
    if (repairs && obj?.type !== 'illustration') return null
    if (obj?.type === 'illustration') obj = expandPaths(obj)
    if (obj?.type === 'flow' && obj.edges) obj = flowShape(obj)
    // Keep saved conversations legible without accepting old widgets as live components.
    if (['interactive_example', 'algorithm_trace'].includes(obj?.type)) {
      const notes = Array.isArray(obj.frames)
        ? obj.frames
            .map((f) => f?.note)
            .filter((n) => typeof n === 'string')
            .slice(0, 150)
        : []
      const values =
        Array.isArray(obj.values) && obj.values.every(Number.isFinite)
          ? obj.values.slice(0, 24).join(', ')
          : ''
      return {
        type: 'plain',
        text:
          [typeof obj.title === 'string' && obj.title, values, ...notes].filter(Boolean).join('\n') ||
          'Archived interactive example removed.',
      }
    }
    return valid(obj) ? obj : null
  } catch {
    return null
  }
}
function legacy(lang, body) {
  let lines = body
    .trim()
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
  if (lang === 'flow')
    return {
      v: 1,
      type: 'step_by_step',
      steps: lines
        .flatMap((r) => r.split(/→|->/))
        .map((x, i) => ({ label: 'Step ' + (i + 1), text: x.trim() })),
    }
  if (lang === 'chart' && lines.length) {
    const rows = lines.map((r) =>
      r
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((x) => x.trim()),
    )
    const header = isNaN(parseFloat(rows[0][1])) ? rows.shift() : []
    if (rows.length && rows[0].length <= 11 && rows.every((r) => r.length === rows[0].length))
      return {
        v: 1,
        type: 'chart',
        kind: 'bar',
        labels: rows.map((r) => r[0]),
        series: rows[0].slice(1).map((_, i) => ({
          name: header[i + 1] || 'Series ' + (i + 1),
          values: rows.map((r) => Number(r[i + 1].replace(/%$/, ''))),
        })),
      }
  }
}
// Missing fences are recoverable only when the complete JSON is valid on
// its own. Never close a truncated object or promote a partial model result.
function completeBlock(body) {
  if (body.length > 120000) return null
  try {
    const obj = JSON.parse(body)
    return valid(obj) ? obj : null
  } catch {
    return null
  }
}
function fence(lang, name, body, done, live) {
  if (lang === 'bun' || lang === 'bun-v1') {
    if (!done && live) {
      // Parts contain only scalar fields and arrays. Only a closed part object
      // can end a preview. Validate the entire prefix before it reaches React.
      if (body.length <= 120000 && /"type"\s*:\s*"illustration"/.test(body)) {
        const end = body.lastIndexOf('}')
        if (end >= 0) {
          const prefix = body.slice(0, end + 1)
          const result = decode(prefix)
          if (result?.type === 'illustration') return { ...result, partial: true }
        }
      }
      return { type: 'pending' }
    }
    const block = done ? decode(body) : completeBlock(body)
    return block || { type: 'fallback', text: body }
  }
  if (lang === 'flow' || lang === 'chart') {
    if (!done && live) return { type: 'pending' }
    const b = legacy(lang, body)
    if (b && valid(b)) return b
  }
  if ((lang === 'math' || lang === 'latex') && done && body.length < 6000) return { type: 'math', tex: body }
  if (lang === 'diff' && done && !body.includes('@@') && body.length <= 22000)
    return {
      type: 'code_diff',
      before: body
        .split('\n')
        .filter((l) => !l.startsWith('+'))
        .map((l) => l.replace(/^[- ]/, ''))
        .join('\n'),
      after: body
        .split('\n')
        .filter((l) => !l.startsWith('-'))
        .map((l) => l.replace(/^[+ ]/, ''))
        .join('\n'),
    }
  return { type: 'code', files: [{ language: lang, name: name || '', source: body }], partial: !done && live }
}
// Append-only parser freezes complete sections and rescans just the open tail.
export function parser() {
  let frozen = [],
    cursor = 0,
    last = ''
  return function parse(raw, live = false) {
    if (raw.length > 1000000)
      return [
        {
          type: 'fallback',
          text: raw.slice(0, 24000),
          issue: 'Large answer. Use Copy answer to get the complete source.',
        },
      ]
    // A leading complete v1 table is sometimes returned without its fence.
    if (/^\s*\{\s*"v"\s*:\s*1\s*,\s*"type"\s*:\s*"table"/.test(raw)) {
      const end = raw.indexOf('\n', raw.indexOf('{'))
      const line = end < 0 ? raw : raw.slice(0, end)
      if (line.trimEnd().endsWith('}') && completeBlock(line)?.type === 'table')
        raw = '```bun\n' + line + '\n```' + raw.slice(line.length)
    }
    // Recover an unfenced leading Bun math line without consuming later prose.
    // Explicit JSON code examples still go through the ordinary code renderer.
    if (/^\s*\{\s*"v"\s*:\s*1\s*,\s*"type"\s*:\s*"(math|equation_derivation)"/.test(raw)) {
      const newline = raw.indexOf('\n', raw.indexOf('{'))
      const line = newline < 0 ? raw : raw.slice(0, newline)
      if (line.length <= 120000 && (line.trimEnd().endsWith('}') || newline < 0)) {
        if (live && !line.trimEnd().endsWith('}')) return [{ key: 0, type: 'pending' }]
        raw = '```bun\n' + line + '\n```' + raw.slice(line.length)
      }
    }
    raw = boundaries(raw, live)
    if (!raw.startsWith(last)) {
      cursor = 0
      frozen = []
    }
    last = raw
    const result = frozen.slice()
    const push = (v, end, lock) => {
      v.key = result.length
      result.push(v)
      if (lock) {
        cursor = end
        frozen.push(v)
      }
    }
    while (cursor < raw.length) {
      if (result.length >= 360) {
        result.push({ key: cursor, type: 'plain', text: raw.slice(cursor) })
        break
      }
      const tail = raw.slice(cursor)
      const start = /^ {0,3}(`{3,16}|~{3,16})([^\n]{0,320})\n/m.exec(tail)
      let end = start ? start.index : tail.length
      const section = /\n(?=#{1,5} +)/.exec(tail.slice(0, end))
      if (section) end = section.index + 1
      if (end > 0) {
        let chunk = tail.slice(0, end)
        if (live && end === tail.length) {
          const math = chunk.match(/^\s*\$\$/gm)
          if (math?.length % 2 === 1 && !chunk.trimEnd().endsWith('$$'))
            chunk = chunk.replace(/(^|\n)\$\$[^\n]*\n?([^$]*)$/, '$1\n\n_Typesetting equation…_')
          if (/\n\|[^\n]*\n\|[ :|-]*\n/.test(chunk) && !chunk.endsWith('\n') && !chunk.endsWith('|'))
            chunk = chunk.replace(/\n\|[^\n]*$/, '')
        }
        push(
          { type: chunk.length > 60000 ? 'plain' : 'markdown', text: chunk },
          cursor + end,
          end < tail.length,
        )
        if (end === tail.length) break
        continue
      }
      let skip = start[0].length
      const [name, ...rest] = start[2].trim().split(/\s+/)
      let tag = name.toLowerCase()
      if (!tag && tail.slice(skip).startsWith('```bun\n')) {
        skip += 7
        tag = 'bun'
      }
      const rem = tail.slice(skip)
      let close = new RegExp(
        '^ {0,3}' + start[1][0] + '{' + start[1].length + ',}[ \\t]*(?:\\n|$)',
        'm',
      ).exec(rem)
      if (tag === 'bun') {
        const loose = /^```(?= [A-Z])/m.exec(rem)
        if (loose && (!close || loose.index < close.index)) {
          close = loose
          close.loose = true
        }
      }
      const body = close ? rem.slice(0, close.index).replace(/\n$/, '') : rem
      const lock = close && (close.loose || !live || close[0].endsWith('\n'))
      push(
        fence(tag, rest.join(' '), body, !!close, live),
        cursor + skip + (close ? close.index + close[0].length : rem.length),
        lock,
      )
      if (!lock) break
    }
    return result
  }
}
