// The programmatic compiler: `import { compile } from "scriptw"`. Node only (the type checker is a native executable).
import fs from "node:fs";
import path from "node:path";
import { compilerDist } from "./compiler-dist.mjs";

// The package ships wasm-opt 133 as JavaScript and wasm only (vendor/binaryen-133/binaryen-version_133), not the native
// per-platform wasm-opt the repository fetches for darwin-arm64. The emitter refuses to fall back to wasm-opt.js
// silently where a native build exists, so the package asks for it; a caller's own setting wins.
process.env.SCRIPTC_WASMOPT_TOOL ??= "js";

/** The link contract's fields (docs/linking.md). */
const LINK_KEYS = ["namespace", "ffiModule", "imports", "memory", "allocator", "exports", "promising"];

/** The link contract `compile` takes (`link`, `--link`): the object, or the path of a JSON file holding it. Answers the
 * contract, or the reason it cannot be used. */
export function readLink(link) {
  let value = link;
  if (typeof link === "string") {
    try {
      value = JSON.parse(fs.readFileSync(path.resolve(link), "utf8"));
    } catch (e) {
      return { error: `link: cannot read ${link}: ${e.message}` };
    }
  }
  if (value === null || typeof value !== "object" || Array.isArray(value)) return { error: "link: must be an object, or the path of a JSON file holding one" };
  const unknown = Object.keys(value).filter((k) => !LINK_KEYS.includes(k));
  if (unknown.length) return { error: `link: unknown ${unknown.length === 1 ? "field" : "fields"} ${unknown.join(", ")} (the fields are ${LINK_KEYS.join(", ")})` };
  return { link: value };
}

/** Compiles `entry` to a WasmGC module at `options.outPath` (default: the entry with a `.wasm` extension). */
export async function compile(entry, options = {}) {
  const linked = options.link === undefined ? null : readLink(options.link);
  if (linked?.error) return { ok: false, diagnostics: [{ message: linked.error }] };
  const { compile: compileModule } = await import(new URL("index.js", compilerDist));
  const entryPath = path.resolve(entry);
  const outPath = path.resolve(options.outPath ?? entryPath.replace(/\.(m|c)?[jt]sx?$/, "") + ".wasm");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const r = await compileModule(entryPath, {
    outDir: path.dirname(outPath),
    outPath,
    outputKind: "wasmgc",
    release: options.release === true,
    ...(options.browser === true ? { browser: true } : {}),
    // A page program's dynamic values use the native WasmGC object model, the one UI packages written for WasmGC
    // (@scriptw/lui) and the framework builds compile with; `dynModel: "engine"` keeps them as engine values behind host
    // calls, for the smallest module. It has no effect without `browser`.
    ...(options.browser === true ? { dynModel: options.dynModel ?? "native" } : {}),
    // A page program's Math.sin, Math.cos and Math.tan are the page's own (the compiler's default for browser builds):
    // the bits the page's JavaScript gets, at the same cost for any argument. `hostMath: false` computes them in the
    // module instead, the same double on every engine.
    ...(options.browser === true && options.hostMath === false ? { hostMath: false } : {}),
    // Math.sin and Math.cos are the module's fast routines by default (within 2 ulp, and two at a time in SIMD lanes
    // inside number loops); `fastMath: false` keeps them exact.
    ...(options.fastMath === false ? { fastMath: false } : {}),
    // The `wasmgc` condition lets a package ship TypeScript source for compiled builds beside its JavaScript
    // (`"wasmgc": "./src/index.ts"`): that source is compiled into the module rather than run as npm JavaScript.
    conditions: ["wasmgc", ...(options.conditions ?? []).filter((c) => c !== "wasmgc")],
    // Named npm packages whose JavaScript is compiled into the module (the compiler's npm-static mode) instead of
    // loaded as npm JavaScript; a package it cannot take that way stays npm JavaScript (with a note) or fails the build.
    ...(options.compilePackages?.length ? { npmStatic: [...options.compilePackages] } : {}),
    // A compiled-in package's values are compiled objects, and the program usually types them `any` (a package's
    // declarations are not what its compiled JavaScript is typed from): with packages compiled in, the program's `any`
    // values are compiled values too, not page values, unless `nativeAny: false` asks for page values. `nativeAny: true`
    // asks for compiled values without packages: a program in plain JavaScript, whose JSDoc types are then not checked.
    ...(options.browser === true && nativeAnyOf(options, options.compilePackages) ? { experimentalTsNativeAny: true } : {}),
    // The package builds auto capabilities against the default (or given) targets: a compat variant only when a target
    // needs one and the program uses the feature that differs.
    // An intrinsics manifest (a path, or the object): substitutions in the compiled-in packages, checked at build time.
    ...(options.intrinsics === undefined ? {} : { intrinsics: typeof options.intrinsics === "string" ? path.resolve(options.intrinsics) : options.intrinsics }),
    // The migration rules as a build-time preprocessor: the sources compile with the rules' verified edits applied,
    // the files untouched, and <out>.migrate.json lists them. "exact" or "assume" (see `migrate` below).
    ...(options.migrate === undefined ? {} : { migrate: options.migrate }),
    // A partial build: refused code is fenced (it throws when reached) instead of failing the build; <out>.partial.json
    // lists the fences.
    ...(options.partial === true ? { partial: true } : {}),
    // A project-gen output directory: its overlay's typed copies are read in place of unchanged sources.
    ...(options.profile === undefined ? {} : { profile: path.resolve(options.profile) }),
    // An FFI manifest: the functions the program declares (`declare function f(...)`) that another module supplies.
    // Each call is a wasm import from the link's `ffiModule`; the manifest's native `libraries` are not read here.
    ...(options.ffi === undefined ? {} : { ffiProfilePath: path.resolve(options.ffi) }),
    // Linking with another wasm module (docs/linking.md): where the FFI imports, the memory and the allocator come from.
    ...(linked === null ? {} : { wasmLink: linked.link }),
    // Splitting the module by recorded runs: "record", or the recordings' files, first step first.
    ...(options.split === undefined ? {} : { experimentalColdSplit: options.split === "record" ? "record" : [options.split].flat().map((file) => path.resolve(file)).join(",") }),
    // Proving the split equal to the whole module before it is written (SC3030 when that is not shown).
    ...(options.proveSplit === true ? { experimentalSplitProof: true } : {}),
    // The command line's project-gen check (projectGenCheck below), between lowering and code generation.
    ...(options.check ? { onLowered: options.check.lowered } : {}),
    capabilities: options.capabilities ?? "auto",
    ...(options.targets === undefined ? {} : { targets: options.targets }),
  });
  if (!r.ok) {
    return {
      ok: false,
      ...(options.check ? { checkRefused: () => options.check.refused(r.diagnostics) } : {}),
      diagnostics: r.diagnostics.map((d) => {
        const file = d.loc?.file || undefined;
        const line = file === undefined ? undefined : lineOf(r.sourceTexts, file, d.loc.start);
        return {
          message: d.message,
          ...(d.code === undefined ? {} : { code: d.code }),
          ...(file === undefined ? {} : { file }),
          ...(line === undefined ? {} : { line }),
          ...(d.hint === undefined ? {} : { hint: d.hint }),
        };
      }),
    };
  }
  const a = r.artifact;
  return {
    ok: true,
    wasmPath: outPath,
    hostSidecarPath: `${outPath}.host.json`,
    capabilitiesPath: `${outPath}.capabilities.json`,
    capabilities: a.capabilities,
    variants: (a.variants ?? []).map((v) => ({ wasmPath: v.path, key: v.key, requires: v.requires })),
    ...(a.variants?.length > 1 ? { variantsPath: `${outPath}.variants.json` } : {}),
    explainCapabilities: a.explainCapabilities ?? [],
    substitutions: a.substitutions?.applied ?? [],
    substitutionWarnings: a.substitutions?.warnings ?? [],
    // The kernel lane (scriptw/kernel): the WGSL sidecars, and each kernel that stays on the CPU with its reason.
    ...(a.kernels ? { kernels: a.kernels } : {}),
    ...(r.partial ? { partial: r.partial } : {}),
    ...(r.overlay ? { overlay: r.overlay } : {}),
  };
}

/** Proves that a split build is the program built whole: `whole` is the file of the same build without `split`, `first` the
 * split build's first file, with the others beside it. Answers `{ proven: true }` with what was compared, or
 * `{ proven: false, reason }`. `compile`'s `proveSplit` does this within the build. */
export async function proveSplit(whole, first) {
  const { proveSplitFiles } = await import(new URL("backend/wasmgc/split-proof.js", compilerDist));
  return proveSplitFiles(path.resolve(whole), path.resolve(first));
}

/** The 1-based line of a source offset, when the source can be read. */
function lineOf(sourceTexts, file, offset) {
  if (typeof offset !== "number" || offset < 0) return undefined;
  let text = sourceTexts?.get?.(file);
  if (text === undefined) {
    try { text = fs.readFileSync(file, "utf8"); } catch { return undefined; }
  }
  let line = 1;
  for (let i = 0; i < offset && i < text.length; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

/** A diagnostic as one line: `file:line: code: message`, with the parts it has. */
export function formatDiagnostic(d) {
  const where = d.file === undefined ? "" : `${d.file}${d.line === undefined ? "" : `:${d.line}`}: `;
  return `${where}${d.code === undefined ? "" : `${d.code}: `}${d.message}${d.hint === undefined ? "" : `\n  hint: ${d.hint}`}`;
}

/** Whether a page build's `any` values are compiled values (`build`'s rule, which migrate and project-gen share). */
function nativeAnyOf(options, packages) {
  return (options.dynModel ?? "native") === "native" && (options.nativeAny ?? (packages?.length ?? 0) > 0);
}

/** Plans the migration rules over `entry`'s program (its own sources): each edit the rules propose, type-checked,
 * kept or not with why. `level` "exact" (the default) keeps the program's meaning; "assume" also allows edits that keep
 * it under a named assumption and may tighten static types. The program is checked as a build with the same options
 * checks it; without `browser`, one that uses the DOM is read as a page program. With `write: true` the kept edits are
 * written into the source files. Answers the plan, its text report, and the files written. */
export async function migrate(entry, options = {}) {
  const { planBuildMigration, formatMigration, writeMigration, measureMigration } = await import(new URL("index.js", compilerDist));
  // A package: its exports as a page program.
  const asPackage = await packageProject(entry, undefined, false);
  if (asPackage) {
    entry = asPackage.entry;
    options = { browser: true, nativeAny: true, ...options, compilePackages: [...new Set([...asPackage.packages, ...(options.compilePackages ?? [])])] };
  }
  const build = {
    conditions: ["wasmgc", ...(options.conditions ?? []).filter((c) => c !== "wasmgc")],
    ...(options.compilePackages?.length ? { npmStatic: [...options.compilePackages] } : {}),
    ...(nativeAnyOf(options, options.compilePackages) ? { experimentalTsNativeAny: true } : {}),
  };
  const plan = await planBuildMigration(path.resolve(entry), {
    level: options.level ?? "exact",
    ...(options.rules?.length ? { rules: [...options.rules] } : {}),
  }, { ...build, ...(options.browser === undefined ? {} : { browser: options.browser }), ...(options.dynModel === undefined ? {} : { dynModel: options.dynModel }) });
  // The compiler's own measure, before and after: refusals and dynamic sites in the lowered program (the type check
  // cannot see whether an edit made code less dynamic). Compiles twice, so it is asked for.
  const measure = options.measure === true
    ? await measureMigration(path.resolve(entry), plan, { ...build, ...(plan.browser ? { browser: true, dynModel: options.dynModel ?? "native", projectLib: true } : { experimentalTsNativeAny: false }) })
    : undefined;
  const written = options.write === true ? writeMigration(plan) : [];
  const report = formatMigration(plan, process.cwd()) + (measure
    ? `\ncompiler: refusals ${measure.before.refusals} -> ${measure.after.refusals}, dynamic sites ${measure.before.dynamicSites} -> ${measure.after.dynamicSites} in the program's own code (${measure.before.generatedSites} -> ${measure.after.generatedSites} in code the compiler generates)`
    : "");
  return { plan, report, written, ...(measure ? { measure } : {}) };
}

/** A package given where a program's entry goes, as a generated program; null for a source file. */
async function packageProject(entry, out, examples) {
  return (await import(new URL("profile/package-program.js", compilerDist))).packageProject(entry, out, examples);
}

/** The config with the program built as `build` builds it: with packages compiled in, `any` values are compiled values. */
async function projectGenConfig(config, log = () => {}) {
  const asPackage = await packageProject(config.entry, config.out, true);
  if (asPackage) {
    const { packages, examples, ...program } = asPackage;
    log(`project-gen: the package ${program.package}, ${examples} examples${packages.length ? `, compiled in: ${packages.join(", ")}` : ""}`);
    config = { ...config, ...program, compile: { nativeAny: true, ...config.compile, npmStatic: [...new Set([...packages, ...(config.compile?.npmStatic ?? [])])] } };
  }
  const { nativeAny, ...compileOptions } = config.compile ?? {};
  const native = nativeAnyOf({ ...compileOptions, nativeAny }, compileOptions.npmStatic);
  return { ...config, compile: { ...(native ? { experimentalTsNativeAny: true } : nativeAny === false ? { experimentalTsNativeAny: false } : {}), ...compileOptions } };
}

/** scriptw project-gen --ui: project-gen as a local single-page app (docs/profile-pipeline.md, "The app"), served on
 * 127.0.0.1 until the process ends. `start` fills its first step (mode "entry" or "linked", entry, linkedFile or
 * linkedText, nativeAny, compilePackages, out, level, budgetMs, types), `scope` the part it starts from. Its runs and
 * checks are projectGen's and projectGenDryRun's. Answers { url, close }; `open` opens the url in the default browser. */
export async function projectGenUi(start, scope = {}, options = {}) {
  const { startProjectGenUi } = await import(new URL("profile/ui-server.js", compilerDist));
  const log = options.log ?? (() => {});
  const ui = await startProjectGenUi({
    cwd: process.cwd(), start, scope, ...(options.port ? { port: options.port } : {}), log,
    hooks: { run: (config, say) => projectGen(config, { force: true, log: say }), dryRun: (config) => projectGenDryRun(config), readLinked },
  });
  if (options.open) (await import(new URL("profile/assistant.js", compilerDist))).openInBrowser(ui.url);
  return ui;
}

/** project-gen's linked mode (docs/profile-pipeline.md): the `linked` config of an app that ships as several linked WasmGC
 * pieces, its paths taken from `base` (the directory of the file that holds it), checked. Throws with what is wrong. */
export async function readLinked(linked, base) {
  const { resolveLinked } = await import(new URL("profile/linked.js", compilerDist));
  return resolveLinked(linked, base);
}

/** scriptw project-gen: runs the program (a record build of it, explored in the installed Chrome until coverage stops
 * growing) and writes what it saw into the target directory, as the build's `profile` reads it. `config` is the
 * project-gen config (entry, out, deps, include, exclude, page, explore, compile); a run whose config and inputs are
 * unchanged does nothing unless `force`. Answers the result: whether it was up to date, the files written, the report. */
export async function projectGen(config, options = {}) {
  const { runProjectGen } = await import(new URL("index.js", compilerDist));
  const log = options.log ?? ((line) => console.error(line));
  return runProjectGen(await projectGenConfig(config, log), { ...(options.force ? { force: true } : {}), log });
}

/** The project-gen check a command-line build runs when it was not given project-gen's results: between lowering and code
 * generation it warns about a mostly untyped program, or after a refused build about many refused places, with the
 * command to run. `skip` stops it for this program (kept in the build cache), `check` brings it back. Answers null when
 * skipped, else the two hooks. */
export async function projectGenCheck(entry, options) {
  const { projectGenCheck: start } = await import(new URL("profile/check.js", compilerDist));
  return start(path.resolve(entry), options);
}

/** scriptw project-gen --dry-run: what project-gen would work on, from one lowering of the program: no browser, nothing
 * written. Answers the findings as lines, and whether a build would recommend project-gen. */
export async function projectGenDryRun(config) {
  const { dryRunProjectGen } = await import(new URL("profile/check.js", compilerDist));
  return dryRunProjectGen(await projectGenConfig(config));
}

/** scriptw project-gen --electron: an Electron app whose own code ships compiled. Every layer (the main process, its
 * utility processes and worker threads, each window's preload and each page's scripts) is compiled to a WasmGC module,
 * and `config.out` (default <app>/.scriptw/electron) is the app to package: generic loaders where the app expects each
 * layer's script, the modules, the host runtime, the pages and a package.json; scriptw-electron.json lists what is left
 * as JavaScript. `config` is { app, main?, out?, layers?, electron?, compile?, partial?, hostModules? }. */
export async function electronGen(config, options = {}) {
  const { runElectronGen } = await import(new URL("index.js", compilerDist));
  const compileOptions = { ...config.compile };
  if (compileOptions.compilePackages?.length) { compileOptions.npmStatic = [...compileOptions.compilePackages]; delete compileOptions.compilePackages; }
  return runElectronGen({ ...config, compile: compileOptions }, { log: options.log ?? ((line) => console.error(line)) });
}

/** scriptw project-gen --electron --native: the whole Electron app compiled into one native executable on scriptw's own
 * host (the LLVM backend linked with the native Electron host, scriptc-electron-host): no Electron, Chromium or Node at
 * run time, each window's page on the host's Blitz document. `config.out` (default <app>/.scriptw/electron-native) holds
 * the executable, the pages and scriptw-electron.json. `config` is electronGen's, plus { hostLib?, hostLinkArgs?, name?,
 * wasmJit? }. */
export async function electronNativeGen(config, options = {}) {
  const { runElectronNativeGen } = await import(new URL("index.js", compilerDist));
  const compileOptions = { ...config.compile };
  if (compileOptions.compilePackages?.length) { compileOptions.npmStatic = [...compileOptions.compilePackages]; delete compileOptions.compilePackages; }
  return runElectronNativeGen({ ...config, compile: compileOptions }, { log: options.log ?? ((line) => console.error(line)) });
}

/** scriptw install-browser: Chrome for Testing (or with `shell`, chrome-headless-shell) for this platform, downloaded
 * into the scriptw browser cache and pinned for project-gen. `version` names one (a prefix such as "143" takes that
 * major's last); otherwise the Stable channel's. With `dryRun`, answers what it would fetch and downloads nothing. */
export async function installBrowser(options = {}) {
  const { planInstall, install } = await import(new URL("profile/browser.js", compilerDist));
  const plan = await planInstall({ ...(options.shell ? { shell: true } : {}), ...(options.version ? { version: options.version } : {}) });
  if (options.dryRun) return { plan };
  return { plan, browser: await install(plan, options.log ?? ((line) => console.error(line))) };
}
