# Profile pipeline: types from running the program

Status: 2026-12-03. Wave A built (project-gen, record build, in-page explorer); Wave B (consumers) next.

## Why

Untyped JavaScript compiles to dynamic code: every local is a dyn value and every property read is a lookup. The demo
site's React bundle has 39,324 dynamic sites in the compiler's count (Solid 3,988, Vue 30,760). Static passes
(`scriptw migrate`) cannot type it: callers are untyped too, so inference has nothing to start from. A run of the
program can: React's lanes and flags are numbers at every call, and a Fiber read sees one object layout.

The compiler already has the pieces, as separate experiments:

- **Site profiles** (`experimentalJsSpecialize: "profile"`, `site-profile.ts`). Guarded arms per site with the
  generic path behind. Stale files are matched by function text, and a counted profile keeps only the hottest guards
  (`experimentalJsSpecializeCoverage`). Recorded today by scraping V8 inline-cache logs under jsdom (private test
  scripts, one per workload).
- **Class-site recording** (`experimentalClassSites: "record:<table>"`). The compiled module itself counts each untyped
  member site's receiver classes, and `benchmarks/3d/class-sites.mjs` turns a run into a profile.
- **Checked JSDoc** (`experimentalCheckedJsdoc`). A typed clone of a JS function, with an entry check, when its
  primitive or class parameters are declared (a class parameter's check is one subtype test).
- **Number shadows** (`experimentalNumberShadows`) and speculative JS types (`SCRIPTC_JS_SPECULATIVE_TYPES`).

What's missing is one pipeline that records any program, merges runs, feeds every consumer, and adapts.

## The pipeline: `scriptw project-gen`

A step of its own, before the build. The build only reads its output: `build --profile <out>` (compile option
`profile`). There is no driver to write; project-gen generates and runs one.

```
scriptw project-gen <entry> [--config scriptw.project-gen.json] [--out <dir>] [--deps separate|inline|exclude]
                    [--include <paths>] [--exclude <paths>] [--page <html>] [--budget <ms>] [--seed <n>] [--force]
                    [--linked <file>] [--dry-run]
  1. record build      the program, built to observe (temporary)
  2. generated page    the elements the program looks up by id (or the config's page), and a loader
  3. explore           in the installed Chrome over the DevTools pipe; the loop runs inside the page, to saturation
  4. decide            per site, the type it always saw (int32 joins number), else the kinds it saw
  5. write             <out>/profile.json, <out>/deps/<package>.json, report.json, project-gen.json (the manifest)
```

**What a site records** (`ir/profile-record.ts`). The record build observes untyped parameters, results, operands,
locals, the values a function stores into its own `this` (`this.price = p`, kind `field`), and the values an object
literal of the program's own gives each key (`{ sku: sku, qty: qty }`, kind `property`), the values stored by a
computed key (`this.items[sku] = plant`, kind `element`) and those read by one (`this.items[sku]`, kind `lookup`: a
lookup that found nothing reads undefined). Each site counts the
kinds of value it saw and, for objects, the class that made them: the constructor function an object's prototype names
(an ES5 class: `new Plant()`), or a compiled class. A site remembers the first two classes it met and counts any other;
the module answers them by number (`__prof_cls`) and each number's declaration (`__prof_cls_key`). A `var`'s
`undefined` before its first store is not counted.

**What it decides** (`profile/project-gen.ts`). A site's type is the kind it saw in at least 99% of its values. A
parameter, local, result, field, stored or looked-up value that saw `null` or `undefined` keeps them in its kinds
however rarely (a lookup that found nothing once in a thousand calls still answers null): a type written from the site
has to allow them. When every
object a site saw was made by one class, or by one of two, `classes` names them.

**A package in place of the entry** (`profile/package-program.ts`, `profile/explore-package.ts`). `project-gen zod` and
`project-gen ./packages/core` need no program: one is generated in `.scriptw/packages/<name>/program`.

- An installed package is compiled in with its installed dependencies and peers. A package's own directory is read as
  source; where its entry is not built, `src/` stands in for `dist/`.
- The page first runs the package's examples: the JavaScript and TypeScript blocks of its README and the `@example`
  blocks of its sources. A name an example leaves undefined is the export of that name, else the package itself.
- It then calls the exports, and the methods of what they return, with arguments from a compiled pool and from earlier
  results. A function that adds coverage is tried more. A call that does not return in time is terminated.
- Reached this way, with no setup: zod 917 of 1,236 functions, three.js 1,135 of 3,782, yaml 315 of 658. Each run called
  for under two seconds.
- `report.json` lists what the calls threw (`exploration.called`). `throws` groups the JavaScript the compiler refused
  and compiled as a runtime error, for a page program too, and says which of it the run reached.
- `scriptw migrate` takes a package the same way, with the exports alone as the program.

**The check in a plain build** (`profile/check.ts`). A build without `profile` is surveyed between lowering and code
generation (compile option `onLowered`), so it costs no second compile: 121 ms at most, on a 16 s compile of three.js.

- It counts the source functions with an untyped parameter or result, and the places the compiler refuses.
- Limits (`CHECK_LIMITS`): 50 or more untyped functions that are at least half of the program or of its own code, or 10
  or more refused places. Typed programs have 0 or 1 untyped function; small JavaScript libraries start at about 80.
- The record is `<build cache>/project-gen/<sha256 of the entry's real path>.json`: whether the check is skipped, and
  which packages project-gen last ran over.
- `project-gen --dry-run` prints the counts, and the program's dynamic sites (next paragraph), and writes nothing.
- A native executable restored from the build cache lowers nothing, so it is not checked.

**Dynamic sites** (`profile/dynamic-sites.ts`). The dry run, the migration assistant and `migrate --measure` count the
program's dynamic sites one way: an expression whose value is a dynamic value, a `dyn.*` or `js.*` runtime call, or a
conversion across the typed/dynamic boundary. A site is the program's own when it has a place in a source file and sits
in a function the program wrote or in a module's top-level code. The rest is the compiler's generated code (the
dispatchers by property name and class, the generator protocol's, interned helpers): it is located at the entry file's
start, or at the first place that needed it, so a count by file alone puts it on the program. It is counted apart.

**A part of a program** (`profile/scope.ts`). A large program goes one part at a time. `include` and `exclude` (path
prefixes from the project's root: `src/ui/` for a folder, `src/main.ts` for a file) are the part a run works on. The
whole program is still built and run, so the part's code is exercised as the program uses it; only the part's sites are
decided and written, only its files get typed edits or TypeScript copies, and the edits are kept when they lower the
part's own dynamic sites with none more outside it (`assistant.json`'s `scope` has both counts). A rule's edit outside the
part is never proposed, so the type check judges exactly the edits that may apply.

- `report.html` has a "Choose a part" section: the program's files as a tree, as an editor's explorer shows one
  (folders first, a chain of single folders as one), with a checkbox on every file and folder. A folder checks
  everything under it and shows as mixed when part of it is checked; Select all, Deselect all and "This run's scope"
  set them all. Each row has what the run found there: dynamic sites, recorded sites, typed edits kept, fences.
- The picker writes the fewest prefixes for what is checked (a folder all of whose files are checked is one prefix),
  the command with them as `--include`, and a scope file to save, `scriptw.scope.json` (`{ "include": [...],
  "exclude": [...] }`), which `--scope <file>` reads. `--include` and `--exclude` given as flags win over the file's.
- The page's one script is the picker; it runs `scope.ts`'s own functions, so the page and the tests share them.

**The app** (`scriptw project-gen --ui`, `profile/ui-server.ts`, `profile/ui-page.ts`). project-gen as a single-page app
in the browser, served on 127.0.0.1 by the same process that runs project-gen, through the command line's own config
handling, so every option means what it means on the command line. The other flags and the config file fill its first
step. `--port` picks the port (else a free one); `--no-open` prints the address without opening a browser.

1. **Start**: the program (an entry, or a linked app by its file or its pasted section) and the run's options.
2. **Choose a part**: the dry run fills a tree of the program's files with their untyped functions, dynamic sites and
   refusals; a checkbox on every file and folder makes the run's `include`.
3. **Run**: project-gen over the part, its phases and log streamed to the page.
4. **Review**: the measure (the part's dynamic sites and those outside it, each piece's for a linked app), the edits, and
   each typed copy in the overlay as a diff against its source (unified or side by side, unchanged lines folded). Files
   can be dropped from the overlay, and "Check the overlay" runs the dry run with the overlay read in place of the
   sources, shown against the check made before the run. The full report opens from here.

The tree is keyboard-driven (arrows, Space to check, `/` to find) and draws only the rows on screen, so a program of
10,000 files stays quick. Each step's address (`#scope`, `#review`) survives a reload. The page's pure parts (the
tree's rows, the line diff, the comparison of two checks) are `profile/ui-model.ts`, which the page runs from its own
source, as it does `profile/scope.ts`.

The address carries a token made for the session; the server answers only requests that carry it and name a local
host, so no other page can reach the API or read the program. One job runs at a time: the compiler keeps the settings of
the program it is building.

**A linked app** (`profile/linked.ts`, `profile/linked-page.ts`). An app that ships as several WasmGC pieces linked over
one shared memory (docs/linking.md) names them in `linked` (or a file of its own, `--linked <file>`), as its own build
compiles them:

```json
{ "linked": {
    "ffi": "core/ffi.json", "ffiModule": "core",
    "memory": { "module": "core", "name": "memory", "shared": true },
    "allocator": { "module": "core", "alloc": "core_alloc", "free": "core_free" },
    "pieces": [
      { "name": "ledger", "entry": "ledger/main.ts", "exports": ["ledger_add"], "manifests": ["ledger/board.link.json"] },
      { "name": "board", "entry": "board/main.ts", "exports": ["board_frame"], "manifests": ["board/ledger.link.json"], "frame": "board_frame" }
    ] } }
```

- A piece's name is its link namespace. Its link manifests are FFI manifests: the `functions` it declares and imports,
  with `imports` saying which piece's export each one is (`{ "ledger_add": { "module": "ledger", "name": "ledger.ledger_add" } }`).
  Each piece compiles with the shared FFI manifest plus its manifests' functions, and its link contract. A function two
  manifests declare is refused, as the link would refuse it. A piece's `compile` adds options of its own (its
  `conditions` to the run's).
- `--dry-run` reports each piece's static half with those options: its refusals, its own errors, its untyped functions
  and its dynamic sites. `compile` options such as `strictFrontend` and `partial` reach every piece.
- A run builds each piece's record build and starts them together on its page. The core module (`core`: `{ wasm, init }`)
  comes first when the app has one the page can start by itself; otherwise the page makes the memory (shared, and
  sized as the pieces import it) and a plain allocator. A piece's imports of another's exports go through forwarders, so
  pieces may import each other in a cycle. Every function import nothing supplies answers 0. `report.json`'s `linked`
  lists them with their calls, and each piece whose main or frame threw. Each main runs once, in the config's order, then
  each `frame` export once per animation frame.
- The site tables are one table. A module compiled into two pieces names each place once, with both pieces' counts.
- The migration assistant (`--report`, `--migrate`, `--apply`) takes each piece as a program of its own, checked with
  the settings that piece builds with and measured with its link options. An edit some piece kept is kept unless a piece
  that checked it dropped it (a module two pieces compile is edited only where both type-check). A TypeScript copy is
  kept where every piece wrote it alike. The edits apply when they lower the pieces' dynamic sites together and no
  piece gains a dynamic site or a refusal. There is one report, with each piece's before and after (`measure.pieces`),
  and one overlay. A file two pieces fence differently goes into the overlay with its edits and without fences.

**Unused classes** (`profile/unused-classes.ts`). `<out>/unused-classes.json` lists the classes of the packages compiled
in that the run neither made nor called, largest first, as entries for an intrinsics manifest's `leaveOut`
(docs/intrinsics.md). A run shows what ran, not what can run, so nothing is left out by itself. Only classes with a
compiled constructor and 4 KB of source or more are listed. A package run (`project-gen <package>`) lists none.

**Published types** (`profile/published-types.ts`, `migrate/published-rules.ts`). For each package compiled in, the types
it publishes are compared with what the run saw. `<out>/types.json` has the result.

- The types are the package's own declarations, else its installed `@types` package, else the `@types` package npm has.
  npm is asked by the package's name. The version is the newest for the installed major and minor, else the newest
  before it of the same major; deprecated ones (npm's stubs) do not count.
- A download is checked against npm's hash and kept in the build cache (`types/<name>@<version>`): declaration files
  only, never in node_modules. A package marked `private`, or published to another registry, is never asked about.
  Without a network the run goes on and says which packages it has no types for.
- Functions are matched by name: a module's top-level functions, and methods by their class. Only required `number`,
  `string` and `boolean` parameters count, and only where every declaration of the function agrees.
- A parameter the code's own JSDoc types already needs nothing. One the run saw with another type is left out and listed.
  One it saw with the same type, or did not reach, becomes an `assume` edit (`param-type-published`), checked like every
  other and kept in the overlay. A package run calls functions with made-up values, so there it overrules nothing.
- The program's own JavaScript counts too where a declaration file sits beside it (`lib.d.mts` and `lib.mjs`, `.d.cts`
  and `.cjs`, `.d.ts` and `.js`). What the run saw there is an edit already, so the declarations add the functions it did
  not reach.
- A function without a comment gets a JSDoc block. One with a comment keeps it, and gets `/** @type {number} */` at the
  parameter.
- The bindings generator finds a package's types the same way (docs/linking.md, `declarations`).
- `types` (`--types`): `npm` (the default), `installed` (no network) or `off`.

**Config** (`scriptw.project-gen.json`; flags override it, paths relative to the file):

- `entry`, `out` (default `.scriptw/gen` beside the entry); `linked` for an app of linked pieces (above);
- `deps`: node_modules code as its own profile per package (`separate`, the default), inside `profile.json`
  (`inline`), or not at all (`exclude`). Packages are told by path (`node_modules/<pkg>/`), or in a bundle by esbuild's
  `// node_modules/<pkg>/...` module comments;
- `include`, `exclude`: project-relative path prefixes, the part of the program a run works on (above);
- `page`, `explore` (`budgetMs`, `seed`, `idle`, `repeats`, `headed`), `compile` (record build options), `monomorphic`.
- `browser`:
  - `auto` (default): `SCRIPTW_CHROME`, then an installed Chrome, Chromium, Edge or Brave of version 137 or later
    (WasmGC, JSPI), then one from `scriptw install-browser`;
  - `pinned`: only the installed Chrome for Testing, so every machine and CI explore in the same browser;
  - a binary's path.

  `scriptw install-browser [--shell] [--version <v>] [--dry-run]` downloads Chrome for Testing (about 190 MB on
  macOS arm64; `--shell`: chrome-headless-shell, about 100 MB, for pages that need no GPU) into
  `~/.cache/scriptw/browsers` and pins it. Nothing is downloaded unless asked.

**Idempotent:**

- A run whose config and inputs (each file's sha256) match the manifest does nothing.
- Outputs hold decisions in a fixed order, not counts, and an unchanged file is not rewritten. Counts and timings are
  in `report.json` alone.
- Measured on the demos: a second run takes 14 ms; a forced rerun writes nothing.

### 1. Record build

The compiler emits observation points at untyped sites. All of them write one counter table, read out through one
export (`__prof_dump`), and the compiler writes a site table beside the record build:

- **Coverage:** each function entry and branch arm reached (one bit per arm). This steers exploration.
- **Value kinds:** at untyped parameters, returns, and the operands of arithmetic, comparison and bitwise operators:
  int32, number, string, boolean, null, undefined, function (which closure site made it), object (class, or plain-object
  layout as its own keys), array (element kinds), other. A list is a list of numbers, a list of such lists, an empty
  list (which fits either; the decision joins it to what the site saw otherwise), or else an array. The elements are
  read in place, so a list stored as numbers stays so.
- **Locals:** the values stored into each untyped local variable, and into each one that holds a list (`const xs = []`
  in JavaScript holds an `any[]`): one site per variable. A list filled by `push` after an empty start is seen empty;
  the typed rules on a TypeScript copy type it from what is pushed.
- **A test file as the entry:** its `node:test` import takes a small runner in the record build: `test()` and `it()`
  run in order once the modules have loaded, a failure is printed, `describe()` runs its body. So a module's own tests
  drive its run. The test file's own sites are not profiled (the import moved its offsets).
- **Member sites:** receiver class or layout per untyped property read, write and method call (the class-site
  recording, folded in).
- **Closures:** per closure creation site, the kinds of the captured variables when the closure runs, and which call
  sites invoke it. A callback's parameters are typed from where it is created and where it is called.
- **Context:** per call site, which function it reached (direct, method, callback) and how often. This gives
  call-graph edges for untyped calls, so types flow through them.

### 2. Generated driver

The compiler writes the driver from what it knows about the entry:

- **A page** (browser target): a headless browser loads the record build on a temporary local server. The driver
  enumerates the page's interactive elements (buttons, links inside the app, inputs, selects, elements with click or
  key handlers the program registered, which the record build reports). It then acts on them in rounds:
  - clicks, typing sample values, choosing options, keys the program listens for;
  - after each action, it reads coverage and keeps the actions that reached new code;
  - it repeats productive actions and sequences of them, and tries untried elements first.
- **A Node program:** runs the entry. Its exports are called with values built from their declared types (where
  typed) and from kinds already observed at their parameters; generated inputs widen until coverage stops growing.
  A package's own test script, when one exists, runs first as a seed.

### 3. Explore until saturation

Rounds stop when coverage has not grown for K rounds, or a time budget (default 30 s per entry) ends. Every run is
deterministic for a seed; the profile records the seed, coverage reached, and which functions were never reached
(they keep the generic path: no guard is built from no evidence).

### 4–5. Dump and translate

Observations merge across runs by site with counts. Translation, per site:

- monomorphic in a primitive (at least 99% of observations) becomes a guarded type;
- one or two object layouts or classes become guarded member arms;
- closures get their captured and parameter kinds;
- call edges become context for typing the callee from its callers;
- polymorphic or unreached sites get nothing, and are listed in the report.

### 6. Final build

Consumers:

- member sites: layout and class guards (site profiles, class sites);
- parameters monomorphic in a primitive or a class: typed clones with an entry check (checked JSDoc's machinery, fed
  by the profile);
- arithmetic: number shadows seeded where operands were always numbers;
- closures: typed clones of callbacks whose parameters were monomorphic.

A guard that misses falls through to the generic path, so a wrong profile costs speed, never correctness.

### Adaptation

The final build is counted on the same exploration (cheap: guard hit and miss counters). Guards that miss more than
they hit, or are cold, are dropped from the profile, and the next compile builds without them. `scriptw migrate
--profile <p>` turns stable observations into source edits (JSDoc in JavaScript, annotations in TypeScript), kept
only when they type-check and lower the compiler's dynamic-site count: the reviewable, permanent form of the profile.

## Guarded fast paths from the run (WasmGC)

Status: 2026-12-11: slice 1 (constructor objects) and slice 2 (class instances) built.

`build --profile <out>` read only the overlay's typed copies. A program the run saw but that got no copy (a TypeScript
program, a bundle, the packages compiled in: React, three.js, Babylon Lite) built exactly as without the profile. The
build now also reads the run's decisions and guards its dynamic sites with them.

**Correctness never depends on the profile.** Every fast path tests what the run saw (a type, a class, a flag) and,
when the test fails, runs the unchanged dynamic code. A wrong, stale or foreign profile costs speed and nothing else:
no trap, no other value.

**What the run records** (`ir/profile-record.ts`), besides the value sites above:

- `member`: the receiver of each constant-key property read and write in untyped code (`fiber.sibling`,
  `fiber.sibling.return = x`) and of each method call through its name's dispatcher (`node.getUpdateType()`), the
  program's and the packages', keyed by the access's span (a write's: the assignment's) and the key (`param`), `op`
  `get`, `set` or `call`. Its counts are a value site's: the kinds, and for objects the
  first two classes and how many were of neither. Compiler-made code (dispatchers, module helpers) has no source span
  and gets no site.
- `field` sites also through a function's `this` alias (a strict function inside a module wrapper reads `this` once
  into a local: React's `FiberNode` in a bundle), which were missed.

**What it decides** (`profile/project-gen.ts`): a member site that saw objects of one class, or of two, names them
(`classes`), as any site does. Sites seen fewer than 2 times are left out.

**What the build specializes**, slice by slice:

1. Constructor objects (slice 1). A constructor struct (`backend/wasmgc/ctor-structs.ts`: an object built by
   `new F` keeps F's properties in struct fields) is the fast representation; the profile decides three things:
   - a constructor whose body reads `this` through an alias (above) is a struct when the run saw objects of it;
   - a field every store of the run put an int32 into is an i32 field (`fiber.tag`, `fiber.mode`), read unboxed by
     comparisons and bitwise operators;
   - at a member site that saw only one or two constructors' objects, only their arms are emitted, inline, with the
     receiver's cached cast (`receiverCache`); a site that saw none (plain objects, class instances) emits none and
     calls the dispatcher directly. Without a profile every constructor holding the key gets an arm, and a key two
     constructors hold (`tag`: `FiberNode`, `FiberRootNode`) sends every read through the dispatcher.
2. Class instances (slice 2): a constant-key read, write or method call whose receivers were
   instances of one compiled class or of two (member sites now note method calls too, `op` "call") tests for those
   classes inline (one `ref.test` for a class nothing extends, a class-index compare otherwise) and calls the class's
   own arm, the function the name's dispatcher would reach for it; anything else calls the dispatcher. These are the
   class-site experiment's arms (`SCRIPTC_WASMGC_CLASS_SITES`), fed by the run.
3. Hot loops over constructor objects (next, for React). After slices 1 and 2 and the constructor-cache change below,
   React's create-10k still spends most of its extra time in one loop (`getHostSibling`, an n² walk over sibling
   fibers): a micro-benchmark of it runs JavaScript 231 ms, plain 1083, profile-guided 359, while a statically typed
   `FiberNode` compiled the same way runs 167. What separates the profile-guided loop from the typed one is per-access
   cache tests and one type test per reassignment (`fiber = fiber.sibling`); handing the cache from one node to the
   next at that reassignment (tried, backed out) measured level. The next step is a typed clone of the loop: the
   receiver held in a local of the struct type, one guard per entry and per reassignment, and on a miss an exit to
   the general loop at the same point of the same iteration. Because the reassignments sit inside nested loops,
   that exit needs the general loop split into resumable segments (as the async state machines are), not a restart.
   A constructor field the run saw hold only objects of one constructor, or null, as a field of that struct's
   reference type (converting the object on any other store, as i32 fields do) would let the clone keep its receiver
   typed across `fiber = fiber.sibling` without the type test.
4. Numbers: arithmetic and comparison operands the run saw as numbers, unboxed behind one test.
5. Calls whose target was always one function: an identity test, then a direct call.
6. Strings, and the reflective paths of three.js's node system (computed reads, own-descriptor and `hasOwn` probes on
   class instances).

**Constructor caches** (all builds). A receiver cache of a constructor struct is set only while the constructor is
clean, and survives a call only while it stays clean: its flag is read once after each call that may convert objects,
and every inline conversion clears all caches. So a cache hit needs no flag read of its own. Fixtures
`js-ctor-cache-conversions` and `js-pgo-ctor-cache-conversions` convert the cached object from user code the loop does
not call by name (getters, setters, coercions, iterators, builtin callbacks, a Proxy trap, a throw, async
continuations); a compiler without the post-call test fails nine of their eighteen loops.

**Guards and fallbacks.** A constructor arm tests the constructor's clean flag (no object of it was ever converted to an
ordinary object) and `ref.test` of its struct, then reads or writes the field; otherwise it calls the property's
dispatcher, as without the profile. An i32 field takes only int32 stores: any other value converts the object first
(the existing conversion), which clears the flag, so every arm falls through from then on.

**Size.** Arms go only where the run saw the receivers. Unreached sites keep the build's static code. Each slice
reports module bytes (and gzipped) against the plain build.

**Site identity.** A site is its file, span, kind and key; both builds compile the same files, so the IR locations of
the record build's sites are the release build's. A package compiled in is named by its path (`node_modules/...`) or,
in a bundle, by the bundle's own path. Sites are matched by key, never by index. The record build writes the sha256 of
each site file's text as it read it (an npm package's after its source rewrites, a .tsx file's with its JSX rewritten);
project-gen keeps them in its manifest (`project-gen.json`, `compiled`). A file whose text, as the build reads it,
hashes otherwise is stale (a module the overlay replaced with a typed copy is too): its sites are not used, and the
build reports how many were left out.

**Stale profile.** A class that no longer comes is a guard that misses: the dispatcher answers. A field that now gets
a non-integer converts those objects and leaves the arms. A file edited since the run loses its sites. Each costs
speed only.

**Target-neutral.** The decisions are in `profile.json` (and `deps/<package>.json`); the WasmGC backend reads them
first, the native backend can read the same.

## Hot and cold functions (native)

Native code for an untyped program is large because its fast paths are inline. Most of it hardly runs. A counted run says
which functions do, and the next build compiles the others for size (`profile/functions.ts`).

1. **Record.** `project-gen --electron --native --record` builds the app with one counter per function, bumped on entry and
   on every turn of a loop, and opens it to be used. A config's `record.sessions` runs it by itself instead. When the app
   quits, the runtime writes the counts to `SCRIPTC_PROFILE_OUT` (the page program's and each worker's).
2. **Decide.** In each run, and in each program of it, the functions that make up 99% of the counts are hot. One counted
   fewer than 1,000 times in a run is not. The decisions are the `functions` of `<out>/profile.json`: a function's file, its
   name, its text's hash, and `hot`.
3. **Build.** `build --profile <out>` (`--target native`) or `project-gen --electron --native --profile <out>`. A cold
   function gets LLVM's `minsize` and `optsize`, and calls for its reference counting. Class helpers stay as they are.

`smallCode` (`--small`) compiles every function of the program for size without a profile; with one, all but the hot ones.
It also makes the link smaller:

- **Equal functions become one** on Linux, where clang finds `ld.lld` and `SCRIPTC_LINKER` is not set. Only the program's own functions fold, and of those only the ones whose address it never takes (`--icf=safe`, from
  the address-significance tables the codegen helper writes). A stack trace the program prints is as before; a native crash
  report or profiler may name another function with the same code. Nothing folds without lld, for the targets Zig links, or
  on macOS, whose lld also merges functions that differ in the variables they refer to.
- **The host built for size**, `native/host/target/small` (`build-electron-host.mjs --small`), where a checkout has it;
  a note says when it has not. `build-host-pack.mjs --small` builds a host pack that way.
- **No exported symbols** in a macOS executable with a host.

A function is found by its file and its own text, so it keeps its decision when code around it moves. One the profile does
not know compiles as without a profile. A wrong profile costs speed or size, never behaviour.

## Migration assistant: toward strict TypeScript

project-gen is also how a user moves a JavaScript or loosely typed TypeScript codebase toward strict TypeScript that
compiles statically. One run says what it did, what it found and what is left, and can hand back the typed result.
It is never all-or-nothing: whatever part of the program it can type is kept, and the rest is listed.

Status (0.4.0): steps 6–10 are built (`profile/assistant.ts`, `profile/report-html.ts`, `profile/overlay.ts`,
`partial/partial.ts`, `migrate/profile-rules.ts`). Not yet: return and field types from the profile, the built
module's size and build time in the measure, and timing a page's operations.

The record build (step 1) is itself a partial build (`partial`, on by default): code the compiler refuses is fenced and
the rest is still recorded and explored.

After the profile (steps 1–5 above):

6. **Typed edits.**
   - The static migration rules (`scriptw migrate`), together with edits from the profile: a parameter that saw one
     primitive kind on every observed call gets that type, as JSDoc `@param` in JavaScript and as an annotation in
     TypeScript (`migrate/profile-rules.ts`). These are `assume` edits (the run shows what the program did, not every
     call it can make); at `exact` they are listed as needing `assume`. A generated bundle gets none.
   - Every edit is verified as `migrate` verifies its own: the program type-checks with it. Anything else is dropped,
     with the reason.
7. **Partial build** (`CompileOptions.partial`, `scriptw build --partial`). A refusal (an SC1xxx or SC2xxx diagnostic)
   fences the innermost function, method or accessor around it: its body throws an error naming the refusal. Inside
   its body, the innermost block around the refusal (an `if` branch, a loop body, a `try` block) is fenced instead, so
   the function's other paths still run. A refusal
   in its signature (a parameter or result type that cannot be compiled) then fences the whole function: it takes any
   arguments, and its class or the function around it stays. Outside
   any function, the top-level statement is fenced: a variable keeps its names without initializers, a class keeps its
   name and throws when constructed, any other statement is dropped. The build then runs again, until it passes.
   The program's own TypeScript errors, toolchain failures and internal errors are never fenced. A TypeScript error that
   the first round did not report is caused by the fences, and its place is fenced too. For example, a fenced body was
   the only assignment to a `let` that a closure reads, so the checker narrows the variable to its initializer there.
   A fence keeps the file's length and line count (the replacement is padded, or a shorter one is used), so every
   offset after it still matches the file the checker reads: the file on disk, or for a .tsx or .jsx file the text with
   its JSX rewritten into calls, where that file's refusals and fences are. `<out>.partial.json` lists the fences. Each module ends in one of these states:
   - static: no dynamic sites left;
   - dynamic: it compiles, through the dynamic model;
   - fenced: some declarations are fenced, but the module still builds.

   A refused declaration fences only itself, never its module and never the build.
8. **Measure.** The program is lowered twice as the WasmGC build lowers it (nothing is emitted): once as it is and
   once with the kept edits, each as a partial build. Each gives its dynamic sites (per module, for a bundle by
   esbuild's module comments) and its refusals.
   - The program's dynamic sites are those with a place in its source. The code the compiler generates for untyped
     reads (a dispatcher per property name, module helpers) has none and is counted apart (`generatedSites`): with
     three.js compiled in it is most of the total.
   - The edits are applied only when they lower the program's dynamic sites and add no refusal. Otherwise the edits
     of the modules that lowered their own are measured alone and kept if they lower the program's; otherwise none is
     applied, and `assistant.json` says why (`withheld`). A typed parameter can raise the count: each untyped caller
     converts its argument.
9. **Apply** (`apply`):
   - `none` (the default): nothing outside the out directory changes.
   - `overlay`: typed copies of the changed modules (the edits, and a partial build's fences) under `<out>/src/`,
     mirroring the project, with `<out>/overlay.json`. `scriptw build --profile <out>` reads a copy in place of its
     file only while the file still hashes as it did when the copy was made. A stale copy is ignored and reported.
     The sources are untouched.
     A JavaScript module can have a TypeScript copy instead (`x.mts` for `x.mjs`, in `overlay.json` as `as`). The
     build reads it as a file beside the module, and `./x.mjs` resolves to `./x.mts` first, so every importer takes
     the copy without being changed.
     The assistant makes such a copy of each JavaScript module of the program the run typed
     (`profile/ts-copy.ts`), unless apply is `write`:
     - The copy is the module as it is, with the run's types written in as annotations: parameters, results and
       local variables that held one of number, string or boolean, a list of numbers (`number[]`) or a list of such
       lists (`number[][]`). A list literal the run saw only empty, or did not reach, takes the list type of the
       parameter it is handed to. A declaration file beside the module adds its number, string and boolean
       parameters the run did not reach.
     - Each is an assume edit, kept only where the program type-checks with it. The migration rules leave the copy
       alone: a typed rule would take its types from the callers the run had (a test's literals, say).
     - Where it adds no types the copy is checked as leniently as JavaScript (implicit `any`, unread declarations),
       an empty `new Set()` or `new Map()` holds `any`, and an object literal that gains properties later is `any`.
       A copy with other errors as it is leaves the module out, with the first error; so does one that does not
       type-check beside the other copies, or that the compiler would fence (its fenced code would throw where the
       module ran).
     - Before the types go in, the copy is shaped so TypeScript reads it as the JavaScript runs: an ES5 class (a
       constructor function and the methods assigned to its prototype right after it, `Object.create` for its base)
       becomes a class, its fields declared and typed from what the class assigns them: as fields (`sku!: string`)
       where the constructor assigns every one of them first, in that order, before anything can see the instance (and
       its bases do so and never hand the instance out), else with `declare` (nothing added at run time, which the
       compiler pays for at every store: it tracks when such a field comes to exist); a base's method called on the
       instance through its prototype (`Plant.prototype.label.call(this)`) is `super.label()`; a function reading `arguments` takes a rest parameter; a parameter the run saw left out is
       optional; an object literal used as a map is a `Record<string, any>`; an `isNaN` or `isFinite` argument that is
       not a number is converted as they convert it. A class is written only where it means the same (nothing calls the
       function without `new`, here or in an importer; nothing touches its prototype elsewhere or assigns it a static;
       nothing that runs before it can reach it); it assumes nothing lists its prototype's methods.
     - The program's entry gets a copy too: checks, measures and `build --profile` start from it.
     - A site whose objects were made by one class is typed by that class (two: their base when one extends the other
       in its module, else both, `A | B`), as the module can name it: its own declaration, an import's binding (a
       namespace's member), or a name an added `import type` brings in. A class's fields are typed from what the run
       saw its constructor and methods store in them. A local that held null is `T | null`; a result that sometimes
       answered null or undefined stays untyped, since callers written without a check would not type-check.
     - A variable holding an object literal is typed by what the run saw at the literal's keys (`{ sku: string; qty:
       number }`, `any` for a key it saw nothing typed at), and a class's list field by the objects it pushes into it.
     - A class's map (a field it sets to `{}` and writes by key) is typed by the values the run saw stored, when every
       such store in the module ran and all agreed: `Record<string, Plant | undefined>`, a key not stored reading
       undefined. A lookup the run saw find a value every time, where the value is used rather than tested, takes a
       `!` (`this.items[sku]!`). Where a typed value then meets code that reads it as there, the type check says so
       and the copy follows: a variable the run typed `Plant` takes `find(sku)`'s `Plant | null` with a `!` (what its
       type assumed), and an object read from or called (`find(sku)!.price`) takes one as JavaScript reads it (a
       TypeError either way). A `!` is dropped with the type it serves.
     - A field set to a merge over defaults (`util.extend({}, { lowStock: 3, currency: "EUR" }, options)`, or
       `Object.assign`) is typed by the defaults, `{ lowStock: number; currency: string }`, assuming what the merge
       lays over them holds only their keys, of their types. A merge function is the program's own when it copies the
       own properties of its later arguments onto its first (`target[key] = source[key]` in a for-in over each) and
       returns the first.
     - A list type stays inside the module: a typed list that untyped code holds throws when that code stores a
       non-number in it, and a list an untyped caller hands to a typed parameter becomes typed for the caller too.
       So a list is typed only where the module made it and it never leaves: not returned to, stored for or passed to
       code outside (the typed arrays' `from` and Math's functions excepted). Exported functions' lists, and lists
       read from their arguments, are typed only when every importer of the module is TypeScript. The report lists
       each list type left out and why.
     - `assistant.json` lists the copies, the types kept and dropped, the functions they type, and the modules left
       out with the reason.
   - `write`: the kept edits go into the codebase itself, never the fences. A file with uncommitted changes, or one
     outside version control, is refused unless `allowDirty` (`--allow-dirty`). `<out>/applied.patch` records exactly
     what was written.
10. **Report** (`report`: `true` writes `<out>/report.html` and opens it in the default browser with `open`,
    `xdg-open` or `start`, unless `CI` is set; `"write"` only writes it). One static file with no script and no
    network access, in light and dark. `<out>/assistant.json` holds the same record. Its sections:
    - **Summary:** dynamic sites as written and edited, coverage, functions reached, module states.
    - **What it did:** each step, with timings, the browser used and the coverage reached.
    - **What it found:** each module's state, sites and dynamic sites; the edits kept and dropped, and why.
    - **Gaps:** refusals grouped by code, with locations; fenced declarations; functions never reached; sites that saw
      more than one kind of value; errors while exploring.
    - **Benefit:** dynamic sites and refusals, as written and edited. No speed is claimed.
    - **Cost:** what was not measured says so; the run's time; edits to review; the assumptions the `assume` level
      made; what types from one run mean.

    Every number in the report is measured. Where nothing was measured, the report says so and gives no estimate.

Config: `report`, `apply`, `migrate` (`exact` by default, or `assume`), `allowDirty`, `partial`; the flags are
`--report [write]`, `--apply none|overlay|write`, `--migrate exact|assume`, `--allow-dirty` and `--no-partial`. Any of
`report`, `apply` or `migrate` runs the assistant.

## Measuring

Per framework page, the same driver times each op from the page's own reports (create, create-many, append, update,
swap, clear). It runs in three builds:

- JS;
- WasmGC;
- WasmGC with the profile.

A run records the machine's load average, and lanes alternate.

## Waves

- **A.**
  - Record build: coverage, value kinds at untyped parameters and operands, member sites, closures, call edges.
  - Generated page driver with the coverage-guided exploration loop, dump, translate, and the profile schema.
  - `profile: "auto"` in the compile; demo site built with it, and the ops A/B.
- **B.** Consumers:
  - typed clones from profiled parameters;
  - number shadows seeded from operands;
  - member guards from the recorded layouts.
- **C.** Adaptation (counted build, drop missing or cold guards, polymorphism report) and `migrate --profile`.
- **E.** Migration assistant (built in 0.4.0):
  - partial builds (refused declarations fence themselves);
  - profile edits through the migrate engine (parameters; returns and fields to come);
  - the before and after measure (dynamic sites and refusals; size and build time to come);
  - `report.html`;
  - `apply` overlay and write.
- **D.** Retire the V8-log scraper in favour of the compiler's own recording, if the recording matches it on the
  React graph workload.
