# wasmshake, vendored

A tree-shaker, splitter and verifier for compiled `.wasm`, written in Odin.

- **Upstream:** https://github.com/sudo-kw/wasmshake, commit `4941b31c25f7faa43805ade091c047dee1247c81` (2026-12-23), MIT (`LICENSE`).
- **Here:** `src/`, `tests/`, `LICENSE` and `Makefile`. The commit "Import wasmshake 4941b31, unmodified" holds them byte for byte, so `git diff <that commit> -- vendor/wasmshake` is everything this repository changed.
- **Left out:** the site, the brand, video, documentation, research and example folders, the npm packages and the compiled engine they ship (`packages/wasmshake-plugin/wasmshake.wasm`), and the scripts that need them. So of the Makefile's targets only `build`, `test` and `clean` work here.
- **Optional:** no build of scriptw and no default gate needs the tool or Odin. The npm package carries one file built from here, the split checker (below), which runs only when it is asked for.

## Building it

It needs the [Odin](https://odin-lang.org/) compiler; `dev-2026-12` is what it was built and tested with.

```bash
make -C vendor/wasmshake build     # vendor/wasmshake/wasmshake (ignored by git)
make -C vendor/wasmshake test
```

Where Odin's release archives cannot be fetched, it builds from its source in under two minutes, with clang and the LLVM development package (17 to 22). On Ubuntu 24.04:

```bash
sudo apt-get install -y clang llvm-18-dev
git clone --depth 1 --branch dev-2026-12 https://github.com/odin-lang/Odin && make -C Odin release   # then put Odin/ on PATH
```

## What this repository adds

- **WasmGC** (`src/wasm/gc_types.odin`): recursion groups, sub types, struct, array and function types, packed fields, every heap type, every `0xFB` instruction, typed tables and element segments, and the encodings of the shared-everything-threads and custom-descriptors proposals. Type identity is structural, by whole group, and the shaker prunes types by whole group. An opcode or type it does not know is an error that names the byte. Passes that were written for function types alone (the optimizer, upstream's own split, `to-js` and others) refuse a WasmGC module by name, `Unsupported_GC_Module`, instead of writing a wrong one.
- **`roundtrip`** (`src/wasm/roundtrip.odin`): decodes a whole module and encodes it again, which has to give the same module. `--shift` moves every index first.
- **`verify-parts`** (`src/wasm/verify_parts.odin`): proves that a module split by scriptw's `--split` is the module it was made from. `verify-parts <original> <first> <part 0> [<part 1>...]` answers `PROVEN`, or `NOT PROVEN` with the reason and exit status 1. It reads stubs in every module, and refuses a split in which JavaScript could get two function objects for one function. The head of the file says what it shows and what it takes for granted.
- **The split checker** (`checker/`): `verify-parts` alone, as a WebAssembly module that imports nothing, for `scriptw build --prove-split` and `scriptw prove-split`. `split-checker.wasm` is committed, so that nobody needs Odin; `split-checker.json` records its checksum, the checksum of its sources, Odin's version and the flags. `node vendor/wasmshake/checker/build.mjs` builds it again after a change to `src/wasm`, and `--check` compares: without Odin the two checksums, with the recorded Odin every byte. A test (`packages/compiler/test/split-proof.test.ts`) and the package's assembly run `--check`.
- **Custom sections** keep their place between the others.
- **`instrument --branch-sites` and `cold-branches`** (`src/wasm/cold_branches.odin`): how much of the functions a recording ran is code it skipped. `benchmarks/3d/cold-branches.mjs` runs them on a scene.

`WASMSHAKE=vendor/wasmshake/wasmshake node --test tests/wasmshake/*.test.mjs` checks the encodings against Binaryen and Node's engine, and that the proof accepts splits and refuses changed ones. Without `WASMSHAKE` it asks the shipped checker alone.

The gate runs every module it builds through the tool when `GATE_WASM_TOOL` names a build of it (`tests/wasmgc-browser/gate-check.mjs`, `compileThroughTool`).
