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
  algorithm_trace: {
    frames: arr(o({ values: arr(value, 64), active: z.array(idx).max(64).optional(), note: s }), 150),
  },
  memory_visualization: {
    cells: arr(o({ address: short, value, group: short.optional(), note: s.optional() }), 160),
  },
  interactive_example: {
    mode: z.enum(['paging', 'linear', 'compound', 'binary_search', 'merge_sort']),
    values: arr(num, 24).optional(),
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
  if (graphs.includes(k)) {
    const ids = new Set(d.nodes.map((x) => x.id))
    return ids.size === d.nodes.length && d.edges.every((x) => ids.has(x.from) && ids.has(x.to))
  }
  if (k === 'table') return d.rows.every((r) => r.length === d.columns.length)
  if (k === 'quiz') return d.correct < d.choices.length
  if (k === 'algorithm_trace')
    return d.frames.every((f) => !f.active || f.active.every((i) => i < f.values.length))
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
      (k !== 'pie' ||
        (d.series.length === 1 &&
          d.series[0].values.every((x) => x >= 0) &&
          d.series[0].values.some((x) => x > 0))) &&
      (k !== 'scatter' || d.labels.every((x) => typeof x === 'number')) &&
      (k !== 'time' || d.labels.every((x) => Number.isFinite(typeof x === 'number' ? x : Date.parse(x))))
    )
  return true
}
export function decode(raw) {
  if (raw.length > 120000) return null
  try {
    let depth = 0,
      quote = false,
      escape = false
    for (const c of raw) {
      if (escape) {
        escape = false
        continue
      }
      if (quote && c === '\\') {
        escape = true
        continue
      }
      if (c === '"') quote = !quote
      else if (!quote && '{['.includes(c) && ++depth > 16) return null
      else if (!quote && '}]'.includes(c)) depth--
    }
    const obj = JSON.parse(raw)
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
        series: rows[0]
          .slice(1)
          .map((_, i) => ({
            name: header[i + 1] || 'Series ' + (i + 1),
            values: rows.map((r) => Number(r[i + 1].replace(/%$/, ''))),
          })),
      }
  }
}
function fence(lang, name, body, done, live) {
  if (lang === 'bun' || lang === 'bun-v1') {
    if (!done && live) return { type: 'pending' }
    const block = done && decode(body)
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
    if (live)
      raw = raw
        .replace(/^```(bun|bun-v1)(?=\{)/gm, '```$1\n')
        .replace(
          /^```(python|javascript|typescript|jsx|tsx|rust|java|bash|go)(?=def |import |from |class |function |\/\*|\/\/|const |fn |#|package |public )/gm,
          '```$1\n',
        )
        .replace(/^(#{1,5} [^\n#]+)(#{2,5} )/gm, '$1\n\n$2')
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

// If a requested simulation was omitted or malformed, compute one locally.
// Never reinterpret rejected fields as props. Use only the user's numeric list.
export function withSimulation(blocks,question,live){
 if (live||!question||!/\b(playable|interactive|animate|animation|visualize|walkthrough)\b/i.test(question)
     || /\b(no|without|don't|avoid|only)\b/i.test(question)
     || blocks.some(b=>b.type==='interactive_example'||b.type==='algorithm_trace')) return blocks
 const mode=/\bmerge[ -]?sort\b/i.test(question)?'merge_sort':/\bbinary search\b/i.test(question)?'binary_search':null
 if(!mode)return blocks
 const example={v:1,type:'interactive_example',mode,title:'Interactive '+mode.replace('_',' ')}
 const numbers=question.match(/-?\d+(?:\.\d+)?(?:[,\s]+-?\d+(?:\.\d+)?)+/g)
 if(numbers?.length===1)example.values=numbers[0].split(/[,\s]+/).map(Number)
 if(!valid(example))return blocks
 const idx=blocks.findIndex(b=>b.type==='fallback'&&b.text.length<120000&&/"type"\s*:\s*"(algorithm_trace|interactive_example)"/.test(b.text))
 if(idx<0)return [...blocks,{...example,key:'local'}]
 return blocks.map((b,i)=>i===idx?{...example,key:b.key}:b)
}
