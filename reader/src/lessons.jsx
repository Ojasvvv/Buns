import React, { useState, useMemo, useEffect } from 'react'
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react'
import { Button } from './widgets'
export function Timeline({ events }) {
  const durations = events.every((e) => e.duration)
  return (
    <>
      {durations && (
        <div className="gantt scroll">
          {events.map((e, i) => (
            <span key={i} style={{ flexGrow: e.duration }} title={e.label + ' · ' + e.duration}>
              {e.label}
            </span>
          ))}
        </div>
      )}
      <ol className="timeline">
        {events.map((e, i) => (
          <li key={i}>
            <time>{e.when}</time>
            <div>
              <b>{e.label}</b>
              {e.duration && <small> · {e.duration}</small>}
              {e.text && <p>{e.text}</p>}
            </div>
          </li>
        ))}
      </ol>
    </>
  )
}
export function Memory({ cells }) {
  const [i, set] = useState(0),
    groups = [...new Set(cells.map((x) => x.group))]
  return (
    <figure>
      <div className="matrix">
        {cells.map((x, j) => (
          <button
            key={j}
            onClick={() => set(j)}
            aria-pressed={i === j}
            className={'g' + (groups.indexOf(x.group) % 4)}
          >
            <small>{x.address}</small>
            <b>{x.value}</b>
          </button>
        ))}
      </div>
      <figcaption aria-live="polite">
        {cells[i].address} → {cells[i].value} {cells[i].group && '· ' + cells[i].group}{' '}
        {cells[i].note && ' · ' + cells[i].note}
      </figcaption>
    </figure>
  )
}
export function Quiz({ question, choices, correct, explanation }) {
  const [i, set] = useState(-1),
    [show, reveal] = useState(false)
  return (
    <fieldset>
      <legend>{question}</legend>
      {choices.map((c, j) => (
        <label key={j}>
          <input
            type="radio"
            checked={i === j}
            onChange={() => {
              set(j)
              reveal(false)
            }}
          />
          {c}
        </label>
      ))}
      <button className="soft" onClick={() => reveal(!show)}>
        {show ? 'Hide answer' : i < 0 ? 'Reveal answer' : 'Check answer'}
      </button>
      {show && (
        <p role="status">
          <b>
            {i === correct ? 'Correct. ' : i >= 0 ? 'Try again. ' : ''}
            {choices[correct]}
          </b>{' '}
          · {explanation}
        </p>
      )}
    </fieldset>
  )
}
export function Trace({ frames }) {
  const [index, set] = useState(0),
    [run, play] = useState(false),
    [speed, rate] = useState(1)
  const max = frames.length - 1,
    i = Math.min(index, max),
    frame = frames[i]
  useEffect(() => {
    if (!run) return
    if (i >= max) {
      play(false)
      return
    }
    let timer = setTimeout(() => set(i + 1), 1450 / speed)
    return () => clearTimeout(timer)
  }, [run, i, max, speed])
  const bars = frame.values.every((x) => typeof x === 'number' && x >= 0)
  const largest = useMemo(
    () => Math.max(1, ...frames.flatMap((f) => f.values.filter((x) => typeof x === 'number'))),
    [frames],
  )
  function go(n) {
    play(false)
    set(n)
  }
  return (
    <figure className="trace">
      <div className={'cells ' + (bars ? 'bars' : '')}>
        {frame.values.map((x, j) => (
          <div key={j} className={frame.active?.includes(j) ? 'on' : ''}>
            <b>{x}</b>
            {bars && <i style={{ height: Math.max(2, (x / largest) * 92) }} />}
            <small>{j}</small>
          </div>
        ))}
      </div>
      <div className="caption" aria-live={run ? 'off' : 'polite'}>
        <b>
          {i + 1} / {max + 1}
        </b>
        <span>{frame.note}</span>
      </div>
      <input
        aria-label="Trace step"
        type="range"
        value={i}
        min="0"
        max={max}
        onChange={(e) => go(+e.target.value)}
      />
      <div className="tools">
        <Button name="Restart trace" icon={RotateCcw} onClick={() => go(0)} />
        <Button name="Previous step" disabled={!i} icon={SkipBack} onClick={() => go(i - 1)} />
        <Button
          className="primary"
          name={run ? 'Pause' : 'Play'}
          icon={run ? Pause : Play}
          disabled={!max}
          onClick={() => {
            if (i === max) set(0)
            play(!run)
          }}
        />
        <Button name="Next step" disabled={i >= max} icon={SkipForward} onClick={() => go(i + 1)} />
        <select aria-label="Playback speed" value={speed} onChange={(e) => rate(+e.target.value)}>
          {[0.5, 1, 1.5, 2, 4].map((x) => (
            <option key={x} value={x}>
              {x}×
            </option>
          ))}
        </select>
      </div>
    </figure>
  )
}
export function simulate(mode, input, target) {
  const xs = input.slice(),
    frames = []
  function record(note, ...active) {
    frames.push({ values: xs.slice(), note, active })
  }
  if (mode === 'binary_search') {
    xs.sort((a, b) => a - b)
    let lo = 0,
      hi = xs.length - 1
    record('Sort the input. Search for ' + target + '.')
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2),
        x = xs[mid]
      if (x === target) {
        record('Found ' + target + ' at index ' + mid + '.', mid)
        return frames
      }
      record(
        'Check index ' +
          mid +
          '. ' +
          x +
          (x < target ? ' is smaller. Search to the right.' : ' is larger. Search to the left.'),
        mid,
      )
      if (x < target) lo = mid + 1
      else hi = mid - 1
    }
    record('No candidates remain. ' + target + ' is absent.')
  } else {
    function merge(l, r) {
      if (r - l < 2) return
      const mid = (l + r) >> 1
      record('Split indices ' + l + '–' + (r - 1) + ' before index ' + mid + '.', l, mid)
      merge(l, mid)
      merge(mid, r)
      const left = xs.slice(l, mid),
        right = xs.slice(mid, r)
      let i = l
      while (left.length || right.length) {
        const a = !right.length || (left.length && left[0] <= right[0])
        xs[i] = a ? left.shift() : right.shift()
        record(
          'Write ' +
            xs[i] +
            ' from the ' +
            (a ? 'left' : 'right') +
            ' buffer. Remaining buffers [' +
            left.join(', ') +
            '] and [' +
            right.join(', ') +
            '].',
          i++,
        )
      }
    }
    record('Start with the unsorted array.')
    merge(0, xs.length)
    record('Sorted. Equal elements keep their original order.')
  }
  return frames
}
function Sort({ values = [9, 3, 8, 1, 5, 2], mode }) {
  const [raw, change] = useState(values.join(', ')),
    [target, set] = useState(values[0])
  const xs = raw.split(',').map((n) => (n.trim() ? Number(n) : NaN))
  const valid =
    xs.length >= 2 && xs.length <= 24 && xs.every((n) => Number.isFinite(n) && Math.abs(n) <= 1e15)
  const frames = useMemo(() => (valid ? simulate(mode, xs, target) : []), [mode, raw, target])
  return (
    <>
      <div className="inputs">
        <label>
          Input values
          <input maxLength={260} value={raw} onChange={(e) => change(e.target.value)} />
        </label>
        {mode === 'binary_search' && (
          <label>
            Target
            <input type="number" value={target} onChange={(e) => set(+e.target.value)} />
          </label>
        )}
      </div>
      {valid ? (
        <Trace frames={frames} key={raw + ':' + target} />
      ) : (
        <small>Enter 2 to 24 numbers separated by commas.</small>
      )}
    </>
  )
}
export function Example({ mode, values }) {
  const [x, set] = useState(7),
    [a, adjust] = useState(3)
  if (['merge_sort', 'binary_search'].includes(mode)) return <Sort values={values} mode={mode} />
  const paging = mode === 'paging',
    lin = mode === 'linear',
    size = 4096,
    addr = x * 127
  return (
    <figure className="example">
      <label>
        {paging ? 'Virtual address (bytes)' : lin ? 'Input x' : 'Years'} <b>{paging ? addr : x}</b>
        <input
          type="range"
          min={0}
          max={paging ? 128 : 30}
          value={x}
          onChange={(e) => set(+e.target.value)}
        />
      </label>
      <label>
        {paging ? 'Mapped physical frame' : lin ? 'Slope' : 'Annual interest (%)'} <b>{a}</b>
        <input
          type="range"
          min={lin ? -10 : 0}
          max={20}
          value={a}
          onChange={(e) => adjust(+e.target.value)}
        />
      </label>
      <output>
        {paging ? (
          <>
            Page {Math.floor(addr / size)} → frame {a}
            <br />
            Physical address = {a} × 4096 + {addr % size} = <b>{a * size + (addr % size)} B</b>
          </>
        ) : lin ? (
          <>
            y = {a} × {x} + 2 = <b>{a * x + 2}</b>
          </>
        ) : (
          <>
            100 × (1 + {a}/100)<sup>{x}</sup> = <b>{(100 * (1 + a / 100) ** x).toFixed(2)}</b>
          </>
        )}
      </output>
    </figure>
  )
}
