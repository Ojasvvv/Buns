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
import { Theme, Photo, rememberThumb, CopyButton, Button, host, Guard } from './widgets'
import 'katex/dist/katex.min.css'
import './style.css'
const root = createRoot(document.getElementById('root'))
window.bunReady = new Promise((resolve, reject) => {
  if (!window.qt || !window.QWebChannel) return reject(Error('Open Bun through KRunner.'))
  new QWebChannel(window.qt.webChannelTransport, (ch) => {
    const api = ch.objects.bun
    if (!api.result) {
      resolve(api)
      mount(1)
      return
    }
    let id = 0, session = 0
    const pending = new Map()
    api.result.connect((token, value) => {
      const fn = pending.get(token)
      pending.delete(token)
      fn?.(value)
    })
    function sync() {
      if (session === api.session) return
      session = api.session
      for (const done of pending.values()) done('{"notice":"Chat closed"}')
      pending.clear()
      if (location.hash) history.replaceState(null, '', location.href.split('#')[0])
      mount(session)
    }
    if (api.sessionChanged) {
      api.sessionChanged.connect(sync)
      sync()
    } else mount(1)
    resolve({
      waitForChanges: !!api.sessionChanged,
      request(op, payload, done) {
        const token = session + "/" + (++id)
        if (op !== 'leave') pending.set(token, done)
        else done('{}')
        api.request(token, op, payload)
      },
    })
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
    [outgoing, sending] = useState(null),
    [selected, select] = useState(null),
    [text, edit] = useState(''),
    [submitOnReady, queueSubmit] = useState(false),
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
    reading = useRef(new Set()),
    wake = useRef(null),
    revision = useRef(''),
    pending = useRef(false)
  const { turns, busy, status, used, limit, needsAnswer } = state,
    n = turns.length,
    // Stable IDs survive the bridge trimming the oldest turn. Legacy rows
    // without IDs still use their original numeric position.
    position = typeof selected === 'string' ? turns.findIndex(t => t.id === selected) : selected,
    drafting = files.length > 0 && selected == null && !outgoing && !needsAnswer,
    i = drafting || outgoing ? n : position == null || position < 0 ? n - 1 : Math.min(n - 1, position),
    row = outgoing || turns[i],
    latest = i >= n - 1,
    canAdvance = !outgoing && (i < n - 1 || (files.length > 0 && !drafting && !needsAnswer))
  const [systemTheme, setSystemTheme] = useState(null)
  const theme =
      mode || systemTheme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
    identity = row?.id || 'reply-' + i
  useLayoutEffect(() => {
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
  const initialized = useRef(false),
    epoch = useRef(0)
  useLayoutEffect(() => {
    if (!initialized.current && (systemTheme || notice)) {
      initialized.current = true
      const composer = area.current
      requestAnimationFrame(() => requestAnimationFrame(async () => {
        if (!composer?.isConnected || composer !== area.current) return
        try {
          const draft = await host('ready')
          if (draft.text !== undefined) edit(draft.text)
          if (draft.submit) queueSubmit(true)
          if (draft.response?.notice) warn(draft.response.notice)
          else if (draft.response?.turns) {
            epoch.current++
            update(draft.response)
            revision.current = ''
            edit('')
            set([])
            wake.current?.()
          }
        } catch (e) {
          warn(e.message)
        }
      }))
      area.current?.focus()
    }
  }, [systemTheme, notice])
  useEffect(() => {
    let active = true,
      timer,
      polling = false,
      requested = false
    wake.current = () => {
      if (polling) {
        requested = true
        return
      }
      clearTimeout(timer)
      timer = setTimeout(poll, 0)
    }
    async function poll() {
      polling = true
      let delay = 650
      try {
        const requestEpoch = epoch.current
        const s = await host('chatState', revision.current)
        if (!active) return
        if (requestEpoch !== epoch.current || pending.current) {
          delay = 160
        } else if (!s.unchanged) {
          if (s.theme) setSystemTheme(s.theme)
          if (s.draftImage) {
            rememberThumb(s.draftImage, s.draftPreview)
            edit(s.draftText || '')
            set([{ id: s.draftImage, key: crypto.randomUUID(), name: 'Clipboard image' }])
          }
          revision.current = s.rev
          update((prev) => {
            const last = prev.turns.at(-1)
            if (!s.patch) return s
            if (s.patch.id !== last?.id) return prev
            const next = s.append === undefined ? s.patch : { ...s.patch, a: last.a + s.append }
            return { ...prev, ...s, turns: [...prev.turns.slice(0, -1), next] }
          })
          if (s.busy) delay = (await window.bunReady).waitForChanges ? 0 : 95
          if (s.warning) warn(s.warning)
          if (s.anchor) {
            const pos = s.turns.findIndex((row, j) =>
              s.anchor.startsWith((row.id || 'reply-' + j) + '-part-'),
            )
            if (pos < 0) warn('That reply is no longer in history.')
            else {
              history.replaceState(null, '', '#' + s.anchor)
              select(s.turns[pos].id || pos)
            }
          }
          if (s.launch) select(s.turns[s.launch.position]?.id || s.launch.position)
        } else if (s.busy) delay = (await window.bunReady).waitForChanges ? 0 : 110
      } catch (e) {
        warn(e.message)
        delay = 2000
      }
      polling = false
      if (active) timer = setTimeout(poll, requested ? 0 : delay)
      requested = false
    }
    poll()
    return () => {
      active = false
      wake.current = null
      clearTimeout(timer)
    }
  }, [])
  function page(j) {
    if (outgoing) return
    if (files.length && j === n) select(null)
    else if (j >= 0 && j < n) select(j === n - 1 && !files.length ? null : turns[j].id || j)
  }
  useEffect(() => {
    const handler = (e) => {
      if (document.querySelector('dialog[open]')) return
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
        if (lock || needsAnswer || files.length >= 4) return
        picker.current.click()
      }
      if (e.key === 'Escape') {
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
    reading.current.add(key)
    const wanted = () => area.current?.isConnected && reading.current.has(key)
    patch(key, { error: '', progress: 1 })
    queue.current = queue.current.then(async () => {
      try {
        if (!wanted()) return
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type) || f.size > 8388608 || !f.size)
          throw Error('Use PNG, JPEG or WebP up to 8 MiB.')
        const data = await fileData(f, (p) => patch(key, { progress: p }))
        if (!wanted()) return
        patch(key, { progress: 85 })
        const { id, preview } = await host('ingest', data)
        rememberThumb(id, preview)
        patch(key, { id, progress: 100 })
      } catch (e) {
        if (wanted()) patch(key, { error: e.message })
      } finally {
        reading.current.delete(key)
      }
    })
  }
  function attach(list) {
    if (!list.length || lock) return
    if (needsAnswer) return warn('Answer the question from Hermes before attaching an image.')
    const entries = Array.from(list)
      .slice(0, 4 - files.length)
      .map((f) => ({ key: crypto.randomUUID(), file: f, name: f.name, progress: 0 }))
    if (list.length > entries.length) warn('Up to four images per message.')
    select(null)
    set((prev) => prev.concat(entries).slice(0, 4))
    for (const e of entries) prepare(e.key, e.file)
  }
  const tray = (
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
            onClick={() => {
              reading.current.delete(f.key)
              set((old) => old.filter((x) => x.key !== f.key))
            }}
          />
        </div>
      ))}
    </div>
  )
  const ready = !lock && !busy && (
    text.trim() === '/new' || (needsAnswer
      ? !!text.trim()
      : (text.trim() || files.length) && files.every((x) => x.id))
  )
  async function action(op, payload = '', clear = false) {
    if (pending.current) return
    epoch.current++
    pending.current = true
    warn('')
    wait(true)
    if (clear && op === 'askRich') {
      sending({ q: payload.text, images: payload.images, id: 'sending', a: '' })
    }
    try {
      const s = await host(op, payload)
      if (s.turns) {
        epoch.current++
        update(s)
        revision.current = s.rev || ''
      }
      const keepImages = !clear || (needsAnswer && op === 'askRich')
      if (clear) edit('')
      if (!keepImages) {
        reading.current.clear()
        set([])
      }
      // A retry or clarification uses no images from the independent draft.
      // Keep the draft reachable without hiding the reply behind it.
      if (keepImages && files.length && s.turns?.length && (op === 'askRich' || op === 'stop'))
        select(s.turns.at(-1).id || s.turns.length - 1)
      else select(null)
      ask(false)
    } catch (e) {
      warn(e.message)
    } finally {
      sending(null)
      pending.current = false
      wake.current?.()
      wait(false)
    }
  }
  useLayoutEffect(() => {
    if (!lock) area.current?.focus()
  }, [lock])
  function send() {
    if (lock) return
    if (text.trim() === '/stop') {
      edit('')
      if (busy) action('stop')
      else warn('No reply is running.')
      return
    }
    if (text.trim() === '/copy') {
      if (!row?.a) return warn('There is no answer to copy yet.')
      warn('')
      host('copy', row.a).catch(e => warn(e.message))
      edit('')
      return
    }
    if (['/resume', '/history'].includes(text.trim())) {
      page(n - 1)
      edit('')
      return
    }
    if (busy && text.trim() === '/new') {
      warn('Stop the current reply or wait for it to finish, then press Enter to start a new chat.')
      return
    }
    if (!ready) return
    if (text.trim() === '/new') {
      action('new', '', true)
      return
    }
    action(
      'askRich',
      { text: text.trim() || 'Describe the attached images.', images: needsAnswer ? [] : files.map((f) => f.id) },
      true,
    )
  }
  useEffect(() => {
    if (!submitOnReady) return
    queueSubmit(false)
    send()
  }, [submitOnReady])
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
            {drafting ? 'Draft' : outgoing ? 'Sending…' : n ? i + 1 + ' / ' + n : 'New chat'}
            <Button
              name="Next reply (Alt+Right)"
              icon={ChevronRight}
              disabled={!canAdvance}
              onClick={() => page(i + 1)}
            />
          </span>
          <small
            className="context"
            style={{ '--used': (limit ? Math.min(100, (100 * used) / limit) : 0) + '%' }}
            title="Context used, including tools"
          >
            {state.rotate && !needsAnswer
              ? 'New session on next turn'
              : limit
                ? ((used * 100) / limit).toFixed(1) + '% context'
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
          {drafting ? (
            <div className="draftPreview">{tray}</div>
          ) : row ? (
            <article key={identity}>
              <div className="askLine">
                <div className="meta">
                  <span>Question {i + 1}</span>
                  {row.continued && <small>Continued session</small>}
                  {lookups[row.lookup] && (
                    <small>
                      <Globe size={13} /> {lookups[row.lookup]}
                    </small>
                  )}
                  <CopyButton text={row.q} name="Copy question" />
                  <Button
                    name="Retry as a new turn"
                    icon={RotateCcw}
                    disabled={busy || lock || needsAnswer}
                    onClick={() => action('askRich', {
                      retry: true,
                      text: row.q,
                      images: row.images || [],
                      selection: row.selection === true,
                      screen: row.screen === true,
                    })}
                  />
                </div>
                <div className="question" aria-label="Your message" dir="auto">
                  {row.q}
                </div>
              </div>
              {row.images?.length > 0 && (
                <div className="gallery">
                  {row.images.map((id, k) => (
                    <button key={k} onClick={() => open({ id, title: `Attachment ${k + 1}` })}>
                      <Photo id={id} thumb alt={'Attachment ' + (k + 1)} />
                    </button>
                  ))}
                </div>
              )}
              {row.error && <small className="error">Check for completed actions before retrying.</small>}
              {row.a && (
                <div className="replyActions">
                  <CopyButton text={row.a} name="Copy answer" showName />
                </div>
              )}
              {(row.a || (busy && latest)) && <Guard data={row.a}>
                <Answer row={row} identity={identity} live={busy && latest} />
              </Guard>}
              {row.imageStatus === 'loading' && <small role="status">Searching for images…</small>}
              {row.imageStatus === 'superseded' && <small>Image search ended when the next turn started.</small>}
              {row.imageStatus === 'unavailable' && row.a && (
                <small role="status">Related images unavailable.</small>
              )}
              {row.gallery?.length > 0 && (
                <section className="webImages" aria-label="Related images">
                  {row.gallery.map((picture) => (
                    <figure key={picture.id}>
                      <button onClick={() => open(picture)} aria-label={`Enlarge ${picture.title}`}>
                        <Photo thumb id={picture.id} alt={picture.title} />
                      </button>
                      <figcaption>
                        <a href={picture.source} title={picture.caption || picture.title}>
                          {picture.caption || picture.title}
                        </a>
                      </figcaption>
                    </figure>
                  ))}
                </section>
              )}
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
          {!latest && <small>Viewing history · Follow-ups go to the latest reply.</small>}
          <div className="composer">
            {files.length > 0 && !outgoing && (
              <>
                {!drafting && tray}
                <small>{needsAnswer
                  ? 'Only your text will be sent. Images stay in this draft.'
                  : 'When you send, Hermes shares the images with your configured vision provider.'}</small>
              </>
            )}
            <div className="composeRow">
              <Button
                name="Attach images (Ctrl+O)"
                disabled={files.length >= 4 || lock || needsAnswer}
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
                value={outgoing ? '' : text}
                disabled={lock}
                onInput={(e) => edit(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    send()
                  }
                }}
                placeholder={needsAnswer ? 'Answer Hermes…' : row ? 'Ask a follow-up…' : 'Ask Bun…'}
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
              {zoom.source ? <a href={zoom.source}>{zoom.site || 'Wikimedia Commons'} ↗</a> : <strong>{zoom.title}</strong>}
              <Button name="Close" icon={X} onClick={() => open(null)} />
            </div>
            <Photo id={zoom.id} alt={zoom.title} />
            {zoom.caption && <p className="imageCaption">{zoom.caption}</p>}
          </dialog>
        )}
      </div>
    </Theme.Provider>
  )
}
function mount(session) {
  root.render(session ? <Guard key={session}><App /></Guard> : null)
}
