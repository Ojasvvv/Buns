import assert from 'node:assert/strict'
import { browserPage } from './host.mjs'

const { browser, page, errors } = await browserPage([
  { id: 'old', q: 'Hello', a: 'Hi' },
  { id: 'new', q: 'Explain photosynthesis', a: 'Plants use light.' },
], { viewport: { width: 360, height: 640 }, colorScheme: 'dark' })
try {
  page.setDefaultTimeout(5000)
  const images = page.locator('.webImages img')
  assert.equal(await images.count(), 0)
  await page.evaluate(() => {
    data.turns[1].gallery = ['Leaf', 'Chloroplast', 'Light'].map((title) => ({
      id: title, title, caption: 'Example ' + title,
      site: 'example.org', source: 'https://example.org/' + title + '.jpg',
    }))
    data.rev++
  })
  await images.last().waitFor()
  assert.equal(await images.count(), 3)
  assert.ok(await images.evaluateAll(nodes => nodes.every(n => n.src.startsWith('data:image/'))))
  assert.ok(await page.locator('main').evaluate(m => m.scrollWidth <= m.clientWidth))
  await page.getByRole('button', { name: 'Enlarge Leaf' }).press('Enter')
  await page.locator('dialog[open] img').waitFor()
  assert.equal(await page.locator('dialog a').getAttribute('href'), 'https://example.org/Leaf.jpg')
  assert.match(await page.locator('dialog a').innerText(), /example.org/)
  await page.keyboard.press('Alt+ArrowLeft')
  assert.equal(await page.locator('.question').innerText(), 'Explain photosynthesis')
  await page.keyboard.press('Escape')
  await page.locator('dialog').waitFor({ state: 'hidden' })
  await page.locator('header button[aria-label^="Previous"]').click()
  assert.equal(await images.count(), 0)
  assert.deepEqual(errors, [])
  console.log('Late image results, local thumbnails, keyboard zoom and history passed')
} finally {
  await browser.close()
}
