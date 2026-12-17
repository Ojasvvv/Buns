import React, { useState } from 'react'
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
