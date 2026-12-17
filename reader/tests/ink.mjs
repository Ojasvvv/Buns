import { browserPage } from './host.mjs'
import { parser, valid } from '../src/protocol.mjs'
import { boundaries } from '../src/stream.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const folder = process.env.INK
const original =
  '---## How membrane fusion actually works\n\nThe core mechanism has four steps:1. **Recognition & docking** — surfaces come close. 2. **Lipid mixing** — the outer layers merge. 3. **Cytoplasm continuity** — the pore widens. 4. **Nuclear events** — nuclei may remain separate.'
const broken = parser()(original + '\n\n```bun\n{"type":"illustration"', true)
assert.equal(broken.at(-1).type, 'pending')
assert.equal(broken.find((x) => x.text?.startsWith('## ')).text.split(/\n[1-4]\. /).length, 5)
const code = '```txt\n' + original + '\n```'
const bun = (d) => '```bun\n' + JSON.stringify({ v: 1, ...d }) + '\n```\n'
assert.equal(boundaries(code, true), code)
assert.equal(boundaries('`---## code`', true), '`---## code`')
assert(!valid({ v: 1, type: 'flow', links: [{ from: 'a', to: 'a', value: 2 }] }))
assert(!valid({ v: 1, type: 'heatmap', columns: ['A'], rows: ['B'], values: [[1, 2]] }))
assert(
  !valid({
    v: 1,
    type: 'illustration',
    caption: 'Test',
    parts: [{ label: 'a', note: 'b', tone: 'gold', marks: [['script', 3, 4, 5]] }],
  }),
)
const ring = {
  type: 'illustration',
  title: 'A circular orbit',
  caption: 'Illustrative. Distances and sizes are schematic.',
  parts: [
    {
      label: 'Path',
      tone: 'mint',
      note: 'The planet follows a circular path in this example.',
      marks: [['ring', 300, 150, 115, 115]],
    },
    {
      label: 'Star',
      tone: 'gold',
      note: 'Gravity pulls the planet toward the star.',
      marks: [['dot', 300, 150, 46]],
    },
    {
      label: 'Planet',
      tone: 'coral',
      note: 'The velocity is tangent to the path.',
      marks: [
        ['dot', 415, 150, 16],
        [
          'arrow',
          3,
          [
            [415, 132],
            [415, 53],
          ],
        ],
      ],
    },
  ],
}
const prefix = bun(ring).split('},{"label"')[0] + '},{"label"'
assert.equal(parser()(prefix, true)[0].partial, true)
assert.equal(parser()(prefix, false)[0].type, 'fallback')
assert.equal(
  parser()(bun({ ...ring, parts: [{ ...ring.parts[0], marks: [['oval', 700, 150, 110, 110]] }] }))[0].type,
  'illustration',
)
assert.equal(
  parser()(bun({ ...ring, parts: [{ ...ring.parts[0], marks: [['oval', 70000, 150, 110, 110]] }] }))[0].type,
  'fallback',
)
const matrix = {
  type: 'heatmap',
  title: 'Visits by time of day',
  unit: 'visits',
  rows: ['Morning', 'Noon', 'Evening'],
  columns: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
  values: [
    [10, 12, 13, 17, 6],
    [8, 21, 34, 12, 18],
    [11, 27, 31, 24, 10],
  ],
}
const rows = [
  { q: 'Explain membrane fusion.', a: original },
  { q: 'Show a circular orbit.', a: bun(ring) },
  {
    q: 'When is the gallery busiest?',
    a: '**Wednesday at noon** has the most visits in this sample.\n\n' + bun(matrix),
  },
  {
    q: 'What is the budget split?',
    a: bun({
      type: 'flow',
      title: 'Studio budget',
      unit: 'credits',
      links: [
        { from: 'Budget', to: 'Production', value: 60 },
        { from: 'Budget', to: 'Publishing', value: 40 },
        { from: 'Production', to: 'Art', value: 50 },
        { from: 'Production', to: 'Editing', value: 10 },
      ],
    }),
  },
  {
    q: 'Show the trend.',
    a: bun({
      type: 'chart',
      kind: 'area',
      labels: matrix.columns,
      series: matrix.rows.map((name, i) => ({ name, values: matrix.values[i] })),
    }),
  },
]
if (folder)
  for (let i = 0; i < 3; i++) {
    const d = JSON.parse(fs.readFileSync(folder + '/q' + i + '.json'))
    const parse = parser()
    let raw = ''
    for (const delta of d.events) {
      raw += delta
      parse(raw, true)
    }
    assert.deepEqual(
      parse(raw, true).map((b) => b.type),
      parse(d.a).map((b) => b.type),
    )
    rows.push(d)
  }
if (folder) rows.push(JSON.parse(fs.readFileSync(folder + '/session.json')).turns[0])
const { page, browser, errors } = await browserPage(
  rows.map((r, i) => ({ ...r, id: 'test' + i })),
  { viewport: { width: 720, height: 655 } },
)
page.setDefaultTimeout(5800)
try {
  for (let i = 0; i < rows.length; i++) {
    await page.evaluate((i) => {
      data.theme = 'dark'
      data.launch = { position: i }
      data.rev++
    }, i)
    await page.waitForFunction(
      (i) => document.querySelector('.meta>span')?.textContent === 'Question ' + (i + 1),
      i,
    )
    await page.evaluate(() => delete data.launch)
    if (i === 0) {
      assert.equal(await page.locator('h2').innerText(), 'How membrane fusion actually works')
      assert.equal(await page.locator('ol li').count(), 4)
    }
    if ([1, 5, 6, 8].includes(i)) {
      await page.locator('.drawing').waitFor()
      await page.locator('.drawing [role=button]').nth(1).press('Enter')
      assert.equal(
        await page
          .locator('.legendKeys [aria-pressed=true]')
          .innerText()
          .then((s) => s.includes('2')),
        true,
      )
    }
    if (i === 2) await page.locator('.heat td button').nth(7).focus()
    if (i === 3 || i === 7)
      await page.waitForFunction(() => {
        const c = document.querySelector('.river canvas')
        if (!c) return false
        const pixels = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
        return pixels.filter((x, i) => i % 4 === 3 && x > 0).length > c.width * c.height * 0.1
      })
    if (i === 4) await page.locator('.chart canvas').first().waitFor()
    await page.waitForTimeout(290)
    if (folder) {
      if (i >= 5)
        await page
          .locator(i === 7 ? '.flow' : '.plate')
          .first()
          .evaluate((el) => el.scrollIntoView({ block: 'start' }))
      await page.screenshot({ path: folder + '/ink' + i + '.png' })
    }
    assert.equal(await page.locator('.problem').count(), 0)
    await page.setViewportSize({ width: 340, height: 560 })
    await page.waitForTimeout(190)
    assert(
      await page.evaluate(() =>
        ['main', 'header', 'footer'].every((s) => {
          const el = document.querySelector(s)
          return el.scrollWidth <= el.clientWidth + 2
        }),
      ),
      rows[i].q,
    )
    await page.setViewportSize({ width: 720, height: 655 })
  }
  assert.deepEqual(errors, [])
  console.log('Checked', rows.length, 'answers in dark mode')
} finally {
  await browser.close()
}
