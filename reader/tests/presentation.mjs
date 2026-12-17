import assert from 'node:assert/strict'
import { browserPage } from './host.mjs'
import { parser, valid, decode } from '../src/protocol.mjs'
import { indexKnowledge } from '../src/knowledge.mjs'
import fs from 'node:fs'
const block = (b) => '```bun\n' + JSON.stringify({ v: 1, ...b }) + '\n```\n'
const sample = {
  type: 'knowledge',
  v: 1,
  basis: 'illustrative',
  assumptions: 'Fictional publishing history',
  entities: [
    { id: 'a', label: 'Manuscript', props: { Year: 1891 }, note: 'An unfinished draft.' },
    { id: 'b', label: 'First edition', props: { Year: 1894 }, note: 'Edited for publication.' },
    { id: 'c', label: 'Appendix', parent: 'b', note: 'A new ending.' },
  ],
  edges: [{ from: 'a', to: 'b', label: 'adapted into' }],
  events: [
    { when: '1891', label: 'Written', ids: ['a'] },
    { when: '1894', label: 'Published', ids: ['b', 'c'] },
  ],
}
for (const change of [
  { entities: [...sample.entities, sample.entities[0]] },
  { entities: sample.entities.map((e) => ({ ...e, parent: e.id })) },
  { edges: [{ from: 'x', to: 'a', label: 'link' }] },
  { events: [{ when: 'now', label: 'test', ids: ['x'] }] },
  { basis: 'certified' },
  { rules: [] },
  { entities: [{ id: 'a', label: 'A', props: { x: Infinity } }] },
])
  assert(!valid({ ...sample, ...change }))
assert.equal(decode(JSON.stringify(sample).slice(0, -1)).type, 'knowledge')
assert.equal(decode('{"v":1,"type":"text","text":"unfinished'), null)
for (const [from, label, to] of [
  ['Parent call', 'invokes', 'Child call'],
  ['Allocation', 'occupies', 'Region'],
  ['Voter', 'supports', 'Proposal'],
  ['Cell', 'contains', 'Nucleus'],
  ['Template', 'informs', 'Copy'],
  ['Owl', 'eats', 'Mouse'],
  ['Province', 'part of', 'Empire'],
  ['Premise', 'supports', 'Conclusion'],
  ['Rotation', 'preserves', 'Length'],
  ['Cost', 'influences', 'Price'],
  ['Author', 'creates', 'Narrator'],
  ['Fog bell', 'marks', 'Dream tide'],
]) {
  const item = {
    ...sample,
    entities: [
      { id: 'a', label: from },
      { id: 'b', label: to },
    ],
    edges: [{ from: 'a', to: 'b', label }],
    events: [],
  }
  const parsed = parser()(block(item))[0]
  assert.equal(parsed.type, 'knowledge')
  assert.equal(indexKnowledge(parsed).related.get('b')[0].label, label)
}
const steps = block({
  type: 'step_by_step',
  steps: [
    { label: 'Identify the directory', text: 'Use `pwd` to check where you are.' },
    { label: 'Show hidden files', text: 'Run `ls -la`. Names starting with a dot are normally hidden.' },
  ],
})
const mixed =
  '| Input | Square |\n|---:|---:|\n| 3 | 9 |\n| 4 | 16 |\n\n```python square.py\ndef square(x):\n    return x * x\n```\n\nFor any real number $x$, the result is $x^2 \\geq 0$.'
const history = ['The manuscript', 'The first edition', 'Later readings', 'What survived']
  .map(
    (title, i) =>
      '## ' +
      title +
      '\n\n' +
      [
        'When the author left the village, two copies remained. One had a pencilled map on the final page. The second had a blank page in its place.',
        'The editor printed the copy without a map. Readers had to work out which river the travellers followed from the descriptions of the crossing.',
        'A later publisher found the other copy in a bookshop. The revived map raised a new question. Who had drawn the boundary through the middle of the town?',
        'Both versions survive. The handwriting on the map differs from the script in the body of the book, so attribution remains uncertain.',
      ][i] +
      '\n\n### Evidence\n\n' +
      [
        'Two notebooks with the same opening.',
        'A printed edition with no illustration.',
        'An annotated map.',
        'Two different hands.',
      ][i] +
      '\n\n#### Open question\n\n' +
      [
        'Which was written first?',
        'Who chose the copy?',
        'When was the map drawn?',
        'Did the editor see both copies?',
      ][i],
  )
  .join('\n\n')
const cases = [
  ['How many sides does a hexagon have?', 'A hexagon has six sides.', 'p'],
  ['Trace the history of this fictional book.', history, '.mobile'],
  [
    'Does a choice need alternatives?',
    'A choice can reflect your reasons even if you could never have acted differently. Whether that counts as freedom depends on what you mean by **free**.\n\n' +
      block({
        type: 'passage',
        role: 'distinction',
        title: 'Two readings of freedom',
        items: [
          { label: 'Alternatives', text: 'You could have chosen another path under the same conditions.' },
          { label: 'Agency', text: 'You acted on your own reasons without coercion.' },
        ],
      }) +
      '\n## The objection\n\nWhat if someone else engineered your reasons?',
    '.distinction',
  ],
  [
    'How can I test a Python module?',
    'Separate the function from its tests. Keep both files in the same directory.\n\n' +
      block({
        type: 'code',
        files: [
          { name: 'area.py', language: 'python', source: 'def area(w, h):\n    return w * h' },
          {
            name: 'test_area.py',
            language: 'python',
            source: 'from area import area\n\ndef test_rectangle():\n    assert area(3, 4) == 12',
          },
        ],
      }) +
      '\n## Run the test\n\n```bash\npython -m pytest\n```',
    '.code',
  ],
  [
    'Why is the difference of squares useful?',
    block({
      type: 'equation_derivation',
      steps: [
        { tex: '(a+b)(a-b)=a^2-ab+ba-b^2', why: 'Expand the product.' },
        { tex: '=a^2-b^2', why: 'The two middle terms cancel for real numbers.' },
      ],
    }) + '\nFor example, $21 \\times 19=20^2-1=399$.',
    '.katex',
  ],
  [
    'Compare three data formats.',
    '| Format | Best fit | Trade-off |\n|---|---|---|\n| CSV | Flat tables | No built-in types |\n| JSON | Nested records | Repeated field names |\n| SQLite | Indexed queries | Requires a database reader |',
    '.table',
  ],
  ['How do I find hidden files on Linux?', steps + '\n```bash\npwd\nls -la\n```', '.steps'],
  [
    'Why does ice float?',
    'Ice is **less dense** than liquid water. Its open crystal structure spaces the molecules farther apart.\n\n' +
      block({
        type: 'passage',
        role: 'faq',
        items: [
          {
            label: 'Why does some stay underwater?',
            text: 'The ice sinks until the water it displaces weighs as much as the ice.',
          },
        ],
      }),
    '.faq',
  ],
  ['Explain squaring with Python.', mixed, '.katex'],
  [
    'Organize the evidence by edition.',
    history +
      '\n\n## Glossary\n\n' +
      block({
        type: 'passage',
        role: 'glossary',
        items: [{ label: 'Attribution', text: 'Identifying the creator of a work.' }],
      }),
    '.glossary',
  ],
  ['Explore the book’s origins.', block(sample), '.knowledge'],
]
const spatial = {
  ...sample,
  entities: sample.entities.map((e, i) => ({ ...e, at: [20 + i * 30, 20 + i * 25], shape: 'diamond' })),
  edges: [{ ...sample.edges[0], via: [[20, 40]] }],
}
cases.push(['Show the document locations.', block(spatial), '.atlas'])
assert(!valid({ ...spatial, entities: sample.entities }))
assert(!valid({ ...spatial, edges: [{ ...spatial.edges[0], via: [[101, 0]] }] }))
const rows = cases.map(([q, a], i) => ({ q, a, id: 'case' + i }))
if (process.env.CAPTURES)
  for (let i = 0; i < 3; i++)
    rows.push(JSON.parse(fs.readFileSync(process.env.CAPTURES + '/q' + i + '.json')))
const { page, browser, errors } = await browserPage(rows, { viewport: { width: 720, height: 590 } })
page.setDefaultTimeout(5500)
try {
  for (let i = 0; i < rows.length; i++) {
    await page.evaluate((i) => {
      data.theme = i % 2 ? 'dark' : 'light'
      data.launch = { position: i }
      data.rev++
    }, i)
    await page.waitForFunction(
      (i) => document.querySelector('.meta>span')?.textContent === 'Question ' + (i + 1),
      i,
    )
    await page.evaluate(() => delete data.launch)
    await page
      .locator('.answer ' + (cases[i]?.[2] || 'p'))
      .first()
      .waitFor()
    await page.waitForTimeout(230)
    assert.equal(await page.locator('.problem,.trace,.example').count(), 0)
    if (process.env.CAPTURES) await page.screenshot({ path: process.env.CAPTURES + '/case' + i + '.png' })
    if (i === 9) {
      await page.getByRole('button', { name: 'Collapse section' }).first().click()
      assert(await page.locator('section[data-level="3"]').first().isHidden())
    }
    if (i === 11) {
      await page.locator('.atlas [role=button]').nth(1).press('Enter')
      await page.locator('.focusNode').getByText('Edited for publication.').waitFor()
    }
    if (i === 10) {
      const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
      await page.locator('.network [role=button]').nth(1).press('Enter')
      await page.locator('.focusNode').getByText('Edited for publication.').waitFor()
      await click('Timeline')
      await click('Appendix')
      await page.locator('.focusNode').getByText('A new ending.').waitFor()
      await click('Compare')
      await page.locator('td').getByText('1891').waitFor()
    }
    await page.setViewportSize({ width: 340, height: 620 })
    await page.waitForTimeout(120)
    assert(
      await page.evaluate(
        () => document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth + 2,
      ),
      rows[i].q,
    )
    await page.setViewportSize({ width: 720, height: 590 })
  }
  assert.deepEqual(errors, [])
  console.log(rows.length, 'reading cases passed')
} finally {
  await browser.close()
}
