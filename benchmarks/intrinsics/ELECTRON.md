# Electron: which layer runs what

The intrinsic benchmarks (README.md) in every place an Electron app runs code. `electron.mjs` builds each app once and runs the same bytes in each layer. Receipts are in `receipts/electron/`: the default run, plus `variants/shown/` (windows shown) and `variants/no-liftoff/` (`--js-flags=--no-liftoff`).

Machine: Apple M2 Pro, 12 cores, macOS. Electron 44.4.3 (Chromium 152.0.7977.130, V8 15.2.124.28-electron.0, Node 24.21.0). The reference is Node v26.7.0 (V8 14.6). Date: 2026-12-06.

The Mac was shared while these ran. A virtual machine and other test runs held 6 to 10 cores' worth of load, so differences under about 10% are noise. Each lane is the median of 3 runs (physics: 5). Jobs were interleaved by run, so drift spreads over every lane.

| Layer | What it is |
|---|---|
| node | Node v26.7.0, the reference |
| electron-node | Electron's binary as Node (`ELECTRON_RUN_AS_NODE=1`) |
| main | the main process: one isolate for every run, a fresh module instance per run |
| utility | a fresh `utilityProcess.fork` per run |
| worker_thread | a fresh `worker_threads` Worker of the main process per run |
| renderer | the page thread of a fresh hidden window per run: sandboxed, cross-origin isolated |
| renderer-worker | a module Worker of that page |

```console
$ node benchmarks/intrinsics/electron.mjs [app ...] [--runs=3] [--layers=...] [--counts=1,4] [--no-threads] [--no-ipc] [--show] [--js-flags=...]
```

Electron comes from `--electron`, else `$ELECTRON`, else the `electron` package. The native lanes are not here: this Mac has no LLVM helper (see run.mjs).

## Single thread

Times are milliseconds measured inside the program around the work only.

A lane's result lines must equal the node js lane's, or:

- ‡: this engine's own js lane's;
- †: the strict-math library's;
- §: the lane's own lines, the same in every layer.

The marks appear only where results depend on Math (physics). See "Math is not the same in every process" below.

**js** (baseline.ts)

| App | node | electron-node | main | utility | worker_thread | renderer | renderer-worker |
|---|---:|---:|---:|---:|---:|---:|---:|
| hash | 119 | 116 | 106 | 105 | 120 | 104 | 105 |
| qoi | 20.5 | 23.1 | 22.2 | 21.6 | 21.6 | 20.6 | 20.9 |
| lz4 | 237 | 224 | 218 | 221 | 215 | 215 | 211 |
| bitset | 105 | 90.9 | 89.2 | 91.2 | 93.6 | 67.5 | 68.5 |
| physics | 62.5 | 61.1 ‡ | 61.1 ‡ | 63.8 ‡ | 63.2 ‡ | 54.1 ‡ | 54.4 ‡ |
| snapshot | 15.5 | 15.3 | 14.4 | 15.2 | 15.0 | 14.9 | 14.8 |
| particles | 38.9 | 38.6 | 35.4 | 35.0 | 33.6 | 30.9 | 30.7 |
| f16-mesh | 16.0 | 18.5 | 16.6 | 17.5 | 19.4 | 21.7 | 20.9 |
| blur | 114 | 114 | 111 | 115 | 114 | 109 | 112 |

**wasmgc** (main.ts, with the intrinsic libraries)

| App | node | electron-node | main | utility | worker_thread | renderer | renderer-worker |
|---|---:|---:|---:|---:|---:|---:|---:|
| hash | 124 | 123 | 122 | 122 | 125 | 123 | 123 |
| qoi | 24.9 | 24.8 | 24.2 | 25.1 | 19.4 | 24.3 | 24.3 |
| lz4 | 193 | 193 | 192 | 187 | 183 | 190 | 190 |
| bitset | 99.9 | 95.9 | 99.7 | 95.5 | 71.4 | 95.5 | 98.0 |
| physics | 82.1 † | 81.6 † | 83.1 † | 84.1 † | 82.3 † | 84.5 † | 83.9 † |
| snapshot | 19.7 | 19.4 | 17.5 | 19.4 | 17.1 | 19.3 | 19.0 |
| particles | 61.4 | 58.9 | 56.8 | 59.2 | 43.9 | 57.6 | 60.1 |
| f16-mesh | 8.3 | 8.6 | 8.5 | 8.3 | 8.4 | 8.3 | 8.1 |
| blur | 67.9 | 64.7 | 67.0 | 67.6 | 50.8 | 66.0 | 66.8 |

**wasmgc-base** (baseline.ts, no libraries)

| App | node | electron-node | main | utility | worker_thread | renderer | renderer-worker |
|---|---:|---:|---:|---:|---:|---:|---:|
| hash | 185 | 182 | 173 | 174 | 169 | 173 | 172 |
| qoi | 29.5 | 37.4 | 29.1 | 28.8 | 23.0 | 28.7 | 29.2 |
| lz4 | 219 | 218 | 211 | 211 | 199 | 211 | 215 |
| bitset | 141 | 136 | 133 | 132 | 105 | 133 | 133 |
| physics | 80.6 § | 80.0 § | 79.9 § | 81.4 § | 80.8 § | 81.0 § | 81.7 § |
| snapshot | 10.2 | 10.3 | 9.2 | 10.2 | 9.1 | 9.8 | 9.9 |
| particles | 63.9 | 53.8 | 52.8 | 52.9 | 44.0 | 53.0 | 52.8 |
| blur | 151 | 155 | 150 | 149 | 151 | 150 | 151 |

The js+fallback lane (main.ts as JavaScript) is in the receipts. It follows the js lane's pattern between layers.

- **A WasmGC module runs at the same speed in every process.**
  - Main, utility, renderer and renderer-worker agree within noise for every app.
  - Electron 44 and Node 26 also agree, though their V8 releases are a year apart.
  - Showing the windows changed nothing (`variants/shown`: blur 64.4 shown vs 66.0 hidden in the renderer).
- **The exception is a worker_thread of the main process, which is faster for loop-heavy modules.**
  - Blur takes 50.8 ms there against 66–68 elsewhere, bitset 71.4 against 95–100, particles 43.9 against 57–61, and qoi 19.4 against 24–25.
  - These are close to what main and renderer reach with `--no-liftoff` (below: blur 48, bitset 71, particles 47). The worker_thread gets them without that flag's start-up cost (snapshot's base build: 9.1 ms there).
  - The cause is not established. Physics, hash and lz4 run at the same speed there as everywhere else.
- **JavaScript is faster in renderers than in Node-flavoured processes for some apps.**
  - Bitset takes 67.5 ms in a renderer and 89–94 in main, utility and worker_threads. Particles takes 30.9 against 34–35, and physics 54.1 against 61–64.
  - The other apps are even.
- **WasmGC against JavaScript, both in the renderer:**
  - faster: f16-mesh 0.38×, blur 0.61× and lz4 0.89×; snapshot's base build is 0.66×;
  - slower: qoi 1.18×, hash 1.19×, snapshot 1.30× (main.ts), bitset 1.41×, physics 1.56× and particles 1.86×.
  - Compiling code to WasmGC pays where it does typed-array arithmetic in long loops. It does not pay where V8's JIT already does well (integer loops, small accessors), and it does not pay simply because the code moved to another process.

## Threads (threads=shared)

`startWasmGcThreads` with 1, 4 and 8 workers runs on worker_threads in the Node layers and on module Workers in the renderer and its Worker. Time is the app's threaded time line.

| App, workers | node | electron-node | main | utility | worker_thread | renderer | renderer-worker |
|---|---:|---:|---:|---:|---:|---:|---:|
| blur, 1 | 67.5 | 70.1 | 67.9 | 67.1 | 68.0 | 66.2 | 66.4 |
| blur, 4 | 18.1 | 17.0 | 22.3 | 21.4 | 23.9 | 17.7 | 17.4 |
| blur, 8 | 20.3 | 33.0 | 15.1 | 15.4 | 15.6 | 14.2 | 14.8 |
| hash (crc32), 1 | 104 | 104 | 106 | 105 | 105 | 103 | 105 |
| hash (crc32), 4 | 27.1 | 28.7 | 27.1 | 26.8 | 27.0 | 26.6 | 26.9 |
| hash (crc32), 8 | 17.2 | 17.0 | 16.8 | 16.8 | 17.0 | 16.4 | 16.6 |
| bitset, 1 | 72.0 | 71.4 | 71.7 | 71.9 | 70.5 | 70.7 | 70.5 |
| bitset, 4 | 19.7 | 19.1 | 18.9 | 19.7 | 19.0 | 18.8 | 19.2 |
| bitset, 8 | 12.7 | 16.2 | 13.5 | 12.5 | 12.9 | 11.2 | 11.1 |
| particles, 1 | 49.1 | 47.4 | 47.5 | 45.9 | 45.4 | 46.2 | 45.7 |
| particles, 4 | 17.0 | 17.1 | 14.8 | 15.4 | 14.4 | 14.7 | 14.7 |
| particles, 8 | 14.8 | 16.5 | 11.2 | 11.4 | 13.1 | 11.4 | 12.4 |
| f16-mesh, 1 | 68.4 | 68.2 | 71.5 | 65.8 | 67.7 | 67.2 | 69.1 |
| f16-mesh, 4 | 18.1 | 18.8 | 16.7 | 16.7 | 17.0 | 16.6 | 16.5 |
| f16-mesh, 8 | 11.5 | 11.8 | 10.3 | 16.2 | 11.2 | 11.1 | 11.5 |

- **Every layer scales alike.** Four workers give 3.0–4.0× one worker's speed. Eight give 4.0–6.3×; the noisy cells, such as blur at 8 in node and electron-node, are background load.
- **The renderer scales as well as the Node layers.** It needs cross-origin isolation for this, which costs nothing (below).
- **Against single-thread JavaScript in the renderer:**
  - blur on 4 workers is 0.16× and on 8 workers 0.13×;
  - bitset on 8 is 0.17×;
  - hash's crc32 split on 8 is 0.20× (its JavaScript crc32 is 83 ms).

## Boundaries

A round trip of a buffer of each size, measured inside the app (median ms).

| Boundary | 64 B | 64 KiB | 1 MiB | 16 MiB |
|---|---:|---:|---:|---:|
| main ↔ worker_thread: postMessage, copy | 0.063 | 0.12 | 0.62 | 9.37 |
| main ↔ worker_thread: postMessage, transfer both ways | 0.048 | 0.046 | 0.042 | 0.050 |
| main ↔ utility: parentPort, copy | 0.046 | 0.13 | 1.10 | 20.35 |
| renderer ↔ main: ipcRenderer.invoke through contextBridge (copy) | 0.075 | 0.21 | 1.25 | 19.66 |
| renderer ↔ utility: MessagePort (MessageChannelMain), copy | 0.040 | 0.12 | 1.06 | 18.21 |
| renderer ↔ module Worker: postMessage, copy | 0.020 | 0.045 | 0.48 | 7.15 |
| renderer ↔ module Worker: postMessage, transfer both ways | 0.015 | 0.015 | 0.015 | 0.015 |
| renderer ↔ module Worker: SharedArrayBuffer flag (Atomics.waitAsync / Atomics.wait), any size | 0.010 | 0.010 | 0.010 | 0.010 |

- **Crossing a process costs about 1.1–1.25 ms per MiB, round trip, in every direction.**
  - Renderer to main through `invoke`, renderer to utility over a direct port, and main to utility all cost the same.
  - A direct `MessageChannelMain` port saves the main process the work, not time: the bytes are copied either way.
- **Staying in the process costs 0.45–0.6 ms per MiB to copy, and nothing to transfer or share.**
- **What that means at app scale.**
  - A 16 MiB round trip between processes costs 18–20 ms. That is more than the whole 4-worker blur (17.7 ms for eight rounds over a 1024×768 image).
  - A 4K RGBA frame is 32 MiB, so its round trip costs about 38 ms. For data that size the copy costs more than the compute.
  - So send work to the bytes, not bytes to the work. Hand over a path or a handle, not a buffer.

## V8 flags

`--js-flags` reaches the main process and renderers, not utility processes. The electron-node layer got the flags as arguments.

| App, lane | main | renderer | utility | worker_thread | main, `--no-liftoff` | renderer, `--no-liftoff` | utility, `--no-liftoff` | worker_thread, `--no-liftoff` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| blur wasmgc | 67.0 | 66.0 | 67.6 | 50.8 | 48.1 | 48.0 | 64.8 | 47.5 |
| particles wasmgc | 56.8 | 57.6 | 59.2 | 43.9 | 47.0 | 47.0 | 56.4 | 46.3 |
| bitset wasmgc | 99.7 | 95.5 | 95.5 | 71.4 | 71.1 | 70.9 | 95.7 | 71.6 |
| qoi wasmgc | 24.2 | 24.3 | 25.1 | 19.4 | 23.3 | 23.4 | 24.3 | 14.1 |
| f16-mesh wasmgc | 8.5 | 8.3 | 8.3 | 8.4 | 7.3 | 7.5 | 8.0 | 7.2 |
| physics wasmgc | 83.1 | 84.5 | 84.1 | 82.3 | 79.0 * | 108 | 81.9 | 80.5 |
| snapshot wasmgc-base | 9.2 | 9.8 | 10.2 | 9.1 | 33.5 | 32.7 | 10.2 | 8.1 |
| hash wasmgc-base | 173 | 173 | 174 | 169 | 188 | 188 | 176 | 180 |

\* The main process's three physics runs took 108, 79 and 79 ms. Its isolate reuses the code it compiled for the same bytes, so only the first run paid for compiling without Liftoff. Every other layer starts fresh for each run.

- **`--no-liftoff` is not a free win.**
  - It speeds up long hot loops by 15–30%: blur, particles and bitset.
  - It slows modules whose run is short beside their compile time: snapshot base about 3.4×, physics 1.3×, hash base 1.09×.
  - Measure the app's own workload before shipping the flag. A long-lived process that reuses its modules pays the cost once.
- **A tiering budget had no effect.**
- **`--no-wasm-lazy-compilation` hangs.** `WebAssembly.compile` never settles in Electron 44's Node realms (main, worker_threads, `ELECTRON_RUN_AS_NODE`). Do not use it.

## Math is not the same in every process

physics calls `Math.sin`, `Math.cos`, `Math.atan2`, `Math.exp` and `Math.pow`, and prints state hashes. Each kind of code gave its own answer:

| Code | State hashes | Where |
|---|---|---|
| JavaScript, Node 26.7 (V8 14.6) | `726ad76c 8abcbef8 31ac0a8a de0e2cd3` | node |
| JavaScript, Electron 44 (V8 15.2) | `8e163c81 fd3edfec 228d2889 4ae69f89` | every Electron layer |
| The strict-math library (main.ts: js+fallback and wasmgc) | `b92cc968 c3416bc8 e97dc6b5 51db6ee6` | every layer, every engine |
| WasmGC without the library (in-module fdlibm, math=fast) | `5b8621f6 870acbf1 5ff785ab 908ea190` | every layer, every engine |

Within one Electron app every process shares V8 15.2, so engine Math agrees across its processes. It does not agree with a server on another Node, nor with the same app's next Electron major. For results that must match across machines and releases, use compiled code or the strict-math library, never engine Math in JavaScript. Examples are a lockstep simulation, a content hash computed from floats, or a bake checked against a CI build.

## What goes where

| Work | Layer | Why |
|---|---|---|
| Compute on data a window owns (images, meshes, the scene, an in-memory database) | the renderer's module Workers, threads=shared | Measured as fast as any other layer, and the data is already there. The page's thread only awaits, so it keeps drawing (examples/electron: 4-worker blur in 16.9 ms with frames drawn throughout). |
| Background work no window owns (indexing, hashing, file transforms, bakes) | a utility process, with its own worker_threads | It shares memory without COOP/COEP, a crash cannot take a window down, and the data can come from disk without crossing a process. |
| Anything heavier than a dispatch | not the main process | Its thread is the UI thread of every window, and it serves every `protocol.handle` request. If it must compute, use a worker_thread, which measured fastest. |
| GPU work (the kernel lane's WebGPU path) | renderers and their Workers | Only they have `navigator.gpu` (probed). Main, utility and worker_threads do not. |
| Results that must match elsewhere | compiled code or the strict-math library, in any layer | See "Math is not the same in every process" above. |

- **One artifact covers every process.** Build with `--targets electron>=44`: no compat variant, and the same bytes run in all seven layers.
- **Cross-origin isolation is a header, not a cost.**
  - Serve the app from a privileged custom scheme whose `protocol.handle` answers with COOP and COEP.
  - Allow `'wasm-unsafe-eval'` in the Content-Security-Policy.
  - The renderer then runs threads=shared modules (docs/capabilities.md §2.1).
- **Move a computation only to get it off the page's thread or to put it next to its data.** A module is no faster in another process, and the move costs about 1.2 ms per MiB of data it has to carry.
- **Shipping every layer compiled:** `scriptw project-gen --electron` builds each layer of an app (main, utility processes, worker threads, preloads, pages) and writes the app to package with generic loaders (npm/wasmgc/README.md, "Electron apps"). It moves no layer: each layer's code stays where the app put it.

## What was not measured

- **Native code.** It would run as a sidecar executable, or as a C-ABI library behind an N-API addon in a utility process. This Mac has no LLVM helper.
  - On Linux x64 (RESULTS.md) the native lane ran at 0.32× of JavaScript on blur. Native code built from baseline.ts ran at 0.22–0.53× on particles, physics and snapshot.
  - In Electron it would add a process boundary (≈1.2 ms per MiB copied) unless the addon shares memory with its caller.
- **WebGPU kernels.**
- **Windows and Linux.** The CI lane (`.github/workflows/capabilities.yml`, job `electron`) runs the capability probe on Linux, not these benchmarks.
