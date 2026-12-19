# todometer as one native executable

[todometer](https://github.com/cassidoo/todometer) is a small Electron app: a to-do list with a meter of what is done, built with React and electron-vite. It is by [Cassidy Williams (cassidoo)](https://cassidoo.co) and MIT licensed. This example builds its release v3.0.3 (commit `0769fb0`) into one native executable with `scriptw project-gen --electron --native`: the main process, the preload and the React page are compiled by scriptw's LLVM backend and linked with scriptw's own native host. Electron, Chromium and Node are not in it.

No todometer source is in this repository, and no binaries: you clone the app and build scriptw yourself.

What the build gives up against Electron (one process, no JavaScript engine, one page per process, …) is in [docs/electron-native.md](../../docs/electron-native.md).

## Prerequisites

- **A Mac with Apple silicon.** The native Electron host is built and checked there only.
- **Xcode or the Command Line Tools** (`xcode-select --install`): clang, the linker and a macOS SDK. The linker has to read the SDK clang builds against. A Mac whose Xcode matches its macOS needs nothing set in the environment, and CI builds these steps that way, on GitHub's `macos-15` image. If links fail with `tapi error: malformed file`, see [Troubleshooting](#troubleshooting).
- **Homebrew's `llvm@22`, `cmake` (3.24 or later) and `ninja`**, for the LLVM helper and the runtime pack: `brew install llvm@22 cmake ninja`. The helper's build finds LLVM 22 at `/opt/homebrew/opt/llvm@22`, or wherever `LLVM_DIR` points (LLVM's CMake package). `llvm@22` does not need to be on `PATH`.
- **Rust 1.97 or later, with cargo**, for the host: its wasmtime 51 needs 1.97. Install it with [rustup](https://rustup.rs) (`rustup toolchain install stable`). The host's first build downloads its crates from crates.io.
- **Node.js 24** (CI uses the release in [`.node-version`](../../.node-version)) **and pnpm 11** (CI uses 11.1.3). npm comes with Node, and installs the app's own dependencies.
- **About 15 GB of free disk:**
  - 10 GB for the host's first build (`native/host/target`);
  - about 1.5 GB for `llvm@22`;
  - about 2 GB for a Rust toolchain;
  - the rest for the workspace's `node_modules`, with the helper's and the runtime pack's builds.

## 1. Build scriptw from source

In a checkout of this repository:

```console
$ pnpm install
$ pnpm -r build
$ pnpm --filter @scriptc/llvm-darwin-arm64 build:native
$ pnpm --filter @scriptc/runtime-darwin-arm64 build:native
$ node native/host/scripts/build-electron-host.mjs --small
```

- `pnpm install` warns that it cannot link the bins of the LLVM helper and the other platforms' packages: they are not built yet, and the next steps build this machine's.
- `pnpm -r build` builds the compiler (`packages/compiler/dist`) and the rest of the workspace. It skips the packages for other platforms with an "Unsupported platform" warning.
- The LLVM helper (`packages/llvm-darwin-arm64`, under a minute) is the compiler's code generator. Its build looks for LLVM 22 at `/opt/homebrew/opt/llvm@22` (`LLVM_DIR` names another).
- The runtime pack (`packages/runtime-darwin-arm64`, about 5 minutes) is the C runtime every native program links.
- The host (`native/host`, into `native/host/target/small`) is the window, the page and Electron's APIs, with the network and WebAssembly in the archives the build links when the app's code reaches them. `--small` builds it for size: one module (fat LTO), size level z for the code no frame and no start runs. Its first build takes about 15 minutes and 10 GB of disk; later ones are incremental. Without `--small` it builds `target/release` in about 7 minutes, and the app is about 8.8 MB larger.

The command line is then `node npm/wasmgc/bin/cli.mjs` in the checkout. `node npm/wasmgc/bin/cli.mjs --version` names the checkout's commit.

## 2. Get todometer

```console
$ git clone https://github.com/cassidoo/todometer
$ cd todometer
$ git checkout 0769fb0
$ npm install
```

## 3. Record, then build

From the app's folder, with `<scriptw>` the checkout. First project-gen's record pass:

```console
$ node <scriptw>/npm/wasmgc/bin/cli.mjs project-gen --electron --native --config <scriptw>/examples/electron-todometer/record.json .
```

It builds a copy of the app that counts each function's calls and loop turns (`.scriptw/electron-native-record`) and runs it by itself in the two sessions [record.json](record.json) names: the first starts the app; the second types two to-dos, opens the menu and closes it. Each quits with Cmd+Q (a session cut off at its `ms` loses its counts). The functions that made up 99% of the counts are the hot ones, written to `.scriptw/gen/profile.json`: 6 of 2,729 in todometer. Then the build:

```console
$ node <scriptw>/npm/wasmgc/bin/cli.mjs project-gen --electron --native --bundle --small --profile .scriptw/gen .
```

`--profile` compiles the hot functions for speed and, with `--small`, the rest for size. Both runs apply the migration rules to the build's copy of the app first (`migrate exact`: edits that change no behavior; none for todometer) and log what they found.

It finds the app's layers (`src/main`, `src/preload`, the page under `src/renderer`), compiles them into one program, links it and writes it as a macOS app: `.scriptw/electron-native/todometer.app`, with the page's files inside it. The executable in it is stripped, and `todometer.unstripped` beside the app keeps its symbols. Open it as any app:

```console
$ open .scriptw/electron-native/todometer.app
```

The bundle is what macOS needs to show the app's notifications (Electron's `Notification`). Without `--bundle` the build writes a bare executable, `.scriptw/electron-native/todometer`, which runs the same app with notifications off.

The build log names what it found and decided: the conditions the main process resolves packages with (electron-vite's server-side build), the JSX runtime, the packages built from typed ports (React's scheduler, `better-sqlite3` on `node:sqlite`, `electron-updater`), each fence, and, as `deferred to run time`, each construct left to throw where it runs. The build is partial: a construct the compiler refuses is fenced where it is written rather than failing the build (`--no-partial` fails on the first instead). `scriptw-electron.json` beside the app lists the fences.

## What to expect

On an Apple M2 Pro:

- The app's executable is about 35 MB (stripped); `todometer.unstripped` is about 43 MB. `--small` compiles the program's functions for size (reference counting as calls, LLVM's minsize) and links the host built for size: without it, and with the release host, the executable is about 50 MB. Its page draws about 12 ms later (336 ms against 324 ms from the spawn, on an M2 Pro).
- A first build of a fresh copy of the app takes 2 to 3 minutes; a build with nothing changed, seconds (it restores the executable from the build cache, `--bundle` or not).
- The build fences 4 imports in `conf`, the settings store under `electron-store`: `semver`, `ajv`, `ajv-formats` and `env-paths`. Each is installed twice at one version in todometer's `node_modules`, so it is not compiled in, and the code that uses it throws if it runs.

## Known gaps

- The app's update feed: `electron-updater` builds from a typed port that is inactive, as electron-updater is in an app that is not packaged (its feed carries Electron builds): checks find nothing, so nothing prints at start and "Check for Updates…" shows nothing.
- `conf`'s schema validation and migrations, and its default store folder (the fences above).
- Notifications make no sound: a native notification on macOS is silent.
- View > Reload, and the reload todometer runs when the Mac wakes, do nothing: the page keeps its state.
- API Documentation opens the docs in your default browser, where Electron opens them in a second window.
- Standard decorators (`@decorator` members) do not compile to native in 0.5.0. [docs/electron-native.md](../../docs/electron-native.md) says what to write instead.
- What every native Electron app gives up, and what is not served yet, is in [docs/electron-native.md](../../docs/electron-native.md).

## Troubleshooting

### `ld: tapi error: malformed file … unknown architecture arm64e.x1-macos`

The linker is older than the SDK clang builds against, and it cannot read that SDK's library stubs. Every link clang drives fails this way: CMake's compiler check in the LLVM helper's build, the runtime pack, the app.

We met it on a Mac running macOS 27 with Xcode 26.1 selected and the macOS 27 Command Line Tools also installed. There, clang took the Command Line Tools' macOS 27 SDK, and the linker was Xcode 26.1's (`ld-1230`). Cargo's links were not affected. To see your pair:

```console
$ xcode-select -p          # the developer tools the linker comes from
$ xcrun --show-sdk-path    # the SDK clang takes when SDKROOT is not set
$ ls /Library/Developer/CommandLineTools/SDKs
```

There are two ways out:

- **Select tools whose linker reads that SDK,** such as an Xcode as new as your macOS. We did not follow the build this way.
- **Keep the selected Xcode, and build against an older SDK its linker reads.** On that Mac we built the LLVM helper and the runtime pack this way, and linked native programs; cargo's links work either way. The Command Line Tools there carry a macOS 26.5 SDK beside the 27 one. Set these in the shell you build in, for every step, the app's build included (it links with clang):

  ```console
  $ export SDKROOT=/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk
  $ export CLANG_NO_DEFAULT_CONFIG=1
  ```

  `SDKROOT` names the SDK. `CLANG_NO_DEFAULT_CONFIG=1` is for Homebrew's clang: its configuration files (`/opt/homebrew/etc/clang/*.cfg`) pass `-isysroot` with the default SDK, which wins over `SDKROOT`. Apple's clang reads no such files.

That Mac's own shell set two more things, which a stock Mac does not need:

- `DEVELOPER_DIR=/Library/Developer/CommandLineTools`. It selects the Command Line Tools' own linker, which reads the 27 SDK, but with it Apple's `clang++` there did not find the C++ standard headers. So the LLVM helper was built with Homebrew's clang (`CC=/opt/homebrew/opt/llvm@22/bin/clang CXX=/opt/homebrew/opt/llvm@22/bin/clang++`) and `DEVELOPER_DIR` unset.
- `/opt/homebrew/opt/llvm@22/bin` first on `PATH`, so `clang` was Homebrew's clang 22. CI builds the runtime pack and links with Apple's clang.
