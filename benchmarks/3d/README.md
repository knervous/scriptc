# Scene benchmark

A CPU-side benchmark of three 3D libraries from npm, unmodified: three.js (`three`), Babylon Lite (`@babylonjs/lite`) and Babylon.js (`@babylonjs/core`). Each app builds N meshes and, every frame, animates every mesh's transform, then lets the library update world matrices, cull against the camera frustum and render. The same app runs as JavaScript and compiled to WasmGC, and the measure is the frame call's script time. Rendering runs on SwiftShader in headless Chromium, so GPU time means nothing and is not measured.

- `three/app.ts`, `lite/app.ts`, `core/app.ts`: the apps (`setup(canvas, n)`, `frame(t)` answering a checksum). `entry.ts` beside each is the WasmGC build's entry, and `modules.ts` the library as the page's npm module.
- `build-js.mjs`: esbuild bundles, `out/<lib>.js` (the JavaScript lane) and `out/<lib>-modules.js` (the library for a WasmGC build that leaves it as JavaScript).
- `build-wasm.mjs <lib> [out.wasm] [--compile-packages <list> [--no-native-any]] [--dev | --fenced]`: the WasmGC build, with the scriptw package's own options (`scriptw build --browser --release`). `--compile-packages @babylonjs/lite` (or `three`) compiles the library into the module; with packages compiled in, the app's `any` values are compiled values, as the package's `--compile-packages` makes them; `--no-native-any` keeps them page values. `--fenced` is the optimized build without the release refusal of runtime fences (operations the compiler cannot lower stay traps). `--compile-packages @babylonjs/core` does not build yet (`RESULTS.md`).
- `run.mjs`: the runner (`page/` is the page). Once the receipt is written, it gives the browser 10 s to close, then exits. `--count` counts host calls per frame instead of timing. `--interleave` runs page p of every lane before page p + 1 of any, for A/B comparisons on a machine whose speed drifts. `--host <lane>=<file>` gives a lane another build of the host (an A/B of host code over one module).
  - `--hardware` runs on the machine's GPU. By default the SwiftShader flags give WebGL and WebGPU SwiftShader's adapter. The adapter is recorded in the receipt.
  - `--gpu-time` also times each frame until the device has finished the work it queued (`onSubmittedWorkDone`), beside the frame call's script time, and reports that wait for an empty queue as the floor.
  - `--kernels <lane>=gpu|verify|cpu` serves a WasmGC lane's kernel sidecars through a kernel host that takes the program's own device (`useKernelDevice`). `verify` checks every GPU run against the CPU reference. Between its two warmups the page waits for the kernels' pipelines, so every timed frame stays on one lane; every lane runs the same frames, so checksums compare.
- `class-sites.mjs`: the class-site experiment's profile. A build with `SCRIPTC_WASMGC_CLASS_SITES=record:<table.json>` notes, at each untyped member dispatcher call whose receiver is a local, the classes its receivers have; `run.mjs --class-sites-out <raw-{n}.json>` saves one run's notes (`{n}` is the mesh count); `node benchmarks/3d/class-sites.mjs <table.json> <raw.json> <profile.json>` joins them and prints how the calls spread over one-class, two-class and other sites. A build with `SCRIPTC_WASMGC_CLASS_SITES=<profile.json>` tests each hot site's usual classes first (`SCRIPTC_WASMGC_CLASS_SITES_MIN`, default 20,000 calls in the recorded run; `SCRIPTC_WASMGC_CLASS_SITES_SHARE`, default 0.2 of them per class), and `run.mjs` prints and records its guard hits and misses per frame. `SCRIPTC_WASMGC_CLASS_SITES=all` guards every such site with its dispatcher's first two classes, a correctness mode for the gate. The compile option `experimentalClassSites` takes the same values (a profile path relative to the entry); each build writes `<module>.class-sites.json` with its mode, profile name and sha256 and what it guarded, and `run.mjs` copies it into the receipt (`builds`). `tests/wasmgc-browser/record-class-sites.mjs <program.ts> <profile.json>` records a small program's profile the way the gate runs it, for a fixture's `// @options: {"experimentalClassSites": …}`.
- `lite-game/`: a Babylon Lite scene shaped like a game frame: a camera that moves every frame, one box in ten animated with mixed position, rotation and scaling writes, one in five parented. `lite-tree/`: the boxes in parented chains of 8.
- `lite-mat/`: a Babylon Lite app whose frame is `n` calls of the library's public `multiplyMat4` (each allocates its result through the library's own allocator), with one camera in the scene: what an app pays to call the library's matrix math.
- `lite-lit/`, `lite-tree-lit/`, `lite-game-lit/`: the three box scenes, lit, for the pixel check only. Each has the same boxes and animation, with one standard material on every box and a hemispheric light. The timing scenes stay unlit.
  - Compiled in with `experimentalPageBuffersStayPage`, they draw JavaScript's pixels at 1,000 and 10,000 boxes, with `SCRIPTC_JS_NUMBER_PATHS` set or not (receipts `receipts/w3d-pixel-proof-*.json`).
  - Their uploads differ from JavaScript's in one float of a few percent of the per-mesh 144-byte buffers: a value near zero that differs by at most 2e-16. The cause is the compiled Math.sin/Math.cos, one ulp from the page's for some arguments. Engines differ among themselves too (`node tests/harness/trig-bits-probe.mjs`). Elsewhere a one-ulp difference rounds away in f32; near zero it shows.
  - `page/bench.js` answers `bench.uploadDetails()` (each buffer's label, length and digest) and `bench.uploadFloats(index)`, for finding the buffer two lanes differ in.
- `three-webgpu/`: the `three` scene on three.js's WebGPU renderer (`three/webgpu`), lit with a hemisphere light and one standard material, so it draws in JavaScript and compiled. Build it with `--compile-packages three --intrinsics recipes/three-webgpu.intrinsics.json`: the recipe leaves out the WebGL fallback (`WebGLBackend`), the first of the unused classes `scriptw project-gen` lists for this scene.
- `lite-billboard/`: a Babylon Lite scene of `n` camera-facing billboards (cutout blend, one draw) 4,000 km from the world origin, drawn with the engine's floating origin (`useHighPrecisionMatrix` and `useFloatingOrigin`), and a camera that orbits them every frame. Because the camera moves, every frame the library re-bases each billboard against the camera and uploads the whole instance buffer.
- `recipes/lite-billboard.intrinsics.json`: an opt-in recipe that substitutes `uploadBillboardInstances` with `recipes/lite-billboard.ts`. The library is not modified.
  - On the CPU lane (no kernel host, no device yet, or under the build's equivalence check) the substitute is the library's algorithm, so the entry is `exact`. The build checks it against the library's function on generated inputs, the device's `queue.writeBuffer` calls included.
  - On the GPU lane the re-base is a `scriptw/kernel` kernel over resident bindings (`docs/intrinsics.md`, "Resident bindings"). The inputs are uploaded only when the system's version changes. The output never comes to the CPU: it is copied on the device into the instance buffer the library draws from.
  - The f64 anchors and origin go to the GPU as f32 pairs, and the kernel is declared `relaxed`. Against the library's own result it is within 1 ulp, except where an anchor and the origin nearly cancel, which leaves a few nanometres (`tests/wgsl-kernels/billboard-rebase.ts`).
- `recipes/lite-billboard.auto.intrinsics.json`: the same site with no hand-written replacement. Its `uploadKernels` entry asks the build to find the loops in Babylon Lite whose output only feeds `queue.writeBuffer`, and to lower those that qualify (`docs/intrinsics.md`, "Upload kernels").
  - The build lowers `uploadBillboardInstances` by itself: it generates the kernel and mirrors the inputs as residents, versioned by the system's version.
  - It keeps the library's loop as the CPU lane, and copies the kernel's output on the device into the instance buffer.
  - `<out>.upload-kernels.json` lists every site, with why the others were refused. `upload-sites.mjs` prints the same analysis for Babylon Lite, three.js and Babylon.js without a build.
- `discover.mjs --wasm <lane>=<file> [--counts 10000] [--hardware] [--out <file>.json]`: kernel discovery (`docs/intrinsics.md`, "Kernel discovery") on a scene. It prints every loop of a WasmGC lane with whether a WGSL kernel could compute it, and its trips per frame and while the scene is built, busiest first. Build the lane with `--options '{"experimentalKernelDiscovery":"count"}'` first. A count build's frame times mean nothing.
- The check: after a count's timed pages, `run.mjs` opens one more page per lane with `check=1`, never a timed one.
  - That page records the bytes the lane hands the GPU: each GPU buffer's bytes as uploads leave them (WebGPU `writeBuffer`, mapped ranges at `unmap`, WebGL `bufferData` and `bufferSubData`), in creation order, and a digest of texture uploads. It also records the pixels one more frame draws, read from a WebGPU canvas's own texture.
  - A lane whose uploads differ from its library's JavaScript lane prints UPLOADS, and one whose pixels differ prints PIXELS, or NOTHING DRAWN if it drew only the clear colour where the JavaScript lane drew. Either fails the run (exit 1).
  - A lane served with `--kernels` is compared by its pixels only: its GPU buffers include the kernel host's, and its kernel output reaches the scene's buffers by device copies.
  - `--no-check` skips it. The `lite`, `lite-tree` and `lite-game` boxes draw no pixels even in JavaScript (no material or light), so their pixels do not compare there and their uploads do. Their lit variants (`lite-lit` and the others) draw, so their pixels compare.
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

Babylon Lite billboards, compiled in, with and without the recipe, and with the upload kernel the build finds itself, on the machine's GPU:

```console
$ node benchmarks/3d/build-js.mjs lite-billboard
$ node benchmarks/3d/build-wasm.mjs lite-billboard benchmarks/3d/out/lite-billboard-in.wasm --compile-packages @babylonjs/lite
$ node benchmarks/3d/build-wasm.mjs lite-billboard benchmarks/3d/out/lite-billboard-in-recipe.wasm --compile-packages @babylonjs/lite --intrinsics benchmarks/3d/recipes/lite-billboard.intrinsics.json
$ node benchmarks/3d/build-wasm.mjs lite-billboard benchmarks/3d/out/lite-billboard-in-auto.wasm --compile-packages @babylonjs/lite --intrinsics benchmarks/3d/recipes/lite-billboard.auto.intrinsics.json
$ node benchmarks/3d/run.mjs --hardware --gpu-time --js lite-billboard=benchmarks/3d/out/lite-billboard.js --wasm lite-billboard.in=benchmarks/3d/out/lite-billboard-in.wasm --wasm lite-billboard.recipe=benchmarks/3d/out/lite-billboard-in-recipe.wasm --kernels lite-billboard.recipe=gpu --wasm lite-billboard.auto=benchmarks/3d/out/lite-billboard-in-auto.wasm --kernels lite-billboard.auto=gpu
```

Compiled-in Babylon Lite draws its geometry only when it is built with `experimentalPageBuffersStayPage: true` (`--options '{"experimentalPageBuffersStayPage":true}'`).
- **With the option on:**
  - `lite`, `lite-tree`, `lite-game` and `lite-billboard` upload the same bytes as JavaScript at 1,000 and 10,000 meshes, with `SCRIPTC_JS_NUMBER_PATHS` set or not.
  - The billboard scene draws the same pixels: about 105,000 at 1,000 billboards and 220,000 at 10,000. Its IR GPU lane and that lane's verify lane draw them too.
  - Receipts: `receipts/w3-frame-proof-*.json`.
- **Without the option**, as below:
- In the billboard scene the check prints NOTHING DRAWN for every WasmGC lane, while the JavaScript lane draws about 105,000 pixels at 1,000 billboards.
- In `lite` and `lite-game`, the compiled-in lanes' UPLOADS differ from JavaScript's.
- Every mapped buffer these scenes create (the boxes' indices, positions, normals and UVs, the billboards' indices) is all zeros at `unmap` on the WasmGC lanes (BENCH_TRACE=1).
- The cause that remains: a page ArrayBuffer (`getMappedRange()`) is copied into compiled memory when it enters untyped code. So `new U8(buffer.getMappedRange()).set(data)`, as `createMappedBuffer` does, writes the copy, not the mapped range.
  - `tests/wasmgc-browser/fixtures/typed-array-alias-view-page.ts` pins it.
  - Views over compiled ArrayBuffers through a constructor alias do alias them now (`typed-array-alias-view-compiled.ts`).
- three.js compiled in draws the same pixels, and uploads the same bytes, as its JavaScript lane.
- So these lanes' frame times are the frame's script and GPU work without the scene's geometry. The kernel lanes' own output is checked apart from the scene, against JavaScript (`tests/harness/wgsl-kernels.test.ts`, "upload kernels").

The results are in `RESULTS.md`.
