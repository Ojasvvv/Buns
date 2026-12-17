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

// The provider can return the exact whitespace-depleted stream as its final
// answer. Keep the same structure and source lines at settlement and on reopen.
for (const [joined, expected] of [
  ['Short answer.## More\nDetails', 'Short answer.\n\n## More\nDetails'],
  ['Steps:- **First** open it.', 'Steps:\n- **First** open it.'],
  ['## Choices### First', '## Choices\n\n### First'],
  ['```pythondef greet():\n    pass\n```', '```python\ndef greet():\n    pass\n```'],
  ['```jsconst x = 1\n```', '```js\nconst x = 1\n```'],
]) {
  const p = parser()
  for (let i = 1; i < joined.length; i++) p(joined.slice(0, i), true)
  for (const rendered of [p(joined, true), p(joined), parser()(joined)])
    assert.deepEqual(rendered, parser()(expected), joined)
}
for (const text of ['`Joined.## More`', '    Joined.## More', '$Joined.## More$', 'A number ### 3']) {
  assert.equal(parser()(text)[0].text, text)
}
for (const outer of ['````', '~~~~', '````markdown', '`````']) {
  const example = outer + '\n' + fenced(serialized) + outer.match(/^[`~]+/)[0]
  assert.equal(parser()(example)[0].files[0].source, fenced(serialized).trimEnd())
}
for (const candidate of [math, JSON.stringify({ v: 1, type: 'equation_derivation', steps: [{ tex: 'x', why: 'Given' }] })]) {
  const source = 'An explanation.\n\n' + candidate + '\n\nThe conclusion.'
  const blocks = parser()(source)
  assert.deepEqual(blocks.map(b => b.type), ['markdown', decode(candidate).type, 'markdown'])
  assert.equal(blocks.at(-1).text.trim(), 'The conclusion.')
  for (const example of ['    ' + candidate, '$$\n' + candidate + '\n$$', '\\[\n' + candidate + '\n\\]', '```json\n' + candidate + '\n```'])
    assert.equal(parser()(example).some(b => b.type === decode(candidate).type), false)
}
for (const source of [math, serialized]) {
  const partial = 'Here it is.\n' + source.slice(0, -4)
  assert.equal(parser()(partial, true).at(-1).type, 'pending')
}
for (const version of ['bun', 'bun-v1']) {
  for (const suffix of ['followed by prose.', 'अगला चरण', '**Key point**']) {
    const joined = '```' + version + '\n' + serialized + '\n``` ' + suffix
    const blocks = parser()(joined)
    assert.deepEqual(blocks.map(b => b.type), ['table', 'markdown'])
    assert.equal(blocks[1].text.trim(), suffix)
  }
}
console.log('Joined structural boundaries, nested examples and inline derivations passed')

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
  math, 'First.## Next', 'Steps:- **First** check.', '```jsconst a = 1\n```',
  '````\n' + fenced(mixedTable) + '````', 'Price $5 to $9', 'The formula $x^2$',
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
    const prefix = raw.slice(0, end)
    assert.deepEqual(incremental(prefix, true), parser()(prefix, true), 'Mixed prefix ' + n + '/' + end)
    states++
  }
  assert.deepEqual(incremental(raw, false), parser()(raw), 'Mixed stream ' + n)
}
console.log(states, 'intermediate states and 500 mixed settlements passed')
