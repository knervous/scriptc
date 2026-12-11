# Intrinsic libraries

The intrinsic layer gives TypeScript programs language-level features that hold on both compiled targets, WasmGC and native (LLVM), and that still run as plain JavaScript. Each feature is a library: a TypeScript module whose bodies are exact JavaScript, and which the compiler lowers to instructions when it compiles a program that imports it.

| Library | npm subpath | Repository source | Compiled (WasmGC) | Compiled (native) | Uncompiled |
|---|---|---|---|---|---|
| int | `scriptw/int` | `packages/intrinsics/int.ts` | i32/i64 instructions | LLVM integer intrinsics | the module's JavaScript |
| math | `scriptw/math` | `packages/intrinsics/math.ts` (generated) | the in-module fdlibm routines | the module's bodies, word access as bit casts | the module's JavaScript |
| layout | `scriptw/layout` | `packages/intrinsics/layout.ts` | DataView loads and stores on module memory | loads and stores | the module's JavaScript |
| f16 | `scriptw/f16` | `packages/intrinsics/f16.ts` | bit-level conversion in wasm at load and store | the runtime's binary16 conversion | the engine's conversion where it has one, else software |
| atomics | `scriptw/atomics` | `packages/intrinsics/atomics.ts` | atomic instructions | the runtime's atomics | `Atomics` |
| simd | `scriptw/simd` | `packages/simd/simd.intrinsics.ts` | SIMD128 instructions | LLVM vector instructions on `<2 x i64>` values | the module's scalar JavaScript |
| math3d | `scriptw/math3d` | `packages/intrinsics/math3d.ts` | the typed products as straight-line vector code and the batches as one loop, the rest from the module's bodies | the same | the module's scalar JavaScript |
| kernel | `scriptw/kernel` | `packages/intrinsics/kernel.ts` | the body compiled (the CPU lane); accepted bodies also as WGSL for a GPU lane | the module's bodies (the CPU lane) | the module's JavaScript |
| weak | `scriptw/weak` | `packages/intrinsics/weak.ts` | the host's `WeakRef` and `FinalizationRegistry` | the runtime's weak id tables | `WeakRef` and `FinalizationRegistry` |

Results are identical across the three columns, except for when `weak` finds an object dead, which is each target's collector's choice. The differential corpus programs `tests/corpus/4729` to `4732` check this on every lane: each runs under Node, as a WasmGC module and as a native binary, and must print the same bytes.

## How a library is recognised

A library module's leading comment holds the pragma `@scriptc-intrinsics <library>/<version>`, for example `/* @scriptc-intrinsics int/1 */`. The frontend reads it from the module's text (`packages/compiler/src/ir/intrinsic-libraries.ts`) and records the module in `IrModule.intrinsics` with the prefix its members' IR names carry. Recognition never depends on a file name or a path, so a library works from the repository, from `node_modules`, or copied into a project.

A backend lowers the calls it knows. Any member it does not lower compiles from the module's own body, so a missing lowering costs speed, never correctness. (`weak` is the exception: its bodies would keep the objects alive, so a call the backend cannot lower is refused.) A module that names a library or version the compiler does not know compiles as ordinary code.

The npm package ships each library three ways under one subpath:

```json
"./int": {
  "wasmgc": "./intrinsics/int.ts",
  "types": "./intrinsics/int.d.ts",
  "default": "./intrinsics/int.mjs"
}
```

`scriptw build` (both targets) adds the `wasmgc` condition, so the compiler reads the TypeScript source. Node and bundlers take `default`, plain JavaScript generated from the same source. Editors take `types`. The `wasmgc` key comes first because resolvers match conditions in object order.

## Capabilities

Each module's capability record (the `scriptc.capabilities` section and `<out>.wasm.capabilities.json`) lists the libraries it imports:

```json
"intrinsics": ["atomics", "f16", "int", "layout", "math", "simd"]
```

`--explain-capabilities` prints one line per library: how the build provides it and what the fallback is. The libraries add no engine requirement beyond the ones the record already names: every engine with WasmGC has the instructions they use. `atomics` across threads needs `threads=shared`, which records `shared-memory` and `cross-origin-isolation` as before. One mode is new, `math`; see below. [capabilities.md](capabilities.md) §5.9 lists the changes to the capability modes.

## int: fixed-width integers and bit operations

The 32-bit functions take numbers and read them as the bitwise operators do (ToInt32, or ToUint32 for the `U` forms). Results that are bit patterns are signed int32s, like `x | 0`. The 64-bit functions (suffix `64`) take bigints and read their low 64 bits. Their wrapping and bit-pattern results are unsigned (`Uint64`), and the signed forms (`mulhi64`, `addSat64`, `subSat64`, `mulSat64`) return `Int64`.

| Operation | 32-bit | 64-bit | WasmGC | Native |
|---|---|---|---|---|
| leading/trailing zeros, set bits | `clz`, `ctz`, `popcnt` | `clz64`, `ctz64`, `popcnt64` | `i32.clz` ..., `i64.clz` ... | `llvm.ctlz`, `llvm.cttz`, `llvm.ctpop` |
| rotate | `rotl`, `rotr` | `rotl64`, `rotr64` | `i32.rotl`, `i64.rotr` | `llvm.fshl`, `llvm.fshr` |
| byte swap | `bswap` | `bswap64` | shifts and masks | `llvm.bswap` |
| high half of the product | `mulhi`, `mulhiU` | `mulhi64`, `mulhiU64` | i64 multiply, or 32-bit halves | 64- or 128-bit multiply |
| wrapping | `addWrap`, `subWrap`, `mulWrap` | `addWrap64`, `subWrap64`, `mulWrap64` | `i32.add` ... | `add`, `sub`, `mul` |
| saturating | `addSat`, `subSat`, `mulSat`, `addSatU`, `subSatU`, `mulSatU` | the same with `64` | through i64 with a clamp (32-bit); overflow tests (64-bit) | `llvm.sadd.sat`, `llvm.smul.fix.sat` (scale 0) ... |
| narrowing | `toInt8`, `toUint8`, `toInt16`, `toUint16`, `toInt32`, `toUint32` | `toInt64`, `toUint64`, `lo32`, `hi32`, `join64` | `i32.extend8_s`, masks | `trunc`/`sext`, masks |

On WasmGC, a 64-bit call nested in another 64-bit call stays in an i64, and a bigint literal becomes a constant. Any other bigint argument crosses with one host call (`bigint.toI64`), and a bigint result with one more (`bigint.fromI64`). Native code reads a bigint with `scr_bigint_to_i64` and builds the result with `scr_bigint_from_u64` or `scr_bigint_from_i64`.

### Contract types

`scriptw/int` and `@scriptc/types` declare `Int32`, `Uint32`, `Int8`, `Uint8`, `Int16`, `Uint16`, `Int64` and `Uint64`. Each is an alias that TypeScript erases (`number`, or `bigint` for the 64-bit types). The compiler checks them with the rest of the contract types (`NoThrow`, `Immutable`, `Acyclic`, `ProgramLifetime`, `Int32[]`), in the contract checker ported from upstream scriptc (`packages/compiler/src/contracts/check.ts`, `docs/content/docs/contracts.mdx`). It runs on the lowered program before any backend, so WasmGC and native builds check the same contracts. Every value written to an annotated local, parameter, result or class instance field must be a value of the type.

- **Number types.** Upstream's Int32 check, extended to each kind's range. The proof assumes every contract slot holds its type and shows that each write stays in range. It uses the integer range analysis with the contract slots as facts. A write is accepted when it is:
  - an in-range literal;
  - a bitwise result (`x | 0`, `x & 0xff`, `x >>> 0`, `>> k`), `Math.imul` or `Math.clz32`;
  - a length (taken as `[0, 2^31 - 1]`: every compiled representation stores lengths in 32 signed bits; upstream's analysis bounds an array length as a uint32 and refuses it for `Int32`);
  - another slot of a type in range, or an `int` result (`clz`, `ctz` and `popcnt` in `[0, 32]`, their 64-bit forms in `[0, 64]`);
  - arithmetic the analysis bounds, such as `i + 1` under `i < xs.length`.
- **Bigint types.** A write is accepted when it is an in-range literal, `BigInt.asIntN(64, x)` or `BigInt.asUintN(64, x)`, a 64-bit `int` result, another slot of the same type, or `&`, `|`, `^` and `>>` of such values.
- **Slots it cannot check** (SC7003): a parameter of a function used as a value, a field of a generic class or of a class whose instances reach `any` values, a binding that is not a plain `number` or `bigint`.
- **Positions.** A contract written anywhere but a parameter, variable, field or result annotation (a type alias, an interface member, `Int32 | undefined`, `Uint8[]`) is reported with SC7006. Only `Int32` is checked as an array element type.
- **Generated helpers.** The fork lowers some array methods (`fill`, `map`, ...) and inspection into generated helper functions. A helper's number parameters take the join of its call sites' argument ranges, so `xs.fill(0)` on an `Int32[]` is proven, and a diagnostic inside a helper is reported at the call.
- **Refusal.** Anything else fails the build with SC7002, with upstream's message and a hint that shows the conversion:

```text
error SC7002: the value stored into 'x' (Int32) is not provably an int32: 'x / 3'
  hint: make the int32 conversion explicit, for example 'x = (x / 3) | 0', so Node computes the same value
error SC7002: the value stored into 'Pixel.b' (Uint8) is not provably an integer in [0, 255]: 'rgb % 256'
  hint: make the Uint8 conversion explicit, for example '(rgb % 256) & 0xff', so Node computes the same value
```

Proven slots inside the int32 range become `IrModule.contracts` facts (`int32Locals`, `int32Params`, `int32Returns`, `int32Fields`), which the native backend's int32 slot analysis consumes. On WasmGC, contract class fields are stored as `i32`: `Int8` and `Uint8` fields as packed `i8` struct fields, `Int16` and `Uint16` fields as packed `i16` (read with `struct.get_s` or `struct.get_u`); the narrow kinds reach the backend as `narrowFields`. Contracts written in an intrinsic library module (any `@scriptc-intrinsics` pragma) are its own stated facts, established by its tests, and are not re-proven.

The first intrinsic layer added an interim checker for the integer types only (`ir/contract-check.ts`, now removed). Before it, this tree checked no contract types at all: a program with `let x: Int32 = 1; x = x / 3` compiled on both backends and printed `0.3333333333333333`.

## math: deterministic math

`scriptw/math` exports `sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `atan2`, `exp`, `expm1`, `log`, `log1p`, `log2`, `log10`, `pow`, `sinh`, `cosh`, `tanh`, `asinh`, `acosh`, `atanh` and `cbrt`. It also exports the correctly rounded IEEE operations (`sqrt`, `abs`, `floor`, `ceil`, `trunc`, `fround`), `mulAdd` (two roundings, never fused) and `canonicalNaN`.

The module is generated (`node scripts/gen-intrinsics-math.mjs`; `--check` reports a stale copy) from the WasmGC backend's in-module math library, V8's fdlibm in `packages/compiler/src/backend/wasmgc/fdlibm-source.ts`. The generator keeps every operation of that source exact in JavaScript:
- i32 values stay int32 numbers (`| 0`, `Math.imul`, unsigned compares through `>>> 0`);
- the words of a double are read and written through a shared `Float64Array`;
- C's double-to-int cast is wasm's saturating truncation.

So the same doubles come out on every target:

- **JavaScript:** the generated bodies. On Node 24 (x64) they equal V8's `Math` bit for bit for every fdlibm function (the package test checks this). V8 ships the same port.
- **WasmGC:** calls go to the in-module routines built from the same source.
- **Native:** the generated bodies compile with the word accesses as `bitcast`. LLVM fuses a multiply and an add only when an instruction carries the `contract` flag or calls `llvm.fmuladd`, and this path emits neither, so no part of it depends on `-ffp-contract`. The C port in the runtime (`scr_ieee754.c`) serves `Math.*` and is not used here.
- **`pow`:** this is the library's own: fdlibm's front end with a double-double exponential, correctly rounded in all but about 2 results in 10000. It is the same on every target. It is not V8's `Math.pow`, which calls the platform's libm.
- **NaN results:** always the canonical quiet NaN (`0x7ff8000000000000`), so a NaN stored as bits is the same everywhere.
- **`Math.sin` itself:** by default (`fastMath`), `Math.sin` and `Math.cos` are the module's fast routines (`fast_sin`, `fast_cos` in `fdlibm-source.ts`), within 2 ulp of fdlibm. With `fastMath: false`, a WasmGC browser build calls the host's `Math.sin`, `Math.cos` and `Math.tan` (the `hostMath` option, on by default; imports bound to what the loader finds when it loads) instead of the in-module routines, so a compiled call matches the page's JavaScript bit for bit; `Math.tan` is the host's in either case. math=strict builds use the exact in-module routines for all three. Calls to this library's own functions are unaffected (npm/wasmgc/README.md).

### Why a library, and the `math` mode

Determinism has to reach the uncompiled JavaScript lane, and only code that calls the port can be bit-identical there: no build mode changes what `Math.sin` returns in a browser. So the library is the unit of determinism, and the mode records it:

- `--capabilities math=fast|strict`. `fast` is the default.
- A program that imports `scriptw/math` is built `strict` whatever was asked.
- `strict` turns the SIMD library's relaxed lowerings off, and refuses an explicit `relaxed-simd` (relaxed multiply-adds differ in the low bits by engine and CPU).
- The canonical key carries `;math=strict` only when strict, so every key built before the mode existed is unchanged.

`Math.*` itself: on WasmGC a math=strict build uses the same in-module routines for every function (a browser build's default host `Math.sin`, `Math.cos` and `Math.tan` are not used there), and natively the C port of the same source.

### NaN bits

A NaN's bits can differ with nothing but the optimiser. Constant folding turns `0 / 0` into JavaScript's canonical NaN, `0x7ff8000000000000`. The same division at run time on x86 gives `0xfff8000000000000`; arm64 gives `0x7ff8000000000000`. V8 itself shows the same difference under plain Node. The bits become observable only when a program stores the NaN into memory and reads the memory back, through `DataView` or a typed array of another kind.

- **math=strict (WasmGC):** every NaN stored into a `Float32Array` or `Float64Array`, or through `DataView.setFloat32`/`setFloat64`, is stored as the canonical quiet NaN (`0x7ff8000000000000`, or `0x7fc00000` for f32). Folded and run-time NaNs then read back the same (`packages/compiler/test/strict-nan.test.ts`, fixture `test/fixtures/strict-nan/nan-bits.ts`).
- **The strict-math library** returns canonical NaNs from its functions in every lane, plain JavaScript included. `canonicalNaN(x)` does the same for any value a program is about to store, which is the way to make plain JavaScript agree.
- **math=fast (the default), and native builds:** a stored NaN keeps the bits the engine or CPU produced, as in Node. Native builds have no capability mode, and their typed-array and `DataView` stores are not canonicalised. A native program that needs canonical bits calls `canonicalNaN` before storing.

## layout: fixed-layout records

`layout(name, fields, options)` computes field offsets by C's rules (each field at a multiple of its size, `packed: true` for none), the record size, alignment and stride (`align: 16` rounds it up, as a WGSL uniform array needs). Field types: `u8`, `i8`, `u16`, `i16`, `u32`, `i32`, `f16`, `f32`, `f64`, `u64`, `i64`, each optionally a fixed array (`count`). All access is little-endian.

- `RecordView` reads and writes records in place over a `Uint8Array`: `f32(i, offset)`, `setU16(i, offset, v)` and so on. The view shares the bytes, so it is zero-copy over a GPU staging buffer, a network packet or a file read into memory.
- `layoutSource(layout)` generates a view class with one getter and setter per field at constant offsets (`getPos(i, k)`, `setId(i, v)`), the form compiled code reads best.
- `cStruct(layout)` and `wgslStruct(layout)` print the same layout for C (with explicit padding and a `_Static_assert` on the size) and WGSL. One schema then describes every side, the idea host-stream uses for its command buffers (`packages/host-stream`).

The accessors are `DataView` calls with constant offsets. WasmGC lowers each to a bounds-checked load or store on module memory, and native code to a load at the field's offset. The library needs no lowering of its own.

Two WasmGC limits shaped the API. WasmGC cannot construct a `DataView` over an `ArrayBuffer` that arrives as a parameter, and it has no `new ArrayBuffer(n)`. So views take a `Uint8Array`: `new RecordView(new Uint8Array(n * stride), stride)` or `RecordView.ofBytes(bytes, stride)`.

## f16: binary16 storage

`toF16Bits(x)` rounds a double straight to the nearest binary16 pattern, ties to even, with no rounding through float32. A NaN gives `0x7e00`. `fromF16Bits(h)` reads one back. Around them are `f16round`, `getFloat16`/`setFloat16` (DataView), and `packF16`/`unpackF16` for bulk conversion between `Float32Array`/`Float64Array` and `Uint16Array`.

- **WasmGC:** WebAssembly has no shipped f16 arithmetic (the FP16 proposal is not in the feature set), so values convert at load and store and are computed as f64. `toF16Bits` and `fromF16Bits` lower to wasm functions working on the double's bits (`i64.reinterpret`), the algorithm of the runtime's C conversion. The rest of the library compiles from its bodies around them, except `packF16` (Float32Array to Uint16Array) and `unpackF16` (Uint16Array to Float32Array) called with pure arguments: those run as SIMD128 loops, eight elements per step, then one at a time, with branchless conversions on the f32 bits that give the same patterns (`backend/wasmgc/f16-pack.ts`; checked against the library on all 65536 patterns and 1.1 million f32 patterns). A guard checks that the offsets and count are integers, every element is in range and the two arrays' bytes do not overlap; otherwise the call runs the body.
- **Native:** the conversions lower to the runtime's exact binary16 conversion (`scr_f16_from_f64`, `scr_f16_to_f64`), with NaN canonical. It does not use F16C or NEON instructions.
- **JavaScript:** the package's entry (`f16.engine.mjs`) uses `Math.f16round` and the `DataView` float16 methods where the engine has them (Chrome 135, Firefox 129, Safari 18.2, Node 24), and the software conversion elsewhere. `F16_PATH` says which path it took. The package test checks that both give the same bits for all 65536 patterns and for every tie between neighbours.

The split exists because the compiler cannot compile `Math` used as a value, so the engine check cannot sit in the compiled source. It lives in a JavaScript file the compiler never reads.

## atomics: typed atomic cells

- **`AtomicInt32` and `AtomicUint32`:** a cell is one element of an `Int32Array` or `Uint32Array`. They provide `load`, `store`, `add`, `sub`, `and`, `or`, `xor`, `exchange` and `compareExchange`. `AtomicInt32` also has `wait` and `notify`.
- **`WorkCounter`:** hands out job indexes, each exactly once, across any number of threads.
- **`SpinLock`:** guards short critical sections.

Every operation is the matching `Atomics` call. WasmGC compiles them to the threads proposal's atomic instructions on module memory, and native code to the runtime's atomics.

- **threads=shared:** the cells live in a `SharedArrayBuffer` and coordinate workers.
- **threads=off:** the same code runs on one thread with the same results. `wait` returns `"not-equal"` or `"timed-out"` instead of blocking, and `notify` wakes nobody and returns 0. The job system in `benchmarks/intrinsics/blur` runs its jobs through `createTaskRing`'s owner-thread drain in this mode, and its output matches the threaded run.

`Atomics.wait` is refused on the browser target, because a page's thread must not block. A page waits from JavaScript with `Atomics.waitAsync`.

Adding this library exposed a native link failure: any program that reached `Atomics.notify` or `Atomics.wait` failed to link on ELF, because `scr_remote_post` was undefined. The wait unit now pulls in the remote queue, as the host island already did (`native-link-info-core.ts`).

## simd: SIMD128

- **`v128`:** the 128-bit value, with loads and stores over typed arrays (`load`/`store` four f32, `loadI32`/`storeI32`, `loadU8`/`storeU8` sixteen bytes, `loadF64`/`storeF64` two f64, `loadF32x2`/`storeF32x2` two f32 in the low lanes) and the bitwise operations.
- **`f32x4`, `i32x4`:** the four-lane operations, with AssemblyScript's names.
- **`f64x2`:** two f64 lanes: arithmetic, `min`/`max` (`Math.min`/`Math.max` per lane), `pmin`/`pmax`, rounding, comparisons, `promote_low_f32x4` and the integer conversions; `f32x4.demote_f64x2_zero` rounds two lanes back to f32. Each lane is the IEEE double operation, so a kernel that keeps a scalar computation's order (no fusion, no reassociation) computes its exact bits. From `Float32Array` storage, promote, compute and demote once at the store, as the scalar JavaScript does.
- **`v128.available()`:** true when a backend lowers the program (WasmGC and native), false where the bodies run (Node and the uncompiled program). A kernel can keep a scalar path for the false case, where the lane-by-lane bodies would be slow.

WasmGC lowers each member to its instruction. A vector access is in bounds or traps there, so a kernel checks its bounds before a vector path (`tests/wasmgc-browser/fixtures/simd-f64x2.ts` covers the f64x2 lanes against Node).

The LLVM backend lowers every static member too (`backend/llvm/simd.ts`), and never compiles the bodies. A `v128` is a 128-bit value held as `<2 x i64>` and bitcast per operation: no allocation, reference count or shadow-stack root. Each lane operation is the IEEE operation the body computes, with no fast-math or contraction flags: `min`/`max` are `llvm.minimum`/`llvm.maximum` (NaN when either lane is NaN, -0 below +0), `nearest` is `llvm.roundeven`, `relaxed_madd` is an unfused multiply and add, and `trunc_sat` saturates. A load or store at an integer index whose lanes are all in range is one vector access. Any other index keeps the body's typed-array semantics rather than trapping: a lane out of range (or at an index that is not an integer) reads NaN for float lanes and 0 for integer lanes, and a store to it does nothing.

Natively a `v128` lives in locals, module-level bindings, parameters and returns, including those of function values. Everything else is refused at build time (SC3001 `(simd)`): identity and properties (`===`, `String(v)`, fields), containers (arrays, unions, records, collections and class fields of `v128`), a closure capturing a `v128` local, and a library member used as a value. A conversion to a dynamic value (`String(v)`) is refused earlier, by the frontend. A lane index must be an integer literal, as on WasmGC. NaN bits are those the CPU produces, as for any native store (see math=strict above). The corpus programs `tests/corpus/8360` to `8362` run the f64x2, f32x4, i32x4 and bitwise members and the out-of-range loads and stores against Node, plain and with AddressSanitizer.

### Typed-array loops without the library

The WasmGC backend also runs plain counted loops over typed arrays in SIMD128 lanes when that gives the scalar loop's results exactly (`backend/wasmgc/loop-simd.ts`). A loop `for (…; i < n; i++)`, with `n` a literal, an unassigned local or an array's `length`, qualifies when its body only stores to typed arrays at `[i]` and folds reductions, with no calls:

- Float64Array and Float32Array values are computed in f64x2 lanes from element reads at `[i]`, literals and unassigned locals with `+`, `-`, `*`, `/`, unary `-`, `Math.min`, `Math.max`, `Math.abs`, `Math.sqrt`, `Math.floor`, `Math.ceil` and `Math.trunc`. A Float32Array element is promoted exactly and a store to one rounds once, as JavaScript computes in double and rounds at the store.
- Int32Array and Uint32Array values are computed in i32x4 lanes where every result reaches a ToInt32 (a store to an Int32Array or Uint32Array, `| 0`, a bitwise operator, `Math.imul`): there wrapping arithmetic equals the double arithmetic, whose sums are exact.
- Reductions are only those whose lanes are independent: `s = (s + x) | 0`, `s ^ x`, `s | x`, `s & x`, and `Math.min`/`Math.max` over floats (associative and commutative, NaN and -0 included). A float sum keeps its order, so that loop stays scalar.

The vector steps run only when a guard before the loop holds: the counter is an integer in the int32 range, every accessed array is at least `n` long (a read past the end is undefined in the scalar loop), at least one step remains, an integer sum starts from an int32, and every written array is either the same storage as each other accessed array (same start and element size) or does not overlap it. The original loop then runs the remaining iterations, or all of them when the guard fails. math=strict and the math library keep the scalar loop, since they canonicalise stored NaNs. `tests/corpus/8363-typed-array-loop-lanes.ts` (also a browser fixture) covers NaN, -0, f32 rounding, int32 wrapping, overlapping and shared views, short arrays and odd bounds against Node. The native backend leaves these loops to LLVM, which vectorizes few of them today: the per-element bounds branches of the arrays other than the loop's own keep its cost model from it.

### Number loops in two lanes

Loops `loop-simd.ts` does not take can still run two iterations at a time (`backend/wasmgc/loop-lanes.ts`). A counted loop `for (…; i < n; i++)` qualifies when its body only declares number locals (each once, read after its declaration) and stores to typed arrays, and every index and value is built from literals, the counter, the body's locals and locals the body does not write (an enclosing loop's counter, captured state) with `+`, `-`, `*`, `/`, unary `-`, `Math.sqrt`, `Math.abs`, `Math.floor`, `Math.ceil`, `Math.trunc`, `Math.min`, `Math.max`, and, under `fastMath` (the default), `Math.sin` and `Math.cos`. The body makes no call and reads no array.

- Every value is computed in f64x2 lanes, each lane the scalar code's IEEE operation in its order. The fast sin and cos have a lane form with the scalar routine's arithmetic; a lane the routine sends to its exact fallback makes both lanes take the scalar routine. So the loop's results are the scalar loop's bit for bit.
- Stores run lane 0's in statement order, then lane 1's. A store into a Float32Array or Float64Array at `<local> + <integer>` belongs to a group with one check per lane (the local an integer, every offset inside the array) and is then a plain store; the array's storage is read once before the loop, since nothing in the body can move or detach it. Any other store runs the ordinary store.
- The counter and the body's locals end as the scalar loop leaves them, and the original loop runs the remaining iteration.
- A loop with no trig and few operations stays scalar. math=strict keeps every loop scalar. `SCRIPTC_WASMGC_NO_LANE_LOOPS=1` turns the pass off.

`tests/wasmgc-browser/fixtures/lane-loops-exact.ts` checks each case against the same loop kept scalar.

## math3d: exact matrix kernels

`mat4MulInto(dst, d, a, i, b, j)` multiplies 4×4 column-major matrices in `Float32Array` or `Float64Array` storage at element offsets. It reads all of `a` first, and each column of `b` just before writing that column of `dst`, so `dst` may be `a` or `b` at any offsets, as in the scalar code it replaces. `mat4MulElements(te, ae, be)` is the plain-array form that reads every input before the first write. `mat4MulF64` is `mat4MulInto` for `Float64Array` storage only: natively each argument of the storage union costs an allocation, which a single product notices and a batch does not.

The library is TypeScript over the simd library. Where `v128.available()` holds (WasmGC and native code) and all three arguments are f32, or all f64, with integer offsets in bounds, the product runs in f64x2 lanes: f32 elements are promoted exactly, each column is summed in the scalar order, and the store rounds once to f32. Both backends lower those two typed products (`mulF32`, `mulF64`) to straight-line code with one bounds check per operand and loads and stores at constant offsets (`backend/wasmgc/math3d.ts`, `backend/llvm/math3d.ts`), in the bodies' order. Their bodies, which check each vector access, compute the same bits. Every other case runs the scalar body, which is the scalar computation itself: Node, mixed storage, and offsets a vector access would not reach exactly. `mat4MulIntoFast` (fastMath, not exact) dispatches the same way to `mulF32Lanes`, which both backends also write out: a's four columns as four f32x4 loads, each element of a column of b as a splat load just before that column of dst is stored, every product and sum in f32 lanes in the scalar order. A member that answers false (an offset out of range) has stored nothing, and the call runs the scalar product. The batches, `mat4MulBatchFast` (dst[d + 16n] = a × b[j + 16n]) and `mat4MulBatchRightFast` (dst[d + 16n] = a[i + 16n] × b), dispatch the same way to `batchLeftLanes` and `batchRightLanes`, which both backends write out as one range test per operand (the shared matrix for 16 elements, each run for `count` matrices, summed in i64 so a large count cannot wrap into range; `bytes.vectorRun` on WasmGC) and a loop counted down over the matrices at i32 addresses: the left batch keeps a's columns in four registers and splat-loads each column of b just before storing that column of dst; the right batch splats b's sixteen elements once and loads all of each a before storing its dst. Both read the shared matrix once before the first store and compute each matrix in mat4MulIntoFast's order, so a batch is a loop of mat4MulIntoFast's bits, and either may run in place. Their scalar bodies (Node, f64 or mixed storage, a fractional or out-of-range offset or count) are the exact products, with the shared matrix read once as well.

Measured on a bone-chain update (each matrix after its parent's, in place, f32 storage; `benchmarks/3d/kernels`), per product under Node 24 on a 2.30 GHz Xeon: the kernel compiled 16.8 ns; the scalar product compiled 39.4 ns, and under Node's JIT 32 ns. The bodies without the backend lowering took 80 ns (a bounds check and an f64 index conversion per vector access).

Measured natively on an Apple silicon Mac, per product with the loop around it, against the same file under Node: a batch of 4,096 f32 products 2.2 ns (Node 15 to 18), `mat4MulF64` 7.7 ns (Node 13.5).

## kernel: data-parallel kernels with a WGSL lane

`kernel(options, (i, io) => body)` names a body that runs once per index `i` in `[0, n)`; `await k.run(n, io)` runs it. `io` is one record of bindings: 32-bit typed arrays (`Float32Array`, `Int32Array`, `Uint32Array`), layout views (classes over a `view: DataView` with constant-offset accessors, as `layoutSource` prints them) and numbers.

```ts
import { kernel } from "scriptw/kernel";
import { VertexView } from "./vertex.gen.ts";

const step = kernel({ name: "particles_step", precision: "relaxed", tolerance: { ulps: 4, abs: 0.001 } },
  (i: number, io: { ps: VertexView }) => {
    const vy = Math.fround(io.ps.getVy(i) + 0.05);
    io.ps.setVy(i, vy);
    io.ps.setY(i, io.ps.getY(i) + vy);
  });
await step.run(N, { ps });
```

- **The body contract.** Every lane relies on it.
  - The body is `(i, io) => void`, a pure function of `i` and the bindings: no captured mutable state, no calls with effects.
  - It writes only element or record `i`, and reads a binding it writes only at `i`.
  - The indices can therefore run in any order and the bindings end the same.
  - The body is a function literal, or the name of a module-level function (`kernel(options, step)`), so a function written to the contract becomes a kernel unchanged.
- **Uncompiled**, `run` is the loop over the body: the body is plain JavaScript.
- **Compiled**, the body compiles with the program. This is the CPU lane, and the reference every other lane is checked against.
- **The GPU lane.** When the compiler's kernel analysis accepts the body, a WasmGC build also writes it as a WGSL compute entry point (below), and the run can go to WebGPU.
- **The bindings.** They are one record, not a parameter list: the compiler instantiates `Kernel<T>` per record type, and the field names are the WGSL binding names.
- **Options.** The compiler reads them as written, so they are literals:
  - `name`: a plain identifier, unique in the program;
  - `precision`: `"exact"` (the default) or `"relaxed"`;
  - `tolerance`: `{ ulps, abs }`;
  - `workgroupSize`: default 64;
  - `scalars`: the GPU type of each number binding, `"i32"`, `"u32"` or `"f32"` (the default).
- **Results.** The bindings hold the results when the promise settles. On the CPU lane the loop has run before `run` returns. On the GPU lane the writes land at settlement, so a program does not touch the bindings until it has awaited the run.

### Lanes

`run` asks which lane to use (`kernelLane`), whether the GPU lane can take this run (`kernelAccepts`), and then dispatches (`kernelDispatch`). These three members are lowered:

- **WasmGC.** Each instantiation calls the typed host module `scriptw:kernels` (`backend/wasmgc/kernel-dispatch.ts`). The calls are `lane(name)`, `check.<kinds>(name, n, …)` and `dispatch.<kinds>(name, mode, n, …)`. Each binding goes by name: a typed array or a layout view as its view over module memory, a number as itself. `instantiateWasmGc` serves a CPU module (every kernel on the CPU) when the caller supplies none, so every compiled program runs without a GPU.
- **Uncompiled.** `useKernelRuntime(host.runtime)` serves the same calls.
- **Native.** The bodies compile as written, so the CPU lane runs. Not run natively here: the LLVM helper was not built for this machine.

The loader is `createKernelHost({ manifest, wgsl, device, kernels, verify, poison, reportLimit })`, from `scriptw/host` (`backend/wgsl/kernel-host.ts`, no Node imports). `host.reports` keeps the latest `reportLimit` run reports (10,000 by default), so a program that runs kernels every frame does not keep one per run for its lifetime; `host.totals` counts every run by lane and every uploaded byte by path. `tuning` holds measurement knobs (the upload path, bind-group reuse, timestamp queries) for `benchmarks/intrinsics/kernel-tuning`.

- `kernels`:
  - `auto`: the GPU when WebGPU offers a device, else the CPU;
  - `gpu`: refuse without a device;
  - `cpu`: never touch WebGPU.
- `host.imports` is the `scriptw:kernels` module: `instantiateWasmGc(bytes, { modules: { "scriptw:kernels": host.imports } })`.
- A run:
  1. Check the bindings. Every read is in range for `[0, n)`, no written binding overlaps another binding's bytes, each record view is a whole number of records, and each integer scalar holds an integer of its type. A failed check runs the CPU loop instead and records why in `host.reports`.
  2. Copy each binding in. Bytes WebGPU takes as they are go straight to `queue.writeBuffer`, which copies at the call: a plain buffer, or a fixed memory (`views=fixed:N`). So do uploads under 64 KiB. Larger uploads from resizable module memory, which WebGPU refuses, are copied once into a mapped staging buffer from a pool, then copied on the device before the pass.
  3. Dispatch `ceil(n / workgroupSize)` workgroups, in rows of at most 65535. A kernel's bind group is reused while its buffers are the same.
  4. Copy the written bindings out, `mapAsync`, and copy the mapped bytes straight into the program's views.
- `verify: true` checks each GPU run against the CPU reference:
  - the GPU runs on the inputs as they were at the call;
  - meanwhile the CPU loop runs on the real bindings;
  - every written element is then compared. f32 elements pass within `tolerance.ulps` units in the last place of the larger magnitude, or within `tolerance.abs`; integer elements must be equal.
  - The report has the largest error in ulps and absolute, the integer mismatches, and how many elements exceeded the tolerance. Differences involving NaN, infinities or subnormals are counted apart, in `special`. The CPU's results are kept.

### Resident bindings

A binding that feeds the next kernel, or rendering, need not come back to the CPU after every run. `resident(binding, label?)` keeps its values in a device buffer between runs. The binding is a 32-bit typed array or a layout view, as for a kernel binding.

```ts
import { kernel, resident } from "scriptw/kernel";

const res = resident(ps, "particles");
for (let f = 0; f < frames; f++) {
  step.run(N, { ps, dt });        // the GPU lane leaves ps on the device and reads nothing back
  shade.run(N, { ps, colors });   // the same device buffer, with no upload
  const vb = res.buffer();        // a GPUBuffer for the render pass, or null
  if (vb !== null) pass.setVertexBuffer(0, vb); else uploadVertices(ps);
}
await res.read();                 // the values return to ps here, and only here
```

- **Residency belongs to the storage, not to a kernel.** Every run that binds the same bytes uses the same device buffer, so kernels chain without copies. Two residents may not overlap, and a binding that covers part of a resident cannot go to the GPU.
- **The copies.** A resident starts with its CPU copy current. A GPU run uploads it if the device copy is stale. A run that writes it leaves only the device copy current and reads nothing back.
  - `await res.read()` copies the device values into the binding when only the device holds them. It is the only way they reach the CPU.
  - `res.write()` tells the lane that the program changed the binding; it is copied to the device at once.
  - `res.buffer()` returns the device buffer (`VERTEX | STORAGE | COPY_SRC | COPY_DST`), current when it returns.
  - `res.copyTo(dst, dstOffset, srcOffset, byteLength)` queues a device copy into a buffer the renderer owns (`COPY_DST`). Offsets and length are multiples of 4.
  - `await res.release()` reads back, then frees the device buffer.
- **Every lane prints the same.** With no device (the CPU lane, a host without WebGPU) a resident is inert. `read()` and `release()` settle at once, `write()` does nothing, `buffer()` is `null` and `copyTo` returns `false`, so a program that takes those answers runs its own upload path. A run whose written bindings are all resident settles when it is submitted, because WebGPU runs the queue in order. On the CPU lane every run has finished before `run` returns. Either way, a frame loop need not await such runs.
- **The CPU never computes on stale bytes.** A run on the CPU (a refused kernel, or a run the GPU lane's check turned down) over a binding whose current values are only on the device throws: `kernel '<name>': a binding holds its current values on the device only; read() it before a run on the CPU`. Otherwise the run's resident bindings count as changed by the CPU, and the next GPU run uploads them.
- **What a run cannot check.** The program reading or writing a resident binding directly. Between a GPU run that writes it and `read()`, its CPU contents are unspecified; after a direct write, call `write()`. `createKernelHost({ poison: true })` fills those bytes with `0xff` (NaN as f32, -1 as an integer) while only the device holds the values, so a test shows a stale read.
- **One device.** Buffers are shared with rendering only on the device the kernels use. `createKernelHost({ device })` takes the page's device. When the program creates its own (a renderer that starts its engine), `createKernelHost({ device: "program" })` waits until the program calls `await useKernelDevice(device)`. Until then every kernel runs on the CPU.
- **Verify.** A verifying host runs the GPU on the resident device buffers and the CPU reference on the bindings, and compares each run with the CPU's results as they stood when it finished. A chain is therefore measured on the GPU's own values, as the GPU lane runs it.
- **Compiled.** The members are calls into `scriptw:kernels`, as the lane calls are: `resident.<kind>`, `write.<kind>`, `read.<kind>`, `cpu.<kinds>` (asked before a CPU run while any resident exists), `release`, and, in browser builds where `unknown` holds page objects, `buffer`, `copy` and `device`. In other builds `buffer()` is `null` and `copyTo` is `false`, which is correct there, since such a build has no renderer on the device.
- **Reports.** A run's report names its resident bindings and counts only the bytes it moved. `host.residents` lists each resident's state, uploads, readbacks and device copies.

### The accepted subset

The analysis (`backend/wgsl/analysis.ts`) reads the body as written. It accepts:

- **Values.** Each value is i32, u32, f32 or bool:
  - typed-array loads give their element type, and layout fields their u32, i32 or f32 type;
  - `| 0`, `>> k`, `Math.imul` and `Math.clz32` are i32, and `>>> 0` is u32;
  - number literals adapt to the other operand;
  - module-level `const` number literals inline.
- **Integer arithmetic, as JavaScript computes it.** A sum or difference of 32-bit values is exact in f64, and its truncation (`| 0`, `>>> 0`, or a store into an integer array) is the wrapping sum. So an untruncated sum may only be truncated: it cannot be compared, stored in a `let`, or used with `%`. Products go through `Math.imul`, or have a constant factor of at most 2^21. `%` takes a non-zero constant other than -1, since JavaScript's `x % 0` is NaN, which stores as 0, while WGSL's is `x`. Shift counts are masked by 31, as in JavaScript.
- **Math.** The whitelist is `abs`, `min`, `max`, `floor`, `ceil`, `trunc`, `round`, `sign`, `fround`, `imul`, `clz32`, `sqrt`, `sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `tanh`, `exp`, `log`, `pow`, `atan2`, and `hypot` with two arguments.
- **Control.** `if`/`else`, `?:`, `&&`/`||` on booleans, `return;`, `break`, `continue`, and loops `for (let k = a; k < b; k++)` whose bound is a constant or an integer scalar.
- **Bindings.** The body uses `io.x`, a destructured `{ x }`, or `const p = io.x`.
- **Reads affine in `i`.** An index is `c·i + d + Σ cₖ·k` with constant coefficients over `i` and loop counters with constant bounds. The manifest records each read's range, and the loader checks it per run: JavaScript reads `undefined` outside an array, and WGSL clamps.
- **Writes to disjoint slots.** Every write is at index `i` (record `i`), and a written binding is read only at `i`. So no invocation writes or reads an element another invocation writes.

Anything else keeps the kernel on the CPU, with a warning per kernel and the reason, which the manifest also records:

```text
warning SC3020: kernel 'calls_helper' stays on the CPU: the call 'helper' is not in the WGSL subset (refused.ts:15:102)
```

The other reasons have the same form, for example:

- a write at another index than `i`;
- a read of a written binding at another index;
- an index read from storage (a gather);
- f32 arithmetic in an exact kernel;
- a `Float64Array` or 8- or 16-bit storage;
- a captured `let`;
- a loop without a constant bound used in an index;
- an untyped bindings parameter;
- options that are not literals.

The program is correct either way.

### Precision classes

- **`exact`** (the default): integer and bit work only, as above. The GPU lane gives the CPU's bits; the tests require it.
- **`relaxed`**: f32 arithmetic. This class differs from JavaScript in these ways:
  - JavaScript computes in f64 and rounds at an f32 store or `Math.fround`, while WGSL rounds every operation to f32. A single `+`, `-` or `*` of f32 inputs matches, but chains and constants that are not f32 (`1 / 60`) differ in the low bits.
  - WGSL's division is within 2.5 ulp, `sqrt` inherits `inverseSqrt`'s bound, and the transcendentals have larger bounds.
  - Subnormals may flush to zero, and NaN and infinities are not guaranteed: for those inputs and results a relaxed kernel's GPU results are unspecified. A verifying run counts such differences separately (`special`), never against the tolerance.
  - Integer values used as floats convert to f32.

  A relaxed kernel states its tolerance, and a verifying run reports what it measured. A branch on a float comparison can flip under that error, and the report counts such elements rather than averaging them away.
- Without `precision: "relaxed"`, a float kernel stays on the CPU. A `math=strict` build refuses relaxed kernels for the GPU lane, as it refuses relaxed SIMD.
- Benchmarks and receipts label the GPU lane with its class.

### The sidecars

A WasmGC build of a program that imports the library writes, next to `<out>.wasm`:

- **`<out>.kernels.wgsl`**: one module with every accepted kernel as an `@compute` entry point. Each kernel has its own binding numbers in group 0, so one shader module serves every pipeline with `layout: "auto"`:
  - a uniform struct holding `n`, the row stride and the scalar bindings;
  - then a storage binding per array or record, `read` or `read_write`.
- **Record bindings** use a struct printed from the view class's accessors: each 32-bit field at its offset, with padding words for gaps and for the fields WGSL cannot hold (16-bit, 64-bit). Constants for the stride and each field's offset carry `const_assert`s that tie them to the struct's member sequence. WGSL has no `sizeof`, so the manifest's stride and layout hash are what the loader checks a view against.
- **`<out>.kernels.json`**, schema `scriptw.kernels/1`. Per kernel:
  - the entry point;
  - its precision class, tolerance and workgroup size;
  - the uniform's fields;
  - per binding: kind, access, element type or struct (stride, fields, layout hash) and read ranges;
  - its source line.

  The refused kernels are listed with their reasons and positions.

`compile()` returns both paths, the accepted kernel names and the refusals in `artifact.kernels`. A build without the library removes stale sidecars.

### Checked

- **Differential** (`tests/harness/wgsl-kernels.test.ts`, fixtures in `tests/wgsl-kernels`):
  - exact kernels (a hash mix with a loop and an i32 scalar, a three-tap stencil, a box sum over a loop counter, `% 7` and `% -7` of INT_MIN, a body named by a module-level function), relaxed kernels (a spring over `Float32Array`s, a layout-record update mixing f32, u32 and i32 fields, reciprocals of zero and a subnormal) and seven refused kernels (among them `INT_MIN % -1`) run under Node, compiled to WasmGC with no kernel host, and on WebGPU in headless Chromium;
  - the compiled CPU lane prints Node's bytes;
  - exact kernels on the GPU print Node's bytes, and every verified element is equal;
  - every verified relaxed element is within tolerance;
  - a run that would read past its input stays on the CPU with the loader's reason;
  - refused kernels carry their SC3020 reasons.
- **Resident bindings** (the same harness):
  - `resident.ts` chains two exact kernels six times on device buffers, writes a CPU change back, runs a refused kernel between GPU runs, reads plain output back and releases. Every lane prints Node's bytes, poisoned and verified too, with one upload per change and one readback per `read()`.
  - `resident-stale.ts` shows the contract on the GPU lane: a CPU run over device-only bytes throws, and a direct read without `read()` is stale (all ones when poisoned).
  - `resident-render.ts`, a browser build, draws frames from a resident's `buffer()` and through `copyTo` into a buffer the renderer owns, on the kernel host's device and on the program's (`useKernelDevice`). Its frame hashes equal the CPU lane's, which draws from the uploaded CPU copy, and nothing is read back until the final `read()`.
- **The browser gate.** `tests/wasmgc-browser/fixtures/kernel-cpu-lane.ts` checks the CPU lane in the browser profiles, and `kernel-resident-cpu-lane.ts` checks inert residents there.
- **Unit tests.** `backend/wgsl/analysis.test.ts` covers the emitted WGSL, the read ranges, the struct and each refusal.
- **Where the GPU lane ran.** In a Linux container, Chromium 158's WebGPU adapter is Dawn's SwiftShader Vulkan, a CPU implementation. That makes it a correctness lane: its times are not GPU timings. The harness has also passed on a hardware adapter: Chromium 158 on macOS 27 with an Apple M2 Pro (Dawn on Metal, adapter `apple`, `metal-3`).
- **Not built yet:**
  - a build-time check that a program never reads a resident binding between a run and `read()`;
  - gathers;
  - atomics and reductions;
  - sub-word storage;
  - a threaded CPU lane;
  - running the WGSL through the native host's wgpu.

## weak: objects by number, weakly

`WeakIds<T>` is the table a binding needs when an engine outside the program knows its objects by handle ([docs/linking.md](linking.md)). It finds the live object of a number without keeping it alive, and reports the numbers of the objects that are gone.

```ts
import { WeakIds } from "scriptw/weak";

const wrappers = new WeakIds<EngineObject>((handle) => { engineRelease(handle); });
wrappers.set(handle, object);   // in the object's constructor
wrappers.get(handle);           // the object, or undefined
wrappers.flush();               // once a frame
```

- **Reports.** The callback runs only inside `set` and `flush`, on the caller's stack, once per entry. A collection or a release never runs program code. `set` reports too, so a loop that makes and drops objects releases the old ones without a `flush`. A number entered again before its object's death was reported is not reported.
- **When an object dies.** Natively, with its last reference. An object in a cycle goes at a pass of the cycle collector: the next turn of the event loop for a young one, up to 256 turns later for one that survived an earlier pass. On WasmGC and in JavaScript, when the engine's collector finds it, and never before the current turn ends.
- **What it takes.** Instances of a class the program declares, under any number but NaN. Records, arrays and unions are refused at compile time (SC3002 on WasmGC, SC3001 natively), and natively so are built-in classes and `ProgramLifetime` classes. A table lives as long as its thread: make one per engine.
- **Native.** `scr_weak_ids.c` keeps the tables. The classes a program enters, and their subclasses, tell it as an instance is freed; other classes and other programs are unchanged.
- **WasmGC.** A lookup is two host calls. A render callback through the dispatcher costs about 80 ns with one lookup, against about 25 ns natively. A callback whose three object arguments are looked up as well costs about 365 ns, against 125 ns.

Standard `WeakRef` and `FinalizationRegistry` are still refused outside browser builds.

## Substitutions

An intrinsics manifest (`--intrinsics <file>`, or the `intrinsics` compile option) replaces functions of packages compiled into the module (`--compile-packages`) by kernels, without editing the packages (`packages/compiler/src/frontend/intrinsic-substitutions.ts`). The compiler carries only the mechanism. Which functions are replaced, and by what, is the project's choice, or a recipe's (`benchmarks/3d/recipes`).

- **Resolution.** The package is found from the entry, and its installed version must satisfy the entry's range. The module file must define the function: a top-level function the module exports, or `Class.prototype.method` / `Class.method` of a top-level class. Parameters must be plain names, with or without a default (the parameter list stays as it is, so a default is evaluated as before), and the function may not read `arguments`, be a generator or be async.
- **The rewrite.** One more step of the npm-static source rewrites: the function's body becomes `{ return <replacement>(this?, ...params); }`, padded to the old body's length with its line breaks kept, so offsets and lines stay. The replacement's import is appended to the module. The function keeps its identity, so imports, re-exports, method dispatch and dynamic calls reach the replacement. The replacement module is held to the package's `sideEffects` promise, so the package's barrels still prune as they do without the manifest: it is a function, and its module must evaluate nothing observable.
- **The body hash.** sha256 over the original function's tokens without trivia. A different hash, or a version outside the range, disables the entry with a warning. A missing hash disables it and prints the value.
- **The equivalence check.** The build imports the package module and the replacement under Node (a TypeScript replacement inside `node_modules` through its `.mjs` sibling) and runs both on generated inputs. Each case's shapes are drawn 64 times (`rounds`) with edge rates of 0, 0.1, 0.3 and 1: NaN, ±0, ±Infinity, subnormals of both widths, 2^±100, the f32 extremes, 0.1 and 1/3, among random values. A case can alias arguments (`=0`, `=this`). A `record` shape is a function that records its calls, with typed arrays and ArrayBuffers copied as they are at the call, so a case can pass an object whose methods are called (`{ "queue": { "writeBuffer": "record" } }` for a GPU device): both functions must make the same calls with the same bytes. The result, each argument's final contents and any exception (constructor and message) must match, with identity preserved: a method that returns `this` must return the receiver. A replacement that uses the simd library runs every case twice, the second time with `v128.available()` true, so the vector algorithm is checked in the fallback's lane-exact arithmetic. A difference refuses the build (SC3010) and names the case, round, argument and element.
- **Precision.** `exact` compares with `Object.is`. `relaxed-f32` accepts `ulps` f32 ulps of the larger magnitude. `fast-f32` checks finite inputs only (no edge value whose products leave the normal f32 range) and accepts `ulps` f32 ulps of the largest finite magnitude among the call's arguments and result, the error bound of an f32 sum of products. Both are refused under `math=strict`.
- **fastMath aliases.** `frontend/fast-aliases.ts` holds the compiler's own entries, applied when a package they name is compiled in and `fastMath` is on (the default): Babylon Lite's `multiplyMat4IntoBuffer` (1.42–1.43) as `scriptw/math3d#mat4MulIntoFast`, `fast-f32` within 8 ulps. They are planned and checked as manifest entries are; one that does not apply (another version, a changed body, a failed check) leaves the library's function without failing the build (`SCRIPTC_DEBUG_FAST_ALIASES=1` prints why). A project manifest that substitutes the same function wins. `fastMath: false`, math=strict and `SCRIPTC_WASMGC_NO_FAST_MATH=1` turn them off.
- **Receipts.** The capability record (`<out>.capabilities.json` and the module's section) lists each applied substitution with the package version, the body hash and the rounds checked, and `--explain-capabilities` prints them.

The check covers the shapes the manifest names. A call outside them (a string offset, a plain array where the entry checked typed arrays) gets the replacement's parameter conversions, so a manifest names every storage kind its callers use.

### Classes left out

A package can carry code a build never runs: a renderer's fallback for a graphics API the target does not have. A manifest's `leaveOut` entries name such classes, and the package on disk stays as it is.

```json
{ "leaveOut": [{ "package": "three", "version": "^0.187.0", "module": "build/three.webgpu.js", "class": "WebGLBackend" }] }
```

`scriptw project-gen` lists the candidates: the classes its run never used, largest first, in `unused-classes.json`.

The class keeps its name and its base class. Its members are gone, `new` of it throws `WebGLBackend is left out of this build`, and whatever only its members used is not compiled. Line numbers stay. A version outside the range keeps the class with a warning, and a class the module does not declare at its top level refuses the build.

## Upload kernels

Much of a renderer's per-frame CPU work ends in an upload: the CPU fills an array, and `queue.writeBuffer` copies it to a GPU buffer. An intrinsics manifest's `uploadKernels` entries ask the build to find such loops in a package compiled into the module, and to run them on the kernel lane, without editing the package (`packages/compiler/src/frontend/upload-kernels.ts`). Unlike a substitution, no replacement is written by hand: the compiler finds the site, proves it qualifies, and generates the kernel.

```json
{ "uploadKernels": [{ "package": "@babylonjs/lite", "version": "~1.42.0", "mode": "lower" }] }
```

- **Scope.** Each entry names a package (`--compile-packages`) and, optionally, a version range. `"program": true` scans the program's own modules. `mode` is `report` (the default) or `lower`. Lowering covers packages only: in a program's own code, write the kernel with `scriptw/kernel`.
- **The report.** The build writes `<out>.upload-kernels.json` and puts it in the artifact (`artifact.uploadKernels`). It has one entry per `writeBuffer` site: `lowered`, `lowerable` (report mode), or `refused` with the first condition that failed. `node benchmarks/3d/upload-sites.mjs [package ...]` runs the same analysis without a build. `--explain field:version` lists every use of a field's arrays and, for each write, whether a change of the version covers it.

A site qualifies when all of these hold:

- **The upload** is `<device>.queue.writeBuffer(buffer, offset, a.buffer, a.byteOffset, size)`. The queue may be a `const` copy of `<device>.queue`.
- **The producer** is the `for (let i = 0; i < n; i++)` loop right before the upload.
  - It writes `a` at `k * i + c` for every c in [0, k) and nothing else, and `size` is n × 4k bytes.
  - Its body is const locals, inner loops with literal bounds (unrolled, up to 64 iterations), and stores.
  - A stored value is a copy of an input element, a literal, or a sum or difference of input elements and loop-invariant numbers.
  - The inputs are 32-bit typed arrays or Float64Arrays. Indices must be affine in `i`: a gather is refused.
- **The output is scratch.** `a` is either a local that does not leave the function, or a field that every function of the scanned code only allocates, writes element by element, and uploads right after a loop that writes all of it. No CPU code reads it, so a frame whose loop ran on the GPU leaves nothing stale behind.
- **The inputs are versioned.** The function returns early when one of its parameters equals `O.v`: the library's own promise that nothing it uploads has changed. Every input must be a field of `O`.
  - Every write to those fields anywhere in the scanned code must be in a function that also assigns `.v` on the same object. That covers element stores, `set`, `fill`, `copyWithin`, `sort`, `reverse`, and passing the array to a call that does not only read it. The assignment may be direct, through the functions it calls with the object, or, when the object is a parameter, in every caller.
  - A function counts only when all its callers are visible: it is never passed or stored as a value, and it is not async.
  - A `subarray` of an input counts as the input itself, and an argument a callee only reads is a read.
  - An input array that escapes refuses the site: returned, stored elsewhere, or read by string key.
- **The scanned code** is the named packages and the program's own modules. The program is always read for writes to those fields. Code outside them that writes a library's private arrays is outside the proof.

The lowering:

- **The rewrite.** It is one more step of the npm-static source rewrites, so the package on disk is unchanged and line numbers stay. The loop and its upload are wrapped in `if (!run(...)) { … }`, where `run` is a generated module beside the output (`<out>.upload-kernels/site-<n>.ts`).
- **CPU lane.** `run` answers false on the CPU lane, so the library's own code runs there. It also answers false when the arrays are not of the kinds the build saw, and until the kernel host has taken the library's own device: `useKernelDevice` with the device of the upload, refused when the host runs on another one.
- **GPU lane.** `run` keeps the inputs as residents of the owner object, keyed by the arrays' identity, and uploads them again only when `O.v` changes. It runs the kernel into a resident output, and `copyTo`s that output into the upload's buffer. Nothing comes back to the CPU.
- **Precision.** A loop of copies and literals is an exact kernel. Sums go to the GPU as f32 pairs: hi = fround(x), lo = fround(x − hi) for Float64Array elements and JavaScript numbers. Each sum is computed as (Σ hi) + (Σ lo) in f32, so the kernel is relaxed (2 ulps, abs 1e-6), and refused under `math=strict`. A verifying host measures each run against the kernel's CPU body.

What the scan finds in the libraries in `benchmarks/3d` (Babylon Lite 1.42.0, three.js 0.187.0, Babylon.js 9.38.0):

- **Babylon Lite** has 106 `writeBuffer` sites. One qualifies: `uploadBillboardInstances`, the floating-origin re-base of billboards, the site the hand-written recipe targets.
  - The rest mostly upload whole arrays filled elsewhere (48), sub-ranges for dirty updates (24), or arrays with no producing loop before the upload (24).
  - The sorted-billboard path is refused for its gather through the sort's indices.
- **three.js and Babylon.js** upload through one buffer manager each, far from the loops that fill the arrays (three.js through `BufferAttribute.needsUpdate`). Reaching those producers needs the analysis to follow attribute arrays from the frame loop to the manager. It does not do that yet.

`benchmarks/3d/recipes/lite-billboard.auto.intrinsics.json` lowers the billboard site in a build of `benchmarks/3d/lite-billboard`. It is reported as its own lane (`lite-billboard.auto`), never the headline.

## Kernel discovery

The compile option `experimentalKernelDiscovery` lists every loop of a program, packages compiled in included. For each it says whether a WGSL kernel could compute the loop and, if not, the first reason why (`packages/compiler/src/backend/wgsl/discover.ts`). It reads the IR after lowering, so a library is seen as it was compiled. An untyped JavaScript loop shows the untyped operations the frontend left in it. Nothing is lowered.

- **`"report"`** writes `<out>.kernel-discovery.json`: one entry per loop, with its function, file and line, and its loop nesting depth.
  - An accepted loop has its precision class, the typed arrays it reads and writes, and the numbers it reads from outside the loop (its uniforms).
  - A refused loop has its category and reason (SC3020). The categories are `shape`, `untyped`, `call`, `allocation`, `js-array`, `object`, `control`, `carried`, `gather`, `scatter`, `dependence`, `storage` and `other`.
- **`"count"`** also makes each loop report its trips at run time to `globalThis.__kernelDiscovery`. A counted loop whose bound can be read again calls `enter(site, bound, start, inclusive, step)` once per entry; any other loop calls `step(site)` once per iteration. A count build is a measurement build: its times mean nothing. `node benchmarks/3d/discover.mjs` runs count builds of the 3d scenes and prints trips per frame. `node benchmarks/intrinsics/discover.mjs` does the same for the intrinsic-library apps, with trips per run.

A loop is accepted when all of these hold:

- **Shape.** It is `for (let i = start; i < bound; i++)` (or `<=`, or `i += k` with a constant k > 0), and the body doesn't write `i`.
- **Body.** It is typed number locals, `if`, `continue`, inner counted loops, typed-array element stores, and numbers: literals, locals, arithmetic, comparisons, pure `Math` functions, and loop-invariant numeric fields.
  - An inner loop's range may be literal or set by the loop's values (an invariant bound, a start from the outer index). Each invocation runs it, but a write its variable moves is refused when the range isn't literal.
    - A literal range is integer literals. `k < 2.5` (k reaches 2) and a start of 0.5 (every index a non-index) are refused.
    - A body that writes an inner loop's variable is refused: the range no longer bounds it.
    - The loop's own start and bound, when literals, are integers too: a start of 0.5 or a bound of 2.5 is refused (the kernel generator also refuses a non-integer start).
  - **Small calls.** A call of a small function or method is read as its body: one `return <value>` or one statement, no loop, at most 80 nodes, not async, three deep. Each parameter is bound to its argument. View accessors (`ps.getVy(i)`) and wrappers (`sqrt(v)`) are seen through this way.
  - **DataView records.** `view.getFloat32(offset, true)` and `setFloat32` (Int32, Uint32 too) are 32-bit word accesses of the view's bytes. The offset must be affine in `i` and a multiple of 4, and the access little-endian.
- **Reads.** Typed arrays the loop doesn't reassign, at indices affine in `i` or at a stride set by an invariant number (`src[y * width + k]`). Anything else is a gather.
- **Writes.** Typed arrays of 32-bit or wider elements at indices affine in `i`, each array at one stride, so that every iteration writes only its own elements. A read of a written array must stay inside the iteration's own elements.
- **No state between iterations.** A local of the enclosing function that the body assigns must be set before it is read in each iteration, or be a reduction. Otherwise it is carried: a recurrence or a scan, refused (crc32's register, a running prefix).
- **Reductions.** A local the body only folds is a reduction, each iteration contributing to it in any order. Its forms:
  - `s += x` or `s = s + x`;
  - `s = (s + x) | 0`, an int32 sum;
  - `s = s | x`, `& x` or `^ x`;
  - `s = Math.min(s, x)` or `Math.max`;
  - `if (x < s) s = x` (or `>`, `<=`, `>=`, either side).

  `x` must not depend on `s`, and `s` must appear nowhere else in the loop. The report lists each with its fold and precision:
  - an int32 sum and a bitwise fold are exact;
  - a min or max of f32-exact values (elements of 32-bit arrays, integers) is exact, comparing as JavaScript compares, so a NaN is never taken;
  - any other sum, and a min or max of values computed in f64, is relaxed.
- **Parameters.** An untyped array parameter has the element kind every caller passes, when the function is never used as a value. An untyped `a.length` of a guarded array is a uniform.
- **Precision.** An accepted loop is `exact` when it only copies, compares and does integer work, and `relaxed` when it does float arithmetic or touches Float64Array elements, which the GPU computes in f32.
- **Untyped loops, under guards.** In untyped JavaScript, a loop is accepted when the analysis can name the checks that make it typed. They are listed as the loop's `guards`:
  - its bound is an int32 number;
  - each untyped array is a typed array of the one kind the program stores under its property, found program-wide from object literals, assignments and the frontend's property helpers. A value stored from a local that its function declares once and never assigns again counts as that local's initializer (`const next = new Float64Array(n); s._anchor = next`). With `experimentalPageBuffersStayPage` such a local is untyped, and its initializer still gives the kind;
  - each untyped number is a number;
  - a written array doesn't overlap another the loop reads or writes. Typed loops get this guard too.

  The untyped element reads, stores, arithmetic and comparisons the frontend leaves are then read as the number operations.

**`"lower"`** also lowers accepted loops of one shape (`packages/compiler/src/backend/wgsl/auto-lower.ts`): a loop whose one output the next statement uploads whole with `<device>.queue.writeBuffer(buffer, offset, out.buffer, out.byteOffset, size)`, and that no CPU code reads.

- **No CPU reads.** Every use of the output's property anywhere in the program is an element store, or `.buffer`/`.byteOffset` in an upload right after a loop that writes it.
- **Generated WGSL.** It is generated from the loop's IR into `<out>.kernels.wgsl`, with the manifest's `auto` entries.
  - 32-bit arrays bind as words, so copies are bit for bit.
  - Float64Array inputs and numbers bind as f32 pairs, and a sum or difference involving a pair is (hi ± hi) + (lo ± lo), as the upload kernels compute it.
- **The site** becomes `if (!autoUpload.<site>(...)) { loop; upload; autoVerify.<site>(out) }`, calls of the `scriptw:kernels` host module.
  - The kernel host checks every guard, and also that each index stays inside its array and that the upload's size is the loop's output.
  - It then copies the inputs in, runs the kernel into its own buffer, and copies that into the upload's buffer in queue order. Nothing comes back to the CPU, so the program stays synchronous.
  - A failed guard, a host without the program's device yet, or a loader without a kernel host answers false: the loop and its upload run as written.
  - With `verify`, the host computes on the GPU, the loop runs, and `autoVerify` compares the two outputs.
- **Residency.** The inputs are uploaded only when they may have changed, when the program proves it. The proof:
  - the function returns early when a parameter equals `<O>.<v>` (the library's promise that nothing it uploads changed while `<O>.<v>` didn't);
  - every input is a property of `<O>`;
  - every write to those properties anywhere in the program goes with a change of `<v>` on the same object: in the function that writes, in a function it hands the object to, or in every caller when the object is a parameter of a function never used as a value. A write is an element store, `set`, `fill`, `copyWithin`, `sort`, `reverse`, or handing the array to a call that doesn't only read it.
  - No input is returned, stored elsewhere, captured by a closure, or written in an async function.

  The call then passes `<O>.<v>`, and the host uploads an input again only when that value, or the array, changed since its buffer last took it. The manifest's `version` names the proof, and the report notes why one failed.
- **Other loops.** An accepted loop whose output the CPU reads isn't lowered: a GPU result comes back only asynchronously.

**`"shadow"`**, for test and bench builds only, also runs the outermost accepted loop of every other nest beside its kernel (`packages/compiler/src/backend/wgsl/auto-kernel-gen.ts`).
- **The site.** `autoShadow.<site>(...)` before the loop copies its inputs in and runs the kernel; `autoCompare.<site>(...)` after it compares the CPU's results with the GPU's once they are read back. The loop runs as written, and its result stays the program's.
- **The comparison:**
  - written arrays are compared bit for bit for exact kernels, and within the tolerance for relaxed ones;
  - folds are compared after the host folds the GPU's per-workgroup partials with the loop's initial value. Exact folds must be equal. A relaxed sum must be within (⌈log₂ n⌉ + 2) f32 roundings of Σ|x|, which the kernel accumulates beside it.
  - An inner float accumulation of L terms of magnitude at most M is bounded by L²·M·2⁻²⁴, from the run's own trip count and inputs.
- **The report** gives the GPU's time, from submit to results mapped, beside the CPU loop's, with the bytes moved (`shadow: true`, `gpuMs`, `cpuMs`, `bytesIn`, `bytesOut`). A program that doesn't yield sees its map callbacks only when it does, and its runs queue behind each other, so `gpuMs` is an upper bound.
- **Replays.** The kernel host's `replayShadow(times)` runs each shadow kernel's last run again, one at a time, once the program has finished and the queue is empty, while the page only waits. Its `ms` is one pass's round trip (copies in, the pass, results mapped), the time a program waiting on the GPU would see. `submitMs` is the part the page spends copying in and encoding. `benchmarks/intrinsics/shadow.mjs` prints both beside the CPU loop's time.
- **What the generated WGSL covers:**
  - int32 work with JavaScript's semantics (wrapping arithmetic, masked shifts, `>>>` as u32, `Math.imul`, `clz32`), and integer constants from 2³¹ up to 2³² as u32 (a mask such as a CRC polynomial, whose ToInt32 is its bit pattern);
  - narrow integer arrays read from their words, and DataView records as words;
  - inner loops over ranges the loop's values set, read from integer uniforms;
  - inlined helper bodies;
  - reductions: a per-invocation accumulator, then a workgroup tree into one partial per workgroup. Integer sums use a 64-bit accumulator; int32 sums, bitwise folds and min/max use their own type, with JavaScript's comparison so that a NaN is never taken.
- **The report** says, for each top-level accepted loop, `lowered` (the kernel's name) or `notLowered` (why).

The billboard upload of compiled-in Babylon Lite (`uploadBillboardInstances`) is accepted with nine guards and lowered, with no intrinsics manifest. In the harness, the lowering of the same upload in a small library leaves the same bytes in the GPU buffer as the source-level upload kernel and as the library's own loop (`tests/harness/wgsl-kernels.test.ts`).

**The upload site's lane.** Under `kernels: "auto"` (a page's default), the kernel host's `autoChoice` is `"measured"`. Each upload site whose kernel is exact then runs the kernel or the program's own loop, whichever costs the page less script time per run, as measured while the page runs.
- The measured choice switches only between paths whose results are bit-identical. An exact kernel's bytes are the loop's, so switching it is invisible.
- A relaxed kernel (its results within a declared tolerance of the loop's) takes the kernel whenever its guards pass, as under `"gpu"`. Its results then do not change with the path the chooser takes.
- `autoChoice: "measured-relaxed"` measures and switches relaxed kernels too, for a program that accepts results that differ within the tolerance from run to run.
- Under every choice, the runs before the kernel is ready on the device run the loop.
- The GPU path is timed from the call to its return: inputs in, the pass, the copy and the submit.
- The CPU path is timed from the call's `false` to `autoVerify`, which the site calls after the loop and its own upload. The runs before the kernel is ready measure it.
- The first GPU run at a trip count creates the kernel's buffers and is not counted.
- An estimate holds for trip counts within a factor of two. A run that is cheaper than the estimate replaces it; a dearer one moves it a fifth of the way. A slow first run or a stall therefore does not pin the choice.
- Every 512th call runs the other path once, whatever its estimate, so a path that became cheaper is found again.
- Script time is what the page waits for; the GPU's own time runs beside it.
- `kernels: "gpu"` (or `autoChoice: "gpu"`) keeps the kernel whenever its guards pass.

## Typed loop twins

`experimentalTypedLoopTwins` (browser native dyn, opt-in) gives each loop kernel discovery accepts a second, typed body: loop versioning for untyped loops over typed arrays (`packages/compiler/src/backend/wgsl/loop-twins.ts`). The twin is chosen once, at loop entry:

```
ok = <each untyped array is a compiled typed array of its kind> && <each untyped number and the bound is a number>
if (ok) { <the arrays as typed locals, the numbers as f64 locals>; ok = <every index the loop reaches is in range>; if (ok) <the twin> }
if (!ok) <the loop as written>
```

- **The guards:**
  - Each array's kind is tested with `dyn.rawTypedIs`, which is true only for a compiled typed array of that kind. A page view (a Float32Array over a page ArrayBuffer, with `experimentalPageBuffersStayPage`) is not one.
  - Each number is tested with `typeof`.
  - The range guard bounds every index the loop reaches from the trip count. It covers the induction's affine indices and an inner loop's constant range.
  - A guard that fails runs the loop as written, so results are bit for bit today's.
- **The twin:**
  - An element read is a typed read; an element write is a typed store, which converts as the element kind's own store does (wrapping, clamping with ties to even, rounding to f32).
  - The untyped arithmetic and comparisons between numbers are f64 operations.
  - The twin makes the loop's reads and writes in the loop's order, so arrays that share memory (two views of one buffer, at any offset) read what the loop would.
- **No twin** for:
  - a reduction;
  - DataView words;
  - an index the guards cannot bound (a gather through another array);
  - a call the twin does not see through;
  - a write to an array or number binding;
  - an array read from a field inside the loop;
  - a loop whose arrays are typed already;
  - and loops kernel discovery refuses, including 8- and 16-bit writes (a GPU limit a CPU twin would not need).
- **Where it applies:** after the auto lowering, so the loop an upload site keeps for the CPU gets a twin too. `<out>.loop-twins.json` lists each accepted loop with `twinned`, or the reason it has none.
- **For a whole test run:** `SCRIPTC_WASMGC_TYPED_LOOP_TWINS=1` turns the option on for every WasmGC build that doesn't set it. `SCRIPTC_WASMGC_KERNEL_DISCOVERY=report|count|lower|shadow` does the same for `experimentalKernelDiscovery`. A build's own options win.
- **Babylon Lite compiled in:** `uploadBillboardInstances` gets a twin; `uploadSortedBillboardInstances` (a gather through the sort order) does not.

## Later items

These are designed but not built:

- **Guaranteed tail calls.** A `tailcall(f, ...args)` intrinsic, or a pragma on a function, whose `return f(x)` must not grow the stack.
  - WasmGC: `return_call` and `return_call_ref`. The feature is already in the module's feature set, and no module uses it today.
  - Native: LLVM's `musttail`, which needs caller and callee signatures to match. The int32 call ABI can make two functions with the same TypeScript signature differ, so the lowering would pin both to one ABI.
  - Uncompiled JavaScript: a trampoline, with the call returning a thunk the caller loops on.
  - Refusal: a site the backend cannot make a tail call (a mismatched signature, a call inside `try`) is refused at compile time, not silently grown.
- **memory64.** Buffers over 4 GiB. WasmGC module memory is 32-bit with a declared maximum of 4 GiB.
  - The first step is a clear refusal at that limit: an allocation that would cross it throws a `RangeError` naming the limit, rather than an engine out-of-memory trap.
  - memory64 itself (`i64` addresses, about a 10 to 15% slowdown on bounds checks in current engines) would be a capability mode (`memory=64`) with that refusal as its fallback. Engine support is still partial (Chrome 133, Firefox 134, not Safari).
- **Packed arrays.** `Int8[]` and `Uint16[]` contract element types are not built. Packed array storage on WasmGC (`array i8`) needs the array representation to vary by element contract. Typed arrays (`Int8Array`, `Uint16Array`) are already packed on both targets.
- **f16 hardware conversion natively.** F16C (x86-64-v3) and NEON `fcvt` through LLVM's `fptrunc double to half`, once the runtime pack's CPU levels select it. The conversion would be the same, and faster.

## Verification

- **Corpus:**
  - `4729-intrinsics-int.ts`: every int operation over edge values;
  - `4730-intrinsics-int-fields.ts`: packed contract fields;
  - `4731-intrinsics-strict-math.ts`: about 40,000 results hashed by their bits;
  - `4732-intrinsics-f16-layout-atomics.ts`.

  Each matches Node on WasmGC, native and native with AddressSanitizer. The native runs used LLVM 22.1.8 and Zig 0.16.0 on linux-x64.
- **Contract checker:**
  - `4733-contract-types-both-backends.ts` (Immutable over a class, `fill` on an `Int32[]`, a module-level `Int32` counter, the fixed-width types), with 4630, 4631, 4632, 4638, 4640, 4641 and 4642, matches Node natively and with AddressSanitizer. 4633 and 4634 stop before the checker (an inspection the fork does not lower, and `@scriptc/threads`, which the fork does not have).
  - On WasmGC, 4630, 4631, 4632, 4640, 4641, 4642 and 4733 match Node. 4633 and 4638 stop on WasmGC coverage the fork does not have yet, before the checker runs.
  - Upstream's 4636, 4637 and 4639 are not ported: they stop on the fork's frontend (an inspection, `worker_threads`), and 4639 traps natively with the checker off too.
- **Unit and package tests:**
  - `packages/compiler/test/contract-check.test.ts`: 15 accept and refuse cases for the integer types;
  - `packages/compiler/test/int32-array-contracts.test.ts` and the 21 `tests/diagnostics/contract-*` programs, ported from upstream with their snapshots;
  - `packages/compiler/src/backend/wasmgc/capabilities.test.ts`: the math mode, the key and the record;
  - `packages/intrinsics/test/fallbacks.test.ts`: f16 engine against software, math against V8, the generated layout class, the pragma.
- **The installed package:** `npm/wasmgc/test/samples/intrinsics.ts` imports every subpath. It runs under Node and through `scriptw run`, and native builds match.
- **Not run here:** macOS, Windows and arm64 native targets, and browsers other than Chromium.
