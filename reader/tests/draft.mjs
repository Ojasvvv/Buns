import { browserPage } from './host.mjs'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const { browser, page, errors } = await browserPage([{ q: 'First', id: 'first', a: 'Previous' }])
try {
  page.setDefaultTimeout(4000)
  await page.evaluate((preview) => {
    data.draftImage = 'photo'
    data.draftPreview = preview
    data.draftText = 'About this image'
    data.rev++
  }, readFileSync('tests/code0.png', 'base64'))
  await page.waitForSelector('.draftPreview img')
  assert.equal(await page.locator('article').count(), 0)
  assert.equal(await page.locator('textarea').inputValue(), 'About this image')
  await page.evaluate(() => {
    delete data.draftImage
    delete data.draftPreview
    delete data.draftText
  })
  await page.locator('textarea').press('Enter')
  await page.waitForSelector('.gallery img')
  const right = async (selector) => page.locator(selector).evaluate(e => e.getBoundingClientRect().right)
  assert.ok(Math.abs(await right('.gallery button') - await right('.question')) < 2)
  assert.equal(await page.evaluate(() => ops.includes('thumb')), false)
  assert.deepEqual(await page.evaluate(() => data.turns.map(t => t.q)), ['First', 'About this image'])
  assert.deepEqual(errors, [])
  console.log('Image draft, history, preview reuse and alignment passed')
} finally {
  await browser.close()
}
