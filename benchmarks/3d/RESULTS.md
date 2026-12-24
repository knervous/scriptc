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

## Babylon Lite transform writes, and a game-shaped scene

`lite-game/` is a second Babylon Lite scene, shaped like a game frame rather than a stress test of one write: N boxes on a wide grid, a camera that moves and turns every frame (`cam.position.set` and `cam.target.set`, so view matrices and culling change each frame), one box in ten animated with a mix of `position.y`, `rotation.x`/`.y` and `scaling.set(…)` writes, and one box in five parented to the box before it. Its checksum adds a world-matrix element of the last animated box to the scene's.

```console
$ node benchmarks/3d/build-js.mjs lite lite-game lite-tree
$ node benchmarks/3d/build-wasm.mjs lite-game benchmarks/3d/out/lite-game-in.wasm --compile-packages @babylonjs/lite
```

Three compiler changes, measured on all three Babylon Lite scenes compiled in (`receipts/lite-perf-1129.json`, `receipts/lite-perf-1129-counts.json`: 3 fresh pages per lane and mesh count, 30 untimed and 60 timed frames each, every checksum matching JavaScript's; "before" is the build from the compiler as of the section above, built and run in the same session):

- **Direct calls through a `const` closure binding.** An untyped call through a binding that always holds one closure literal (the Euler proxy's `sync()` and `apply(…)`, captured by its accessors) is tagged by the capture-flow pass, and calls that function directly with the closure's environment, behind a check that the value is that closure (its struct type and code slot); anything else takes the generic call.
- **Field presence bookkeeping only after a delete.** A JavaScript class instance records which of its fields exist (for `in`, `hasOwnProperty` and key order). Every field write asked the instance's property bag whether the field existed, and `ObservableQuat.set` made five such writes. A field the root class declares in its body, with no initializer or a literal one, exists from construction, so outside that class's constructor a write can only create it after a delete. Such writes now consult the bag only once any delete has run in the program.
- **Plain receivers of class-named reads.** An untyped constant-key read whose name some class declares (`node._localMatrixLocked`) went through a dispatcher that computed the receiver's class bag twice, through two helpers, even for a plain object. A receiver that is neither a class instance nor a class value is now read directly.

Script time per frame, as the ratio to JavaScript's median, and the release module's size:

<table>
<thead><tr><th>Scene</th><th>Meshes</th><th>js</th><th>compiled in, before</th><th>compiled in</th></tr></thead>
<tbody>
<tr><td>boxes (<code>lite</code>)</td><td>1,000</td><td>0.552 ms</td><td>1.66</td><td>1.29</td></tr>
<tr><td>boxes (<code>lite</code>)</td><td>10,000</td><td>4.24 ms</td><td>1.79</td><td>1.50</td></tr>
<tr><td>game frame (<code>lite-game</code>)</td><td>1,000</td><td>0.065 ms</td><td>3.27</td><td>3.46</td></tr>
<tr><td>game frame (<code>lite-game</code>)</td><td>10,000</td><td>1.05 ms</td><td>1.33</td><td>1.16</td></tr>
<tr><td>chains of 8 (<code>lite-tree</code>)</td><td>1,000</td><td>0.675 ms</td><td>1.67</td><td>1.44</td></tr>
<tr><td>chains of 8 (<code>lite-tree</code>)</td><td>10,000</td><td>5.61 ms</td><td>1.69</td><td>1.45</td></tr>
</tbody>
</table>

<table>
<thead><tr><th>Module</th><th>before</th><th>compiled in</th></tr></thead>
<tbody>
<tr><td><code>lite</code></td><td>553,855 B</td><td>540,516 B (−2.4%)</td></tr>
<tr><td><code>lite-game</code></td><td>555,173 B</td><td>541,783 B (−2.4%)</td></tr>
<tr><td><code>lite-tree</code></td><td>554,599 B</td><td>541,211 B (−2.4%)</td></tr>
</tbody>
</table>

The spread is large. In four runs of these builds in this session, `lite` at 10,000 meshes measured 1.26 to 1.50 (before: 1.59 to 1.80), `lite-tree` at 10,000 meshes 1.45 to 1.74, `lite-game` at 10,000 meshes 1.12 to 1.58, and `lite-game`'s JavaScript median at 10,000 meshes ranged from 0.73 to 1.18 ms. So `lite` gains in every run, and the other two scenes gain within the noise. At 1,000 meshes `lite-game`'s JavaScript frame is 65 µs, so its ratio is mostly the frame's fixed costs (the render pass, 308 host calls, the collector). Host calls per frame: 66 for `lite` (69 before), 308 for `lite-game` (316) and 981 for `lite-tree` (984), the same at both mesh counts. A first version of the third change kept a second inline-cached read in every class-named read dispatcher and made the modules 6% larger; reading the class bag through the shared per-key read instead measured the same and made them smaller than before.

Where the frame goes now, from CPU profiles of named builds at 10,000 meshes (self time):

<table>
<thead><tr><th>Scene</th><th>Largest self times</th></tr></thead>
<tbody>
<tr><td><code>lite</code></td><td>the <code>rotation.x</code> setter with what it inlines 17%, <code>onWmDirty</code> 14%, the frame loop 12%, <code>rotation.y</code> 8%, the cached setter call 7%, <code>rq.set</code> dispatch 6%, <code>Math.sin</code>/<code>cos</code> 16%, the collector 5%</td></tr>
<tr><td><code>lite-game</code></td><td>the world matrix's <code>invalidate</code> 21%, <code>onWmDirty</code> 20%, <code>patternAt</code> of its <code>for…of</code> 6%, the cached setter call 5%</td></tr>
<tr><td><code>lite-tree</code></td><td><code>invalidate</code> 25% (each write invalidates its chain below it), the <code>rotation.x</code> setter 13%, <code>onWmDirty</code> 7%</td></tr>
</tbody>
</table>

Two findings bound what is left:

- **`Math.sin` and `Math.cos` are not behind.** In a loop of 400,000 calls, the in-module fdlibm takes about 10 ns per call against about 17 ns for Chromium 158's `Math.sin`/`Math.cos`, and a version of `sin`/`cos` with the argument reduction inlined into locals measured the same, so it was not kept. Chromium 158's V8 no longer computes `sin` and `cos` with fdlibm: their last bits differ from it (and from the module's) on some arguments, while Node 24's V8 still matches fdlibm bit for bit. The scenes' checksums round below that bit.
- **The generic call is already inlined.** A call site calling the code of an untyped closure directly, instead of through its signature's invoker, measured no faster in Chromium 158, whose V8 inlines those `call_indirect`s speculatively (Node 24's does not, and gained 30% on the same change). It was not kept.

Without V8's wasm inlining, the profile separates what remains: number boxes and the collector are about 16% of the transform path (four boxes per `rq.set(…)`, two per `rq.version` read, one per value written), then the untyped dispatch of `rq.set`, the accessor and setter calls and `onWmDirty`'s reads and calls. These come from values the compiler cannot type: the Euler proxy's `rq`, the quaternion's fields and `set`'s parameters are all untyped, so their numbers are boxed and their calls dispatched. Typing JavaScript class instances (a captured `const rq = new ObservableQuat(…)` and the parameter it is passed to, then fields written only with numbers) is the next lever.

## Tuples, field calls and getter reads in Babylon Lite, and what limits the rest

Three compiler changes on the Babylon Lite transform path:

- **A fresh tuple destructured at once.** Every Euler rotation write runs `const [a, b, c, d] = eulerXYZToQuatTuple(x, y, z)`. When the callee is a plain function of declarations followed by one array-literal return, the compiler evaluates its body in place and binds each element directly, so no array is built. A callee typed by its package's declarations (a number tuple) needs no guard. An untyped one is read directly only while the page's array iteration protocol is the engine's own, and otherwise builds the array and destructures it as before. Fixtures: `dyn-tuple-return-destructure`, `npm-tuple-return-destructure`, and `defect-dyn-destructure-patched-iterator` (a known defect that predates the change: destructuring after a page replaced `Array.prototype[Symbol.iterator]` reads the wrong values).
- **Calls through a class field.** `this._onDirty()` in the observable vector and quaternion classes calls the closure the constructor stored. The call site now calls the closure the class's constructions most often pass, found by following the constructor parameter back through every construction and direct call site, behind a check that the field holds that closure. Fixture: `dyn-class-field-known-closure`.
- **Getter reads that ask about own properties.** An untyped read of a class getter (`rq.version`) first asks whether the instance has an own property of that name. That question used the generic own-property test, which tries every other kind of value and then each class of the program in turn. A getter's name is never a field, so such a property can only live in the instance's property bag, and the bag alone now answers. Fixture: `dyn-class-own-shadow-bag`.

Script time per frame as the ratio to JavaScript's median, measured on a desktop machine (Apple M2 Pro, headless Chrome 158, SwiftShader WebGL and WebGPU) rather than in the cloud containers the earlier sections used. Its run-to-run spread is about ±2% at 10,000 meshes; the containers' is about ±20%, which is too wide to resolve changes of this size. Receipts: `receipts/lite-perf-2-desktop-*.json`, 5 fresh pages per lane, 30 untimed and 60 timed frames, every checksum equal to JavaScript's. "before" is the integration build without these three changes, built and run in the same session.

<table>
<thead><tr><th>Scene</th><th>Meshes</th><th>js</th><th>compiled in, before</th><th>compiled in</th></tr></thead>
<tbody>
<tr><td>boxes (<code>lite</code>)</td><td>1,000</td><td>0.315 ms</td><td>1.48</td><td>1.37</td></tr>
<tr><td>boxes (<code>lite</code>)</td><td>10,000</td><td>3.52 ms</td><td>1.47</td><td>1.38</td></tr>
<tr><td>chains of 8 (<code>lite-tree</code>)</td><td>1,000</td><td>0.435 ms</td><td>1.46</td><td>1.37</td></tr>
<tr><td>chains of 8 (<code>lite-tree</code>)</td><td>10,000</td><td>4.89 ms</td><td>1.42</td><td>1.37</td></tr>
<tr><td>game frame (<code>lite-game</code>)</td><td>10,000</td><td>0.210 ms</td><td>1.64</td><td>1.60</td></tr>
</tbody>
</table>

At 10,000 meshes on `lite`, four interleaved runs measured 1.446 to 1.483 before and 1.345 to 1.391 after (medians 1.473 and 1.376, a 6.6% gain), and the two ranges do not overlap. `lite-game` at 1,000 meshes is left out: its JavaScript frame is 35 µs, and a cross-origin-isolated page's timer ticks in 5 µs steps, so that row can only say the compiled frame has about 55 µs of fixed cost. Host calls per frame are unchanged (66 for `lite`, 981 for `lite-tree`, 308 for `lite-game`).

<table>
<thead><tr><th>Module</th><th>before</th><th>compiled in</th></tr></thead>
<tbody>
<tr><td><code>lite</code></td><td>540,914 B</td><td>541,634 B (+720 B)</td></tr>
<tr><td><code>lite-game</code></td><td>542,181 B</td><td>542,901 B (+720 B)</td></tr>
<tr><td><code>lite-tree</code></td><td>541,609 B</td><td>542,329 B (+720 B)</td></tr>
<tr><td><code>three</code></td><td>8,229,591 B</td><td>8,244,273 B (+14,682 B)</td></tr>
</tbody>
</table>

three.js compiled in is unchanged in time (17.2 to 17.3 times JavaScript at 10,000 meshes on the same machine), with every checksum equal to JavaScript's.

### Where the rest of the gap comes from

These changes, like those of the section above, shorten generic paths by 4 to 9% each. A scratch experiment measured how far that kind of work can go. A copy of the transform chain (observable vectors and quaternions, an Euler proxy, a world-matrix state with a child cascade, and nodes built by factories) was written in several shapes, each compiled and compared with its own JavaScript in Chromium at 10,000 nodes, flat and in chains of 8:

<table>
<thead><tr><th>Shape</th><th>flat</th><th>chains of 8</th></tr></thead>
<tbody>
<tr><td>untyped factories returning accessor objects over closures (the library's shape)</td><td>1.29</td><td>2.28</td></tr>
<tr><td>the same, typed only where the package's declarations type it</td><td>1.15</td><td>2.29</td></tr>
<tr><td>the same, with JSDoc types everywhere</td><td>1.05</td><td>1.85</td></tr>
<tr><td>the JSDoc-typed version beside 30 more classes declaring the same member names</td><td>1.22</td><td>2.02</td></tr>
<tr><td>untyped JavaScript classes</td><td>3.09</td><td>4.90</td></tr>
<tr><td>typed TypeScript classes</td><td>0.46</td><td>0.69</td></tr>
</tbody>
</table>

Compiled typed code runs in about half of JavaScript's time, and 65% of what is left there is `Math.sin` and `Math.cos`. So the target is reachable in principle, but not by shortening dispatch. The difference is structural:

- **Objects in JavaScript files are untyped.** Under the native object model, a compiled JavaScript class instance is a compiled struct, yet a JavaScript file's object-typed variables, parameters, captured variables and class fields are all held as dynamic values, even with JSDoc types. Only numbers, strings and booleans keep a static type. So every member access on a library object is dispatched dynamically, whatever the program knows about it. The rule dates from the engine-backed object model, where JavaScript objects were page objects. Annotating the library's hot files with JSDoc in a scratch copy gained 4 to 9% on the transform path for this reason, and rewriting its two factories as JSDoc-typed JavaScript classes made the compiled frame 45% slower (while JavaScript gained 35%).
- **Member names shared by many classes.** An untyped access to a name that several classes declare tests the receiver against each of them before reaching a plain object.

The next step is therefore typing JavaScript objects under the native model: class instances, typed arrays and closures in typed slots, with member access that keeps JavaScript's semantics, and types inferred over the whole compiled-in program. No Babylon Lite scene is at 1.0 times JavaScript yet.

## three.js's WebGPU renderer compiled into the module

`three-webgpu/`, built with `--compile-packages three --intrinsics recipes/three-webgpu.intrinsics.json` (27.0 MB release, the WebGL fallback left out). On the machine's GPU (Apple M2 Pro, Chrome), its pixels match JavaScript's. Its uploads differ from JavaScript's only in values near zero (at most about 1e-16) in the per-object matrices, the compiled `Math.sin`/`Math.cos` difference the Babylon Lite scenes show.

| 2026-12-08 | 1,000 meshes | 5,000 meshes |
|---|---|---|
| JavaScript | 2.63 ms | 7.13 ms |
| compiled | 50.0 ms (19×) | 103 ms (14×) |

Where a compiled frame goes at 1,000 meshes (CPU profile of 60 frames, a named build, self time grouped by the kind of function): untyped member reads and calls by name 48%, object shape and key lookups 17%, three.js's own compiled code 11%, the page and the browser 7%, crossings to the page 5%, closures 4%, untyped arrays 3%. No three.js function holds more than 6% with the runtime work it calls. Its classes' fields are untyped: a JavaScript class field holds what it is given unless its JSDoc types it as a number, text or boolean, so fields set from constructor parameters (`Vector3.x`, `Bindings.backend`) and fields and parameters documented with a class (`@type {Backend}`, `@param {Vector3} v`) are untyped, and so is every member read and call through them.

### Weak entries of class instances kept on the key

three.js's renderer caches state per object in WeakMaps (`ChainMap`, `DataMap`), keyed by meshes, materials, geometries, scenes and cameras. Those classes define an `id` when constructed, so their property bag is made over a prototype chosen among their subclasses', and the compiled WeakMap kept entries on the key only for bags made over the class's own prototype. Every lookup converted its key to the page value and asked a page WeakMap. Any ordinary bag now holds them. Interleaved, 3 pages, on a loaded machine (the JavaScript lane moved 25% between runs):

| | module | 1,000 meshes | 5,000 meshes |
|---|---|---|---|
| JavaScript | | 3.35 ms | 11.9 ms |
| before | 27,041,731 B | 52.8 ms | 135 ms |
| after | 27,045,689 B | 59.6 ms | 139 ms |

Within the noise. In a profile the class-to-page conversion went from 1.9% of the frame to none, crossings to the page from 4.9% to 2.5%, and the `get` dispatcher that calls the WeakMaps from 12.3% to 8.9%.

### JavaScript class parameters in checked JSDoc's typed clones (opt-in)

Checked JSDoc (`experimentalCheckedJsdoc`) made a typed clone of a verified JavaScript function, trusting its number, string and boolean parameters. It now also trusts a parameter whose JSDoc type is one class the program's JavaScript declares (`@param {Vector3} v`). The clone takes the instance at its class and reads its fields directly: `v.x` in `Vector3.copy`, `a.elements` in `Matrix4.multiplyMatrices`, `position.x` and `quaternion._x` in `Matrix4.compose`. Other callers reach it through the original function's entry check, one subtype test that admits subclass instances and runs no user code. Anything else, including a plain object made over the class's prototype, takes the untyped body (fixture `checked-jsdoc-class-params`). three.js gets 499 typed clones, up from 201.

Checked JSDoc was refused on this scene in release builds before this change. Under it, `Node.update`'s `@return {?boolean}` is only a description, so the method returns an untyped value, and 21 of its overrides (`update`, `updateAfter`) return nothing. Such an override now returns undefined into the base's untyped slot (fixture `checked-jsdoc-void-override`).

Interleaved, 3 pages, Chrome on the machine's GPU (`--hardware --channel chrome`), `receipts/three-webgpu-checked-jsdoc-classes.json`. Every lane draws JavaScript's pixels, and the compiled lanes upload the same bytes as each other:

| | module | 1,000 meshes | 5,000 meshes |
|---|---|---|---|
| JavaScript | | 2.56 ms | 6.69 ms |
| no checked JSDoc | 23,589,071 B | 45.1 ms | 95.1 ms |
| checked JSDoc, scalar parameters | 23,391,192 B | 52.4 ms | 123.4 ms |
| checked JSDoc, scalar and class parameters | 23,635,028 B | 50.7 ms | 115.6 ms |

Class parameters take back about a quarter of what checked JSDoc costs here, but checked JSDoc as a whole is slower than leaving it off: 12% at 1,000 meshes and 22% at 5,000. It turns on the speculative JavaScript types, which the section on untyped number locals above also measured slower than the default mode on three.js's WebGL scene.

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

### Constructed fields, straight-line index reads and WebGL uploads

Two compiler changes, measured on the compiled-in lane (`receipts/three-perf-1129.json`: 3 fresh pages per lane and mesh count, 30 untimed and 60 timed frames each, every checksum matching JavaScript's; "before" is the parent commit's compiler, built and run in the same session on 4 × Xeon @ 2.30 GHz, headless Chromium 158.0.8127.36):

- A class arm of an untyped member read checked the instance's own-property record (`$dyn.hasOwn` on its property bag) before reading the field, because a JavaScript class's fields are own properties that a `delete` can remove. A field that construction always defines (assigned by the constructor before anything else can reach the instance, in the class or in a base class whose constructors are all like that: `Vector3`'s `x`, `y` and `z`, `Object3D`'s `matrix`, `matrixWorld`, `visible` and the rest, `Mesh`'s `geometry` and `material`) is present until a delete runs, so the arm reads it directly until then (`$dyn.bagDeleted`), and writes skip the record the same way.
- A number-keyed read outside a loop called the general index reader; `Matrix4.multiplyMatrices` makes 32 of them. It now reads a compiled array's element through a small helper, which falls back to the reader for anything else. Inlining that arm at every site instead was 3% faster and 78 KB larger, and was dropped.

<table>
<thead><tr><th>Meshes</th><th>js</th><th>compiled in, before</th><th>compiled in</th></tr></thead>
<tbody>
<tr><td>1,000</td><td>1.02 ms</td><td>25.7 (25.3×)</td><td>22.1 (21.8×)</td></tr>
<tr><td>10,000</td><td>5.03 ms</td><td>99.0 (19.7×)</td><td>78.9 (15.7×)</td></tr>
<tr><td>Module (release)</td><td></td><td>8,395,546 B</td><td>8,435,000 B</td></tr>
</tbody>
</table>

A third change is in the page's host: a compiled typed array crosses to the page as a view over the module memory's resizable buffer, which WebGL's uniform uploads refuse, so every `gl.uniformMatrix4fv(addr, false, mat4array)` made a fixed-length copy of the view (a new buffer and array) and copied its bytes back after the call. WebGL's uniform, vertex attribute, buffer and texture uploads and GPUQueue's writes only read the bytes, so they now get a scratch copy kept per argument position, type and length (up to 4 KB), refilled at each call, and nothing is copied back. Same module, the host before and after, run back to back (`receipts/three-perf-1129-host-before.json`, `receipts/three-perf-1129-host-after.json`):

<table>
<thead><tr><th>Meshes</th><th>js</th><th>host before</th><th>host after</th></tr></thead>
<tbody>
<tr><td>1,000</td><td>0.92 / 0.88 ms</td><td>22.5</td><td>21.2</td></tr>
<tr><td>10,000</td><td>5.23 / 5.20 ms</td><td>83.7</td><td>80.4</td></tr>
<tr><td>Module (release)</td><td></td><td>8,435,000 B</td><td>8,435,000 B</td></tr>
</tbody>
</table>

From the same session's A/B builds at 10,000 meshes: 108.9 ms before, 102.7 with the index helper, 89.4 with constructed fields of root classes and 86.7 with those of derived classes. What remains is spread thin: the index helper (10% of self time at 10,000 meshes: three.js's matrices are plain arrays, so every element is a boxed number behind a type test), number boxing (5%) and the garbage collector (9%) that the boxes feed, and the property dispatchers' class-table calls (about a quarter of the frame across many names).

### Number-or-undefined reads without a union value

three.js's matrix code reads elements of an untyped receiver's `elements` (`const a11 = ae[ 0 ]`), which the checker types `number | undefined` from the JSDoc. Each read checked the dyn value into a freshly allocated union value and read its number straight back: 32 allocations per `Matrix4.multiplyMatrices`. Now undefined is the undefined number and a boxed number its value directly, and anything else takes the union's checker as before (`receipts/three-perf-1129-union.json`, same machine and method as above; "merged" adds the Babylon Lite changes that landed in the meantime, whose own effect is in the merged column; every lane runs the current host):

<table>
<thead><tr><th>Meshes</th><th>js</th><th>before these changes</th><th>merged</th><th>number-or-undefined reads</th></tr></thead>
<tbody>
<tr><td>1,000</td><td>0.94 ms</td><td>24.7 (26.3×)</td><td>19.6 (20.8×)</td><td>18.7 (19.9×)</td></tr>
<tr><td>10,000</td><td>5.41 ms</td><td>95.6 (17.7×)</td><td>75.2 (13.9×)</td><td>67.0 (12.4×)</td></tr>
<tr><td>Module (release)</td><td></td><td>8,395,546 B</td><td>8,216,686 B</td><td>8,229,591 B</td></tr>
</tbody>
</table>

At 10,000 meshes the untyped member dispatch family (member readers and writers, the property-bag lookup, own-property probes, shape lookups and casts) is 33% of self time, and with untyped method calls 46%; three.js's own code is 20%, number-keyed element reads 10%, number boxing 7% and the garbage collector 6%. Babylon Lite and its game-shaped scene compiled in keep JavaScript's checksums with these changes, at the same module sizes (540,766 B and 542,033 B; `receipts/three-perf-1129-lite-check.json`).

### Array literals of numbers, unboxed

three.js's matrices keep their elements in plain arrays made from literals (`this.elements = [ 1, 0, 0, 0, ... ]`). A compiled dyn array held every element as a boxed number, so each write (`te[ 0 ] = a11 * b11 + ...`) allocated a box. A literal of numbers in untyped code now starts with its elements unboxed: number-keyed reads, reads checked as a number, and in-range or appending writes of numbers use them in place, and any other access first moves them into boxed elements for good, so every other array path is unchanged. Outside loops the write is one helper per value kind instead of inline code at each site, which is why the module shrank. Same session, 3 fresh pages, 30 + 60 frames, checksums equal to JavaScript's (`receipts/three-perf-1129-nums.json`, `receipts/three-perf-1129-nums-lite.json`):

<table>
<thead><tr><th>Lane</th><th>Meshes</th><th>js</th><th>before</th><th>unboxed literals</th><th>module before → after</th></tr></thead>
<tbody>
<tr><td>three.js compiled in</td><td>1,000</td><td>0.93 ms</td><td>18.9 (20.3×)</td><td>17.7 (19.0×)</td><td rowspan="2">8,229,591 → 8,147,715 B</td></tr>
<tr><td>three.js compiled in</td><td>10,000</td><td>5.27 ms</td><td>69.2 (13.1×)</td><td>57.8 (11.0×)</td></tr>
<tr><td>Babylon Lite compiled in</td><td>1,000</td><td>0.52 ms</td><td>0.75 (1.44×)</td><td>0.76 (1.46×)</td><td rowspan="2">540,766 → 527,628 B</td></tr>
<tr><td>Babylon Lite compiled in</td><td>10,000</td><td>4.29 ms</td><td>6.92 (1.61×)</td><td>6.16 (1.44×)</td></tr>
<tr><td>Babylon Lite game scene</td><td>1,000</td><td>0.08 ms</td><td>0.17 (2.30×)</td><td>0.18 (2.40×)</td><td rowspan="2">542,033 → 528,918 B</td></tr>
<tr><td>Babylon Lite game scene</td><td>10,000</td><td>0.94 ms</td><td>1.34 (1.43×)</td><td>1.23 (1.31×)</td></tr>
</tbody>
</table>

Tried and dropped: reading an element straight to its number where it is an operand of untyped arithmetic (`e[ 3 ] * x` with `x` untyped) measured no faster and added 13 KB.

### Dispatcher fronts, element views and fewer host calls

Most of three.js's remaining time was untyped member reads and calls on class instances, each through a dispatcher that tests the receiver's kind and class before reaching its arm, plus host calls per drawn object. These changes cut both:

- **Reader fronts.** An untyped member read's dispatcher gets a small front the engine can inline: an instance of a class whose construction always defines the field (up to four classes heading subtrees that read it alike) is a subtype test and the field read; the full dispatcher follows, out of line.
- **Absent names.** A name no compiled object has ever had as a key, read on an instance whose property bag is plain and whose class has no arm for it (`object.isInstancedMesh` on a mesh), is undefined without a lookup.
- **Defined properties.** A name the program defines with `Object.defineProperty` or `Object.defineProperties` (`id`, `position`, `rotation`, `quaternion`, `scale`, `modelViewMatrix`) is read from the instance's bag through a cache of the bag's shape, for an instance whose class has no field of that name.
- **Element views.** Number reads and writes of an unboxed array held in a local reuse its numbers across a run of accesses with no call between them.
- **Class switches and call fronts.** A dispatcher's chain of four or more inline class tests is one table jump on the receiver's class. An untyped method call whose method a whole class subtree shares tests the subtree's root and calls the method directly.
- **Host calls.** WeakMap and WeakSet entries keyed by a class instance stay on the instance, integers up to 2^31 keep their string form in a cache (`flags[ gl.DEPTH_TEST ]` converted the key through the host each time), and a method call on a page receiver no longer compares the receiver with itself through the host. Host calls per frame at 1,000 meshes went from 29,027 to 14,010. What remains per drawn object is two page method calls, eight reads of WebGL constants, one page identity test, and a view check and unwrap for the uniform upload.

Same session, interleaved (`--interleave`: page p of every lane before page p + 1), checksums equal to JavaScript's (`receipts/three-perf-1129-fronts.json`, `-fronts-lite.json`, `-fronts-game.json`, `-fronts-calls.json`). "Before" is the build before these changes; "after" includes the merge from the integration branch:

<table>
<thead><tr><th>Lane</th><th>Meshes</th><th>js</th><th>before</th><th>after</th><th>module before → after</th></tr></thead>
<tbody>
<tr><td>three.js compiled in</td><td>1,000</td><td>0.94 ms</td><td>18.93 (20.1×)</td><td>11.22 (11.9×)</td><td rowspan="2">8,147,563 → 8,196,368 B</td></tr>
<tr><td>three.js compiled in</td><td>10,000</td><td>5.41 ms</td><td>59.12 (10.9×)</td><td>37.74 (7.0×)</td></tr>
<tr><td>Babylon Lite compiled in</td><td>1,000</td><td>0.55 ms</td><td>0.76 (1.39×)</td><td>0.77 (1.40×)</td><td rowspan="2">527,620 → 567,236 B</td></tr>
<tr><td>Babylon Lite compiled in</td><td>10,000</td><td>4.28 ms</td><td>6.07 (1.42×)</td><td>6.82 (1.59×)</td></tr>
<tr><td>Babylon Lite game scene</td><td>1,000</td><td>0.07 ms</td><td>0.17 (2.54×)</td><td>0.16 (2.38×)</td><td rowspan="2">528,910 → 568,668 B</td></tr>
<tr><td>Babylon Lite game scene</td><td>10,000</td><td>0.94 ms</td><td>1.18 (1.26×)</td><td>1.07 (1.14×)</td></tr>
</tbody>
</table>

A later change drops the front of a reader whose only step would be the plain-object read: interleaved, neither library measured a difference (three.js 11.36 → 11.42 ms and 37.51 → 37.54 ms, Babylon Lite at 10,000 meshes 7.57 → 7.74 ms), and the modules shrink to 8,194,773 B (three.js), 540,660 B (Babylon Lite) and 541,990 B (game scene). The Babylon Lite scene at 10,000 meshes is the noisiest lane here: over five interleaved runs of 8 to 14 pages, "after" was between 1% and 12% slower than "before", and the last run had them level (7.52 and 7.57 ms); bisecting by commit and switching each new front step off moved nothing outside that spread.

Each step as measured when it landed, three.js at 1,000 / 10,000 meshes against the step before it in the same session (the first rows ran their lanes one after another, not interleaved):

<table>
<thead><tr><th>Step</th><th>1,000</th><th>10,000</th><th>module after</th></tr></thead>
<tbody>
<tr><td>before</td><td>18.5 ms</td><td>57.8 ms</td><td>8,147,563 B</td></tr>
<tr><td>reader fronts</td><td>16.8</td><td>53.5</td><td>8,180,997 B</td></tr>
<tr><td>element views</td><td>15.8</td><td>45.4</td><td>8,296,226 B</td></tr>
<tr><td>absent names</td><td>14.0</td><td>43.7</td><td>8,355,109 B</td></tr>
<tr><td>absent names for plain bags only, plain objects read first</td><td>12.8</td><td>40.9</td><td>8,508,572 B</td></tr>
<tr><td>class switches</td><td>12.5</td><td>38.8</td><td>8,172,179 B</td></tr>
<tr><td>call fronts</td><td>11.4</td><td>40.0</td><td>8,178,898 B</td></tr>
<tr><td>weak keys, integer strings, page receivers</td><td>11.92 → 11.28</td><td>38.5 → 39.5</td><td>8,195,413 B</td></tr>
<tr><td>defined properties (after the merge)</td><td>12.17 → 11.61</td><td>40.29 → 36.04</td><td>8,196,368 B</td></tr>
</tbody>
</table>

At 10,000 meshes the host-call changes measured within noise in two runs (38.5 → 39.5 and 39.8 → 39.4 ms); the per-key weak tables raise collector time slightly there (2.1% → 2.6% of samples).

Tried and dropped: a read cache per site for the bag reads that one key's class arms share added 355 KB and measured no faster; the plain-object read out of line in its own function (so the front stays smaller) was 0.7 ms slower at 1,000 meshes; element views only in loops or for a local accessed three times or more saved 71 KB and was about 1 ms slower at 10,000 meshes.

### Arithmetic trees, presence tests and integer keys

Three more changes, each against the build before it in the same session:

- **Arithmetic trees.** Untyped `+ - * /` whose result a number context takes was unboxed only at its outermost operator; every inner node of `te[ 0 ] * te[ 0 ] + te[ 1 ] * te[ 1 ] + te[ 2 ] * te[ 2 ]` boxed its result. Each node is now the f64 operation when its operands are numbers, and otherwise the generic operator applied right after both operands evaluate, so operand reads and conversions happen in the order the generic tree makes them. three.js: 11.40 → 10.34 ms at 1,000 meshes, 36.84 → 32.13 ms at 10,000; module 8,194,773 → 8,301,214 B. `$box.num` went from 8.1% to 3.3% of samples at 10,000 meshes.
- **Presence tests of unseen names.** A constant-key `in` test on a compiled object (three.js's method reads ask whether an instance's property record overrides `updateMatrix`) walked the prototype chain each time. A name no compiled object's shape has ever had is answered absent at once, unless it is an `Object.prototype` member. 10.96 → 10.56 ms and 33.04 → 32.74 ms (6 pages); module +9,485 B.
- **Integer keys.** A number-keyed read of a plain object (`enabledCapabilities[ id ]`, `bindingStates[ geometry.id ]`) converted the number to a string and interned it on every read. Integers from 0 below 2^31 now take their atom from a 4,096-entry direct-mapped cache. 10.55 → 10.29 ms and 34.04 → 32.77 ms (6 pages); module +186 B.

Together, interleaved, checksums equal to JavaScript's (`receipts/three-perf-1129-arith.json`, `-arith-lite.json`, `-arith-game.json`). "Fronts" is the build after the previous section's changes:

<table>
<thead><tr><th>Lane</th><th>Meshes</th><th>js</th><th>fronts</th><th>after</th><th>module fronts → after</th></tr></thead>
<tbody>
<tr><td>three.js compiled in</td><td>1,000</td><td>0.95 ms</td><td>11.14 (11.8×)</td><td>10.31 (10.9×)</td><td rowspan="2">8,194,773 → 8,310,885 B</td></tr>
<tr><td>three.js compiled in</td><td>10,000</td><td>5.18 ms</td><td>38.59 (7.4×)</td><td>32.75 (6.3×)</td></tr>
<tr><td>Babylon Lite compiled in</td><td>1,000</td><td>0.55 ms</td><td>0.72 (1.31×)</td><td>0.72 (1.31×)</td><td rowspan="2">540,660 → 545,715 B</td></tr>
<tr><td>Babylon Lite compiled in</td><td>10,000</td><td>4.26 ms</td><td>5.87 (1.38×)</td><td>6.17 (1.45×)</td></tr>
<tr><td>Babylon Lite game scene</td><td>1,000</td><td>0.07 ms</td><td>0.17 (2.62×)</td><td>0.15 (2.35×)</td><td rowspan="2">541,990 → 547,108 B</td></tr>
<tr><td>Babylon Lite game scene</td><td>10,000</td><td>0.91 ms</td><td>0.98 (1.08×)</td><td>0.95 (1.05×)</td></tr>
</tbody>
</table>

The Babylon Lite rows ran 12 pages of 120 frames; the build from before every change on this page measured 0.72 and 6.13 ms in the same run, so Babylon Lite is level with it within the 10,000-mesh scene's spread.

Tried and dropped: reading the property record in place in the defined-property step instead of through its class-indexed helper measured no faster.

### WebGL and WebGPU methods by name

An untyped call of a page object's method crossed through `js.callMethod.N`, one host function for every page method of that arity, which reads the member by a computed key and, when an argument is a module view, builds an argument array, a string key for its scratch copy and a `Reflect.apply`. The common per-frame WebGL and WebGPU methods now have a host function each that calls the method by name; an upload that only reads its views copies them there and calls with the receiver as `this`; anything else takes the generic path. Interleaved, 12 pages, checksums equal (`receipts/three-gpu-direct-single-read.json`, `lite-gpu-direct.json`, `lite-game-gpu-direct.json`, `lite-tree-gpu-direct.json`): three.js 10.48 → 10.06 ms at 1,000 meshes and 32.21 → 31.59 ms at 10,000; module 8,310,885 → 8,311,454 B. Under the profiler at 10,000 meshes the host functions' own time fell from 1.53 to 0.92 ms per frame and the two WebGL calls' native time from 1.17 to 0.98 ms; the calls still cost about four times what JavaScript's do. The Babylon Lite scenes make about two such calls per frame and moved only within their spread (8 pages); their modules grow 439 B.

### Host uploads without the page's array protocol

The view-reading uploads above called the method with `f.call(t, ...args)`, and the generic path built its copies with `args.map` and called through the page's current `Reflect.apply`: a page that replaces `Array.prototype[Symbol.iterator]`, `map`, `Function.prototype.call` or `Reflect.apply` changed what an upload did. They now index their own lists and call through the `Reflect.apply` captured when the host loads. One module (the same bytes) under two hosts, interleaved, 6 pages, checksums equal (`receipts/three-host-reflect-apply.json`; `run.mjs --host` gives a lane another host build):

| three.js, 1,000 / 10,000 meshes | module | ms per frame (JavaScript 0.955 / 5.265) |
|---|---|---|
| spread and `.call` (before) | 8,311,454 B | 9.81 / 31.77 |
| captured `Reflect.apply`, index loops | 8,311,454 B | 9.96 / 31.75 |

Per call, in Chromium on SwiftShader's WebGL 2 with a 16-float upload from a module view (200,000 calls, median of four rounds): the page's own `gl.uniformMatrix4fv(loc, false, m)` 69 ns, the spread form 73 ns, the captured `Reflect.apply` 64 ns, a call at the site with no argument array 61 ns. The native call is most of each; the form of the host's call is not where the compiled lane's per-call cost comes from.

### Untyped member sites tested for their usual class first (an experiment, not on by default)

Does a member read or method call in untyped code get faster if the call site tests the class its receivers usually have and, on a match, calls that class's arm directly instead of going through the dispatcher? A recording build (`SCRIPTC_WASMGC_CLASS_SITES=record:…`, `class-sites.mjs`) noted, at each untyped dispatcher call whose receiver is a local, the classes of its receivers over one page at 10,000 meshes: 139 million calls (about 1.5 million per frame) at 1,677 sites. 67.3% of the calls were at sites whose receivers were one class at least 95% of the time, 6.0% at two-class sites, and 26.7% at sites whose receivers were mostly not class instances (three.js's render items are plain objects). The guarded build tests the usual class (one `ref.test` for a class without subclasses, a class-index compare otherwise) at the 165 hot sites that have a class arm (131 reads, 34 method calls). A match calls the arm helper the dispatcher's class jump would reach; anything else takes the unchanged call. Interleaved, 6 pages, checksums equal, four runs; the last three have receipts (`receipts/three-class-sites-slice1.json`, `three-class-sites-slice1-uncounted.json`, and `three-class-sites-slice1-builds.json`, whose `builds` name each module's profile and its sha256), the first was the same command without one:

| three.js | module | 1,000 meshes | 10,000 meshes | guard hits / misses per frame at 10,000 |
|---|---|---|---|---|
| head | 8,311,454 B | 10.20 / 9.97 / 10.01 / 10.39 ms | 32.22 / 31.73 / 31.88 / 33.02 ms | — |
| guarded sites, counted | 8,321,383 B | 9.91 / 10.00 / 9.84 / 10.41 ms | 32.40 / 31.35 / 32.27 / 32.59 ms | 807,120 / 6 |
| guarded sites, uncounted | 8,315,653 B | 10.16 / 11.62 ms | 31.74 / 32.62 ms | — |

Level. Nearly every guarded call hits, but going around the dispatcher to the same arm saves under a nanosecond a call: the dispatcher's own step (its fronts, the class-index jump through the arm table) is not where member dispatch spends its time. The time is in what the arms do with the values they read and pass on. The build is off by default, and a default build is byte-identical to head. A guarded build is an experiment lane only: the profile comes from a recorded run, and a default would need a static prediction instead. A fixture built with a profile recorded from another program (`js-class-site-flip`, where every guard misses) answers as JavaScript does on every lane. `SCRIPTC_WASMGC_CLASS_SITES=all` (every eligible site guarded with its dispatcher's first two classes) passes the 347 fixtures with JavaScript helpers on the native and production lanes.

### Untyped number locals and arithmetic written into elements (with the speculative JavaScript types)

In untyped JavaScript without JSDoc types, a matrix product's `const a11 = ae[ 0 ]` is an untyped local, so every element read boxed its number and every `a11 * b11 + …` boxed each intermediate result and the sum, which `te[ 0 ] = …` then wrote. A number shadow (the int shadows' design with an f64) keeps such a local's number unboxed beside its dynamic value: an element read or an arithmetic tree that comes out as a number sets the number, a use as an arithmetic operand or as the value of a number-keyed element write reads it, and any other use boxes it once. A tree or such a local written to a number-keyed element is written as a number, unboxed into an array of numbers. In the compact form a tree whose leaves are locals tests them once and computes the whole tree in f64; anything that is not a number takes the generic operators, in order.

It is off by default (default builds are byte-identical) and on with an experimental compile mode from separate work in progress that types JavaScript values by what the checker infers, which makes such reads untyped; the compile option `experimentalNumberShadows` turns it on alone. In the default mode three.js's hot trees are already typed (JSDoc gives its element reads a number type): turned on there, the scenes moved within their spread while the modules grew (three.js +0.5%, Babylon Lite +4.2%; `receipts/three-number-shadows.json`, `lite-number-shadows.json`).

An untyped stand-in for three.js's `multiplyMatrices` (two-by-two blocks of four-element arrays, 300,000 products in Node): JavaScript 4–8 ms, compiled 100–125 ms without number shadows (44,289 B), 19–28 ms with them (46,203 B).

With that mode on, interleaved, 6 pages, checksums equal (`receipts/three-speculative-shadow-forms.json`, `lite-speculative-shadow-forms.json`; the default mode's head for reference: three.js 10.65 / 32.50 ms, `three-speculative-number-shadows.json`):

| speculative types on | module | 1,000 meshes | 10,000 meshes |
|---|---|---|---|
| three.js, no number shadows | 8,318,361 B | 17.80 ms | 85.18 ms |
| three.js, number shadows (every node tests) | 8,481,076 B | 12.69 ms | 41.40 ms |
| three.js, number shadows (compact) | 8,428,980 B | 12.51 ms | 40.27 ms |
| Babylon Lite, no number shadows | 548,130 B | 0.770 ms | 8.42 ms |
| Babylon Lite, number shadows (every node tests) | 567,889 B | 0.750 ms | 8.17 ms |
| Babylon Lite, number shadows (compact) | 558,895 B | 0.760 ms | 7.14 ms |

With number shadows on, an untyped tree with a `-`, `*` or `/` and no string operand that goes anywhere else (a field, a return value, an argument, a literal) is computed the same way and boxed once at its root; a tree with a single operator qualifies too (requiring two measured slower on three.js). Interleaved, checksums equal, from one compiler build (`receipts/three-speculative-tree-root-ops.json`, 6 pages; `lite-speculative-tree-root-ops.json`, 8 pages):

| | module | 1,000 meshes | 10,000 meshes |
|---|---|---|---|
| three.js, default mode | 8,381,930 B | 10.18 ms | 32.49 ms |
| three.js, speculative types, number shadows | 8,444,409 B | 12.05 ms | 40.82 ms |
| three.js, speculative types, number shadows and roots | 8,560,767 B | 10.37 ms | 34.22 ms |
| Babylon Lite, default mode | 546,983 B | 0.730 ms | 5.115 ms |
| Babylon Lite, speculative types, number shadows | 560,325 B | 0.815 ms | 5.378 ms |
| Babylon Lite, speculative types, number shadows and roots | 564,510 B | 0.832 ms | 5.295 ms |

### Class callbacks read only when an instance replaces them

A JavaScript class's zero-argument method that untyped code may replace on an instance (three.js's `this.updateMatrix()` in `updateMatrixWorld`, once per object per frame) asked whether the instance's property bag held the name, and read the property whether or not it did, a search of the bag's keys every call. The property is now read only when the bag has it, and a name no object has ever had as a key answers without fetching the bag. Interleaved, 8 pages, checksums equal (`receipts/three-callback-probes.json`, `lite-callback-probes.json`):

| | module | 1,000 meshes | 10,000 meshes |
|---|---|---|---|
| three.js, before | 8,381,930 B | 10.41 ms | 33.02 ms |
| three.js, after | 8,390,211 B | 9.91 ms | 31.48 ms |
| Babylon Lite, before | 546,983 B | 0.590 ms | 5.77 ms |
| Babylon Lite, after | 547,147 B | 0.610 ms | 6.07 ms (within its spread across runs) |

### Untyped arithmetic over BigInts

Arithmetic whose operands are all untyped (`a * b`, `-a`, `a & b`) may give a BigInt where the checker says number; the slots that take such values (returns, bindings, fields, elements) now hold them as they are, and unary minus and the bitwise operators handle BigInts. Measured against the build above, interleaved, checksums equal (`receipts/three-untyped-bigint-arithmetic.json`, 8 pages; `lite-untyped-bigint-arithmetic.json`, 10 pages): three.js 10.02 → 10.09 ms at 1,000 meshes and 30.54 → 31.14 ms at 10,000; Babylon Lite 0.665 → 0.685 ms and 6.29 → 5.83 ms, both within their spread. At the head that followed (a shared negation helper, a cheaper bitwise test) three.js is 8,389,338 B (the BigInt rules 126 B of it) and Babylon Lite 551,936 B (3,498 B for the slots the proof widens, chiefly its flow-graph math and camera targets whose operands are untyped, and 681 B for the bitwise path).

A JavaScript parameter the checker types as a number from its JSDoc (`@param {number} t`) is widened the same way when some call the checker resolves to its function passes it such a value; the parameter's uses (a return computed from it, a field it is stored in, a call it is forwarded to) follow. Across both scenes the rule reaches three parameters, all of `Quaternion.slerpFlat` in three.js (its offsets and `t`, which the animation interpolant and property mixer compute from untyped values); neither scene animates, so no timed code changed and there is no timing to compare. A write through a receiver the checker does not type (`o.count = a * b` with `o` untyped) is tied to no declaration, so such a write widens every JavaScript class field of its name that the checker types as a number. Babylon Lite writes 41 names this way (`x`, `y` and `z` among them) and three.js 2, but on plain objects: no class field of either scene has one of those names as a number field, and both modules are byte-identical with and without the rule.

| Build | module | |
|---|---|---|
| three.js, before | 8,389,338 B | |
| three.js, after | 8,389,710 B | +372 B, `Quaternion.slerpFlat` |
| Babylon Lite, before and after | 551,936 B | byte-identical |

### Plain-object sites guarded by a recorded shape (an experiment, not on by default)

A quarter of three.js's untyped dispatcher calls have plain objects as receivers (its render items `{ id, object, geometry, material, groupOrder, renderOrder, z, … }`, read by the render list's sort). The class-site recording keeps each site's first plain-object receiver, and `class-sites.mjs --pgo` writes those sites as a site profile for `experimentalJsSpecialize: "profile"`, which tests the recorded layout's shape and reads the property's slot as a constant. Over one recorded page at 10,000 meshes, 74 sites (63 reads, 11 writes); inline object slots pinned at 0 so only the guards differ. Interleaved, 6 pages, checksums equal (`receipts/three-plain-sites-pgo.json`, whose `builds` name the profile):

| three.js | module | 1,000 meshes | 10,000 meshes | guard hits / misses per frame |
|---|---|---|---|---|
| head | 8,362,427 B | 9.87 ms | 30.91 ms | — |
| guarded | 8,368,374 B | 9.33 ms | 29.52 ms | — |
| guarded, counted | 8,371,743 B | 9.37 ms | 30.25 ms | 166,263 / 0 at 1,000; 316,289 / 0 at 10,000 |

How much of that a compiler could predict without a recording: a demand-driven query from each site's receiver back to its allocation sites (object and array literals, constructed objects, weak maps; method dispatchers read at each call site), measured over the same 74 sites and their recorded hits. One predicted layout equal to the recorded one, with no source left unknown, explains 69.0% of the hits (the render items' 25 sites, the frame counters and the info record); the recorded one among a few predicted explains 0.5%. The rest are an empty literal filled key by key (the material properties, 12.3%), whose layout depends on the order of the writes, and class instances whose layout grows after construction (6.3%). The query visits 118,000 values, under 2 s, with nothing cut by its budget.

With that prediction compiled in (`experimentalStaticPlainSites`, off by default): every constant-key read or write whose receiver comes only from one object literal holding the key tests that literal's layout first, through the same guarded arms, with no recording. three.js gets 296 reads and 103 writes guarded, Babylon Lite 159 and 23. Interleaved, checksums equal (`receipts/three-static-plain-sites.json`, 8 pages; `lite-static-plain-sites.json`, 10 pages):

| | module | 1,000 meshes | 10,000 meshes |
|---|---|---|---|
| three.js, default | 8,389,338 B | 10.04 ms | 30.18 ms |
| three.js, static guards | 8,414,773 B | 9.68 ms | 28.84 ms |
| Babylon Lite, default | 551,936 B | 0.670 ms | 5.98 ms |
| Babylon Lite, static guards | 561,751 B | 0.657 ms | 5.13 ms |

## Library performance without changing the libraries

Four changes aimed at unmodified libraries, measured here. They are intrinsic substitutions (`--intrinsics`, with recipes in `recipes/`), exact matrix kernels (`scriptw/math3d`, on `f64x2` lanes from `scriptw/simd`), `typeof <page global>` as one host call, and WeakMap entries of compiled keys kept on the key. Figures are from `receipts/library-perf-*.json`, on a different machine from the tables above (4 × Xeon @ 2.10 GHz, headless Chromium 158.0.8127.36), so compare them with each other, not with the earlier tables. "Before" is the compiler without these changes, built on the same machine.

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

### Number paths: number reads through property dispatchers on untyped receivers

With `SCRIPTC_JS_NUMBER_PATHS=1`, a number-shadowed field read in a number context through a receiver nothing types (`quaternion._x` in `Matrix4.compose`, `v.x` in `Vector3.dot`) now takes the shadow's number through a number form of the property dispatcher; it boxed the number there before, once per write (the box moved from the write to the read). Interleaved, checksums equal (`receipts/three-np-untyped-reads.json`, 8 pages; `lite-np-untyped-reads.json`, 10 pages):

| Build | module | 1,000 meshes | 10,000 meshes |
|---|---|---|---|
| three.js, default | 8,874,486 B | 10.015 ms | 31.897 ms |
| three.js, number paths | 8,975,214 B | 9.955 ms | 30.808 ms |
| three.js, number paths and untyped number reads | 9,008,887 B | 9.920 ms | 31.527 ms |
| Babylon Lite, default | 554,555 B | 0.697 ms | 4.727 ms |
| Babylon Lite, number paths | 568,930 B | 0.580 ms | 3.595 ms |
| Babylon Lite, number paths and untyped number reads | 569,053 B | 0.575 ms | 3.712 ms |

Within the runs' spread on both. A profile of three.js at 10,000 meshes shows the reads cheaper (`Matrix4.compose` 6.2% → 3.7% inclusive) but `$box.num` unchanged (3.1% → 3.0%): the boxes it removes are few; most of the rest are numbers that method-call dispatchers return and the scene's own property writes.

### Number paths: number returns through method-call dispatchers (first form, slower)

A call through a method-call dispatcher in a number context (`planes[i].distanceToPoint(center)`) took the method's f64 result boxed by the class arm. The first form asked a number helper at the site and, on a miss, called the dispatcher there too. Interleaved, checksums equal (`receipts/three-np-number-calls.json`, 10 pages):

| Build | module | 1,000 meshes | 10,000 meshes |
|---|---|---|---|
| three.js, number paths | 8,975,214 B | 9.682 ms | 29.573 ms |
| three.js, number paths and untyped number reads | 9,008,887 B | 10.045 ms | 29.942 ms |
| three.js, number paths, untyped number reads and number calls | 9,013,626 B | 10.355 ms | 32.165 ms |

Slower: with two calls at each site the larger callers lost inlining (`Frustum.intersectsSphere` 3.5% → 8.0% inclusive at 10,000 meshes, `Vector3.dot` and `Plane.distanceToPoint` frames of their own). The form that followed makes one call at the site (the helper calls the dispatcher on a miss).

### Number paths: one call at the site (both extensions opt-in)

Each number helper now calls the dispatcher itself on a miss, so a site holds one call; the call helper also sets its flag after the method returns (a method that made number calls of its own could otherwise be run twice). Interleaved, checksums equal (`receipts/three-np-single-call-sites.json`, 10 pages):

| Build | module | 1,000 meshes | 10,000 meshes |
|---|---|---|---|
| three.js, number paths | 8,975,214 B | 9.787 ms | 30.195 ms |
| three.js, number paths and untyped number reads (two calls a site) | 9,008,887 B | 9.875 ms | 30.152 ms |
| three.js, number paths and untyped number reads | 9,019,396 B | 9.978 ms | 30.065 ms |
| three.js, number paths, untyped number reads and number calls | 9,023,941 B | 9.965 ms | 30.805 ms |

Neither moves three.js: the boxes they remove (up to about 20 per mesh and frame) and the dispatch they shorten are not where its frame time goes. Both stay available within number paths as `SCRIPTC_WASMGC_UNTYPED_NUMBER_READS=1` and `SCRIPTC_WASMGC_NUMBER_CALLS=1`; with number paths alone, modules are byte-identical to those before them.

### Absent names on class instances through a cache of chain shapes (opt-in)

On by default since 2026-12-23; `SCRIPTC_WASMGC_NO_ABSENT_CHAIN=1` turns it off. What follows was measured while it was opt-in.

`camera.isArrayCamera` on a PerspectiveCamera and `object.boundingSphere` on a Mesh read names the receiver's class does not have, but some object does, so each read took the property dispatcher's slow path and walked the instance's property bag and its prototype chain (a shape search per object). With `SCRIPTC_WASMGC_ABSENT_CHAIN=1` the reader front asks a cache of the chain's shapes first (up to five objects, the bag first, read along the objects' current prototype links): a shared shape never changes its keys, so a chain whose objects have the cached shapes, in order, still lacks the name. Two changes widen where the front has that step: a name armed for more than six classes takes it when the front's roots cover all of them (`boundingSphere`, armed for BufferGeometry and its subclasses), and a class whose bag is made over a prototype chosen by `instanceof` tests (a bag helper shared with constructed subclasses: PerspectiveCamera with ArrayCamera) counts as having a plain bag, as one made over its own prototype does.

`SCRIPTC_WASMGC_CHAIN_GET=1` adds the same cache, with the value, to a class arm that reads a name along the bag (`if (hasKey(bag, k)) return bagGet(bag, k)`: a method some code also assigns on an instance), and evaluates the bag once there instead of three times. Interleaved, checksums equal (`receipts/three-absent-chain-cache.json`, 10 pages):

| Build | module | 1,000 meshes | 10,000 meshes |
|---|---|---|---|
| three.js, default | 8,486,337 B | 9.995 ms | 30.623 ms |
| three.js, absent-chain cache | 8,576,963 B | 9.395 ms | 28.500 ms |
| three.js, absent-chain cache and chain reads | 8,526,595 B | 9.475 ms | 28.245 ms |
| three.js, number paths | 8,587,064 B | 9.775 ms | 29.635 ms |
| three.js, number paths and absent-chain cache | 8,677,689 B | 9.210 ms | 27.833 ms |
| three.js, number paths, absent-chain cache and chain reads | 8,626,078 B | 9.300 ms | 27.843 ms |

The absent-chain cache: −6.0% at 1,000 meshes and −6.9% at 10,000 by default, −5.8% and −6.1% with number paths, for +90.6 KB (a cache at each of three.js's 1,278 reader fronts with an absent step). The chain reads do not move the frame: three.js's hot method read along a bag (`this.updateMatrix()` in `updateMatrixWorld`, which reads the method from the bag because some code assigns the name) is a plain read of the bag, not a class arm; the bag evaluated once takes 50 KB off. The Babylon Lite module is byte-identical with both variables (550,405 B): no reader front or class arm of it takes either. Without them, modules are byte-identical to those before.

### Inherited reads through a table of chain shapes (opt-in)

`this.updateMatrix()` in three.js's `updateMatrixWorld` reads the method from the instance's property bag (some code assigns the name, so an own property may shadow it): a plain read of the bag, whose inline cache keeps own keys only, so each read searched the bag's own keys and walked to Object3D's prototype data. With `SCRIPTC_WASMGC_CHAIN_GET=1` the generic read (`$obj.getAt`) asks a table first, one entry per key: the object's own shape, its prototypes' shapes in order (up to five) and the slot of the prototype holding the key, or that none does. An object of the entry's own shape whose prototypes have the entry's shapes along their current links reads the slot (a data property) at once, or the key's absence; any other read walks as before and refills the entry when every shape on the way is shared. The read's dispatcher fell from 99 ms to 40 ms of a 10,000-mesh profile. Interleaved, checksums equal (`receipts/three-chain-table.json`, 10 pages):

| Build | module | 1,000 meshes | 10,000 meshes |
|---|---|---|---|
| three.js, default | 8,486,337 B | 9.580 ms | 30.518 ms |
| three.js, absent-chain cache | 8,576,963 B | 9.235 ms | 28.245 ms |
| three.js, absent-chain cache and chain reads | 8,527,033 B | 9.227 ms | 27.917 ms |
| three.js, number paths | 8,587,064 B | 9.630 ms | 29.860 ms |
| three.js, number paths and absent-chain cache | 8,677,689 B | 9.043 ms | 27.798 ms |
| three.js, number paths, absent-chain cache and chain reads | 8,626,516 B | 9.120 ms | 27.267 ms |

The table adds −1.2% at 10,000 meshes by default and −1.9% with number paths, and nothing at 1,000. It is in a helper every dynamic read reaches, so the Babylon Lite module changes with it (two interleaved runs, `receipts/lite-chain-table.json` and `receipts/lite-chain-table-2.json`, checksums equal):

| Build | module | 1,000 meshes | 10,000 meshes |
|---|---|---|---|
| Babylon Lite, default (first run) | 550,405 B | 0.655 ms | 4.665 ms |
| Babylon Lite, absent-chain cache and chain reads (first run) | 550,837 B | 0.587 ms | 4.810 ms |
| Babylon Lite, default (second run) | 550,405 B | 0.590 ms | 4.380 ms |
| Babylon Lite, absent-chain cache and chain reads (second run) | 550,837 B | 0.545 ms | 4.468 ms |

Faster at 1,000 meshes and slower at 10,000 (+3.1% and +2.0%) in both runs: a read the table cannot answer now asks it first.

### Inline object slots without a profile (a measurement, not a change)

The bag reads left at the top of three.js's profile (`this._onChangeCallback` in Euler's setters, `position` and the other defined properties of Object3D) walk object → slots array → value through memory a frame touches once per mesh. `experimentalDynInlineSlots` (`build-wasm.mjs --inline-slots N`; off unless a profile guides the build) keeps an object's first slots in the object itself, one allocation and one load fewer. Interleaved, checksums equal (`receipts/three-inline-slots.json`, `receipts/lite-inline-slots.json`, 10 pages):

| Build | module | 1,000 meshes | 10,000 meshes |
|---|---|---|---|
| three.js, default | 8,486,337 B | 9.370 ms | 29.780 ms |
| three.js, five inline slots | 8,442,277 B | 9.635 ms | 30.050 ms |
| three.js, number paths, absent-chain cache and chain reads | 8,626,516 B | 9.035 ms | 26.477 ms |
| three.js, the same and five inline slots | 8,582,338 B | 9.520 ms | 27.145 ms |
| Babylon Lite, default | 550,405 B | 0.532 ms | 4.663 ms |
| Babylon Lite, five inline slots | 546,741 B | 0.530 ms | 4.647 ms |

Slower on three.js (+0.9% and +2.5% at 10,000 meshes, more at 1,000) and neutral on Babylon Lite. An inline-cached read's slot is a run-time index, which an inline field answers only through a branch table, and that costs more than the load it saves. It stays off.

### A class arm's bag evaluated once (default)

A class arm that reads a name along the instance's property bag (`if (hasKey(bag, k)) return bagGet(bag, k)`) evaluated the bag (a call of the class's properties helper on the receiver, behind its checked cast) once for the test and once for the read. It is now evaluated once, for every such arm: in property dispatchers, their class arms and the computed-key helpers. The helper makes the bag on first use and answers the same one after, so nothing observable changes. Interleaved, checksums equal (`receipts/three-bag-once.json`, `receipts/lite-bag-once.json`, 10 pages; the Babylon Lite run without the post-run pixel check, whose WebGPU read-back fails in this container's SwiftShader):

| Build | module | 1,000 meshes | 10,000 meshes |
|---|---|---|---|
| three.js, before | 8,494,235 B | 9.432 ms | 27.730 ms |
| three.js, bag evaluated once | 8,430,005 B | 9.270 ms | 27.907 ms |
| Babylon Lite, before | 555,761 B | 0.655 ms | 4.420 ms |
| Babylon Lite, bag evaluated once | 555,785 B | 0.645 ms | 4.435 ms |

Level on both, and three.js's module is 64 KB (0.76%) smaller.

### Fixed properties a constructor defines, read from a slot copy (opt-in)

On by default since 2026-12-23; `SCRIPTC_WASMGC_NO_DEFINED_FIELDS=1` turns it off. What follows was measured while it was opt-in.

three.js's constructors define read-only own properties with `Object.defineProperty(this, 'id', { value: … })` (Object3D, Material, BufferGeometry, Texture and three more classes) and `modelViewMatrix` / `normalMatrix` (Object3D's `defineProperties`). These live in the instance's property bag, so each read went through the name's reader, the bag step, `$cls.bagPeek` and `$cls.bagOwn`. With `SCRIPTC_WASMGC_DEFINED_FIELDS=1` such a property (writable and configurable false) stays in the bag as before (writes, deletes, redefinitions, descriptors, key order and the page facade are unchanged), and a hidden slot of the defining class takes a copy of its value right after the definition, which nothing can change afterwards. The reader gets one arm for the class and its subclasses that reads the slot, which the reader front takes as a subtype test and a field load; for `id`, whose reader has more classes than the front's four tests, the four largest subtrees are tested. Interleaved, checksums equal (`receipts/three-defined-fields-r6.json`, 8 pages, after typed arrays stay compiled in untyped code):

| Build | module | 1,000 meshes | 10,000 meshes |
|---|---|---|---|
| three.js, default | 8,490,370 B | 9.805 ms | 28.687 ms |
| three.js, defined fields | 8,494,403 B | 9.655 ms | 29.043 ms |
| three.js, number paths, absent-chain cache and chain reads | 8,702,980 B | 9.420 ms | 26.333 ms |
| three.js, the same and defined fields | 8,707,367 B | 9.258 ms | 26.045 ms |

With number paths and both caches, −1.1% at 10,000 meshes (−1.3% in a run on the earlier baseline, `receipts/three-defined-fields.json`) and −1.7% at 1,000. On the default build, within noise (+1.2% here, −0.1% before). The module grows by 4 KB (0.05%). A profile at 10,000 meshes with number paths and both caches (no wasm inlining, one page each, earlier baseline) shows the mechanism: `$cls.bagOwn` falls from 2.6% to 1.4% of self time and `$cls.bagPeek` from 1.2% to 0.8%, the `modelViewMatrix` reader (0.5%) leaves the top sixty, and `id`'s reader falls from 2.0% to 1.3% inclusive. The Babylon Lite module is byte-identical with the variable (564,233 B): none of its JavaScript defines properties on `this`. The configurable ones (`position`, `rotation`, `quaternion`, `scale`) are covered by the next section.

### Configurable defined properties, read from a slot copy behind a flag per name (opt-in)

On by default since 2026-12-23; `SCRIPTC_WASMGC_NO_DEFINED_CONFIGURABLE=1` turns it off. What follows was measured while it was opt-in.

Object3D's `position`, `rotation`, `quaternion` and `scale` are defined configurable and not writable (`{ configurable: true, enumerable: true, value }`). Unlike the fixed ones, they can be redefined or deleted later, though never written. With `SCRIPTC_WASMGC_DEFINED_CONFIGURABLE=1` (which turns the fixed ones on too), they also stay in the bag, a hidden slot takes a copy of the value after the definition, and the reader reads the copy while the name's flag is 0. The object runtime sets a name's flag, for good, when an object that already holds the key deletes it, redefines it, changes its attributes or takes an integrity level. A constructor's own definition is a new key and sets nothing, and neither does three.js's freezing of its module namespaces at start. Interleaved, checksums equal (`receipts/three-defined-configurable.json`, 8 pages):

| Build | module | 1,000 meshes | 10,000 meshes |
|---|---|---|---|
| three.js, default | 8,490,370 B | 10.212 ms | 30.517 ms |
| three.js, fixed defined fields | 8,494,403 B | 9.940 ms | 29.763 ms |
| three.js, fixed and configurable defined fields | 8,499,317 B | 9.765 ms | 28.727 ms |
| three.js, number paths, absent-chain cache and chain reads | 8,702,980 B | 9.490 ms | 27.977 ms |
| three.js, the same and fixed and configurable defined fields | 8,712,815 B | 9.388 ms | 27.230 ms |

At 10,000 meshes, −5.9% on the default build (−3.5% over the fixed ones alone) and −2.7% with number paths and both caches. The module grows by 9 KB (0.1%). A profile at 10,000 meshes with number paths and both caches (no wasm inlining, one page each) shows the bag steps gone: `$cls.bagOwn` (2.8% of self time) and `$cls.bagPeek` (1.2%) leave the top sixty, as do the `position` and `modelViewMatrix` readers, `rotation`'s reader falls from 1.7% to 0.4% inclusive and `id`'s from 2.0% to 1.2%. The Babylon Lite module is byte-identical with the variable (564,233 B).

### Where three.js stands with the opt-ins combined

Interleaved against JavaScript, checksums equal (`receipts/three-position-1130.json`, 8 pages):

| Build | module | 1,000 meshes | 10,000 meshes |
|---|---|---|---|
| three.js, JavaScript | — | 0.910 ms | 5.080 ms |
| three.js, default | 8,490,370 B | 9.988 ms (×10.98) | 29.392 ms (×5.79) |
| three.js, defined fields (fixed and configurable) and the absent-chain cache | 8,590,786 B | 9.480 ms (×10.42) | 26.282 ms (×5.17) |
| three.js, the same, number paths and chain reads | 8,712,815 B | 9.422 ms (×10.35) | 26.395 ms (×5.20) |

The two opt-in builds are level at 10,000 meshes (−10.6% and −10.2% from the default build).

### Per mesh and per draw

The scene draws every mesh at 100 and 1,000 meshes, and 1,693 of 10,000 (the rest are outside the view). With 100, 1,000 and 10,000 meshes interleaved (`receipts/three-scaling-1130.json`, 6 pages, checksums equal), a frame's time fits `a × meshes + b × draws + c`:

| Build | 100 | 1,000 | 10,000 | a (per mesh) | b (per draw) | c (per frame) |
|---|---|---|---|---|---|---|
| three.js, JavaScript | 0.115 ms | 0.950 ms | 5.057 ms | 0.42 µs | 0.51 µs | 0.02 ms |
| three.js, default | 1.360 ms | 10.472 ms | 29.770 ms | 1.48 µs | 8.64 µs | 0.35 ms |
| three.js, defined fields and the absent-chain cache | 1.200 ms | 9.525 ms | 27.120 ms | 1.35 µs | 7.90 µs | 0.28 ms |

The work per mesh (animation, world matrices, culling) is 3.2× JavaScript's, the work per drawn mesh (the render path) 15.5×, and what each frame does once is small in both. At 1,000 meshes the draws are 83% of the compiled frame.
