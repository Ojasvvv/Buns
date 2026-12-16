import React, { useLayoutEffect, useRef } from 'react'
import katex from 'katex'
export default function MathBlock({ tex, number, inline }) {
  const ref = useRef()
  useLayoutEffect(() => {
    try {
      if (
        tex.length > 6000 ||
        /\\(?:html|includegraphics|href|url|def|gdef|newcommand|require|style|class|unicode)/i.test(tex)
      )
        throw Error()
      katex.render(tex, ref.current, {
        displayMode: !inline,
        throwOnError: true,
        trust: false,
        maxExpand: 400,
        maxSize: 12,
        strict: 'error',
        output: 'htmlAndMathml',
      })
    } catch {
      ref.current.textContent = tex
    }
  }, [tex, inline])
  return (
    <span className={inline ? 'formula' : 'equation'}>
      <span ref={ref} />
      {number && <small>({number})</small>}
    </span>
  )
}
