import assert from 'node:assert/strict'
import { browserPage } from './host.mjs'

const { browser, page, errors } = await browserPage([
  { id: 'old', q: 'Previous question', a: 'Previous reply' },
  { id: 'new', q: 'Current question', a: 'First line' },
])
try {
  page.setDefaultTimeout(4000)
  async function copy(selector, expected) {
    await page.locator(selector).click()
    assert.equal(await page.evaluate(() => window.copied), expected)
  }
  await copy('[aria-label="Copy question"]', 'Current question')
  await copy('[aria-label="Copy answer"]', 'First line')
  await page.evaluate(() => {
    data.turns[1].a += '\n\n**Another line**'
    data.busy = true
    data.rev++
  })
  await page.getByText('Another line').waitFor()
  await copy('.replyActions button', 'First line\n\n**Another line**')
  await page.locator('header button[aria-label^="Previous"]').click()
  await copy('.replyActions button', 'Previous reply')
  await copy('[aria-label="Copy question"]', 'Previous question')
  assert.deepEqual(errors, [])
  console.log('Question, streaming reply and history copy passed')
} finally {
  await browser.close()
}

const literal = String.raw`\(x + y\)`
const inline = await browserPage([
  { id: 'math', q: 'Show the notation', a: 'Write ' + '\x60' + literal + '\x60' + ' to render ' + literal + '.' },
])
try {
  inline.page.setDefaultTimeout(3500)
  await inline.page.locator('article .katex').waitFor()
  assert.equal(await inline.page.locator('article code').innerText(), literal)
  assert.deepEqual(inline.errors, [])
} finally {
  await inline.browser.close()
}
