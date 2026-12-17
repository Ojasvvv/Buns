import { build } from 'esbuild'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { z } from 'zod'
import { schemas } from './src/protocol.mjs'
fs.rmSync('dist', { recursive: true, force: true })
await build({
  entryPoints: ['src/main.jsx'],
  bundle: true,
  outdir: 'dist',
  format: 'esm',
  splitting: true,
  target: 'chrome120',
  minify: true,
  legalComments: 'external',
  loader: { '.woff2': 'file', '.woff': 'file', '.ttf': 'file' },
  chunkNames: 'parts/[name]-[hash]',
  assetNames: 'fonts/[name]-[hash]',
})
fs.copyFileSync('index.html', 'dist/index.html')
const avatar = fs.existsSync('../miso/Bun.jpeg') ? '../miso/Bun.jpeg' : '../miso/default-avatar.jpg'
fs.copyFileSync(avatar, 'dist/Bun.jpeg')
fs.writeFileSync(
  'dist/qwebchannel.js',
  execFileSync('/usr/bin/python3', [
    '-c',
    `from PySide6.QtWebChannel import QWebChannel
from PySide6.QtCore import QFile
import sys
q=QFile(":/qtwebchannel/qwebchannel.js")
assert q.open(QFile.ReadOnly)
sys.stdout.buffer.write(bytes(q.readAll()))`,
  ]),
)
fs.writeFileSync(
  'protocol-v1.json',
  JSON.stringify({ oneOf: Object.values(schemas).map((s) => z.toJSONSchema(s)) }, null, 2),
)
