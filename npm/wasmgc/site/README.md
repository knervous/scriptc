# scriptw demo site

The scriptw demo site. Each example is built twice, from the same code: once as the JavaScript a browser normally gets, and once compiled to WebAssembly by scriptw. A page switches between the two builds (JS | WASM) and times both the same way.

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

The table apps share `examples/shared/rows.ts` (seeded rows, the same operations in every framework). Each page ends with its example's source (the entry and the files it imports), highlighted at build time by `src/highlight.mjs`.

## Builds

`npm run build` (`build.mjs`) writes `dist/`:

- esbuild bundles each example once (production, minified). JS mode serves that bundle.
- WASM mode serves a scriptw release build: no runtime fences, optimized by wasm-opt -O2. The build reads the compiler's own record of the wasm-opt run (`app.wasm.manifest.json`) and refuses any module that was not optimized at -O2.
- Modules ship gzipped (`app.wasm.gz`); the page unpacks them with the browser's `DecompressionStream`, so the download is the gzip size on any host.
- `node build.mjs --only <id>` rebuilds one example and keeps the rest.

The compiler comes from this repository (`packages/compiler/dist`): build it first (`cd packages/compiler && npm run build`).

## What a page measures

`src/shell.ts` is the page's own script, the same in both modes:

- **Load:** the download (gzipped), fetch (and unpack), compile and instantiate (WebAssembly only), and running the example's top level.
- **Operations:** each button or row click, timed from the click to the painted frame that shows it; the median of the runs. Run all clicks through a fixed sequence three times.
- **Frames:** the frame interval and rate, and the example's own per-frame work when it reports it (`__scriptwReport("update", ms)`, the Lite example's wave math).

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
