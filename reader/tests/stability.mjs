import { browserPage } from './host.mjs'
import assert from 'node:assert/strict'
const { browser, page, errors } = await browserPage([{ q: 'First', id: 'first', a: 'Reply' }])
try {
  page.setDefaultTimeout(4500)
  await page.evaluate(() => {
    data.theme = 'dark'
    data.rev++
  })
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  await page.evaluate(() => {
    delete data.theme
    window.transitions = []
    new MutationObserver(() => transitions.push(document.documentElement.dataset.theme)).observe(
      document.documentElement,
      { attributes: true, attributeFilter: ['data-theme'] },
    )
  })
  await page.locator('textarea').fill('Second')
  await page.locator('textarea').press('Enter')
  await page.waitForFunction(() => data.busy)
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => {
      data.turns.at(-1).a += 'A paragraph of text. '.repeat(12) + '\n\n'
      data.rev++
    })
    await page.waitForTimeout(260)
  }
  await page.evaluate(() => {
    data.busy = false
    data.rev++
  })
  await page.waitForFunction(() => document.querySelectorAll('article p').length === 5)
  assert.deepEqual(await page.evaluate(() => transitions), [])
  assert.equal(await page.evaluate(() => ops.includes('height')), false)
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark')
  assert.equal(await page.evaluate(() => ops.filter((x) => x === 'ready').length), 1)
  assert.deepEqual(errors, [])
  console.log('Follow-up kept dark mode and sent no panel resize requests')
} finally {
  await browser.close()
}
