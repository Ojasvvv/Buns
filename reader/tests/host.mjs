import { executablePath } from './shots.mjs'
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
export async function browserPage(turns, opts = {}) {
  const browser = await chromium.launch({ executablePath, args: ['--allow-file-access-from-files'] })
  const page = await browser.newPage({ viewport: { width: 1280, height: 920 }, ...opts })
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message.slice(0, 200))
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(msg.text())
      console.log(msg.text().slice(0, 190))
    }
  })
  await page.addInitScript(
    ({ turns, img }) => {
      window.qt = {}
      window.data = { turns, rev: 1, theme: 'light', busy: false, limit: 131072, used: 12250 }
      window.ops = []
      window.QWebChannel = class {
        constructor(t, f) {
          f({
            objects: {
              bun: {
                request(op, p, done) {
                  let payload = JSON.parse(p),
                    res = {}
                  window.ops.push(op)
                  if (op === 'chatState')
                    res = payload === data.rev ? { unchanged: true, busy: data.busy } : data
                  if (op === 'askRich') {
                    window.lastAsk = payload
                    data.needsAnswer = false
                    data.turns.push({
                      q: payload.text,
                      a: '',
                      images: payload.images,
                      id: crypto.randomUUID(),
                    })
                    data.busy = true
                    data.rev++
                    res = data
                  }
                  if (op === 'stop') {
                    data.busy = false
                    data.rev++
                    data.turns.at(-1).a = 'Stopped.'
                    res = data
                  }
                  if (op === 'new') {
                    data.turns = []
                    data.needsAnswer = false
                    data.rev++
                    res = data
                  }
                  if (op === 'ingest')
                    res = window.fail ? { notice: 'Bad image' } : { id: crypto.randomUUID() }
                  if (op === 'image' || op === 'thumb') res = { data: img }
                  if (op === 'copy') window.copied = payload
                  done(JSON.stringify(res))
                },
              },
            },
          })
        }
      }
      const mock = window.QWebChannel
      Object.defineProperty(window, 'QWebChannel', { get: () => mock, set: () => {} })
    },
    { turns, img: readFileSync('tests/code0.png', 'base64') },
  )
  await page.goto('file://' + resolve('dist/index.html'))
  await page.waitForSelector('textarea', { timeout: 6000 })
  return { browser, page, errors }
}
