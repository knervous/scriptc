# Results

The same table program on four UI frameworks: React 19.2.8 (published, from npm), SolidJS 1.9.20, Svelte 5.59.2 and LUI (`packages/lui`). Each runs as JavaScript and compiled to WasmGC with this repository's compiler, in headless Chromium, on the React benchmark's page and method (`../react-dom/README.md`). Every lane of every framework renders the same table: the cross-lane fingerprint matched in every run here, and no sample failed its check.

Figures are medians from `receipts/round-1129.json` (Solid, Svelte, LUI and React's TypeScript port on the stream, all in one run), with React's JavaScript and published lanes from `receipts/round-1129-react.json` and React compiled into the module from `receipts/round-1129-react-compiled.json`: 3 fresh pages per operation and lane, each with 5 untimed and 10 timed samples (create10k a third of that). A JavaScript lane shows its median script time. A WasmGC lane shows its ratio to its own framework's JavaScript lane in the same run, so lower is better and 1.00 is parity. Run-to-run spread is about ±10% on the 1–25 ms operations, and more on the sub-millisecond ones (select, swap, remove, update10th) and on cycle. The previous round's figures are in this file's history and in `receipts/final.json`, `final-lui.json`, `react-lanes-ab.json` and `react-published.json`; "This round" below compares the two.

Machine: a 4-core Intel Xeon at 2.30 GHz with 15 GB of memory, Linux, Chromium 158.0.8127.36 (Playwright's headless build), Node 22.23.5 for the builds and the runner.

## Script time

A JavaScript lane's median, and each WasmGC lane's ratio to its framework's JavaScript lane (`tables.mjs round-1129`, `round-1129-react` and `round-1129-react-compiled`; each ratio is to the JavaScript lane of its own run, and the react js column is `round-1129-react`'s).

<table>
<thead><tr><th>Operation</th><th>react js</th><th>react published</th><th>react compiled</th><th>react port stream</th><th>solid js</th><th>solid published</th><th>solid port</th><th>solid stream</th><th>svelte js</th><th>svelte published</th><th>svelte stream</th><th>lui js</th><th>lui port</th><th>lui stream</th></tr></thead>
<tbody>
<tr><td>create1k</td><td>8.31 ms</td><td>1.54</td><td>7.34</td><td>2.26</td><td>3.93 ms</td><td>1.79</td><td>1.70</td><td>1.92</td><td>5.20 ms</td><td>2.23</td><td>3.02</td><td>8.57 ms</td><td>1.55</td><td>1.61</td></tr>
<tr><td>replace1k</td><td>16.9 ms</td><td>1.15</td><td>3.21</td><td>1.30</td><td>7.96 ms</td><td>1.60</td><td>1.81</td><td>1.63</td><td>9.27 ms</td><td>2.25</td><td>2.85</td><td>14.3 ms</td><td>1.25</td><td>1.88</td></tr>
<tr><td>update10th</td><td>1.74 ms</td><td>1.85</td><td>3.73</td><td>2.07</td><td>0.465 ms</td><td>1.96</td><td>1.18</td><td>1.00</td><td>0.648 ms</td><td>2.45</td><td>2.56</td><td>1.15 ms</td><td>1.40</td><td>1.25</td></tr>
<tr><td>select</td><td>0.755 ms</td><td>2.54</td><td>5.20</td><td>2.56</td><td>0.203 ms</td><td>3.04</td><td>0.95</td><td>0.80</td><td>0.835 ms</td><td>5.18</td><td>7.27</td><td>0.453 ms</td><td>1.30</td><td>1.39</td></tr>
<tr><td>swap</td><td>7.46 ms</td><td>1.13</td><td>4.28</td><td>1.07</td><td>0.450 ms</td><td>2.59</td><td>3.87</td><td>1.19</td><td>0.610 ms</td><td>2.35</td><td>2.45</td><td>5.40 ms</td><td>1.03</td><td>1.01</td></tr>
<tr><td>remove</td><td>1.10 ms</td><td>1.98</td><td>5.18</td><td>2.81</td><td>0.415 ms</td><td>2.08</td><td>4.14</td><td>1.00</td><td>0.655 ms</td><td>1.80</td><td>1.71</td><td>0.460 ms</td><td>1.45</td><td>1.51</td></tr>
<tr><td>create10k</td><td>177.6 ms</td><td>1.88</td><td>15.10</td><td>2.74</td><td>40.4 ms</td><td>1.86</td><td>1.91</td><td>2.39</td><td>64.4 ms</td><td>1.93</td><td>2.81</td><td>86.6 ms</td><td>2.18</td><td>2.14</td></tr>
<tr><td>append1k</td><td>8.88 ms</td><td>1.55</td><td>5.39</td><td>1.98</td><td>3.83 ms</td><td>1.79</td><td>1.92</td><td>1.78</td><td>4.61 ms</td><td>2.54</td><td>3.40</td><td>8.21 ms</td><td>1.64</td><td>2.24</td></tr>
<tr><td>clear</td><td>6.25 ms</td><td>1.07</td><td>1.39</td><td>1.36</td><td>3.34 ms</td><td>1.25</td><td>1.07</td><td>1.08</td><td>3.86 ms</td><td>1.69</td><td>2.40</td><td>4.59 ms</td><td>1.07</td><td>1.60</td></tr>
<tr><td>cycle</td><td>0.103 ms</td><td>1.02</td><td>9.73</td><td>3.62</td><td>0.007 ms</td><td>2.29</td><td>1.57</td><td>2.86</td><td>0.033 ms</td><td>9.95</td><td>9.68</td><td>0.010 ms</td><td>3.00</td><td>3.10</td></tr>
</tbody>
</table>

In milliseconds, the fastest WasmGC lane on create1k is Solid's typed port (6.7 ms), against published React at 12.8 ms (compiled into the module: 59.9 ms; its TypeScript port on the stream: 18.0 ms). The fastest JavaScript lane is Solid's (3.9 ms).

## The lanes

- **react published:** the app built against published React (react and react-dom 19.2.8 from npm, unmodified) as a user would build it: `scriptw build --browser --release`'s options (`../react-dom/build-wasm.mjs --published`). React stays npm JavaScript: the page loads it and hands it to the loader (`modules`), so React and React DOM run as the page's JavaScript, and the compiled app's components call into them across the boundary. This is the out-of-the-box lane, and React's headline here.
- **js:** the framework's own JavaScript build: esbuild, minified, production conditions. Solid's JSX goes through babel-preset-solid, Svelte's components through the Svelte compiler, and React and LUI are plain TypeScript.
- **published** (Solid, Svelte): the JavaScript lane's own bundle, unminified, compiled to WasmGC as it is (`browser: true`, native dyn, native any). Every value in it is untyped, and its DOM calls are per-call host calls.
- **port** (Solid, LUI): typed TypeScript, compiled, with per-call DOM.
  - Solid's is a typed port of the part of its runtime this program reaches (`solid/port`, `solid/PATCHES.md`).
  - LUI is TypeScript already, so its port lane is the package compiled as it is.
- **stream** (all four): the framework's DOM on the DOM stream (`packages/dom-stream`). DOM changes are written as commands into module memory and replayed by the page once per flush, structure is read from a compiled-side mirror, and events cross once each.
  - React (secondary, "react port stream"): its TypeScript port (`packages/react-ts`, repository only) with its DOM host config on the stream (`packages/react-ts/PATCHES.md`). In milliseconds it is 1.1–1.5 times slower than published React on every operation (3.0 on cycle): typing React's reconciler does not make up for running it compiled, where published React runs it as the page's JavaScript.
  - Solid: the port with `solid/port/dom-stream.ts`.
  - Svelte: its published runtime, with the components compiled for a custom renderer over the stream (`svelte/stream/renderer.ts`).
  - LUI: its `#dom` module set to `dom-stream.ts`.

React's per-call lane is not re-run here. Its port now builds only for the stream, and the per-call figures in `../react-dom/RESULTS.md` (create1k 5.38, for example) come from an earlier session on the same machine type.

## Host calls per operation

Host imports called per operation, from one counted page per lane (`receipts/round-1129-counts.json`, and `receipts/round-1129-react-compiled-counts.json` for React compiled into the module; `run.mjs --count`). LUI's port lane makes 116,011 calls per create1k: the build here reads its globals per call, not the 90,011-call build under "Tried and dropped".

<table>
<thead><tr><th>Operation</th><th>react.published</th><th>react.compiled</th><th>solid.published</th><th>solid.port</th><th>svelte.published</th><th>lui.port</th><th>react.stream</th><th>solid.stream</th><th>svelte.stream</th><th>lui.stream</th></tr></thead>
<tbody>
<tr><td>create1k</td><td>31,128</td><td>85,190</td><td>18,131</td><td>32,068</td><td>70,123</td><td>116,011</td><td>14,177</td><td>1,004</td><td>54,018</td><td>1,014</td></tr>
<tr><td>replace1k</td><td>31,128</td><td>94,193</td><td>24,133</td><td>50,077</td><td>72,123</td><td>117,011</td><td>14,184</td><td>1,006</td><td>56,020</td><td>1,016</td></tr>
<tr><td>update10th</td><td>8,628</td><td>6,290</td><td>422</td><td>360</td><td>2,322</td><td>110</td><td>1,975</td><td>4</td><td>3,116</td><td>10</td></tr>
<tr><td>select</td><td>6,153</td><td>3,215</td><td>118</td><td>56</td><td>18,117</td><td>15</td><td>1,185</td><td>4</td><td>28,016</td><td>10</td></tr>
<tr><td>swap</td><td>6,128</td><td>4,188</td><td>3,137</td><td>11,087</td><td>130</td><td>2,007</td><td>1,176</td><td>4</td><td>17</td><td>10</td></tr>
<tr><td>remove</td><td>6,122</td><td>3,197</td><td>3,121</td><td>11,032</td><td>117</td><td>12</td><td>1,183</td><td>4</td><td>19</td><td>10</td></tr>
<tr><td>create10k</td><td>310,128</td><td>860,190</td><td>189,107</td><td>329,044</td><td>700,123</td><td>1,160,011</td><td>150,213</td><td>10,016</td><td>540,028</td><td>10,060</td></tr>
<tr><td>append1k</td><td>37,128</td><td>88,190</td><td>21,133</td><td>43,728</td><td>70,123</td><td>116,011</td><td>15,177</td><td>1,004</td><td>54,018</td><td>1,014</td></tr>
<tr><td>clear</td><td>128</td><td>9,192</td><td>131</td><td>67</td><td>126</td><td>1,010</td><td>180</td><td>4</td><td>2,016</td><td>10</td></tr>
<tr><td>cycle</td><td>200</td><td>2,272</td><td>150</td><td>160</td><td>755</td><td>242</td><td>361</td><td>175</td><td>755</td><td>167</td></tr>
</tbody>
</table>

- **The stream lanes cross the boundary almost only to flush.** Solid's and LUI's remaining thousand per create1k are `num.toString`: a row id becomes text through the page. Formatting integers in compiled code would remove them.
- **React's** stream lane (the port) makes 13,000 `js.eq` comparisons of page symbols (`$$typeof`), as in `../react-dom/RESULTS.md`; its other calls fell by about 1,000 per operation since the previous round (2,187 to 1,185 per select).
- **Published React** makes 31,128 host calls per create1k, about 31 per row, and 6,100–8,600 per row operation: every element the compiled components create is a call into the page's React. That was 90,307 before object and array literals written as arguments of a page call were built as page objects in one host call (`js.objLit.N`, `js.arrLit.N`) rather than as compiled objects behind facades: `createElement`'s props and children, whose key listings (`js.arrLit.0`, `js.push`) and prototype reads (`js.protoOf`) crossed back for every element. What remains is mostly `js.objLit` (the props) and the calls themselves.
- **React compiled into the module** makes 85,190 per create1k, half the previous round's 176,547 (`receipts/react-compiled-counts.json`). React DOM's DOM work is still per-call host calls, but the compiled values it stores on page nodes (`__reactProps$…`, `__reactFiber$…`) and reads back no longer cross as facades: `js.classify`, `js.unwrapAny` and `js.dynFacade` fell from 86,000 together to about 1,000. What remains is the DOM calls, 16,022 `js.setFacade` writes of those values and 13,031 `js.eq` comparisons.
- **Svelte's** are its untyped runtime: symbol tests, facade reads and property keys, the same in both lanes.

## Where the time goes

create1k, split by CPU profile (`../react-dom/profile.mjs`, 8 samples each), from the previous round and not re-run for this one (compiled React's new profile is under "Compile input"): compiled code; the boundary (the host's JavaScript, and on the stream the page's replay); the DOM natives that JavaScript calls; the page's own script (all of a JavaScript lane); and the garbage collector. Sampling adds overhead, so these are shares, not timings.

<table>
<thead><tr><th>Lane</th><th>Script</th><th>Compiled</th><th>Boundary</th><th>DOM natives</th><th>Page</th><th>GC</th></tr></thead>
<tbody>
<tr><td>react js</td><td>9.4 ms</td><td></td><td></td><td></td><td>84%</td><td>16%</td></tr>
<tr><td>react published</td><td>16.6 ms</td><td>10%</td><td>12%</td><td>2%</td><td>70%</td><td>6%</td></tr>
<tr><td>react port stream</td><td>21.2 ms</td><td>67%</td><td>14%</td><td>16%</td><td>2%</td><td>1%</td></tr>
<tr><td>solid js</td><td>4.3 ms</td><td></td><td></td><td></td><td>99%</td><td>1%</td></tr>
<tr><td>solid published</td><td>8.2 ms</td><td>39%</td><td>26%</td><td>25%</td><td>3%</td><td>6%</td></tr>
<tr><td>solid port</td><td>7.3 ms</td><td>40%</td><td>27%</td><td>25%</td><td>4%</td><td>4%</td></tr>
<tr><td>solid stream</td><td>10.0 ms</td><td>27%</td><td>20%</td><td>25%</td><td>3%</td><td>24%</td></tr>
<tr><td>svelte js</td><td>5.2 ms</td><td></td><td></td><td></td><td>91%</td><td>9%</td></tr>
<tr><td>svelte published</td><td>15.0 ms</td><td>56%</td><td>18%</td><td>18%</td><td>2%</td><td>6%</td></tr>
<tr><td>svelte stream</td><td>20.2 ms</td><td>62%</td><td>25%</td><td>10%</td><td>1%</td><td>2%</td></tr>
<tr><td>lui js</td><td>9.5 ms</td><td></td><td></td><td></td><td>96%</td><td>4%</td></tr>
<tr><td>lui port</td><td>14.2 ms</td><td>38%</td><td>23%</td><td>28%</td><td>2%</td><td>8%</td></tr>
<tr><td>lui stream</td><td>15.1 ms</td><td>46%</td><td>23%</td><td>25%</td><td>2%</td><td>3%</td></tr>
</tbody>
</table>

- **Published React:** the page's React is now most of the profile (70%), and the boundary 12%. Before page-object literal arguments (the same build without them, profiled in the same session) create1k took 41.1 ms with the boundary at 26% and the page's React at 55%, much of it React reading compiled props through facades; select went from 6.6 to 1.9 ms and update10th from 13.3 to 3.3 ms.
- **The DOM work itself** is a floor every lane shares: about 2–4 ms of create1k, the same DOM natives a JavaScript lane calls. On the stream lanes it is replayed by the page.
- **Solid:**
  - Its per-call lanes spend a quarter of their time in host JavaScript: one host call per DOM read or write (19,130 or more per create1k).
  - The stream moves that cost into the page's replay, about 2 ms, and keeps structure reads in compiled code.
  - What it adds is garbage: a quarter of the stream lane's profile is GC. That is the mirror nodes, ten per row, and the clone and text command buffers. Compiled Solid itself is the smallest compiled share of any framework.
- **Svelte** is compiled code first in both lanes. Its untyped runtime spends the time in dynamic dispatch, and on the stream the renderer adds a typed call per DOM operation on top of it.
- **LUI**'s compiled share is its virtual-DOM diff, which its JavaScript lane also runs (and which takes most of that lane's 9.5 ms). On the stream, the replay replaces the per-call boundary, so the two lanes are close.
- **Published React** spends 55% in the page's script: React itself, whose `createElement` reads each compiled props object through a facade (22% alone), and the DOM it builds. The boundary takes another 25%, and the compiled components 15%.
- **React's port**'s compiled share (two thirds) is its reconciler and fibers, as `../react-dom/RESULTS.md` found.

## The bridge

Both template frameworks build DOM by cloning templates and walking `firstChild` and `nextSibling`. The DOM stream gained what they need, generically: nothing in it names a framework. One schema (`packages/dom-stream/dom.schema.json`) generates both sides.

- **Templates.** `host:dom template(id, html)` parses a template's HTML once, on the page, and answers its shape: each node's type, child count, names and text, in document order. One `cloneTemplate(id, handles)` command clones it and gives every node of the clone its handle. The compiled side makes the clone's nodes from the shape, already linked, so walking the clone reads fields and makes no call. A template with several top-level nodes clones as a fragment, and inserting a fragment moves its children on both sides.
- **The generator** gained a `handles` argument: a count and that many handles, last only.
- **Delegated events.** `delegate(root, type)` puts one page listener on `root`. Each event reaches the compiled side once, with the nearest node of the table at or above its target, and per-node handlers live in a slot of the compiled node (`setHandler`, `bubble`). Solid delegates at the document as it does in JavaScript. Svelte's custom-renderer path would put a listener on every element, so its renderer delegates instead.
- **`createFragment`**, for custom renderers.
- **Release** drops a node's renderer state with its handle.

The owner's boundary style holds throughout:

- Per-item traffic crosses in batches: one flush per update.
- Hot reads (structure, text the compiled side wrote) are answered in place.
- Only numbers, strings and handles cross, plus the event itself, once.

What each framework is told about flushing:

- **Solid** writes the DOM synchronously, inside an update or an event handler. The stream flushes at the end of the outermost update, unless a delegated event is being dispatched, and at the end of each delegated dispatch.
- **Svelte** writes the DOM when it flushes its batch, in a microtask after a change. Each delegated event queues one microtask that runs Svelte's `flushSync` and then flushes the stream, and the entry does the same after its own changes.
- **LUI** changes the DOM only inside a commit. The stream flushes when the outermost commit ends, before `onMount` hooks and after-commit steps run, and again after them if they ran.
- **React** flushes in `resetAfterCommit`, as `../react-dom/RESULTS.md` describes.

In every case no page code can run between a DOM change and its flush, so the page is exact whenever it can be observed.

Releasing nodes follows what each framework does with a removed node:

- Solid's DOM code and LUI never insert a removed node again, so it is released when it is removed.
- Svelte inserts some removed nodes again at once (an each block's anchor after a clear), so a removed node is released at the next flush point if it is still detached then.

## Compile input

- **Solid.** The published ESM compiles as it is, and at 1.7–2.0 on the creation operations it is already close to the typed port. The typed port is still warranted. Its select, update10th and clear run at JavaScript's speed per call, where the untyped runtime pays dynamic dispatch on every signal and computation. It is also what the stream lane needs, because the DOM layer has to work on typed nodes. The port is about 1,000 lines: the tree-shaken runtime, with typed `Owner`, `Computation` and `Signal` classes. Its per-call swap and remove lose to the published runtime, because `insert` takes untyped values and its tests on page nodes are host calls. That cost is gone on the stream.
- **Svelte.** The published runtime compiles and runs. It needed one compiler fix to render (the no-op default below) and one to lose its teardown pathology (`index_of.call`). A typed port of its hot core would be far larger than Solid's: its reactivity, batching and keyed-each modules are about 6,350 lines, with async and fork machinery threaded through them. Compiling its JSDoc-typed source unbundled was tried instead (below) and set aside. So Svelte runs untyped in both WasmGC lanes, and that is most of its gap.
- **LUI** needs no port: it was written for this compiler, with closed records, one element type and views as function calls. Its DOM had to move behind one module so that the stream could replace it.
- **React** is published React, unmodified. Built with the package's defaults, it stays npm JavaScript on the page (above). It also compiles into the module now ("react compiled": `--compile-packages react,react-dom,scheduler` with `define: { "process.env.NODE_ENV": '"production"' }`, the compiler's npm-static mode; `../react-dom/build-wasm.mjs --published --exploratory`). React's entry picks its build at load time (`if (process.env.NODE_ENV === "production") module.exports = require("./cjs/react.production.js")`); with the define, npm-static keeps that branch's live arm, the way a bundler folds it, and follows `module.exports = require(...)` to the production file. The checker types the app's calls from `@types/react`, projected onto React's exported functions, and React's own code compiles from its JavaScript (the declarations do not hide it). A release build still refuses four constructs in React's production files (string `replace` with a regular expression or a callback, an Error captured into a WeakMap, and `number.toString` as a value, in `React.Children`'s key escaping, error capture and hydration's selector escaping), so the lane is an exploratory build, where those are fences that throw only if reached. The table app reaches none. `../react-dom/README.md` has the exact build command. It is 1.4–15 times React's JavaScript, slower than leaving React on the page: React's code compiles untyped, so every fiber field read and write is dynamic dispatch, and React DOM's DOM work crosses the boundary per call. Its create1k profile (`../react-dom/profile.mjs`, a build with function names) is 61 ms with compiled code at 79% and the boundary at 10%: `%dyn.class.property`, the dynamic property read on class instances (React's fibers), takes 26% alone, and React's `getHostSibling` 15%. On create10k those two take 50% and 35%, and the lane is 15 times JavaScript: `getHostSibling` walks siblings for each placed fiber, and each step is a dynamic read. That also settles a stream lane through published `react-reconciler` and a custom host config, which its entry no longer blocks: it would compile the same untyped reconciler, so it cannot approach the page lane even with a free boundary, and it was not built.

Compiler bugs found and fixed on the way, each in its own commit with a browser fixture that matches Node in the engine, native, native-any and production lanes, dev and release:

- `Array.prototype.pop` on a typed array from untyped code was refused (Solid's `cleanNode`).
- A callback passed for a JavaScript parameter defaulted to a no-op (`title = noop`) adopted the inferred `() => void` and dropped its value. Svelte's snippets rendered empty text.
- An `if` condition's short-circuited operand fenced the whole statement: `if (DEV && ... && adjustments.has(error))` threw although DEV is false.
- An optional generic parameter instantiated as `unknown` was refused (Svelte's `pop()`).
- A JSDoc cast to a type parameter instantiated as `void` was refused (`flushSync()`).
- A later declaration of a module `var` statement that reads an earlier one (`var EventInterface = {...}, SyntheticEvent = createSyntheticEvent(EventInterface)`, as React DOM declares its synthetic event interfaces) counted as a read before the earlier declaration's initializer ran, which gave the var an undefined arm; `Interface.hasOwnProperty` on that union was a fence, and React compiled into the module threw at its first event. Each declaration of a variable statement is now taken in order (`npm-assign-hasown`). The same call on a var genuinely read before its initializer is still a fence (`npm-early-hasown`, a known defect).
- A captured `Array.prototype` method called with `.call` went to the page's function over a facade of the compiled array (`index_of.call(list, x)`). It now runs natively on a compiled array: Svelte's clear fell from 6,157 host calls to 156, and from 13.4 to 1.9 times JavaScript.

## Tried and dropped

- **Svelte from its JSDoc-typed source** (`build-wasm.mjs svelte jsdoc`). Compiling Svelte's published `src/` unbundled, with `checkJs`, gives the compiler its JSDoc types. It took four compiler fixes (listed above) and two staging patches (`svelte/PATCHES.md`) to build and mount. It left 32 deferred fences, among them `proxy.js`'s generic arrow inside a function (the `$state` proxy). The cycle step still fails, and create1k never finishes. Set aside; the published bundle runs untyped instead.
- **Solid's typed port with per-call DOM.** Against the published runtime in the same receipt, the port wins where reactivity dominates: select 1.02 against 4.25, update10th 1.03 against 1.99, clear 0.97 against 1.16. It loses where `insert` reconciles node arrays: swap 3.96 against 2.09, remove 4.59 against 2.17. Its values there are untyped, so every test on a page node is a host call (11,088 host calls per swap against 3,137). Both lanes are kept: the port's real use is the stream, where swap is 0.97 and remove 1.02.
- **Solid's delegated handlers in a page `WeakMap`** rather than on the node. Four host calls per handler against one: create1k fell from 46,087 to 32,069 host calls with handlers on the node as `$$click`, as Solid keeps them.
- **Releasing a node when Svelte removes it.** Its each block removes its anchor on a clear and inserts it again at once, so the released handle was gone ("no node 47"). A removed node is released at the next flush point if it is still detached.
- **Letting the page make Solid's text nodes** (`textContent = text`). The compiled side never saw them, so update10th's in-place write found no child. The stream module makes the text node itself.
- **Svelte's custom renderer as published.** Without the template patch, `from_tree` builds every node of every clone through the renderer, one command or more per node. Without delegation, every row gets its own listeners. Both are replaced (`svelte/PATCHES.md`); the stream lane is still 2.3–12× JavaScript, because the runtime that drives the renderer is untyped and every renderer call crosses from untyped into typed code.
- **LUI's page DOM reading its globals each time.** Reading `document`, `SVGElement` and `HTMLElement` once instead took LUI's per-call create1k from 116,011 to 90,011 host calls. In the same session: create1k 1.71 → 1.49, append1k 1.84 → 1.55, create10k 2.17 → 1.81. Kept.

## Which framework fits WasmGC best

**Solid**, for this compiler as it stands. Its runtime is small enough to port (about 1,000 lines), its work is fine-grained (an update touches the nodes it changes and nothing else), and its compiler writes the DOM as templates plus a few writes, which is exactly what the stream batches. On the stream it is at or under JavaScript's time on select (0.80), update10th (1.00) and remove (1.00), within 10% on clear (1.08), at 1.19 on swap, and creation is 1.6–1.9 (2.4 for create10k). It makes about 1,000 host calls per create1k, nearly all `num.toString` for the row ids, against React's 14,177 and Svelte's 54,018. What separates it from parity on creation is compiled code: the per-row closures, computations and mirror nodes the compiler allocates and runs more slowly than V8's JIT does in JavaScript.

**LUI** is the closest second, and the cheapest to keep: it is TypeScript already, and nothing had to be ported or patched beyond moving its DOM behind one module. Its typed lanes' creation ratios are among the best of the four (create1k 1.55 per call and 1.61 on the stream, create10k 2.1–2.2), and its row operations are 1.0–1.5 (clear on the stream 1.60). Its JavaScript lane is a virtual-DOM diff, though, about twice Solid's time in JavaScript, so in absolute terms Solid on WasmGC is faster than LUI on WasmGC.

**React**, as published, runs out of the box: React and React DOM run as the page's JavaScript and only the app's components are compiled. That costs 1.0–2.5 times React's own JavaScript (create1k 1.54, replace1k 1.15, swap 1.13, clear 1.07, select 2.54), almost all of it the boundary: about 31 host calls per row. Compiling React into the module works too, but is slower (1.4–15), because React's internals compile untyped. Its TypeScript port on the stream, which compiles React's reconciler typed, is 1.1–2.8 (3.6 on cycle). Its virtual DOM makes it the slowest of the four in milliseconds.

**Svelte 5** compiles from its published runtime, but stays untyped: its runtime is too large to port in a session, and its JSDoc-typed source does not compile yet. Untyped, every signal read, effect and DOM write is dynamic dispatch, and on the stream every renderer call crosses into typed code. It is the worst fit here (1.7–10 times JavaScript). The likely fix is compiler work on its JSDoc-typed source, which would type the runtime without a port.

## This round

This round re-measured every lane on a compiler that has since gained int32 loop copies, threads, the host-spread fix, unboxed arithmetic trees, class read fronts, integer-key caches and GPU method imports. The machine is the same type as the previous round's, but its JavaScript lanes ran slower in this session: their medians are 0–13% above the previous round's on the 1–25 ms operations and 20–50% above on the sub-millisecond ones (select, swap, remove, update10th), so those ratios are lower partly because their denominators are larger.

- **Spread check.** A cell is marked as moved when the 90% bootstrap intervals of its ratio (2,000 resamples of the lane's and its JavaScript lane's 30 samples) do not overlap between the rounds. Faster by that test: Svelte's select in both lanes (5.23 to 4.32 ms published, 7.26 to 6.07 ms stream), Svelte stream's create1k (17.2 to 15.7 ms) and append1k, and, as ratios only, Svelte's remove and published React's update10th. Slower: Solid's replace1k in both per-call lanes (1.40 to 1.60, 1.50 to 1.81), the React port's clear on the stream (1.00 to 1.36), and compiled React's create1k (6.08 to 7.34).
- **Drift check.** Each slower cell was run again with the previous round's compiler and this one built side by side, alternating in one session, twice each (`receipts/round-1129-ab-*.json`, `round-1129-compiled-ab-*.json`). The previous compiler measured as slow or slower: Solid's replace1k 1.60 and 1.69 against 1.51 and 1.51 (port 1.96 and 1.82 against 1.74 and 1.70), the React port's clear 1.25 and 1.32 against 1.20 and 1.16, compiled React's create1k 6.46 and 6.68 against 6.25 and 6.76, and its create10k about 3.0 s both ways. These are the previous round's figures sitting low in their spread, not changes in the compiler; short CPU profiles of the old and new builds split the same way.
- **Host calls** went down or stayed the same in every lane: Solid's published select 1,119 to 118, the React port's row operations about 1,000 fewer each, LUI's update10th 210 to 110 per call and 110 to 10 on the stream, Svelte about 6,000 fewer per create1k, and compiled React 176,547 to 85,190 per create1k. Published React is unchanged at 31,128.
- **React compiled into the module** did not run on this compiler at first: the var-statement fix under "Compile input" is what makes it run again.

Module sizes, in bytes: this round's release builds, and the same lanes built with the previous round's compiler (for compiled React, the last compiler it ran on).

<table>
<thead><tr><th>Lane</th><th>Previous</th><th>This round</th></tr></thead>
<tbody>
<tr><td>react published</td><td>79,261</td><td>80,641</td></tr>
<tr><td>react compiled</td><td>1,270,917</td><td>1,303,912</td></tr>
<tr><td>react port stream</td><td>1,557,083</td><td>1,565,538</td></tr>
<tr><td>solid published</td><td>241,287</td><td>245,838</td></tr>
<tr><td>solid port</td><td>154,015</td><td>159,606</td></tr>
<tr><td>solid stream</td><td>215,413</td><td>221,114</td></tr>
<tr><td>svelte published</td><td>630,251</td><td>622,737</td></tr>
<tr><td>svelte stream</td><td>892,478</td><td>885,468</td></tr>
<tr><td>lui port</td><td>419,635</td><td>423,122</td></tr>
<tr><td>lui stream</td><td>549,490</td><td>553,781</td></tr>
</tbody>
</table>

## Solid on the stream, 1130

The Solid stream lane, worked on toward parity (receipts `solid-1130-*.json`; cloud runs move about ±0.15 between runs, so these are directions, with quiet-machine confirmation to follow). Ratios are to Solid's JavaScript lane in the same run, this morning's base (`solid-1130-base`) and the head (`solid-1130-head`, and the interleaved `w*-ab` rounds).

<table>
<thead><tr><th>Operation</th><th>base</th><th>head</th></tr></thead>
<tbody>
<tr><td>create1k</td><td>2.08</td><td>1.2–1.37</td></tr>
<tr><td>replace1k</td><td>1.48</td><td>1.23</td></tr>
<tr><td>update10th</td><td>1.23</td><td>0.98</td></tr>
<tr><td>select</td><td>0.79</td><td>0.82</td></tr>
<tr><td>swap</td><td>1.12</td><td>1.1–1.17</td></tr>
<tr><td>remove</td><td>1.23</td><td>1.1–1.37</td></tr>
<tr><td>create10k</td><td>2.27</td><td>1.35</td></tr>
<tr><td>append1k</td><td>2.03</td><td>1.37</td></tr>
<tr><td>clear</td><td>0.98</td><td>1.1–1.2</td></tr>
<tr><td>cycle</td><td>4.00</td><td>2.4–2.7</td></tr>
</tbody>
</table>

What moved it:

- **Integer strings in the module** (`inModuleIntStrings`): host calls per create1k from 1,004 to 4, with no measurable time change.
- **Lazy template clones on the page** (`packages/dom-stream`): `cloneTemplate` enters only the clone's root, and a node below it is found by its template path when a command first names it. Text is one `setTextChild` command (`textContent` on the page) where it was a created text node and an append. The stream lane's GC share on create1k fell from 20% to 2%: most of the GC was the page's, from handle expandos on DOM wrappers and the separate text nodes. A released node's expando is cleared rather than deleted, since a delete turns the wrapper into a dictionary.
- **The typed port keeps its function values typed** (`solid/PATCHES.md`): effects, delegated handlers and reactive inserts, so the compiler makes no arity adapters or dynamic checks per row. createSelector keeps a key's observers in an array, and closures are made away from insert's hot path. Allocations per row went from 83 to 62.
- **Released subtrees are freed in one command per 256 nodes** (`freeNodes`).
- **A leak fixed:** the port's `setTextContent` released only the first child of a cleared parent (the parent's own `textContent` write unlinked the rest before the release loop), so a clear left 999 of 1,000 rows in both node tables. Releasing them all is what clear now pays for (`tests/harness/solid-stream-release.test.ts` pins it).

Tried and dropped: a slimmer mirror node (names in a per-kind object, rare fields behind getters), neutral to worse; and lazy `setTextChild` text nodes on the page, which moved the work into update10th.

Where create1k goes now: the DOM natives are at parity with the JavaScript lane, compiled code is about the JavaScript lane's script time plus the mirror's upkeep (about 13%), the page's replay is about 20–25%, and GC 3–17% depending on how many rows are live. The per-row allocations left are the mirror nodes (10), the row's closures (8: the compiler gives each closure its own environment), Solid's source and observer arrays (8) and string boxes (2).

**For's items read as nodes.** The typed port's `For` has children typed to answer a node, and `insert` reads `For`'s array without Solid's per-item normalization: the types prove the items are nodes, so the port skips work the JavaScript lane still does. That is a compile-time advantage, not a change of algorithm. It matters most where each per-item test is a host call: on the per-call port lane a swap made 9,087 host calls (about 9 per row, on every update) and now makes 6,086. The rest of those are `reconcileArrays` comparing and keying page nodes. On the stream lane, swap moved from 1.03–1.17 to 0.97–1.01 and remove from 1.17–1.34 to 1.08–1.14 over three interleaved rounds (`solid-1130-for-ab*`). `tests/harness/solid-for-order.test.ts` checks the keyed order through swap, a remove from the middle, an append, and clear then refill, on both lanes.

**On the merge with the integration branch** (`solid-1130-merged`, one run, 3 pages), stream lane: create1k 1.19, replace1k 1.43, update10th 0.93, select 1.00, swap 1.01, remove 1.14, create10k 1.20, append1k 1.49, clear 1.21, cycle 2.13. The per-call port lane: 1.52, 1.75, 1.12, 0.98, 4.19, 5.25, 1.53, 2.06, 1.00, 1.33. The published lane: 1.72, 1.68, 2.07, 3.87, 2.21, 2.12, 1.67, 1.97, 1.22, 3.33.

The port lane's swap still makes 6,086 host calls (`solid-1130-merged-counts`), almost all of them from `reconcileArrays` working on page nodes behind `unknown`: `js.get` 2,016, `js.classify` 1,024, `js.eq` 1,014 (its `===` between rows), `js.isCallableMember` 1,000 and `js.callMethod.1` 1,000 (the `Map` keyed by row nodes), and 32 others.

**Page values behind `unknown`** pay a host call for every classification, which is why the published lane stays at 2.3–2.5 on swap and remove. Of its 3,124 host calls per swap (`solid-1130-base-counts`), 3,012 are such classifications of row nodes: `js.eq` 1,012, `js.typeof` 1,000 and `nodeType` reads 1,000.

**Cycle** (five mount, update and unmount cycles of a small tree): one `host:dom adoptDescribed` call now enters a page node and answers its names and owner, where adoption took about eight calls. A cycle makes 23 host calls. About 8 are the stream's flushes (two per update: render, the signal write, the dispose, the next adoption). The other 15 are the app's own page DOM, per call: `document` twice, `createElement`, `body`, `appendChild`, `textContent` three times with a `js.toStr` each for the comparison with a literal, `remove()` as a member test and a call, plus `adoptDescribed` twice. The JavaScript lane takes about 1.6 µs per cycle, and the stream lane about 4. Parity would need the app's own page DOM to go through the stream, and fewer flushes per update.

## The object model's shapes and the iteration check (A/B)

The compiled object model's shapes now carry accessors and attributes, and the array iteration check is remembered per page epoch (`../3d/RESULTS.md`, where they and a third change take Babylon Lite compiled in from 3.05 to 1.71 times JavaScript at 10,000 meshes). Here the first two were checked for regressions (before the third, the union-box change), each build against the same build from the compiler before them, in one session:

- **React compiled into the module** (`receipts/react-compiled-object-model.json`, 2 pages per operation): no change beyond the run-to-run spread. React's code reaches its fibers' fields through dynamic dispatch on class-less objects without accessors, and its time is that dispatch and the per-call DOM, which these changes do not touch.

<table>
<thead><tr><th>Operation</th><th>react js</th><th>before</th><th>after</th></tr></thead>
<tbody>
<tr><td>create1k</td><td>8.96 ms</td><td>5.91</td><td>5.94</td></tr>
<tr><td>replace1k</td><td>17.1 ms</td><td>3.44</td><td>3.74</td></tr>
<tr><td>update10th</td><td>1.68 ms</td><td>3.85</td><td>3.66</td></tr>
<tr><td>select</td><td>0.877 ms</td><td>5.23</td><td>5.23</td></tr>
<tr><td>swap</td><td>8.23 ms</td><td>4.12</td><td>4.04</td></tr>
<tr><td>remove</td><td>0.897 ms</td><td>4.99</td><td>4.87</td></tr>
<tr><td>create10k</td><td>183 ms</td><td>15.50</td><td>15.52</td></tr>
<tr><td>append1k</td><td>9.06 ms</td><td>6.42</td><td>6.22</td></tr>
<tr><td>clear</td><td>7.01 ms</td><td>1.41</td><td>1.47</td></tr>
<tr><td>cycle</td><td>0.095 ms</td><td>8.76</td><td>7.66</td></tr>
</tbody>
</table>

- **Solid and Svelte, published** (`receipts/object-model-quick.json`, 1 page per operation, then select, remove, clear and create1k again at 3 pages): no regression. At 3 pages the ratios before and after were solid 3.31 and 2.81 (select), 2.10 and 2.05 (remove), 1.24 and 1.18 (clear), 1.78 and 1.71 (create1k); svelte 8.81 and 7.32, 2.35 and 2.22, 2.00 and 2.09, 2.76 and 2.68.

## LUI tuned for WasmGC (1130)

LUI (`packages/lui`) kept its Elm API (a model, messages, a pure `update`, a `view` of `h()` trees) and changed underneath it. The design is in `private/docs-draft/DESIGN-lui-wasmgc-1130.md` and `DESIGN-sparse-records-1130.md`.

What changed:

- **No `instanceof` per element.** The SVG context is passed down in compiled code, the class is set as an attribute, and the page globals are held in a compiled object. These were 80 of the 116 host calls per row of create1k.
- **A minimal-move keyed diff.** A longest-increasing-subsequence pass means swapping rows 1 and 998 moves 2 rows instead of 997. A list whose children all leave is cleared with one `textContent` write.
- **Templates by shape** (`templates.ts`):
  - The first subtree of a shape (its tags, child counts and node kinds) becomes the prototype, and the second builds a template from it, which the page parses once.
  - The parse is checked node by node, and a shape the page parses differently is never templated.
  - Later subtrees of the shape are a clone, patched from the prototype. The DOM is the same as without templates, outerHTML and attribute order included: an instance whose attributes are not an ordered subset of the prototype's goes through create().
  - Per call, a clone is one `cloneNode(true)` (now a named host import). On the stream it is the existing `cloneTemplate`.
- **Delegated events on the stream.** Each bubbling type has one listener at the document. The path is fixed at dispatch, `currentTarget` is the element whose handler runs, and a non-bubbling synthetic event is caught at its target by a capture listener.
- **Lazy memory by position** instead of two map operations per row.
- **No hole for whole-children `null`.** An element whose children are null, undefined or a boolean has no children: it used to hold one empty text node, which HTML cannot express. This and the two bug fixes below are in `packages/lui/CHANGELOG.md`.
- **Two bug fixes:** a repeated key no longer leaves an orphaned node, and a repeated lazy key no longer shares one subtree.

The compiler gained two things:
- a named host import for `cloneNode`;
- sparse records, opt-in (`SCRIPTC_WASMGC_SPARSE_RECORDS=1`). A record type with many optional fields keeps the fields its literals set often inline, and the rest in a bag with a presence mask. LUI's `Attrs` literal falls from 288 to 32 bytes, and create1k's allocation from 5,035 to 3,073 bytes per row. No other app here has a qualifying shape, and their modules are byte-identical with it on.

New tests are in `packages/lui/test/patcher.ts`, run in three lanes (JavaScript, and compiled per call and on the stream). The lanes must agree.

Results, from `receipts/lui-1130-final.json` (4 fresh pages per operation and lane, interleaved, 0 errors), in milliseconds:
- "before" for LUI's compiled lanes is `receipts/lui-1130-base.json`, an earlier run of the same machine type;
- the LUI JavaScript "before" is the baseline JavaScript build, measured in the same run as "after";
- the sparse-records columns are built with the variable on.

<table>
<thead><tr><th>Operation</th><th>solid js</th><th>lui js, before → after</th><th>lui port, before → after</th><th>lui stream, before → after</th><th>lui port, sparse records</th><th>lui stream, sparse records</th></tr></thead>
<tbody>
<tr><td>create1k</td><td>4.12 ms</td><td>8.12 → 7.02</td><td>12.0 → 9.86</td><td>11.9 → 10.6</td><td>10.3</td><td>9.72</td></tr>
<tr><td>replace1k</td><td>7.29 ms</td><td>12.4 → 10.2</td><td>16.2 → 12.8</td><td>17.8 → 13.5</td><td>12.3</td><td>12.8</td></tr>
<tr><td>update10th</td><td>0.430 ms</td><td>1.09 → 1.01</td><td>1.12 → 1.31</td><td>1.24 → 1.51</td><td>1.14</td><td>1.33</td></tr>
<tr><td>select</td><td>0.155 ms</td><td>0.470 → 0.385</td><td>0.480 → 0.530</td><td>0.500 → 0.672</td><td>0.560</td><td>0.720</td></tr>
<tr><td>swap</td><td>0.428 ms</td><td>5.00 → 0.577</td><td>4.66 → 0.745</td><td>4.79 → 0.882</td><td>0.793</td><td>0.885</td></tr>
<tr><td>remove</td><td>0.320 ms</td><td>0.377 → 0.378</td><td>0.515 → 0.548</td><td>0.565 → 0.673</td><td>0.527</td><td>0.727</td></tr>
<tr><td>create10k</td><td>38.6 ms</td><td>85.0 → 79.2</td><td>164.5 → 132.6</td><td>176.0 → 145.8</td><td>116.7</td><td>116.8</td></tr>
<tr><td>append1k</td><td>4.64 ms</td><td>8.29 → 7.62</td><td>13.1 → 10.2</td><td>12.6 → 12.1</td><td>9.25</td><td>9.57</td></tr>
<tr><td>clear</td><td>3.55 ms</td><td>4.41 → 3.49</td><td>3.97 → 3.54</td><td>6.15 → 4.22</td><td>3.54</td><td>4.82</td></tr>
<tr><td>cycle</td><td>0.006 ms</td><td>0.013 → 0.012</td><td>0.019 → 0.023</td><td>0.026 → 0.029</td><td>0.025</td><td>0.048</td></tr>
</tbody>
</table>

How to read the table:

- **This run was slower than the baseline run.** In the baseline run, select took 0.333 ms in LUI's JavaScript lane, and the same build took 0.470 ms here. So for the sub-millisecond operations, compare against the baseline JavaScript build in the same run:
  - per call: select 1.44 → 1.13, update10th 1.03 → 1.21, remove 1.34 → 1.45, swap 0.93 → 0.15;
  - on the stream: select 1.50 → 1.43, update10th 1.14 → 1.39.
  These operations are dominated by garbage collection (53–66% of their CPU profiles) and by the click itself, and they move with heap layout from run to run.
- **Solid's JavaScript lane is not matched on creation.** LUI compiled is 2.2–2.5 times Solid's JavaScript on create1k, replace1k and create10k (2.0–2.4 with sparse records), and 1.2–2.9 times on the row operations. On clear it is at parity (per call).
- **What remains of creation is LUI's virtual DOM itself.** Compiled LUI builds about 90 objects per row: vnodes, Attrs records, union boxes for `Children` values, child lists and closures. LUI's own JavaScript lane, which runs the same diff, is 1.7 times Solid's JavaScript on create1k. The union boxes and child lists (31% of the bytes per row) are the next compiler lever, assigned to the closure-environments work.
- **Host calls per operation** (`receipts/lui-1130-final-counts.json`):
  - per call, create1k fell from 116,011 to 17,015 (6,000 `firstChild` and 3,000 `nextSibling` of the clone binding, 2,000 text writes, 4,000 listeners, 1,000 clones and 1,000 inserts);
  - on the stream, from 1,014 to 28, about 16 of them per event (the delegated dispatch);
  - swap fell from 2,007 to 17, and clear from 1,010 to 11.
- **Delegation's cost per event.** On the stream it took create1k from 10.2 to 8.9 ms in its own A/B. The row operations' extra 16 host calls are per event, not per row. My step-5 commit message blamed lazily cloned rows for that operations' increase, but that is wrong: dom-stream settles only the clone at the event's target.
- **Sparse records** take create10k from 133 to 117 ms per call and from 146 to 117 on the stream, and append1k from 10.2 to 9.2 and from 12.1 to 9.6. The other operations stay within the run's spread. The module is 6.4% larger. 99.4% of bag reads are answered by the presence mask without a search (`receipts/lui-1130-sparse-reads.json`).
