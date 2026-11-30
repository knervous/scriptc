# LUI examples

Three small programs, each written once and run three ways: as JavaScript, compiled to WasmGC with the DOM per call, and compiled with LUI's DOM module on the batched DOM stream. `test/examples.test.ts` drives every example in all three builds in headless Chromium and checks that they end in the same DOM.

| Example | What it shows |
|---|---|
| [`counter`](counter/main.ts) | The whole shape of a program: a model, a message union, a pure `update`, a `view` of `h(...)` calls; a keyed row of buttons; a disabled state |
| [`todo`](todo/main.ts) | A keyed list; a controlled input; commands (`withCmds`): saving to `localStorage`, and `afterCommit` to focus the field once the patch is in; the router (`onPath`, `linkClick`) for the filter |
| [`clock`](clock/main.ts) | Subscriptions that follow the model (`every` only while running, `keyDown` for shortcuts); a `delay` command for a notice that clears itself, with a serial so only the newest one's timer clears it; `lazy` for the laps, which do not change while the time ticks |

## Running one

From the repository root, after `pnpm install` and a compiler build (`pnpm --filter @scriptc/compiler build`):

```console
$ node packages/lui/examples/serve.mjs todo
$ node packages/lui/examples/serve.mjs todo --build wasm
$ node packages/lui/examples/serve.mjs todo --build stream --port 4401
```

Then open http://localhost:4400/. `--build` is `js` (the default), `wasm` or `stream`. Any path that is not a file answers the page, so the todo's `/active` and `/done` survive a reload.

`build.mjs` is the whole build:

- **`js`** bundles `main.ts` and LUI's TypeScript sources with esbuild.
- **`wasm`** compiles `main.ts` with the repository's compiler as a page program (`browser: true`, the native object model). It is what `npx scriptw build main.ts --browser` does in a project of your own. The page loads the compiler's host, instantiates the module and runs its top level.
- **`stream`** compiles the same file with `#dom` pointing at `dom-stream.ts`, which `--conditions dom-stream` selects in a project of your own, and gives the module the DOM host from `@scriptw/lui/dom-host`.

## Writing your own

The examples follow the habits in [the guide](../docs/guide.md#writing-for-a-wasmgc-build):

- Models and messages are closed records and unions of records.
- Views are function calls.
- Handlers are small closures that send a message.
- A message type is named where TypeScript would infer a single arm, as in `delay<Msg>(…)`, `every<Msg>(…)` and `onPath<Msg>(…)`.

Nothing in them is specific to WasmGC: the same file is the JavaScript build.
