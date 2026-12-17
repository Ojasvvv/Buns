# Bun inside KRunner

[Watch the 1:58 desktop walkthrough](https://github.com/Ojasvvv/Buns/raw/refs/heads/main/docs/Bun.mp4) · [English captions](docs/Bun.en.srt)

Debug a failing test across Konsole and KWrite, trace a fix, take a quiz and look up documentation and images. The recording uses a sample project and shortens response waits.

See [the engineering handoff](HANDOFF.md) for the runtime map, host setup, deployment, testing, troubleshooting and open issues.

Press Alt+Space, type a question and press Alt+Enter to ask Bun. Enter preserves ordinary result selection. If there is no usable native result, the existing Bun fallback applies. Follow up in the same popup. Use Shift+Enter for a newline, the arrows to browse responses and Esc to return to search. Type `??` to resume. In the chat composer, send `/new` to clear the current Bun history and start fresh once the reply finishes. The plus button asks for confirmation. Copy answer stays above the reply as you scroll. F11 resizes the popup in place. No separate reader command or application is required.

## Changes

The Milou search row stays native. Its conversation panel preloads a hidden Qt WebEngineView asynchronously in KRunner, with an off-the-record profile, blocked remote content and the locally installed React bundle. QML controls window size, focus, clipboard, escape and authenticated D-Bus requests. A WebChannel adapter connects the existing React controls to that interface. The former standalone launch path was removed. Overview forwards Bun submissions to KRunner and dismisses the effect. This keeps WebEngine out of the compositor.

Every answer uses the same incremental Markdown and typed block pipeline. The 36 current types include knowledge and passage. Bun has no simulation engine, playable examples, or automatic algorithm demos. Historical examples become inert text with any available title, values or step notes. The original conversation is preserved. Quizzes, charts, diagram zoom, equation rendering, code controls and attachment inspection remain available.

## Related web images

Image searches run alongside the reply. You can read the answer while “Searching for images…” is visible. Starting another turn ends the previous gallery update. If the search returns no usable images, Bun shows a notice.

The model decides from the conversation whether two or three related images would help and chooses a public topic. You can ask naturally or follow up without repeating the topic. Select a thumbnail to zoom or its caption to open the source image or Commons file page. Add “without images” or “offline” to skip the image lookup.

When the model requests images, Bun uses Alibaba Token Plan’s built-in web_search_image through the interactive daily research skill. It downloads public HTTPS images from third-party hosts, validates them, and caches local copies with chat media. Wikimedia remains a fallback. Public factual lookups try Alibaba web_search first, then BrowserOS and Hermes if needed. Each native lookup uses an additional Responses API request and consumes plan credits. The main Hermes conversation keeps its existing transport. The gallery stays separate from the model’s inputs and copied answer. The model is asked to skip greetings and casual chat. Attachments, selected text, screenshots and pending clarifications skip this lookup. Privacy and opt-out checks are heuristic. A weak match or network failure can leave fewer images or none.

## Illustrated answers

The interface follows the KDE light or dark preference. Use the sun or moon in the header for a temporary override. Dark mode uses warm charcoal, ivory text and copper accents. Headings use Noto Serif. The two main foregrounds measure 15.02 to 1 and 8.73 to 1 against the dark paper.

- Select a numbered point or its name in an illustration to see the explanation. Hover isolates a layer. The plus and minus controls zoom inside KRunner. Only fully parsed, validated parts can appear in a partial drawing. The final answer replaces the preview.
- The illustration layout places notes beside the figure when space permits. Previous and next controls change selection without playback. Narrow panes stack the same elements. Sent messages align to the right. Expand diagram and data controls for the underlying records.
- A relationship map lays out linked entities automatically. Click or focus a node and press Enter to examine it. Larger maps scroll.
- A flow chart uses ribbon width for quantities. Use the selector to read an exact value. A heatmap shows a matrix with individual keyboard-accessible values. Standard charts expose a value selector and keep a data table.
- Streaming can omit whitespace between chunks. The display recovers certain joined Markdown headings, steps and block boundaries. Bun keeps public text across tool calls and preserves partial output on Stop or disconnect. Copy answer includes the whole displayed turn in its original markup. Ambiguous missing whitespace can remain until the final answer arrives.

The model supplies a schematic in a bounded grammar of points, paths, shapes and notes. The viewport fits the marks with margins. The renderer validates the structure, accepted tones, numeric limits and reference graph. It cannot verify the accuracy of an illustration, infer correct physical alignment, or certify a scale. The same limitation applies to numerical data. Only explicit numerical edges can become flows. Cycles are rejected. Heatmap dimensions must match the axis labels. Models can still produce unsupported output.

## Authoring and validation

The worker sends the presentation guidance in miso/capabilities.txt once per conversation revision. New answers use Markdown for ordinary prose, pipe tables, timelines, comparisons, lists, code and math. The model can request interactive quizzes, charts, diagrams and annotated illustrations through fenced bun JSON. The reader continues to validate and render all 36 existing types so older conversations still work. It never executes model code.

### Existing knowledge blocks

A knowledge block describes entities and optional relationships and events. IDs identify things independently of names. Parent links form a forest. Other links may repeat, cross the tree or form cycles. Properties are scalar observations. Events appear in the order supplied so dates can include approximate periods. A relative coordinate pair positions an entity on a 0 to 100 grid. Paths use an optional ordered list of bends. The map draws the geometry and the relationship inspector shows direction, labels and notes. Diagrams, charts and equations can sit next to this block in the same answer.

```bun
{"v":1,"type":"knowledge","title":"An island archive","basis":"illustrative","assumptions":"Fictional places. Distances are schematic.","entities":[{"id":"a","label":"Harbour","at":[15,25],"props":{"Records":12}},{"id":"b","label":"Library","at":[85,75],"props":{"Records":36}}],"edges":[{"from":"a","to":"b","label":"sent documents to","via":[[60,25]]}],"events":[{"when":"Spring","label":"Collection transferred","ids":["a","b"]}]}
```

The structure determines the first view. Positioned marks take priority, then links, chronology and finally the index. The index, relationship inspector, event list and comparison table share the same data. A selection changes focus only. This separation draws on [Vega signals](https://vega.github.io/vega/docs/signals/) for keeping interaction distinct from data and [D3 hierarchy](https://d3js.org/d3-hierarchy/tree) for representing parentage independently of layout. The implementation uses React and local SVG.

The schemas in reader/src/knowledge.mjs and reader/src/protocol.mjs bound input sizes, numeric values and shapes. Additional checks reject invalid links, parent cycles, invalid event membership, missing path endpoints and inconsistent chart series. The generated JSON Schema describes the structural part. Semantic checks run in valid(). The declared basis and assumptions describe the model’s interpretation. They do not certify factual accuracy. Ambiguous labels, overlapping positions and invalid reasoning still require review.

For extensions, define a strict schema and cross-field checks, add the component to the render registry and include a representative test in tests/suite.mjs. For another knowledge view, derive availability in indexKnowledge and register a component in Knowledge.jsx consuming model, selected and choose. Keep input declarative and layout local. Add tests for missing references, narrow screens and keyboard access. Rebuild to regenerate protocol-v1.json.

## Verification

Run npm run build and npm test from reader. The tests cover schema rejection, historical examples, stream replay, desktop and narrow layouts, theme switching, structured reading and browsing linked data. Complete fenced blocks are cached while an answer arrives. One redundant closing brace after a complete object is ignored for rendering if the object validates. A closed fence with up to three missing final JSON container delimiters is revalidated after closing those containers. For math, prefer numbered Markdown steps with LaTeX. The decoder also accepts standalone Bun math objects, normalizes common command escapes in tex values and repairs missing tex separators before validation. For illustrations the decoder also handles grouped paths and bounded array closure mistakes before strict validation. Rejected blocks expose complete explanations, labels and descriptions where possible and keep their raw content in a disclosure. Truncated strings are never filled in.

An isolated KDE session used Alt+Space and Alt+Enter with the real Bun gateway and a separate test conversation. A merge sort question produced a worked explanation and typeset math inside KRunner. Browser layout checks use a test WebChannel transport.

Push-to-talk uses Handy for transcription. The voice regression test uses synthetic audio and a mocked Handy process. Live image selection, SVG export and every widget interaction have not been individually retested through the new popup. The renderer does not guarantee a correct model answer or repair arbitrary malformed blocks. The compact view now uses Qt WebEngine while chatting, so first use has some startup cost. WebEngine can create helper processes without a separate desktop window. The chat stays hidden during normal KRunner searches.

This update supersedes the previous standalone reader instructions. This repository contains the integrated files and synthetic regression fixtures for this existing Fedora installation. To rebuild the frontend from the reader directory, supply your existing mascot at ../miso/Bun.jpeg, install dependencies using npm ci and run npm run build. Tests require the cached Chromium headless shell. The generator in miso/build.py uses the host Milou files and the existing Overview.original. User credentials and personal history are excluded.

## Clipboard and window behavior

On Fedora KDE Wayland, paste a copied image into the KRunner search field with Ctrl+V. Use Ctrl+Shift+V or the paste icon on the Ask Bun row to explicitly choose an image when both image and text are available. The local bridge uses wl-paste only on request. A preview and any existing question open in the composer for review. Enter submits. Ordinary text paste stays with KRunner. PNG, JPEG and WebP use the existing 8 MiB per-image limit and still-image validation.

The popup keeps the same height during streaming, with internal scrolling and F11 for the larger layout. KDE supplies the theme once on opening. Follow-ups, stops and new chats keep the active theme while the panel stays open.

## Image processing

Bun validates and resizes images locally for storage and previews. On send, it attaches the image bytes to the Hermes turn using the selected profile’s image cache and prompt.submit. Hermes routes the images through its configured provider. The provider receives image content. No local vision service is required. Temporary staging files are removed after admission. The original Bun attachments remain available in chat history.

For Bun’s vision-capable Qwen 3.8 Flash deployment, configure direct image input once so Hermes can answer in one model call.

```sh
hermes --profile daily config set model.supports_vision true --force
hermes --profile daily config set agent.image_input_mode native --force
```

If switching to a text-only model, set `model.supports_vision` to `false` and `agent.image_input_mode` to `auto` to restore auxiliary vision routing.
