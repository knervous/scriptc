# Results

Three 3D libraries from npm, unmodified, driven by an app compiled with scriptw out of the box: three.js 0.187.0, Babylon Lite 1.42.0 (`@babylonjs/lite`) and Babylon.js 9.38.0 (`@babylonjs/core`). All three compile and run, with the library left as the page's npm JavaScript. Babylon Lite and three.js also compile into the module and run (below); Babylon.js does not yet.

Figures are from `receipts/scenes.json` (timings) and `receipts/scenes-counts.json` (host calls): 3 fresh pages per lane and mesh count, each with 30 untimed and 60 timed frames, the median over every timed frame. Every WasmGC lane's checksum (the draw calls or meshes plus a world-matrix element of the last mesh, after the last frame) matched its JavaScript lane's. Headless Chromium 158.0.8127.36 on a 4-core 2.30 GHz Xeon: three.js and Babylon.js on WebGL2 (ANGLE on SwiftShader's Vulkan device), Babylon Lite on WebGPU (SwiftShader's adapter, `--enable-unsafe-webgpu`; it has no WebGL path).

## What a user types

```console
$ npm install three @types/three
$ npx scriptw build app.ts --browser --release -o public/app.wasm
```

The library stays npm JavaScript, so the page loads it (with a bundler or an import map) and hands it to the loader, keyed by the specifier the app imports:

```js
import * as THREE from "three";
const program = await instantiateWasmGc(bytes, { modules: { three: THREE } });
```

Babylon Lite and Babylon.js are the same with `@babylonjs/lite` or `@babylonjs/core` (both ship their own types). `--compile-packages @babylonjs/lite` or `three` compiles the library into the module instead (no npm JavaScript and no `modules` on the page); `--compile-packages @babylonjs/core` does not build yet.

## Script time per frame

The JavaScript lane's median, and the WasmGC lane's ratio to it (lower is better, 1.00 is parity).

<table>
<thead><tr><th>Meshes</th><th>three.js js</th><th>three.js WasmGC</th><th>Babylon Lite js</th><th>Babylon Lite WasmGC</th><th>Babylon.js js</th><th>Babylon.js WasmGC</th></tr></thead>
<tbody>
<tr><td>1,000</td><td>0.870 ms</td><td>1.62</td><td>0.545 ms</td><td>1.73</td><td>0.710 ms</td><td>1.77</td></tr>
<tr><td>10,000</td><td>4.38 ms</td><td>2.15</td><td>4.47 ms</td><td>1.84</td><td>5.28 ms</td><td>2.83</td></tr>
</tbody>
</table>

## Host calls per frame

<table>
<thead><tr><th>Meshes</th><th>three.js</th><th>Babylon Lite</th><th>Babylon.js</th></tr></thead>
<tbody>
<tr><td>1,000</td><td>11,009</td><td>11,003</td><td>11,006</td></tr>
<tr><td>10,000</td><td>109,973</td><td>109,967</td><td>109,970</td></tr>
</tbody>
</table>

About eleven per mesh, the same for all three, and all of them the app's own animation loop: `mesh.rotation.x = …`, `mesh.rotation.y = …` and `mesh.position.z = …` are three reads and three writes of the library's objects (`js.get`, `js.set`) plus the numbers converted on the way (`js.fromNum`). The library's own work, matrices, culling and the draw, runs as the page's JavaScript and makes no host call. So the ratios above are what it costs a compiled app to drive a JavaScript library through its objects; the library itself runs at JavaScript's speed.

## Compiling the library into the module

`build-wasm.mjs <lib> --compile-packages <package>` (the compiler's npm-static mode). The first blockers for each:

- **three.js** builds and runs (the section after the Babylon Lite one). Its 65 diagnostics had three roots, all fixed in the compiler: the module-order check counted every method of a class named at the top level as runnable from then on (it now follows only code that exists when a statement runs, and a static member access no longer constructs the class), a static block's `this` had no value (it is the class), and fields first assigned outside the constructor's top level from untyped values had no slot (they live in the instance's bag). The run then needed fourteen more fixes (a constructor's `return this.set(...)`, `new` on a local factory, `WeakRef` and `FinalizationRegistry`, WebGL refusing views over the module's resizable memory, function source text for `onBeforeCompile.toString()`, a recursive regular-expression replace, and others), each a compiler or host change with its own fixture; three.js itself is unmodified.
- **Babylon Lite** builds and runs (the next section). It had 101 diagnostics, 99 of them in modules the app never asks for: its index imports every module and re-exports them from one `export { ... }`, which the side-effect-free pruning now treats as the re-exports it is, so 271 of its 1,317 files are compiled.
- **Babylon.js** compiles through the frontend; it does not build yet. Its 36 diagnostics (from 154) had one root: Babylon.js 9 ships its serialized classes with down-levelled standard decorators, `let Node = (() => { …; return _a = class Node { … }, (() => { __esDecorate(…) })(), _a; })();` (237 of its modules), and a class produced by an immediately invoked function was not a class the program declares, so the 33 classes extending one were refused. The npm-static frontend now respells that emit (TypeScript's, recognised by its shape) as the module's own statements: the function's locals, the class as a declaration, then the decorator function and static writes in their order. tslib's `__esDecorate` and `__runInitializers` stay Babylon.js's own code and run at the same points; a decorated method, getter, setter or accessor keeps its function in a descriptor object that tslib decorates in place, behind a member of the same name that calls it (so `expandToProperty` and `addAccessorsForMaterialProperty` accessors run what the decorators answered). Under Node, the rewritten package renders the same scene, serializes the same JSON through the decorator metadata and chains the same `Symbol.metadata` objects as the published one. The run of fixes behind it: `Symbol.metadata` (undefined until Babylon.js's polyfill defines it), comma-list field writes (`this.x = (a(), f())`), a void-typed constructor default (`PhysicsEngine`), a setter-only override (`MultiRenderTarget.wrapU`), typed-array stores through an undefined-armed field, a widened async method's promise (`Scene._loadFileAsync`) and an increment of a narrowed untyped slot, each with its own fixture. What is left: an optimized build without the release refusal (`build-wasm.mjs core --compile-packages @babylonjs/core --fenced`) passes the prototype object of a function-local class (`dyn.classPrototype`, which the material defines' mixins `return class extends base { … }` need; WasmGC's native dyn now has it) and stops at the next backend gap, `instanceof` of a function-local class (`%dyn.class.valueInstanceof`), behind which a function-local class value itself is still fenced; its shared dispatch helpers come to 16.4M IR nodes, under the 16.8M a JavaScript `Set` holds only because per-class helpers of one structure are now shared; and a release build refuses 835 runtime fences in code across the package, led by assignments the lowering does not take (287 sites, among them static accessors writing a static property the class only assigns after its body, `MaterialFlags._DiffuseTextureEnabled`), then untyped method calls (24), comparisons of non-number values (15) and inherited blockers (15). So there are no Babylon.js compiled-in timings yet.

## Babylon Lite compiled into the module

```console
$ node benchmarks/3d/build-wasm.mjs lite benchmarks/3d/out/lite-in.wasm --compile-packages @babylonjs/lite
$ node benchmarks/3d/build-wasm.mjs lite benchmarks/3d/out/lite-in-page-any.wasm --compile-packages @babylonjs/lite --no-native-any
$ node benchmarks/3d/run.mjs --js lite=benchmarks/3d/out/lite.js --wasm lite.wasm=benchmarks/3d/out/lite.wasm --modules lite.wasm=benchmarks/3d/out/lite-modules.js --wasm lite.in=benchmarks/3d/out/lite-in.wasm --wasm lite.in-page-any=benchmarks/3d/out/lite-in-page-any.wasm --pages 3 --warmup 30 --frames 60 --receipt lite-compiled
$ node benchmarks/3d/run.mjs --count --wasm lite.wasm=benchmarks/3d/out/lite.wasm --modules lite.wasm=benchmarks/3d/out/lite-modules.js --wasm lite.in=benchmarks/3d/out/lite-in.wasm --wasm lite.in-page-any=benchmarks/3d/out/lite-in-page-any.wasm --receipt lite-compiled-counts
```

A release build (534 KB), with the package's options: `scriptw build app.ts --browser --release --compile-packages @babylonjs/lite`. Figures are from `receipts/lite-compiled.json` and `receipts/lite-compiled-counts.json`: 3 fresh pages per lane and mesh count, each with 30 untimed and 60 timed frames, the median over every timed frame; every lane's checksum matched JavaScript's. "Page JS" is the library left as the page's npm JavaScript. "Compiled in" is the library in the module, where the app's `any` values are compiled values (the package's default with `--compile-packages`); "page `any`" is the same with `--no-native-any`, the app's `any` values as page values.

<table>
<thead><tr><th>Meshes</th><th>js</th><th>page JS</th><th>compiled in</th><th>compiled in, page <code>any</code></th></tr></thead>
<tbody>
<tr><td>1,000</td><td>0.490 ms</td><td>1.89</td><td>3.66</td><td>5.15</td></tr>
<tr><td>10,000</td><td>4.53 ms</td><td>2.03</td><td>2.99</td><td>7.92</td></tr>
</tbody>
</table>

Host calls per frame:

<table>
<thead><tr><th>Meshes</th><th>page JS</th><th>compiled in</th><th>compiled in, page <code>any</code></th></tr></thead>
<tbody>
<tr><td>1,000</td><td>11,003</td><td>3,076</td><td>19,069</td></tr>
<tr><td>10,000</td><td>109,967</td><td>30,076</td><td>189,961</td></tr>
</tbody>
</table>

The library's own rendering is not where the time goes: in a CPU profile of the compiled-in lane at 10,000 meshes, `renderFrame` (world matrices, culling, uniform writes and the draw) is 1.5% of the frame. Nearly all the rest is the app's per-mesh transform writes (`mesh.rotation.x = …`, three per mesh) running through the setters of Babylon Lite, and compiled in is slower than JavaScript there for three reasons:

- The dynamic object model. A mesh's `rotation` is an object of getters and setters over closures, and a mesh has getters and a non-enumerable property; any of these puts a compiled object in a dictionary shape, which property caches skip, so each write takes the uncached store, the accessor call, and a dynamic call of the quaternion's `set`. These are most of the profile.
- Every `for (const x of array)` and array destructuring (`const [a, b, c, d] = eulerXYZToQuatTuple(…)`) first asks the page whether array iteration is still the engine's own (`js.arrayIterPristine`): the 3,010 host calls per 1,000 meshes above, about 10% of the frame.
- `Math.sin` and `Math.cos` run as compiled fdlibm rather than the engine's builtins, about 7%.

With `--no-native-any` the app's loop also crosses the page for every write: the app types its meshes with the package's `Mesh`, which comes from the shipped declarations, while a compiled-in package is typed from its JavaScript, where that name is `any`; as a page value each `mesh.rotation.x = …` is a page write of a compiled object, reached through a facade (19 host calls per mesh).

## The object model on Babylon Lite compiled in

Three changes to the compiled object model and its crossings, measured on the compiled-in lane (`receipts/lite-object-model.json`, `receipts/lite-object-model-counts.json`: 3 fresh pages per lane and mesh count, 30 untimed and 60 timed frames each, every checksum matching JavaScript's; "before" is the same build from the compiler as of the section above, built and run in the same session):

- **Shapes that carry accessors and attributes.** A getter, a setter, a non-enumerable or read-only property no longer moves an object to a dictionary shape. A shared shape holds a byte of attributes per slot, an attribute change takes a cached transition to the shape with the new byte, and objects that took the same definitions share a shape again. A read cache still hits only data slots and a write cache only writable data slots; an accessor slot is cached on the out-of-line path, where a hit runs the object's own getter or setter without a search, and the same cache remembers a key that a shape lacks when its object has the default prototype (`node._localMatrixLocked`, read on every transform write).
- **The iteration check per page epoch.** A loop over a compiled array still asks whether the page's array iteration protocol is the engine's own, but a true answer now holds until page code may have run: the module keeps an epoch that moves before every host import that can run page code and on every entry to and exit from compiled code. The 30,010 `js.arrayIterPristine` calls per frame at 10,000 meshes become 3.
- **Numbers into dynamic calls without a union box.** A number that may be undefined (here the four elements destructured from `eulerXYZToQuatTuple`) passed to an untyped call was boxed as its union and the box converted at once; it now converts straight to its dynamic number. That was eight allocations per `rq.set(a, b, c, d)`.

Script time per frame, as the ratio to JavaScript's median:

<table>
<thead><tr><th>Meshes</th><th>js</th><th>page JS</th><th>compiled in, before</th><th>compiled in</th></tr></thead>
<tbody>
<tr><td>1,000</td><td>0.625 ms</td><td>1.56</td><td>2.06</td><td>1.25</td></tr>
<tr><td>10,000</td><td>4.40 ms</td><td>2.13</td><td>3.05</td><td>1.71</td></tr>
</tbody>
</table>

Run-to-run spread on this machine is large (the same build's 10,000-mesh median has ranged from 7.5 to 12 ms across sessions); the before and after columns come from one run. Host calls per frame:

<table>
<thead><tr><th>Meshes</th><th>page JS</th><th>compiled in, before</th><th>compiled in</th></tr></thead>
<tbody>
<tr><td>1,000</td><td>11,003</td><td>3,076</td><td>69</td></tr>
<tr><td>10,000</td><td>109,967</td><td>30,076</td><td>69</td></tr>
</tbody>
</table>

The library compiled in is now faster than left as the page's JavaScript at both mesh counts. Where its frame goes now, from a CPU profile of a build with function names (`SCRIPTC_WASMGC_NAMED=1`, `node benchmarks/3d/profile.mjs --wasm <build> --count 10000`; self and inclusive shares of the sampled time):

<table>
<thead><tr><th>Function</th><th>Self</th><th>Inclusive</th></tr></thead>
<tbody>
<tr><td>the cached setter call of <code>rotation.x</code>/<code>.y</code> (<code>$obj.setIC</code>)</td><td>16.9%</td><td>76.5%</td></tr>
<tr><td><code>onWmDirty</code> (the dirty callback of every transform write)</td><td>13.8%</td><td>15.9%</td></tr>
<tr><td>the dispatch of <code>rq.set(…)</code> to <code>ObservableQuat.set</code></td><td>8.3%</td><td>26.3%</td></tr>
<tr><td>the Euler proxy's <code>apply</code></td><td>6.2%</td><td>30.3%</td></tr>
<tr><td><code>Math.sin</code> and <code>Math.cos</code> (fdlibm: <code>rem_pio2</code>, <code>k_sin</code>, <code>k_cos</code>)</td><td>13.3%</td><td></td></tr>
<tr><td>the garbage collector</td><td>3.4%</td><td></td></tr>
</tbody>
</table>

The `$shape.find.dict.cold` and `$obj.getAt` searches and `js.arrayIterPristine` (9–10% of the frame before) are gone from it, and the garbage collector's share fell from 5.7%. What remains is the dynamic call itself: the Euler proxy's `rq` is a parameter of `createEulerProxy`, and on the browser target a JavaScript class's instances are dynamic values wherever they are held, so `rq.set(…)` dispatches on its receiver and passes its numbers boxed to `ObservableQuat.set`, whose own parameters are untyped.

`Math.sin` and `Math.cos` as host calls to the engine's own (`SCRIPTC_WASMGC_HOST_MATH=1`, with those imports kept off the page epoch for the measurement) are no faster: in a pair of profiles of the two builds, the functions that call them (`eulerXYZToQuatTuple` and the frame loop) took about 15% of the frame with the host's, against about 11% with fdlibm's routines and their callers. The default stays the in-module fdlibm, which `math=strict` requires anyway.

three.js compiled in is the next section; these changes were measured on it after the class-dispatch work below.

## three.js compiled into the module

```console
$ node benchmarks/3d/build-wasm.mjs three benchmarks/3d/out/three-in.wasm --compile-packages three
$ node benchmarks/3d/run.mjs --js three=benchmarks/3d/out/three.js --wasm three.wasm=benchmarks/3d/out/three.wasm --modules three.wasm=benchmarks/3d/out/three-modules.js --wasm three.compiled=benchmarks/3d/out/three-in.wasm --counts 1000,10000 --pages 3 --warmup 30 --frames 60 --receipt three-compiled
$ node benchmarks/3d/run.mjs --count --wasm three.wasm=benchmarks/3d/out/three.wasm --modules three.wasm=benchmarks/3d/out/three-modules.js --wasm three.compiled=benchmarks/3d/out/three-in.wasm --counts 1000,10000 --receipt three-compiled-counts
```

A release build (12.6 MB), with the package's options: `scriptw build app.ts --browser --release --compile-packages three`. Figures are from `receipts/three-compiled.json` and `receipts/three-compiled-counts.json`, measured the same way as the Babylon Lite lanes; every lane's checksum matched JavaScript's (982 at 1,000 meshes, 1,786 at 10,000).

<table>
<thead><tr><th>Meshes</th><th>js</th><th>page JS</th><th>compiled in</th></tr></thead>
<tbody>
<tr><td>1,000</td><td>1.50 ms</td><td>1.21</td><td>110.7</td></tr>
<tr><td>10,000</td><td>8.17 ms</td><td>1.57</td><td>58.7</td></tr>
</tbody>
</table>

Host calls per frame:

<table>
<thead><tr><th>Meshes</th><th>page JS</th><th>compiled in</th></tr></thead>
<tbody>
<tr><td>1,000</td><td>11,009</td><td>43,050</td></tr>
<tr><td>10,000</td><td>109,973</td><td>72,742</td></tr>
</tbody>
</table>

Compiled in is far slower than leaving three.js on the page, and host calls are not why. They are the render loop's crossings for the meshes in view (`js.eq`, `js.get`, `num.toString`, and a `WeakMap`, `instanceof` and class-facade triple per drawn object), not the app's writes, which compiled in stay in the module. A CPU profile of the compiled-in lane (a release build with function names, `SCRIPTC_WASMGC_NAMED=1`) splits the frame like this:

<table>
<thead><tr><th>Share of the frame</th><th>1,000 meshes</th><th>10,000 meshes</th></tr></thead>
<tbody>
<tr><td>Untyped member reads and writes (one dispatcher per property name)</td><td>43%</td><td>38%</td></tr>
<tr><td>The instance's property-bag lookup those reads make</td><td>17%</td><td>22%</td></tr>
<tr><td>Untyped method calls</td><td>7%</td><td>6%</td></tr>
<tr><td>Checked casts to a class</td><td>5%</td><td>5%</td></tr>
<tr><td>Other dynamic runtime (shapes, boxes, checks)</td><td>5%</td><td>6%</td></tr>
<tr><td>three.js's own code</td><td>9%</td><td>10%</td></tr>
<tr><td>The page (host functions, WebGL)</td><td>8%</td><td>5%</td></tr>
</tbody>
</table>

three.js is untyped JavaScript, so nearly every member read in it (`object.visible`, `geometry.attributes`, `material.version`) is a dynamic read. Each property name has one dispatcher that tests the receiver against every class declaring that name, one class after another: the hottest (`type`, `morphAttributes`, `attributes`, `drawRange`, `index`, `boundingSphere`, `version`, `scale`, `visible`, `layers`, `renderOrder`) hold 110 to 620 class tests each, because three.js has hundreds of classes. The work three.js does itself is small beside it: `Object3D.updateMatrixWorld` 1.8%, `Matrix4.multiplyMatrices` 1.1%, `Matrix4.compose` 0.8% and `Object3D.updateMatrix` 0.7% at 10,000 meshes, and `setProgram`, `setMaterial` and `renderObject` about 1% between them at 1,000. Dispatching those reads by the receiver's class, as the property-bag lookup now does (that change took the frame at 1,000 meshes from 468 ms to 228 ms), and typing three.js's hot internal receivers would remove most of the gap.

### Class dispatch by the receiver's class

Four changes to that dispatch, measured on the compiled-in lane (`receipts/three-class-dispatch.json`, `receipts/three-class-dispatch-counts.json`: 2 fresh pages per lane and mesh count, 10 untimed and 30 timed frames each, every checksum matching JavaScript's; "before" is the build from the compiler as of the section above, built and run in the same session):

- Each class's arm of a member reader or writer, and of an untyped method call, is a helper of its own marked as a class arm, so a run of them dispatches through the table indexed by the receiver's class (one `call_indirect`) instead of testing every class declaring the name (`type` had 620 arms).
- A class's arm that some subclasses override tests "this class or a descendant, and not those subclasses" on the receiver it selected; the table builder now decides those tests too, so they no longer split a dispatcher into short runs with chains between them (the property-bag lookup had 15 runs and nearly 3,000 class tests).
- A checked cast to a class tests for an instance of that class first (one subtype test) before its arms for values boxed under an ancestor's type.

<table>
<thead><tr><th>Meshes</th><th>js</th><th>page JS</th><th>compiled in, before</th><th>compiled in</th></tr></thead>
<tbody>
<tr><td>1,000</td><td>1.74 ms</td><td>1.45</td><td>69.3</td><td>16.9</td></tr>
<tr><td>10,000</td><td>5.91 ms</td><td>1.91</td><td>62.0</td><td>19.3</td></tr>
</tbody>
</table>

At 1,000 meshes, from the same session's A/B builds: 117 ms per frame before, 78 with the member arms as class arms, 45 with the exclusion tests decided, 32 with the cast's fast path, and 29 with the method arms. The module fell from 12.7 MB to 8.2 MB. Host calls per frame are unchanged (43,050 at 1,000 meshes, 72,742 at 10,000). The CPU profile no longer has a dominant dispatcher: the largest self time is the index reader's typed-array element path (`%dyn.class.index.get`, 5.6%), then number boxing (3.8%) and the page crossings (`wasm-to-js`, 14% inclusive).

## Library performance without changing the libraries

Four changes aimed at unmodified libraries, measured here. They are intrinsic substitutions (`--intrinsics`, with recipes in `recipes/`), exact matrix kernels (`scriptw/math3d`, on `f64x2` lanes from `scriptw/simd`), `typeof <page global>` as one host call, and WeakMap entries of compiled keys kept on the key. Figures are from `receipts/library-perf-*.json`, on a different machine from the tables above (4 × Xeon @ 2.10 GHz, headless Chromium 158.0.8127.36), so compare them with each other, not with the earlier tables. "Before" is the parent commit 623a5543, built on the same machine.

```console
$ node benchmarks/3d/build-wasm.mjs lite-tree benchmarks/3d/out/lite-tree-in.wasm --compile-packages @babylonjs/lite
$ node benchmarks/3d/build-wasm.mjs lite-tree benchmarks/3d/out/lite-tree-sub.wasm --compile-packages @babylonjs/lite --intrinsics benchmarks/3d/recipes/lite.intrinsics.json
$ node benchmarks/3d/kernels/run.mjs
```

The substituted build prints `substituted @babylonjs/lite@1.42.0 lib/math/multiply-mat4-into-buffer.js multiplyMat4IntoBuffer -> scriptw/math3d#mat4MulInto (640 checked rounds)`, and its capability record lists the substitution.

**The page-JS lanes are unchanged:** three.js, Babylon Lite and Babylon.js left as the page's npm JavaScript build to byte-identical modules before and after (`three.wasm`, `lite.wasm`, `core.wasm`), with the same host calls (11,009, 11,003 and 11,006 per frame at 1,000 meshes).

### The matrix kernels in isolation

`kernels/mat4.ts`: a bone-chain update in one buffer (each matrix after its parent's, in place, as the skeleton updater of Babylon Lite calls `multiplyMat4IntoBuffer`), 4,096 products, best of 100 rounds, ns per product. "scalar" is the same column-major product written as plain TypeScript in that file; "kernel" is `mat4MulInto` (and `mat4MulElements` for the plain-array form a three.js `Matrix4` has). Under Node the kernel runs its scalar body; compiled, its all-f32 and all-f64 cases run the straight-line f64x2 code. Both lanes print the same checksum, and the chain results are identical bit for bit.

<table>
<thead><tr><th>Product</th><th>js: scalar</th><th>js: kernel</th><th>WasmGC: scalar</th><th>WasmGC: kernel</th></tr></thead>
<tbody>
<tr><td>f32 storage, bone chain</td><td>34.6 ns</td><td>26.4 ns</td><td>60.8 ns</td><td>40.2 ns (0.66×)</td></tr>
<tr><td>f64 storage, bone chain</td><td>18.4 ns</td><td>55.8 ns</td><td>66.6 ns</td><td>38.0 ns (0.57×)</td></tr>
<tr><td>16-element arrays</td><td>24.7 ns</td><td>24.7 ns</td><td>57.0 ns</td><td>58.7 ns</td></tr>
</tbody>
</table>

The machine is noisy: an earlier run measured 45.8 against 31.0 ns (f32) and 52.7 against 26.8 ns (f64) compiled, the same ratios. Called directly in a loop with one storage kind, the f32 kernel took 16.8 ns compiled, the compiled scalar 39.4 ns. Under Node the kernel is its scalar body, which takes both storage kinds through one function, and V8 compiles that polymorphically (the f64 row). This does not matter in practice: under Node a substituted library runs its own code. Before the backend lowered the typed products, the kernel's bodies over the simd library took 80 ns compiled: a bounds check and an index conversion per vector access, and a call per helper. The plain-array form gains nothing: a GC array has no vector loads, and the scalar code is the same.

### A scene whose world matrices multiply

`lite-tree/` is the Babylon Lite scene with its boxes in chains of 8, each parented to the one before, so 7 of every 8 world matrices are a parent's times a local matrix. With the product substituted, the checksum (a world-matrix element of the last mesh) matches JavaScript's, and the frame time does not move:

<table>
<thead><tr><th>Scene</th><th>Meshes</th><th>js</th><th>compiled in, before</th><th>compiled in, after</th><th>after, product substituted</th></tr></thead>
<tbody>
<tr><td>boxes</td><td>1,000</td><td>0.880 ms</td><td>2.47</td><td>1.94</td><td></td></tr>
<tr><td>boxes</td><td>10,000</td><td>7.37 ms</td><td>2.88</td><td>3.73</td><td></td></tr>
<tr><td>boxes, repeated twice per build</td><td>10,000</td><td>5.54 ms</td><td>3.57, 3.90</td><td>3.76, 3.83</td><td></td></tr>
<tr><td>chains of 8</td><td>1,000</td><td>0.905 ms</td><td>3.49</td><td>3.88</td><td>2.86</td></tr>
<tr><td>chains of 8</td><td>10,000</td><td>10.3 ms</td><td>3.28</td><td>3.31</td><td>3.04</td></tr>
</tbody>
</table>

Ratios to the JavaScript lane, 3 pages per lane (5 for the repeated row), 30 untimed and 60 timed frames each, from `receipts/library-perf-compiled-in.json` and `receipts/library-perf-lite-10k.json`. Every lane's checksum matched JavaScript's. On this machine the same build moves by up to 9% between two lanes of one run at 10,000 meshes, and lanes moved by 20–30% between runs at 1,000. The before and after builds also make the same host calls per frame (3,076 at 1,000 boxes; 10,992 at 1,000 chained boxes). So none of these differences is a change. The compiled-in frame is unchanged, and the substitution does not show at this scale.

The product is not where the frame goes. In a CPU profile of the compiled-in hierarchy at 10,000 meshes (`run.mjs --profile`, named release builds), world-matrix work (`getWorldMatrix`, the product and the TRS compose) is about 0.1% of the samples. The rest is what the earlier section describes: `js.arrayIterPristine` about 17%, the world-matrix `invalidate` cascade through the children about 9%, generic property stores and reads (`$obj.setAt`, `$obj.getAt`) about 12%, dictionary-shape lookups about 4.5%, and the `rotation` setters about 10%. The substitution saves 686 host calls per frame at 1,000 meshes (10,992 to 10,305). The compiled product of Babylon Lite read some matrices element by element through the page (`js.get`, `js.classify`, `js.toNum`), and the kernel's typed parameters take those matrices whole (`bytes.unwrap`, 21 per frame). But `js.arrayIterPristine` alone is 10,010 of the calls, ten per mesh.

### What the other two changes do here

Neither moves these scenes, because neither is on their frame path. No compiled-in lane makes a `typeof` or `WeakMap` host call per frame: Babylon Lite reads its `globalThis.GPU*Usage` constants once at module start, and the `typeof ImageBitmap !== "undefined"` probes in three.js run per texture upload. Their own tests count the calls: `typeof` of a page global is one call instead of two, and none once the binding is fixed (`packages/compiler/test/typeof-page-globals.test.ts`); 200 WeakMap and WeakSet operations on compiled keys make no host call, where they made 201 `js.weakMapSet` calls and their receiver checks before (`packages/compiler/test/weakmap-compiled-keys.test.ts`).

### three.js

`recipes/three.intrinsics.json` maps `Matrix4.prototype.multiplyMatrices` (0.187.0) through `recipes/three-math.ts` onto `mat4MulElements`. Its equivalence check passes against the method in three.js itself (512 rounds, with `this` as either or both operands). three.js now compiles into the module (the section above); this recipe was checked against the method under Node but has not been measured compiled in, where untyped member reads dominate the frame. `Matrix4.elements` is a plain array, which compiles to a GC array that has no vector loads, so this recipe gives a scalar kernel with typed element access, not SIMD.
