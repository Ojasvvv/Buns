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

const retry = await browserPage([{ q: 'Previous question', id: 'first', a: 'Reply' }])
try {
  const p = retry.page
  p.setDefaultTimeout(3500)
  await p.locator('.question').waitFor()
  await p.locator('textarea').fill('Unsent follow-up')
  await p.locator('input[type=file]').setInputFiles('tests/code0.png')
  await p.locator('.draftPreview img').waitFor()
  await p.locator('textarea').fill('/history')
  await p.locator('textarea').press('Enter')
  await p.locator('.question').waitFor()
  assert.equal(await p.evaluate(() => ops.includes('askRich')), false)
  await p.locator('textarea').fill('Unsent follow-up')
  await p.getByRole('button', { name: 'Retry as a new turn' }).click()
  await p.getByRole('button', { name: 'Stop', exact: true }).waitFor()
  assert.equal(await p.locator('.question').count(), 1, 'retry is hidden by the attachment draft')
  assert.equal(await p.locator('textarea').inputValue(), 'Unsent follow-up')
  await p.getByRole('button', { name: 'Stop', exact: true }).click()
  await p.getByText('Stopped.', { exact: true }).waitFor()
  await p.keyboard.press('Alt+ArrowRight')
  await p.locator('.draftPreview img').waitFor()
  assert.equal(await p.locator('textarea').inputValue(), 'Unsent follow-up')
  assert.deepEqual(retry.errors, [])
} finally {
  await retry.browser.close()
}

// Finish a deliberately slow read after the user discards the attachment.
const slow = await browserPage([])
try {
  const p = slow.page
  p.setDefaultTimeout(3500)
  await p.evaluate(() => {
    FileReader.prototype.readAsDataURL = function () {
      window.finishRead = () => {
        Object.defineProperty(this, 'result', { value: 'data:image/png;base64,AA==' })
        this.onload()
        delete window.finishRead
      }
    }
  })
  for (const discard of ['remove', 'new']) {
    await p.locator('input[type=file]').setInputFiles('tests/code0.png')
    await p.waitForFunction(() => !!window.finishRead)
    if (discard === 'remove') {
      await p.getByRole('button', { name: 'Remove code0.png' }).click()
    } else {
      await p.locator('textarea').fill('/new')
      await p.locator('textarea').press('Enter')
    }
    await p.locator('.empty').waitFor()
    await p.evaluate(() => window.finishRead())
    assert.equal(await p.evaluate(() => ops.includes('ingest')), false, discard)
  }
  assert.deepEqual(slow.errors, [])
  console.log('Retry, stop and delayed attachment cancellation passed')
} finally {
  await slow.browser.close()
}
