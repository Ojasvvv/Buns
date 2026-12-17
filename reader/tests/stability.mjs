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
  const send = page.getByRole('button', { name: 'Send (Enter)' })
  await send.waitFor()
  await page.locator('textarea').fill('Third')
  await page.locator('textarea').press('Enter')
  await page.waitForFunction(() => data.turns.length === 3 && data.busy)
  await page.evaluate(() => {
    data.turns.at(-1).a = 'Here.## Example\n```pythondef hello():\n    pass\n```\n'
    data.rev++
  })
  await page.getByRole('heading', { name: 'Example' }).waitFor()
  await page.locator('article figure.code').waitFor()
  await page.evaluate(() => {
    window.liveCode = document.querySelector('article figure.code')
    data.busy = false
    data.rev++
  })
  await send.waitFor()
  assert.equal(await page.evaluate(() => liveCode.isConnected), true)
  assert.equal(await page.locator('article h2').innerText(), 'Example')
  await page.getByRole('button', { name: 'Copy file' }).click()
  assert.equal(await page.evaluate(() => copied), 'def hello():\n    pass')
  assert.deepEqual(errors, [])
  console.log('Follow-up kept dark mode and sent no panel resize requests')
} finally {
  await browser.close()
}

const history = await browserPage(Array.from({ length: 60 }, (_, i) => ({
  id: 'turn-' + i, q: 'Question ' + i, a: 'Reply ' + i,
})))
try {
  const p = history.page
  p.setDefaultTimeout(3500)
  await p.locator('.question').waitFor()
  await p.keyboard.press('Alt+ArrowLeft')
  await p.getByText('Question 58', { exact: true }).waitFor()
  await p.evaluate(() => {
    data.turns.shift()
    data.turns.push({ id: 'turn-60', q: 'Question 60', a: 'New reply' })
    data.rev++
    data.used = 65000
  })
  await p.getByText('49.6% context').waitFor()
  assert.equal(await p.locator('.question').innerText(), 'Question 58')
  await p.keyboard.press('Alt+ArrowRight')
  assert.equal(await p.locator('.question').innerText(), 'Question 59')
  await p.keyboard.press('Alt+ArrowRight')
  assert.equal(await p.locator('.question').innerText(), 'Question 60')
  assert.deepEqual(history.errors, [])
} finally {
  await history.browser.close()
}
