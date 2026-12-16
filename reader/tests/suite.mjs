import { browserPage } from './host.mjs'
import { parser, valid, decode, schemas, graphs } from '../src/protocol.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tokens } from '../src/highlight.mjs'
const blocks = [],
  add = (type, opts) => blocks.push({ type, v: 1, ...opts })
const current = {
  nodes: [
    { id: 'a', label: 'Client', detail: ['id'] },
    { id: 'b', label: 'Database', detail: ['key'] },
  ],
  edges: [{ from: 'a', to: 'b', label: 'Read page' }],
}
for (const kind of graphs) add(kind, current)
for (const kind of ['bar', 'area', 'pie', 'line', 'comparison', 'histogram', 'scatter', 'time'])
  add('chart', {
    kind,
    unit: 'KiB',
    xLabel: 'Page',
    yLabel: 'Size',
    labels: kind === 'time' ? ['2025-01-01', '2025-01-02'] : [1, 2],
    series: [
      { name: 'Frame', values: [10, 15] },
      ...(['pie', 'histogram'].includes(kind) ? [] : [{ name: 'Page', values: [6, 12] }]),
    ],
  })
add('heading', { text: 'Data and code' })
add('code', {
  files: [
    {
      name: 'src/trace.py',
      source: 'def trace():\n    print("trace")',
      highlight: [2],
      notes: [{ text: 'Check here', line: 2, level: 'warning' }],
    },
    { name: 'src/run.ts', source: 'const run: boolean = true;' },
  ],
})
add('code_diff', { before: 'a\nb\nc', after: 'a\nB\nc' })
add('terminal_output', { command: 'python trace.py', output: 'trace', exit: 0 })
add('file_tree', { paths: ['index.html', 'src/main.jsx'] })
add('text', { text: 'An **example**.' })
add('paragraph', { text: 'Try $x^2$.' })
add('equation_derivation', {
  steps: [
    { tex: '\\det(A-\\lambda I)=0', why: 'Solve for the roots.' },
    { tex: '\\begin{pmatrix}2&1\\\\1&2\\end{pmatrix}', why: 'A symmetric matrix.' },
  ],
})
add('math', { tex: '\\begin{aligned}x&=\\frac{1}{2}\\\\y&=\\int_0^1 t\\,dt\\end{aligned}', number: '2' })
add('table', {
  columns: ['Page', 'Address'],
  rows: [
    [1, 100],
    [2, 200],
  ],
})
add('callout', { text: 'A definition.', tone: 'definition' })
add('comparison', {
  items: [
    { label: 'Fast', text: 'Cache' },
    { label: 'Slow', text: 'Disk' },
  ],
})
add('step_by_step', { steps: [{ label: 'Walk', text: 'Check mapping' }] })
add('timeline', {
  events: [
    { when: '0', label: 'P1', duration: 1 },
    { when: '1', label: 'P2', duration: 3 },
  ],
})
add('memory_visualization', {
  cells: [
    { address: '0', value: 4 },
    { address: '1', value: 8, note: 'Cache line' },
  ],
})
add('algorithm_trace', {
  frames: [
    { values: [8, 3, 6, 1], active: [1, 3], note: 'Compare' },
    { values: [8, 1, 6, 3], note: 'Swap' },
  ],
})
for (const mode of ['merge_sort', 'binary_search', 'linear', 'paging', 'compound'])
  add('interactive_example', { mode })
add('quiz', { question: '2 + 2?', choices: ['3', '4'], correct: 1, explanation: 'Two pairs.' })
add('expandable_section', { title: 'Read more', body: 'A little more.' })
add('image', { index: 0, alt: 'Screenshot' })
add('image_annotation', {
  index: 0,
  alt: 'Screenshot',
  regions: [{ x: 10, y: 20, w: 40, h: 16, label: 'Name' }],
})
assert.equal(new Set(blocks.map((b) => b.type)).size, Object.keys(schemas).length)
const fence = (b) => '```bun\n' + JSON.stringify(b) + '\n```\n'
for (const b of blocks) {
  assert.ok(valid(b), b.type)
  assert.ok(!valid({ ...b, onclick: 'javascript:alert(1)' }))
  assert.equal(parser()(fence(b))[0].type, b.type)
}
for (const x of [
  '{}',
  '{',
  'null',
  '[[]]',
  'x'.repeat(130000),
  '{"v":3,"type":"chart"}',
  '{"v":1,"type":"toString"}',
  '{"v":1,"type":"script"}',
  '{"v":1,"type":"text","text":"abc","__proto__":{}}',
])
  assert.equal(decode(x), null)
assert.equal(valid({ ...blocks[0], edges: [{ from: 'bad', to: 'b' }] }), false)
const p = parser(),
  stream = '## Test\n\n$y$\n\n' + fence(blocks[0]) + '\n```python\nprint(1)\n```\n\nmore'
for (let i = 0; i <= stream.length; i++) p(stream.slice(0, i), true)
assert.deepEqual(p(stream), parser()(stream))
console.log('Schemas, rejection, incremental parsing:', Object.keys(schemas).length)
for (const l of [
  'python',
  'javascript',
  'typescript',
  'go',
  'rust',
  'c',
  'cpp',
  'java',
  'html',
  'css',
  'sql',
  'bash',
  'json',
  'yaml',
  'xml',
  'jsx',
  'tsx',
  'markdown',
])
  assert.ok((await tokens('foo', l, 'light')).length, l)
console.log('18 Shiki languages')
const lessons = [0, 1, 2, 3, 4].map((i) => JSON.parse(fs.readFileSync('tests/final' + i + '.json')))
const tech = { q: 'Check all widgets', a: '## Visuals\n\n' + blocks.map(fence).join('\n'), images: ['test'] }
const unsafe = {
  q: 'Untrusted',
  a:
    '<script>window.bad=true</script>\n\n<img src=x onerror="window.bad=true">\n\n[unsafe](javascript:window.bad=true)\n\n![no](https://invalid.invalid)\n\n```bun\n{broken}\n```\n\n```bun\n{"type":"script","v":1}\n```\n\n```bun\n' +
    'z'.repeat(121000) +
    '\n```\n',
}
const rows = [
  ...Array.from({ length: 53 }, (_, i) => ({ q: 'Older ' + i, a: 'Hi' })),
  unsafe,
  tech,
  ...lessons,
]
const { page, browser, errors } = await browserPage(rows)
page.setDefaultTimeout(6500)
const btn = (name) => page.getByRole('button', { name, exact: true })
const go = async (i) => {
  await page.evaluate((i) => {
    data.launch = { position: i }
    data.rev++
  }, i)
  await page.waitForFunction(
    (i) => document.querySelector('.meta>span')?.textContent === 'Question ' + (i + 1),
    i,
  )
  await page.evaluate(() => delete data.launch)
  await page.waitForTimeout(350)
}
const size = async (width, height = 850) => {
  await page.setViewportSize({ width, height })
  await page.waitForTimeout(250)
  const result = await page.evaluate(() =>
    ['body', 'main', 'header', 'footer'].map((k) => {
      const x = document.querySelector(k)
      return [k, x.scrollWidth - x.clientWidth]
    }),
  )
  assert.ok(
    result.every(([k, gap]) => gap <= 2),
    JSON.stringify(result),
  )
}
try {
  await go(54)
  await page.waitForTimeout(3300)
  console.log(
    'Visuals',
    await page.locator('img[src^="data:image/svg"]').count(),
    await page.locator('.chart canvas').count(),
    await page.locator('.katex').count(),
    await page.locator('.problem').count(),
  )
  await page.screenshot({ path: 'tests/visuals.png' })
  assert.equal(await page.locator('.problem').count(), 0)
  assert.equal(await page.locator('.chart canvas').count(), 8)
  assert.ok((await page.locator('.katex').count()) >= 4)
  assert.equal(await page.locator('img[src^="data:image/svg"]').count(), graphs.length)
  await btn('Zoom in').first().click()
  await btn('Fullscreen').first().click()
  await page.keyboard.press('Escape')
  await btn('File tree').click()
  await page.locator('.tree button').last().click()
  await btn('Copy file').click()
  assert.match(await page.evaluate(() => copied), /boolean/)
  await btn('Wrap lines').click()
  await btn('Side by side').click()
  await page.locator('.pair').waitFor()
  await btn('Reveal answer').click()
  assert.match(await page.locator('fieldset').innerText(), /Two pairs/)
  await btn('Play').first().click()
  await btn('Pause').first().click()
  await btn('Next step').first().click()
  await btn('Previous step').first().click()
  await btn('Restart trace').first().click()
  for (const w of [320, 390, 760, 1110, 1340]) await size(w)
  await btn('Switch theme').click()
  for (const w of [1360, 360]) await size(w)
  await go(53)
  assert.equal(await page.locator('.problem').count(), 3)
  assert.equal(await page.locator('article a,article img,article script').count(), 0)
  assert.equal(await page.evaluate(() => window.bad), undefined)
  for (const i of [55, 56, 57, 58, 59]) {
    await go(i)
    if (i === 55) await page.locator('.matrix').first().waitFor()
    if (i === 56) await page.locator('.trace').first().waitFor()
    if (i === 57) assert.ok((await page.locator('.katex').count()) > 2)
    if (i === 58) assert.equal(await page.locator('.gallery img').count(), 2)
    await size(360)
    await size(1240)
  }
  console.log('History, themes, viewport, real reply rendering and injection cases passed')
  await page.locator('input[type=file]').setInputFiles(['tests/code0.png', 'tests/code1.png'])
  await page.locator('.tray img').nth(1).waitFor()
  await btn('Remove code0.png').click()
  await page.evaluate(() => (window.fail = true))
  await page.locator('input[type=file]').setInputFiles('tests/code0.png')
  await btn('Retry').waitFor()
  await page.evaluate(() => (window.fail = false))
  await btn('Retry').click()
  await page.locator('.tray img').nth(1).waitFor()
  for (const type of ['paste', 'drop'])
    await page.evaluate((type) => {
      const d = new DataTransfer()
      d.items.add(new File(['file'], type + '.png', { type: 'image/png' }))
      const event =
        type === 'drop'
          ? new DragEvent(type, { dataTransfer: d, bubbles: true })
          : new ClipboardEvent(type, { clipboardData: d, bubbles: true })
      document.querySelector('textarea').dispatchEvent(event)
    }, type)
  await page.locator('.tray img').nth(3).waitFor()
  await page.locator('textarea').fill('First')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('Second')
  await page.keyboard.press('Enter')
  await btn('Stop').waitFor()
  assert.equal(await page.evaluate(() => data.turns.at(-1).images.length), 4)
  await btn('Stop').click()
  await btn('Retry as a new turn').click()
  await btn('Stop').waitFor()
  console.log('Composer interactions passed with a test transport')
  const s = lessons[4].a + '\n\n' + fence(blocks[0]) + fence(blocks[11])
  await page.evaluate(() => {
    data.turns.at(-1).q = 'Streaming'
    data.turns.at(-1).a = ''
    data.rev++
  })
  for (let j = 0; j < s.length; j += 260) {
    await page.evaluate(
      (part) => {
        data.turns.at(-1).a = part
        data.rev++
      },
      s.slice(0, j + 260),
    )
    await page.waitForTimeout(195)
    await page.evaluate(() => {
      if (!window.stable) window.stable = document.querySelector('.code')
    })
  }
  await page.evaluate(() => {
    data.busy = false
    data.rev++
  })
  await page.waitForTimeout(1300)
  assert.ok(await page.evaluate(() => stable && stable === document.querySelector('.code')))
  assert.ok((await page.locator('.chart canvas').count()) > 0)
  assert.equal(errors.length, 0)
  console.log('Streaming identity and lazy charts passed')
} finally {
  await browser.close()
}
