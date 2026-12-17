// Hermes can omit whitespace-only deltas. Only infer boundaries with structural
// evidence. Never run prose substitutions inside code, inline literals or math.
export function boundaries(raw, live, standalone) {
  if (raw.includes('\r')) raw = raw.replace(/\r\n?/g, '\n')
  if (!live && !/"(?:table|math|equation_derivation)"|```|#{1,5} |[:.!?](?:- |\s*\d+\. )\*\*/.test(raw)) return raw
  let fence = '',
    math = false
  const lines = []
  function prose(line) {
    if (!line || line.includes('`') || line.includes('$') || /^(?: {4}| {0,3}\t)/.test(line)) return line
    const text = line
      .replace(/(^|[.!?])---(#{1,5} )/g, '$1\n\n$2')
      .replace(/(:)[ \t]*(?=1\. \*\*)/g, '$1\n\n')
      .replace(/([.!?])[ \t]*(?=(?:[2-9]|[1-9]\d)\. \*\*)/g, '$1\n')
      .replace(/([.!?:])(?=- \*\*)/g, '$1\n')
      .replace(/([.!?])(?=#{2,5} )/g, '$1\n\n')
      .replace(/^(#{1,5} [^\n#]+)(#{2,5} )/gm, '$1\n\n$2')
    // Splitting a word based on case alone is too ambiguous for a saved answer.
    return live
      ? text.replace(/^(#{1,5} [^#\n]*[a-z])((?:A|An|The|This|It) )(?=[a-z])/gm, '$1\n\n$2')
      : text
  }
  const input = raw.split('\n')
  for (let index = 0; index < input.length; index++) {
    let line = input[index]
    if (fence) {
      const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line)
      if (close && close[1].startsWith(fence)) fence = ''
      else if (fence === '```bun' && /}```$/.test(line)) {
        line = line.slice(0, -3) + '\n```'
        fence = ''
      } else if (fence === '```bun' && line.startsWith('```')) fence = ''
      lines.push(line)
      continue
    }
    if (!math && /^ {0,3}\$\$\s*$/.test(line)) math = '$$'
    else if (!math && /^ {0,3}\\\[\s*$/.test(line)) math = '\\]'
    else if (math && line.trim() === math) math = false
    if (math) {
      lines.push(line)
      continue
    }
    // Recover standalone tables and equations between paragraphs. A streaming
    // equation can be incomplete on the last line, but never eat later prose.
    if (/^ {0,3}\{/.test(line) && line.length <= 120000) {
      const kind = /^ {0,3}\{\s*"v"\s*:\s*1\s*,\s*"type"\s*:\s*"(math|equation_derivation|table)"/.exec(line)?.[1]
      if ((kind || line.includes('"table"')) && line.trimEnd().endsWith('}') && standalone?.(line)) {
        lines.push('```bun', line, '```')
        continue
      }
      if (kind && (live || kind !== 'table') && index === input.length - 1) {
        lines.push('```bun', line)
        continue
      }
    }
    if (/^[^`]+```bun(?:-v1)?(?:\{|$)/.test(line) && !/^ {4}/.test(line)) {
      const at = line.indexOf('```bun')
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
    } else
      line = line.replace(
        /^```(python|py|javascript|typescript|jsx?|tsx?|rust|java|bash|go)(?=def |import |from |class |function |\/\*|\/\/|const |fn |#|package |public )/,
        '```$1\n',
      )
    lines.push(line)
  }
  return lines.join('\n')
}
