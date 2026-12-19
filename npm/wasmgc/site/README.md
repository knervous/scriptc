# scriptw demo site

The scriptw demo site. Each example is built twice, from the same code: once as the JavaScript a browser normally gets, and once compiled to WebAssembly by scriptw, after `scriptw project-gen` has learned its types from a run. A page switches between the two builds (JS | WASM) and times both the same way.

## Examples

| Example | What it runs | WebAssembly build |
|---|---|---|
| Plain DOM | the table app with the browser's own DOM calls | the bundle, compiled |
| LUI | the table app in `@scriptw/lui`, its view in JSX | the example's TypeScript (TSX), typed |
| Solid | the table app in Solid (JSX through `babel-preset-solid`) | the bundle, compiled |
| Preact | the table app in Preact | the bundle, compiled |
| React | the table app in React 19 | the bundle, compiled |
| Vue | the table app in Vue 3 (render functions) | the bundle, compiled |
| Babylon Lite + LUI | a WebGPU field of thin-instanced cubes under an orbit camera, with a LUI control panel in JSX | the example's TypeScript, with `@babylonjs/lite` compiled in from npm (`npmStatic`) |
| Babylon Lite Cube Field (SIMD) | up to 40,000 spinning cubes whose matrices are recomposed each frame with `scriptw/math3d`'s batched products (120,000 a frame) | the same, the batches in four f32 SIMD lanes |
| three.js Accretion Disk (SIMD) | up to 100,000 metal shards orbiting a glowing core in three.js's WebGPU renderer (`three/webgpu`), lit by an environment map the code builds from emissive panels; every shard's matrix recomposed each frame with two batched products (200,000 a frame) | the example's TypeScript, with `three` compiled in from npm (`npmStatic`) less its WebGL fallback (`examples/three/webgpu-only.intrinsics.json`, a class project-gen lists as never run), the batches in four f32 SIMD lanes |
| ThreeNative Engine Swarm | up to 5,000 meshes circling a torus knot, drawn by [ThreeNative](https://github.com/ThreeNativeHQ/threenative-engine)'s engine module (its C++ renderer compiled to WebAssembly, drawing through WebGPU) in both builds; the JS build runs the scene on ThreeNative's own JavaScript facade | the example's TypeScript compiled against classes generated from ThreeNative's catalog (`scripts/bindings/generate.mjs`) and linked with the engine module: calls go wasm to wasm through a small C shim, and positions and rotations are written in the engine's memory (`examples/threenative/link.mjs`) |

The table apps share `examples/shared/rows.ts` (seeded rows, the same operations in every framework). Each page ends with its example's source (the entry and the files it imports), highlighted at build time by `src/highlight.mjs`.

## Builds

`npm run build` (`build.mjs`) writes `dist/`:

- esbuild bundles each example once (production, minified). JS mode serves that bundle.
- WASM mode serves a scriptw release build made in two steps, as the scriptw package documents for any app:
  1. `scriptw project-gen` with the migration assistant (`migrate: "assume"`, `apply: "overlay"`): a recording build of the program runs in headless Chrome, explored until no new code is reached, and the types it saw become typed copies of the modules (each edit kept only where the program still type-checks). Output in `.build/profiles/<id>/`, with `report.html` and `assistant.json`. Types come from installed packages only (`types: "installed"`, no network). The profiles are regenerated, not committed: a run whose inputs are unchanged does nothing.
  2. The release build with that directory as its profile (`scriptw build --profile`): no runtime fences, optimized by wasm-opt -O2. The build reads the compiler's own record of the wasm-opt run (`app.wasm.manifest.json`) and refuses any module that was not optimized at -O2, and refuses a profile whose typed copies are stale.
- Each page shows what project-gen did for its example, measured: the typed edits it applied and the program's own dynamic sites as written and with them (the compiler's count, without the code it generates for untyped reads), or that nothing changed and why. The assistant keeps edits only when they lower that count.
- `--before` also builds the plain release build (no project-gen) into `examples/<id>/before/`; the page then links it (`?mode=before`) and shows its size. `--no-project-gen` makes the plain build the page's WebAssembly build.
- Modules ship gzipped (`app.wasm.gz`); the page unpacks them with the browser's `DecompressionStream`, so the download is the gzip size on any host.
- `node build.mjs --only <id>` rebuilds one example and keeps the rest.

The compiler comes from this repository (`packages/compiler/dist`): build it first (`cd packages/compiler && npm run build`).

The ThreeNative example also needs a clang that targets wasm32, and wasm-ld (Homebrew's `llvm` and `lld`, or `CLANG` and `WASM_LD`), to build its shim. It runs ThreeNative's published engine module from the `threenative` package unchanged, and uses `vendor/tn_abi.h` and a subset of ThreeNative's catalog (MIT, `examples/threenative/vendor/LICENSE`). Project-gen does not run on it: the scene is typed TypeScript, and the recording build cannot load the engine. `?count=500|2000|5000` sets the meshes, and `?t=<ms>` holds the scene at one time, for comparing the two builds' pictures.

## What a page measures

`src/shell.ts` is the page's own script, the same in both modes:

- **Load:** the download (gzipped), fetch (and unpack), compile and instantiate (WebAssembly only), and running the example's top level.
- **Operations:** each button or row click, timed from the click to the painted frame that shows it; the median of the runs. Run all clicks through a fixed sequence three times.
- **Frames:** the frame interval and rate, and the example's own per-frame work when it reports it (`__scriptwReport("update", ms)`: the 3D examples' per-frame math).

`bench.mjs` reads the same numbers in headless Chrome: a UI example's operations, or a 3D example's frame interval and per-frame math after `--seconds` (with `--set <id>=<button>` to pick a setting first), alternating the builds (`--modes js,wasm,before`).

## The project-gen walkthrough

`/project-gen/` walks through one real run of `project-gen`, `migrate` and `build --profile` on the legacy program in `project-gen/legacy/` (six ES5-style modules), with the program and its TypeScript copies in the source viewer. The page renders `project-gen/walkthrough.json`; `node project-gen/regen.mjs` reruns the commands (it needs Chrome, so the site build does not) and rewrites it. The build warns when the JSON is stale: another scriptw version, or a changed program.

## Local preview

```console
$ npm install
$ npm run build
$ npm run serve          # http://localhost:4810, with the COOP/COEP headers the pages need
```

WebGPU needs a secure origin: use localhost, not a LAN address.

## Deploy

`wrangler.toml` publishes `dist/` as a static-assets Worker (no Worker code, bindings or secrets); add a custom domain under `routes`. After `npx wrangler login`:

```console
$ npm run deploy
```

`src/_headers` sets COOP/COEP on every page and the content type of the gzipped modules.
