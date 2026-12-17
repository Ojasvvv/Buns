import React, { useState, useContext } from 'react'
import { Theme } from './widgets'
// Choose a foreground from the luminance of the actual mixed swatch.
function swatch(dark, negative, t) {
  const base = dark ? [25, 23, 21] : [255, 250, 241]
  const tone = dark
    ? negative
      ? [157, 218, 181]
      : [255, 152, 122]
    : negative
      ? [23, 103, 69]
      : [169, 55, 28]
  const rgb = base.map((v, i) => Math.round(v + (tone[i] - v) * t))
  const l = rgb.reduce(
    (s, v, i) =>
      s + [0.2126, 0.7152, 0.0722][i] * (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4),
    0,
  )
  return { background: 'rgb(' + rgb.join(',') + ')', color: l > 0.179 ? '#000' : '#fff' }
}
export default function Heatmap({ rows, columns, values, unit = '' }) {
  const dark = useContext(Theme) === 'dark'
  const all = values.flat(),
    min = Math.min(...all),
    max = Math.max(...all),
    diverging = min < 0 && max > 0
  const [pick, set] = useState([0, 0]),
    [r, c] = pick
  return (
    <figure className="heat">
      <div className="heatRead" aria-live="polite">
        <span>
          {rows[r]} · {columns[c]}
        </span>
        <strong>
          {values[r][c]} {unit}
        </strong>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th />
              {columns.map((name) => (
                <th key={name}>{name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((name, i) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                {values[i].map((v, j) => {
                  const level = diverging
                    ? Math.abs(v) / Math.max(max, -min)
                    : max === min
                      ? 0
                      : (v - min) / (max - min)
                  return (
                    <td key={j}>
                      <button
                        aria-pressed={i === r && j === c}
                        aria-label={[name, columns[j], v, unit].join(' ')}
                        style={swatch(dark, max <= 0 || v < 0, 0.09 + level * 0.75)}
                        onClick={() => set([i, j])}
                        onFocus={() => set([i, j])}
                        onPointerEnter={() => set([i, j])}
                      >
                        {v}
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <figcaption>
        {min} {unit}
        <i className={diverging ? 'diverge' : max <= 0 ? 'negative' : ''} />
        {max} {unit}
      </figcaption>
    </figure>
  )
}
