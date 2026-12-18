import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { executablePath } from './shots.mjs'

const browser = await chromium.launch({ executablePath, args: ['--allow-file-access-from-files'] })
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.addInitScript(() => {
    window.qt = {}
    window.requests = []
    let reply, change
    const api = {
      session: 0,
      sessionChanged: { connect(fn) { change = fn } },
      result: { connect(fn) { reply = fn } },
      request(token, op) {
        requests.push([token, op])
        if (!token.startsWith(api.session + '/')) throw Error('expired request')
        if (op === 'chatState') {
          const state = { rev: '1', turns: [{ id: 'q', q: 'Turn ' + api.session, a: 'Hello' }], theme: 'dark' }
          if (api.session === 2) window.late = () => reply(token, JSON.stringify(state))
          else reply(token, JSON.stringify(state))
        } else if (op === 'ready' && api.session === 4) {
          reply(token, JSON.stringify({ text: '/new', submit: true }))
        } else if (op === 'new') reply(token, JSON.stringify({ turns: [] }))
        else reply(token, '{}')
      },
    }
    window.show = id => { api.session = id; change() }
    const mock = class {
      constructor(t, done) { done({ objects: { bun: api } }) }
    }
    Object.defineProperty(window, 'QWebChannel', { get: () => mock, set() {} })
  })
  await page.goto('file://' + resolve('dist/index.html'))
  await page.evaluate(() => window.bunReady.then(() => true))
  assert.equal(await page.evaluate(() => requests.length), 0)
  await page.evaluate(() => show(1))
  await page.getByText('Turn 1').waitFor()
  await page.locator('textarea').fill('unsent')
  await page.waitForFunction(() => requests.some(([, op]) => op === 'ready'))
  await page.evaluate(() => show(0))
  await page.waitForSelector('textarea', { state: 'detached' })
  const before = await page.evaluate(() => requests.length)
  await page.waitForTimeout(850)
  assert.equal(await page.evaluate(() => requests.length), before)
  await page.evaluate(() => show(2))
  await page.waitForFunction(() => !!window.late)
  await page.evaluate(() => { show(0); show(3); late() })
  await page.getByText('Turn 3').waitFor()
  assert.equal(await page.locator('textarea').inputValue(), '')
  await page.evaluate(() => show(4))
  await page.waitForFunction(() => requests.some(([, op]) => op === 'new'))
  assert.deepEqual(await page.evaluate(() => requests.filter(([, op]) =>
    op === 'new' || op === 'askRich').map(([, op]) => op)), ['new'])
  assert.deepEqual(errors, [])
  console.log('Warm renderer stays idle while hidden and ignores expired responses')
} finally {
  await browser.close()
}
