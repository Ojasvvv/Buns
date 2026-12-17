import { createHighlighterCore } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'
const highlighter = createHighlighterCore({
  engine: createJavaScriptRegexEngine(),
  themes: [import('@shikijs/themes/gruvbox-dark-medium'), import('@shikijs/themes/gruvbox-light-hard')],
  langs: [],
})
const loaders = {
  python: () => import('@shikijs/langs/python'),
  javascript: () => import('@shikijs/langs/javascript'),
  typescript: () => import('@shikijs/langs/typescript'),
  go: () => import('@shikijs/langs/go'),
  rust: () => import('@shikijs/langs/rust'),
  c: () => import('@shikijs/langs/c'),
  cpp: () => import('@shikijs/langs/cpp'),
  java: () => import('@shikijs/langs/java'),
  html: () => import('@shikijs/langs/html'),
  css: () => import('@shikijs/langs/css'),
  sql: () => import('@shikijs/langs/sql'),
  bash: () => import('@shikijs/langs/bash'),
  json: () => import('@shikijs/langs/json'),
  yaml: () => import('@shikijs/langs/yaml'),
  xml: () => import('@shikijs/langs/xml'),
  jsx: () => import('@shikijs/langs/jsx'),
  tsx: () => import('@shikijs/langs/tsx'),
  markdown: () => import('@shikijs/langs/markdown'),
  ruby: () => import('@shikijs/langs/ruby'),
  php: () => import('@shikijs/langs/php'),
  kotlin: () => import('@shikijs/langs/kotlin'),
  swift: () => import('@shikijs/langs/swift'),
  diff: () => import('@shikijs/langs/diff'),
  dockerfile: () => import('@shikijs/langs/dockerfile'),
  toml: () => import('@shikijs/langs/toml'),
  csharp: () => import('@shikijs/langs/csharp'),
}
export async function tokens(source, lang, theme) {
  if (!Object.hasOwn(loaders, lang)) return
  const h = await highlighter
  if (!h.getLoadedLanguages().includes(lang)) await h.loadLanguage(loaders[lang]())
  return h.codeToTokens(source, {
    lang,
    theme: theme === 'dark' ? 'gruvbox-dark-medium' : 'gruvbox-light-hard',
  }).tokens
}
