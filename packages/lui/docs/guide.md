# A guide to LUI

LUI is a UI library in the Elm style. A program is a model, a message type, a pure `update`, and a `view` that returns virtual nodes. A keyed patcher brings the DOM in line with each new view. The same TypeScript runs as JavaScript through any bundler, and compiles to WasmGC with scriptw.

- [Getting started](#getting-started)
- [How a program runs](#how-a-program-runs)
- [Views](#views)
- [Commands](#commands)
- [Subscriptions](#subscriptions)
- [Lists, forms and focus](#lists-forms-and-focus)
- [Composing programs](#composing-programs)
- [Routing](#routing)
- [Testing](#testing)
- [Performance](#performance)
- [Writing for a WasmGC build](#writing-for-a-wasmgc-build)
- [The DOM stream](#the-dom-stream)
- [Next to React](#next-to-react)

The [API reference](api.md) lists every export, and [the examples](../examples/README.md) are small whole programs, each tested as JavaScript and compiled.

## Getting started

```console
$ npm install @scriptw/lui
```

A program needs a model type, a message type, `update` and `view`:

```ts
import { h, only, program, type Next, type VElement } from "@scriptw/lui";

type Model = { count: number };
type Msg = { kind: "inc" } | { kind: "dec" };

const update = (msg: Msg, m: Model): Next<Model, Msg> =>
  only({ count: msg.kind === "inc" ? m.count + 1 : m.count - 1 });

const view = (m: Model, send: (msg: Msg) => void): VElement =>
  h("div", null, [
    h("button", { onClick: () => send({ kind: "dec" }) }, "−"),
    h("span", null, String(m.count)),
    h("button", { onClick: () => send({ kind: "inc" }) }, "+"),
  ]);

program<Model, Msg>({ init: only({ count: 0 }), update, view }, document.getElementById("app")!);
```

**As JavaScript:** bundle it with any bundler, such as esbuild, Vite or Rollup. The package's default export condition is plain JavaScript, with declarations for type checking.

**As WasmGC:** compile the same file with scriptw and load it with the host from the scriptw package:

```console
$ npx scriptw build main.ts --browser -o public/app.wasm
```

```js
import { loadWasmGc } from "scriptw/host";

const app = await loadWasmGc("/app.wasm");
await app.main();
```

The compiler reads LUI's TypeScript sources through the package's `wasmgc` export condition, so the program and the library compile together.

## How a program runs

1. `program(spec, root)` takes the initial model (`spec.init`), draws `spec.view(model, send)` once, and appends it to `root`. It then starts the subscriptions and runs the initial commands.
2. `send(msg)` calls `spec.update(msg, model)`. When the returned model is a different object, the program is marked dirty. Messages sent while one is being handled wait their turn, in order.
3. A dirty program draws its view and patches the DOM once, in a microtask, however many messages arrived in the task. A DOM event LUI handles flushes every dirty program before the handler returns, so the DOM is current when the browser next looks at it.
4. After each update, the subscriptions are diffed by key: new keys start, missing keys stop, and kept keys keep running with their original closure. A parameter a subscription depends on belongs in its key.
5. `dispose()` stops subscriptions and command scopes and removes the program's DOM. Elements with `onRemove` hear about it.

Updates are pure. Effects are commands: `(send, scope) => void`, run after the update and before the patch. `afterCommit(cmd)` waits for the patch, for focus or measuring.

## Views

A view returns one element. Children are a node, a string or number (text), `null`, `undefined` or a boolean (a placeholder that keeps sibling positions), or a list of these.

- **Keys.** Give each element in a list a key (`h("li", attrs, children, row.id)`, or `key={row.id}` in JSX). The patcher patches the unchanged ends of a keyed list in place and matches the middle by key. An element keeps its identity while its key and tag do. A numeric key is the cheap case. Keep keyed and unkeyed children apart: a keyed list gets an element of its own.
- **Handlers.** Each element has one listener per event type, and it reads the element's current vnode. A new closure every render costs nothing.
- **Attributes.** `Attrs` is one record for every tag. An attribute it does not name goes in `attrs: [{ name, value }]`, for example `{ name: "aria-live", value: "polite" }`.
- **`lazy(key, arg, view, memory)`** skips rebuilding a subtree while `arg` is the same object as last time. `memory.swap()` after each view keeps the memory current. Make `arg` a new object exactly when the subtree should change: the clock example keeps its laps in a `{ list }` record that is replaced only when a lap is added.
- **Element hooks.** `ref` sees the element as soon as it exists. `onMount` sees it once it is in the document, for focus and measuring. `onPatch` and `onRemove` follow it after that.
- **Form fields** are controlled: after an event, a field is put back to its vnode's `value` or `checked` if the event moved it.

## Commands

`update` returns `withCmds(model, cmds)` when it wants effects. A command gets the program's `send` and a scope:

```ts
const save = (items: Item[]): Cmd<Msg> => () => localStorage.setItem("items", JSON.stringify(items));

const fetchUser = (id: number): Cmd<Msg> => (send, scope) => {
  const ctrl = new AbortController();
  scope.onDispose(() => ctrl.abort());
  fetch(`/users/${id}`, { signal: ctrl.signal })
    .then((r) => r.json())
    .then((user) => send({ kind: "user", user }), () => send({ kind: "failed", id }));
};
```

- **After the patch:** `afterCommit(cmd)` runs once the DOM the update asked for is there, for example focusing a field that has just appeared.
- **Later:** `delay<Msg>(ms, msg)` sends a message after a while. When a newer delay supersedes an older one (a notice replaced before it expires), put a serial from the model in the message and ignore stale ones in `update`.
- **Cleaning up:** `scope.onDispose(stop)` ties a timer, request or listener to the program's life. `scope.forget` drops a stop whose work is over.

## Subscriptions

`subscriptions(model)` returns what the program listens to right now. Because the list is diffed by key, a subscription can follow the model:

```ts
const subscriptions = (m: Model): readonly Sub<Msg>[] => [
  ...(m.running ? [every<Msg>(50, (now) => ({ kind: "tick", now }))] : []),
  keyDown<Msg>("Escape", { kind: "reset" }),
];
```

The timer runs only while `running` is true. Writing your own is a key and a start function that returns its stop:

```ts
const resize = (toMsg: (w: number) => Msg): Sub<Msg> => ({
  key: "resize",
  start: (send) => {
    const on = () => send(toMsg(innerWidth));
    addEventListener("resize", on);
    return () => removeEventListener("resize", on);
  },
});
```

A kept key keeps its original closure, so put any parameter that matters into the key (`interval:${ms}`).

## Lists, forms and focus

- **Lists:** key every row by its id, and keep the list in an element of its own.
- **Inputs:** an input is controlled by the model. Keep its text in the model, set `value`, and update it from `onInput`:

  ```ts
  h("input", { value: m.draft, onInput: (e) => send({ kind: "draft", text: (e.target as HTMLInputElement).value }) }, null)
  ```

- **Forms:** handle `onSubmit` and call `event.preventDefault()`. Enter in a field then submits as the browser intends.
- **Focus** after a change that adds or removes elements is an `afterCommit` command, or an `onMount` hook on the element that should have it.

The [todo example](../examples/todo/main.ts) does all four.

## Composing programs

Most composition is functions: a view calls `rowView(row, send)` and passes `send` down. Messages that belong to a part of the page are arms of the program's message union.

When a part needs a life of its own (its own model, subscriptions and commands, mounted and unmounted with an element), host it as an embedded program:

```ts
const chart = new Embedded<ChartModel, ChartMsg>(() => chartSpec);

// In the parent's view: the host element starts it when it mounts, and sends `props` on every patch.
h("section", chart.host({ kind: "data", points: m.points }), null);
```

`attach(element, props)` starts one in any element. A program can also adopt an element it was given, drawing with `contents(children)` into it.

## Routing

The router covers what a page needs from the URL's path:

- `currentPath()` reads it, and `navigate(path)` changes it.
- `onPath<Msg>(path => msg)` is a subscription to every change, back and forward included.
- `linkClick(path)` is an `onClick` that keeps a plain click within the page and leaves a modified click to the browser.

```ts
h("a", { href: "/done", onClick: linkClick("/done") }, "Done")
```

## Testing

- **Without a browser:** `update` is a pure function, so most of a program is tested by calling it. `renderToString(view(model, send))` checks a view as HTML.
- **In a page:** `program()` takes a `Scheduler` as its third argument for stepping by hand, and `flushSync()` runs every pending patch at once.
- **Built and compiled:** `test/examples.test.ts` runs each example as JavaScript and compiled, driving the page with Playwright.

## Performance

- **The patcher** is keyed with a minimal-move diff (longest increasing subsequence), so swapping two rows moves two rows. A list whose children all leave clears with one write.
- **Templates:** a repeated subtree of one shape is cloned from a template the page parsed once (`setTemplates`).
- **`lazy`** skips whole subtrees whose argument did not change.
- **One flush per task:** however many messages arrive in a task, the view and patch run once.

[`benchmarks/lui-sandbox`](../../../benchmarks/lui-sandbox) compares LUI with React on three workloads, as JavaScript and compiled, and [`benchmarks/frameworks`](../../../benchmarks/frameworks) runs the table benchmark on LUI, Solid and Svelte.

## Writing for a WasmGC build

LUI is written so that a WasmGC compiler can type it. Programs that follow the same habits compile well:

- Keep models and messages as closed records and unions of records. Name the message type where TypeScript would otherwise infer one arm (`delay<Msg>(…)`, `every<Msg>(…)`, `onPath<Msg>(…)`).
- Write views as function calls (`{rowView(row)}`), not components. JSX writes intrinsic elements only, so every literal is one `Attrs` record.
- Keep handler closures small. They are stored on vnodes and called through the element's listener.

JSX works in the JavaScript build only: the compiler does not lower JSX, so a compiled program builds its views with `h`.

## The DOM stream

A WasmGC build can set the `dom-stream` import condition (`scriptw build main.ts --browser --conditions dom-stream`) to use `src/dom-stream.ts`. The page supplies the bridge from `@scriptw/lui/dom-host`.

- **Writes** become commands in the stream. The page replays them at the end of each outermost commit, before `onMount` hooks and after-commit steps run.
- **Reads** of structure (`firstChild`, `nextSibling`, `parentNode`) are answered from the compiled side's copy of the tree.
- **Form state** (`value`, `checked`) is read from the page when it is needed.
- **Removed nodes** leave the bridge's node tables at once, since LUI never inserts a removed node again.

## Next to React

`@scriptw/lui-react` puts LUI and React on one page, either way round:

- `LuiHost` renders a LUI program inside a React tree.
- `reactIsland` renders a React component inside a LUI view.

A page can move one part at a time. See its README.
