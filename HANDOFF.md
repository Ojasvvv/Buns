# Bun engineering handoff

Updated 18 December 2026 for Fedora KDE Plasma 6 on Wayland. The GitHub project is [Ojasvvv/Buns](https://github.com/Ojasvvv/Buns), branch `main`. This is the source for a customized, existing desktop. A clone alone does not install the desktop integration.

## Start here

1. Run `git status -sb` from Buns. Compare the files you intend to change with the installed copies before editing. The checkout, installed sources, generated QML and running processes are separate.
2. Work only on Bun's Hermes profile, whose **internal name remains daily**. Miso is the old implementation name retained in paths, service names and the D-Bus interface. Leave other profiles, shared Hermes code and system KDE files alone.
3. Keep ordinary KRunner results, the current shortcut, inline replies, follow-ups, streaming and history. No separate reader window or activation command. No simulations, local Ollama vision, automatic background capture or subject-specific demonstration answers.
4. Preserve the user's existing provider, tool access and disabled thinking unless asked to change them. Bun can act on the desktop. New Hermes sessions request `yolo=True`. Use synthetic inputs and an isolated session when testing. Avoid sending private selections or desktop images to a provider.
5. Read [the rendering guide](docs/rendering.md) for the rendering contract, example and validation behavior. Build and test before installing. A push does not deploy files on this computer.

## User experience and acceptance checks

| Entry point | Expected behavior |
| --- | --- |
| Alt+Space or top center | Open normal KRunner with a fresh query. The KWin script triggers on the top pixel within 20 logical pixels of the active screen center and rearms after leaving a wider area. |
| Query and Enter | Keep normal result selection. Bun handles the fallback. Alt+Enter explicitly asks Bun even with native results. Check both with an installed application name and a natural question. |
| Ask Bun about text | Read the primary selection once and submit an explanation. With no selection, show a notice. This is distinct from the regular clipboard. |
| Ask Bun about screen | Hide KRunner, capture the current monitor once, restore the popup and send the image immediately. Test for accidental capture of KRunner on slower compositors. |
| Paste | Ctrl+V accepts images. Ctrl+Shift+V or the paste icon prefers the image when text is also offered. Review the draft and press Enter. A pending image should stay with the right-aligned user message without flashing old history. |
| Copilot + Space | The host shortcut is BunHandy, mapped to Meta+Shift+Space. Hold to talk and release to send. Press Esc during capture or transcription to cancel. With the modifiers down, KWin handles Meta+Shift+Esc through disableInputCapture. Bun listens for that action without remapping it. Test key repeat, cancellation and a second recording. Hardware mappings can differ. |
| In chat | Enter sends, Shift+Enter inserts a line break, F11 expands, arrows browse replies, copy works for answers and code. Esc returns to search. Closing preserves conversation. Type `??` to resume or `/new` to start over. Check a dark-theme follow-up and a long stream for flicker. |
| Overview | The custom desktopoverview effect hands chat to KRunner and dismisses itself. Keep Qt WebEngine out of KWin. The two quick actions belong to the KRunner search surface. |

## Trace a turn

- [kwin/krunnertop](kwin/krunnertop) implements the pointer trigger and registers BunHandy. The host enables `krunnertopEnabled=true` in kwinrc. Shortcut assignment lives in kglobalshortcutsrc. This script and the Overview effect are independent.
- [miso/build.py](miso/build.py) patches the installed Milou ResultsView template and a saved Overview template. It generates the search routing, native fallback and layout glue. Edit the generator instead of the output. Inspect its exact-match assertions after KDE upgrades.
- [MisoPanel.qml](miso/MisoPanel.qml) owns search integration, quick actions, voice tokens, paste interception, focus, dimensions, theme and early submission. [Inline.qml](miso/Inline.qml) hosts the local page in an off-the-record Qt WebEngine profile. It preloads asynchronously outside Overview. The WebChannel session counter separates popup openings. Keep early submission single-shot even if the web view becomes ready during a paste.
- [reader/src/main.jsx](reader/src/main.jsx) connects the transport, applies snapshots and deltas, and owns the composer, history and theme. [stream.mjs](reader/src/stream.mjs) and [render.jsx](reader/src/render.jsx) handle incremental display. Stable component identity matters for focus, selections, expanded content and charts.
- [bridge.py](miso/bridge.py) owns session D-Bus name `io.github.miso.KRunner`, path `/Miso`, interface matching the bus name. Request handles operations including askRich, QuickAsk collects explicit input, NextState waits on a revision. Only the KRunner and KWin bus owners are accepted. A direct shell D-Bus call is not a valid end-to-end test.
- The bridge keeps a waiting Python worker and replenishes it. [runtime.py](miso/runtime.py) uses the local Hermes launcher under `~/.hermes/hermes-agent` with HERMES_HOME scoped to daily. [worker.py](miso/worker.py) checks profile identity, creates or resumes a Hermes session, sends the prompt and streams newline-delimited JSON to the bridge. Keep diagnostics off stdout. [formatting.py](miso/formatting.py) filters public text.
- When Hermes asks a question, the bridge saves its prompt ID and sends the reader only a `needsAnswer` flag. The reader holds draft images while you answer in text. The worker uses `clarify.respond` and follows the original admission for its answer. A second `prompt.submit` would create another task. A stale or ambiguous question should leave Hermes untouched.
- Private state is in `~/.hermes/profiles/daily/miso-session.json`. The bridge retains up to 60 turns, separate from the Hermes session. It schedules rollover at 65% of reported context and carries short excerpts from the last two successful turns. Context includes prompts and tools. Legacy Groq and Cloudflare branches remain in the code. They are not the current model choice. Never clear state as a routine deployment step.

## Model, search and inputs

The main route is `custom:bun-qwen` with `qwen3.8-flash`. The 14 configured auxiliary tasks use Alibaba Token Plan. Vision, compression, title generation, approvals, MCP, review, memory rewrite, Kanban decomposition, profile description and curator use Qwen 3.8 Flash. Group routing, TTS audio tags, voice chat and triage use Qwen 3.6 Flash. The main agent and auxiliary tasks specify reasoning effort none. Provider settings disable enable_thinking and preserve_thinking. KRunner also requests reasoning none at session creation. These are client settings, not proof of provider internals.

Inspect only relevant non-secret fields in the local profile. Use `hermes --profile daily config set` for changes. The credentials, custom endpoint, MCP settings and private profile are intentionally absent from Git. See the README for the two native vision settings. Keep `model.supports_vision=true` and `agent.image_input_mode=native` together for this route. Auto routing with an explicit auxiliary vision model previously added a separate analysis before the main answer.

- [quick.py](miso/quick.py) uses wl-paste for primary text and Spectacle for current-monitor capture. Screen capture uses a private temporary bitmap and skips PNG compression. [media.py](miso/media.py) validates dimensions, normalizes orientation and transparency, resizes to 1800 pixels on the longest side and stores hash-addressed JPEGs under daily/bun-media. Regular uploads accept up to four images at 8 MiB each. A private screenshot can be larger before encoding. The 24 megapixel guard still applies.
- ImageTurn stages JPEGs in the Hermes image cache and attaches them to prompt.submit. Temporary staged copies are removed after admission. History assets persist. Reading image means the local gateway acknowledged submission. Writing reply starts with visible text. Provider processing can still take seconds. A previous synthetic screen took 55.6 seconds with duplicate analysis. Direct image tests took 16–20 seconds total, with a warmed deployed worker reporting local admission at 0.10 seconds excluding capture. A one-word image test took 7.5 seconds. These are individual observations, not guarantees.
- [voice.py](miso/voice.py) records mono 16 kHz PCM with parec, checks for speech and calls Handy's local file transcription with a temporary WAV. Check pactl, the active microphone, Handy's downloaded model, key release, the bridge's repeat debounce and the QML timeout if stuck. No clipboard round trip is needed.
- [live_lookup.py](miso/live_lookup.py) detects eligible public factual questions and some follow-ups. It first calls the daily research skill’s plan_search.py using Alibaba web_search. Search summaries are model-generated and matched to tool-returned URLs. BrowserOS and Hermes remain fallbacks. A failed mandatory lookup returns a Google link. Image, selection and clarification turns skip this automatic detection. It is heuristic. Check the pinned [research skill](miso/bun-web-research/SKILL.md) against `~/.hermes/profiles/daily/skills/bun-web-research/SKILL.md`. Do not send private passages to search.

- The model can start a reply with `[[images:TOPIC]]` as described in capabilities.txt. formatting.py strips this prefix from streamed and completed text. worker.py emits one image_query event per turn. Only that event triggers [web_images.py](miso/web_images.py) in a bridge thread. It invokes plan_search.py for web_search_image, validates public HTTPS downloads with urllib3 and Pillow, then falls back to Wikimedia if necessary. Install bun-web-research/plan_search.py under both the live directory and the daily skill folder, and sync SKILL.md to the latter. The main chat remains on Chat Completions. The bridge publishes gallery IDs, captions and source links on the current turn. Keep gallery IDs out of the user attachment list. Deploy web_images.py, bridge.py, worker.py, formatting.py and capabilities.txt together. Run tests/web_images_check.py and tests/gallery.mjs from reader for offline coverage.

## Writing skills

The daily profile has four optional writing skills under skills/creative. The normal reply uses the short voice guidance in capabilities.txt. Full skills are available for editing on demand. Keep only SKILL.md, licenses and referenced Markdown files when updating. Check the bundled Hermes copy of humanizer after upgrades.

| Skill | Source revision |
| --- | --- |
| humanizer 5.0.0 | [blader/humanizer](https://github.com/blader/humanizer/tree/a7d8ee075f06e624024beac0d4485b179a5e16ab) |
| stop-slop | [hardikpandya/stop-slop](https://github.com/hardikpandya/stop-slop/tree/8da1f030185bdfe8471220585162991eaeb970e9) |
| use-conversational-language and explain-in-simple-language | [eai-org/agent-toolkit](https://github.com/eai-org/agent-toolkit/tree/44a76bd623cf59fd6fd09cba70467e746a104841/skills) |

## Rendering contract

The local React frontend renders ordinary Markdown plus fenced bun JSON, protocol v1 with 36 types at this revision. The model supplies data. Never execute model HTML, JavaScript or JSX. Keep the local WebEngine restrictions, external link handling, schema validation and readable fallback for invalid blocks. Keep simple replies lightweight. Preserve formatted math, highlighted code, interactive quizzes and diagrams.

Start at [capabilities.txt](miso/capabilities.txt), [protocol.mjs](reader/src/protocol.mjs), [knowledge.mjs](reader/src/knowledge.mjs) and the render registry. The worker uses the first line of capabilities.txt as the revision marker. New replies default to Markdown, with only quiz, chart, diagram and illustration in the authoring instructions. All older types remain supported. Test prompt changes in a fresh conversation or deliberately version the first line. Update validation, component, prompt and representative positive and negative tests together. The build regenerates [protocol-v1.json](reader/protocol-v1.json). Semantic checks still live in code.

Knowledge.jsx, Illustration.jsx, Network.jsx, Heatmap.jsx, chart.jsx and diagram.jsx implement specialized views. Check narrow widths, light and dark mode, keyboard interaction and partial streams. Avoid remounting the whole answer on every token. Factual accuracy and visual overlap still require human checks.

## Build and verify

Run from the repository root. The reader and QML generator use the bundled default-avatar.jpg unless you supply an ignored miso/Bun.jpeg. The build uses Node, npm, esbuild and system Python with PySide6 QtWebChannel. Runtime needs Plasma 6, QtWebEngine, QtWebChannel, Kirigami, Python dbus/GLib and Pillow, the Hermes environment, wl-clipboard, Spectacle, and audio utilities plus Handy for voice.

```bash
set -e
(
  cd reader
  npm ci
  # Only if the Playwright headless shell is missing
  # npx playwright-core install chromium --only-shell
  npm run build
  npm test
)
for check in reader/tests/*_check.py; do PYTHONPATH="$PWD/miso" python3 "$check"; done
git diff --check
git status -sb
```

The browser harness uses a test WebChannel and uses Playwright’s matching Chromium shell. Set BUN_TEST_CHROMIUM to an absolute executable path to override it. Check tests/shots.mjs if discovery fails. Run individual scripts from reader, for example `node tests/stability.mjs`. Python tests cover media, quick inputs and voice with fixtures. They do not record the real microphone.

For the optional gateway replay, set `HERMES_PYTHON` to the Python interpreter in your installed Hermes environment. The test exercises the real Hermes chat view and image staging with a temporary profile and an in-memory transport. It makes no model or gateway requests.

```bash
PYTHONPATH="$HOME/.hermes/hermes-agent" "$HERMES_PYTHON" reader/tests/hermes_replay.py
```

The clean checkout passed all 13 reader scripts and eight Python checks. A nested KDE session exercised KRunner with the real bridge and a synthetic worker. The installed Overview panel, bridge and research skill differ from this checkout. Regenerate both QML targets and review the differences before deploying. Recheck physical shortcuts, native focus, provider timing and microphone release separately.

## Host layout and safe updates

| Host path relative to home | Purpose |
| --- | --- |
| .local/share/krunner-miso/ | Installed Python, prompt, QML sources, Bun.jpeg, saved Overview.original, imports and dist. Extra legacy files may be present. |
| .config/systemd/user/krunner-miso.service | User D-Bus service running /usr/bin/python3 with the installed bridge.py, UMask 0077, restart on failure. |
| .config/systemd/user/plasma-krunner.service.d/50-miso.conf | Sets QML_IMPORT_PATH to %h/.local/share/krunner-miso/imports for KRunner. |
| .local/share/kwin/effects/desktopoverview/contents/ui/ | Separate live copy of Overview.qml, MisoResults.qml and panel files. Preserve main.qml and unrelated effect assets. |
| .local/share/kwin/scripts/krunnertop/ | Installed KWin package. Preserve the user's shortcut and other KWin settings. |
| .hermes/profiles/daily/ | Private settings, skills, chat state, media and logs. Never commit or publish. |

Check the existing installation and take a private backup of the affected files before deployment. Do not restart while a turn is busy. Inspect only the busy flag, never dump the session in a public log.

```bash
live="$HOME/.local/share/krunner-miso"
systemctl --user is-active krunner-miso.service plasma-krunner.service
systemctl --user cat krunner-miso.service plasma-krunner.service
python3 -c 'import json,pathlib; print("busy", json.loads((pathlib.Path.home()/".hermes/profiles/daily/miso-session.json").read_text()).get("busy"))'
```

- **Backend only.** Compare and copy just the changed Python files and prompt to the live directory, preserving private permissions. Example for the worker is `install -m 600 miso/worker.py "$live/worker.py"`. Restart with `systemctl --user restart krunner-miso.service`. Do not restart shared Hermes for a UI change. The profile skill is a separate copy.
- **Frontend only.** Build reader/dist, then copy its contents including fonts, parts, CSS, qwebchannel.js and mascot into the live dist directory. Copy hashed chunks before entry files. Do not delete old chunks while an older view can request them. Restart plasma-krunner.service after saving any unsent draft. Verify actual Alt+Space and Alt+Enter. Old unused hashed chunks exist in the current live deployment.
- **Milou and Overview.** Use a scratch directory as shown below. The generator assumes the Milou directory already exists. Preserve the host's original template. If Overview.original is missing the generator copies the current Overview.qml, which may already be patched. Avoid double patching. The shadow module needs the system qmldir with the resource prefer line removed and symlinks to the matching system plugin and delegate.
- **KWin.** Installing the script is separate from updating the effect. Compare the two package directories, then reload the specific script or effect in KDE settings after a nested-session test. Avoid restarting the compositor in a live Wayland session.

### Generate and compare without installing

```bash
set -e
live="$HOME/.local/share/krunner-miso"
ui="$HOME/.local/share/kwin/effects/desktopoverview/contents/ui"
stage=$(mktemp -d)
echo "$stage"
module=imports/org/kde/milou
system=/usr/lib64/qt6/qml/org/kde/milou
mkdir -p "$stage/$module"
cp miso/{build.py,MisoPanel.qml,Inline.qml,default-avatar.jpg} "$stage/"
if test -f miso/Bun.jpeg; then cp miso/Bun.jpeg "$stage/"; fi
cp "$live/Overview.original" "$stage/"
sed '/^prefer /d' "$system/qmldir" > "$stage/$module/qmldir"
for f in libmilou.so ResultDelegate.qml; do ln -s "$system/$f" "$stage/$module/$f"; done
python3 "$stage/build.py"
diff -qr "$live/$module" "$stage/$module" || true
diff -u "$ui/panel/MisoPanel.qml" "$stage/overview/panel/MisoPanel.qml" || true
```

Deploy reviewed generated files to their respective destinations only. Update the live source copies too. Keep the directory depth intact because Inline.qml resolves the local page relative to the generated panel. If a regression appears, restore the affected source and generated files from the same backup and restart only the affected user service. To isolate a broken KRunner import, temporarily disable the 50-miso.conf drop-in, run `systemctl --user daemon-reload` and restart plasma-krunner.service. Restore the drop-in and repeat after fixing the import.

## Troubleshooting and next work

- Missing row or broken popup after a Plasma update? Compare the system Milou template and qmldir, check the service drop-in and look for QML errors in `journalctl --user -u plasma-krunner.service -b -n 80`. A blank web view also warrants checking the build output and relative URL.
- Interrupted chat? The bridge saves the first streamed text and updates the saved copy on new text at most once every two seconds until completion. A restart can lose the latest unsaved text. Check completed Hermes actions before retrying. If the session JSON cannot be decoded or its turn structure is invalid, the bridge preserves the original alongside it as `miso-session.<id>.bak`. Treat these backups as private chat history.
- Stopping a turn sends an interrupt to that turn’s worker. If it still hasn’t exited five seconds later, Bun disconnects the worker and preserves the visible text. Check Hermes for outstanding actions before submitting again.
- Stalled answer? Check `journalctl --user -u krunner-miso.service -b -n 80`, daily gateway readiness, worker exit, BrowserOS availability and provider timing. Logs can contain user content. Redact before sharing. Distinguish capture time, gateway admission, first visible text and completion. Investigate repeated vision calls before changing models.
- Unexpected session or old reply? Check the bridge's sid, rotate decision and reported model context locally. Inspect the WebChannel session counter and expired callbacks. Avoid logging actual questions or answers.
- Next verification priorities are the Overview panel difference, real Copilot release on this keyboard, cold and warm starts and real shortcut regression tests after KDE upgrades. Use a synthetic screen and separate history for provider tests. The sibling work directory on the original host contains local test harnesses under toptest, quick and imagefast. Review paths and side effects before reuse. These are private scratch files outside Git.
- Keep credentials, personal fixtures, logs, raw screenshots, the downloaded mascot, generated bundles, installed KDE files and Hermes history out of Git. Commit the lockfile and regenerated protocol schema when relevant. Verify the pushed SHA with `git ls-remote origin refs/heads/main`.
