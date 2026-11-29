# Scene benchmark

A CPU-side benchmark of three 3D libraries from npm, unmodified: three.js (`three`), Babylon Lite (`@babylonjs/lite`) and Babylon.js (`@babylonjs/core`). Each app builds N meshes and, every frame, animates every mesh's transform, then lets the library update world matrices, cull against the camera frustum and render. The same app runs as JavaScript and compiled to WasmGC, and the measure is the frame call's script time. Rendering runs on SwiftShader in headless Chromium, so GPU time means nothing and is not measured.

- `three/app.ts`, `lite/app.ts`, `core/app.ts`: the apps (`setup(canvas, n)`, `frame(t)` answering a checksum). `entry.ts` beside each is the WasmGC build's entry, and `modules.ts` the library as the page's npm module.
- `build-js.mjs`: esbuild bundles, `out/<lib>.js` (the JavaScript lane) and `out/<lib>-modules.js` (the library for a WasmGC build that leaves it as JavaScript).
- `build-wasm.mjs <lib> [out.wasm] [--compile-packages <list> [--no-native-any]] [--dev | --fenced]`: the WasmGC build, with the scriptw package's own options (`scriptw build --browser --release`). `--compile-packages @babylonjs/lite` (or `three`) compiles the library into the module; with packages compiled in, the app's `any` values are compiled values, as the package's `--compile-packages` makes them; `--no-native-any` keeps them page values. `--fenced` is the optimized build without the release refusal of runtime fences (operations the compiler cannot lower stay traps). `--compile-packages @babylonjs/core` does not build yet (`RESULTS.md`).
- `run.mjs`: the runner (`page/` is the page). `--count` counts host calls per frame instead of timing. `--interleave` runs page p of every lane before page p + 1 of any, for A/B comparisons on a machine whose speed drifts. `--host <lane>=<file>` gives a lane another build of the host (an A/B of host code over one module).
- `class-sites.mjs`: the class-site experiment's profile. A build with `SCRIPTC_WASMGC_CLASS_SITES=record:<table.json>` notes, at each untyped member dispatcher call whose receiver is a local, the classes its receivers have; `run.mjs --class-sites-out <raw-{n}.json>` saves one run's notes (`{n}` is the mesh count); `node benchmarks/3d/class-sites.mjs <table.json> <raw.json> <profile.json>` joins them and prints how the calls spread over one-class, two-class and other sites. A build with `SCRIPTC_WASMGC_CLASS_SITES=<profile.json>` tests each hot site's usual classes first (`SCRIPTC_WASMGC_CLASS_SITES_MIN`, default 20,000 calls in the recorded run; `SCRIPTC_WASMGC_CLASS_SITES_SHARE`, default 0.2 of them per class), and `run.mjs` prints and records its guard hits and misses per frame. `SCRIPTC_WASMGC_CLASS_SITES=all` guards every such site with its dispatcher's first two classes, a correctness mode for the gate. The compile option `experimentalClassSites` takes the same values (a profile path relative to the entry); each build writes `<module>.class-sites.json` with its mode, profile name and sha256 and what it guarded, and `run.mjs` copies it into the receipt (`builds`). `tests/wasmgc-browser/record-class-sites.mjs <program.ts> <profile.json>` records a small program's profile the way the gate runs it, for a fixture's `// @options: {"experimentalClassSites": …}`.
- `lite-game/`: a Babylon Lite scene shaped like a game frame: a camera that moves every frame, one box in ten animated with mixed position, rotation and scaling writes, one in five parented. `lite-tree/`: the boxes in parented chains of 8.
- `lite-mat/`: a Babylon Lite app whose frame is `n` calls of the library's public `multiplyMat4` (each allocates its result through the library's own allocator), with one camera in the scene: what an app pays to call the library's matrix math.
- `profile.mjs`: a CPU profile of one lane's timed frames, the top functions by self and inclusive time (`--callees <function>` splits one function's time by what it calls, `--callers <function>` its self time by who calls it). A WasmGC build keeps its function names with `SCRIPTC_WASMGC_NAMED=1`.

```console
$ (cd benchmarks/3d && npm install)
$ node benchmarks/3d/build-js.mjs
$ node benchmarks/3d/build-wasm.mjs three && node benchmarks/3d/build-wasm.mjs lite && node benchmarks/3d/build-wasm.mjs core
$ node benchmarks/3d/run.mjs --js three=benchmarks/3d/out/three.js --wasm three.wasm=benchmarks/3d/out/three.wasm --modules three.wasm=benchmarks/3d/out/three-modules.js
```

Babylon Lite compiled into the module:

```console
$ node benchmarks/3d/build-wasm.mjs lite benchmarks/3d/out/lite-in.wasm --compile-packages @babylonjs/lite
$ node benchmarks/3d/run.mjs --js lite=benchmarks/3d/out/lite.js --wasm lite.in=benchmarks/3d/out/lite-in.wasm
```

three.js compiled into the module:

```console
$ node benchmarks/3d/build-wasm.mjs three benchmarks/3d/out/three-in.wasm --compile-packages three
$ node benchmarks/3d/run.mjs --js three=benchmarks/3d/out/three.js --wasm three.in=benchmarks/3d/out/three-in.wasm
```

The results are in `RESULTS.md`.
