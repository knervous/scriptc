# Changelog

## Unreleased

### Behaviour changes

- **An element whose children are `null`, `undefined` or a boolean has no children.** Before, `h(tag, attrs, null)` (and JSX `<span />`) made a hole: an empty text node, as a null child among siblings makes. With no siblings to keep apart, the hole served nothing, and HTML cannot express an empty text node, so such an element could not be part of a template. A null or boolean child inside a list still keeps its place as a hole, as before. What changes is `childNodes` (0 instead of one empty text node); `textContent` and patching results are unchanged.
- **A repeated key no longer leaves an orphaned node.** Two old children with the same key left the first one in the DOM for good. Every old child not taken over now leaves.
- **A lazy key repeated in one view gets a subtree of its own.** `lazy` used to hand the same subtree to both places, which broke the DOM binding.

### Added

- Templates: a repeated subtree is made as a clone of a template the page parsed once (`templates.ts`). The DOM is the same as without templates, outerHTML included. `setTemplates(on)` turns them off; `templateCounts` counts what they did.
- `#dom` gains `clearChildren`, `cleared`, `appendText`, `makeTemplate`, `cloneTemplate` and `templateMatches`.

### Performance

- A minimal-move keyed diff (longest increasing subsequence): swapping two rows moves two rows.
- A list whose children all leave clears with one `textContent` write.
- The namespace of a new element is known in compiled code; the per-call DOM module asks the page no `instanceof` per element.
- `lazy` memory looks keys up by position, and falls back to a map once per render.
- On the DOM stream, bubbling events are delegated at the document.
