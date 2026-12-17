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
