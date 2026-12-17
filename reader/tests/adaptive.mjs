import assert from 'node:assert/strict'
import { browserPage } from './host.mjs'
const fence = (d) => '```bun\n' + JSON.stringify({ v: 1, ...d }) + '\n```'
const label = 'Multi-layered observation '.repeat(5)
const parts = Array.from({ length: 8 }, (_, i) => ({
  label: i === 0 ? label : 'Item ' + i,
  note: 'This is a supporting explanation. '.repeat(i + 1),
  tone: ['gold', 'mint', 'orchid', 'coral'][i % 4],
  marks: [['dot', 30 + i * 65, 50 + (i % 2) * 140, 24]],
}))
const grouped =
  '{"type":"illustration","v":1,"caption":"Diagram","parts":[{"label":"Group","note":"Parallel lines","tone":"gold","marks":[["line",1,[[5,5],[10,5]],[[5,10],[10,10]]]}]}]}'
const { decode } = await import('../src/protocol.mjs')
assert.equal(decode(grouped).parts[0].marks.length, 2)
assert.equal(decode(grouped.replace('"line"', '"script"')), null)
assert.equal(decode(grouped.replace('[5,5]', '[9000,5]')), null)
const rows = [
  {
    id: 'unfamiliar',
    q: 'Which section of the ' + label + ' is selected?',
    a: [
      fence({ type: 'illustration', title: label, caption: 'Example', parts }),
      fence({ type: 'unknown', title: 'Incomplete example', items: parts }),
      fence({
        type: 'flowchart',
        nodes: [
          { id: 'a', label: 'One' },
          { id: 'b', label: 'Two' },
        ],
        edges: [{ from: 'a', to: 'b', label: 'relates to' }],
      }),
      fence({
        type: 'chart',
        kind: 'line',
        labels: ['First', 'Second'],
        series: [{ name: 'Samples', values: [1, 2] }],
      }),
    ].join('\n'),
  },
]
const { browser, page, errors } = await browserPage(rows)
page.setDefaultTimeout(6000)
try {
  await page.locator('.drawing').waitFor()
  for (const kind of ['source', 'table', 'graph'])
    await page.locator('.inspector.' + kind + ' summary').click()
  assert.equal(await page.locator('.problem dt').count(), 8)
  assert.equal(await page.locator('.nodeList>div').count(), 2)
  assert.equal(await page.locator('.inspector.table tbody tr').count(), 2)
  for (const width of [320, 390, 580, 640, 720, 1200]) {
    await page.setViewportSize({ width, height: 490 })
    await page.waitForTimeout(130)
    const overflow = await page.evaluate(() =>
      ['header', 'main', 'footer', '.plate', '.question', '.partHead h5', '.problem'].filter((sel) => {
        const el = document.querySelector(sel)
        return el.scrollWidth > el.clientWidth + 2
      }),
    )
    assert.deepEqual(overflow, [], String(width) + ': ' + overflow)
  }
  await page.getByRole('button', { name: 'Next part' }).click()
  assert.equal(await page.locator('.plateNote h5').innerText(), 'Item 1')
  await page.getByRole('button', { name: 'Previous part' }).click()
  assert.equal((await page.locator('.plateNote h5').innerText()).trim(), label.trim())
  assert.equal(await page.locator('.plateNote').evaluate((el) => getComputedStyle(el).borderLeftWidth), '0px')
  assert.deepEqual(errors, [])
  console.log('Adaptive layout and disclosure tests passed')
} finally {
  await browser.close()
}
