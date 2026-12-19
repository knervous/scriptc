// The project-gen walkthrough page (/project-gen/): one real run of scriptw's tools over the legacy program in
// project-gen/legacy/, rendered from what project-gen/regen.mjs recorded in project-gen/walkthrough.json. Every number
// on the page is from that file; the code is the program as it is and the copies the run wrote.
import { footer, head, header } from "./pages.mjs";
import { highlightTs } from "./highlight.mjs";
import { lineDiff } from "./line-diff.mjs";

const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const n = (v) => Number(v).toLocaleString("en-US");
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
const pct = (a, b) => `${b >= a ? "+" : "−"}${Math.abs(Math.round(((b - a) / a) * 100))}%`;
const s = (count, one, many = `${one}s`) => `${n(count)} ${count === 1 ? one : many}`;

/** Highlighted HTML as one string per source line, each line's open spans closed at its end and opened again on the
 * next, so a line can be wrapped (a comment or a template string can span lines). */
function htmlLines(html) {
  const out = [], open = [];
  let line = "";
  for (const part of html.split(/(<span class="[^"]*">|<\/span>|\n)/)) {
    if (part === "\n") { out.push(line + "</span>".repeat(open.length)); line = open.join(""); }
    else if (part.startsWith("<span")) { open.push(part); line += part; }
    else if (part === "</span>") { open.pop(); line += part; }
    else line += part;
  }
  out.push(line);
  return out;
}

/** A file's code, highlighted, each line marked by a line diff against the other side (line-diff.mjs): on the
 * module's side what the copy changed or took out (`was`), on the copy's what it changed (`now`) or added (`added`). */
function code(text, other, mark) {
  const mine = text.replace(/\s+$/, ""), them = other.replace(/\s+$/, "");
  const diff = mark === "was" ? lineDiff(mine, them).before : lineDiff(them, mine).after;
  const lines = htmlLines(highlightTs(mine));
  return lines.map((html, i) => (diff[i] === "same" ? `<span class="line">${html}</span>`
    : `<span class="line ${diff[i] === "added" ? "added" : mark}">${html}</span>`)).join("\n");
}

/** The site's source viewer (the example pages' `.source` panel: tabs per file, Copy), with a Before/After switch. */
function viewer(files, side, label) {
  return `<section class="source" aria-label="${esc(label)}" data-side="${side}">
    <div class="source-bar">
      <span class="mono source-title">${esc(label)}</span>
      <div class="source-sides" role="tablist" aria-label="Version">
        <button role="tab" class="mono" data-side="before" aria-selected="${side === "before"}">Before · JavaScript</button>
        <button role="tab" class="mono" data-side="after" aria-selected="${side === "after"}">After · TypeScript</button>
      </div>
      <div class="source-tabs" role="tablist">${files.map((f, i) => `<button role="tab" class="mono" data-file="${i}" data-before="${esc(f.name)}" data-after="${esc(f.as)}" aria-selected="${i === 0}">${esc(side === "after" ? f.as : f.name)}</button>`).join("")}</div>
      <button class="button source-copy">Copy</button>
    </div>
${files.map((f, i) => ["before", "after"].map((v) => `    <pre class="code" data-file="${i}" data-side="${v}"${i === 0 && v === side ? "" : " hidden"}><code>${code(v === "before" ? f.before : f.after, v === "before" ? f.after : f.before, v === "before" ? "was" : "now")}</code></pre>`).join("\n")).join("\n")}
  </section>`;
}

const RULES = {
  "prototype-class": "ES5 class → class",
  "field-type": "field typed",
  "param-type-from-run": "parameter typed",
  "result-type-from-run": "result typed",
  "local-type-from-run": "local typed",
  "optional-from-run": "optional parameter",
  "arguments-rest": "arguments → rest",
  "map-literal": "object map → Record",
  "number-argument": "isNaN(Number(x))",
  "lookup-found": "map lookup found (!)",
  "non-null": "value present (!)",
};
const TS_CODES = {
  TS7006: "a parameter is implicitly any",
  TS7053: "an index by a string key is implicitly any",
  TS7008: "a member is implicitly any",
  TS2345: "an argument of the wrong type",
  TS7005: "a variable is implicitly any[]",
  TS7034: "a variable's type cannot be told",
};

/** One step: what it does, then each command with the lines of its output that matter. */
function step(num, title, what, runs, extra = "") {
  return `<article class="step">
    <div class="step-head"><span class="mono step-num">${num}</span><h3>${esc(title)}</h3></div>
    <p class="step-what">${what}</p>
    ${runs.map((r) => `<div class="term"><div class="term-cmd mono"><span class="prompt">$</span> ${esc(r.command)}<span class="term-ms">${(r.ms / 1000).toFixed(1)} s</span></div>${r.lines.length ? `<pre class="term-out mono">${r.lines.map(esc).join("\n")}</pre>` : ""}</div>`).join("\n    ")}
    ${extra}
  </article>`;
}

const kinds = (k) => k.map((x) => `<span class="kind kind-${esc(x.replace(/\W/g, ""))}">${esc(x)}</span>`).join(`<span class="bar">|</span>`);

const ms = (v) => `${v.toFixed(1)} ms`;

/** What the timing says, in words: where the typed build stands against the plain one and against JavaScript. */
function speedNote(w) {
  const t = w.timing.run, size = w.build.typed.gz - w.build.plain.gz;
  const typed = t.typed.median < t.plain.median ? `The typed build runs in ${pct(t.plain.median, t.typed.median).slice(1)} less time than the build of the JavaScript as written`
    : `The typed build is not faster than the build of the JavaScript as written (${pct(t.plain.median, t.typed.median)})`;
  const js = t.typed.median <= t.js.median ? "and as fast as the JavaScript or faster." : `but the JavaScript itself is still faster: V8's JIT runs this untyped code ${(t.typed.median / t.js.median).toFixed(1)}× faster than the typed module.`;
  const bytes = size > 0 ? ` The typed module is ${pct(w.build.plain.gz, w.build.typed.gz).slice(1)} larger gzipped: the code left untyped reaches the typed objects, maps and classes through accessors made for each type, and a typed list brings its own sort.` : "";
  return `${typed}, ${js}${bytes}`;
}

export function renderWalkthrough(site, w) {
  const t = w.timing;
  const copied = w.files.filter((f) => f.status === "copied");
  const steps = Object.fromEntries(w.steps.map((x) => [x.id, x]));
  const shown = w.observed.filter((o) => o.params.length);
  const one = w.observed.flatMap((o) => o.params).filter((p) => p.kinds.length === 1 && ["number", "string", "boolean"].includes(p.kinds[0])).length;
  const allParams = w.observed.flatMap((o) => o.params).length;
  const tscCodes = [...new Set([...Object.keys(w.tsc.before.byCode), ...Object.keys(w.tsc.after.byCode)])].sort((a, b) => (w.tsc.before.byCode[b] ?? 0) - (w.tsc.before.byCode[a] ?? 0));
  const ruleTotals = {};
  for (const f of copied) for (const [r, c] of Object.entries(f.rules)) ruleTotals[r] = (ruleTotals[r] ?? 0) + c;
  const same = w.build.sameOutput.plain && w.build.sameOutput.typed;
  const desc = "One real run of scriptw project-gen and migrate on an ES5-era program in six modules: what the run saw, the TypeScript it wrote back, and what that bought, measured.";
  return `${head("Project-gen, step by step · scriptw", desc, ["/walkthrough.css"])}
<body class="walkthrough">
<div class="backdrop" aria-hidden="true"></div>
${header(site)}
<main class="wrap">
  <p class="eyebrow mono"><span class="accent">PROJECT-GEN</span> WALKTHROUGH <span class="rule"></span></p>
  <h1>Legacy JavaScript in, typed TypeScript out</h1>
  <p class="lede">One real run of scriptw's tools on an ES5-era program in six modules: what project-gen saw the program do, the
    TypeScript it wrote back, and what that bought. Nothing here is edited by hand; every number is the commands' own.</p>
  <p class="provenance mono">scriptw ${esc(w.scriptw)} · Chrome ${esc(w.browser.replace(/ \(.*/, ""))}, headless · Node ${esc(w.node)} · ${esc(w.generated)}</p>

  <section class="how" aria-label="What project-gen does">
    <article><p class="mono kicker">01 · Run</p><h3>Watch the program work</h3>
      <p>project-gen builds the program so that every parameter, result, local and operator records the kinds of value it
        holds, runs it in headless Chrome, and clicks through its page until coverage stops growing.</p></article>
    <article><p class="mono kicker">02 · Decide</p><h3>One kind, or left open</h3>
      <p>Each site that always held one kind of value (a number, a string, a list of numbers) gets that type. A site that
        held several stays dynamic: a guessed type would be wrong for some real call.</p></article>
    <article><p class="mono kicker">03 · Write back</p><h3>Typed copies, checked</h3>
      <p>The migration assistant writes a TypeScript copy of each module into <code>.scriptw/gen</code> (your files stay as
        they are), keeps a type only where the program still type-checks, and <code>build --profile</code> compiles the
        copies.</p></article>
  </section>

  <section class="part">
    <div class="section-head"><h2><span class="mono num">01</span> Before: a legacy program</h2>
      <p>A garden centre's order desk in the ES5 style of its day: prototype “classes” with a subclass, node-style callbacks,
        objects used as string-keyed maps, functions that read <code>arguments</code>, optional parameters, prices and stock
        that arrive as numbers or as strings, and a small event hub that ties the modules together. After the printed day it
        runs a year of generated orders, the same every run, and prints its totals: a workload long enough to time. Its modules have since
        moved to <code>import</code> and <code>export</code>: the TypeScript copies are written for ES modules (a CommonJS
        module is run and recorded, but gets no copy yet).</p></div>
    ${viewer(w.files, "before", "The program")}
  </section>

  <section class="part">
    <div class="section-head"><h2><span class="mono num">02</span> The run</h2>
      <p>The commands as they ran, each output cut to the lines that matter (paths shortened).</p></div>
    <div class="steps">
    ${step("1", "project-gen: run it, then write the types back",
      `A record build of the program, run in Chrome: <b>${n(w.run.report.reached)} of ${n(w.run.report.functions)}</b> functions reached,
       <b>${n(w.run.typed)} of ${n(w.run.sites)}</b> sites held one kind of value, ${n(w.run.polymorphic)} held more than one, and at
       <b>${n(w.run.classSites)}</b> the run saw which class made every object. Then the migration
       assistant: <b>${s(w.migrate.copies, "module")}</b> copied as TypeScript, <b>${s(w.migrate.classes, "ES5 class", "ES5 classes")}</b> written as
       classes, <b>${s(w.migrate.kept, "type")}</b> kept${w.migrate.leftOut.length ? `, ${s(w.migrate.leftOut.length, "module")} left out` : ", none left out"}${w.migrate.withheld?.length ? `, ${s(w.migrate.withheld.length, "module")} kept as written (${w.migrate.withheld.length === 1 ? "its copy" : "their copies"} did not lower the program's dynamic sites)` : ""}.`,
      [steps["project-gen"]],
      `<details class="observed"><summary>What it saw at the parameters (${n(shown.length)} functions, ${n(one)} of ${n(allParams)} parameters always one number, string or boolean)</summary>
        <table><thead><tr><th>Function</th><th>Parameters, and the kinds of value each held</th></tr></thead><tbody>
        ${shown.map((o) => `<tr><td class="mono"><span class="file">${esc(o.file)}</span> ${esc(o.fn)}</td><td class="mono">${o.params.map((p) => `<span class="param">${esc(p.name)}: ${kinds(p.kinds)}</span>`).join(" ")}</td></tr>`).join("\n        ")}
        </tbody></table></details>
       <details class="observed"><summary>The assumptions the <code>assume</code> level made (${n(w.migrate.assumptions.length)})</summary>
        <ul>${w.migrate.assumptions.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></details>`)}
    ${step("2", "migrate: the rules alone, without a run",
      `The same migration rules over the JavaScript as written. Without what the run saw they find only the
       <code>arguments</code> reads: <b>${s(w.migrate.rules.edits, "edit")}</b>, dynamic sites ${n(w.migrate.rules.dynamicSites[0])} → ${n(w.migrate.rules.dynamicSites[1])}. The types come from the run.`,
      [steps["migrate"]])}
    ${step("3", "build: as written, and with the typed copies",
      `The plain build compiles the JavaScript as it is, and notes that project-gen has results for it. With <code>--profile</code>
       the build reads the typed copies in place of the modules, as long as the modules are unchanged.`,
      [steps["build"], steps["build-profile"]])}
    </div>
  </section>

  <section class="part">
    <div class="section-head"><h2><span class="mono num">03</span> After: the TypeScript copies</h2>
      <p>Each module's copy reads as TypeScript written by hand: its imports on their own lines, each class's fields
        declared and its members indented. Changed and added lines are marked against the JavaScript (a line diff;
        indentation alone is not a change). Switch between them above the code.</p></div>
    ${viewer(w.files, "after", "The copies")}
    <table class="files">
      <thead><tr><th>Module</th><th>Classes written</th><th class="num">Types kept</th><th class="num">Lines changed</th><th>Rewrites</th></tr></thead>
      <tbody>${w.files.map((f) => f.status === "copied" ? `<tr><td class="mono">${esc(f.name)} → ${esc(f.as)}</td><td>${f.classes.length ? f.classes.map((c) => `<code>${esc(c.name)}${c.base ? ` extends ${esc(c.base)}` : ""}</code>`).join(", ") : "<span class=\"faint\">none</span>"}</td><td class="num">${n(f.kept)}</td><td class="num">${n(f.changedLines)}</td><td>${Object.entries(f.rules).filter(([r]) => !/type-from-run|field-type/.test(r)).map(([r, c]) => `<span class="chip">${esc(RULES[r] ?? r)}${c > 1 && r !== "prototype-class" ? ` ×${c}` : ""}</span>`).join(" ")}</td></tr>`
        : `<tr><td class="mono">${esc(f.name)}</td><td colspan="4" class="faint">${f.status === "withheld" ? "kept as written" : "left as JavaScript"}: ${esc(f.why)}</td></tr>`).join("\n      ")}</tbody>
    </table>
  </section>

  <section class="part">
    <div class="section-head"><h2><span class="mono num">04</span> What it bought</h2>
      <p>From the run's report, TypeScript's own check and the two builds.</p></div>
    <div class="tiles">
      <div class="tile"><span class="mono label">Sites with one kind</span><b>${n(w.run.typed)}<small> / ${n(w.run.sites)}</small></b><span>${Math.round((100 * w.run.typed) / w.run.sites)}% of the sites the run reached</span></div>
      <div class="tile ${t.run.typed.median < t.run.plain.median ? "good" : "warn"}"><span class="mono label">Run time, WebAssembly</span><b>${t.run.plain.median.toFixed(1)} → ${ms(t.run.typed.median)}</b><span>median of ${n(t.rounds)} runs in headless Chrome; ${pct(t.run.plain.median, t.run.typed.median)} with <code>--profile</code></span></div>
      <div class="tile good"><span class="mono label">Strict TypeScript errors</span><b>${n(w.tsc.before.total)} → ${n(w.tsc.after.total)}</b><span>tsc ${esc(w.tsc.version)} --strict, the JavaScript (checkJs) and the copies</span></div>
      <div class="tile ${w.build.typed.gz > w.build.plain.gz ? "warn" : "good"}"><span class="mono label">Module, gzipped</span><b>${(w.build.plain.gz / 1024).toFixed(1)} → ${kb(w.build.typed.gz)}</b><span>${pct(w.build.plain.gz, w.build.typed.gz)}; ${same ? "both print exactly what <code>node main.js</code> prints" : "<b class=\"bad\">output differs from Node</b>"}</span></div>
    </div>
    <div class="outcome">
      <div>
        <h3>TypeScript's verdict, error by error</h3>
        <table class="errors"><thead><tr><th>Error</th><th></th><th class="num">Before</th><th class="num">After</th></tr></thead><tbody>
        ${tscCodes.map((c) => `<tr><td class="mono">${esc(c)}</td><td>${esc(TS_CODES[c] ?? w.tsc.before.examples[c] ?? w.tsc.after.examples[c] ?? "")}</td><td class="num">${n(w.tsc.before.byCode[c] ?? 0)}</td><td class="num ${(w.tsc.after.byCode[c] ?? 0) < (w.tsc.before.byCode[c] ?? 0) ? "down" : ""}">${n(w.tsc.after.byCode[c] ?? 0)}</td></tr>`).join("\n        ")}
        </tbody></table>
        <p class="note">The maps became <code>Record&lt;string, any&gt;</code>, the classes' fields got declarations and the types the
          run saw stored in them, <code>isNaN</code> of a string a conversion, and the parameters and locals that held one kind,
          or objects of one class, their type, and an order's lines the shape the run saw at their keys. What remains are values
          that held several kinds (a price that is a number or a string), objects built by merging others (the options bag)
          and callbacks with nothing to say.</p>
      </div>
      <div>
        <h3>Speed and size</h3>
        <table class="errors"><thead><tr><th></th><th class="num">JavaScript</th><th class="num">WASM, as written</th><th class="num">WASM, --profile</th></tr></thead><tbody>
          <tr><td>Run, median</td><td class="num">${ms(t.run.js.median)}</td><td class="num">${ms(t.run.plain.median)}</td><td class="num ${t.run.typed.median < t.run.plain.median ? "down" : ""}">${ms(t.run.typed.median)}</td></tr>
          <tr><td>Run, fastest</td><td class="num">${ms(t.run.js.min)}</td><td class="num">${ms(t.run.plain.min)}</td><td class="num">${ms(t.run.typed.min)}</td></tr>
          <tr><td>Compile and instantiate</td><td class="num faint">in the run</td><td class="num">${ms(t.instantiate.plain.median)}</td><td class="num">${ms(t.instantiate.typed.median)}</td></tr>
          <tr><td>Download, gzipped</td><td class="num">${n(w.build.js.gz)}</td><td class="num">${n(w.build.plain.gz)}</td><td class="num">${n(w.build.typed.gz)}</td></tr>
          <tr><td>Dynamic sites (the assistant's measure)</td><td class="num faint">—</td><td class="num">${n(w.migrate.dynamicSites.before)}</td><td class="num">${n(w.migrate.dynamicSites.after)}</td></tr>
        </tbody></table>
        <p class="note">${speedNote(w)} Each run is a fresh page in Chrome ${esc(t.browser)}, headless, cross-origin isolated; the
          three alternate, so a busy machine slows each alike (load average ${t.load.map((x) => x.toFixed(1)).join(", ")}). A run is the
          program's top level, from its first statement to its last.</p>
      </div>
    </div>
  </section>

  <section class="part">
    <div class="section-head"><h2><span class="mono num">05</span> Run it yourself</h2>
      <p>On your own program: the first command runs it in your installed Chrome (or <code>scriptw install-browser</code>'s), and
        opens the report with every number above for your code.</p></div>
    <div class="install">
      <code class="mono"><span class="prompt">$</span> npx scriptw project-gen main.js --native-any --migrate assume --apply overlay --report</code>
      <code class="mono"><span class="prompt">$</span> npx scriptw build main.js --browser --release --native-any --profile .scriptw/gen</code>
    </div>
    <p class="note">Every example on this site is built this way, and each example's page says what the run did for it
      (<a href="/examples/react/#project-gen">React's</a>, for one).</p>
    <p class="note">This page is generated from <code>npm/wasmgc/site/project-gen/walkthrough.json</code>, which
      <code>project-gen/regen.mjs</code> writes by running these commands on <code>project-gen/legacy/</code>.</p>
  </section>
</main>
${footer()}
<script type="module" src="/walkthrough.js"></script>
</body>
</html>
`;
}
