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
  1. record build      the program, built to observe (temporary)
  2. generated page    the elements the program looks up by id (or the config's page), and a loader
  3. explore           in the installed Chrome over the DevTools pipe; the loop runs inside the page, to saturation
  4. decide            per site, the type it always saw (int32 joins number), else the kinds it saw
  5. write             <out>/profile.json, <out>/deps/<package>.json, report.json, project-gen.json (the manifest)
```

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
- `project-gen --dry-run` prints the counts and writes nothing.
- A native executable restored from the build cache lowers nothing, so it is not checked.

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

- `entry`, `out` (default `.scriptw/gen` beside the entry);
- `deps`: node_modules code as its own profile per package (`separate`, the default), inside `profile.json`
  (`inline`), or not at all (`exclude`). Packages are told by path (`node_modules/<pkg>/`), or in a bundle by esbuild's
  `// node_modules/<pkg>/...` module comments;
- `include`, `exclude`: project-relative path prefixes;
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
       A copy with other errors as it is leaves the module out, with the first error.
     - A module with top-level `let` or `var` gets no copy.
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
