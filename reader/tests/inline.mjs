import assert from 'node:assert/strict'
import { parser, valid } from '../src/protocol.mjs'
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
