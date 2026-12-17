# Bun for KDE Plasma

Ask a question from KRunner, get an answer over the app you’re using, and go right back to where you were.

[![Bun — Keep your place. Watch the desktop walkthrough](docs/cover.png)](https://github.com/Ojasvvv/Buns/raw/refs/heads/main/docs/Bun.mp4)

**[Watch the 1 min 50 sec demo](https://github.com/Ojasvvv/Buns/raw/refs/heads/main/docs/Bun.mp4)** · [English subtitles](docs/Bun.en.srt) · [Build and test](#build-and-test) · [Desktop setup](HANDOFF.md#host-layout-and-safe-updates)

I built Bun because I kept opening ChatGPT halfway through an article, copying a sentence, then trying to find my place again. I already had a shortcut for KRunner. I wanted to ask right there.

## Try it while you read

1. **Ask from anywhere.** Press **Alt+Space**, type “Why are there two high tides most days?” and press **Alt+Enter**. The answer streams into the launcher. Plain Enter still opens the selected KRunner result.
2. **Ask about a passage.** Highlight a sentence in your article, open KRunner and choose **Ask Bun about text**. Bun reads the current primary selection. You can leave your clipboard alone.
3. **Ask about the screen.** Open a tide chart and choose **Ask Bun about screen**. KRunner hides, takes one snapshot of the current monitor and sends it immediately. Ask “Which high tide is higher?” in the same conversation.
4. **Give Hermes a task.** Try “Save the four tide times in Tides.txt in my Documents folder.” With file tools enabled, Hermes can write the note. Open the file to check the result or ask Bun to update it later.

The video shows this workflow in a separate KDE session with a sample article and chart. Response waits are shortened. English captions are burned in.

| What you want to do | How |
| --- | --- |
| Review a picture before sending | Paste with **Ctrl+V**. Use **Ctrl+Shift+V** or the paste icon to prefer an image over text. |
| Ask a follow-up | **Enter** sends. **Shift+Enter** adds a line. |
| Read a long answer | **F11** expands the popup. Use **Copy answer** to get the original text. |
| Return to search | **Esc** leaves chat. Type `??` in KRunner to resume. |
| Start fresh | Send `/new` after the current reply finishes or stop it first. |
| Ask by voice | On the configured host, hold **Copilot+Space** and release to send. Press **Esc** to cancel while recording or transcribing. Handy transcribes locally. The binding depends on your keyboard. |

## What goes where

**KRunner** keeps its native search results. [Qt Quick and QML](miso/MisoPanel.qml) handle the popup, keyboard and desktop actions. A [local React reader](reader/src/main.jsx) inside Qt WebEngine renders streaming Markdown, tables and math. For concepts that benefit from interaction, Bun can also show a diagram, chart or guided explanation. [Reader and media reference](docs/rendering.md)

**The [Python bridge](miso/bridge.py)** connects the popup to a [worker](miso/worker.py) over the desktop session bus and a local subprocess. The worker talks to **Hermes Gateway** using the `daily` profile. Hermes manages model calls and tools. The profile determines which actions Bun can take.

**Web research** can look up public facts and return sources. Try `/web explain spring tides` to request a lookup explicitly. The configured route tries Alibaba Token Plan’s built-in search, then BrowserOS and Hermes. The model decides when related images would help and picks a public topic. Bun looks for two or three images, with Wikimedia as a fallback. Results can be fewer or empty. Search requests consume plan credits.

### Before connecting your profile

- **Check tool permissions.** New sessions request `yolo=True`. Hermes may act without asking again. Review the profile’s tools and use a separate test profile or isolated environment for experiments. Check completed actions before retrying an interrupted task.
- **Check what’s visible.** Selected text, submitted images and screen captures go to the configured provider. Use paste to review or crop an image first. Automatic gallery lookup skips these inputs. Search filters are heuristic, and public image downloads contact third-party hosts.
- **Know what persists.** Bun keeps up to 60 turns in `~/.hermes/profiles/daily/miso-session.json` and caches images in `bun-media/` alongside it. `/new` resets Bun’s conversation. Media, Hermes history and files created by tools may remain.

## Build and test

This repository targets an existing **Fedora KDE Plasma 6 Wayland** setup. You can build and test the reader independently. Desktop integration also requires matching Milou and Overview templates, a user D-Bus service and a configured Hermes installation. The private profile, provider credentials and desktop configuration are excluded.

Use Node.js, npm and system Python with PySide6 QtWebChannel. The Python checks also need D-Bus bindings, PyGObject, Pillow and PyYAML. Run from the repository root.

```bash
set -e
(
  cd reader
  npm ci
  npx playwright-core install chromium --only-shell
  npm run build
  npm test
)
for check in reader/tests/*_check.py; do python3 "$check"; done
```

The build writes `reader/dist/` and uses the bundled rabbit avatar. To customize it, place a JPEG at `miso/Bun.jpeg` before building. The checks use test inputs and simulated services. They leave the running desktop alone.

For desktop integration, follow the [host layout and staging instructions](HANDOFF.md#host-layout-and-safe-updates). Compare generated QML with the installed templates before replacing anything. The [model and input notes](HANDOFF.md#model-search-and-inputs) cover native vision, voice and search. Older paths and service names still use `miso`.
