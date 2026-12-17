import assert from 'node:assert/strict'
import { browserPage } from './host.mjs'
import { decode, parser } from '../src/protocol.mjs'

const raw = String.raw`{"v":1,"type":"equation_derivation","title":"Reading the attention formula","steps":[{"tex":"Q K^T","why":"Dot product of every query with every key -> a score matrix: how relevant is token j to token i?"},{"tex":"/ \\\sqrt{d_k}","why":"Scale down by sqrt of head size so scores don't grow too large and saturate softmax."},{"tex":"\\\text{softmax}(\\\cdot)","why":"Turn each row's raw scores into weights that sum to 1 — a probability distribution over tokens."},{"tex "\\\cdot V","why":"Each token's output = weighted average of all value vectors, mixing in the tokens it attended to most."}]}`
const fence = body => '```bun\n' + body + '\n```\n'
const steps = ['Q K^T', '/ \\sqrt{d_k}', '\\text{softmax}(\\cdot)', '\\cdot V']
assert.deepEqual(decode(raw)?.steps.map(s => s.tex), steps)
assert.equal(decode(raw.replace('"v":1', '"v":2')), null)
assert.equal(decode(raw.replace('"why"', '"other"')), null)
assert.equal(decode(raw.slice(0,-9)), null)
const answer = fence(raw)
const parse = parser()
for (let i = 1; i < answer.length; i += 11) parse(answer.slice(0, i), true)
assert.equal(parse(answer)[0].type, 'equation_derivation')
const { browser, page, errors } = await browserPage([
  { id: 'partial', q: 'Interrupted', a: fence(raw.slice(0, -20)) },
  { id: 'full', q: 'Attention', a: answer },
], {viewport: {width: 380, height: 600}})
try {
  page.setDefaultTimeout(4000)
  await page.locator('.derivation .katex').nth(3).waitFor()
  assert.equal(await page.locator('.derivation li').count(), 4)
  assert.equal(await page.locator('.problem').count(), 0)
  await page.getByRole('button', {name:'Copy answer'}).click()
  assert.equal(await page.evaluate(() => copied), answer)
  await page.locator('header button[aria-label^="Previous"]').click()
  await page.locator('.problem dd').filter({hasText: 'Scale down by sqrt'}).waitFor()
  assert.doesNotMatch(await page.locator('article').innerText(), /View unrendered content|"tex"|weighted average/)
  assert.deepEqual(errors, [])
} finally { await browser.close() }
console.log('Attention derivation, original copy and interrupted fallback passed')
