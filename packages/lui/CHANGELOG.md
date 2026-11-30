# Changelog

## 0.2.0 (2026-11-30)

### Behaviour changes

- **An element whose children are `null`, `undefined` or a boolean has no children.** Before, `h(tag, attrs, null)` (and JSX `<span />`) made a hole: an empty text node, as a null child among siblings makes. With no siblings to keep apart, the hole served nothing, and HTML cannot express an empty text node, so such an element could not be part of a template. A null or boolean child inside a list still keeps its place as a hole, as before. What changes is `childNodes` (0 instead of one empty text node); `textContent` and patching results are unchanged.
- **A repeated key no longer leaves an orphaned node.** Two old children with the same key left the first one in the DOM for good. Every old child not taken over now leaves.
- **A lazy key repeated in one view gets a subtree of its own.** `lazy` used to hand the same subtree to both places, which broke the DOM binding.

### Added

- Examples (`examples/`): a counter, a todo list (keyed list, controlled input, commands, router) and a stopwatch (subscriptions that follow the model, `delay`, `lazy`), each built as JavaScript, as WasmGC per call and over the DOM stream (`examples/build.mjs`, `examples/serve.mjs`), and driven in all three builds by `test/examples.test.ts`.
- Documentation: a guide to every part of a program (`docs/guide.md`) and an API reference (`docs/api.md`).
- The published package carries declarations (`dist/types`): its `types` conditions name them, so a project type-checks against them under its own options rather than against LUI's sources. The `wasmgc` condition still gives the compiler the sources.
- `program(spec, root)` with a missing root (`document.getElementById(…)!` for an id the page lacks) throws a `TypeError` naming the program, instead of failing later inside the first patch.
- Templates: a repeated subtree is made as a clone of a template the page parsed once (`templates.ts`). The DOM is the same as without templates, outerHTML included. `setTemplates(on)` turns them off; `templateCounts` counts what they did.
- `#dom` gains `clearChildren`, `cleared`, `appendText`, `makeTemplate`, `cloneTemplate` and `templateMatches`.

### Fixed

- **An embedded program whose host element its parent removes stops cleanly over the DOM stream.** Under `dom-stream`, the removal released the host's subtree from the bridge, and the embedded program's dispose then removed children by handles the page no longer had ("dom-stream: no node N"). A program whose root a removal let go now runs only its hooks (`#dom` gains `isReleased`). The default DOM module was not affected.

### Performance

- A minimal-move keyed diff (longest increasing subsequence): swapping two rows moves two rows.
- A list whose children all leave clears with one `textContent` write.
- The namespace of a new element is known in compiled code; the per-call DOM module asks the page no `instanceof` per element.
- `lazy` memory looks keys up by position, and falls back to a map once per render.
- On the DOM stream, bubbling events are delegated at the document.
