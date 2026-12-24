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
const linked = await instantiateLinked(fetch("/main.wasm"), { "": {} }, { env: { memory }, lib: lib.instance.exports });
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
| `retained-bytes` | a span the callee may keep: the program pins the array's storage, so it is never freed | `(const uint8_t *, size_t)`, pinned the same way |
| `shared-bytes` (result) | the callee answers a span of memory it owns, packed in an i64 as `(length << 32) \| address`; the program reads it in place as a `Uint8Array` and never frees it, so the callee must keep it valid while the program holds the view | the program calls `const uint8_t *<symbol>_native(params..., uint64_t *length)` instead of `<symbol>`: it answers the address (NULL for none) and writes the length; the same view and the same rules |
| `string`, callbacks, `i64`, `u64` | refused at compile time | available (see the FFI page) |

A view crosses as its own bytes: `data.subarray(10, 20)` passes the address of element 10 and length 10. The manifest's byte classes take `Uint8Array`; a wider typed array is refused at compile time. Neither side may keep a borrowed span after the call returns, or free it.

`tests/link/spans.c` has both span classes that outlive a call, with the native twin of its `shared-bytes` function.

Natively, as the FFI page describes, a pointer result (format 7) is a `bigint` with no lifetime attached, string results are not supported, `shared-bytes` is the only byte result, and archives must be built for the target.

### Calls the other way

Functions listed in `exports` can be called by the library and by the host. Numbers and booleans pass by value. A typed-array parameter of any element kind is a `(address, length)` view of the caller's memory, with the length in elements, borrowed for the call and never freed by the program. A string crosses as the host's own string, so only a JavaScript host can pass one.

Natively, `compile()`'s `nativeExports` gives an entry-module function a C symbol, for example `[{ name: "dispatch", symbol: "engine_dispatch", params: ["f64"], returns: "f64" }]`. The result is `void`, `f64` or `bool`. The command line has no flag for it yet.

### Order and failures

- Instantiate the library before the compiled module, and run any initializer it has once: a C module built with `--shared-memory` initializes its data in its start function, the first time it is instantiated; a Rust `wasm32-wasip1-threads` reactor exports `_initialize`.
- Call each compiled module's `main()` once, before calling any of its exports, in dependency order when several compiled modules link with each other.
- A trap in the library, such as `__builtin_trap()`, an out-of-bounds access or a Rust panic built with `panic = "abort"`, ends the call with a `WebAssembly.RuntimeError` in the host. The memory stays as it was at the trap, so state in either module may be half updated: instantiate both again rather than continue.
- An exception thrown by compiled code that the library called through an export unwinds through the library's frames. C has no cleanup there, and C++ destructors do not run.

## Binding an engine's objects to classes

`tests/link-engine` binds a stub engine in C, which knows its objects by handle, to wrapper classes with three.js's names, generated from a catalog (next section). `tests/harness/link-engine.test.ts` runs its programs under Node, as a WasmGC module linked with the engine's wasm module, and natively, and all three print the same.

- **Objects by number.** The program knows an engine object by the number of a slot in the shim, and how often that slot was used before. The engine's own handle stays in C.
- **Columns.** An object's position is three elements of a `Float64Array` the engine owns (`shared-bytes`), so `mesh.position.x += 1` is a load and a store, with no call. The vector keeps the engine's object, so it stays valid after its mesh is gone.
- **One dispatcher.** The engine never holds a closure. It calls one function of the program with an object's number and a callback's, and that function finds the wrapper and runs its callback. A throw is caught there and goes back as a status, because an exception must not cross the engine's frames. On WasmGC the host puts the exported function in the engine's table (`table.set(table.grow(1), exports.dispatch)`), so the call is wasm to wasm.
- **Lifetimes.** Every strong reference is between wrappers: a parent holds its children, a mesh its geometry, an object its callback. The dispatcher finds a wrapper in a `WeakIds` table (`scriptw/weak`, [docs/intrinsics.md](intrinsics.md)), which does not keep it alive and reports its number once it is gone, so the engine's object can be released. A callback that captures the object it is set on is then collected with it.
- **One module for several specifiers.** `paths` in `tsconfig.json` maps `three`, `three/webgpu` and `three/tsl` to one file, so a class is the same class whichever name imports it.

## Generating the classes

```bash
node scripts/bindings/generate.mjs bindings.json --entry game.ts --out build/bindings
```

It writes the classes (`bindings.ts`, with `runtime.ts`), `ffi.json`, `link.json`, `bindings.h`, `shim.c`, a `tsconfig.json` that maps the bound specifiers, and `entry.ts`, the file to compile: your program plus the exported dispatcher. Natively the dispatcher is `nativeExports: [{ name: "dispatch", symbol: "bind_dispatch", params: ["f64", "f64"], returns: "f64" }]`. On wasm the host gives its table slot to `bind_set_dispatcher`. The generator is in the repository, not in the npm package.

**What fails the run.** A name or a member the program uses and the bindings lack, one line each: `UNSUPPORTED_EXPORT three#Sky (game.ts:3)`, `UNSUPPORTED_EXPORT three#Mesh.applyQuaternion (game.ts:7): quaternion: the type Quaternion`. A name that is only imported is fine. `--list` prints every catalog name that is not bound, with the reason, and every method that takes an object.

**The config** (`tests/link-engine/bindings.json` is an example):

| Key | What it is |
|---|---|
| `catalog` | The classes, enums and constants, as JSON (`tests/link-engine/catalog.json`) |
| `specifiers` | The module names the classes stand for |
| `engine` | `header` and `prefix` of the engine's C ABI. With `"numbered": true` the engine also gets each member name's number; see below |
| `diagnostic` | The code of the errors above. A catalog entry's own `diagnostic` replaces it for a member |
| `support`, `values` | Your value classes (`Vector3`, `Color`, `Matrix4`) and how the engine names their numbers; see below |
| `parts` | Members you write yourself, by class; they replace the catalog's. They can use what `support` exports |
| `columns` | Value fields that live in a column of doubles the engine owns |
| `memory` | Value fields that the program reads and writes in the engine object's own memory; see below |
| `callbacks` | Methods of the catalog that are callbacks the engine runs |
| `generics` | Members whose class is a type parameter, by class: `"Mesh": ["geometry", "material"]` gives `Mesh<TGeometry extends BufferGeometry = BufferGeometry, TMaterial ...>` |
| `canvas` | Where the 2D canvases for textures come from, `"engine"` or `"page"`; see below |
| `copies` | Methods of type `this` that answer another object. Default `["clone"]`. You get a new wrapper of the same class |
| `declarations` | A package whose published types fill in what the catalog leaves out, such as `"three"`: a class whose catalog entry lists no constructor parameters gets the published ones. The types are the package's own, its installed `@types` package, or npm's, as `project-gen` finds them (docs/profile-pipeline.md). A directory of declarations works too |
| `flush` | Methods that first release the engine objects whose wrappers are gone: your once-a-frame call |
| `types` | What a type name of the catalog means, such as `"TypedArray": "Float32Array"` |
| `ffi`, `link`, `compilerOptions` | Added to the generated files |

**Canvases.** `new CanvasTexture(canvas)` needs a catalog whose constructor parameter has the type `HTMLCanvasElement | OffscreenCanvas`, and the `canvas` key:

- `"engine"`, for a build without a page: your engine has the classes `HTMLCanvasElement`, `CanvasRenderingContext2D` and, if a program uses it, `OffscreenCanvas`, with the members in `scripts/bindings/canvas.mjs` or those of your catalog's own entries. The constructor gets the engine's canvas object. A generated `globals.ts` runs first and defines `document.createElement("canvas")`. The generated `tsconfig.json` leaves the DOM library out, so a plain `tsc` run needs other types for `console` and `TextEncoder`, such as `@types/node`.
- `"page"`, for a browser build: the canvas is the page's. The engine's constructor gets its RGBA bytes, width and height in its place. A new texture, and one after `needsUpdate = true`, is sent again as `image.data`, with `image.width` and `image.height` if the canvas was resized. That happens when the program next calls a method in `flush`, so put your render methods there, or else at the end of the current task. Anything drawn after that needs another `needsUpdate = true`.

**Value classes.** A value class is TypeScript of yours: it extends `SmallValue` (two to four numbers) or `Value` (a matrix) of the generated `runtime.ts` and has a static `over(numbers)` (`tests/link-engine/support.ts`). `over` passes the numbers through the constructor, because a field written only there costs no reference counting to read. Its numbers are its own, or an engine object's, as in `mesh.position`. A `SmallValue` keeps its own numbers in the fields `n0` to `n3`, so `new Vector3()` is one small object, and `place` is the engine object's, or null. A method that changes numbers ends with `this.changed()`. `values` describes each class:

| Key | What it is |
|---|---|
| `components` | The members that hold its numbers, such as `["x", "y", "z"]` |
| `array`, `length` | Or the one member that is an array of them, such as `"elements"` and 16 |
| `text` | A text member it also has, such as an Euler's `"order"`. The class answers it from `text()` |
| `accepts` | Other type names of the catalog that mean this class, such as `Vector3Like` |
| `from` | What such a type, and an assignment in an options object, also takes: `"Color \| number"`. The class's constructor gets it |
| `assign` | The method that takes over a value from an options object. Default `copy` |
| `write`, `read` | The engine's methods that take and answer the numbers as an array. Defaults `fromArray` and `toArray`. With `"read": null` they are read one by one |
| `engine` | The engine's name for the class, if it differs |
| `memory` | The number, for the `memory` functions below, of such an object's own numbers. Value arguments then go through memory too |
| `texts` | The texts that `text` can be. In memory it is an int32 after the numbers, a place in this list |

**three.js's math classes.** `node scripts/bindings/three-math.mjs node_modules/three support.ts` writes `Vector2`, `Vector3`, `Vector4`, `Quaternion`, `Euler`, `Color`, `Matrix3`, `Matrix4` and `MathUtils` as such value classes, from the sources of the installed package. The file starts with three.js's licence. `Matrix4.multiplyMatrices` goes through `scriptw/math3d` (SIMD, the same bits), so `paths` needs an entry for `scriptw/math3d` beside the one for `scriptw/weak`. For `fromBufferAttribute`, `project` and `unproject`, override `itemNumber` of your `BufferAttribute` and `viewMatrix` of your `Camera` in `parts`.

A method can take and answer values, and arrays of them. For each value argument the bindings borrow an object of the engine's, send it the numbers, make the call, and store the numbers it changed in your object. If the engine answers the object it was given (`getWorldPosition(target)`), you get your own back. The engine may keep an object it gets in a constructor or in an array. Any other is used again for later calls, so a method must copy it. Without `memory` each value argument adds two engine calls, its numbers in and its numbers back, so keep the arithmetic itself in your classes. A method called hundreds of times a frame is worth a C function of its own in `ffi`, called from `parts`.

**Memory.** By default `mesh.position.x += 1` is a get and a set by name, about 130 ns. If the engine keeps the numbers as doubles next to each other, give the field a number of your choice and the program uses them where they are, about 8 ns (both measured on an Apple silicon Mac):

```json
"memory": { "Object3D.position": 0, "Object3D.rotation": { "number": 2, "changed": true } }
```

- `const void *<prefix>_memory(handle, number, &bytes)` answers where that value of the object is. The memory must stay there as long as the object lives. NULL means this object has none, and the field goes by name as before.
- `void <prefix>_memory_changed(handle, number)` is called after a change to a field with `"changed": true`, for an engine that keeps something else in step, such as a rotation and its quaternion.

**Names.** With `"numbered": true` the bindings call `<prefix>_get_numbered`, `_set_numbered` and `_invoke_numbered` instead. They take the number of the member's name first, so the engine can keep what it looked up for a name in an array.

**What the engine needs.** A C ABI that takes names: `<prefix>_construct`, `_invoke`, `_get`, `_set`, `_set_callback`, `_object_release` and `_diagnostic_release`, with the structs of `tests/link-engine/engine.h`, plus `_column` when the config has `columns`. Your application defines `<prefix>_context()`, the context new objects are made in. A C function of your own that takes an object gets `object.handle.id` from the program, and `bind_handle(id)` answers the engine's handle.

**Limits.**

- A value field cannot be assigned (`material.color.set(...)` works, `material.color = ...` does not), and a value parameter cannot be `null`. Of the overloaded methods only those that take a value or its components are bound (`lookAt(v)`, `lookAt(x, y, z)`). Asynchronous methods, functions outside a class and untyped records are not. Write those members in `parts`.
- An argument can be a union of numbers, booleans, texts, number arrays, typed arrays and objects, but not of typed arrays and objects together. A field cannot.
- `matrix.elements` of an engine object is a copy: change the matrix with its methods.
- A value given to a constructor is copied: in three.js, `new LineCurve3(a, b)` follows later changes to `a`, and here it does not. Change `curve.v1` instead. The same value passed twice in one call arrives as two objects. What an engine writes to the elements of an array argument is not read back.
- A method that makes the engine keep an object (`setAttribute`) does not make the wrapper keep the other wrapper. If that object has callbacks or state of its own, write the method in `parts`, as `tests/link-engine/parts.ts` does for `add`.
- An object the engine made itself gets a wrapper of the declared class, not of its subclass.
- One thread runs the program and calls the engine.
