## Reading the results

- **The library-performance changes leave these modules as they were.** The f64x2 lanes in the simd library, intrinsic substitutions (`--intrinsics`), `scriptw/math3d`, and the web host's `typeof` and WeakMap changes build every app's `main.ts` and `baseline.ts` to byte-identical modules (compared before and after on one machine), so the table stands. The f64x2 lanes and the matrix kernels have their own measurements in `benchmarks/3d/RESULTS.md`.
- **Correctness held everywhere.** Each app's six lanes, plus the extra ones, printed the same checksums, sizes and hashes: physics' state hashes, the codecs' round trips and the blur's image on every thread lane (JavaScript, WasmGC under Node and in Chromium, native) and through the task ring.
- **int (hash, bitset, lz4, qoi).**
  - On WasmGC the library pays off where the baseline's JavaScript idiom compiles badly (per-kernel tables):
    - xxHash32's rotates: 290 ms as shift pairs, 79.8 ms as `i32.rotl`;
    - the bitset scan's popcount and ctz: 302 to 159 ms;
    - LZ4's compressor, whose match extension uses `ctz` over 4-byte words: 118 to 67.8 ms.
  - xxHash64 over bigints: 23.2 ms in the WasmGC baseline and 6.2 ms with the library, against 12.3 ms in V8's JavaScript. Natively, 11.3 against 1.5 ms. A 64-bit chain of library calls stays in i64 registers and crosses to a bigint only at its ends.
  - Natively the 32-bit baselines were already close: LLVM recognises shift-pair rotates itself. The library still gains on xxHash32 (95.0 to 29.5 ms here; 63.2 to 45.6 in an earlier receipt) and less clearly on LZ4's compressor (63.6 to 59.0 ms).
  - QOI's work is byte loads and branches, which the library does not change. It is in the set as a control.
- **math (physics).**
  - The strict-math library gave the same doubles on every lane. Here the `Math` baseline happens to agree too: V8 and the native runtime both ship V8's fdlibm, and the step's `pow` arguments happened to round the same. Only the library guarantees it, on other engines, CPUs and inputs.
  - The library costs 1.3× to 2× V8's built-in Math as plain JavaScript (one call per function, typed-array word access; 2.0× in this receipt), and nothing on WasmGC, where it calls the same in-module routines `Math` uses.
  - Natively it runs at 0.79× of JavaScript, against 0.53× for `Math`: the runtime's C port is faster than the generated TypeScript bodies compiled.
- **layout (snapshot, particles).** Two effects pull in opposite directions.
  - Zero copy wins where it removes work: in particles the simulation writes the upload buffer in place, and the JavaScript lane is 0.76× the objects-plus-DataView baseline.
  - The generated class's accessors (`getX(i)` over a `DataView` in a class field) took a record index as a double. On WasmGC a class method had no i32 parameters, so every access ran ToIndex on a double offset (truncation, a NaN test, double bounds compares); the field load itself was not the cost. A probe of the same accessors, 2000 records × 500 rounds, took 17.1 ms as methods against 6.2 ms as free functions with an i32 index, and 13.8 ms for those functions with the i32 ABI off. Natively, a method no call site could narrow got no i32 entry, and its access took the same double path.
  - The accessors now take the integer path. On WasmGC a class method that reads or writes typed-array or DataView storage gets an i32 entry for its direct calls whose index is a proven int32 (other calls, virtual dispatch and dyn code run a double-ABI copy of the body), and a double offset that is an in-bounds int32 takes an integer bounds test on both backends. Snapshot went from 95.6 to 30.6 ms on WasmGC (23.5 ms for the object baseline) and from 43.3 to 22.2 ms natively; particles from 190 to 98.7 ms on WasmGC. Measured in this run before the change (same machine): snapshot wasmgc 95.6, native 43.3; particles wasmgc 190, native 20.4.
  - Natively the accessors then stayed real calls: past LLVM's cost threshold, and with more call sites than the loop-callee rule took (two). A one-statement leaf called only from loops now inlines at up to 32 call sites, so no accessor call is left in the snapshot binary: 22.2 to 13.3 ms. Particles, whose accessors were already inlined, is unchanged (21.1 ms). A dual int32 entry for the accessors was measured first and dropped (25.0 against 22.5 ms): the integer test for double offsets already covered it.
  - Both apps are still slower compiled than their object baselines: snapshot 25.1 against 15.2 ms on WasmGC and 17.2 against 9.5 ms natively, particles 163 against 139 and 26.5 against 14.7 ms. Each access still reads the view's base and length through the class field and tests its bounds; lowering the generated accessors to direct memory operations, or hoisting those reads out of the caller's loop, is the next layout item.
- **f16 (f16-mesh).**
  - The engine's `Float16Array` (the `js` lane) is the fastest conversion: V8 converts in C++. The library's JavaScript entry uses it (`js+fallback (engine)`, 2.1×).
  - The software path in plain JavaScript is 10.7×, and WasmGC's conversion in wasm is 6.4× (8.8× before the WasmGC integer work below). It works on the double's bits with `i64.reinterpret`; a first version through a Float64Array scratch word took 1072 ms.
  - Natively, the runtime's C conversion is 3.4×; F16C and NEON instructions are a later item.
  - The baseline has no compiled lanes: neither backend lowers `Float16Array` or `Math.f16round` (SC2020). This gap is why the library exists.
- **atomics (blur).** The Threads table has the thread lanes, each the median of three runs on this 4-core machine, against single-threaded JavaScript run the same way (147 ms for `baseline.ts`, 148 for `main.ts`).
  - JavaScript with four worker threads over `SharedArrayBuffer`s ran at 0.51× (74 ms).
  - The task ring's owner-thread drain (threads=off) gives the same image at 1.07×.
  - WasmGC threads=shared: one instance of `shared.ts` per worker, every instance importing one shared `WebAssembly.Memory` that holds the image, the scratch rows and the counter cell, which the host passes to the link exports as byte spans. Under Node it runs 155, 70 and 38 ms for 1, 2 and 4 workers (4.1× at four), and in headless Chromium 158, cross-origin isolated with one module Worker per thread, 142, 83 and 45 ms. Four WasmGC workers run at 0.26× of single-threaded JavaScript, ahead of four JavaScript workers (0.51×).
  - Single-threaded, the WasmGC kernel is now level with V8's JavaScript (threads=off 156 ms, 1.06×; it was 4.8× before the WasmGC integer work below).
  - Native threads: `shared.ts` built as a thread-instanced library (`abi.instance_per_thread`), with a small pthreads host (`native-host.c`) that keeps the buffers in its own memory and passes them as `mutable-bytes`. One thread runs at the native executable's speed (75 against 69 ms), and 2 and 4 threads at 46 and 25 ms (0.32× and 0.17× of JavaScript).
  - Three compiler gaps stood in the way and are fixed, each with its test. A link build on a shared memory recorded `threads=off`; it now records `threads=shared`, and so does `--explain-capabilities`. Instances on one shared memory each kept their own allocator heap top, so they could hand out the same blocks. And a library build left its module constants as globals inside every loop, which made the native kernel 3× slower as a library (212 ms) than as an executable (72 ms).
  - The native lane is a library, not `workers.ts` compiled: the native frontend does not lower `worker_threads` yet (SC2020 on `new Worker`).
- **WasmGC integer typed-array access.** The blur's WasmGC lane went from 658 ms to 156 ms (4.8× to 1.06× of JavaScript) through five compiler changes, each with its test:
  - The WasmGC copy of the integer-range analysis read a `for` loop's update from the loop header's facts, where the counter's range runs to 2^53, so `for (let k = -R; k <= R; k++)` kept an f64 counter. The update now sees what the condition proved, as the shared analysis does.
  - Atomics results are the element's exact int32 (uint32 for `Uint32Array`), and a method reaching storage through Atomics, or calling such a method, takes the i32 call ABI like a storage accessor: the work counter's `claim` reaches `blurBand` as an int32.
  - An index its range proves in [0, 2^31) is that i32, with no double round trip or integrality test, and `Math.min`/`Math.max` over int32 operands compare and select in i32 (in i64 for a clamp over wider exact integers, such as an i64-shadowed row counter). In the horizontal pass alone this was 185 to 60 ms.
  - Typed-array bounds versioning now also versions a region whose indexes have ranges only when a never-assigned number parameter is an integer (`y0 = band * BAND`), with `band === (band | 0)` in its guard, so the kernel's reads run without bounds checks.
  - Wasm has no on-stack replacement, and single-caller inlining had folded `runJobs` and `blurBand` into the program's top level, which runs once: the kernel ran in V8's baseline tier (Liftoff) for the whole program, 290 ms against 108 ms with Liftoff off. A function holding a loop that the top level calls now stays out of line, and its later calls run optimized code: 290 to 136 ms.
  - Elsewhere, the WasmGC baselines that run their work from the top level gained most: bitset's sieve 205 to 129 ms, blur's baseline 683 to 247 ms, f16-mesh 344 to 219 ms. The other apps' differences are within this machine's noise (an interleaved before-and-after of particles, snapshot and bitset showed no regression).
- **Sizes.** The libraries add little to a module: the hash app is 6.5 KiB of WasmGC with the int library against 7.8 KiB for its baseline, because lowered calls emit no bodies. Native binaries are dominated by the runtime (about 440 KiB).

## What was not measured

- Thread lanes for the other apps. None of them splits without changing its output: xxHash32 and LZ4 over independent chunks or blocks give different hashes and streams than over the whole input, so their checksums could not match the single-threaded lanes.
- Browsers: apart from the blur's Chromium row, every WasmGC lane ran under Node 24's V8.
- Other machines: these are runs on one 4-core x64 Linux container, single runs except in the Threads table. Timing noise is often ±10% and sometimes much more: the blur's single `js` run took 216 ms here and its three runs 130 to 147, and particles' WasmGC lane alternates between about 120 and 200 ms across runs of one build.

## The object model's shapes and the iteration check

The WasmGC object model's shapes that carry accessors and attributes, and the array iteration check remembered per page epoch (`../3d/RESULTS.md`), change nothing here: every app's `baseline.ts` and `main.ts` compiled to byte-identical release modules before and after them (f16-mesh's baseline does not build in either). These apps are typed programs outside the browser target, which neither change reaches, so the timings above stand.

## Native SIMD: scriptw/simd and scriptw/math3d

The LLVM backend now lowers the simd library (a `v128` is a `<2 x i64>` register value, `v128.available()` is true natively) and math3d's typed matrix products (straight-line f64x2 code, one bounds check per operand). This is the opt-in intrinsics lane: it changes nothing for a program that does not import these libraries, and the nine apps above import neither (checked for `hash` and `physics`: identical LLVM IR before and after). Before is the compiler without this change, where native code compiled the simd library's bodies and the kernels took their scalar paths; after is this change, built on the same machine (4 × Intel Xeon @ 2.10 GHz, LLVM 22.1.8). `benchmarks/3d/kernels/mat4.ts`, release build, ns per 4×4 product over 4,096 products, best of 100 rounds, best of five runs. "scalar" is the product written as plain TypeScript in that file; "kernel" is `mat4MulInto` (`mat4MulElements` for plain arrays). Every lane printed the same checksum, and the chains are identical bit for bit.

<table>
<thead><tr><th>Product</th><th>native scalar</th><th>native kernel, before</th><th>native kernel, after</th><th>Binary size, before → after</th></tr></thead>
<tbody>
<tr><td>f32 chain (<code>mat4MulInto</code>)</td><td>27.6</td><td>66.2</td><td>36.7</td><td rowspan="3">412,592 → 423,232 bytes (+2.6%)</td></tr>
<tr><td>f64 chain (<code>mat4MulInto</code>)</td><td>28.8</td><td>63.3</td><td>28.8</td></tr>
<tr><td>plain arrays (<code>mat4MulElements</code>)</td><td>27.4</td><td>27.5</td><td>27.4</td></tr>
</tbody>
</table>

Before, the kernel was slower than the plain scalar code natively: it took its scalar body through the `Mat4Storage` union. After, the f64 kernel is level with the scalar code LLVM already vectorizes, and the f32 kernel is still about a third slower than it (the dispatch's storage and offset checks; the scalar file's function takes one storage kind). The plain-array form has no vector path on either backend. Reproduce with `node benchmarks/3d/kernels/run.mjs`, whose native lane builds `mat4.ts` with `--optimization release`.

## WasmGC: SIMD128 for plain typed-array loops

This is not an intrinsic library: the WasmGC backend now runs counted typed-array loops in SIMD128 lanes when the result is exactly the scalar loop's (`backend/wasmgc/loop-simd.ts`, docs/intrinsics.md). `benchmarks/typed-loops/loops.ts` (no library imports), 65,536 elements, 20 calls per round, best of 40 rounds, ms; `node benchmarks/typed-loops/run.mjs` (after) and `node benchmarks/typed-loops/run.mjs <checkout of the compiler before this change>` (before), on the machine of the section above. Both lanes print the same results as `js`.

<table>
<thead><tr><th>Kernel</th><th>js</th><th>WasmGC before</th><th>WasmGC after</th></tr></thead>
<tbody>
<tr><td>axpy f64 (<code>d[i] = a * x[i] + y[i]</code>)</td><td>1.86</td><td>2.65</td><td>0.87</td></tr>
<tr><td>clamp f64 (<code>Math.min(Math.max(s[i], lo), hi)</code>)</td><td>3.00</td><td>3.27</td><td>2.09</td></tr>
<tr><td>scale f32 (<code>s[i] * k + 0.5</code>, rounded once at the store)</td><td>1.68</td><td>1.73</td><td>1.07</td></tr>
<tr><td>fill f64</td><td>1.15</td><td>0.91</td><td>0.53</td></tr>
<tr><td>copy f32</td><td>1.39</td><td>1.06</td><td>0.61</td></tr>
<tr><td>mix i32 (<code>Math.imul</code>, shifts, xor)</td><td>2.28</td><td>2.46</td><td>0.44</td></tr>
<tr><td>sum i32 (<code>(s + a[i]) | 0</code>)</td><td>5.81</td><td>0.94</td><td>0.26</td></tr>
<tr><td>xor i32</td><td>1.15</td><td>0.95</td><td>0.26</td></tr>
<tr><td>min/max f64 (two <code>Math.min</code>/<code>Math.max</code> reductions)</td><td>2.61</td><td>3.92</td><td>4.25</td></tr>
<tr><td>ordered sum f64 (<code>s += a[i]</code>, kept scalar)</td><td>1.15</td><td>1.29</td><td>1.30</td></tr>
<tr><td><strong>Module size</strong></td><td></td><td colspan="2">9,746 → 11,281 bytes (+1,535 for nine vectorized loops)</td></tr>
</tbody>
</table>

The float min/max reduction gains nothing: V8 lowers `f64x2.min` and `f64x2.max` on x64 to a sequence that fixes up NaN and -0, which costs about what the two scalar `f64.min` operations it replaces do. A float sum stays scalar by design (its order is part of the result). None of the nine apps above has a loop of these shapes (their loops index bytes, use the counter as a value, or index other than `[i]`), so their WasmGC release modules are byte-identical before and after (the 17 `main.ts` and `baseline.ts` modules that build; `f16-mesh/baseline.ts` does not build to WasmGC before or after).

## WasmGC lanes after the f16, constant and inlining changes

The `wasmgc` lane (each app's `main.ts`, release) before and after this round, on an idle 4 × Intel Xeon @ 2.10 GHz, Node v24.22.3, best of three runs, ms; ratio to the `js` lane (`baseline.ts`) measured in the same session. Before is the compiler without these changes, after is the commit that adds this section. Every lane printed the same results as `js`.

<table>
<thead><tr><th>App</th><th>js</th><th>wasmgc before</th><th>wasmgc after</th><th>Module size, before → after</th></tr></thead>
<tbody>
<tr><td>hash</td><td>142</td><td>215 (1.51×)</td><td>185 (1.30×)</td><td>6,724 → 6,347</td></tr>
<tr><td>qoi</td><td>40.6</td><td>117 (2.88×)</td><td>114–124 (2.8–3.1×)</td><td>13,339 → 13,489</td></tr>
<tr><td>bitset</td><td>132</td><td>277 (2.10×)</td><td>261–265 (2.0×)</td><td>2,709 → 2,835</td></tr>
<tr><td>physics</td><td>93.8</td><td>190 (2.03×)</td><td>192 (2.05×)</td><td>20,635 → 20,770</td></tr>
<tr><td>particles</td><td>64.2</td><td>148 (2.30×)</td><td>136 (2.11×)</td><td>4,333 → 4,328</td></tr>
<tr><td>f16-mesh</td><td>36.7</td><td>224 (6.1×)</td><td>22.1 (0.60×)</td><td>8,993 → 11,521</td></tr>
</tbody>
</table>

The changes: `packF16`/`unpackF16` as SIMD128 loops (f16-mesh); module constants written as literal expressions (`0x9e3779b1 | 0`) read as their value (hash: the xxh32 loop had 17 checked f64-to-i32 conversions of them); integer typed-array element reads inlined at the site (bitset); the math library's NaN canonicalisation inline (physics: neutral). qoi varies by about 5% between runs, which covers its difference. Profiles (Node `--cpu-prof` on named builds) put most of the remaining gap in integer locals kept as f64 because a counter's bound or step is not a proven int32 (bitset's `q += p` sieve, qoi's `p++` and `i += 4`), so each use pays a checked conversion; and in typed-array reads inside such loops, which keep their out-of-range arm.
