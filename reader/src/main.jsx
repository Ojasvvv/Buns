import React, { useRef, useEffect, useState, useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Sun,
  Moon,
  Plus,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Maximize,
  Minimize,
  ArrowUp,
  Paperclip,
  Square,
  X,
  Globe,
  ImagePlus,
} from 'lucide-react'
import { Answer } from './render'
import { Theme, Photo, CopyButton, Button, host, Guard } from './widgets'
import 'katex/dist/katex.min.css'
import './style.css'
window.bunReady = new Promise((resolve, reject) => {
  if (!window.qt || !window.QWebChannel) return reject(Error('Open Bun through KRunner.'))
  new QWebChannel(window.qt.webChannelTransport, (ch) => {
    const api = ch.objects.bun
    if (!api.result) {
      resolve(api)
      return
    }
    let id = 0
    const pending = new Map()
    api.result.connect((token, value) => {
      const fn = pending.get(token)
      pending.delete(token)
      fn?.(value)
    })
    resolve({
      request(op, payload, done) {
        const token = String(++id)
        if (!['leave', 'height'].includes(op)) pending.set(token, done)
        else done('{}')
        api.request(token, op, payload)
      },
    })
    api.request('0', 'ready', '')
  })
})
function fileData(f, progress) {
  return new Promise((ok, bad) => {
    const reader = new FileReader()
    reader.onprogress = (e) => progress(Math.min(80, Math.floor((80 * e.loaded) / f.size)))
    reader.onerror = () => bad(Error('Could not read image.'))
    reader.onload = () => ok(reader.result.split(',')[1])
    reader.readAsDataURL(f)
  })
}
const lookups = {
  pages: 'Live sources',
  search: 'Web search',
  results: 'Search snippets',
  browser: 'Browser',
  read: 'Web page',
  failed: 'Search failed',
}
function App() {
  const [state, update] = useState({ turns: [] }),
    [selected, select] = useState(null),
    [text, edit] = useState(''),
    [files, set] = useState([]),
    [notice, warn] = useState(''),
    [drag, over] = useState(false),
    [lock, wait] = useState(false),
    [zoom, open] = useState(null)
  const [mode, switchTo] = useState(''),
    [full, toggle] = useState(false),
    [confirm, ask] = useState(false)
  const area = useRef(),
    picker = useRef(),
    main = useRef(),
    bar = useRef(),
    gallery = useRef(),
    queue = useRef(Promise.resolve()),
    revision = useRef(''),
    pending = useRef(false)
  const { turns, busy, status, used, limit } = state,
    n = turns.length,
    i = selected == null ? n - 1 : Math.min(n - 1, selected),
    row = turns[i],
    latest = i === n - 1
  const theme = mode || state.theme || 'light',
    identity = row?.id || 'reply-' + i
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  useLayoutEffect(() => {
    area.current.style.height = '0px'
    area.current.style.height = area.current.scrollHeight + 'px'
  }, [text])
  useLayoutEffect(() => {
    main.current.scrollTop = 0
    bar.current.style.width = '0%'
  }, [identity])
  useEffect(() => {
    if (zoom != null) gallery.current.showModal()
  }, [zoom])
  useEffect(() => {
    let active = true,
      timer
    async function poll() {
      let delay = 650
      try {
        const s = await host('chatState', revision.current)
        if (!active) return
        if (!s.unchanged) {
          revision.current = s.rev
          update((prev) =>
            s.patch && prev.turns.at(-1)?.id === s.patch.id
              ? { ...prev, ...s, turns: [...prev.turns.slice(0, -1), s.patch] }
              : s,
          )
          if (s.busy) delay = 160
          if (s.warning) warn(s.warning)
          if (s.anchor) {
            const pos = s.turns.findIndex((row, j) =>
              s.anchor.startsWith((row.id || 'reply-' + j) + '-part-'),
            )
            if (pos < 0) warn('That reply is no longer in history.')
            else {
              history.replaceState(null, '', '#' + s.anchor)
              select(pos)
            }
          }
          if (s.launch) select(s.launch.position)
        } else if (s.busy) delay = 180
      } catch (e) {
        warn(e.message)
        delay = 2000
      }
      if (active) timer = setTimeout(poll, delay)
    }
    poll()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [])
  useLayoutEffect(() => {
    if (!window.qt || !main.current) return
    const content = main.current.querySelector('article'),
      header = document.querySelector('header'),
      footer = document.querySelector('footer')
    if (!content) return
    const resize = new ResizeObserver(() => {
      host('height', Math.ceil(content.offsetHeight + header.offsetHeight + footer.offsetHeight + 12))
    })
    resize.observe(content)
    resize.observe(footer)
    return () => resize.disconnect()
  }, [identity])
  function page(j) {
    if (j >= 0 && j < n) select(j === n - 1 ? null : j)
  }
  useEffect(() => {
    const handler = (e) => {
      if (e.altKey && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault()
        page(i + (e.key === 'ArrowLeft' ? -1 : 1))
      }
      if (e.key === 'F11') {
        e.preventDefault()
        fullscreen()
      }
      if (e.ctrlKey && e.key === 'o') {
        e.preventDefault()
        picker.current.click()
      }
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
        e.preventDefault()
        host('leave')
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  })
  async function fullscreen() {
    try {
      toggle((await host('fullscreen')).full)
    } catch (e) {
      warn(e.message)
    }
  }
  function patch(key, delta) {
    set((old) => old.map((x) => (x.key === key ? { ...x, ...delta } : x)))
  }
  function prepare(key, f) {
    patch(key, { error: '', progress: 1 })
    queue.current = queue.current.then(async () => {
      try {
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type) || f.size > 8388608 || !f.size)
          throw Error('Use PNG, JPEG or WebP up to 8 MiB.')
        const data = await fileData(f, (p) => patch(key, { progress: p }))
        patch(key, { progress: 85 })
        const { id } = await host('ingest', data)
        patch(key, { id, progress: 100 })
      } catch (e) {
        patch(key, { error: e.message })
      }
    })
  }
  function attach(list) {
    const entries = Array.from(list)
      .slice(0, 4 - files.length)
      .map((f) => ({ key: crypto.randomUUID(), file: f, name: f.name, progress: 0 }))
    if (list.length > entries.length) warn('Up to four images per message.')
    set((prev) => prev.concat(entries).slice(0, 4))
    for (const e of entries) prepare(e.key, e.file)
  }
  const ready = !lock && !busy && (text.trim() || files.length) && files.every((x) => x.id)
  async function action(op, payload = '', clear = false) {
    if (pending.current) return
    pending.current = true
    warn('')
    wait(true)
    try {
      const s = await host(op, payload)
      if (s.turns) {
        update(s)
        revision.current = s.rev || ''
      }
      if (clear) {
        edit('')
        set([])
      }
      select(null)
      ask(false)
    } catch (e) {
      warn(e.message)
    } finally {
      pending.current = false
      wait(false)
      area.current.focus()
    }
  }
  function send() {
    if (!ready) return
    if (!files.length && text.trim() === '/copy') {
      host('copy', row?.a || '')
      edit('')
      return
    }
    if (!files.length && ['/resume', '/history'].includes(text.trim())) {
      select(null)
      edit('')
      return
    }
    if (text.trim() === '/new') {
      ask(true)
      return
    }
    action(
      'askRich',
      { text: text.trim() || 'Describe the attached images.', images: files.map((f) => f.id) },
      true,
    )
  }
  return (
    <Theme.Provider value={theme}>
      <div
        className="app"
        onDragOver={(e) => {
          e.preventDefault()
          over(true)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) over(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          over(false)
          if (!lock) attach(e.dataTransfer.files)
        }}
        onPaste={(e) => {
          if (e.clipboardData.files.length && !lock) {
            e.preventDefault()
            attach(e.clipboardData.files)
          }
        }}
      >
        <header>
          <img src="./Bun.jpeg" alt="" />
          <strong>Bun</strong>
          <span className="history">
            <Button
              name="Previous reply (Alt+Left)"
              icon={ChevronLeft}
              disabled={i <= 0}
              onClick={() => page(i - 1)}
            />
            {n ? i + 1 + ' / ' + n : 'New chat'}
            <Button
              name="Next reply (Alt+Right)"
              icon={ChevronRight}
              disabled={latest}
              onClick={() => page(i + 1)}
            />
          </span>
          <small className="context">
            {state.rotate
              ? 'New session on next turn'
              : limit
                ? ((used * 100) / limit).toFixed(1) + '% context incl. tools'
                : ''}
          </small>
          <Button name="New conversation" icon={Plus} disabled={busy || lock} onClick={() => ask(!confirm)} />
          <Button
            name="Switch theme"
            icon={theme === 'dark' ? Sun : Moon}
            onClick={() => switchTo(theme === 'dark' ? 'light' : 'dark')}
          />
          <Button name="Resize panel (F11)" icon={full ? Minimize : Maximize} onClick={fullscreen} />
          <Button name="Back to search (Esc)" icon={X} onClick={() => host('leave')} />
          <i ref={bar} />
        </header>
        {confirm && (
          <div className="banner" role="alert">
            Start a new conversation and clear this history?{' '}
            <button disabled={busy} onClick={() => action('new', '', true)}>
              Start new chat
            </button>
            <button onClick={() => ask(false)}>Cancel</button>
          </div>
        )}
        <main
          ref={main}
          onScroll={(e) => {
            const m = e.currentTarget
            bar.current.style.width = (100 * m.scrollTop) / Math.max(1, m.scrollHeight - m.clientHeight) + '%'
          }}
        >
          {row ? (
            <article key={identity}>
              <div className="meta">
                <span>Question {i + 1}</span>
                {row.continued && <small>Continued session</small>}
                {lookups[row.lookup] && (
                  <small>
                    <Globe size={13} /> {lookups[row.lookup]}
                  </small>
                )}
                <CopyButton text={row.a} name="Copy answer" />
                <Button
                  name="Retry as a new turn"
                  icon={RotateCcw}
                  disabled={busy || lock}
                  onClick={() => action('askRich', { text: row.q, images: row.images || [] })}
                />
              </div>
              <div className="question">{row.q}</div>
              {row.images?.length > 0 && (
                <div className="gallery">
                  {row.images.map((id, k) => (
                    <button key={k} onClick={() => open(k)}>
                      <Photo id={id} thumb alt={'Attachment ' + (k + 1)} />
                    </button>
                  ))}
                </div>
              )}
              {row.error && <small className="error">Check for completed actions before retrying.</small>}
              <Guard data={row.a}>
                <Answer row={row} identity={identity} live={busy && latest} />
              </Guard>
            </article>
          ) : (
            <div className="empty">
              <img alt="" src="./Bun.jpeg" />
              <h1>What are you curious about?</h1>
              <p>Ask a question or drop in a screenshot.</p>
            </div>
          )}
        </main>
        <footer>
          {notice && (
            <div className="banner error" role="alert">
              {notice}
              <Button name="Dismiss" icon={X} onClick={() => warn('')} />
            </div>
          )}
          {busy && (
            <div className="status" role="status">
              <i />
              {status || 'Working'}…
            </div>
          )}
          {!latest && <small>Reading an earlier reply. New messages continue the latest turn.</small>}
          <div className="composer">
            {files.length > 0 && (
              <>
                <div className="tray">
                  {files.map((f) => (
                    <div key={f.key} title={f.name}>
                      {f.id ? (
                        <Photo thumb id={f.id} alt={f.name} />
                      ) : f.error ? (
                        <small className="error">
                          {f.error}
                          <button onClick={() => prepare(f.key, f.file)}>Retry</button>
                        </small>
                      ) : (
                        <progress max="100" value={f.progress} />
                      )}
                      <Button
                        icon={X}
                        name={'Remove ' + f.name}
                        disabled={lock}
                        onClick={() => set((old) => old.filter((x) => x.key !== f.key))}
                      />
                    </div>
                  ))}
                </div>
                <small>Ollama reads images locally. Extracted text and descriptions go to Cloudflare.</small>
              </>
            )}
            <div className="composeRow">
              <Button
                name="Attach images (Ctrl+O)"
                disabled={files.length >= 4 || lock}
                icon={Paperclip}
                onClick={() => picker.current.click()}
              />
              <input
                hidden
                type="file"
                ref={picker}
                multiple
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  attach(e.target.files)
                  e.target.value = ''
                }}
              />
              <textarea
                ref={area}
                aria-label="Message Bun"
                rows="1"
                autoFocus
                value={text}
                disabled={lock}
                onInput={(e) => edit(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    send()
                  }
                }}
                onKeyDownCapture={(e) => {
                  if (e.key === 'Enter' && text.trim() === '/stop' && busy) {
                    e.preventDefault()
                    e.stopPropagation()
                    edit('')
                    action('stop')
                  }
                }}
                placeholder={row ? 'Ask a follow-up…' : 'Ask Bun…'}
              />
              <Button
                className="primary"
                name={busy ? 'Stop' : 'Send (Enter)'}
                icon={busy ? Square : ArrowUp}
                disabled={!busy && !ready}
                onClick={busy ? () => action('stop') : send}
              />
            </div>
          </div>
        </footer>
        {drag && (
          <div className="drop">
            <ImagePlus />
            Drop up to four images
          </div>
        )}
        {zoom != null && (
          <dialog ref={gallery} onClose={() => open(null)}>
            <div className="tools">
              <strong>Attachment {zoom + 1}</strong>
              <Button name="Close" icon={X} onClick={() => open(null)} />
            </div>
            <Photo id={row?.images?.[zoom]} alt={'Image ' + (zoom + 1)} />
          </dialog>
        )}
      </div>
    </Theme.Provider>
  )
}
createRoot(document.getElementById('root')).render(
  <Guard>
    <App />
  </Guard>,
)
