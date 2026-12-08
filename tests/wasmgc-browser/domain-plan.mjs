// Which browser-gate fixtures share a compiled program, and the programs they share (domain-gate.mjs).
//
// A domain program is one generated entry beside the fixtures that runs a list of cases in order:
//
//   console.log("\u001e@@gate-case <name>@@");
//   try { await import("./<name>.ts"); } catch { console.log("\u001e@@gate-threw@@"); }
//   await __gateSettle();
//
// Each case is its fixture file, unchanged, evaluated by a literal dynamic import. __gateSettle (gate-domain.mjs, a
// preload of both runs, "the page") resolves once the case's microtasks and timers have run, so a case's asynchronous
// output stays in its own frame. One Node run and one compiled run of the entry are compared frame by frame, and each
// frame must also equal the case's own Node output alone: a case whose output depends on its neighbours is judged alone.
//
// A case joins a domain only where nothing makes its verdict depend on being the program: the reasons are listed in
// soloReason below and reported by the gate. Cases with the same extra compile options share domains; the domain is
// chosen by name and content (domainOf), and a domain larger than the size limit is split into stable buckets by name.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { lanesOf } from "./gate-check.mjs";
import { LOCAL_PACKAGES, importClosure } from "./gate-cache.mjs";

export const CASE_MARK = "\u001e@@gate-case ", MARK_END = "@@", THREW = "\u001e@@gate-threw@@";
export const DOMAIN_PREFIX = ".gate-domain-";

/** Source that can leave work for later: a promise, an async function, a dynamic import, a timer, the job queue, a
 * message, an event listener, a fetch, a worker, a finalizer. A case whose import closure holds none of it does all its
 * work while its module evaluates: it is "synchronous", and shares a synchronous domain, whose entry imports its cases
 * statically and so adds to the program no promise, no async function, no dynamic import and no untyped value (the
 * async runtime's types exist in a program only when something asks for them: a domain whose entry awaits would hide
 * a case's bug that shows only in a program without them, as queue-microtask-no-promises did). Read loosely (a word in
 * a comment or a type counts): a synchronous case taken for asynchronous only shares an asynchronous domain, and one
 * that leaves work for later after all prints it into a later frame, which Node's merged run shows, so it goes alone. */
export const ASYNC_SOURCE = /\basync\b|\bawait\b|\bPromise\b|\.then\s*\(|\bimport\s*\(|\bqueueMicrotask\b|\bset(?:Timeout|Interval|Immediate)\b|\bnextTick\b|\brequest(?:AnimationFrame|IdleCallback)\b|\bMessageChannel\b|\bpostMessage\b|\baddEventListener\b|\bfetch\s*\(|\bWorker\b|\basyncIterator\b|\bFinalizationRegistry\b|\bWeakRef\b|\bwaitAsync\b/;
export const isSyncSource = (text) => !ASYNC_SOURCE.test(text);
/** Whether a case is synchronous: no source of its import closure can leave work for later (ASYNC_SOURCE), and every
 * import resolves to a file it reads or to a package (a computed import() or an unresolved one does not). A package's
 * code is not read: one that leaves work for later shows it as the case's does (above). */
export function syncCase(file) {
  const { files, open } = importClosure(file);
  if (open.some((o) => o !== "package import" && !o.startsWith(LOCAL_PACKAGES))) return false;
  return files.filter((f) => /\.[cm]?[jt]sx?$/.test(f)).every((f) => isSyncSource(fs.readFileSync(f, "utf8")));
}
/** Whether source has an async function or an await, comments aside (an asynchronous domain's entry brings both). */
export const usesAsyncFunctions = (text) => /\basync\b|\bawait\b/.test(text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, ""));

// Patterns of source that reach outside the case's own module: the process outcome, globals, prototypes, the module graph.
const GLOBAL_EFFECTS = [
  [/\bprocess\s*\.\s*(exit|exitCode|on|once|emitWarning|abort|kill)\b/, "sets or watches the process outcome"],
  [/\b(?:Object|Array|String|Number|Boolean|Function|Promise|Map|Set|WeakMap|WeakSet|Symbol|Error|RegExp|Date|BigInt|Iterator|ArrayBuffer|DataView|(?:Ui|I)nt(?:8|16|32)Array|Float(?:16|32|64)Array|Uint8ClampedArray|Big(?:Ui|I)nt64Array)\s*\.\s*prototype\s*(?:\.\s*\w+|\[[^\]]+\])\s*=[^=]/, "patches a built-in prototype"],
  [/\b(?:globalThis|window|self|global)\s*(?:\.\s*\w+|\[[^\]]+\])\s*=[^=]/, "writes a global"],
  [/\bObject\s*\.\s*(?:defineProperty|defineProperties|setPrototypeOf|assign)\s*\(\s*(?:globalThis|window|self|global|\w+\s*\.\s*prototype)\b/, "patches a global or prototype"],
  [/\bdelete\s+(?:globalThis|window|self|global)\b/, "deletes a global"],
  [/\bimport\.meta\b/, "reads import.meta (the entry's identity)"],
  [/\b(?:Error\.stackTraceLimit|Error\.captureStackTrace|Error\.prepareStackTrace)\b/, "changes error stacks"],
];

/** Why a case is judged alone in this lane (a short reason for the summary), or null when it may share a domain.
 * `oracle` is the case's own Node run; `helpers` is the source of its relative imports (for the global-effects scan);
 * `pinned` the reason domain-alone.json gives for this case and lane (pinnedAlone); `learned` a local run's finding;
 * `libraries` the intrinsic libraries (by their @scriptc-intrinsics pragma) the case's imports reach. */
export function soloReason(L, name, src, { oracle, helpers = "", learned, pinned, libraries = [] }) {
  if (name.endsWith(".d")) return "a declaration file";
  if (pinned) return `kept alone (domain-alone.json): ${pinned}`;
  if (/^\/\/ @refuse: /m.test(src)) return "compile-time refusal (@refuse)";
  const defect = /^\/\/ @known-defect\(([^)]*)\): /m.exec(src);
  if (defect && lanesOf(L, defect[1])) return "known defect in this lane (must fail alone)";
  if (/^\/\/ @profile: /m.test(src)) return "declared profile divergence (its own expected output)";
  if (L.dynModel === "native" && /^\/\/ @native-refuses: /m.test(src)) return "declared native refusal (its own expected output)";
  if (L.strictRelease && /^\/\/ @release-refuses: /m.test(src)) return "strict release refusal";
  if (/^\/\/ @world: /m.test(src)) return "own world (@world)";
  if (/^\/\/ @needs-jsdom: /m.test(src)) return "real DOM (@needs-jsdom)";
  if ([...src.matchAll(/^\/\/ @hits(?:\(([^)]*)\))?: /gm)].some((m) => lanesOf(L, m[1]))) return "fast-path coverage (@hits) is counted per program";
  if (/from\s+["'][^"']+\.(?:tsx|jsx)["']/.test(src)) return "JSX oracle (tsx loader)";
  // npmStatic package lists do not: a domain compiles the union of its cases' lists (domainOptions), and a case's
  // packages are its own.
  const options = /^\/\/ @options: (.+)$/m.exec(src)?.[1];
  if (options && /"wasmLink"|"experimentalJsSpecialize"|"projectConfig"|"npmStatic"\s*:\s*"auto"/.test(options)) return "own compile world (@options with wasmLink, a profile, a project or npmStatic auto)";
  // Intrinsic libraries are recognized per program, and the math library switches the whole program: importing it makes
  // every Math call the strict routines (backend/wasmgc/emitter.ts strictMath), so beside it a neighbour's fastMath sin
  // and cos are no longer tested (math-fast-trig beside math-intrinsics-port).
  if (libraries.length) return `imports an intrinsic library (${libraries.join(", ")}), recognized per program`;
  if (!oracle) return "no Node oracle";
  if (oracle.outcome !== "exit:0") return `exits ${oracle.outcome} alone (uncaught error or exit code)`;
  for (const [re, why] of GLOBAL_EFFECTS) if (re.test(src) || re.test(helpers)) return why;
  // An asynchronous domain's entry awaits each case's import(): its program has the async runtime (promises, async
  // functions, the job queue's types), which a case that leaves work for later without an async function may lack
  // alone. Beside it, a bug of that program shape would not show (queue-microtask-no-promises).
  if (!isSyncSource(`${src}\n${helpers}`) && !usesAsyncFunctions(`${src}\n${helpers}`)) return "leaves work for later without an async function (a domain's awaiting entry would add the async runtime its own program lacks)";
  if (/^\s*(?:export\s+)?(?:declare\s+global|declare\s+module)\b/m.test(src)) return "declares globals or modules";
  if (learned) return learned;
  return null;
}

/** The cases each fixture directory's domain-alone.json (beside the directory) keeps alone: Map(name -> { lanes, why }).
 * The file is the record of cases found to behave differently in a domain program than alone (an interaction, a
 * merged compile that fails, or a fast path the merge changes: domain-hits.mjs). Its shape:
 *   { "<case>": { "lanes": ["engine", "native", ...] or ["*"], "why": "<what was found>" } } */
export function pinnedAlone(fixtureDirs) {
  const pins = new Map();
  for (const dir of fixtureDirs) {
    const file = path.join(path.dirname(dir), "domain-alone.json");
    if (!fs.existsSync(file)) continue;
    for (const [name, pin] of Object.entries(JSON.parse(fs.readFileSync(file, "utf8")))) pins.set(name, pin);
  }
  return pins;
}
/** The reason a pin gives for a lane (its lane names are the gate's: engine, native, native-any, native-sim), or null. */
/** The reason a pin gives for lane L: its lanes name the lane, "*" every lane; "native-any" covers the production lane
 * (the native-any model with the shipping recipe), "production" that lane alone. */
export const pinFor = (pin, L) => (pin && (pin.lanes.includes("*") || pin.lanes.includes(L.lane) || (L.production && pin.lanes.includes("production"))) ? pin.why : null);

// Domains: the first rule whose name pattern matches, else the first whose content pattern matches, else misc.
// Every new fixture lands in one of them with no list to edit.
const DOMAINS = [
  ["npm", /^(npm|libs|pkg|package|cjs|esm|module|cycle|import|export|reexport|namespace)-/, null],
  ["page", /^(page|host|audit|world|dom|view|paged|structured|web|fetch|url|blob|canvas|gpu|event|timer)-/, /\baudit[A-Z]\w*\(|\bdocument\.|\bwindow\./],
  ["generators", /^(generator|generators|iter|iterator|yield)-/, /\bfunction\s*\*|\byield\b/],
  ["async", /^(promise|async|await|then|microtask|queue)-/, /\bawait\b|\basync\b|\bPromise\b|\.then\(/],
  ["classes", /^(class|interface|instanceof|private|ctor|super|static|abstract|accessor|getter|setter|method|proto)-/, /^\s*(?:export\s+)?(?:abstract\s+)?class\s/m],
  ["closures", /^(closure|fn|func|function|arrow|callback|bound|bind|this|capture|hof)-/, /=>\s*\{?|\bfunction\b/],
  ["strings", /^(string|str|regex|regexp|template|stringify|json|text|char|unicode|utf|format|locale|intl)-/, /\.(?:split|slice|substring|replace|padStart|charCodeAt|toUpperCase|match)\(|\bJSON\./],
  ["numbers", /^(num|number|int|float|math|bigint|i32|f64|f32|date|arith|bit)-/, /\bMath\.|\bNumber\.|\bBigInt\b/],
  ["arrays", /^(array|arr|typed|tuple|spread|dataview|buffer|ta|slice|sort|list|vec)-/, /\bnew\s+(?:Float|Int|Uint|Big)\w*Array\b|\[\.\.\./],
  ["records", /^(record|records|union|tu|lit|optional|object|obj|map|set|keys|enum|tagged|literal|dict|shape)-/, /\binterface\s|\btype\s+\w+\s*=/],
  ["untyped", /^(dyn|js|any|untyped|checked|unknown)-/, /from\s+["']\.[^"']*\.js["']/],
];
/** Every domain name a selection can give (domain-gate.mjs --domain). */
export const DOMAIN_NAMES = [...DOMAINS.map(([d]) => d), "misc"];
export function domainOf(name, src) {
  for (const [d, re] of DOMAINS) if (re.test(name)) return d;
  for (const [d, , content] of DOMAINS) if (content && content.test(src)) return d;
  return "misc";
}

/** A case's @options. */
export const optionsOf = (src) => JSON.parse(/^\/\/ @options: (.+)$/m.exec(src)?.[1] ?? "{}");

/** What cases must share to share a domain: their @options, where an npmStatic package list counts only as present. */
export function optionsKeyOf(src) {
  const { npmStatic, ...rest } = optionsOf(src);
  return JSON.stringify({ ...rest, ...(Array.isArray(npmStatic) ? { npmStatic: "lists" } : npmStatic !== undefined ? { npmStatic } : {}) });
}

/** The options a program of these cases (their sources) compiles with: the options they share, and the union of their
 * npmStatic package lists. */
export function domainOptions(srcs) {
  const all = srcs.map(optionsOf);
  const packages = [...new Set(all.flatMap((o) => (Array.isArray(o.npmStatic) ? o.npmStatic : [])))].sort();
  const { npmStatic, ...rest } = all[0] ?? {};
  return { ...rest, ...(packages.length ? { npmStatic: packages } : npmStatic !== undefined ? { npmStatic } : {}) };
}

const bucketOf = (name, k) => parseInt(createHash("sha256").update(name).digest("hex").slice(0, 8), 16) % k;

/** Domains of one lane from its eligible cases ({ name, file, src, optionsKey: optionsKeyOf(src) }): grouped by fixture
 * directory, extra options and domain, then split into ceil(n / maxSize) buckets by a hash of the name (adding a fixture moves no other).
 * `dirTag(dir)` names the directory in the domain's id (ids must be unique: the id names the domain's files). */
export function planDomains(L, cases, { maxSize, dirTag = () => "" }) {
  const groups = new Map();
  for (const c of cases) {
    // Synchronous cases (c.sync, isSyncSource over the case's import closure) never share a domain with the others.
    const key = JSON.stringify([path.dirname(c.file), c.optionsKey, domainOf(c.name, c.src), !!c.sync]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  const domains = [];
  for (const [key, list] of [...groups].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const [dir, optionsKey, domain, sync] = JSON.parse(key);
    const k = Math.max(1, Math.ceil(list.length / maxSize));
    for (let b = 0; b < k; b++) {
      const members = list.filter((c) => bucketOf(c.name, k) === b).sort((x, y) => (x.name < y.name ? -1 : 1));
      if (!members.length) continue;
      const optTag = optionsKey === "{}" ? "" : `-o${createHash("sha256").update(optionsKey).digest("hex").slice(0, 6)}`;
      // Unique within the lane: the directory's tag (dirTag), the domain, the options, synchronous ("s") or not, the bucket.
      const id = `${L.laneTag}-${dirTag(dir)}${domain}${optTag}${sync ? "-s" : ""}-${b + 1}of${k}`;
      domains.push({ id, lane: L.laneTag, engine: L.dynModel === "engine", sync, domain, dir, optionsKey, extraOptions: domainOptions(members.map((c) => c.src)), cases: members.map((c) => c.name) });
    }
  }
  return domains;
}

/** What a domain's split depends on: its cases and their sources (`hashOf(name)`). An earlier run's split is reused
 * only for the same cases with the same sources. */
export function domainInput(d, hashOf) {
  return createHash("sha256").update(JSON.stringify(d.cases.map((n) => [n, hashOf(n)]))).digest("hex").slice(0, 16);
}

/** Planned domains, with each one an earlier run had to split replaced by the parts that compiled then (`splits`:
 * domain id -> { input, parts }, recorded by domain-gate.mjs). The parts are still domains, judged the same way (a part
 * that fails now splits again); cases in no part (sent alone then) share one more part, or go alone when one is left.
 * Every domain keeps its planned id as `root`. Returns { domains, alone, reused }. */
export function applySplits(domains, splits, hashOf) {
  const out = [], alone = [];
  let reused = 0;
  for (const d of domains) {
    const s = splits[d.id];
    if (!s || s.input !== domainInput(d, hashOf)) { out.push({ ...d, root: d.id }); continue; }
    reused++;
    const inDomain = new Set(d.cases), placed = new Set();
    const parts = s.parts.map((p) => p.filter((n) => inDomain.has(n) && !placed.has(n) && placed.add(n)));
    const rest = d.cases.filter((n) => !placed.has(n));
    if (rest.length > 1) parts.push(rest);
    else if (rest.length === 1) alone.push({ name: rest[0], why: "the only case of its domain (an earlier run's split)" });
    for (const part of parts) {
      if (part.length > 1) out.push({ ...d, id: `${d.id}-p${createHash("sha256").update(part.join(",")).digest("hex").slice(0, 6)}`, cases: part, root: d.id });
      else if (part.length === 1) alone.push({ name: part[0], why: "the only case of its domain (an earlier run's split)" });
    }
  }
  return { domains: out, alone, reused };
}

/** The entry file of a domain, written beside its cases. */
export function domainEntryPath(d) {
  return path.join(d.dir, `${DOMAIN_PREFIX}${d.id}.ts`);
}
/** The module that prints a case's frame marker in a synchronous domain, written once beside the fixtures (and
 * shared by every domain of the case, in any lane). */
export function caseMarkPath(dir, name) {
  return path.join(dir, `${DOMAIN_PREFIX}mark-${name}.ts`);
}
function writeIfChanged(file, text) {
  // Rewritten only when it changes (the TypeScript host watches the directory and the files it read), and whole: a
  // worker beside this one may be reading it.
  if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === text) return;
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

/** A domain's entry. A synchronous domain (d.sync) imports, in order, each case's marker module and the case: module
 * evaluation runs them one after the other, and the program holds only what its cases bring. Any other domain awaits
 * each case's dynamic import, catching what it throws, and waits until it has left nothing pending. */
export function writeDomainEntry(d) {
  const entry = domainEntryPath(d);
  if (d.sync) {
    const lines = [`// Generated by domain-gate.mjs for the ${d.lane} lane (domain ${d.id}): each case is its fixture, imported in order after the module that prints its marker. Not a fixture.`];
    for (const name of d.cases) {
      const mark = caseMarkPath(d.dir, name);
      writeIfChanged(mark, `// Generated by domain-gate.mjs: the frame marker of ${name} in a synchronous domain. Not a fixture.\nconsole.log(${JSON.stringify(`${CASE_MARK}${name}${MARK_END}`)});\nexport {};\n`);
      lines.push(`import ${JSON.stringify(`./${path.basename(mark)}`)};`, `import ${JSON.stringify(`./${name}.ts`)};`);
    }
    lines.push("export {};", "");
    writeIfChanged(entry, lines.join("\n"));
    return entry;
  }
  const lines = [
    `// Generated by domain-gate.mjs for the ${d.lane} lane (domain ${d.id}): each case is its fixture, run in order and framed by name. Not a fixture.`,
    // The engine dyn model compiles no page function value of a typed signature; there the barrier is an untyped page
    // value. The native lanes call it typed, so no untyped value enters a program its cases do not bring.
    d.engine ? "declare const __gateSettle: any;" : "declare function __gateSettle(): Promise<void>;",
  ];
  for (const name of d.cases) {
    lines.push(`console.log(${JSON.stringify(`${CASE_MARK}${name}${MARK_END}`)});`);
    lines.push(`try { await import(${JSON.stringify(`./${name}.ts`)}); } catch { console.log(${JSON.stringify(THREW)}); }`);
    lines.push("await __gateSettle();");
  }
  lines.push("export {};", "");
  writeIfChanged(entry, lines.join("\n"));
  return entry;
}

/** Splits a run's stdout into { before, frames: Map(name -> text), order: [names] }. */
export function splitFrames(stdout) {
  const parts = (stdout ?? "").split(CASE_MARK);
  const frames = new Map(), order = [];
  for (const part of parts.slice(1)) {
    const end = part.indexOf(`${MARK_END}\n`);
    if (end < 0) continue;
    const name = part.slice(0, end);
    frames.set(name, part.slice(end + MARK_END.length + 1));
    order.push(name);
  }
  return { before: parts[0], frames, order };
}

/** Removes the domain entries a previous run left beside the fixtures. */
export function cleanDomainEntries(dirs) {
  for (const dir of dirs) for (const f of fs.readdirSync(dir)) if (f.startsWith(DOMAIN_PREFIX)) fs.rmSync(path.join(dir, f), { force: true });
}
