# API reference

Everything `@scriptw/lui` exports, grouped by what it is for. Signatures are as the source declares them; `Msg` and `Model` are your program's types. See [the guide](guide.md) for how the pieces fit together.

- [Programs](#programs)
- [Commands](#commands)
- [Subscriptions](#subscriptions)
- [Views](#views)
- [Embedded programs](#embedded-programs)
- [Routing](#routing)
- [Static HTML](#static-html)
- [Resting, refreshing and diagnostics](#resting-refreshing-and-diagnostics)
- [Templates](#templates)
- [Low-level](#low-level)
- [JSX](#jsx)

## Programs

### `program(spec, root, schedule?)`

```ts
function program<Model, Msg>(spec: ProgramSpec<Model, Msg>, root: Element, schedule?: Scheduler): Program<Model, Msg>
```

Mounts a program into `root` and returns it. The program draws its view once, appends it to `root`, then starts its subscriptions and runs `spec.init`'s commands. A `root` of `null` or `undefined` (an id the page lacks) throws a `TypeError` naming the program.

### `ProgramSpec<Model, Msg>`

```ts
interface ProgramSpec<Model, Msg> {
  readonly init: Next<Model, Msg>;
  readonly update: (msg: Msg, model: Model) => Next<Model, Msg>;
  readonly view: (model: Model, send: (msg: Msg) => void) => VElement;
  readonly subscriptions?: (model: Model) => readonly Sub<Msg>[];
  readonly name?: string;
}
```

- **`init`**: the first model and the commands to run once the program is mounted.
- **`update`**: pure. It returns the next model and any commands. Returning the same model object means nothing changed: no view, no patch.
- **`view`**: one element for the model. `send` is the program's own.
- **`subscriptions`**: what the model listens to. The list is diffed by key after every update (see [Subscriptions](#subscriptions)).
- **`name`**: what diagnostics and view errors call the program.

### `Program<Model, Msg>`

What `program()` returns.

| Member | |
|---|---|
| `send(msg: Msg): void` | Runs `update`. Messages sent while one is handled wait their turn, in order. The view and patch run once per task, in a microtask. |
| `flush(): void` | Runs the pending view and patch now. |
| `refresh(): void` | Schedules a view and patch from the current model, for state a view reads from outside its model. |
| `dispose(): void` | Stops the subscriptions and command scopes and removes the program's DOM. Elements with `onRemove` hear about it. |
| `state: Model` | The current model, as a snapshot rather than a subscription (for tests, benchmarks and adapters). |
| `name: string` | The program's name. |
| `isDisposed: boolean` | Whether `dispose()` has run. |

### `Next<Model, Msg>`, `only(model)`, `withCmds(model, cmds)`

```ts
interface Next<Model, Msg> { readonly model: Model; readonly cmds: readonly Cmd<Msg>[] }
function only<Model, Msg>(model: Model): Next<Model, Msg>
function withCmds<Model, Msg>(model: Model, cmds: readonly Cmd<Msg>[]): Next<Model, Msg>
```

What `init` is and what `update` returns: the next model, alone or with the effects to run after it.

### `Scheduler`

```ts
type Scheduler = (run: () => void) => void
```

How a program schedules its pending view and patch: a microtask by default. Pass another to `program()` for tests or benchmarks that step by hand.

### `Mounted`

```ts
interface Mounted { dispose(): void }
```

A started program as whatever started it sees it (`Embedded.attach`).

## Commands

### `Cmd<Msg>`

```ts
type Cmd<Msg> = (send: (msg: Msg) => void, scope: CmdScope) => void
```

An effect, run once after the update that returned it and before the view is patched. A command can send messages later. Through `scope.onDispose` it ties a timer, request or listener to the program's life.

### `afterCommit(cmd)`

```ts
function afterCommit<Msg>(run: Cmd<Msg>): Cmd<Msg>
```

A command that runs once the patch its update asked for is in the DOM: for focus, measuring or scrolling into view. It does not run if the program is disposed first.

### `delay(ms, msg)`

```ts
function delay<Msg>(ms: number, msg: Msg): Cmd<Msg>
```

Sends `msg` after `ms` milliseconds, unless the program is disposed first. When a newer delay should supersede an older one, put a serial or token from the model into `msg` and ignore stale ones in `update`. Name the message type (`delay<Msg>(…)`): inferred from the literal, it would be that one arm's type.

### `CmdScope`

What a command may hold onto past its update.

| Member | |
|---|---|
| `onDispose(stop: () => void): Cleanup` | `stop` runs when the program is disposed. On a program already disposed it runs at once. |
| `forget(cleanup: Cleanup): void` | Drops a stop whose work is over (a timer that fired), so a long-lived program does not collect them. |
| `live: boolean` | Whether the program is still running. |
| `afterCommit(step: CommitStep): void` | The low-level half of `afterCommit()`. |

## Subscriptions

### `Sub<Msg>`

```ts
interface Sub<Msg> {
  readonly key: string;
  readonly start: (send: (msg: Msg) => void) => () => void;
}
```

Something a program listens to, described as data. After every update the program diffs the list `subscriptions(model)` returns, by key:

- A new key starts.
- A missing key stops.
- A kept key keeps running with its original closure, so a parameter it depends on belongs in its key.

A key listed twice warns (`onRuntimeWarning`), and the first one wins.

### `every(ms, toMsg)`

```ts
function every<Msg>(ms: number, toMsg: (now: number) => Msg): Sub<Msg>
```

A message every `ms` milliseconds, with `performance.now()`. Key: `every:<ms>`.

### `keyDown(key, msg)`

```ts
function keyDown<Msg>(code: string, msg: Msg): Sub<Msg>
```

`msg` when a key is pressed anywhere in the page. `code` is compared with `KeyboardEvent.key` (`"Escape"`, `"l"`). Key: `key:<code>`.

### `onRuntimeWarning(handler)`

```ts
function onRuntimeWarning(handler: ((text: string) => void) | null): void
```

Where the runtime's warnings go: a duplicate subscription key, a cleanup that threw. The runtime calls no console itself, since not every host has one. Without a handler, warnings are dropped. A page build might pass `console.warn`.

### `SubRunner<Msg>`

Starts and stops a list of subscriptions as it changes. Programs use one each; it is exported for hosts that run subscriptions outside a program.

## Views

### `h(tag, attrs, children, key?)`

```ts
function h(tag: string, attrs: Attrs | null, children: Children, key?: string | number | null): VElement
```

An element. `children` is a node, a string or number (text), `null`, `undefined` or a boolean (nothing), or a list of these. In a list, a `null` keeps its place, so its siblings keep theirs. An element whose only child is `null` has no children.

`key` makes the element a keyed sibling. Give every element of a list one, and prefer a number (an id), which is the cheap case. Elements keep their identity while their key and tag do.

### `Attrs`, `Attr`

One record type for every tag.

- **Attributes:** `class`, `id`, `style`, `title`, `value`, `checked`, `disabled`, `placeholder`, `type`, `href`, `crossorigin`, `src`, `alt`, `tabIndex`, `role`, `hidden`, `draggable`, `data-id`, `data-slot`, `data-state`, and `aria-label`, `aria-hidden`, `aria-pressed`, `aria-expanded`.
- **Other attributes:** `attrs: [{ name, value }]`, for anything the record does not name.
- **Handlers:** `onClick`, `onDblClick`, `onContextMenu`, the mouse, pointer, key, touch and drag events, `onInput`, `onChange`, `onFocus`, `onBlur`, `onWheel`, `onSubmit`, `onScroll`, `onLoad`, `onError`, and the capture-phase `onClickCapture` and `onKeyDownCapture`. Each element has one listener per event type, and it reads the element's current vnode, so a new closure every render costs nothing.
- **Element hooks:**
  - `ref(element)`: as soon as the element exists, before it is in the document.
  - `onMount(element)`: once, after the commit that created it, with the element in the document (focus, measuring).
  - `onPatch(element)`: after a patch keeps the element for a new vnode.
  - `onRemove(element)`: when it leaves the DOM, by itself or with an ancestor.

Form fields are controlled: after an event, a field that moved is put back to its vnode's `value` or `checked`.

### `lazy(key, arg, view, memory)`, `LazyMemory`

```ts
function lazy<A extends object>(key: number, arg: A, view: (arg: A) => VElement, memory: LazyMemory): VElement
class LazyMemory { swap(): void }
```

`view(arg)`, rebuilt only when `arg` is a different object from last time under `key` (Elm's `Html.Lazy`). The result is keyed by `key`, so give it keyed siblings or an element of its own. Keep one `LazyMemory` per list of lazy subtrees and call `memory.swap()` after each view.

### `portal(children, key?, into?)`

```ts
function portal(children: Children, key?: string | number | null, into?: LElement | null): VElement
```

Children drawn into `<body>`, or into `into`, instead of here (React's `createPortal`): a layer above everything, a sheet, a dropdown over the page. In the tree it is a hidden placeholder, so its siblings diff as usual. A portal keeps the target it was created with, so key it by the target.

### `contents(children)`

```ts
function contents(children: Children): VElement
```

The view of a program that adopts the element it was given (`Embedded`, adoption). It draws its children straight into that element.

### `text(value)`

```ts
function text(value: string): VText
```

A text node, for where a vnode rather than a string is needed.

### Types

| Type | |
|---|---|
| `VElement`, `VText`, `VNode` | Virtual nodes: `VNode = VElement \| VText`. |
| `Leaf` | `VNode \| string \| number \| boolean \| null \| undefined` |
| `Child` | `Leaf \| readonly Leaf[]` |
| `Children` | `Leaf \| readonly Child[]` |

## Embedded programs

### `Embedded<Model, Msg>`

```ts
class Embedded<Model, Msg> {
  constructor(makeSpec: () => ProgramSpec<Model, Msg>, name?: string | null);
  host(props?: Msg | null): Attrs;
  attach(element: LElement, props?: Msg | null): Mounted;
  send(msg: Msg): void;
  readonly state: Model | null;
}
```

A program hosted inside an element of another program's view, or inside any element.

- **`host(props)`**: hooks to spread into the host element's attributes. The embedded program starts when the element mounts and stops when it is removed. `props`, when given, is sent as it starts and on every patch of the host, which is how the parent passes data down.
- **`attach(element, props)`**: starts it in any element. The result's `dispose()` stops it.
- **`send(msg)`**: sends to the newest live mount.
- **`state`**: the newest live mount's model, or `null` while none has started.

`makeSpec` is called per mount, so each mount has its own model.

## Routing

| Function | |
|---|---|
| `currentPath(): string` | The page's path now, without the query or hash. |
| `navigate(path: string, replace = false): void` | Goes to `path` within the page: pushed onto the history, or replacing the current entry. |
| `onPath<Msg>(msg: (path: string) => Msg): Sub<Msg>` | A subscription: `msg(path)` whenever the path may have changed (navigate, back, forward). |
| `linkClick(path: string): (event: MouseEvent) => void` | An `onClick` for a link. A plain left click navigates within the page; a modified or middle click keeps the browser's behaviour. |
| `subscribePath(listener: () => void): () => void` | The same notification outside a program. The result stops it. |

## Static HTML

### `renderToString(vnode)`

```ts
function renderToString(v: VNode): string
```

A view as HTML, for pre-rendering. Attributes come out in the order `create()` applies them. Handlers and hooks are left out, and so are a portal's children, which live in `<body>`.

## Resting, refreshing and diagnostics

| Function | |
|---|---|
| `setResting(on: boolean, within?: LElement \| null)` | Rests the programs drawn inside `within` (all programs when `null`): their subscriptions stop until they wake. For a page or panel that is hidden. |
| `isResting(): boolean` | Whether resting is on. |
| `onRest(listener: (on: boolean) => void): () => void` | Called as resting starts and ends. The result unsubscribes. |
| `refreshAll(): void` | Re-renders every live program from its current model. Rare by design: for state a view reads from outside its model. |
| `onViewError(handler: (error: unknown, program: string) => void)` | Who hears an exception thrown by a view. |
| `livePrograms(): ProgramInfo[]` | Every live program: name, renders, messages handled, running subscriptions, and recent messages while diagnostics are on. |
| `setDiagnostics(on: boolean)` | Keeps each program's recent messages and the source of each element, for debugging. |
| `ProgramInfo` | `{ name, renders, messages, subscriptions, recent }` |

## Templates

A repeated subtree, such as a list of rows of one shape, is made by cloning a template the page parsed once. The DOM is the same as when made node by node, `outerHTML` included.

| | |
|---|---|
| `setTemplates(on: boolean)` | Templates on (the default) or off. Off, every subtree is made node by node. |
| `templateCounts: TemplateCounts` | What templating has done so far: templates built, shapes left untemplated, clones made. |

## Low-level

For hosts and adapters that drive the patcher without a program.

| | |
|---|---|
| `create(v: VNode, parent?: LNode \| null): LNode` | Makes the DOM for `v`, appended to `parent` when given. |
| `patch(old: VNode, next: VNode): void` | Patches `old`, already in the DOM, to look like `next`, which takes over its node. |
| `flushSync(): void` | Every live program's pending patch, now (React's `flushSync`): for a handler that needs the DOM its messages make before it returns. |
| `onAfterEvent(run: () => void): () => void` | Runs `run` after every DOM event LUI handles, until the result is called. |
| `setUrlResolver(next: UrlResolver \| null)`, `UrlResolver` | A host's say over `src` and `href`: `(url) => Promise<string>`, the URL to use, for assets that must be opened first. Call before mounting. |

## JSX

`@scriptw/lui/jsx-runtime` and `@scriptw/lui/jsx-dev-runtime` implement the automatic JSX runtime. Set it up with `"jsxImportSource": "@scriptw/lui"` in tsconfig, or `/** @jsxImportSource @scriptw/lui */` in a file.

- JSX writes intrinsic elements only: `<li key={row.id} class="row" onClick={…}>`.
- Every literal is one `Attrs` record.
- Use `class`, not `className`.

JSX is for JavaScript builds only. The compiler does not lower JSX, so a program compiled with scriptw builds its views with `h`.
