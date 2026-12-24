# scriptw

Compile TypeScript and JavaScript to WasmGC modules, then run them under Node or load them in a web page. Nothing native to install: the compiler is JavaScript and wasm, and npm installs TypeScript 7's type checker for your platform.

scriptw is an independent fork of [scriptc](https://github.com/vercel-labs/scriptc) and is not affiliated with Vercel. Source and issues: [{{repository}}]({{repository}}).

## Requirements

Node.js 24.15 or later, or a Node.js 22 release whose V8 has exnref exception handling on by default (22.23.5 was checked). The modules use WasmGC and exception handling; on an engine without them the CLI stops at startup and says so. They also use the JS String Builtins and imported string constants: where the engine lacks them (Node 22 has no imported string constants), the loader supplies them from plain JavaScript, with no measured cost.

A browser needs WasmGC and exnref exception handling: Chrome 137, Firefox 131, Safari 18.4. The string fallbacks should also cover Firefox 131 to 133 and Safari 18.4 to 26.1, which have no string builtins; only Chromium and Node are tested, by loading modules in headless Chromium.

A program that hands typed arrays to JavaScript also needs `WebAssembly.Memory.prototype.toResizableBuffer` (Chrome 144, Firefox 145, Safari 26.2, Node 26), so that the views it hands out survive memory growth. `scriptw run` reruns itself under Node 24 and 25 with `--experimental-wasm-rab-integration`, and `scriptw build` adds a compat variant with a fixed memory for older engines (see [Capabilities](#capabilities)).

## Install

```console
$ npm install --save-dev scriptw
```

Or run it once with `npx scriptw`.

## The command line

```console
$ npx scriptw run app.ts
$ npx scriptw build app.ts
$ npx scriptw run app.wasm
```

- `scriptw run <entry.ts>` compiles to a temporary directory and runs the module in the same Node process. Output, errors and the exit status follow Node's: an uncaught error prints its text and exits with status 1.
- `scriptw build <entry.ts> [-o app.wasm]` writes `app.wasm`, its host sidecar `app.wasm.host.json` (the list of host imports the module uses) and `app.wasm.capabilities.json` (what the module requires of an engine). When a target needs one, it also writes a compat variant, `app.compat.wasm`, and the variant set `app.wasm.variants.json`.
- `scriptw run <module.wasm>` runs a built module, or the first variant of its set that this Node runs.
- `--release` compiles a release build.
- `--capabilities <list>`, `--targets <list>` and `--explain-capabilities` choose and explain the capability modes (see [Capabilities](#capabilities)).
- `--browser` compiles a page program: the DOM, timers and typed `host:` modules are in scope. Load it in a page with `scriptw/host` (below). Its dynamic values use the native WasmGC object model, which UI libraries and frameworks need.
- `--split record` and `--split <recording.json>` make a page's first download smaller (see [A smaller first download](#a-smaller-first-download)). `--prove-split` proves the files equal to the whole module before it writes them.
- `--conditions <list>` adds package export conditions, such as `dom-stream`. The `wasmgc` condition is always on: a package that maps it to TypeScript source (`"wasmgc": "./src/index.ts"`, as `@scriptw/lui` does) is compiled into the module from that source.
- An entry, or a file it imports, may be `.tsx` or `.jsx` with JSX when the file names its runtime: a `/** @jsxImportSource <package> */` pragma, or a tsconfig with `"jsx": "react-jsx"` and `jsxImportSource`. Each element becomes a call of `<package>/jsx-runtime` (TypeScript's automatic-runtime form) before checking. Classic JSX (`"jsx": "react"`, `@jsx`) is not compiled.
- `--compile-packages <list>` compiles the named npm packages into the module instead of leaving them as npm JavaScript (see [npm packages](#npm-packages-in-a-page-program)).
- `scriptw --version` prints the package version, the compiler version and the source commit.

## Running a module in a web page

`scriptw/host` exports `instantiateWasmGc`, the loader, as one file with no Node-only dependencies. A bundler can take it as is, or a page can map it with an import map:

```console
$ npx scriptw build page.ts --browser -o public/page.wasm
```

```ts:page.ts
const list = document.createElement("ul");
for (const name of ["parse", "check", "emit"]) {
  const item = document.createElement("li");
  item.textContent = name;
  list.appendChild(item);
}
document.body.appendChild(list);
```

```html:public/index.html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <script type="importmap">
      { "imports": { "scriptw/host": "/node_modules/scriptw/lib/host.mjs" } }
    </script>
  </head>
  <body>
    <script type="module">
      import { instantiateWasmGc } from "scriptw/host";

      const program = await instantiateWasmGc(fetch("/page.wasm"));
      await program.main();
    </script>
  </body>
</html>
```

Serve the directory over HTTP (a module script does not load from `file://`), with `node_modules/scriptw` reachable at the path the import map names. A page program writes to the page's own `console`.

Given a `fetch`, the loader compiles the module while it downloads, and Chromium keeps the compiled code for the next visit. For that the server has to send the module as `application/wasm`, as most do; served as any other type it still loads, from its bytes. `instantiateWasmGc` also takes the bytes (a `Uint8Array`) or a compiled `WebAssembly.Module`.

The loader is one file without comments or line breaks. `scriptw/host.modules` is the same loader as separate, readable modules, for debugging.

### A smaller first download

A page rarely runs most of its module when it starts, above all with npm packages compiled in. Record what it does run, and build again with the recording:

1. `scriptw build page.ts --browser --release --split record -o public/page.wasm` builds a module that records.
2. Open the page with `globalThis.program = await instantiateWasmGc(fetch("/page.wasm"))` in place of `const program = ...`, wait until it has started, and save what `program.recording()` returns. In the browser's console: `copy(JSON.stringify(program.recording()))`, then paste it into `start.json`.
3. `scriptw build page.ts --browser --release --split start.json -o public/page.wasm` writes what the start ran to `page.wasm` and the rest to `page.cold.<hash>.wasm` beside it. Deploy both, and load the module with `loadWasmGc("/page.wasm")`, which finds the second file.

`loadWasmGc` loads the rest once the page has started and is idle. A call into it before then loads it on the spot: the page waits for the download, and the program goes on as if nothing had happened. If the page is offline by then, that call throws an error that names the file, and a later call tries again. So a recording that is old or misses something costs time, never correctness, but it has to cover the start of the page well. Record again when the program has changed much; the build says how many recorded functions it no longer has.

With `--split start.json,next.json` the second recording says what a visit runs next, for example after the first click. What it adds is a file of its own, loaded first. Files are kept under 8 MB, the most Chrome loads on the spot. `page.wasm.split.json` lists what went where.

`--prove-split` checks the split before anything is written: a separate program, which shares no code with the one that splits, compares the files with the module built whole, and the build fails with SC3030 and the reason if it cannot show that they are the same program. It takes about a second for a 16 MB module and changes nothing in the files. `scriptw prove-split whole.wasm page.wasm` does it for files you have, where `whole.wasm` is the same build without `--split`; from JavaScript it is `compile`'s `proveSplit` option and `proveSplit(whole, first)`.

- **"Proven" means** that every function, global and table the program can reach is in the files exactly once, with the same types and the same instructions, that its data is unchanged, and that each stub leads to the function it stands for. Functions nothing leads to are counted and left aside. It does not say that the program is right, that the recording was a good one, or anything about the engine and the loader, which it takes for granted.
- **"Not proven" means** that the checker could not show it, and says at which function or file it stopped. The files are then not written. Either they are not this program's (another build, a missing or changed file, a step that renamed something after the build) or the module uses something the checker does not know. If a fresh build with `--prove-split` alone says it, please report it: the split itself may be wrong. Without the option the build goes on as before.
- Run it before any step of your own that changes the files, such as renaming imports.

The checker is [wasmshake](https://github.com/sudo-kw/wasmshake)'s, with WasmGC support added. It ships inside the package as one WebAssembly file and is loaded only when you ask for a proof.

### Typed host modules

A page program can import functions the page supplies. Declare the module in a `.d.ts` with a `host:` specifier:

```ts:clock.d.ts
declare module "host:clock" {
  export function now(): number;
  export function wait(ms: number): Promise<string>;
}
```

```ts:page.ts
/// <reference path="./clock.d.ts" />
import { now, wait } from "host:clock";

console.log("now", now(), await wait(5));
```

The page passes the implementation to the loader, by specifier:

```js
const program = await instantiateWasmGc(fetch("/page.wasm"), {
  modules: {
    "host:clock": {
      now: () => Date.now(),
      wait: (ms) => new Promise((resolve) => setTimeout(() => resolve(`after ${ms} ms`), ms)),
    },
  },
});
await program.main();
```

Parameters and results are numbers, booleans, strings, objects passed by reference, `Uint8Array` results, and promises of those. `host:` imports need `--browser`.

The loader works the same under Node, so the module above runs there too when Node supplies `host:clock`.

### npm packages in a page program

Outside a page (`scriptw run`, and `scriptw build` without `--browser`), the npm packages a program imports are compiled into the module with it, as upstream scriptc does. In a page program it is the other way round. An npm package a page program imports stays npm JavaScript by default: the module imports it from the page, and the page hands the package to the loader, keyed by the specifier the program imports. A bundler or an import map gives the page the package; for React:

```js
import * as React from "react";
import * as ReactDOM from "react-dom";
import * as ReactDOMClient from "react-dom/client";

const program = await instantiateWasmGc(fetch("/page.wasm"), {
  modules: { react: React, "react-dom": ReactDOM, "react-dom/client": ReactDOMClient },
});
await program.main();
```

The program's own code is compiled; each call into the package, and each value it hands over, crosses to the page. `--compile-packages <list>` (`compilePackages` in `compile`) compiles the named packages' JavaScript into the module instead, so nothing crosses. It takes packages whose CommonJS or ES module exports the compiler can follow. A package whose entry chooses its build with `process.env.NODE_ENV` at load time, as React's does, needs that name defined (the compiler's `define` option, which the package does not expose yet), and for React the result is slower than leaving it npm JavaScript, so React stays npm JavaScript.

With packages compiled in, a page program's `any` values are compiled values, as the packages' own are, rather than page values: a program usually types a compiled-in package's values `any` (the package's declarations are not what its JavaScript is compiled from), and as page values each use of them would cross to the page and back. `--no-native-any` (`nativeAny: false` in `compile`) keeps `any` a page value.

A compiled-in package that publishes no types (none of its own, none under `@types`) is typed from its JavaScript. Where those types refuse your code and nothing else does, the place is compiled untyped, so a member that a constructor adds in a way inference misses still works. Your own type errors still stop the build, and so does importing a value the package does not export.

`--native-any` (`nativeAny: true`) asks for compiled `any` values without compiling packages in. It is for a page program with plain JavaScript files. A write to a `@readonly` field, or a global nothing declares, then stops the build only if the project sets `checkJs` or the file says `// @ts-check`. In every build, JavaScript whose values do not fit their types compiles and throws at that place when it runs: in `let a = 1; a = "text"`, the second statement does.

## Linking with C and other wasm modules

```console
$ npx scriptw build main.ts --ffi ffi.json --link link.json
```

`--ffi` binds functions the program declares, such as `declare function libSum(bytes: Uint8Array): number;`, to functions another wasm module exports, through an FFI manifest. `--link` names that module and makes the compiled module import its memory and allocator, so the two work in one memory. Load the result beside the other module with `instantiateLinked` from `scriptw/host` (`ffi` and `link` in `compile` do the same as the flags). The same program and manifest also build natively against a C archive, with `--target native --ffi ffi.json`. [docs/linking.md]({{repository}}/blob/main/docs/linking.md) has a worked C example and the contract, and says who owns the memory, the allocator and each argument.

## The compiler as a function

```js
import { compile, formatDiagnostic } from "scriptw";

const result = await compile("src/app.ts", { outPath: "dist/app.wasm", browser: false, release: true });
if (!result.ok) for (const d of result.diagnostics) console.error(formatDiagnostic(d));
```

`compile` takes `capabilities`, `targets`, `conditions`, `compilePackages` and `nativeAny` as the CLI does, and `dynModel: "engine"` with `browser` for the smallest page module (dynamic values as engine values behind host calls; UI libraries need the default, `"native"`). It resolves to `{ ok: true, wasmPath, hostSidecarPath, capabilitiesPath, capabilities, variants, variantsPath?, explainCapabilities }` or `{ ok: false, diagnostics }`, where each diagnostic has a `message` and, when known, a `code`, `file`, `line` and `hint`. It runs under Node only; type declarations ship for both entry points.

## Migrating code

Some source shapes are refused by the compiler, or compile but run slowly; most have an equivalent shape that compiles well. `scriptw migrate` finds them in your program's own sources (not `node_modules`) and rewrites them:

```console
$ npx scriptw migrate src/main.ts                  # print each edit, change nothing
$ npx scriptw migrate src/main.ts --write          # write the edits into the files
$ npx scriptw build src/main.ts --migrate assume   # apply them to what the compiler reads only
```

Each edit has a level:

- **exact**: the code means the same, observably. This is the default (`--level exact`).
- **assume**: the code means the same under an assumption the edit names, and it may tighten static types. Use `--level assume` (or `--migrate assume`) to allow these.

The program is checked as a build with the same `--browser`, `--compile-packages` and `--native-any` checks it, and one that uses the DOM is read as a page program without `--browser`. The report ends with the errors the program had before any edit, by kind. `--measure` also compiles the program before and after the edits and prints the compiler's own count of refusals and dynamic sites, the values the module handles dynamically; that count, not the type check, says whether an edit helped. Every edit is type-checked before it is applied. The program is checked once as written, then again with the edits. An edit that brings an error the program did not have is not applied; an assume edit falls back to its exact form when it has one. Edits keep every line at its number, so diagnostics and stack traces still point at your lines. The check is TypeScript's: an edit can still leave a shape the compiler refuses for its own reasons (for instance `arguments-rest` types the rest array `any[]`, as `arguments` was, which a build without `--browser` has no static representation for). With `--migrate`, the build lists what it applied in `<out>.wasm.migrate.json`; `compile(entry, { migrate: "assume" })` and `migrate(entry, options)` (from `"scriptw"`) do the same from code.

The rules:

- `arguments-rest`: `arguments` (refused in TypeScript) becomes a rest parameter, where the function only reads its arguments' values (`arguments.length`, `arguments[i]`, spreads, `Array.from`, `apply`). It is exact for a function with no declared parameters. With plain parameters it is an assume edit: they become bindings read from the rest array, which changes only the function's `length`.
- `param-from-callers`: an untyped (or `any`) parameter of a function that is only ever called directly takes the types its callers pass, literals widened (`area(r)` called with `{ w: 2, h: 3 }` becomes `area(r: { w: number; h: number })`). It is exact when no caller passes `any`, an assume edit when one does: the module then converts that argument with a check. A parameter left untyped makes its whole function body dynamic in the module, so this is often the biggest win. Run `migrate` again after writing: typed functions make their own calls precise.
- `drop-loose-annotation`: `const k: any = width / 40` becomes `const k = width / 40`, the declaration taking its initializer's type (an assume edit; the type check keeps the annotation where later code stores something else).
- `evolving-declaration`: `let total;` and `const xs = [];` take the types the code stores into them (`let total: number;`, `const xs: number[] = [];`): for a variable, what its reads see; for an array, what is pushed or stored at an index. TypeScript lets these types change as the code runs, which the module cannot lay out, so it treats them as dynamic: a small stats function went from 106 dynamic sites to 1. Exact unless an `any` value is stored.
- `catch-any`: in a project that sets `useUnknownInCatchVariables: false`, `catch (e) { log(e.message); }` becomes `catch (e: any) { ... }`, which is how that project already types it. It is exact. The compiler requires the setting on (SC0002): write the edits, then turn it on. A build given `--migrate` needs neither. A catch variable whose reads need no `any` (`log(e)`, `String(e)`) is left alone.
- `record-literal-keys`: `const w: Record<string, number> = { hp: 1, mp: 0.5 }` becomes `const w = { hp: 1, mp: 0.5 }`, whose fields the module lays out as a typed record: a field read is a load where a string-keyed read is a lookup (about 20 ns against 246). An assume edit; the type check keeps the record type where code reads or adds a key it computes.
- `object-literal-fields`: an object built by assigning fields after `const o = {}` becomes one literal, the same object made the same way. It is exact when the declared type stays. Dropping a declared `any` (or `{}`, `object`, `Record<string, any>`) so the object takes its literal's type is an assume edit, and it is the one that pays: an object typed `any` is a dynamic bag in the module, every field read a lookup. A three-field object built and read this way took 926 ns compiled before and 6.3 ns after (JavaScript: 1 ns).

### Toward strict TypeScript: project-gen

`scriptw project-gen` runs your page program and learns from what it does. It makes a build that records the kind of value at each untyped site, explores the page in an installed Chrome (clicks, typing, keys) until no new code is reached, and writes the types it saw to a directory (`--out`; by default `.scriptw/gen` beside the entry) that `build --profile <dir>` reads:

```sh
$ npx scriptw project-gen src/main.ts --report                  # explore, then open report.html
$ npx scriptw project-gen src/main.ts --migrate assume --apply overlay
$ npx scriptw build src/main.ts --browser --profile src/.scriptw/gen  # reads the typed copies
$ npx scriptw project-gen src/main.ts --apply write             # or write the edits into your files
```

- `--report` writes `<out>/report.html`, a static page on what the run did, each module's state (static, dynamic or fenced), what still keeps the program dynamic, and what the edits gain, all measured. It opens in your default browser; `--report write` only writes it.
- The edits are the migration rules above, plus a type for each parameter the run saw hold one kind of value on every call (`assume` level: a run shows what the program did, not every call it can make). Each is type-checked, and the program's dynamic sites are counted with and without them; the edits are applied only when they lower that count (the code the compiler generates for untyped reads is counted apart).
- `--apply overlay` keeps your files as they are: typed copies go into `<out>/src/`, and `build --profile <out>` uses each copy only while its source is unchanged. `--apply write` edits your files and writes `<out>/applied.patch`; a file with uncommitted changes is left alone unless `--allow-dirty`.

**On a package.** Give `project-gen` or `migrate` an installed package's name, or a directory with a `package.json`, instead of an entry:

```console
$ npx scriptw project-gen zod          # run its README and @example code, then call its exports
$ npx scriptw migrate zod --measure    # what the migration rules change in it
```

The package's dependencies are compiled in with it, and nothing is written into the package. `report.json` in `.scriptw/packages/<name>` lists the code that the compiler refuses and which of it the calls reached.

**The check in every build.** `build` and `run` look at the program before they generate code. When it has 50 or more functions without types and they are at least half of it, or 10 or more places the compiler refuses, they warn that project-gen should come first and print the command. The build goes on.

- `npx scriptw project-gen src/main.ts --dry-run` prints those counts by themselves. No browser runs and nothing is written.
- `--skip-project-gen`, given once, turns the check off for that program. The choice is kept in the build cache, and each build says in one line that it is off. `--check-project-gen` turns it back on.
- Builds with `--profile` are not checked. Once project-gen has run over the same packages, the warning is one line.

### Partial builds

`scriptw build --partial` (`compile(entry, { partial: true })`) does not fail on code the compiler refuses. It fences the smallest function, method or top-level declaration holding each refusal (calling it throws an error naming the refusal), builds the rest, and lists the fences in `<out>.wasm.partial.json`. TypeScript errors still fail the build. project-gen's own builds are partial, so a package with one refused function is still explored, and an overlay keeps the fences.

## Electron apps

`scriptw project-gen --electron` compiles every layer of an Electron app and writes the app to package. The only JavaScript left is generic loaders and scriptw's host runtime:

```
$ npx scriptw project-gen --electron                  # in the app's directory
$ npx electron .scriptw/electron                      # run it; package that directory as you would the app
```

It finds the layers in the main process's source:

- the main process itself;
- the targets of `utilityProcess.fork(...)` and `new Worker(...)` (worker_threads);
- each `BrowserWindow`'s `webPreferences.preload`;
- the `<script src>` entries of each `loadFile(...)` page.

The path to each layer is the string literals of its expression, joined. For example, `join(__dirname, "../preload/index.js")` or `new URL("../worker/index.cjs", import.meta.url)`. That path names where the built app loads the script. Its source is the TypeScript file at the same place relative to the main source, so `worker.js` comes from `worker.ts`. A page may name its entry's source, as a Vite page does (`<script type="module" src="./main.ts">`).

The main source is package.json's `main` when that is TypeScript. Otherwise it is `src/main.ts`, `src/main/index.ts` or `electron/main.ts`; `--main` names it. A config file can list the layers instead, under `"electron": { "layers": [...] }`.

Each layer is a release build of the page program, as `build --browser` makes it:

- **Main process, utility processes and worker threads:** these run in Node realms. Node's globals and builtins and the `electron` module are the host's, as they are to the JavaScript. Each loads beside its `.wasm`. The main process stays an ES module, so Electron waits for it before `ready`, and calls such as `protocol.registerSchemesAsPrivileged` still come first.
- **Preload:** a sandboxed preload can load no other file, so the module and the runtime are inlined into it.
- **Page:** a page script cannot fetch a `.wasm` from `file://`, so its module is inlined and the page loads the runtime once. A page whose Content-Security-Policy lacks `'wasm-unsafe-eval'` gets it added; the build says so.

Values cross to Electron's own APIs as plain copies, because Electron's native bindings do not take the proxies compiled arrays and records otherwise cross as.

`<out>/scriptw-electron.json` lists each layer's module and fences, and the JavaScript left: the loaders, the runtime, and npm packages a layer imports but does not compile in. `--compile-packages` compiles packages in; `--host-modules` leaves more to Node's `require`. How fast each layer runs is in benchmarks/intrinsics/ELECTRON.md of the source repository.

### One native executable: `--native`

`--native` compiles the whole app instead into one executable on scriptw's own host, with no Electron, Chromium or Node in it. `--bundle` (macOS) makes it a `.app`, which is what macOS needs to show the app's notifications:

```
$ scriptw project-gen --electron --native --bundle .   # in the app's directory
$ open .scriptw/electron-native/<productName>.app
```

The build is partial by default: a construct the compiler refuses is fenced where it is written (it throws if it runs), and `scriptw-electron.json` beside the app lists the fences; `--no-partial` fails on the first instead. `scriptw project-gen --electron --help` lists every flag.

A native build needs scriptw's native parts (the LLVM code generator, the C runtime and the native Electron host), which this package does not carry: run it from a source checkout that has built them. The source repository's `examples/electron-todometer` builds todometer, an electron-vite app with a React page, this way, with the prerequisites for a Mac and the build steps; the native app matches Electron on its 16 scenarios. What a native app gives up (one process, one page, no JavaScript engine, part of Electron's desktop APIs) is in `docs/electron-native.md` there.

## Capabilities

Every module needs WasmGC and exception handling. What else it needs depends on the program and on the capability mode it was built under. The module records both in a `scriptc.capabilities` custom section, which the loader reads before instantiating; `app.wasm.capabilities.json` carries the same record. The mode's canonical key, such as `wgc-cap/1;eh=exnref;views=resizable;relaxed=0;threads=off`, is the only form that names a build.

`--capabilities` takes a preset and/or a list:

- `auto` (the default): the baseline, plus at most one compat variant, built only when a target in `--targets` needs it and the program uses the feature that differs.
- `baseline`: the baseline only. `compat`: the compat mode only.
- `eh=exnref|legacy`: the exception-handling encoding. `legacy` reaches engines with WasmGC but not exnref (Chrome 119 to 136, Firefox 120 to 130, Safari 18.2 and 18.3); `auto` uses it only for such a target.
- `views=resizable|fixed[:<MiB>]`: how typed arrays handed to JavaScript survive memory growth. `fixed` declares the memory at its maximum (default 256 MiB) so it never grows and views never detach; an allocation past it traps. Only touched pages cost memory.
- `relaxed-simd` (off by default): the SIMD library's relaxed multiply-adds. Results may differ in the low bits; Safari before 27.3 rejects the module, and `auto` builds a variant without it for such a target.
- `threads=off|shared`: `shared` builds a module for worker threads (below). It needs a shared memory, which a page has only when cross-origin isolated. `threads=auto`, which would add a single-threaded variant, is refused for now.
- `-jspi`: refuse a program that suspends on host promises. Such a program needs JSPI, and a target without it is a build error.
- `math=fast|strict` (`fast` by default): `strict` refuses relaxed SIMD. A program that imports `scriptw/math` is always built `strict`. The key carries `;math=strict` only when strict.

With `fastMath: false` (below) and outside browser builds or with `hostMath: false`, a module computes `Math.sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `atan2`, `exp`, `expm1`, `log`, `log1p`, `log2`, `log10`, `pow`, `sinh`, `cosh`, `tanh`, `asinh`, `acosh`, `atanh` and `cbrt` itself, with the fdlibm routines V8 ships, so a result is the same double on every engine. Except for `pow`, it equals Node's on x64 (`pow` uses fdlibm's special cases with a double-double exponential, correctly rounded in all but about 2 results in 10,000). V8 built for arm64 fuses the multiply-adds the C compiler finds, so Node on arm64 differs from it in the last bit for some arguments: 0.4% to 0.9% of a 10-million-input sweep of `sin`, `cos` and `tan` on an M2 Pro. A browser's own `Math` can differ in the last bit: Chromium 158 no longer computes `Math.sin` and `Math.cos` with fdlibm, so for some arguments a compiled `Math.sin(x)` and the same call in the page's JavaScript are one ulp apart. Both are valid JavaScript, since the language leaves these functions' precision to the implementation.

`Math.sin` and `Math.cos` are fast by default (`fastMath`, on unless set `false`; `--no-fast-math` on the CLI): the module's own routines with one branch-free argument reduction and both polynomial kernels, within 2 ulp of the exact result. Most results are equal, and tiny, large and non-finite arguments, and those near a multiple of pi/2, take the exact routine. They are also what lets a number loop compute them two at a time in SIMD lanes. A program that needs exact results sets `fastMath: false`; one that imports `scriptw/math` always gets them.

Fast math also swaps a few functions of compiled-in npm packages for faster kernels (the fastMath aliases), through the [intrinsic substitutions](#intrinsic-substitutions) below and checked on every build like a manifest's entries. Today that is Babylon Lite's 4×4 matrix product (`multiplyMat4IntoBuffer`, @babylonjs/lite 1.42 and 1.43), which a scene runs for its camera, every skeleton bone and every hierarchy instance each frame: on Float32Array storage it computes each column in four f32 lanes (`scriptw/math3d`'s `mat4MulIntoFast`), about twice as fast as the library's own code compiled (11.5 ns against 25 ns a product; 16 ns as JavaScript), and within a few f32 ulps of the largest term; f64 storage stays exact. The build's capability record lists each alias it applied. `fastMath: false` keeps the packages' own functions, and a project manifest that substitutes the same function wins.

In browser builds, `Math.tan` (and, with `fastMath: false`, `Math.sin` and `Math.cos`) is the host's own by default (`hostMath`, on unless set `false`; `--no-host-math` on the CLI). The loader passes the page's `Math.sin` to the module as an import, so a compiled call returns the bits the page's JavaScript returns, on every engine and architecture. The other functions stay in the module. With `hostMath: false`, or in a math=strict build (one that imports `scriptw/math`), the three are computed in the module like the rest.
- Cost per call on Chromium 158 (M2 Pro): about 5.5 ns at any argument. The in-module routines take 3.1 ns for |x| < π/4 and 9.5 ns for |x| near 1000.
- The loader binds the functions it finds when it loads. The engine's own run no page code, so they are called directly. A replacement the page had already made (a polyfill, an instrumentation shim) is called too, with the bookkeeping a call that may run page code needs. A replacement the page makes after the loader loaded is not seen; neither do the in-module routines see one. Compiled code cannot reassign `Math.sin`.

`--targets` lists the engines to support, by default `chrome>=137,firefox>=134,safari>=26.2,node>=24.15`. `--explain-capabilities` prints what was chosen and why.

The loader adapts at load time where it can, and reports it: an instance's `capabilities` holds what the module required, what the engine offered (by probes a few dozen bytes long) and the `fallbacks` it took, such as `strings:constants`. `capabilities: "strict"` refuses instead of falling back. A refusal names what is missing and the first releases that have it.

```js
import { loadWasmGc, detectCapabilities } from "scriptw/host";

console.log(detectCapabilities());
// Picks the first variant this engine runs, downloads only that one, and compiles it as it arrives.
const program = await loadWasmGc("/app.wasm.variants.json");
console.log(program.variant, program.capabilities.fallbacks);
await program.main();
```

### Threads

Threads are opt-in. Nothing a default build emits uses them, and a page shares memory only when it is cross-origin isolated (served with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`), which is the page's decision.

`createTaskRing` from `scriptw/host` is a bounded task queue with the threads mode chosen at load:
- `threads: "auto"` (the default) gives a consumer Worker when the engine and page can share memory and `startConsumer` is given;
- otherwise the same protocol is drained on the owner's thread, between tasks.

Both modes give the same task ids, statuses, results, refusals and completion order; only timing differs.

`--capabilities threads=shared` builds a module that many threads run at once. It imports its memory as a shared `env.memory`, and the entry's exported functions (`export function name(...)`, plain and synchronous) are the calls each thread's instance answers. They take numbers and booleans by value, and typed arrays as an (address, length) pair in the shared memory. `startWasmGcThreads` from `scriptw/host` runs one instance on this thread and one on each of N workers, all on one memory. Under Node the workers are `worker_threads`; in a page they are module Workers, and a page that is not cross-origin isolated is refused with what it needs. `instantiateWasmGc(binary, { threads })` gives a single instance: `auto` (the default) and `shared` run a threaded module on a new shared memory, or on `memory` when given, and `off` refuses it. A module built without threads loads as before.

```js
import { readFileSync } from "node:fs";
import { startWasmGcThreads } from "scriptw/host";

// scriptw build sum.ts --capabilities threads=shared   (sum.ts: export function part(worker: number, workers: number): number)
const threads = await startWasmGcThreads(readFileSync("sum.wasm"), { workers: 4 });
const parts = await threads.all("part", (worker) => [worker, threads.threads]);
console.log(parts.reduce((a, b) => a + b, 0));
await threads.terminate();
```

```js
import { createTaskRing } from "scriptw/host";

const ring = createTaskRing({
  run: (entry, payload, length) => ({ status: 0, result: payload.subarray(0, length).reduce((a, b) => a + b, 0) }),
  startConsumer: (buffer, byteOffset, layout) => {
    // The worker imports runTaskConsumer from scriptw/host and calls runTaskConsumer(buffer, byteOffset, layout, run).
    new Worker(new URL("./consumer.js", import.meta.url), { type: "module" }).postMessage({ buffer, byteOffset, layout });
  },
});
const slot = ring.claim();
ring.payload(slot).set([1, 2, 3]);
ring.publish(slot, 1, 3, 1);
const seen = ring.completed();
await ring.waitForCompletion(seen);
ring.reap((id, status, result) => console.log(ring.threads, id, status, result));
```

## Intrinsic libraries

Seven subpath exports carry language-level features that compile to instructions on WasmGC and natively, and run as exact plain JavaScript otherwise. An import such as `import { popcnt } from "scriptw/int"` runs the library's JavaScript under Node or in an uncompiled page. `scriptw build` compiles the library's TypeScript source, which it reads through the package's `wasmgc` export condition, and lowers each call. The results are the same either way.

- `scriptw/int`: `clz`, `ctz`, `popcnt`, `rotl`, `rotr`, `bswap`, `mulhi`, wrapping and saturating `add`/`sub`/`mul`, and narrowing (`toInt8`, `toUint16`, ...). Each has a 32-bit form over numbers and a 64-bit form over bigints (`popcnt64`, `mulWrap64`, ...). It also declares the contract types `Int32`, `Uint32`, `Int8`, `Uint8`, `Int16`, `Uint16`, `Int64` and `Uint64`. The compiler proves every value written to a slot of one of these types, or refuses the build with SC7002 (SC7003 when the contract cannot be checked). As class fields, the 8- and 16-bit types are stored packed.
- `scriptw/math`: `sin`, `cos`, `exp`, `log`, `pow` and the rest of the transcendental functions, as one port computes them. The doubles are the same under Node, WasmGC and native code. A program that imports it is built with `math=strict`, which also turns relaxed SIMD off.
- `scriptw/layout`: fixed-layout records over a byte view, read and written in place. `layout()` computes offsets, `RecordView` reads and writes them, and `layoutSource()` generates a view class with one accessor per field. `cStruct()` and `wgslStruct()` print the same layout for C and WGSL.
- `scriptw/f16`: binary16 storage, with `toF16Bits`, `fromF16Bits`, `f16round`, `getFloat16`/`setFloat16`, `packF16` and `unpackF16`. The JavaScript entry uses the engine's conversion where it has one (`F16_PATH` says which), and an exact software conversion elsewhere.
- `scriptw/atomics`: the `AtomicInt32` and `AtomicUint32` cells, `WorkCounter` and `SpinLock`, over `Atomics`.
- `scriptw/simd`: Wasm SIMD128 (`v128`, `f32x4`, `i32x4`, `f64x2`) over a lane-exact scalar fallback. `f64x2` lanes are IEEE double operations, so a kernel written in a scalar computation's order gives its exact bits; `v128.available()` tells a kernel whether its vector path is compiled.
- `scriptw/math3d`: exact 4×4 matrix kernels: `mat4MulInto(dst, d, a, i, b, j)` over `Float32Array` or `Float64Array` storage at offsets, and `mat4MulElements(te, ae, be)` over plain arrays. Each computes the scalar product's bits, including the f32 rounding of a store and any overlap of the destination with an input. Compiled to WasmGC, all-f32 and all-f64 storage takes an f64x2 path; everything else runs the scalar body. `mat4MulIntoFast` is the fast product (not exact): four f32 lanes per column on all-f32 storage, the exact product on anything else. `mat4MulBatchFast(dst, d, a, i, b, j, count)` (one matrix times each of a run) and `mat4MulBatchRightFast` (each of a run times one matrix) are its batched forms: the shared matrix is loaded once and each product is `mat4MulIntoFast`'s bits, about 3.5 ns a product compiled against about 20 as JavaScript; either may run in place (`dst` the run).

```ts
import { popcnt, rotl } from "scriptw/int";
import type { Int32 } from "scriptw/int";

let h: Int32 = 0;
for (let i: Int32 = 0; i < 1000; i++) h = rotl(h ^ popcnt(i), 5);
console.log(h);
```

`--explain-capabilities` lists each library a module imports and how it is provided. The module's capability record lists them as well (`intrinsics`). [docs/intrinsics.md]({{repository}}/blob/main/docs/intrinsics.md) has the details and the fallbacks.

### Intrinsic substitutions

A compiled-in package's own functions can be replaced by intrinsic kernels without changing the package: `--intrinsics <file>` (`intrinsics` in `compile()`) names a manifest your project owns. Each entry maps a function of a `--compile-packages` package to a replacement:

```json
{
  "substitutions": [
    {
      "package": "@babylonjs/lite", "version": "~1.42.0",
      "module": "lib/math/multiply-mat4-into-buffer.js", "export": "multiplyMat4IntoBuffer",
      "with": "scriptw/math3d#mat4MulInto", "precision": "exact",
      "body": "sha256:…",
      "check": { "cases": [
        { "args": ["f32|f64[48]", "int:0,16,32", "f32|f64[48]", "int:0,16,32", "f32|f64[48]", "int:0,16,32"] },
        { "args": ["f32|f64[48]", "int:0,16,32", "=0", "int:0,16,32", "f32|f64[48]", "int:0,16,32"] }
      ] }
    }
  ]
}
```

- **What changes.** The function keeps its identity, so every caller reaches the replacement: imports, re-exports, method dispatch and calls through `any`. Its body becomes a call of the replacement with the same arguments. A method (`"member": "Matrix4.prototype.multiplyMatrices"`) passes its receiver first. `with` is `<module>#<export>`, relative to the manifest or a package specifier. Node, bundlers and the uncompiled page keep running the package's own code.
- **The body hash.** `body` is a sha256 of the original function's tokens, so whitespace and comments do not count. A version outside `version`, or a changed function, leaves the package's function as it is and prints a warning. An entry without `body` prints the value to pin once you have checked it.
- **The equivalence check.** Before compiling, the build runs the original and the replacement under Node on generated inputs: edge values (NaN, ±0, ±Infinity, subnormals, 2^±100), each storage kind the shape names, and the aliasing the shape names (`=0`: the same object as argument 0; `=this`: the receiver). It compares the result, every argument's final contents and any exception. A replacement with a SIMD path is checked again with the SIMD library's fallback taking that path. A difference stops the build (SC3010) with the first case that differs.
- **Precision.** `exact` (the default) compares numbers with `Object.is`: the results are bit-identical, except NaN payloads, which JavaScript does not expose. `relaxed-f32` accepts differences within `ulps` f32 ulps of the larger of the two numbers, for kernels that compute in f32 lanes. `fast-f32`, for kernels that sum products in f32 lanes (the fastMath aliases), checks finite inputs only and accepts `ulps` f32 ulps of the largest finite magnitude the call reads or writes: an f32 sum of products errs by ulps of its largest term, not of its result. Both are refused under `math=strict`.
- **Shapes** for `check.cases[].args` and `this`: `num`, `int:0,16,32`, `f32[16]`, `f64[16]`, `arr[16]` (a plain array), alternatives such as `f32|f64[48]`, `=<k>`, `=this`, and objects whose fields are shapes (`{ "elements": "arr[16]" }`).

The capability record lists each substitution (`substitutions`: package, version, module, function, replacement, body hash and the rounds checked), and `--explain-capabilities` prints them. Recipes for Babylon Lite 1.42 and three.js 0.187 are in the repository's `benchmarks/3d/recipes`.

## Choosing a UI framework

The same table program (js-framework-benchmark's operations) was measured on four UI frameworks, each as JavaScript and compiled with scriptw. The table shows each compiled lane's median script time as a ratio to its own framework's JavaScript build; 1.00 is parity, lower is better. "stream" is the framework's DOM on the batched DOM bridge (`packages/dom-stream` in the repository); "per-call" makes one host call per DOM operation; React's row is published React built with `scriptw build --browser --release` and nothing else, React itself running as the page's npm JavaScript. Measured in November 2026 with scriptw 0.1.0, in headless Chromium 158.0.8127.36 on a 4-core 2.30 GHz Xeon, with React 19.2.8 (published, from npm), SolidJS 1.9.20, Svelte 5.59.2 and LUI 0.1.0.

| Framework | Lane | create 1k | replace 1k | update 10th | select | swap | remove | append 1k | clear |
|---|---|---|---|---|---|---|---|---|---|
| SolidJS | stream | 1.79 | 1.58 | 1.28 | 0.96 | 0.97 | 1.02 | 1.91 | 1.06 |
| SolidJS | per-call, published | 1.72 | 1.40 | 1.99 | 4.25 | 2.09 | 2.17 | 1.79 | 1.16 |
| LUI | stream | 1.66 | 1.53 | 1.13 | 1.19 | 1.04 | 1.28 | 1.59 | 1.75 |
| LUI | per-call | 1.54 | 1.28 | 1.19 | 1.20 | 1.04 | 1.26 | 1.59 | 1.08 |
| React | published, npm JavaScript | 1.45 | 1.22 | 2.32 | 2.72 | 1.12 | 2.17 | 1.49 | 0.99 |
| Svelte 5 | per-call, published | 2.48 | 2.55 | 2.46 | 8.60 | 3.05 | 2.66 | 2.94 | 1.78 |

- **SolidJS** fits best: fine-grained updates, templates the bridge clones in one command, and a runtime small enough to type. It is also the fastest in absolute terms, as JavaScript and compiled.
- **LUI** (`@scriptw/lui` on npm) is written for this compiler and needs no port; its compiled ratios are close to Solid's. `scriptw build --browser` compiles it from the installed package, and `--conditions dom-stream` puts it on the DOM stream.
- **React** works out of the box: `npx scriptw build app.ts --browser --release`, with the page handing React to the loader (see [npm packages](#npm-packages-in-a-page-program)). The app is compiled and React itself stays the page's npm JavaScript; the gap is the boundary, about 31 host calls per table row (each element a compiled component creates is a call into React). Compiling React into the module is slower (1.5–13 times React's JavaScript on the same operations), because React's internals then compile untyped. The repository's strict TypeScript port of React's client packages (`packages/react-ts`), on the DOM stream, shows what typing React's internals buys: 2.27, 1.43, 2.10, 3.14, 1.11, 2.94, 2.07 and 1.00 on the same operations.
- **Svelte 5** compiles from its published runtime, untyped, so it pays dynamic dispatch throughout.

The full results (every lane, host calls per operation, where the time goes, and what was tried) are in `benchmarks/frameworks/RESULTS.md` in the repository. The harness is `benchmarks/frameworks` (with React's in `benchmarks/react-dom`), and `node benchmarks/frameworks/run.mjs` reproduces it.

## Not yet published: the native target

`--target native` and `--target native:<platform>` build native executables. They need companion packages (`@scriptw/llvm-*`, `@scriptw/runtime-*`, `@scriptw/host-*`) that are not on npm yet, so a native build fails and names the package it is missing. Until they are published, a native build is for contributors building from source.

## License

Apache-2.0. See `LICENSE` and `NOTICE`; the bundled Binaryen and TypeScript carry their own Apache-2.0 licenses in their directories.
