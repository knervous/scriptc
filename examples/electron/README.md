# scriptw in Electron

A small Electron app with its compiled code in the layers where measurement put it ([benchmarks/intrinsics/ELECTRON.md](../../benchmarks/intrinsics/ELECTRON.md)):

| Layer | Runs | Why there |
|---|---|---|
| Renderer, module Workers | the blur (`benchmarks/intrinsics/blur/shared.ts`, threads=shared) | The image belongs to the window. The work stays beside the data, in one shared memory, so nothing is copied between processes. The page's thread only awaits, so it keeps drawing. |
| Utility process, worker_threads | the CRC-32 split of the hash (`benchmarks/intrinsics/hash/shared.ts`, threads=shared) | Background work that no window owns. A utility process shares memory without COOP/COEP, and the data never leaves it (the module fills its corpus, as a file read would). |
| Main process | nothing | It is the UI thread of every window. It serves the app, starts the utility process and hands the window a direct `MessageChannelMain` port to it. |

Both modules are one artifact each for every process: `--targets electron>=44` is Chromium 152, which Electron 44's Node also runs on, so no compat variant is built. The renderer is cross-origin isolated because the app serves itself from a privileged `app://` scheme that answers with COOP and COEP. Its Content-Security-Policy allows `'wasm-unsafe-eval'` and nothing else beyond `'self'`.

```console
$ pnpm -r build                       # the workspace, once (from the repository root)
$ node examples/electron/build.mjs    # dist/blur.wasm and dist/hash.wasm
$ cd examples/electron && electron .  # Electron 37 or later; --smoke prints both paths' results and quits
```

`electron` is not a dependency: run any Electron 37 or later (`npx electron@44 .`, or the binary directly). `--shot=<file.png>` runs the smoke with the window shown and saves it.

Measured on Electron 44.4.3 (Apple M2 Pro), the second run of each, with pools warm:

| Path | 1 worker | 4 workers |
|---|---|---|
| Renderer blur (8 rounds, 1024×768) | 74.9 ms | 16.9 ms |
| Utility CRC-32 (8 rounds, 4 MiB) | 116.7 ms | 28.5 ms |

The page drew frames through both: its thread was free while the workers ran.

In an app built from npm, the scheme's `/scriptw/` path serves the `scriptw/host` package's files rather than this repository's `packages/compiler/dist`. The kernels' JavaScript drivers (`threaded.mjs`, `shared-layout.mjs`) place the buffers in the shared memory and run the rounds. An app writes its own.
