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
const joined = [
  'First.## More detail',
  'Steps:- **First** read the equation.',
  raw,
  '```pythondef greet():\n    pass\n```',
  '````\n' + answer + '````',
  'Final paragraph.',
].join('\n\n')
const prices = [
  '## Prices from $5 to $12 ##',
  'A costs $5 and B costs $12. That is $17 total.',
  'Prices start at $3.50, up to $18.',
  'The range is $1,200–$1,500.',
  'Compare $5 with $x + y$ or $21 \\times 19$.',
  'Keep `$5 and $12` and `\\(literal\\)`. Render \\(x^2\\).',
  '    string = \\(foo\\)  ',
  '    total = "$5 to $12"',
  '\\[\n    a + b = c\n\\]',
].join('\n\n')
const parse = parser()
for (let i = 1; i < answer.length; i += 11) parse(answer.slice(0, i), true)
assert.equal(parse(answer)[0].type, 'equation_derivation')
const { browser, page, errors } = await browserPage([
  { id: 'prices', q: 'Prices and math', a: prices },
  { id: 'joined', q: 'Worked example', a: joined },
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
  await page.locator('header button[aria-label^="Previous"]').click()
  await page.getByRole('heading', { name: 'More detail' }).waitFor()
  assert.equal(await page.locator('ul li strong').innerText(), 'First')
  await page.locator('.derivation .katex').nth(3).waitFor()
  await page.getByText('Final paragraph.').waitFor()
  assert.equal(await page.locator('.problem').count(), 0)
  const files = page.getByRole('button', {name:'Copy file'})
  await files.first().click()
  assert.equal(await page.evaluate(() => copied), 'def greet():\n    pass')
  await files.last().click()
  assert.equal(await page.evaluate(() => copied), answer.trimEnd())
  await page.getByRole('button', {name:'Copy answer'}).click()
  assert.equal(await page.evaluate(() => copied), joined)
  await page.locator('header button[aria-label^="Previous"]').click()
  await page.getByText('Prices and math').waitFor()
  assert.equal(await page.locator('article h2').innerText(), 'Prices from $5 to $12')
  for (const text of prices.split('\n\n').slice(1, 4))
    assert.ok((await page.locator('article').innerText()).includes(text), text)
  await page.locator('article .katex').nth(3).waitFor()
  assert.equal(await page.locator('article .katex').count(), 4)
  assert.match(await page.locator('article').innerText(), /Compare \$5 with/)
  assert.equal(await page.locator('article p > code').last().textContent(), '\\(literal\\)')
  await page.getByRole('button', {name:'Copy file'}).click()
  assert.equal(await page.evaluate(() => copied), 'string = \\(foo\\)  \n\ntotal = "$5 to $12"')
  assert.deepEqual(errors, [])
} finally { await browser.close() }
console.log('Derivations, prices alongside math, joined blocks, literal files and copy passed')
