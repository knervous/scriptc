# Linking with C and other wasm modules

A program can call functions it only declares, when an FFI manifest binds them:

```ts
declare function libSum(bytes: Uint8Array): number;
```

The manifest gives each function its symbol and its argument and result classes (the native [FFI page](https://scriptc.dev/docs/ffi) lists the classes). Where the function comes from depends on the target:

- **Native** (`--target native`, or the LLVM lane): from the object files and archives the manifest lists, linked into the executable. Each call is a direct C call.
- **WasmGC**: from another wasm module, instantiated beside the compiled one. Each call is a wasm import, and the two modules share one linear memory. The other module can be C, Rust, or TypeScript compiled by scriptw.

The program and the manifest are the same on both targets. The library is not: it is built once per target, for wasm32 and for each native platform, because a build does not translate native inputs. A WasmGC build does not read the manifest's `libraries`, so one manifest serves every target.

## The example

`tests/link` holds a C library (`lib.c`), a program that calls it (`main.ts`), the manifest (`ffi.json`) and the link contract (`link.json`). `tests/harness/link.test.ts` builds it both ways and checks that both print what the program prints under Node with the library written in JavaScript.

```json
{
  "ffi_format": 6,
  "functions": [
    { "name": "libAdd", "symbol": "lib_add", "params": ["f64", "f64"], "returns": "f64" },
    { "name": "libSum", "symbol": "lib_sum", "params": ["bytes"], "returns": "u32" },
    { "name": "libInvert", "symbol": "lib_invert", "params": ["mutable-bytes"], "returns": "void" },
    { "name": "libFnv1a", "symbol": "lib_fnv1a", "params": ["bytes"], "returns": "u32" }
  ],
  "libraries": ["./build/liblink.a"]
}
```

### Native

Build the archive for the target, then the program. The native target's companion packages are not on npm yet, so this needs a scriptw checkout (see the npm README):

```console
$ clang -c lib.c -o build/lib.o && ar rcs build/liblink.a build/lib.o
$ scriptw build main.ts --target native --ffi ffi.json -o main
```

### WasmGC

Build the library as a wasm32 module that imports a shared memory and exports its functions and an allocator (`alloc.c` in the example; the next section says why it needs one):

```console
$ clang --target=wasm32 -O2 -nostdlib -ffreestanding -matomics -mbulk-memory \
    -Wl,--no-entry -Wl,--import-memory -Wl,--shared-memory -Wl,--max-memory=268435456 \
    -Wl,--export=lib_add,--export=lib_sum,--export=lib_invert,--export=lib_fnv1a \
    -Wl,--export=lib_alloc,--export=lib_free -o lib.wasm lib.c alloc.c
$ scriptw build main.ts --ffi ffi.json --link link.json -o main.wasm
```

`link.json` says where the compiled module's imports come from:

```json
{
  "ffiModule": "lib",
  "memory": { "module": "env", "name": "memory", "shared": true },
  "allocator": { "module": "lib", "alloc": "lib_alloc", "free": "lib_free" }
}
```

The host makes the memory, instantiates the library on it, then the compiled module with the library's exports, and runs the program:

```js
import { instantiateLinked } from "scriptw/host";

const memory = new WebAssembly.Memory({ initial: 2, maximum: 4096, shared: true });
const lib = await WebAssembly.instantiate(libBytes, { env: { memory } });
const linked = await instantiateLinked(mainBytes, { "": {} }, { env: { memory }, lib: lib.instance.exports });
await linked.modules[""].main();
```

`scriptw run` does not load linked modules, since it has no way to supply the library.

## The link contract

| Field | What it does |
|---|---|
| `ffiModule` | The import module the manifest's functions come from, each imported under its `symbol`. |
| `imports` | Per-function overrides: `{ "uiAdd": "ui" }` or `{ "uiAdd": { "module": "ui", "name": "ui.uiAdd" } }`, for functions another compiled module exports. |
| `memory` | Import the linear memory instead of defining one: `{ module, name, shared }`. |
| `allocator` | The allocator that owns that memory: `{ module, alloc, free }`. |
| `namespace` | Prefixes the module's exports (`app.main`) and names its host imports `app:host`, so several compiled modules can live side by side. The key of `instantiateLinked`'s second argument. |
| `exports` | Functions of the entry module to export for the other modules and the host to call. |
| `promising` | Of those, the ones the host wraps with `WebAssembly.promising`, for a program that awaits host calls (JSPI). |

`link` in `compile()` and `--link` on the command line take the contract, as an object or a JSON file.

## Who owns what

### The memory

There is one linear memory, and the environment makes it. Every module that imports it declares limits, and the memory must satisfy all of them: its initial size at least each module's minimum, its maximum at most each module's maximum, and shared or not as each one declares. A shared memory is backed by a `SharedArrayBuffer`, so a web page needs cross-origin isolation (`Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`). Node needs nothing. The example and its test use a shared memory, which is the setup this page covers.

A shared memory never detaches when it grows, so a typed array the program hands to JavaScript stays valid. Its `buffer` is the module memory: `byteOffset` is an address in it, not 0.

### The allocator

A compiled module that imports a memory but links no allocator runs its own allocator in that memory. It starts at a fixed address (1024), keeps its free lists in the first 128 bytes, and with a shared memory keeps its heap top and lock at bytes 128 to 135. A C or Rust module places its data, stack and heap from its own linker's layout, and the two collide. Link an allocator whenever another module allocates in the same memory, so that one allocator owns it.

With `allocator` linked:

- Every typed array the program makes takes its storage from `alloc(size)`, which must answer a 16-byte-aligned address. The compiled module zeroes the block itself.
- `free(address)` is called when the array that owned the block is garbage-collected, through a `FinalizationRegistry`. That can be late or, at exit, never: it reclaims memory but does not bound it. `free` runs from a finalization callback, between turns, never inside a call into the library.
- The allocator must accept frees in any order.
- With worker threads (`threads=shared`), every thread's instance calls the same allocator, so it must be thread-safe. On a web page's main thread a contended lock cannot wait: `memory.atomic.wait32` traps there. Keep the main thread from contending with workers, for example by giving workers their own arenas.

On a native build there is no allocator to link: the scriptc runtime allocates the program's arrays, and the library must not free them.

### Arguments

| Class | On the wasm link | Natively |
|---|---|---|
| numbers, `bool` | by value | by value |
| `bytes` | `(address, length)` of the array's bytes in the shared memory, read-only, valid only during the call | `(const uint8_t *, size_t)`, the same rules |
| `mutable-bytes` | the same span, writable in place within its length; the array and its aliases see the writes | `(uint8_t *, size_t)`, the same rules |
| `retained-bytes` | a span the callee may keep: the program pins the array's storage, so it is never freed | not available |
| `shared-bytes` (result) | the callee answers a span of memory it owns, packed in an i64 as `(length << 32) \| address`; the program reads it in place as a `Uint8Array` and never frees it, so the callee must keep it valid while the program holds the view | not available |
| `string`, callbacks, `i64`, `u64` | refused at compile time | available (see the FFI page) |

A view crosses as its own bytes: `data.subarray(10, 20)` passes the address of element 10 and length 10. The manifest's byte classes take `Uint8Array`; a wider typed array is refused at compile time. Neither side may keep a borrowed span after the call returns, or free it.

Natively, as the FFI page describes, a pointer result (format 7) is a `bigint` with no lifetime attached, string and byte results are not supported, and archives must be built for the target.

### Calls the other way

Functions listed in `exports` can be called by the library and by the host. Numbers and booleans pass by value. A typed-array parameter of any element kind is a `(address, length)` view of the caller's memory, with the length in elements, borrowed for the call and never freed by the program. A string crosses as the host's own string, so only a JavaScript host can pass one.

### Order and failures

- Instantiate the library before the compiled module, and run any initializer it has once: a C module built with `--shared-memory` initializes its data in its start function, the first time it is instantiated; a Rust `wasm32-wasip1-threads` reactor exports `_initialize`.
- Call each compiled module's `main()` once, before calling any of its exports, in dependency order when several compiled modules link with each other.
- A trap in the library, such as `__builtin_trap()`, an out-of-bounds access or a Rust panic built with `panic = "abort"`, ends the call with a `WebAssembly.RuntimeError` in the host. The memory stays as it was at the trap, so state in either module may be half updated: instantiate both again rather than continue.
- An exception thrown by compiled code that the library called through an export unwinds through the library's frames. C has no cleanup there, and C++ destructors do not run.
