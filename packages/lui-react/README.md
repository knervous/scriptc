# @scriptw/lui-react

React and [LUI](../lui/README.md) side by side, in the browser: a React app that hosts a LUI program in one of its elements, and a LUI program that hosts a React subtree in one of its own. Each side keeps its own tree; neither reconciles the other's nodes.

React and `react-dom` (19.2 or later) and `@scriptw/lui` are peer dependencies. The package is TypeScript sources with no JSX of its own, for a bundler that reads TypeScript (esbuild, Vite and the like); it is not built to JavaScript yet.

It is not on npm yet: use it from this repository (it is not a workspace package; its tests resolve LUI and React by path, below).

## React hosting LUI

`LuiHost` owns an empty `<div>`; the LUI program owns everything inside it. React never reconciles the children; LUI never touches the container's attributes.

```tsx
import { LuiHost, luiWidget } from "@scriptw/lui-react";

const inventory = luiWidget(inventorySpec, (props) => ({ kind: "props", props }));

<LuiHost mount={inventory} props={{ characterId, onInspect }} />
```

- `luiWidget(spec, toMsg)` makes a widget: `spec(props)` builds the program from the first inputs, and `toMsg(props)` turns each later change of inputs into one of its messages. `settle(model)` is a next model with no effects, for writing the spec's `init` and `update`.
- The widget mounts after React commits (a layout effect) and is disposed by the cleanup that matches it, so React Strict Mode's mount, unmount, mount leaves exactly one live widget.
- Changed inputs reach the program as one message, in a layout effect, and the widget is drawn at once: a parent's layout effect in the same commit already reaches a widget holding the new inputs. A new props object never remounts it; a change of `mount` or of the component's `key` does.
- Callbacks in the inputs stay current: an output event uses the latest one, including one fired from a parent's layout effect right after an update.
- An update inside the LUI program never re-renders React.

## LUI hosting React

`reactIsland(render, key?, className?)` is a LUI child whose element is LUI's and whose children are a React root's.

```ts
view: (m) => h("section", null, reactIsland(() => <Inspector entity={m.entity} />, "inspector"))
```

- The root is created once the element is in the document, re-rendered on every patch of the element (synchronously, with `flushSync`, so the page is whole when LUI's flush returns), and unmounted (in a microtask) when the element leaves. An island inside a LUI widget that React itself hosts is patched from within React's commit, where React defers that flush and warns: avoid the nesting.
- Re-rendered on every patch means an island whose inputs did not change still costs a React render each time its LUI parent redraws. The LUI sandbox benchmark (`benchmarks/lui-sandbox`, the `lui-idle-island` lane) measures that cost. An island patched before its element reaches the document mounts with its newest render; one removed before then never makes a root.
- Every island is a React root: use it for a large self-contained surface (an editor, an inspector), not per list row.
- React context does not cross into an island; give it its providers.
- `liveIslands()` counts the React roots islands hold, for tests and leak checks.

## Scope

- The adapters run over LUI as JavaScript, with its default DOM module (the page's own nodes). React is JavaScript, so neither direction applies to a LUI program compiled to WasmGC, or to LUI's `dom-stream` module, whose elements are not page nodes.
- Not a compatibility layer: LUI nodes are not React nodes, and a React component does not become a LUI program because LUI hosts it.

## Tests

In the source repository:

```console
$ npx vitest run packages/lui-react
```

`test/scenarios.tsx` is bundled with the adapters, LUI's sources and React, and each scenario runs in a fresh page of headless Chromium (Playwright as the environment provides it). React is taken from this package's `node_modules` when installed there, else from the LUI sandbox benchmark's (`npm install --prefix benchmarks/lui-sandbox`); with neither, the suite is skipped and its name says why. The tests cover Strict Mode, input and output flow, remounting, layout-effect freshness, and an island's mount, patch and removal, including before its element is in the document. They do not cover arbitrary React libraries.

## License

Apache-2.0 (`LICENSE`).
