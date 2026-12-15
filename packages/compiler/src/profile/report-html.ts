/* project-gen's report page (docs/profile-pipeline.md, "Migration assistant"): one static HTML file, no network, from the
 * run's own record. It says what the run did, what it found, what is left, and what the typed result gains and costs.
 * Every number comes from the record; a section with nothing measured says so instead of estimating. Its one script is
 * the scope picker: the program's files as a tree with a checkbox per file and folder, which writes the `--include` for
 * the next run and a scope file (profile/scope.ts). Without script the page reads the same, less the picker. */
import type { RefusalReport } from "./refusals.js";
import { inScope, scopeTree, selectionPrefixes, type ScopeFile } from "./scope.js";

export type ModuleState = "static" | "dynamic" | "fenced" | "excluded";

/** dynamicSites: the program's own (a place in its source); generatedSites: those of the code the compiler generates
 * (dispatchers and helpers), counted apart. */
export interface MeasuredBuild { ok: boolean; refusals: number; dynamicSites: number; generatedSites?: number; wasmBytes?: number; compileMs?: number }

export interface AssistantReport {
  entry: string;
  out: string;
  /** ISO time of the run. */
  when: string;
  level: "exact" | "assume";
  apply: "none" | "overlay" | "write";
  exploration: { actions: number; coverage: number; startCoverage: number; sites: number; functions: number; reached: number; stopped: string; browser: string; seed?: number; ms: number };
  steps: { action: string; target: string; gain: number; coverage: number }[];
  ms: { record: number; explore: number; edits?: number; measure?: number; total: number };
  profile: { sites: number; typed: number; polymorphic: { file: string; fn: string; name: string; kinds: string[] }[] };
  modules: { file: string; pkg: string | null; state: ModuleState; sites: number; dynamicSites: number; fenced: { line: number; code: string; message: string }[]; reason?: string }[];
  /** TypeScript copies of JavaScript modules (profile/ts-copy.ts): the types kept and dropped, the functions they type,
   * and the list types the limits left out. */
  copies?: { file: string; as: string; functions: string[]; withheld?: true; kept: { line: number; rule: string; text: string }[]; dropped: { line: number; rule: string; reason: string }[]; left: string[];
    /** The copy's own rewrites (ES5 classes as classes, `arguments` as a rest parameter, optional parameters), one per kind and place. */
    rewrites?: { line: number; rule: string; text: string }[];
    classes?: { name: string; line: number; base?: string; methods: string[]; fields: string[] }[] }[];
  copiesLeftOut?: { file: string; why: string }[];
  edits: { kept: { file: string; line: number; rule: string; text: string }[]; dropped: { file: string; line: number; rule: string; reason: string }[]; assumptions: string[] };
  /** `pieces`: a linked app's pieces (profile/linked.ts), each measured as it builds; before and after add them up. */
  measure: { before: MeasuredBuild; after: MeasuredBuild; pieces?: { name: string; before: MeasuredBuild; after: MeasuredBuild }[] } | null;
  /** Set when no edit was applied because none lowered the program's dynamic sites: why, how many were planned, and
   * what the program measured with them. `measure.after` is then the program as written. */
  withheld?: { reason: string; edits: number; copies: number; measured: { dynamicSites: number; refusals: number } };
  /** The part of the program the run worked on (profile/scope.ts): its prefixes, and the dynamic sites inside and
   * outside it, as written and edited. */
  scope?: { include: string[]; exclude: string[]; before: number; after: number; outsideBefore: number; outsideAfter: number };
  refusals: { code: string; message: string; hint?: string; locations: string[] }[];
  unreached: string[];
  /** What apply did: overlay files written, files edited, the patch, files refused (uncommitted changes). */
  applied: { overlay: string[]; written: string[]; patch?: string; refused: { file: string; reason: string }[]; stale: string[] };
  errors: string[];
}

const esc = (s: unknown): string => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const n = (x: number): string => x.toLocaleString("en-US");
const pct = (a: number, b: number): string => (b > 0 ? `${((100 * a) / b).toFixed(1)}%` : "n/a");
const kb = (b: number | undefined): string => (b === undefined ? "not measured" : `${(b / 1024).toFixed(1)} KB`);
const ms = (x: number | undefined): string => (x === undefined ? "not measured" : x < 1000 ? `${Math.round(x)} ms` : `${(x / 1000).toFixed(1)} s`);
const delta = (a: number | undefined, b: number | undefined, unit: (x: number) => string): string => {
  if (a === undefined || b === undefined) return "";
  const d = b - a;
  return d === 0 ? "no change" : `${d < 0 ? "−" : "+"}${unit(Math.abs(d))}`;
};
const STATE_TEXT: Record<ModuleState, string> = {
  static: "typed throughout: no dynamic sites left",
  dynamic: "compiles through the dynamic model",
  fenced: "compiles; some declarations are runtime fences",
  excluded: "left out",
};

/** A gauge: a build's dynamic sites, as a share of the program as written (the longer bar is the more dynamic build). */
function gauge(label: string, sites: number, base: number): string {
  const share = base > 0 ? Math.min(1, sites / base) : 0;
  return `<div class="gauge"><div class="gauge-label">${esc(label)}</div><div class="bar"><span style="width:${(share * 100).toFixed(1)}%"></span></div><div class="gauge-value">${n(sites)} <small>dynamic sites${base > 0 && sites !== base ? ` (${pct(sites, base)} of as written)` : ""}</small></div></div>`;
}

const pageHead = (entry: string): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>project-gen: ${esc(entry)}</title>
<style>
:root { color-scheme: light dark; --fg: #1d1f24; --muted: #5d6470; --line: #e3e5ea; --bg: #fff; --panel: #f6f7f9; --accent: #3b6fd8; --ok: #2f8a4c; --warn: #b7791f; --bad: #c0392b; }
@media (prefers-color-scheme: dark) { :root { --fg: #e6e8ec; --muted: #9aa1ad; --line: #2c3038; --bg: #15171b; --panel: #1c1f25; --accent: #7aa2ff; --ok: #5cc184; --warn: #e0b050; --bad: #ef6f61; } }
* { box-sizing: border-box; }
body { margin: 0; font: 15px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--fg); background: var(--bg); }
main { max-width: 1040px; margin: 0 auto; padding: 32px 24px 80px; }
header { border-bottom: 1px solid var(--line); padding-bottom: 16px; margin-bottom: 8px; }
header h1 { margin: 0 0 4px; font-size: 22px; }
header p { margin: 0; color: var(--muted); }
nav { display: flex; gap: 16px; flex-wrap: wrap; margin: 12px 0 0; font-size: 14px; }
nav a { color: var(--accent); text-decoration: none; }
h2 { font-size: 18px; margin: 36px 0 10px; }
h3 { font-size: 15px; margin: 22px 0 8px; }
.lede { font-size: 16px; }
.note, small, .hint { color: var(--muted); }
code { font: 13px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; }
table { width: 100%; border-collapse: collapse; margin: 8px 0 16px; font-size: 14px; }
th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
th { color: var(--muted); font-weight: 600; }
.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
details { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 8px 12px; margin: 8px 0; }
summary { cursor: pointer; }
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; margin: 16px 0; }
.tile { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 12px; }
.tile b { display: block; font-size: 20px; font-variant-numeric: tabular-nums; }
.tile span { color: var(--muted); font-size: 13px; }
.gauges { display: grid; gap: 10px; margin: 16px 0; }
.gauge { display: grid; grid-template-columns: 90px 1fr 260px; align-items: center; gap: 12px; }
.bar { height: 10px; background: var(--panel); border: 1px solid var(--line); border-radius: 5px; overflow: hidden; }
.bar span { display: block; height: 100%; background: var(--accent); }
.gauge-value { font-variant-numeric: tabular-nums; }
.pill { font-size: 12px; padding: 1px 8px; border-radius: 10px; border: 1px solid currentColor; }
.pill.static { color: var(--ok); } .pill.dynamic { color: var(--accent); } .pill.fenced { color: var(--warn); } .pill.excluded { color: var(--bad); }
.steps li { margin: 4px 0; }
.locs { margin: 6px 0; padding-left: 20px; }
.tree, .tree ul { list-style: none; margin: 0; padding-left: 18px; }
.tree { padding-left: 0; font-size: 14px; }
.tree details { background: none; border: 0; padding: 0; margin: 0; }
.tree summary { list-style-position: outside; padding: 2px 0; }
.tree .row { display: flex; gap: 8px; align-items: baseline; padding: 2px 0; }
.tree .row:hover, .tree summary:hover { background: var(--panel); }
.tree .name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.tree .counts { color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.tree .counts b { color: var(--fg); font-weight: 600; }
.tree input { margin: 0 4px 0 0; vertical-align: -1px; }
[hidden] { display: none !important; }
.picker-bar { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0; }
.picker-bar button, .picker-out button, .picker-out a { font: inherit; font-size: 13px; padding: 3px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); color: var(--fg); cursor: pointer; text-decoration: none; }
.picker-out pre { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 8px 12px; white-space: pre-wrap; overflow-wrap: anywhere; margin: 6px 0; }
footer { margin-top: 48px; color: var(--muted); font-size: 13px; border-top: 1px solid var(--line); padding-top: 12px; }
</style></head>
<body><main>
`;

export function renderAssistantReport(r: AssistantReport): string {
  const m = r.measure;
  const counts = { static: 0, dynamic: 0, fenced: 0, excluded: 0 } as Record<ModuleState, number>;
  for (const x of r.modules) counts[x.state]++;
  const own = r.modules.filter((x) => x.pkg === null), deps = r.modules.filter((x) => x.pkg !== null);
  const fencedDecls = r.modules.flatMap((x) => x.fenced.map((f) => ({ file: x.file, ...f })));

  const summary = `
<section id="summary"><h2>Summary</h2>
<p class="lede">project-gen ran <code>${esc(r.entry)}</code> in ${esc(/^\d/.test(r.exploration.browser) ? `Chrome ${r.exploration.browser}` : r.exploration.browser)}, recorded what every untyped site saw, and
${r.edits.kept.length ? `kept ${n(r.edits.kept.length)} typed edit${r.edits.kept.length === 1 ? " that type-checks and lowers" : "s that type-check and lower"} the program's dynamic sites` : r.withheld ? `applied no edit: ${esc(r.withheld.reason)}` : "found no typed edit that type-checks"}.
${r.apply === "overlay" && r.applied.overlay.length ? `The typed modules are in <code>${esc(r.out)}/src/</code>; the build prefers them while the sources are unchanged.` : r.apply === "write" && r.applied.written.length ? `The kept edits were written into ${n(r.applied.written.length)} source file${r.applied.written.length === 1 ? "" : "s"}.` : "Nothing outside the output directory was changed."}</p>
${m ? `<div class="gauges">${gauge("As written", m.before.dynamicSites, m.before.dynamicSites)}${gauge("Edited", m.after.dynamicSites, m.before.dynamicSites)}</div>` : `<p class="note">No before and after build was measured in this run, so there is no measured change to show.</p>`}
<div class="tiles">
  <div class="tile"><b>${pct(r.exploration.coverage, r.exploration.sites)}</b><span>code reached while exploring (${n(r.exploration.coverage)} of ${n(r.exploration.sites)} sites)</span></div>
  <div class="tile"><b>${n(r.exploration.reached)}/${n(r.exploration.functions)}</b><span>functions reached</span></div>
  <div class="tile"><b>${n(r.profile.typed)}</b><span>sites that always saw one kind of value</span></div>
  <div class="tile"><b>${n(r.modules.length)}</b><span>modules: ${(["static", "dynamic", "fenced", "excluded"] as ModuleState[]).filter((k) => counts[k]).map((k) => `${n(counts[k])} ${k}`).join(", ") || "none"}</span></div>
</div></section>`;

  const did = `
<section id="did"><h2>What it did</h2>
<ol class="steps">
  <li><b>Record build</b> (${ms(r.ms.record)}): the program compiled with an observation point at each untyped site.</li>
  <li><b>Exploration</b> (${ms(r.ms.explore)}): ${n(r.exploration.actions)} actions in the page until coverage stopped growing (${esc(r.exploration.stopped)})${r.exploration.seed !== undefined ? `, seed ${r.exploration.seed}` : ""}. Coverage went from ${n(r.exploration.startCoverage)} sites at start-up to ${n(r.exploration.coverage)}.</li>
  <li><b>Typed edits</b>${r.ms.edits !== undefined ? ` (${ms(r.ms.edits)})` : ""}: the migration rules at the <code>${r.level}</code> level, and parameter types from what the run observed (an <code>assume</code> edit: the run shows what the program did, not every call it can make), each kept only if the program still type-checks with it.</li>
  <li><b>Measure</b>${r.ms.measure !== undefined ? ` (${ms(r.ms.measure)})` : ""}: ${m ? "the program built as written and with the kept edits." : "not run."}</li>
  <li><b>Apply</b>: <code>${r.apply}</code>.</li>
</ol>
${r.steps.length ? `<details><summary>Actions that reached new code (${r.steps.filter((s) => s.gain > 0).length})</summary><table><thead><tr><th>Action</th><th>Target</th><th class="num">New sites</th><th class="num">Coverage</th></tr></thead><tbody>${r.steps.filter((s) => s.gain > 0).map((s) => `<tr><td>${esc(s.action)}</td><td>${esc(s.target)}</td><td class="num">+${n(s.gain)}</td><td class="num">${n(s.coverage)}</td></tr>`).join("")}</tbody></table></details>` : ""}
</section>`;

  const moduleRows = (xs: AssistantReport["modules"]) => xs.map((x) => `<tr class="state-${x.state}"><td><code>${esc(x.file)}</code></td><td><span class="pill ${x.state}">${x.state}</span></td><td class="num">${n(x.sites)}</td><td class="num">${n(x.dynamicSites)}</td><td>${esc(x.reason ?? STATE_TEXT[x.state])}${x.fenced.length ? ` (${x.fenced.length} fenced)` : ""}</td></tr>`).join("");
  const moduleTable = (xs: AssistantReport["modules"]) => `<table><thead><tr><th>Module</th><th>State</th><th class="num">Sites</th><th class="num">Dynamic</th><th>Notes</th></tr></thead><tbody>${moduleRows(xs)}</tbody></table>`;
  const found = `
<section id="found"><h2>What it found</h2>
<h3>Your modules (${own.length})</h3>${own.length ? moduleTable(own) : "<p class=\"note\">None.</p>"}
${deps.length ? `<details><summary>Dependencies (${deps.length})</summary>${moduleTable(deps)}</details>` : ""}
<h3>Typed edits kept (${n(r.edits.kept.length)})</h3>
${r.edits.kept.length ? `<table><thead><tr><th>Where</th><th>Rule</th><th>Edit</th></tr></thead><tbody>${r.edits.kept.map((e) => `<tr><td><code>${esc(e.file)}:${e.line}</code></td><td>${esc(e.rule)}</td><td>${esc(e.text)}</td></tr>`).join("")}</tbody></table>` : `<p class="note">None.</p>`}
${r.edits.dropped.length ? `<details><summary>Edits proposed and dropped (${n(r.edits.dropped.length)})</summary><table><thead><tr><th>Where</th><th>Rule</th><th>Why it was dropped</th></tr></thead><tbody>${r.edits.dropped.map((e) => `<tr><td><code>${esc(e.file)}:${e.line}</code></td><td>${esc(e.rule)}</td><td>${esc(e.reason)}</td></tr>`).join("")}</tbody></table></details>` : ""}
</section>`;

  const gaps = `
<section id="gaps"><h2>Gaps</h2>
<p>What still keeps the program from being typed throughout, most common first. Each is a place to change the code, or a gap in the compiler to report.</p>
${r.refusals.length ? `<h3>Refused by the compiler (${n(r.refusals.reduce((a, x) => a + x.locations.length, 0))})</h3>${r.refusals.map((x) => `<details><summary><code>${esc(x.code)}</code> ${esc(x.message)} <small>${n(x.locations.length)} place${x.locations.length === 1 ? "" : "s"}</small></summary>${x.hint ? `<p class="hint">${esc(x.hint)}</p>` : ""}<ul class="locs">${x.locations.slice(0, 50).map((l) => `<li><code>${esc(l)}</code></li>`).join("")}${x.locations.length > 50 ? `<li>and ${n(x.locations.length - 50)} more</li>` : ""}</ul></details>`).join("")}` : "<p class=\"note\">Nothing was refused.</p>"}
${fencedDecls.length ? `<h3>Fenced declarations (${n(fencedDecls.length)})</h3><p>These build, but calling one throws. The rest of each module works.</p><ul class="locs">${fencedDecls.slice(0, 100).map((f) => `<li><code>${esc(f.file)}:${f.line}</code> <code>${esc(f.code)}</code> ${esc(f.message)}</li>`).join("")}</ul>` : ""}
${r.unreached.length ? `<details><summary>Functions never reached while exploring (${n(r.unreached.length)})</summary><p>No types are inferred for code the run never reached. A page or config that exercises it would cover it.</p><ul class="locs">${r.unreached.slice(0, 200).map((f) => `<li><code>${esc(f)}</code></li>`).join("")}</ul></details>` : ""}
${r.profile.polymorphic.length ? `<details><summary>Sites that saw more than one kind of value (${n(r.profile.polymorphic.length)})</summary><p>These stay dynamic: a type here would be wrong for some of the values the program really passes.</p><table><thead><tr><th>Where</th><th>Site</th><th>Kinds seen</th></tr></thead><tbody>${r.profile.polymorphic.slice(0, 200).map((p) => `<tr><td><code>${esc(p.file)}</code> ${esc(p.fn)}</td><td>${esc(p.name)}</td><td>${p.kinds.map(esc).join(", ")}</td></tr>`).join("")}</tbody></table></details>` : ""}
${r.errors.length ? `<h3>Errors while exploring (${r.errors.length})</h3><ul class="locs">${r.errors.slice(0, 50).map((e) => `<li><code>${esc(e)}</code></li>`).join("")}</ul>` : ""}
</section>`;

  const benefit = `
<section id="benefit"><h2>Benefit</h2>
<p>A dynamic site is a place where the compiled program has to ask, while it runs, what kind of value it holds: a type check, a lookup by name, a conversion. Each one a typed edit removes becomes direct code, and the type checker can now catch mistakes there before the program runs. The program's own are the ones with a place in its source; the code the compiler generates for untyped reads (a dispatcher per property name) is counted apart. Edits are applied only when they lower the program's own.</p>
${r.withheld ? `<p class="note">No edit applied: ${esc(r.withheld.reason)}.</p>` : ""}
${m ? `<table class="measure"><thead><tr><th></th><th class="num">As written</th><th class="num">With the edits</th><th class="num">Change</th></tr></thead><tbody>
<tr><td>Dynamic sites (the program's own)</td><td class="num">${n(m.before.dynamicSites)}</td><td class="num">${n(m.after.dynamicSites)}</td><td class="num">${delta(m.before.dynamicSites, m.after.dynamicSites, n)}</td></tr>
${m.before.generatedSites !== undefined && m.after.generatedSites !== undefined ? `<tr><td>Dynamic sites in generated code (dispatchers, helpers)</td><td class="num">${n(m.before.generatedSites)}</td><td class="num">${n(m.after.generatedSites)}</td><td class="num">${delta(m.before.generatedSites, m.after.generatedSites, n)}</td></tr>` : ""}
<tr><td>Refusals</td><td class="num">${n(m.before.refusals)}</td><td class="num">${n(m.after.refusals)}</td><td class="num">${delta(m.before.refusals, m.after.refusals, n)}</td></tr>
</tbody></table>${m.pieces ? `<p>The app's pieces, each built with its own link options (edits are kept only when no piece gains a dynamic site or a refusal):</p>
<table class="measure"><thead><tr><th>Piece</th><th class="num">Dynamic sites as written</th><th class="num">With the edits</th><th class="num">Change</th><th class="num">Refusals</th></tr></thead><tbody>
${m.pieces.map((p) => `<tr><td><code>${esc(p.name)}</code></td><td class="num">${n(p.before.dynamicSites)}</td><td class="num">${n(p.after.dynamicSites)}</td><td class="num">${delta(p.before.dynamicSites, p.after.dynamicSites, n)}</td><td class="num">${n(p.before.refusals)} -> ${n(p.after.refusals)}</td></tr>`).join("\n")}
</tbody></table>` : ""}` : `<p class="note">Not measured in this run.</p>`}
<p class="note">Speed is not estimated here. A page that reports its own operations is timed by the site's benchmark; without one, this report claims no speed change.</p>
</section>`;

  const cost = `
<section id="cost"><h2>Cost</h2>
${m?.before.wasmBytes !== undefined && m.after.wasmBytes !== undefined ? `<table class="measure"><thead><tr><th></th><th class="num">As written</th><th class="num">With the edits</th><th class="num">Change</th></tr></thead><tbody>
<tr><td>WebAssembly size</td><td class="num">${kb(m.before.wasmBytes)}</td><td class="num">${kb(m.after.wasmBytes)}</td><td class="num">${delta(m.before.wasmBytes, m.after.wasmBytes, (x) => kb(x))}</td></tr>
</tbody></table>` : `<p class="note">The measure step lowers the program and stops before code generation: this run does not measure the built module's size or build time.</p>`}
<ul>
  <li><b>This run:</b> ${ms(r.ms.total)} in all (exploring ${ms(r.ms.explore)}). A rerun with unchanged inputs does nothing.</li>
  <li><b>Review:</b> ${n(r.edits.kept.length)} edit${r.edits.kept.length === 1 ? "" : "s"} to read before ${r.apply === "write" ? "committing" : "applying"} them.</li>
  ${r.edits.assumptions.length ? `<li><b>Assumptions</b> (the <code>assume</code> level): ${r.edits.assumptions.map(esc).join("; ")}.</li>` : `<li><b>Assumptions:</b> none; every edit keeps the program's meaning as written.</li>`}
  <li><b>Types from one run:</b> a type inferred from what the run saw holds for what the run did. Code paths it never reached keep their dynamic form, and a value of another kind arriving later goes through the generic path, never a wrong one.</li>
</ul>
</section>`;

  const scope = scopeSection(r, own);
  const a = r.applied;
  const nothingApplied = !a.overlay.length && !a.written.length && !a.refused.length && !a.stale.length;
  const applied = r.apply === "none" ? "" : `
<section id="applied"><h2>Applied</h2>${nothingApplied ? `<p class="note">Nothing to apply: no edit was kept.</p>` : ""}
${a.overlay.length ? `<p>${n(a.overlay.length)} typed module${a.overlay.length === 1 ? "" : "s"} in <code>${esc(r.out)}/src/</code>. <code>scriptw build --profile ${esc(r.out)}</code> reads each in place of its source while the source is unchanged.</p>` : ""}
${a.written.length ? `<p>${n(a.written.length)} file${a.written.length === 1 ? "" : "s"} edited${a.patch ? `; the exact change is <code>${esc(a.patch)}</code>` : ""}.</p><ul class="locs">${a.written.map((f) => `<li><code>${esc(f)}</code></li>`).join("")}</ul>` : ""}
${a.refused.length ? `<h3>Not written</h3><ul class="locs">${a.refused.map((f) => `<li><code>${esc(f.file)}</code>: ${esc(f.reason)}</li>`).join("")}</ul>` : ""}
${a.stale.length ? `<h3>Stale overlay copies ignored</h3><ul class="locs">${a.stale.map((f) => `<li><code>${esc(f)}</code></li>`).join("")}</ul>` : ""}
</section>`;

  return `${pageHead(r.entry)}<header><h1>project-gen report</h1><p><code>${esc(r.entry)}</code> · ${esc(r.when)} · level <code>${r.level}</code> · apply <code>${r.apply}</code></p>
<nav><a href="#summary">Summary</a><a href="#did">What it did</a><a href="#found">What it found</a>${own.length ? `<a href="#scope">Choose a part</a>` : ""}<a href="#gaps">Gaps</a><a href="#benefit">Benefit</a><a href="#cost">Cost</a>${r.apply === "none" ? "" : `<a href="#applied">Applied</a>`}</nav></header>
${summary}${did}${found}${scope}${gaps}${benefit}${cost}${applied}
<footer>Written by scriptw project-gen into <code>${esc(r.out)}</code>. The machine-readable record of the same run is <code>assistant.json</code> (and the exploration's, <code>report.json</code>).</footer>
</main></body></html>
`;
}

/** The scope picker: the program's own files as a tree (scopeTree), a checkbox on each file and folder (a folder checks
 * everything under it, and shows as mixed when part of it is checked), each with what the run found in it; it writes the
 * fewest `--include` prefixes for what is checked (selectionPrefixes), the command, and a scope file for `--scope`. It
 * starts from this run's scope. */
function scopeSection(r: AssistantReport, own: AssistantReport["modules"]): string {
  if (own.length === 0) return "";
  const edits = new Map<string, number>();
  for (const e of r.edits.kept) edits.set(e.file, (edits.get(e.file) ?? 0) + 1);
  for (const c of r.copies ?? []) if (!c.withheld) edits.set(c.file, (edits.get(c.file) ?? 0) + c.kept.length);
  const files: ScopeFile[] = own.map((m) => ({ file: m.file, sites: m.sites, dynamic: m.dynamicSites, edits: edits.get(m.file) ?? 0, fenced: m.fenced.length }));
  const linked = r.measure?.pieces !== undefined;
  const data = { files, scope: r.scope ? { include: r.scope.include, exclude: r.scope.exclude } : null, level: r.level, entry: r.entry, linked };
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  const inside = r.scope ? `<p>This run worked on ${r.scope.include.length ? r.scope.include.map((x) => `<code>${esc(x)}</code>`).join(", ") : "the whole program"}${r.scope.exclude.length ? `, without ${r.scope.exclude.map((x) => `<code>${esc(x)}</code>`).join(", ")}` : ""}: dynamic sites there ${n(r.scope.before)} as written, ${n(r.scope.after)} edited; outside it ${n(r.scope.outsideBefore)} and ${n(r.scope.outsideAfter)}.</p>` : "";
  return `
<section id="scope"><h2>Choose a part</h2>
<p>A large program goes one part at a time. Check the folders and files to work on: the next run records, edits and judges only those, and keeps every other file as it is. Each row shows what this run found there: its dynamic sites, the sites it recorded, the typed edits kept and the declarations fenced.</p>
${inside}
<noscript><p class="note">The picker needs script. Without it, pass <code>--include</code> with folder prefixes (<code>src/ui/</code>) or files, from the project's root.</p></noscript>
<div class="picker-bar" hidden><button type="button" data-act="all">Select all</button><button type="button" data-act="none">Deselect all</button><button type="button" data-act="run">This run's scope</button><button type="button" data-act="open">Expand all</button><button type="button" data-act="shut">Collapse all</button></div>
<ul class="tree" id="scope-tree"></ul>
<div class="picker-out" hidden><p id="scope-said"></p><pre id="scope-cmd"></pre><button type="button" data-act="copy">Copy command</button>
<p>Or keep the choice in a file and pass <code>--scope scriptw.scope.json</code>:</p><pre id="scope-json"></pre><a id="scope-save" download="scriptw.scope.json">Save scriptw.scope.json</a></div>
<script type="application/json" id="scope-data">${json}</script>
<script>
(() => {
${inScope.toString()}
${selectionPrefixes.toString()}
${scopeTree.toString()}
${SCOPE_PICKER}
})();
</script>
</section>`;
}

/** The picker's page half: the tree drawn, the checkboxes kept in step, the command and the scope file written. Runs
 * with inScope, selectionPrefixes and scopeTree defined beside it. */
const SCOPE_PICKER = String.raw`const data = JSON.parse(document.getElementById("scope-data").textContent);
const paths = data.files.map((f) => f.file);
const tree = scopeTree(data.files);
const runScope = () => new Set(paths.filter((p) => inScope(p, data.scope || undefined)));
let checked = runScope();
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const counts = (t) => '<span class="counts"><b>' + t.dynamic.toLocaleString("en-US") + "</b> dynamic · " + t.sites.toLocaleString("en-US") + " sites" +
  (t.edits ? " · " + t.edits + " edit" + (t.edits === 1 ? "" : "s") : "") + (t.fenced ? " · " + t.fenced + " fenced" : "") + "</span>";
const folders = new Map();
const draw = (f, depth) => {
  let html = "";
  for (const sub of f.folders) {
    folders.set(sub.path, sub.under);
    html += "<li><details" + (depth < 2 ? " open" : "") + '><summary><span class="row"><span class="name"><label><input type="checkbox" data-folder="' + esc(sub.path) + '">' + esc(sub.name) + "/</label></span>" + counts(sub.totals) + "</span></summary><ul>" + draw(sub, depth + 1) + "</ul></details></li>";
  }
  for (const x of f.files) html += '<li><span class="row"><span class="name"><label><input type="checkbox" data-file="' + esc(x.file) + '">' + esc(x.file.slice(x.file.lastIndexOf("/") + 1)) + "</label></span>" + counts(x) + "</span></li>";
  return html;
};
const list = document.getElementById("scope-tree");
list.innerHTML = draw(tree, 0);
const refresh = () => {
  for (const box of list.querySelectorAll("input[data-file]")) box.checked = checked.has(box.dataset.file);
  for (const box of list.querySelectorAll("input[data-folder]")) {
    const under = folders.get(box.dataset.folder), on = under.filter((p) => checked.has(p)).length;
    box.checked = on === under.length; box.indeterminate = on > 0 && on < under.length;
  }
  const prefixes = selectionPrefixes(paths, [...checked]);
  const dynamic = data.files.filter((f) => checked.has(f.file)).reduce((a, f) => a + f.dynamic, 0);
  document.getElementById("scope-said").textContent = checked.size === 0 ? "Nothing is checked: check at least one file or folder."
    : checked.size + " of " + paths.length + " files, " + dynamic.toLocaleString("en-US") + " of " + tree.totals.dynamic.toLocaleString("en-US") + " dynamic sites.";
  const include = prefixes.length ? " --include " + prefixes.join(",") : "";
  const exclude = data.scope && data.scope.exclude && data.scope.exclude.length ? " --exclude " + data.scope.exclude.join(",") : "";
  document.getElementById("scope-cmd").textContent = checked.size === 0 ? "" : data.linked
    ? "Add to this app's project-gen run (--linked <file> or its config):" + include + exclude + (include || exclude ? "" : " (nothing: the whole app)")
    : "scriptw project-gen " + data.entry + include + exclude + " --migrate " + data.level + " --apply overlay --report";
  const file = JSON.stringify({ ...(prefixes.length ? { include: prefixes } : {}), ...(exclude ? { exclude: data.scope.exclude } : {}) }, null, 1) + "\n";
  document.getElementById("scope-json").textContent = file;
  document.getElementById("scope-save").href = "data:application/json;charset=utf-8," + encodeURIComponent(file);
};
list.addEventListener("change", (e) => {
  const box = e.target;
  if (box.dataset.file) { if (box.checked) checked.add(box.dataset.file); else checked.delete(box.dataset.file); }
  else if (box.dataset.folder) for (const p of folders.get(box.dataset.folder)) { if (box.checked) checked.add(p); else checked.delete(p); }
  refresh();
});
document.getElementById("scope").addEventListener("click", (e) => {
  const act = e.target.dataset && e.target.dataset.act;
  if (!act) return;
  if (act === "all") checked = new Set(paths);
  if (act === "none") checked = new Set();
  if (act === "run") checked = runScope();
  if (act === "open" || act === "shut") for (const d of list.querySelectorAll("details")) d.open = act === "open";
  if (act === "copy") {
    const text = document.getElementById("scope-cmd").textContent;
    const fallback = () => { const range = document.createRange(); range.selectNodeContents(document.getElementById("scope-cmd")); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range); document.execCommand("copy"); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).catch(fallback); else fallback();
    e.target.textContent = "Copied"; setTimeout(() => { e.target.textContent = "Copy command"; }, 1200);
  }
  refresh();
});
for (const el of document.querySelectorAll("#scope .picker-bar, #scope .picker-out")) el.hidden = false;
refresh();`;

/** The page of a run that stops at the compiler's refusals: a large typed program whose fenced build does not type-check has
 * nothing to explore, and what it is refused for is the list to work from. */
export function renderRefusalReport(r: RefusalReport, entry: string, out: string, when: string, why: string): string {
  const rows = (groups: readonly RefusalReport["groups"][number][]): string => `<table><tr><th class="num">Places</th><th class="num">Refusals</th><th>Code</th><th>What, and one place</th></tr>
${groups.map((g) => `<tr><td class="num">${n(g.places)}</td><td class="num">${n(g.refusals)}</td><td><code>${esc(g.code)}</code></td><td>${esc(g.shape)}<br><small>${esc(g.example)}</small></td></tr>`).join("\n")}</table>`;
  const roots = r.groups.filter((g) => !g.followOn), rest = r.groups.filter((g) => g.followOn);
  return `${pageHead(entry)}<header><h1>project-gen report</h1><p><code>${esc(entry)}</code> · ${esc(when)}</p></header>
<section id="summary"><h2>Summary</h2>
<p class="lede">The compiler refuses this program as written, so the page was not run and no types were recorded.</p>
<div class="tiles">
  <div class="tile"><b>${n(r.roots)}</b><span>places to fix first</span></div>
  <div class="tile"><b>${n(r.places)}</b><span>places refused in all; the others only use something refused elsewhere</span></div>
  <div class="tile"><b>${n(r.files.length)}</b><span>files with a refusal</span></div>
</div>
<details><summary>Why the build with the refused code fenced off did not finish</summary><p><code>${esc(why)}</code></p></details></section>
<section id="refusals"><h2>What it refuses</h2>${rows(roots)}</section>
${rest.length ? `<section id="follow"><h2>What follows from those</h2>${rows(rest)}</section>` : ""}
<footer>Written by scriptw project-gen into <code>${esc(out)}</code>. The machine-readable list is <code>refusals.json</code>. Fixing one place can uncover others behind it.</footer>
</main></body></html>
`;
}
