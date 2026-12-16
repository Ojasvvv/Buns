import { chromium } from 'playwright-core'
import { readdirSync } from 'node:fs'
import os from 'node:os'
const home = os.homedir() + '/.cache/ms-playwright/'
export const executablePath =
  home +
  readdirSync(home).find((n) => n.startsWith('chromium_headless_shell-')) +
  '/chrome-headless-shell-linux64/chrome-headless-shell'
if (process.argv[1].endsWith('/shots.mjs')) {
  const browser = await chromium.launch({ executablePath })
  const page = await browser.newPage({ viewport: { width: 670, height: 215 } })
  let i = 0
  for (const code of [
    '# total.py\nvalues = [12, 18, 21]\nprint(values[3])',
    '# greet.py\ndef greet(name)\n    print("Hello", name)',
  ]) {
    await page.setContent(
      '<body style="background:#1b2635;color:#ecf2f8;padding:14px"><pre style="font:24px/1.5 monospace">' +
        code +
        '</pre></body>',
    )
    await page.screenshot({ path: 'tests/code' + i++ + '.png' })
  }
  await browser.close()
}
