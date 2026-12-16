# Bun inside KRunner

Press Alt+Space, type a question and press Alt+Enter to ask Bun. Enter preserves ordinary result selection. If there is no usable native result, the existing Bun fallback applies. Follow up in the same popup. Use Shift+Enter for a newline, the arrows to browse responses and Esc to return to search. Type `??` to resume. F11 resizes the popup in place. No separate reader command or application is required.

## Changes

The Milou search row stays native. Its conversation panel dynamically creates a Qt WebEngineView only for Bun, with an off-the-record profile, blocked remote content and the locally installed React bundle. QML controls window size, focus, clipboard, escape and authenticated D-Bus requests. A WebChannel adapter connects the existing React controls to that interface. The former standalone launch path was removed. Overview forwards Bun submissions to KRunner and dismisses the effect. This keeps WebEngine out of the compositor.

The same Markdown, Zod schemas, 33-type registry, chart, graph, equation and code components are used for every answer. Large dependencies are loaded on demand. The bridge supports incremental last-turn updates, retry, stop, history and attachments. The Hermes worker, model, research configuration and context rotation settings were unchanged. Captured model responses can contain missing fields. Unsupported data stays inert. An explicit request to animate merge sort or binary search can use a locally computed simulation from the user's numbers if a valid trace is absent. No generated code is executed.

## Verification

- The active desktop's Alt+Space shortcut opened KRunner. Alt+Enter sent an ordinary question about squaring a number in Python through Daily. The existing KRunner window showed a typeset equation, highlighted Python, line numbers, wrap and copy controls.
- A follow-up about merge sort exposed an incomplete model trace. The title was present but frames were missing. After adding the local simulation fallback, another Alt+Space and Alt+Enter request produced an interactive 13-step example for 7, 2, 4, 1. The live popup showed both steps 1 and 5. The questions remain in the same history. A plain Enter test selected a matching browser result.
- A nested KDE session with a test bridge verified the inline renderer, follow-up input and hot-corner handoff. Automated browser fixtures covered all 33 schemas, 18 Shiki languages, 11 graph types, eight chart modes, both themes, viewport sizes, errors, history, simulated attachment interactions and replayed streaming. The same code and diagram nodes survived final settlement. This is not proof of zero layout changes.
- KRunner and the Bun bridge reported active after installation.

Voice dictation was not changed or tested. Live image selection, SVG export and every widget interaction have not been individually retested through the new popup. The renderer does not guarantee a correct model answer or repair arbitrary malformed blocks. The compact view now uses Qt WebEngine while chatting, so first use has some startup cost. WebEngine can create helper processes without a separate desktop window. Normal KRunner searches do not mount it.

This update supersedes the previous standalone reader instructions. This repository contains the integrated files and synthetic regression fixtures for this existing Fedora installation. To rebuild the frontend from the reader directory, supply your existing mascot at ../miso/Bun.jpeg, install dependencies using npm ci and run npm run build. Tests require the cached Chromium headless shell. The generator in miso/build.py uses the host Milou files and the existing Overview.original. User credentials and personal history are excluded.
