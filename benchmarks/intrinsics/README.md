# Intrinsic library benchmarks

Nine small programs that exercise the intrinsic libraries ([docs/intrinsics.md](../../docs/intrinsics.md)) on real-app workloads. Each runs on every lane, and the results lines must match.

| App | Library | Workload |
|---|---|---|
| `hash` | int | xxHash32, CRC-32 (4 MiB) and xxHash64 (64 KiB, bigint) over generated text |
| `qoi` | int | QOI image encode and decode, 512×512 RGBA |
| `lz4` | int | LZ4 block compress and decompress, 2 MiB of text |
| `bitset` | int | sieve to 4 million, popcount, set-bit iteration, intersections |
| `physics` | math | 320 discs, 400 frames, swirl, drag, collisions; state hashed by bits |
| `snapshot` | layout | world-snapshot delta codec, 2000 entities, 300 ticks, packet sizes |
| `particles` | layout | 20000 particles written in place into a 32-byte GPU vertex layout |
| `f16-mesh` | f16 | a 160000-vertex mesh packed to binary16 and back |
| `blur` | atomics | a tiled box blur as a job system: bands claimed from an atomic counter |

Each app has `baseline.ts`, the work in plain TypeScript, and `main.ts`, the same work with the library. The lanes are:

- `js`: `node baseline.ts`;
- `js+fallback`: `node main.ts`, the libraries' plain-JavaScript bodies;
- `wasmgc-base` and `wasmgc`: both compiled to WasmGC (release) and run under Node;
- `native-base` and `native`: both compiled with the LLVM backend for this machine.

Two apps add lanes in `lanes.mjs`. `f16-mesh` runs the package's engine entry. `blur` adds the thread lanes, each run three times (the median is recorded):

- `js 4 workers`: `workers.ts`, four `worker_threads` over `SharedArrayBuffer`s;
- `js threads=off (task ring)`: `threads.ts`, the task ring's owner-thread drain;
- `wasmgc threads=shared 1|2|4`: `shared.ts` built with `capabilities: "threads=shared"` (the switch `scriptw build --capabilities threads=shared` passes), so it imports a shared `env.memory` and its exported functions are the calls. The host loader's `startWasmGcThreads` runs one instance per worker thread on one shared `WebAssembly.Memory`, with the buffers placed by `shared-layout.mjs` and the rounds driven by `threaded.mjs`;
- `wasmgc threads=shared chromium 1|2|4`: the same module in headless Chromium, cross-origin isolated, with `startWasmGcThreads` starting one module Worker per thread (needs Playwright, resolvable from here or through `NODE_PATH`);
- `native threads 1|2|4`: `shared.ts` built as a thread-instanced library (`native-shared.json`), linked with `native-host.c` (pthreads, one runtime instance per thread; needs `clang`, or `CC`).

The lanes can also run on their own:

```console
$ node benchmarks/intrinsics/blur/workers.ts 4
$ node benchmarks/intrinsics/common/threads-run.mjs benchmarks/intrinsics/blur <shared.wasm> 4 <file URL of packages/compiler/dist/backend/wasmgc/host.js>
$ node benchmarks/intrinsics/common/threads-browser.mjs benchmarks/intrinsics/blur <shared.wasm> 4 packages/compiler/dist
$ ./native-host 4
```

The builds: `shared.wasm` from `compile(shared.ts, { outputKind: "wasmgc", release: true, capabilities: "threads=shared" })` (`common/threads.mjs`), and `native-host` from `compileLibrary` over `native-shared.json`, then `clang -std=c11 -O2 -pthread native-host.c <archive> -lm`.

`discover.mjs` runs kernel discovery (`docs/intrinsics.md`, "Kernel discovery") on each app's `baseline.ts` and `main.ts`: every loop, with whether a WGSL kernel could compute it and its trips over one run (`node benchmarks/intrinsics/discover.mjs [--apps hash,qoi] [--out <file>.json]`).

`shadow.mjs` builds each app for the browser with the shadow lane and runs it in Chromium on the machine's GPU (`docs/intrinsics.md`, "Kernel discovery"). Every accepted loop whose output the CPU reads runs beside its kernel. Per kernel it prints the comparisons and three times, as medians with their spread: the shadow runs' submit-to-mapped time in the program, the round trip of the kernel's last run replayed one at a time after the program ends, and the CPU loop's time. The program time is an upper bound, because its map callbacks wait for the program to yield. The replay is the time a program waiting on the GPU would see. `node benchmarks/intrinsics/shadow.mjs [--apps particles,bitset] [--program main.ts] [--replays 20] [--out <file>.json]` (Playwright through `NODE_PATH`).

`electron.mjs` runs the single-thread lanes (`js`, `js+fallback`, `wasmgc-base`, `wasmgc`) and the threaded lanes in every layer of an Electron app: this Node, Electron as Node, the main process, a utility process, a worker_thread, a renderer's page thread and its module Worker. It also times the boundaries an app's data crosses between them. Results and the guidance they give are in [ELECTRON.md](ELECTRON.md): `node benchmarks/intrinsics/electron.mjs [app ...] [--runs=3] [--counts=1,4] [--layers=<list>] [--js-flags=<v8 flags>] [--show]` (Electron through `--electron`, `ELECTRON` or `NODE_PATH`; receipts in `receipts/electron/`).

`kernel-tuning/` measures the kernel lane on the machine's GPU against the WasmGC CPU lane, run by run (`node benchmarks/intrinsics/kernel-tuning/run.mjs --out receipt.json`).
- The kernels: an exact integer hash (8 and 64 rounds) and the particles update, each at workgroup sizes 32 to 256.
- The modes: `copy` (every run uploads and copies its result back) and `resident` (resident bindings, one readback per repetition).
- The loader's upload and bind-group options, and timestamp queries for each pass's time on the device.
- Each page waits until the machine is quiet (load, other benchmark or test processes) and records what it saw. `--capabilities views=fixed:N` builds with a fixed memory, whose buffer WebGPU takes as it is.

Inputs are generated inside each program (`common/input.ts`), so every lane reads the same bytes and no data files are needed. The layout apps' view classes are generated by the layout library: `node snapshot/gen.mjs` and `node particles/gen.mjs` rewrite `entity.gen.ts` and `vertex.gen.ts`.

```console
$ node benchmarks/intrinsics/run.mjs            # every app; writes receipts/<app>.json
$ node benchmarks/intrinsics/run.mjs hash --no-native
$ node benchmarks/intrinsics/results.mjs        # RESULTS.md from the receipts
$ node benchmarks/intrinsics/run.mjs --threads  # only the threaded lanes; writes receipts/threads/<app>.json
```

`--threads` runs the threaded lanes of every app that has a threaded program, `<app>/threaded.mjs`. That file names the `threads=shared` program, optionally its shared memory's size and a threaded JavaScript reference lane, and drives a run through what `startWasmGcThreads` answers (`common/threads.mjs` describes the interface). The WasmGC lanes run on 1, 2 and 4 workers under Node and in Chromium (`--no-browser` skips Chromium). Beside them run `js (median)`, the app's `baseline.ts` run the same way, and the reference lane. The printed table labels each lane with its thread count, the median of three runs, the ratio to `js (median)`, the module size and whether its result lines match. `blur`, `f16-mesh`, `bitset`, `hash` and `particles` have threaded programs. Each comes with `workers.ts`, the same split on JavaScript `worker_threads`, which is its reference lane. An app's `threaded.mjs` may name the time line its lanes compare: `hash` compares `time.crc32`, the part it splits.

The harness needs a built workspace (`pnpm -r build`). The native lanes also need the LLVM helper and the runtime pack built for the machine (AGENTS.md: the `@scriptc/llvm-<platform>` and `@scriptc/runtime-<platform>` `build:native` scripts).

Licences: the ports follow public specifications and permissively licensed reference implementations, named in each file's header: xxHash (BSD-2-Clause), LZ4 (BSD-2-Clause), QOI (MIT) and CRC-32 (public-domain technique). The code here is original and Apache-2.0, like the rest of the repository.

[RESULTS.md](RESULTS.md) has the latest receipts.
