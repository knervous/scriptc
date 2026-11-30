# LUI sandbox benchmark

LUI (`packages/lui`) next to React, on three small UI workloads, drawn five ways in JavaScript, and LUI's own lane compiled to WasmGC by this repository's compiler in two builds. Every lane in every build must produce the same DOM, compared as a digest per workload, or the harness and the test fail. The point is a like-for-like comparison: the same stores, the same steps, the same markup.

React is a dev dependency of this benchmark only (pinned: `react` and `react-dom` 19.2.8, `@types/react` 19.2.18, `@types/react-dom` 19.2.7). The React adapters the mixed lanes use are `@scriptw/lui-react` (`packages/lui-react`).

## Workloads

| Workload | What each step does | What it stands for |
|---|---|---|
| `hotbar` | 12 slots on a 100 ms clock: one slot starts a cooldown, and every cooling slot counts down | A small surface whose text changes on every tick (an action bar, a status strip) |
| `chat` | A keyed log capped at 200 lines: three lines appended, the oldest dropped past the cap | A growing, scrolling list |
| `panels` | 40 independent panels, four of which change | Many small surfaces where most do nothing (what a dirty-program queue is for) |

The data comes from a seeded xorshift generator (`src/workloads.ts`), so every lane and build sees the same sequence.

## Lanes

| Lane | How it draws |
|---|---|
| `lui` | LUI only: one program for the hotbar or the chat; for the panels, a parent program with 40 embedded programs, each following its own value |
| `react` | React only: `useSyncExternalStore`; the panels are 40 memoised components, each subscribed to its own value |
| `react-hosts-lui` | A React shell hands the snapshot to LUI widgets through `LuiHost`; for the panels, 40 React components each hosting a one-panel widget (the adapter at its most fine-grained) |
| `lui-idle-island` | The `lui` lane with a React island (`reactIsland`) beside the workload whose content never changes; LUI still re-renders it on every patch of its element |
| `lui-active-island` | The same, with an island showing a summary that changes every step (for the panels, the parent program then follows the store too) |

## Builds

| Build | What runs | Lanes |
|---|---|---|
| `js` | The page bundle (esbuild, minified, production React) | all five |
| `wasm` | The lane and LUI compiled to WasmGC (`browser`, native dyn), loaded through the compiler's own `backend/wasmgc/host.js`. LUI's default DOM module: every DOM operation is a host call | `lui` |
| `wasm-stream` | The same, compiled with LUI's `dom-stream` DOM module: DOM operations are written into the module's memory and replayed by the page once per commit, through the bridge from `@scriptw/lui/dom-host` (see `packages/lui/README.md`, "The DOM module") | `lui` |

The React lanes have no compiled build: React stays JavaScript. `bench/build-wasm.mjs` compiles `src/lanes/lui.ts`, its views, its workloads and LUI's sources as they are, with a small generated entry that exports `mount(rootId, workload)`, `step()`, `unmount()`, `programs()` and `renders()`. It uses `packages/compiler/dist` as built and never rebuilds it; the page loads that same dist's host, so a module and its host always match.

## Setup

From the repository root, with Node 24 and the workspace installed (`pnpm install`; esbuild comes from the workspace) and the compiler built (`pnpm build`):

```console
$ npm install --prefix benchmarks/lui-sandbox
```

The page, the harness and the test drive headless Chromium through Playwright, which is not a dependency here: as for the repository's other browser benchmarks, `playwright` must be resolvable from this folder or through `NODE_PATH`.

## The interactive page

```console
$ npm --prefix benchmarks/lui-sandbox run dev
```

It serves http://localhost:3800 (development React, rebuilt on change; compiled modules built first when missing or stale). Pick a build, a workload and a lane, then Mount, Step, Run 300 and Unmount. `?build=wasm` or `?build=wasm-stream` in the address loads the compiled `lui` lane. The page is cross-origin isolated (5 µs timer), but its timings are for looking around, not for comparison.

## Compiled builds

```console
$ node benchmarks/lui-sandbox/bench/build-wasm.mjs [--builds wasm,wasm-stream] [--dev]
```

It writes `results/.wasm/<build>/lui.wasm` (with the compiler's side files) and its staging under `results/.wasm/stage/`. The harness, the test and the dev server call the same code and rebuild a module only when it is missing or older than one of its inputs: the lane's sources, LUI's sources, the compiler's dist, or the script itself.

## The benchmark

```console
$ npm --prefix benchmarks/lui-sandbox run bench
$ npm --prefix benchmarks/lui-sandbox run bench:quick
$ node benchmarks/lui-sandbox/bench/run.mjs --builds js,wasm,wasm-stream --lanes lui,react --workloads hotbar --trials 8
```

`bench` runs 5 trials of 400 timed steps and 60 frame-paced steps per lane and build; `bench:quick` runs 2, 100 and 20. `--builds` defaults to all three, and a compiled build runs only the lanes it has a module for. `--lanes`, `--workloads`, `--trials`, `--steps`, `--warmup`, `--frames` and `--cycles` narrow or resize the run. It prints a table per workload and writes the full record to `results/bench-<time>.json`: every run with its build, the options, the machine and its load, the browser, the React version, the repository head and any uncommitted change to the sources measured, and the byte counts.

Each run is a fresh page per lane, build, workload and trial, with the order rotating per trial. Pages are cross-origin isolated (5 µs timer). React is the production build. A compiled build's module is instantiated before the heap baseline and before the timed mount, so neither counts its loading; its mount still runs the module's code cold, as a JavaScript lane's first mount does.

| Column | Meaning |
|---|---|
| step µs | One step's synchronous commit: the store changes and the lane's DOM is current (LUI `flushSync`, React `flushSync`). Mean, median and p95 over the timed steps; the table shows the median of each across trials |
| step+layout µs | The same step plus forced style and layout (`getBoundingClientRect`), so layout caused by the step counts against it |
| to next frame ms | From the step to the task after the next animation frame. It is mostly the 60 Hz wait, so it shows spikes (p95), not per-step cost |
| mount ms | The lane's first mount and draw |
| mutations, renders /step | DOM mutation records; LUI program renders (the page's LUI for a JavaScript lane, the module's own for a compiled one); React component renders (counted in the components, as production React reports no Profiler timings) |
| heap KB | Mounted: JavaScript heap growth after mount and the timed steps, after a forced GC (WasmGC objects live on this heap; a `wasm-stream` module's linear memory does not). Steady growth per cycle: the average growth over the last three of the mount, run and unmount cycles. The first cycles grow while caches warm; a leak keeps growing |
| left after unmount | Elements left in the stage, live LUI programs, live React islands. Anything but zero fails the run |
| bundle KB | A JavaScript lane built alone, minified, then gzip. A compiled build: its module, raw then gzip. Beside the module the page loads the compiler's host and, for `wasm-stream`, the DOM bridge; the harness prints their minified and gzip sizes under the tables and records them as `loaderBytes` |

These are synthetic workloads in Chromium. They measure the cost of drawing and patching small DOM surfaces, not application logic. On a machine shared with other work, compare runs only at a similar load average (the record keeps it).

## The test

```console
$ npm --prefix benchmarks/lui-sandbox test
```

It checks only correctness: every lane in every build, on every workload, reaches the same digest after the same steps, leaves nothing behind after unmount, and logs no error or warning. The benchmark's numbers mean nothing without it.

```console
$ npm --prefix benchmarks/lui-sandbox run typecheck
```

`results/` is not tracked.
