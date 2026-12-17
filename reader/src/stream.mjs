// Hermes can omit whitespace-only deltas. Only infer boundaries with structural
// evidence. Never run prose substitutions inside code, inline literals or math.
export function boundaries(raw, live) {
  if (raw.includes('\r')) raw = raw.replace(/\r\n?/g, '\n')
  if (!live && !raw.includes('```bun') && !/---#{1,5} |[:.!?]\s*\d+\. \*\*/.test(raw)) return raw
  let fence = '',
    math = false
  const lines = []
  function prose(line) {
    if (!line || line.includes('`') || line.includes('$') || /^ {4}/.test(line)) return line
    let text = line
      .replace(/(^|[.!?])---(#{1,5} )/g, '$1\n\n$2')
      .replace(/(:)[ \t]*(?=1\. \*\*)/g, '$1\n\n')
      .replace(/([.!?])[ \t]*(?=(?:[2-9]|[1-9]\d)\. \*\*)/g, '$1\n')
    if (live)
      text = text
        .replace(/([.!?:])(?=- \*\*)/g, '$1\n')
        .replace(/([.!?])(?=#{2,5} )/g, '$1\n\n')
        .replace(/^(#{1,5} [^\n#]+)(#{2,5} )/gm, '$1\n\n$2')
        .replace(/^(#{1,5} [^#\n]*[a-z])((?:A|An|The|This|It) )(?=[a-z])/gm, '$1\n\n$2')
    return text
  }
  for (let line of raw.split('\n')) {
    if (fence) {
      if (line.trim() === fence) fence = ''
      else if (fence === '```bun' && /}```$/.test(line)) {
        line = line.slice(0, -3) + '\n```'
        fence = ''
      } else if (fence === '```bun' && line.startsWith('```')) fence = ''
      lines.push(line)
      continue
    }
    if (line.trim() === '$$') math = !math
    if (math) {
      lines.push(line)
      continue
    }
    if (live && /[^`]```bun(?:\{|$)/.test(line) && !line.trimStart().startsWith('```')) {
      const at = line.lastIndexOf('```bun')
      lines.push(prose(line.slice(0, at)), '')
      line = line.slice(at)
    }
    const open = /^ {0,3}(`{3,}|~{3,})(.*)/.exec(line)
    if (!open) {
      lines.push(prose(line))
      continue
    }
    fence = open[1]
    if (/^```bun(?:-v1)?(?:\{|$)/.test(line)) {
      fence = '```bun'
      line = line.replace(/^(```bun(?:-v1)?)(?=\{)/, '$1\n')
      if (/}```$/.test(line)) {
        line = line.slice(0, -3) + '\n```'
        fence = ''
      }
    } else if (live)
      line = line.replace(
        /^```(python|javascript|typescript|jsx|tsx|rust|java|bash|go)(?=def |import |from |class |function |\/\*|\/\/|const |fn |#|package |public )/,
        '```$1\n',
      )
    lines.push(line)
  }
  return lines.join('\n')
}
