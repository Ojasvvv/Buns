import React, { useState, useMemo, useContext, useEffect } from 'react'
import { diffLines } from 'diff'
import { WrapText, ChevronDown, ChevronUp, File, FolderTree, Terminal } from 'lucide-react'
import { Theme, Button, CopyButton } from './widgets'
const names = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  python: 'Python',
  cpp: 'C++',
  csharp: 'C#',
}
const alias = {
  py: 'python',
  js: 'javascript',
  ts: 'typescript',
  rs: 'rust',
  md: 'markdown',
  yml: 'yaml',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  'c++': 'cpp',
  cs: 'csharp',
  cxx: 'cpp',
  golang: 'go',
  rb: 'ruby',
  htm: 'html',
}
function language(f) {
  if (/^(bash|shell|sh)$/.test(f.language) && /^def [a-zA-Z_].*:/m.test(f.source)) return 'python'
  const k = (f.language || (f.name.includes('.') ? f.name.split('.').pop() : '')).toLowerCase()
  if (k) return Object.hasOwn(alias, k) ? alias[k] : k
  const s = f.source.slice(0, 2400)
  for (const [key, re] of Object.entries({
    python: /^(?:def |from \S+ import |import \w+$|print\()/m,
    rust: /\bfn \w+\(|let mut /,
    go: /^package \w+|^func /m,
    cpp: /#include\s*<iostream>|std::/,
    c: /#include|int main\(/,
    java: /public (?:class|static void)/,
    bash: /^#!.*sh|^echo /m,
    sql: /^(SELECT|UPDATE|INSERT INTO|CREATE TABLE)\b/im,
    html: /<!DOCTYPE|<html|<div\b/i,
    xml: /<\?xml/,
    typescript: /\binterface \w+|:\s*(string|number|boolean)\b/,
    javascript: /\b(const|let|var|function)\s+\w+|console\.log/,
    json: /^\s*[{[]\s*"/,
    yaml: /^[\w-]+:\s/m,
  }))
    if (re.test(s)) return key
  return 'text'
}
export function Tree({ paths, onPick }) {
  let lines = [],
    seen = new Set()
  paths.forEach((path, i) => {
    let link = ''
    const parts = path.split('/').filter(Boolean)
    parts.forEach((p, j) => {
      link += '/' + p
      const leaf = j === parts.length - 1
      if (!leaf && seen.has(link)) return
      seen.add(link)
      const what =
        leaf && onPick ? (
          <button onClick={() => onPick(i)}>{p}</button>
        ) : (
          <span>
            {p}
            {!leaf && '/'}
          </span>
        )
      lines.push(
        <div key={lines.length} style={{ paddingLeft: Math.min(j, 10) * 16 }}>
          {leaf ? '└ ' : '▾ '}
          {what}
        </div>,
      )
    })
  })
  return <div className="tree scroll">{lines}</div>
}
export function Code({ files, partial }) {
  const [i, set] = useState(0),
    [wrap, flip] = useState(false),
    [tree, show] = useState(false),
    [count, more] = useState(35)
  const theme = useContext(Theme),
    f = files[i] || files[0],
    lang = language(f)
  const [result, put] = useState({})
  const lines = useMemo(() => f.source.split('\n'), [f.source])
  const source = lines.slice(0, Math.min(count, 1500)).join('\n')
  useEffect(() => {
    if (source.length > 65000 || lines.some((l) => l.length > 2500)) return
    let active = true
    const id = setTimeout(
      () =>
        import('./highlight.mjs')
          .then((mod) => mod.tokens(source, lang, theme))
          .then((tokens) => {
            if (active) put({ tokens, source, theme, lang })
          })
          .catch(() => {}),
      partial ? 180 : 0,
    )
    return () => {
      active = false
      clearTimeout(id)
    }
  }, [source, lang, theme, partial])
  const rows =
    result.source === source && result.theme === theme && result.lang === lang ? result.tokens : null
  function choose(j) {
    set(j)
    more(35)
    show(false)
  }
  return (
    <figure className="code">
      {files.length > 1 && (
        <div className="tabs scroll">
          <Button name="File tree" aria-pressed={tree} icon={FolderTree} onClick={() => show(!tree)} />
          {files.map((file, j) => (
            <button aria-pressed={i === j} key={j} onClick={() => choose(j)}>
              <File size={14} />
              {file.name}
            </button>
          ))}
        </div>
      )}
      {tree && <Tree paths={files.map((f) => f.name)} onPick={choose} />}
      <div className="tools">
        <strong>{f.name}</strong>
        <small>{Object.hasOwn(names, lang) ? names[lang] : lang.toUpperCase()}</small>
        <Button name="Wrap lines" icon={WrapText} aria-pressed={wrap} onClick={() => flip(!wrap)} />
        <CopyButton name="Copy file" text={f.source} />
      </div>
      <pre className={wrap ? 'wrap' : ''} tabIndex="0">
        <code>
          {lines.slice(0, count).map((line, k) => (
            <React.Fragment key={k}>
              <span className={'line ' + (f.highlight?.includes(k + 1) ? 'hl' : '')} data-ln={k + 1}>
                <span>
                  {rows?.[k]?.length
                    ? rows[k].map((t, z) => (
                        <span key={z} style={{ color: t.color }}>
                          {t.content}
                        </span>
                      ))
                    : line}
                  {'\n'}
                </span>
              </span>
              {f.notes
                ?.filter((n) => n.line === k + 1)
                .map((n, a) => (
                  <span className={'annotation ' + n.level} key={a}>
                    {n.level || 'Note'} · {n.text}
                  </span>
                ))}
            </React.Fragment>
          ))}
        </code>
      </pre>
      {lines.length > count && (
        <button onClick={() => more(count + 350)}>
          <ChevronDown size={16} />
          Show {Math.min(350, lines.length - count)} more lines
        </button>
      )}
      {count > 35 && (
        <button onClick={() => more(35)}>
          <ChevronUp size={16} />
          Collapse
        </button>
      )}
    </figure>
  )
}
export function Diff({ before, after, file }) {
  const [pair, set] = useState(false)
  const chunks = useMemo(
    () => diffLines(before, after, { maxEditLength: 1500, timeout: 90 }),
    [before, after],
  )
  if (!chunks)
    return (
      <Code
        files={[
          { name: 'Before', source: before },
          { name: 'After', source: after },
        ]}
      />
    )
  const split = (c) => (c?.value || '').replace(/\n$/, '').split('\n')
  const rows = []
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i],
      ls = split(c)
    if (!pair) {
      for (const l of ls) rows.push([[l, c.added ? '+' : c.removed ? '-' : ' ']])
    } else if (!c.added && !c.removed) {
      for (const l of ls)
        rows.push([
          [l, ' '],
          [l, ' '],
        ])
    } else {
      const left = c.removed ? ls : [],
        right = c.added ? ls : chunks[i + 1]?.added ? split(chunks[++i]) : []
      for (let j = 0; j < Math.max(left.length, right.length); j++)
        rows.push([
          [left[j], '-'],
          [right[j], '+'],
        ])
    }
  }
  return (
    <figure>
      <div className="tools">
        <strong>{file || 'Changes'}</strong>
        <button aria-pressed={pair} onClick={() => set(!pair)}>
          {pair ? 'Unified' : 'Side by side'}
        </button>
        <CopyButton name="Copy result" text={after} />
      </div>
      <div className="scroll" tabIndex="0">
        <div className={'diff ' + (pair ? 'pair' : '')}>
          {rows.slice(0, 3000).map((r, i) => (
            <div key={i}>
              {r.map(([t, op], j) => (
                <pre className={t == null ? '' : op === '+' ? 'add' : op === '-' ? 'del' : ''} key={j}>
                  {t == null ? '' : op + ' ' + t}
                </pre>
              ))}
            </div>
          ))}
        </div>
        {rows.length > 3000 && (
          <details>
            <summary>Complete files</summary>
            <Code
              files={[
                { name: 'Before', source: before },
                { name: 'After', source: after },
              ]}
            />
          </details>
        )}
      </div>
    </figure>
  )
}
export function Console({ command, output, error, exit }) {
  return (
    <figure>
      <div className="tools">
        <Terminal size={16} />
        <strong>Terminal</strong>
        {exit != null && <small className={exit ? 'error' : 'success'}>Exit {exit}</small>}
        <CopyButton name="Copy command" text={command} />
      </div>
      <pre className="console">
        <b>$ {command}</b>
        {'\n' + output}
        {error && <span className="error">{'\n' + error}</span>}
      </pre>
    </figure>
  )
}
