import React, { lazy, Suspense, memo, useMemo, useState, useRef, useEffect } from 'react'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import math from 'remark-math'
import { parser, graphs } from './protocol.mjs'
import { Code, Console, Diff, Tree } from './code'
import { Timeline, Memory, Quiz } from './lessons'
import { host, Table, Guard, Fallback, Attachment, Media, Button } from './widgets'
import { ChevronRight, Link, Lightbulb, TriangleAlert } from 'lucide-react'
const Diagram = lazy(() => import('./diagram')),
  Chart = lazy(() => import('./chart')),
  Formula = lazy(() => import('./math'))
const plugins = [gfm, math]
const md = {
  pre: ({ children }) => <>{children}</>,
  code: ({ className, children, node }) => {
    const v = String(children)
    if (className?.includes('math-'))
      return (
        <Suspense fallback={<code>{v}</code>}>
          <Formula tex={v.trim()} inline={className.includes('inline')} />
        </Suspense>
      )
    return className || v.endsWith('\n') ? (
      <Code files={[{ name: '', language: className?.replace('language-', ''), source: v.replace(/\n$/, '') }]} />
    ) : (
      <code>{children}</code>
    )
  },
  table: ({ node, ...props }) => (
    <div className="scroll table" tabIndex="0">
      <table {...props} />
    </div>
  ),
  img: ({ alt }) => <em>{alt || 'External image omitted'}</em>,
  a: ({ href, children }) =>
    /^https?:\/\/[^\s]+$/i.test(href) ? (
      <a href={href} rel="noreferrer">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
}
function normalizeMath(text) {
  // Skip indented code, including literal TeX delimiters. A display equation
  // may itself span several indented lines.
  return text
    .replace(/^ {0,3}\$\$(.+?)\$\$ *$/gm, (_, s) => '$$\n' + s + '\n$$')
    .replace(/^(?: {4}| {0,3}\t).*|\\\[([\s\S]{1,6000}?)\\\]/gm, (original, s) =>
      s ? '\n$$\n' + s + '\n$$\n' : original)
    .replace(/^(?! {4}| {0,3}\t).*$/gm, (line) => line
      // A dollar before a number needs a closing delimiter. The dollar in
      // the next price ($5 to $12) or formula ($5 and $x$) is an opener.
      .replace(/(?<![\\$])\$(?=\d)(?![^$\n]*[^\s$]\$(?![\d$]))/g, () => '\\$')
      .replace(/\\\((.+?)\\\)/g, (_, s) => '$' + s + '$'))
}
// Math delimiters in Markdown code spans are examples, not formulas. Only
// a run of backticks of the same length closes the span.
function proseMath(text) {
  if (!text.includes('`')) return normalizeMath(text)
  let start = 0, opener, result = ''
  for (const run of text.matchAll(/`+/g)) {
    if (!opener) opener = run
    else if (opener[0] === run[0]) {
      const end = run.index + run[0].length
      result += normalizeMath(text.slice(start, opener.index)) + text.slice(opener.index, end)
      start = end
      opener = null
    }
  }
  return result + normalizeMath(text.slice(start))
}
function Prose({ text }) {
  const src = proseMath(text)
  if (src.length > 60000) return <pre>{text}</pre>
  if (src.split('\n').some((x) => x.split('|').length > 82 || /^(?:>\s*){25}/.test(x)))
    return <pre>{text}</pre>
  return (
    <Markdown skipHtml remarkPlugins={plugins} components={md}>
      {src}
    </Markdown>
  )
}
function Callout({ tone = 'note', text }) {
  const Icon = ['warning', 'mistake'].includes(tone) ? TriangleAlert : Lightbulb
  return (
    <aside className={'callout ' + tone}>
      <strong>
        <Icon size={17} /> {tone}
      </strong>
      <Prose text={text} />
    </aside>
  )
}
function Derivation({ steps }) {
  return (
    <ol className="derivation">
      {steps.map((s, i) => (
        <li key={i}>
          <Formula tex={s.tex} number={i + 1} />
          <Prose text={s.why} />
        </li>
      ))}
    </ol>
  )
}
function Passage({ role, items, subtitle }) {
  const body = items.map(({ label, text }, i) => {
    const content = <Prose text={text} />
    if (role === 'faq')
      return (
        <details key={i}>
          <summary>{label}</summary>
          {content}
        </details>
      )
    if (role === 'references' || role === 'takeaways')
      return (
        <li key={i}>
          <strong>{label}</strong>
          {content}
        </li>
      )
    return (
      <div key={i}>
        <dt>{label}</dt>
        <dd>{content}</dd>
      </div>
    )
  })
  return (
    <div className={'passage ' + role}>
      {subtitle && <p className="subtitle">{subtitle}</p>}
      {role === 'faq' ? (
        body
      ) : role === 'references' ? (
        <ol>{body}</ol>
      ) : role === 'takeaways' ? (
        <ul>{body}</ul>
      ) : (
        <dl>{body}</dl>
      )}
    </div>
  )
}
const registry = {
  illustration: lazy(() => import('./Illustration')),
  flow: Chart,
  heatmap: lazy(() => import('./Heatmap')),
  passage: Passage,
  knowledge: lazy(() => import('./Knowledge')),
  text: Prose,
  paragraph: Prose,
  heading: ({ text, level = 2 }) => React.createElement('h' + level, {}, text),
  code: Code,
  code_diff: Diff,
  terminal_output: Console,
  file_tree: Tree,
  chart: Chart,
  math: Formula,
  equation_derivation: Derivation,
  ...Object.fromEntries(graphs.map((type) => [type, Diagram])),
  memory_visualization: Memory,
  quiz: Quiz,
  timeline: Timeline,
  table: Table,
  image: Attachment,
  image_annotation: Attachment,
  callout: Callout,
  comparison: ({ items }) => (
    <div className="compare">
      {items.map((x, i) => (
        <div key={i}>
          <strong>{x.label}</strong>
          <Prose text={x.text} />
        </div>
      ))}
    </div>
  ),
  step_by_step: ({ steps }) => (
    <ol className="steps">
      {steps.map((x, i) => (
        <li key={i}>
          <strong>{x.label}</strong>
          <Prose text={x.text} />
        </li>
      ))}
    </ol>
  ),
  expandable_section: ({ body, title }) => (
    <details>
      <summary>{title || 'More detail'}</summary>
      <Prose text={body} />
    </details>
  ),
  markdown: Prose,
  plain: ({ text }) => <pre>{text}</pre>,
  pending: () => (
    <p className="pending" role="status">
      Preparing content…
    </p>
  ),
  fallback: Fallback,
}
const Render = memo(function Render({ b }) {
  const Component = registry[b.type] || Fallback
  return (
    <Guard data={b}>
      <Suspense fallback={<p className="pending">Typesetting…</p>}>
        {b.title && !graphs.includes(b.type) && !['expandable_section', 'illustration'].includes(b.type) && (
          <h4>{b.title}</h4>
        )}
        <Component {...b} />
      </Suspense>
    </Guard>
  )
})
const fragments = new WeakMap()
function sectionize(blocks) {
  const groups = [{ id: 'intro', items: [] }]
  for (const b of blocks) {
    const m = b.type === 'markdown' && /^(#{1,5}) +([^\n]+)/.exec(b.text)
    if (m || b.type === 'heading') {
      const label = m ? m[2].replace(/[ \t]+#+[ \t]*$/, '').trim() : b.text
      groups.push({ label, level: m ? m[1].length : b.level || 2, id: 'part-' + b.key, items: [] })
      if (m && b.text.slice(m[0].length).trim()) {
        if (!fragments.has(b)) fragments.set(b, { ...b, text: b.text.slice(m[0].length) })
        groups.at(-1).items.push(fragments.get(b))
      }
    } else groups.at(-1).items.push(b)
  }
  const stack = []
  for (const group of groups) {
    while (stack.length && stack.at(-1).level >= group.level) stack.pop()
    group.ancestors = stack.map((s) => s.id)
    if (group.level) stack.push(group)
  }
  return groups
}
const empty = []
export function Answer({ row, live, identity }) {
  const [copied, mark] = useState('')
  const parse = useMemo(() => parser(), [identity])
  const sections = useMemo(() => sectionize(parse(row.a, live)), [parse, row.a, row.q, live])
  const [fold, set] = useState({}),
    [active, select] = useState('intro'),
    root = useRef()
  const long = sections.length > 3 && row.a.length > 900
  function jump(key) {
    set((f) => {
      const next = { ...f, [key]: false }
      for (const parent of sections.find((s) => s.id === key)?.ancestors || []) next[parent] = false
      return next
    })
    history.replaceState(null, '', '#' + identity + '-' + key)
    requestAnimationFrame(() => document.getElementById(key)?.scrollIntoView({ block: 'start' }))
  }
  useEffect(() => {
    const hash = location.hash
    if (hash.startsWith('#' + identity + '-')) jump(hash.slice(identity.length + 2))
    const viewport = root.current.closest('main')
    function scroll() {
      if (!root.current) return
      const top = viewport.getBoundingClientRect().top + 60
      let last = 'intro'
      for (const sec of root.current.querySelectorAll('section'))
        if (!sec.hidden && sec.getBoundingClientRect().top <= top) last = sec.id
      select(last)
    }
    viewport.addEventListener('scroll', scroll, { passive: true })
    return () => viewport.removeEventListener('scroll', scroll)
  }, [identity])
  const outline = (
    <nav aria-label="Answer sections">
      {sections.slice(1).map((s) => (
        <button
          key={s.id}
          style={{ paddingLeft: 10 + 12 * s.ancestors.length }}
          aria-current={s.id === active ? 'location' : undefined}
          onClick={() => jump(s.id)}
        >
          {s.label}
        </button>
      ))}
    </nav>
  )
  return (
    <Media.Provider value={row.images || empty}>
      <div ref={root} className="answer">
        {long && (
          <>
            <aside className="rail">
              <strong>In this answer</strong>
              {outline}
            </aside>
            <details className="mobile">
              <summary>In this answer</summary>
              {outline}
            </details>
          </>
        )}
        {sections.map((s) => (
          <section key={s.id} id={s.id} hidden={s.ancestors.some((id) => fold[id])} data-level={s.level}>
            {s.label && (
              <div className="heading">
                <Button
                  name={fold[s.id] ? 'Expand section' : 'Collapse section'}
                  icon={ChevronRight}
                  aria-expanded={!fold[s.id]}
                  onClick={() => set({ ...fold, [s.id]: !fold[s.id] })}
                />
                {React.createElement(
                  'h' + s.level,
                  {},
                  <Markdown
                    skipHtml
                    components={{ ...md, p: ({ children }) => <>{children}</> }}
                    remarkPlugins={plugins}
                  >
                    {proseMath(s.label)}
                  </Markdown>,
                )}
                <Button
                  name="Copy KRunner link"
                  icon={Link}
                  onClick={async () => {
                    jump(s.id)
                    try {
                      await host('copy', '?? ' + identity + '-' + s.id)
                      mark(s.id)
                      setTimeout(() => mark(''), 1800)
                    } catch {
                      mark('')
                    }
                  }}
                >
                  {copied === s.id ? 'Copied' : ''}
                </Button>
              </div>
            )}
            <div hidden={!!fold[s.id]}>
              {s.items.map((b) => (
                <Render key={b.key} b={b} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </Media.Provider>
  )
}
