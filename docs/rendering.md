# Bun reader and media reference

[Back to Bun](../README.md) · [Build and verification](../HANDOFF.md#build-and-verify)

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

A complete, validated v1 table, equation or derivation on a line of its own outside code and display math can render without a fence. An unfinished Bun fence can render at the end of the reply if its contents already form a valid block. Explicit JSON examples remain code. Use a longer outer fence to quote a Bun block literally. Copy file preserves the source inside the fence and Copy answer preserves the original message, including its markup.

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
