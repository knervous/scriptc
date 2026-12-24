# The gate, faster: measurements, the domain gate, and the proof

This report measures scriptw's test gates, describes what was changed to run the WasmGC browser gate faster, and shows what was done to check that the faster gate still catches what the old one caught. Every number says whether it was measured, estimated, or not run. Private fixtures are counted here but never named; anything specific to them is in `private/tests/wasmgc-browser/GATE-SPEED.private.md`.

## Running it

```bash
pnpm gate              # quick: the browser gate's daily lanes, and the gate's own tests
pnpm gate --domain records,classes   # a slice: whole domains; --grep REGEX and fixture names add up
pnpm gate:full         # full: every browser lane in dev and release builds, compiler units, corpus where it can run, Mac suites listed
node scripts/gate.mjs --full --no-cache   # the full gate with no cached run read
```

On a machine that is not arm64 the command refuses, as `gate.mjs` does, unless `GATE_ANY_ARCH=1` is set (every run in this report set it). `scripts/gate.mjs` prints one summary (what ran, what did not and why, failures by case, time per phase) and keeps every suite's output and `summary.json` in `tests/.gate-runs/<time>-<level>/`. The browser suite is `tests/wasmgc-browser/domain-gate.mjs`; it can be run by itself with the same lane names as `gate.mjs`. The old fixture-by-fixture gate, `tests/wasmgc-browser/gate.mjs`, is unchanged in what it judges and still runs as before.

In short (section 6 has every number and how it was taken):

- **Measured here** (4 cores, x86_64): the engine and native lanes took 2,360 s in the old gate and 320 s in the domain gate from an empty cache, 192 s warm. Both ran with 4 workers on the same commit, one run at a time.
- **Same verdicts**: every case of the engine, native, native-any and native-sim lanes got the same verdict from both gates on the same compiler (1,798 to 1,801 cases per lane, 0 differences); the production lane was compared only through the replayed fixes.
- **Replayed fixes**: of 70 past compiler fixes undone one at a time, 50 make their fixtures fail, and both gates catch all 50 with the same verdicts; none is caught by the old gate only. One fix was missed by an earlier design and led to synchronous domains (section 5).
- **Fast paths**: every case of every domain was compared merged and alone, function by function; 221 cases whose own program takes paths their domain does not are kept alone (section 4).
- **Quick gate** (`pnpm gate`): 401 s here with the production lane from an empty cache, 342 s warm.
- **Measured on the Mac later** (M2 Pro, 12 cores, 12 workers, other builds running beside every run, load average 30 to 100): the quick gate, 169 s without the private fixtures and mostly uncached, 134 s and 199 s warm with them (5,412 verdicts, 0 failures in the last). Slices, warm, 8 workers: `--domain records` 11 s, `--domain untyped` (the largest) 38 s. It was not run on an idle Mac.
- **Estimated on the Mac before that** (not measured): the quick gate about 70 to 115 s, above the 1-minute target (the engine and native lanes alone about 40 to 65 s); the full gate with release builds of every lane about 6 to 10 minutes, above the 5-minute target (release builds dominate it; running them only where they can differ is the next step).
- **Not run here**: the Mac-only suites, the native corpus, the compiler units (section 9).

## The machine

Every number in this report comes from one cloud machine: 4 cores (`os.availableParallelism()` 4) of an Intel Xeon at 2.30 GHz, x86_64, 15 GB of memory, Linux, Node v24.22.3, with `GATE_ANY_ARCH=1` (the gate expects arm64). Several measurements ran while other measurements ran beside them; each says so. No Mac was available, so the targets set for a 10 to 12 core Mac are compared only by estimate.

## 1. Inventory

Counts are of files in this checkout. Times are wall times on the machine above.

| Suite | Programs | How it runs | Here |
| --- | --- | --- | --- |
| WasmGC browser gate (`tests/wasmgc-browser/gate.mjs`) | 1,664 public fixtures and 134 private ones (plus 576 helper modules they import); 1,798 cases per lane | each fixture compiled, run in its own process and compared with Node; lanes engine, native, native-any, production (dev and strict release builds), native-sim; `--full` adds release builds | measured, every lane (section 6) |
| Compiler unit tests (`vitest run packages/compiler/src`) | 318 test files | vitest; about 19 files need clang, Zig or the sanitizers | not run (no time was spent here; about 19 files need tools this machine lacks) |
| Native corpus (`tests/harness/differential.test.ts`) | about 2,200 programs in `tests/corpus` | each program under Node and as a native executable (dev and release), compared byte for byte | not run: needs the LLVM 22 helper and the runtime pack (section 9) |
| Other harness tests (`tests/harness`) | 163 test files | vitest: 16 pure TypeScript, about 5 frontend, 32 LLVM IR text, 7 WasmGC on Node, 3 in a browser, about 95 native executables, 5 opt-in | not run separately (most need the native packs) |
| Package tests (cli, runtime, runtime-pack-common, compiler/test and others) | 212 test files | vitest; the runtime's need clang | not run |
| `tests/fixtures` (effect, npm, server, three, fetch) | about 530 programs | native, through the harness tests | not run (native) |
| `tests/test262` | 207 vendored tests | native | not run (native) |
| `tests/diagnostics` | 165 snapshots | through the harness tests | not run separately |
| `untyped-page`, `webgpu-page`, `electron-gen` native | 33 cases, one page, one app | a native window against Electron | not run: macOS (section 9) |
| `electron-gen` | one app | Electron, under xvfb on Linux | not run: no Electron here |
| `typed-source`, `untyped-js`, `native-wasm`, `page-workers`, `library-mode`, `link`, `link-engine`, `ffi` | 29, 35, 3, 7, 37, 2, 9 programs | native host packs or clang | not run |
| `wasmgc-coi`, `wasmgc-gc`, `wasmgc-objects`, `wasmgc-threads`, `wgsl-kernels` | measurement and browser suites | manual or Chromium | not part of any gate; not run |
| Private suites under `private/tests` | see the private notes | in no gate script except the private browser fixtures | not run |

The private stage gate (`private/gate/gate-tree.sh`) runs the compiler units, the native corpus and `gate.mjs --production --all`; `pnpm test:sandbox` runs only the vitest suites. No gate script runs every suite.

## 2. Where the browser gate's time goes

`gate-phases.mjs` compiles and runs a sample of fixtures as `gate.mjs` does (a batch program of 40) and splits each fixture's time into phases. Measured, one run each, per fixture:

| Phase | engine lane, dev build (20 fixtures, every 47th of 943) | production lane, release build (8 fixtures, every 156th of 1,254) |
| --- | --- | --- |
| TypeScript program load | 38 ms (8.7 %) | 39 ms (1.4 %) |
| type check | 12 ms (2.7 %) | 10 ms (0.4 %) |
| lowering | 94 ms (21.3 %) | 127 ms (4.5 %) |
| emit | 63 ms (14.4 %) | 103 ms (3.6 %) |
| `wasm-opt` | 0 | 2,225 ms (78.8 %) |
| other compile work | 16 ms (3.8 %) | 67 ms (2.4 %) |
| compiled run (a Node process) | 102 ms (23.3 %) | 121 ms (4.3 %) |
| Node reference run (a Node process) | 114 ms (26.0 %) | 134 ms (4.7 %) |

In dev builds a fixture costs about 0.44 s: half compiling, half the two processes it runs in (an empty Node process starts in 26 ms here; the rest is the prelude, the module's instantiation and the program). A gate of 1,798 fixtures in four lanes spends most of its time on a fixed cost per fixture, which is what domain programs share: one compile and two processes per domain. In release builds `wasm-opt` dominates (here the wasm32 build in Node, section 7 item 8), and a domain also runs it once for all its cases.

## 3. What changed

### Cheap wins

- **Batch programs of 40 fixtures** (`gate.mjs`). The old gate gave the shared TypeScript host one batch program of every fixture a worker would compile. With batch roots the compiler's per-compile frontend passes walk the whole program, so a compile's cost grew with the batch. `gate.mjs` now makes one batch program per 40 consecutive fixtures. Measured with the same 30 fixtures compiled one after another (native lane, dev builds, one run each): the median compile took 160 ms in a batch program of 30 fixtures, 303 ms in one of 600 (about what each worker of the old gate held with 2 to 4 workers) and 9.1 s in one of all 1,663 public fixtures (what one worker held).
- **One warm TypeScript host per worker.** Every worker of `domain-gate.mjs` keeps its compiler process and TypeScript host for many tasks and is replaced after 24 programs, so memory stays bounded. A domain is its own small batch program; a chunk of up to 40 cases judged alone shares one.
- **Content-addressed caches** (`gate-cache.mjs`). Node reference runs are cached by the fixture's whole import closure (every file it imports, the `package.json` files that decide module types, for a bare import the installed packages and every `node_modules` directory of the fixture's own below the workspace root, the whole directory for a computed `import()`), the prelude (with the jsdom it can load from beside the checkout), Node's version and flags, the environment and working directory. Compiled runs are cached by the emitted module's bytes, the runner, prelude and host adapter with their import closures, Node's version and flags, the environment, the working directory, and the source closure. Compiles are never cached, so any compiler change is compiled; a change that leaves the bytes alone cannot change the run. `@hits` runs add the hit specs and `fnprobe.mjs`. Runs that timed out or were killed are not cached. `--no-cache` reads no result written before the run started and plans without what earlier runs learned (a key the run itself computes twice, as two lanes emitting the same bytes do, still runs once). `gate-cache.test.mjs` checks that every input changes its key.
- **Lanes that emit identical bytes run once.** This follows from the run key: two lanes whose compiles produce the same bytes share one cached run. In the full run from a fresh cache (measured), 622 of 2,373 compiled runs were answered by a run another lane had made earlier in the same run, with the same bytes and everything else of the key equal, and Node ran each fixture once for every lane (1,770 Node runs; the old gate runs Node for every fixture in every lane).
- **Parallelism and order.** The pool defaults to every core (`--jobs`), its workers run at `nice 10`, and a worker that dies is replaced: the cases of a domain it held are judged again alone, and a chunk of cases alone it held fails with the reason. Tasks run longest first, each expected to take what it took in the last run (`task-costs.json` beside the caches; per-lane defaults otherwise), and cases judged alone travel in chunks of at most 40 and about a sixth of each worker's share of the work, so no long task starts last. The order decides no verdict.

### Domain programs

`domain-gate.mjs` judges every lane in one run. For each lane, each fixture is either judged alone (with a recorded reason) or put into a domain program: a generated entry beside the fixtures that runs each case in turn, each framed by a marker line. There are two kinds of entry.

Most cases are synchronous: no file of their import closure holds anything that can leave work for later (a promise, an async function, a dynamic `import()`, a timer, the job queue, a message, an event listener, a fetch, a worker, a finalizer). Their entry imports each case statically, after a generated one-line module that prints its marker, so module evaluation runs them in order and the program holds nothing its cases do not bring:

```ts
import "./.gate-domain-mark-closure-env-reuse.ts";   // console.log("\u001e@@gate-case closure-env-reuse@@");
import "./closure-env-reuse.ts";
import "./.gate-domain-mark-closure-loop-capture.ts";
import "./closure-loop-capture.ts";
```

The other cases (they use an async function or `await` themselves) share domains whose entry awaits each case's `import()`, catches what it throws, and waits, before the next case, until it has no microtask, timer, immediate or one-shot request (a crypto job, an fs promise, a DNS lookup) left (`gate-domain.mjs`):

```ts
console.log("\u001e@@gate-case promise-chain-order@@");
try { await import("./promise-chain-order.ts"); } catch { console.log("\u001e@@gate-threw@@"); }
await __gateSettle();
```

An awaiting entry gives its program the async runtime (promises, async functions, the job queue's types). A case that leaves work for later without an async function is therefore judged alone: beside such an entry, a bug that shows only in a program without the async runtime would not show (section 5 found one this way). A case taken for asynchronous by a word in a comment only shares an asynchronous domain; one taken for synchronous that does leave work for later prints its late output into a later case's frame, which Node's merged run shows (the case goes alone), and a late crash in the compiled run stops it in a later case, which then passes alone, so the whole domain is judged alone.

A case stays one small readable fixture that still runs alone. Each domain compiles once per build mode, runs once under Node and once compiled, and the output is compared frame by frame twice: compiled against Node's merged run, and Node's merged run against the case's own Node output (a case whose output depends on its neighbours goes alone). Domains are chosen by name, then by content (classes, closures, generators, async, strings, numbers, arrays, records and unions, untyped values, npm shapes, page and host calls, and misc), split by fixture directory, by entry kind (synchronous or not) and by extra options (an `npmStatic` package list counts only as present: such a domain compiles the union of its cases' lists, each case's packages being its own), and cut into buckets of at most 48 by a hash of the name, so a new fixture lands in a domain without any list to edit and moves no other case.

When a domain cannot decide a case, the gate splits it by itself: a compile failure sends the cases its diagnostics name alone and recompiles the rest; a failure that names no case splits the domain in halves, again and again, so two cases that fail only together end in different halves and are both still judged in a domain, while a case that fails by itself ends alone; a run that stops early sends the open case alone and runs the rest again; a frame that differs sends that case alone, and if it then passes alone, every case of the domain is judged alone and the interaction is reported. A verdict reached alone is final, and a case that could only be judged alone is remembered for later runs (while its source is unchanged), as are the parts a split domain compiled in (while its cases and their sources are unchanged), so a later run compiles those parts instead of splitting the domain again.

### Cases judged alone

Every case judged alone has a recorded reason; the summary counts them, and each lane's receipt lists them by name. From the full run of the current design (all five lanes, a fresh cache; measured):

| Reason | engine | native | native-any | production | native-sim |
| --- | --- | --- | --- | --- | --- |
| known defect in this lane (must fail alone) | 106 | 93 | 109 | 109 | 0 |
| fast-path coverage (@hits) is counted per program | 26 | 92 | 108 | 108 | 3 |
| leaves work for later without an async function (a domain's awaiting entry would add the async runtime its own program lacks) | 36 | 60 | 69 | 69 | 16 |
| declared profile divergence (its own expected output) | 20 | 25 | 28 | 28 | 2 |
| the only case of its domain | 18 | 27 | 27 | 27 | 3 |
| compile-time refusal (@refuse) | 18 | 19 | 20 | 20 | 1 |
| changes error stacks | 13 | 13 | 13 | 13 | 0 |
| own world (@world) | 13 | 13 | 13 | 13 | 0 |
| declared native refusal (its own expected output) | 0 | 12 | 16 | 16 | 3 |
| imports an intrinsic library (recognized per program) | 9 | 9 | 9 | 9 | 0 |
| patches a global or prototype | 3 | 7 | 7 | 7 | 0 |
| kept alone (domain-alone.json) | 3 | 6 | 7 | 7 | 1 |
| writes a global | 3 | 5 | 6 | 6 | 1 |
| patches a built-in prototype | 2 | 5 | 5 | 5 | 0 |
| a declaration file | 2 | 2 | 2 | 2 | 0 |
| exits exit:1 alone (uncaught error or exit code) | 0 | 2 | 2 | 2 | 1 |
| JSX oracle (tsx loader) | 1 | 1 | 1 | 1 | 0 |
| declares globals or modules | 1 | 1 | 1 | 1 | 0 |
| own compile world (@options with wasmLink, a profile, a project or npmStatic auto) | 0 | 1 | 1 | 1 | 0 |
| strict release refusal | 0 | 0 | 0 | 3 | 0 |
| **all cases alone** | 274 | 393 | 444 | 447 | 31 |
| kept alone by the fast-path comparison after this run (section 4) | +47 | +162 | +206 | +202 | +23 |
| cases judged in a domain | 881 | 1216 | 1320 | 1313 | 75 |
| domain programs planned | 55 | 72 | 76 | 76 | 8 |
| skipped in the lane | 626 | 172 | 14 | 14 | 4 |

What each reason guards:

- **Directives with their own expected outcome** (known defects, declared profile divergences, native refusals, compile-time refusals, strict release refusals): the case must fail, diverge or refuse in a precise way, which is judged on its own program as `gate.mjs` judges it.
- **`@hits`**: fast-path coverage is counted over a whole program, so neighbours would change the count.
- **Whole-program facts**: an intrinsic library (recognized per program; the math library switches every `Math` call of a program), a `@world` or an own compile world (`wasmLink`, a profile, a project, `npmStatic: "auto"`), a declaration file, `declare global` or `declare module`, a JSX oracle.
- **Effects outside the case's module**: writing a global, patching a prototype or a global, changing error stacks, setting or watching the process outcome, reading `import.meta`, and exiting with an error alone. A helper's effect counts as the case's.
- **The async runtime**: a case that leaves work for later without an async function (its own program has no async runtime; a domain whose entry awaits would add it).
- **Found, not predicted**: `domain-alone.json` pins cases found to behave differently in a domain (section 4), each with the lanes and the reason, and a local run remembers a case that could only be judged alone (`--no-cache` plans without that memory).
- **The only case of its domain**: nothing to share a program with.

## 4. The main risk: a merged program takes other paths

scriptw optimizes with whole-program knowledge: which classes exist, which fields are written, which values stay typed, which library a program imports. A case compiled inside a domain is compiled in a different program than the one `gate.mjs` builds for it, so it may take a more general path (and a bug in the specialized path would go unseen) or a more specialized one. Three kinds of difference were looked for, each with its own check, and all three were run on every lane of the full run of the current design (measured).

**Output.** Every domain's compiled run is compared with Node frame by frame, and Node's merged run is compared with each case's own Node output. The second comparison catches cases whose output depends on their neighbours through Node itself: a helper module or a package two cases import is evaluated once, by the first, so its top-level output or state lands in the wrong frame, and module start order changes. Such a case goes alone and is remembered: 4 cases in the engine lane and 9 in each of native, native-any and production (npm cases that share a package, and page cases whose late output moves). A case whose compiled frame differs but which passes alone is an interaction: the whole domain is judged alone and the interaction is reported. There were three, all in asynchronous page domains: `page-literal-promise-args` (native) and `page-callback-bytes-promise` (native-any and production) each found a line `hi` in their compiled frame where Node's frame had an empty line, and passed alone; both domains were judged alone, with the old gate's verdicts.

**Compiles.** A domain that does not compile while each of its cases compiles alone is a merge effect in the compiler. The gate sends the cases its diagnostics name alone and compiles the rest again; with no case named it splits the domain in halves until each failing part is a single case, which is then judged alone. In the full run, cases that compile and pass alone but not in their domain: 13 in the engine lane (12 found by halving, all failing with the `marshalling classval to JavaScript` error of section 7 item 5, and one named), 2 in native, 3 in native-any and 4 in production (one of them only in the release build). Each was judged alone and got the old gate's verdict; the pairs that reproduce them are in section 7. The engine lane split domains in halves 50 times in that run, about 100 extra compiles from a fresh cache. A later run plans the cases it found alone and compiles each split domain as the parts that compiled (`splits.json` beside the caches); `--no-cache` plans every domain whole.

**Paths.** Output that matches can still come from another path. `domain-hits.mjs` compiles every case of every domain twice in dev builds, once inside its domain and once as its own entry (as `gate.mjs` compiles it), instruments every function with `fnprobe.mjs`, cuts the domain's run into one segment per case at the case markers, and compares the sets of compiled functions each case entered. Names are normalized for what legitimately differs between two programs (module tags, numbering, content hashes). The harness's own work is left out: the merged program starts with an empty case, whose frame is what the entry's imports and the settle barrier enter, and a case alone is compared without the program start-up that runs before the first case merged. Helpers a program numbers in the order it first needs them (`$dynInvoke<i>`, one per signature of untyped calls) count only when a case enters a different number of them.

Measured on the full run's domains (every case that shared a domain, every lane):

| Lane | Cases compared | Same functions | Alone, only first-use set-up the domain skips | Merged, more functions and none fewer | Alone, functions the domain does not enter (kept alone) |
| --- | --- | --- | --- | --- | --- |
| engine | 880 | 792 | 1 | 40 | 47 |
| native | 1,215 | 347 | 342 | 364 | 162 |
| native-any | 1,319 | 353 | 391 | 369 | 206 |
| production | 1,312 | 351 | 395 | 364 | 202 |
| native-sim | 75 | 14 | 33 | 5 | 23 |

What the columns mean, and what the gate does with each:

- **First-use set-up.** The runtime fills some tables lazily (the atom table, well-known symbols, iterator prototypes, builtin closures made on demand): in a domain an earlier case may have filled one first, so the case alone enters its set-up function and merged does not. That is the runtime's state, not another path of the case.
- **More functions merged, none fewer.** The domain's program enters every compiled function the case's own program enters, and some more: more general dispatch (a class-metadata lookup, a type test for a class a neighbour brings, an i32 ABI widened to a float). Every specialized path the case takes alone is still exercised, so a bug in one still shows. These cases stay in domains.
- **Functions alone the domain does not enter.** The case's own program takes a path its domain program does not exercise for it: a narrowed ABI, a specialized clone, an array representation, an inline slot, a fast path of its own program. A bug there would not show merged. `domain-hits.mjs --pin` writes every such case into `domain-alone.json`, with the lanes and the functions, and the gate judges it alone in those lanes. Pinned: 640 case-lanes (engine 47, native 162, native-any 206, production 202, native-sim 23), 221 cases in all (11 of them private). The rule is in `lostPaths` (`domain-hits.mjs`) and its test in `domain-hits.test.mjs`. Most pinned cases lose one or two functions: object storage growth (`$obj.grow`, `$obj.noteSize`, which may also be the runtime's state), a fixed-shape constructor, a specialized `map` callback, the getters of `Object` methods taken as values.

What remains, and is not checked by the gate on every run:

- A case can enter the same functions merged and alone while those functions are compiled differently (a wider type inside the same function, another inlining decision). The comparison sees which functions run, not how each is compiled.
- The comparison ran once, on this commit. A compiler change can make a case take another path merged; the pins are not recomputed by the gate. Running `domain-hits.mjs` on a receipt and `--pin` on its results again after a compiler change of that kind (new specializations, whole-program analyses) keeps them current; the gate's full level does not do it for you.
- A case's alone program is not compiled at all in a domain run. A failure only its own program shows (and the paths above do not reveal) is not caught by the domain gate; the old gate (`gate.mjs`) still runs every case alone.

Cases that declare `@hits` (fast-path coverage counted per program) are always judged alone, as are cases that import an intrinsic library (recognized per program; the math library makes every `Math` call of the program the strict routines, which is how `math-fast-trig` came to differ beside `math-intrinsics-port`).

## 5. Proof

### Same verdicts on the same commit

The old gate (`gate.mjs` as it was at commit A, the base of this branch) and the domain gate (the commit before the fast-path pins, whose compiler is the same as commit A's) ran every lane on this machine, each case judged by both; `compare-receipts.mjs` compared the verdicts case by case. Measured:

| Lane | Cases | Same verdict | Differ | pass | skip | known defect fails as expected | declared divergence | native refusal | fail |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| engine | 1,798 | 1,798 | 0 | 1,046 | 626 | 103 | 19 | 0 | 4 |
| native | 1,798 | 1,798 | 0 | 1,493 | 172 | 93 | 24 | 12 | 4 |
| native-any | 1,798 | 1,798 | 0 | 1,628 | 14 | 108 | 27 | 16 | 5 |
| native-sim | 110 | 110 | 0 | 100 | 4 | 0 | 2 | 3 | 1 |
| production | 1,798 | not compared | | | | | | | |

The old gate's production lane was stopped before it finished, to free the machine for the other measurements, so the production lane's verdicts were not compared case by case; every replayed fix below that the old gate fails in the production lane, the domain gate fails there too. The failures are the same cases in both gates (section 7, last list). 

On the merged commit (commit B, after merging the main branch, with the fast-path pins) both gates ran the engine and native lanes again: 1,801 cases per lane, 0 differences in either lane, for each of the domain gate's three runs there (from an empty cache, warm, and warm with remembered splits; measured). Both gates fail the same 5 cases in each lane. One of them is new: a fix merged from the main branch made the known defect of `js-var-number-then-string-export` stop reproducing, and both gates report the unexpected pass.

### Replayed fixes

`replay-fixes.mjs` takes a past commit that fixed a compiler bug and added fixtures, undoes the commit's compiler change on a copy of the tree (fixtures and tests stay), builds that compiler, and runs the commit's fixtures through both gates. The old gate runs each lane; the domain gate runs the first lane, and every lane where the old gate fails (there it must fail too). The domain gate gets each fixture's real neighbours: the other cases of the domain it sat in in the full run, so the fixture is judged inside the program it would share. Measured, 70 fixes picked from the 611 commits of the main branch that change the compiler and add a browser fixture (most of them the latest, some older ones from other areas of the compiler):

- **50 caught by both gates**, with the same verdict in every lane run.
- **18 not caught by either**: with the fix undone the fixture still passes in both gates (later work also fixed it, or the fixture checks a part of the fix that other changes cover).
- **2 not replayed**: the compiler with the fix undone does not build.
- **0 caught by the old gate only.**

One fix was missed by an earlier design and is now caught: fix 3 (its fixture `queue-microtask-no-promises` checks the job queue of a program that has no promises). The first design gave every domain an entry that awaits each case, which adds the async runtime to the program, and with it the bug no longer showed: the old gate failed the fixture, the domain gate passed it. Synchronous domains and the rule that keeps a case alone when it leaves work for later without an async function came from this, and the replay was run again for every fix.

In the table, `–` means the domain gate did not run that lane (the old gate passed there), and "How" is how the domain gate judged the fixture where it failed: alone with a planned reason, or sent alone by its domain (its frame differed or its compile failed, then judged alone).

| Fix | Fixture | engine (old / new) | native (old / new) | production (old / new) | How | Result |
| --- | --- | --- | --- | --- | --- | --- |
| fix 4 | `generic-this-parameter` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 5 | `generic-class-held-by-its-own-interface` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 6 | `untagged-union-beside-its-smaller-member` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 7 | `message-unions-taken-as-their-common-part` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 8 | `global-collection-ctor-typed`, `global-collection-ctor`, `npm-cjs-module-wrapper` | | | | | reversed compiler does not build |
| fix 9 | `untyped-list-reads` | ok / ok | ok / – | ok / – | in a domain | neither gate fails: does not reproduce at HEAD |
| fix 10 | `generic-reducer-alias-union` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | alone: known defect in this lane; sent alone by its domain | caught by both, same verdicts |
| fix 11 | `message-unions-and-their-common-part` | ok / ok | ok / – | ok / – | in a domain | neither gate fails: does not reproduce at HEAD |
| fix 12 | `asserted-record-list-other-arm` | ok / ok | ok / – | ok / – | alone: known defect in this lane | neither gate fails: does not reproduce at HEAD |
| fix 13 | `asserted-argument-wider-parameter` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 14 | `abstract-method-values` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 15 | `namespace-generic-base` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 16 | `rest-callbacks-from-page` | skip / skip | skip / – | ok / – |  | neither gate fails: does not reproduce at HEAD |
| fix 17 | `compound-missing-element` | ok / ok | ok / – | ok / – | in a domain | neither gate fails: does not reproduce at HEAD |
| fix 18 | `then-handler-wider-union` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 19 | `literal-written-as-arm` | skip / skip | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 20 | `spread-accessor-class` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain; alone: the only case of its domain | caught by both, same verdicts |
| fix 21 | `stringify-maybe-undefined` | skip / skip | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 22 | `timer-untyped-delay` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | alone: leaves work for later without an async function | caught by both, same verdicts |
| fix 23 | `page-any-bitwise` | FAIL / FAIL | FAIL / FAIL | ok / – | sent alone by its domain | caught by both, same verdicts |
| fix 24 | `object-assign-wider-record` | ok / ok | ok / – | ok / – | in a domain | neither gate fails: does not reproduce at HEAD |
| fix 25 | `dyn-string-method-name-on-object` | skip / skip | ok / ok | ok / ok | in a domain | caught by both, same verdicts |
| fix 25 | `new-page-constructor-spread` | skip / skip | FAIL / FAIL | FAIL / FAIL | sent alone by its domain |  |
| fix 25 | `regex-new-untyped` | skip / skip | FAIL / FAIL | FAIL / FAIL | sent alone by its domain |  |
| fix 26 | `js-replace-regex-callback` | skip / skip | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 27 | `npm-self-capture-method` | ok / ok | ok / – | FAIL / FAIL | alone: the only case of its domain | caught by both, same verdicts |
| fix 28 | `npm-any-typed-bytes-read` | ok / ok | ok / – | FAIL / FAIL | alone: the only case of its domain | caught by both, same verdicts |
| fix 29 | `npm-typeof-dead-branch` | ok / ok | ok / – | FAIL / FAIL | alone: the only case of its domain | caught by both, same verdicts |
| fix 30 | `npm-error-expando` | ok / ok | FAIL / FAIL | FAIL / FAIL | alone: the only case of its domain | caught by both, same verdicts |
| fix 31 | `page-record-arms-presence` | skip / skip | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 32 | `tuple-array-union-readonly` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain; alone: the only case of its domain | caught by both, same verdicts |
| fix 33 | `array-from-optional-source` | skip / skip | FAIL / FAIL | FAIL / FAIL | sent alone by its domain; alone: the only case of its domain | caught by both, same verdicts |
| fix 34 | `primitive-ctor-callback-typed` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 35 | `promise-race-typed-shapes` | ok / ok | FAIL / FAIL | FAIL / FAIL | alone: known defect in this lane; sent alone by its domain | caught by both, same verdicts |
| fix 35 | `promise-string-union-await` | ok / ok | FAIL / FAIL | FAIL / FAIL | alone: known defect in this lane; sent alone by its domain |  |
| fix 36 | `js-page-state-facade` | skip / skip | skip / – | FAIL / FAIL | alone: the only case of its domain | caught by both, same verdicts |
| fix 37 | `js-ctor-return-foreign` | skip / skip | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 38 | `intl-numberformat-en-us` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| `82524766` | `page-view-loops-kinds` | skip / skip | ok / – | ok / – |  | neither gate fails: does not reproduce at HEAD |
| fix 39 | `async-number-literals` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 3 | `queue-microtask-no-promises` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | alone: leaves work for later without an async function | caught by both, same verdicts |
| fix 3 | `world-dom-queue-microtask` | ok / ok | ok / ok | ok / ok | alone: own world |  |
| fix 40 | `json-parse-as-record` | skip / skip | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 41 | `page-buffer-blob-js-stays` | skip / skip | ok / – | ok / – |  | neither gate fails: does not reproduce at HEAD |
| fix 41 | `page-buffer-blob-js` | skip / skip | skip / – | ok / – |  |  |
| fix 41 | `page-buffer-detached-stays` | skip / skip | ok / – | ok / – |  |  |
| fix 41 | `page-buffer-detached` | skip / skip | ok / – | ok / – |  |  |
| fix 41 | `page-buffer-js-ts-js-stays` | skip / skip | ok / – | ok / – |  |  |
| fix 41 | `page-buffer-js-ts-js` | skip / skip | ok / – | ok / – |  |  |
| fix 41 | `page-buffer-mapped-range-stays` | skip / skip | ok / – | ok / – |  |  |
| fix 41 | `page-buffer-mapped-range` | skip / skip | ok / – | ok / – |  |  |
| fix 42 | `array-flat-copy` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain; alone: the only case of its domain | caught by both, same verdicts |
| fix 43 | `array-with-undefined` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain; alone: the only case of its domain | caught by both, same verdicts |
| fix 44 | `union-class-upcast` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 45 | `optional-field-shapes-local` | ok / ok | ok / – | ok / – | in a domain | neither gate fails: does not reproduce at HEAD |
| fix 46 | `num-rem-int-literal` | ok / ok | ok / – | ok / – | in a domain | neither gate fails: does not reproduce at HEAD |
| fix 47 | `rt-regex-exec-optional-index` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 48 | `rt-for-of-generator-close` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 49 | `abstract-to-json` | ok / ok | ok / – | ok / – | in a domain | neither gate fails: does not reproduce at HEAD |
| fix 50 | `asserted-dictionary-spreads` | skip / skip | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 51 | `primitive-method-reads-with-classes` | skip / skip | ok / – | ok / – |  | neither gate fails: does not reproduce at HEAD |
| fix 52 | `overrides-and-static-getters` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | alone: the only case of its domain; sent alone by its domain | caught by both, same verdicts |
| fix 53 | `own-interface-page-writes` | ok / ok | ok / – | ok / – | in a domain | neither gate fails: does not reproduce at HEAD |
| fix 54 | `primitive-method-reads` | | | | | reversed compiler does not build |
| fix 55 | `as-any-keeps-object` | skip / skip | ok / – | ok / – |  | neither gate fails: does not reproduce at HEAD |
| fix 56 | `npm-screenshot-rows` | skip / skip | FAIL / FAIL | FAIL / FAIL | alone: the only case of its domain | caught by both, same verdicts |
| fix 57 | `js-page-symbol-key-write` | skip / skip | FAIL / FAIL | FAIL / FAIL | alone: writes a global | caught by both, same verdicts |
| fix 58 | `js-promise-typed-settle` | skip / skip | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 59 | `js-compound-union-operand` | skip / skip | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 60 | `js-byte-array-list` | skip / skip | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 60 | `js-page-buffer-array-write` | skip / skip | FAIL / FAIL | FAIL / FAIL | sent alone by its domain |  |
| fix 61 | `js-flatmap-array-union` | ok / ok | ok / – | FAIL / FAIL | alone: the only case of its domain; sent alone by its domain | caught by both, same verdicts |
| fix 62 | `catch-cast-optional-record` | ok / ok | ok / – | ok / – | in a domain | neither gate fails: does not reproduce at HEAD |
| fix 62 | `typed-collection-object-tag` | ok / ok | ok / – | ok / – | alone: known defect in this lane |  |
| fix 63 | `npm-spread-untyped-call` | skip / skip | FAIL / FAIL | ok / – | alone: the only case of its domain | caught by both, same verdicts |
| fix 64 | `npm-compiled-error-page` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | alone: leaves work for later without an async function | caught by both, same verdicts |
| fix 65 | `page-string-match-keys` | skip / skip | ok / – | ok / – |  | neither gate fails: does not reproduce at HEAD |
| fix 66 | `array-indexed-equality` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain; alone: the only case of its domain | caught by both, same verdicts |
| fix 67 | `page-literal-promise-args` | ok / ok | ok / – | ok / – | alone: the only case of its domain | neither gate fails: does not reproduce at HEAD |
| fix 68 | `array-callback-any-result` | FAIL / FAIL | FAIL / FAIL | ok / – | sent alone by its domain | caught by both, same verdicts |
| fix 69 | `then-namespace-destructure` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | alone: leaves work for later without an async function | caught by both, same verdicts |
| fix 70 | `async-nullish-await` | FAIL / FAIL | FAIL / FAIL | FAIL / FAIL | sent alone by its domain | caught by both, same verdicts |
| fix 71 | `typed-key-many-shapes` | ok / ok | ok / – | ok / – | in a domain | neither gate fails: does not reproduce at HEAD |

## 6. Times

### On the merged commit, engine and native lanes (measured)

The last measurements ran on this branch after merging the main branch (commit B, 1,801 cases per lane), one run at a time on an otherwise idle machine, 4 workers each. They cover the engine and native lanes only, the daily lanes; the other lanes were measured earlier (below).

| Run | engine | native | both lanes | work summed over the workers |
| --- | --- | --- | --- | --- |
| old gate (`gate.mjs --all --jobs 4`, every fixture its own compile and processes) | 1,008 s | 1,352 s | 2,360 s | compile 3,032 s, runs 664 s |
| domain gate, empty cache (`--no-cache`) | | | 320 s | compile 898 s, compiled runs 150 s, Node runs 46 s |
| domain gate, warm cache | | | 223 s | compile 847 s, compiled runs 7 s, Node runs 15 s |
| domain gate, warm cache and remembered splits | | | 192 s | compile 735 s, compiled runs 6 s, Node runs 7 s |

From an empty cache the domain gate takes 14 % of the old gate's time for these lanes (7.4 times faster); warm, with the splits remembered, 8 % (12 times). Warm runs are bound by compiles: only runs are cached, so every compiler change is compiled. Remembering splits (the engine lane's merge effect, section 4) took 48 domain compiles out of the warm run.

`pnpm gate`, the quick gate (the engine, native and production lanes in dev builds, and the gate's own tests), took 401 s after those runs (engine and native warm, the production lane from an empty cache; this run recorded the splits the last warm run reused). Run again with every cache warm, it took 342 s (compile 1,335 s of work, runs 3 s). A day's run after a compiler change compiles as much and runs again whatever the change made emit differently, so 342 s is the least a quick run costs here.

Since 2026-12-23 the quick gate also runs the native-sim lane (the hostHandles fixtures, on a host that stands in for the native one). A change that passed the three other lanes had broken six of its fixtures and reached the main branch. Alone on four cores the lane takes 40 s.

### Every lane, on the branch's base (measured earlier)

On commit A, the base of this branch, with the base compiler, while other work ran beside some of the runs:

| Lane | old gate | its work (compile and runs, summed over workers) | domain gate's work in the full run of the current design |
| --- | --- | --- | --- |
| engine | 1,010 s (4 workers) | 1,527 s | 420 s |
| native | 1,482 s (4 workers) | 2,657 s | 567 s |
| native-any | 4,989 s (2 workers) | 5,947 s | 549 s |
| native-sim | 74 s (2 workers) | 133 s | 37 s |
| production (dev and strict release builds) | not run to the end | not measured | 3,410 s |

The domain gate ran all five lanes in one run, from an empty cache, in 2,675 s with 2 workers (before the fast-path pins, which move 640 case-lanes from domains to alone). The production lane's release builds are most of that run: here they run `wasm-opt.js` (section 7 item 8).

### Against the targets (estimated, not measured)

The targets are for a 10 to 12 core arm64 Mac; none of this ran on one. The estimate scales this machine's measured work by an assumed throughput: one Apple M-series performance core doing this single-threaded Node work about 1.5 to 2 times as fast as one core here, and 10 to 12 cores (some of them efficiency cores) worth about 8 to 10 such cores, so the Mac does 3 to 5 times the work of this 4-core machine per second. Both factors are assumptions, not measurements.

- **Quick gate, under 1 minute:** not met by this estimate. 342 s here, warm, makes about 70 to 115 s on the Mac. A warm run is almost all compiles (1,335 s of work here), so only fewer compiles bring it under a minute: a smaller daily set of lanes (the engine and native lanes, 192 s here warm, make about 40 to 65 s: `node tests/wasmgc-browser/domain-gate.mjs --all --lanes engine,native --dev`), or compiles reused across runs when neither the compiler nor the program changed (not done: compiles are never cached here, by design).
- **Full WasmGC gate, under 5 minutes:** not met by this estimate. The full level compiles every lane in dev and release builds. Dev builds of all five lanes are about 2,400 s of work here (the full run's work with the pins added); release builds are the larger part: the production lane's release builds cost about 2,860 s of work here (the lane's 3,410 s less about 550 s for its dev builds, as much as native-any's), and in the phase sample 79 % of a release compile was `wasm-opt.js`, which the Mac runs as the native binary. With release builds in four lanes, and the native `wasm-opt` taking a quarter of the time `wasm-opt.js` takes here (an assumption), the full gate is about 7,000 s of work here, 6 to 10 minutes on the Mac. Running release optimization only where it can differ from the dev build (one of the brief's suggestions) was not done; it is the next step if the full gate has to fit 5 minutes.
- **Every suite, under 15 minutes:** not estimated. The native corpus and the compiler units did not run here (section 9).

## 7. Compiler findings (recorded, not fixed)

These came up while building and checking the domain gate. None is fixed here; each has a minimal case. The gate keeps the affected fixtures alone (`domain-alone.json`, with the reason), so its verdicts match the old gate's.

**1. A `Record<LiteralUnion, T>` literal takes the key order of the program's first literal of that type** (every lane, dev builds). Node prints each literal's own order:

```ts
type Res = "wood" | "stone";
const a: Record<Res, number> = { wood: 1, stone: 2 };
const b: Record<Res, number> = { stone: 2, wood: 1 };
console.log(Object.keys(a).join(","), Object.keys(b).join(","));
// Node: wood,stone stone,wood    compiled: wood,stone wood,stone
```

The fixture `lit-defect-record-literal-order` describes this defect as a canonical sorted order, but it holds a single literal, so it passes alone and no gate sees the defect; two fixtures that each pass alone (`lit-map-set` and `lit-defect-record-literal-order`) disagree with Node when they share a program.

**2. Native lanes: an untyped method call is refused at run time once another class has a field of the same name.** `o.scale(x)` on an instance whose `scale` is prototype data works until any class of the program declares a field `scale`:

```js
// a.js
class Meter { constructor(n) { this.n = n; } }
Meter.prototype.scale = function (x) { return x * this.n; };
const call = (o, x) => o.scale(x);
export function run() { try { return String(call(new Meter(2), 5)); } catch (e) { return e.message; } }
// b.js
class Reading { constructor() { this.scale = 3; } }
export function other() { return new Reading().scale; }
// main.ts
import { run } from "./a.js";
import { other } from "./b.js";
console.log(run(), other());
// Node: 10 3    compiled (native lane): o.scale: this method on a compiled value is not supported yet 3
```

Without `b.js` the compiled program prints `10`. In the gate, `dyn-class-prototype-call-receivers` and `dyn-class-later-boxed-method-call` failed this way beside `js-number-reads-untyped-receivers` and `js-number-reads-after-bag-delete` (native, native-any and production lanes).

**3. native-any lanes: a class declared outside the entry module reaches JavaScript as `Object`.** V8's circular-structure message names the constructor of each object on the cycle:

```ts
// lib.ts
class Node2 { next: any = null; }
const n1: any = new Node2(), n2: any = new Node2(); n1.next = n2; n2.next = n1;
try { JSON.stringify(n1); } catch (e: any) { console.log(e.message.split("\n")[1]); }
export {};
// main.ts: import "./lib.ts";  (or await import("./lib.ts"))
// Node: --> starting at object with constructor 'Node2'    compiled: --> starting at object with constructor 'Object'
```

Compiled as the entry, `lib.ts` prints `Node2`. This is why `host-handles-json-circular` differs in a domain (native-any, production and native-sim lanes).

**4. Native lanes: a statically compiled CommonJS package behaves differently when its importer is loaded through `import()`.** `npm-cjs-module-wrapper` (npmStatic `cjswrap`) prints `function 3 3 true,umd,8,6,list+sum,true` as the entry and through a static import, but loaded with `await import("./npm-cjs-module-wrapper.ts")` the compiled program throws `the export 'add' has no value untyped code can hold`. `npm-cjs-module-object` loaded the same way does not compile (`namespace objects as first-class values (access 'CST' members directly: CST.<member>) are not supported yet`).

**5. Engine lane: `Reflect.get` on an untyped class instance and a class with a function-typed field cannot share a program.**

```ts
class Box { cb: (() => number) | undefined = undefined; }
const b = new Box(); b.cb = () => 1; console.log(b.cb?.());
class Point { x = 1; }
const v: any = new Point();
console.log(Reflect.get(v, "x"));
// engine lane: compile error "wasmgc backend does not support marshalling classval to JavaScript (in %dyn.class.keys...) yet"
```

Either half compiles and runs as Node does. In the gate, `reflect-get-class-instance` failed to compile beside `narrowing-stale-property` and several other class fixtures; in the full run of the current design (synchronous domains hold more class fixtures) the same error stopped 50 engine domain compiles, and 12 cases that compile alone were found by halving and judged alone (among them `dyn-object-rest`, `js-forin-propbag`, `js-error-subclass-fields`, and `record-normalized-literal-key-order` beside `lit-type-lie` and `literal-method-this-js`).

**6. Engine lane: two generator programs that compile alone do not compile together.** A program importing `generator-dyn-facade.ts` (an untyped generator called through an object property, iterated with an early `break`) and `generator-object-literal.ts` (a typed generator method that crosses to the page as an iterator facade) fails with `wasmgc backend does not support generator channel converted to engine dyn (in %dyn.generator.call…)`; each compiles and passes alone, and the native and production lanes compile both together:

```ts
import "./generator-dyn-facade.ts";
import "./generator-object-literal.ts";
```

The gate meets this as a domain that does not compile and splits it in halves, so both cases are still judged in a domain.

**7. `long-call-chains` compiles in tens of seconds, and costs more inside a larger program.** Its header says the chains compile in linear time. Alone it took 38 to 61 s per lane in the full run (production, dev and release builds, 61 s), the slowest case of every lane by a factor of two; in a domain of 37 cases it added about 34 s to the domain's compile (the same domain without it: 3.7 s). It is kept alone.

**8. Release builds here run `wasm-opt.js`.** The compiler uses the native wasm-opt 133 only on darwin-arm64 (`vendor/binaryen-133/arm64-macos`); on this machine it runs the vendored wasm32 build in Node, which took 79 % of a production release compile (2.2 s of 2.8 s per small fixture, sampled). Production-lane times here therefore overstate what the Mac spends. (Since 2026-12-23 Linux x86_64 uses the native tool when `vendor/binaryen-133/fetch-wasm-merge.sh` has fetched it, with the same output; the times in this report were taken without it.)

**9. Fixtures that compile alone and not beside one other fixture.** `domain-bisect.mjs --compile` found the smallest set of neighbours for each case the full run sent alone because its domain did not compile:

- `record-normalized-literal-key-order` beside `union-arm-field-write` (native lanes): `union conversion has no unambiguous layout mapping: expected '({ x: number; y: number; z: null | undefined } | …)[]', got '(m4.Point | m4.Vector2 | { x: number; y: number } | …)[]'`. Its domain of 39 failed with another message placed in the same fixture (`assignment to the getter-only property 'y' is not supported yet`). One fixture's object literals with `x` and `y` and the other's classes `Point` and `Vector2` meet in one layout decision.
- `view-writes-kept` beside `audit-strict-eq` (native-any and production lanes): `assignment to non-variables are not supported yet`.
- `class-runtime-object-base-own-keys` beside `class-extends-page-constructor` (production, release build): the release refusal `SC1090: prototype reflection on a function-local class` is placed in the first fixture, which compiles alone; the second is refused alone with the same SC1090 (a strict release refusal both gates report). Whether the neighbour's refusal is reported in the wrong file or makes the first fixture's code refused was not determined.
- One private pair of the same kind (see the private notes).

Each reproduces with `node tests/wasmgc-browser/domain-bisect.mjs --lane <lane> --compile <case> <neighbour>`. The gate judges these cases alone (their domains name them, or halving finds them) and gets the old gate's verdicts.

These fail in both gates, the same way, on this machine; they are not caused by the gate:

- Known defects that no longer reproduce, which the gate reports as unexpected passes: `rta-dispatch-arms` and `union-many-class-arms` (engine), `rest-of-page-values` (native-any and production). Their `@known-defect` directives should go, once checked on arm64.
- `class-extends-page-constructor`, `npm-shader-defines-sort` and `npm-untyped-instance-fallback` (production): the strict release build refuses an operation the dev build compiles.
- Private fixtures: 2 in the engine lane, 4 in each of native, native-any and production, 1 in native-sim (a buffer size that may be specific to x86_64, two that need jsdom, a known defect that no longer reproduces, and one compiler failure); see the private notes.

## 8. Overlap

`gate-overlap.mjs` compiled every fixture a lane runs (dev builds, batch programs of 40 as `gate.mjs` makes them) under V8's precise block coverage of the compiler's own JavaScript, and recorded the compiler blocks each fixture's compile executed. Measured:

| Lane | Fixtures compiled | Compiler blocks executed | Identical coverage | Coverage inside another fixture's | Time |
| --- | --- | --- | --- | --- | --- |
| engine | 1,170 | 49,554 | 0 groups | 2 fixtures | 761 s (while other measurements ran) |
| native | 1,624 | 67,161 | 0 groups | 4 fixtures | 1,478 s (while other measurements ran) |

No two fixtures take the same compiler paths. Where one fixture's paths lie inside another's, the two still check different things:

- `r2-record-freeze` inside `r2-record-delete` (engine 3,655 of 3,656 blocks, native 5,060 of 5,062), and `r5-extensible` inside `r5-define` (native, 5,738 of 5,784): each pair compiles the same object and hands it to the page, which freezes it, deletes a field, asks whether it is extensible or defines a property on it. What they check is the runtime's answer to the page, which compiler coverage does not see.
- `dom-mirror-hosthandles-refused` (native, 44 blocks) inside several fixtures: it is a refusal of two options together, decided before most of the compiler runs; what it checks is the refusal.
- One private pair (see the private notes): the same program with and without an option.

Nothing was merged or retired. Compiler coverage says nothing about the runtime, the host adapter or the values a fixture prints, so it can only nominate candidates, and it nominated none that is a real duplicate. The time the gate spends is better cut by sharing programs (domains) than by removing fixtures: the 1,798 cases cost little each once they share a compile and a process.

## 9. Not run here

Nothing below ran in this session. Each item says why and gives the command.

- **The targets themselves.** They are set for a 10 to 12 core Mac (arm64); this machine is a 4-core x86_64 cloud machine. On the Mac, after `pnpm install && pnpm -r build`:

  ```bash
  pnpm gate                               # the quick gate
  pnpm gate:full                          # the full gate (browser lanes, units, corpus, Electron suites with --electron)
  node scripts/gate.mjs --full --no-cache # the full gate with no cached run
  ```

  and, to time the old gate against it on the same commit, each lane of `node tests/wasmgc-browser/gate.mjs --all` (`--dyn native`, `--dyn native --native-any`, `--production`, `--native-sim`, and `--full` for release builds).
- **The native corpus** (`tests/harness/differential.test.ts`, about 2,200 programs). It needs the LLVM codegen helper and the runtime pack for the host, built with LLVM 22 and Zig 0.16.0; this machine's network allows neither `apt.llvm.org` nor `ziglang.org`, so neither could be installed. `scripts/gate.mjs --full` runs it where both exist, and lists it as not run (with the build command) where they do not. On the Mac:

  ```bash
  pnpm --filter @scriptc/llvm-darwin-arm64 build:native
  pnpm --filter @scriptc/runtime-darwin-arm64 build:native
  ```

- **`untyped-page`** (the DOM as untyped JavaScript uses it, on the native page against what Electron recorded), macOS only:

  ```bash
  pnpm build && node native/host/scripts/build-electron-host.mjs
  node tests/untyped-page/run.mjs
  node tests/untyped-page/run.mjs --small
  ```

- **`webgpu-page`** (WebGPU pixels on the native page against Electron), macOS only, after the same build:

  ```bash
  node tests/webgpu-page/run.mjs --electron=<electron binary>
  ```

- **`electron-gen`, native** (an Electron app as one native executable), macOS only, after the same build:

  ```bash
  node tests/electron-gen/run-native.mjs --electron=<electron binary or package dir>
  ```

- **`electron-gen`** (the same app compiled and run in Electron). It runs on Linux under `xvfb-run` too, but the `electron` package is not installed here. `pnpm gate:full --electron=<binary>` runs it.
- **Fixtures that need jsdom** (two private fixtures; see the private notes): jsdom resolves from beside the checkout, where it is not here; both gates fail them the same way.
- **`pnpm test:sandbox`** (the Vercel Sandbox lanes of the vitest suites): no Sandbox credentials here.

## 10. Tools

- `tests/wasmgc-browser/domain-gate.mjs`: the browser gate with domain programs.
- `tests/wasmgc-browser/domain-plan.mjs`: which cases share a program and why the others do not; `domain-alone.json` beside the fixtures keeps cases alone that were found to behave differently merged, each with its reason.
- `tests/wasmgc-browser/gate-check.mjs`: the per-fixture judging that `gate.mjs` and `domain-gate.mjs` share.
- `tests/wasmgc-browser/gate-cache.mjs`: the caches and their keys.
- `tests/wasmgc-browser/domain-hits.mjs`: compares the functions each case enters merged and alone.
- `tests/wasmgc-browser/domain-bisect.mjs`: the smallest set of neighbours beside which a case differs or fails to compile.
- `tests/wasmgc-browser/compare-receipts.mjs`: verdicts of two receipts, case by case.
- `tests/wasmgc-browser/replay-fixes.mjs`: undoes past fixes and runs both gates on their fixtures.
- `tests/wasmgc-browser/gate-phases.mjs`: where a fixture's time goes, phase by phase.
- `tests/wasmgc-browser/gate-overlap.mjs`: fixtures that execute the same compiler code.
- `scripts/gate.mjs`: the one command.
