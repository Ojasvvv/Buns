import assert from 'node:assert/strict'
import { browserPage } from './host.mjs'

const answer = 'A long reply. '.repeat(700)
const { browser, page, errors } = await browserPage([{ id: 'one', q: 'Question', a: answer }],
  { viewport: { width: 520, height: 420 } })
try {
  page.setDefaultTimeout(3500)
  const input = page.locator('textarea')
  const copy = page.getByRole('button', { name: 'Copy answer', exact: true })
  await copy.waitFor()
  const visible = await copy.evaluate(b => b.getBoundingClientRect().bottom < document.querySelector('footer').getBoundingClientRect().top)
  await page.locator('main').evaluate(el => el.scrollTop = el.scrollHeight / 2)
  assert.ok(await copy.evaluate(b => b.getBoundingClientRect().top >= document.querySelector('main').getBoundingClientRect().top - 1))
  await copy.click()
  assert.equal(await page.evaluate(() => copied), answer)
  await page.locator('input[type=file]').setInputFiles({ name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from('x') })
  await page.locator('.tray .error').waitFor()
  await input.fill('/new')
  await input.press('Enter')
  await page.locator('.empty').waitFor()
  const sent = await page.evaluate(() => ops.filter(o => ['new', 'askRich'].includes(o)))
  assert.deepEqual({visible, sent}, {visible: true, sent: ['new']})
  assert.equal(await input.inputValue(), '')
  assert.equal(await input.evaluate(el => el === document.activeElement), true)
  await input.fill('Next question')
  await input.press('Enter')
  await page.waitForFunction(() => data.busy)
  assert.equal(await page.evaluate(() => data.turns.length), 1)
  assert.deepEqual(errors, [])
  console.log('Visible output copy and in-dialog /new passed')
} finally {
  await browser.close()
}

for (const source of ['selection', 'screen']) {
  const { browser, page, errors } = await browserPage([
    { id: 'sample', q: 'Explain this', a: '## tide_times\n\nExample', [source]: true }
  ])
  try {
    page.setDefaultTimeout(4000)
    assert.equal(await page.locator('h2').innerText(), 'tide_times')
    await page.getByRole('button', { name: 'Retry as a new turn' }).click()
    await page.waitForFunction(() => data.busy)
    assert.deepEqual(await page.evaluate(() => lastAsk), {
      text: 'Explain this', retry: true, images: [], screen: source === 'screen', selection: source === 'selection'
    })
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
}

const commands = await browserPage([{ id: 'one', q: 'Example', a: 'Copy this' }])
try {
  const p = commands.page
  p.setDefaultTimeout(3500)
  const input = p.locator('textarea')
  await p.locator('.question').waitFor()
  await input.fill('/stop')
  await input.press('Enter')
  assert.equal(await p.evaluate(() => ops.includes('askRich')), false)
  await p.evaluate(() => { data.busy = true; data.rev++ })
  await p.getByRole('button', {name: 'Stop', exact: true}).waitFor()
  await input.fill('/copy')
  await input.press('Enter')
  await p.waitForFunction(() => window.copied === 'Copy this')
  await input.fill('/stop')
  await input.press('Enter')
  await p.waitForFunction(() => !data.busy)
  assert.equal(await p.evaluate(() => ops.filter(o => o === 'stop').length), 1)
  assert.deepEqual(commands.errors, [])
} finally {
  await commands.browser.close()
}

const clarification = await browserPage([{ id: 'one', q: 'Explain', a: 'Checking' }])
try {
  const p = clarification.page
  p.setDefaultTimeout(4000)
  await p.locator('.question').waitFor()
  await p.locator('input[type=file]').setInputFiles('tests/code0.png')
  await p.locator('.draftPreview img').waitFor()
  await p.evaluate(() => {
    data.turns[0].a = 'Which tide?'
    data.needsAnswer = true
    data.rev++
  })
  await p.getByText('Which tide?', { exact: true }).waitFor()
  assert.ok(await p.getByRole('button', { name: 'Retry as a new turn' }).isDisabled())
  assert.ok(await p.getByRole('button', { name: 'Attach images (Ctrl+O)' }).isDisabled())
  await p.locator('textarea').fill('High')
  await p.locator('textarea').press('Enter')
  await p.waitForFunction(() => data.busy)
  assert.deepEqual(await p.evaluate(() => lastAsk), { text: 'High', images: [] })
  assert.equal(await p.locator('.tray img').count(), 1)
  assert.deepEqual(clarification.errors, [])
} finally {
  await clarification.browser.close()
}
