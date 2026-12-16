import assert from 'node:assert/strict'
import fs from 'node:fs'
import { parser } from '../src/protocol.mjs'
import { browserPage } from './host.mjs'
let row = JSON.parse(fs.readFileSync('tests/stream.json'))
const { browser, page, errors } = await browserPage([{ q: row.q, id: 'test', a: '' }])
try {
  const parse = parser()
  let body = ''
  for (let part of row.events) {
    body += part
    parse(body, true)
  }
  console.log(
    'stream',
    parse(body, true)
      .map((b) => (b.type === 'markdown' ? '.' : b.type))
      .join(' '),
  )
  console.log(
    'settled',
    parse(row.a)
      .map((b) => (b.type === 'markdown' ? '.' : b.type))
      .join(' '),
  )
  const packets = []
  for (let i = 0; i < row.events.length; i += 12) packets.push(row.events.slice(i, i + 12).join(''))
  for (const packet of packets) {
    await page.evaluate((part) => {
      data.busy = true
      data.turns[0].a += part
      data.rev++
    }, packet)
    await page.waitForTimeout(210)
  }
  await page.waitForTimeout(900)
  const counts = async () =>
    Promise.all(
      ['.table table', '.katex', '.chart canvas', '.viewport img', '.code', '.problem'].map((s) =>
        page.locator(s).count(),
      ),
    )
  console.log('Before final', await counts())
  await page.evaluate((a) => {
    window.first = document.querySelector('.code')
    window.figure = document.querySelector('.viewport img')
    data.busy = false
    data.turns[0].a = a
    data.rev++
  }, row.a)
  await page.waitForTimeout(1400)
  const n = await counts()
  console.log(
    'After final',
    n,
    'stable',
    await page.evaluate(() => [
      first === document.querySelector('.code'),
      figure === document.querySelector('.viewport img'),
    ]),
  )
  assert.ok(n[0] && n[1] && n[2] && n[3] && n[4] >= 2 && !n[5])
  await page.locator('button[title="Copy KRunner link"]').first().click()
  assert.match(await page.evaluate(() => window.copied), /^\?\? test-part-/)
  await page
    .locator('.chart')
    .first()
    .evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'tests/chart.png' })
  await page.getByRole('button', { name: 'Switch theme' }).click()
  await page
    .locator('.viewport')
    .first()
    .evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(800)
  await page.screenshot({ path: 'tests/dark.png' })
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
