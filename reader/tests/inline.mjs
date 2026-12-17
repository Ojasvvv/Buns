import assert from 'node:assert/strict'
import { decode, parser, valid } from '../src/protocol.mjs'
const parse = parser()
for (const old of [
  { type: 'interactive_example', mode: 'merge_sort', values: [8, 1] },
  { type: 'algorithm_trace', frames: [{ note: 'Compare' }] },
]) {
  assert.equal(valid({ ...old, v: 1 }), false)
  const raw = '```bun\n' + JSON.stringify(old) + '\n```\n'
  assert.equal(parse(raw, true)[0].type, 'plain')
  assert.equal(parse(raw)[0].text, old.values ? '8, 1' : 'Compare')
}
const table = { v: 1, type: 'table', columns: ['A', 'B'], rows: [['one', 'two']] }
const fenced = (body) => '```bun\n' + body + '\n```\n'
assert.equal(parser()(fenced(JSON.stringify(table) + '}'))[0].type, 'table')
assert.equal(parser()(fenced(JSON.stringify(table) + '} trailing'))[0].type, 'fallback')
assert.equal(parser()(fenced(JSON.stringify({ ...table, rows: [['one']] }) + '}'))[0].type, 'fallback')
const math = String.raw`{"v":1,"type":"math","tex":"\frac{1}{2}+\sqrt{3}+\text{cm}"}`
assert.equal(parser()(math)[0].type, 'math')
assert.equal(decode(math).tex, String.raw`\frac{1}{2}+\sqrt{3}+\text{cm}`)
assert.equal(parser()('```json\n' + math + '\n```')[0].type, 'code')
assert.equal(parser()('{"v":1,"type":"example"}')[0].type, 'markdown')
const matrix = String.raw`\begin{matrix}x&y\\z&w\end{matrix}`
assert.equal(decode(JSON.stringify({v:1, type:'math',tex:matrix})).tex, matrix)
const withProse = math + '\n\nKeep the following explanation.'
assert.equal(parser()(withProse).at(-1).text.trim(), 'Keep the following explanation.')

const serialized = JSON.stringify(table)
const suffix = '\n\nA paragraph after the table.'
for (const example of [
  serialized,
  '```bun\n' + serialized + '```',
  '```bun' + serialized + '```',
  '```bun-v1' + serialized + '\n```',
  fenced(serialized).replaceAll('\n', '\r\n'),
]) {
  const raw = example + suffix
  for (const size of [1, 2, 5, 13, 37, 100]) {
    const stream = parser()
    for (let i = 0; i < raw.length; i += size) stream(raw.slice(0, i), true)
    const result = stream(raw, false)
    assert.equal(result[0].type, 'table', example)
    assert.equal(result.at(-1).text.trim(), suffix.trim())
    assert.deepEqual(result, parser()(raw, false))
  }
}
assert.equal(parser()('```bun\n' + serialized)[0].type, 'table')
assert.equal(parser()('```bun\n' + serialized.slice(0,-1))[0].type, 'fallback')
assert.equal(parser()('```json\n' + serialized + '\n```')[0].type, 'code')
assert.equal(parser()('~~~~markdown\n```bun' + serialized + '```\n~~~~')[0].files[0].source, '```bun' + serialized + '```')
assert.equal(parser()('{"v":1,"type":"table","rows":[]}')[0].type, 'markdown')
console.log('Settled tables, compact fences, CRLF and literal examples passed')

for (const version of ['bun', 'bun-v1']) {
  const raw = 'Compare these.```' + version + serialized + '```' + suffix
  for (const live of [true, false]) {
    const blocks = parser()(raw, live)
    assert.deepEqual(blocks.map(b => b.type), ['markdown', 'table', 'markdown'])
    assert.equal(blocks[0].text.trim(), 'Compare these.')
    assert.equal(blocks[2].text.trim(), suffix.trim())
  }
}

// Recover complete objects between paragraphs without touching code examples.
const pair = ['## Compare', serialized, 'More detail', serialized, 'End'].join('\n\n')
for (const size of [1, 2, 7, 24, 100]) {
  const incremental = parser()
  for (let i = 0; i < pair.length; i += size) incremental(pair.slice(0, i), true)
  const blocks = incremental(pair, false)
  assert.equal(blocks.filter(b => b.type === 'table').length, 2)
  assert.deepEqual(blocks, parser()(pair))
  assert.equal(blocks.at(-1).text.trim(), 'End')
}
for (const code of ['```json', '~~~~json', '````markdown']) {
  const example = 'Literal example\n' + code + '\n' + serialized + '\n' + code.match(/^[`~]+/)[0]
  assert.equal(parser()(example).at(-1).files[0].source, serialized)
}
assert.equal(parser()('    ' + serialized)[0].type, 'markdown')
assert.equal(parser()('$$\n' + serialized + '\n$$')[0].type, 'markdown')

// Repeatable chunk boundaries, including splits inside Unicode and CRLF pairs.
// The settled result must match a fresh parse of the same message.
const mixedTable = JSON.stringify({ ...table, rows: [['water', '💧']] })
const examples = [
  '## One', 'Text.', '\n', '- **test**', '| A | B |\n|---|---|\n| 1 | 2 |',
  mixedTable, fenced(mixedTable).trimEnd(), '$$\nx+y\n$$',
  '```json\n' + mixedTable + '\n```', '```js\nlet n=1\n```', '### Three',
  '🚰 café', 'text.```bun' + mixedTable + '```',
]
let seed = 5109
function randomWord() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed
}
let states = 0
for (let n = 0; n < 500; n++) {
  const raw = Array.from({ length: 2 + randomWord() % 6 }, () => examples[randomWord() % examples.length])
    .join(n % 2 ? '\n\n' : '\r\n')
  const incremental = parser()
  for (let end = 1; end < raw.length; end += randomWord() % 17 + 1) {
    incremental(raw.slice(0, end), true)
    states++
  }
  assert.deepEqual(incremental(raw, false), parser()(raw), 'Mixed stream ' + n)
}
console.log(states, 'intermediate states and 500 mixed settlements passed')
