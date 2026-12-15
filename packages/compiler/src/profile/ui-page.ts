/* The project-gen app's page (profile/ui-server.ts): one HTML file, its style and script inline, nothing loaded from
 * anywhere but its own server. Four steps, each at its own address (#start, #scope, #run, #review) so a reload keeps it:
 *
 *   start    the program (an entry, or a linked app's section from a file or pasted) and the run's options
 *   scope    the program's files from the check as a tree: a checkbox on every file and folder, columns of counts with a
 *            sort, a search and a filter, the keyboard of a tree; drawn a screen at a time, so 10,000 files stay quick
 *   run      the phases with the time each took and what the run is doing, its log live
 *   review   what was measured, the edits per file beside a diff of each typed copy, files dropped from the overlay
 *            (after asking), the overlay checked again against the check before the run, the command to build with it
 *
 * The tree and the prefixes are profile/scope.ts's own functions, as in the report; the tree's rows and keys, the diff
 * and the comparison are profile/ui-model.ts's. The look is the report's (report-html.ts): its colours, type and rules,
 * so the app and the report read as one product. */
import { checkDelta, checkedUnder, diffParts, inlineSpan, lineDiff, splitRows, treeKey, treeRows } from "./ui-model.js";
import { inScope, scopeTree, selectionPrefixes } from "./scope.js";

/** A button that says what it is doing while its action runs; both labels share one cell, so it keeps its width. */
const busyButton = (attrs: string, label: string, busy: string): string =>
  `<button type="button" ${attrs}><span class="lbls"><span class="lbl">${label}</span><span class="lbl-busy"><span class="spin" aria-hidden="true"></span>${busy}</span></span></button>`;

/** A step of the stepper. */
const stepLink = (step: string, n: number, title: string, short: string): string =>
  `<li><a href="#${step}" data-step="${step}"><span class="n" aria-hidden="true"><span class="num">${n}</span></span><span class="t"><span class="vh">Step ${n}: </span><span class="long">${title}</span><span class="short" aria-hidden="true">${short}</span></span><span class="s"></span></a></li>`;

/** A choice of a few: radio buttons that read as one segmented control. */
const segment = (name: string, options: [string, string][], label: string): string =>
  `<div class="seg" role="radiogroup" aria-label="${label}">${options.map(([v, t]) => `<label><input type="radio" name="${name}" value="${v}"><span>${t}</span></label>`).join("")}</div>`;

export function uiPage(token: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>project-gen</title>
<style>${CSS}</style></head>
<body>
<a class="skip" href="#main">Skip to the step</a>
<header class="top">
  <div class="bar wrap"><span class="brand">project-gen <span class="by">scriptw</span></span><span class="prog" id="prog"></span>
    <span class="status" id="status-box"><span class="dot" aria-hidden="true"></span><span id="status" role="status" aria-live="polite"></span></span></div>
  <nav class="stepper" aria-label="Steps"><ol class="wrap" id="steps">${stepLink("start", 1, "Start", "Start")}${stepLink("scope", 2, "Choose a part", "Part")}${stepLink("run", 3, "Run", "Run")}${stepLink("review", 4, "Review", "Review")}</ol></nav>
</header>
<div id="conn" class="conn" role="alert" hidden></div>
<main id="main" class="wrap">
<noscript><p class="callout bad">The project-gen app needs JavaScript. Without it, run <code>scriptw project-gen</code> with <code>--report</code>.</p></noscript>

<section id="step-start" class="step" aria-labelledby="h-start" hidden>
  <div class="step-head"><h2 id="h-start" tabindex="-1">Start</h2>
  <p class="lede">Name the program and how the run behaves. Checking it lowers the program once, with no browser, and lists its files for the next step.</p></div>
  <form id="start-form" novalidate autocomplete="off">
  <div class="group">
    <div class="gh"><h3>The program</h3><p class="help">Paths are read from <code id="cwd" class="path"></code>.</p></div>
    <div class="gb">
      <fieldset class="field"><legend class="label">Kind</legend>
        ${segment("mode", [["entry", "Entry file"], ["linked", "Linked app"]], "Kind of program")}
        <p class="help" id="mode-help"></p></fieldset>
      <div class="field" data-mode="entry">
        <label class="label" for="entry">Entry file</label>
        <input id="entry" type="text" class="mono" spellcheck="false" placeholder="src/main.ts" aria-describedby="entry-err entry-help">
        <p class="err" id="entry-err" hidden></p>
        <p class="help" id="entry-help">The module the program starts from.</p></div>
      <fieldset class="field" data-mode="linked"><legend class="label">The linked section</legend>
        ${segment("src", [["file", "From a file"], ["text", "Pasted"]], "Where the linked section is")}
        <div class="sub" data-src="file">
          <input id="linked-file" type="text" class="mono" spellcheck="false" placeholder="app.linked.json" aria-label="The file with the linked section" aria-describedby="linked-file-err linked-file-help">
          <p class="err" id="linked-file-err" hidden></p>
          <p class="help" id="linked-file-help">A JSON file holding a <code>linked</code> section, or the section itself: <code>ffi</code>, <code>memory</code>, <code>allocator</code> and the <code>pieces</code>. Its paths are read from the file's folder.</p></div>
        <div class="sub" data-src="text">
          <textarea id="linked-text" rows="10" spellcheck="false" aria-label="The linked section, as JSON" aria-describedby="linked-text-err linked-text-help" placeholder='{ "ffi": "core.json", "ffiModule": "core", "memory": { ... }, "allocator": { ... }, "pieces": [ ... ] }'></textarea>
          <p class="err" id="linked-text-err" hidden></p>
          <p class="help" id="linked-text-help">Its paths are read from the folder above. <kbd>Ctrl</kbd> <kbd>Enter</kbd> checks.</p></div>
      </fieldset>
    </div>
  </div>
  <div class="group">
    <div class="gh"><h3>The run</h3><p class="help">Used when the part runs. The defaults suit a first run.</p></div>
    <div class="gb">
      <fieldset class="field"><legend class="label">Typed edits</legend>
        ${segment("level", [["exact", "Exact"], ["assume", "Assume"]], "Typed edits")}
        <p class="help" id="level-help"></p></fieldset>
      <div class="field">
        <label class="label" for="budget">Exploring time, at most</label>
        <div class="suffix"><input id="budget" type="number" min="5" step="5" inputmode="numeric" aria-describedby="budget-err budget-help"><span aria-hidden="true">seconds</span></div>
        <p class="err" id="budget-err" hidden></p>
        <p class="help" id="budget-help">Chrome drives the program until coverage stops growing, or for this long.</p></div>
      <fieldset class="field"><legend class="label">Published types</legend>
        ${segment("types", [["npm", "npm"], ["installed", "Installed"], ["off", "Off"]], "Published types")}
        <p class="help" id="types-help"></p></fieldset>
      <div class="field">
        <label class="label" for="packages">Packages compiled in</label>
        <input id="packages" type="text" class="mono" spellcheck="false" placeholder="none" aria-describedby="packages-help">
        <p class="help" id="packages-help">npm packages compiled into the module with the program, comma-separated (<code>--compile-packages</code>).</p></div>
      <div class="field">
        <label class="check"><input id="native-any" type="checkbox" aria-describedby="native-any-help"><span class="label">Compile untyped values</span></label>
        <p class="help" id="native-any-help">For plain JavaScript files and untyped packages: their <code>any</code> values become compiled values instead of page values (<code>--native-any</code>). Build the program the same way.</p></div>
      <div class="field">
        <label class="label" for="out">Output folder</label>
        <input id="out" type="text" class="mono" spellcheck="false" placeholder=".scriptw/gen" aria-describedby="out-help">
        <p class="help" id="out-help">Where the typed copies, the report and the run's records go. Empty: <code>.scriptw/gen</code> beside the program.</p></div>
    </div>
  </div>
  <div class="actions sticky">
    <button type="submit" class="btn primary" id="check-btn"><span class="lbls"><span class="lbl">Check the program</span><span class="lbl-busy"><span class="spin" aria-hidden="true"></span>Checking…</span></span></button>
    <span class="help" id="check-help"></span>
  </div>
  <div class="callout bad" id="start-error" role="alert" hidden></div>
  </form>
</section>

<section id="step-scope" class="step" aria-labelledby="h-scope" hidden>
  <div class="step-head"><h2 id="h-scope" tabindex="-1">Choose a part</h2>
  <p class="lede">The whole program is still built and run. Only the checked files are recorded, edited and judged; every other file stays as written.</p></div>
  <div class="callout warn" id="stale" hidden><p>The program on the start step changed since this check, so these files may not be its files.</p>
    ${busyButton('class="btn small" data-act="check-again"', "Check again", "Checking…")}</div>
  <dl class="facts" id="check-facts"></dl>
  <div id="check-notes"></div>
  <details class="more" id="check-more"><summary>What the check said</summary><ul class="lines" id="check-lines"></ul></details>
  <div class="toolbar">
    <input id="q" type="search" class="search" placeholder="Find files" aria-label="Find files by path" spellcheck="false" aria-keyshortcuts="/">
    <label class="inline"><span>Show</span> <select id="show"><option value="all">Every file</option><option value="dynamic">With dynamic sites</option><option value="untyped">With untyped functions</option><option value="refused">With refusals</option></select></label>
    <span class="grow"></span>
    <span class="btn-group"><button type="button" class="btn small" data-act="all">Select all</button><button type="button" class="btn small" data-act="none">Select none</button></span>
    <span class="btn-group"><button type="button" class="btn small" data-act="open">Expand all</button><button type="button" class="btn small" data-act="shut">Collapse all</button></span>
  </div>
  <div class="filtered" id="filtered" hidden><span id="filtered-said"></span>
    <button type="button" class="btn small" data-act="add-shown">Check these</button><button type="button" class="btn small" data-act="drop-shown">Uncheck these</button><button type="button" class="btn small quiet" data-act="clear-filter">Clear the filter</button></div>
  <div class="tree-panel">
    <div class="tcols thead" id="thead">
      <button type="button" class="th c-name" data-sort="name"><span>Name</span></button>
      <button type="button" class="th c-un" data-sort="untyped" title="Functions that take or return a value without a type"><span>Untyped</span></button>
      <button type="button" class="th c-dy" data-sort="dynamic" title="The program's own dynamic sites: places the compiled program asks what kind of value it holds"><span>Dynamic sites</span></button>
      <button type="button" class="th c-rf" data-sort="refused" title="Places the compiler refuses"><span>Refused</span></button>
      <button type="button" class="th c-fn" data-sort="functions"><span>Functions</span></button>
    </div>
    <div class="tv" id="tv" role="tree" tabindex="0" aria-label="The program's files" aria-describedby="tree-keys">
      <div class="tv-space" id="tv-space" role="presentation"><div class="tv-rows" id="tv-rows" role="presentation"></div></div>
    </div>
    <div class="tv-empty" id="tv-empty" hidden></div>
    <div class="tcols tfoot" id="tfoot"></div>
  </div>
  <p class="help keys" id="tree-keys">In the tree: <kbd>↑</kbd> <kbd>↓</kbd> move, <kbd>→</kbd> <kbd>←</kbd> open and close a folder, <kbd>Space</kbd> checks, <kbd>/</kbd> finds.</p>
  <div class="include"><span class="label" id="include-label">The part, as the command line says it</span>
    <div class="cmd"><code id="include" aria-labelledby="include-label"></code><button type="button" class="btn small" data-copy="include">Copy</button></div></div>
  <div class="actions sticky">
    ${busyButton('class="btn primary js-run" id="run-btn" data-act="run"', "Run project-gen on this part", "Starting…")}
    <span class="help" id="run-help"></span>
  </div>
</section>

<section id="step-run" class="step" aria-labelledby="h-run" hidden>
  <div class="step-head"><h2 id="h-run" tabindex="-1">Run</h2><p class="lede" id="run-lede"></p></div>
  <div class="run-grid">
    <div class="run-side">
      <ol class="phases" id="phases">
        <li class="phase" data-phase="record"><span class="mk" aria-hidden="true"></span><span class="nm">Record build<span class="vh st"></span></span><span class="tm"></span><span class="ds">The whole program, compiled with an observation point at each untyped site.</span><span class="doing"></span></li>
        <li class="phase" data-phase="explore"><span class="mk" aria-hidden="true"></span><span class="nm">Explore in Chrome<span class="vh st"></span></span><span class="tm"></span><span class="ds">Chrome drives the page until coverage stops growing.</span><span class="doing"></span></li>
        <li class="phase" data-phase="edits"><span class="mk" aria-hidden="true"></span><span class="nm">Typed edits<span class="vh st"></span></span><span class="tm"></span><span class="ds">Edits from what the run saw, each kept only if the program still type-checks.</span><span class="doing"></span></li>
        <li class="phase" data-phase="measure"><span class="mk" aria-hidden="true"></span><span class="nm">Measure<span class="vh st"></span></span><span class="tm"></span><span class="ds">The program lowered as written and with the edits, and compared.</span><span class="doing"></span></li>
      </ol>
      <div id="run-end"></div>
    </div>
    <div class="logbox">
      <div class="logbox-head"><span class="label" id="run-log-label">Log</span><span class="grow"></span><span class="help" id="run-lines"></span><button type="button" class="btn small" data-copy="run-log">Copy</button></div>
      <div class="logwrap"><pre id="run-log" class="log tall" tabindex="0" role="log" aria-labelledby="run-log-label"></pre><button type="button" class="btn small jump" id="run-jump" hidden></button></div>
    </div>
  </div>
</section>

<section id="step-review" class="step" aria-labelledby="h-review" hidden>
  <div class="step-head"><h2 id="h-review" tabindex="-1">Review</h2><p class="lede" id="review-lede"></p></div>
  <div id="review-summary"></div>
  <h3 class="sec" id="h-overlay" tabindex="-1">The overlay</h3>
  <p class="help sec-help">Typed copies that a build with <code>--profile</code> reads in place of the sources, each while its source is unchanged. Uncheck a file to drop it.</p>
  <div class="toolbar" id="overlay-bar">
    <span class="btn-group"><button type="button" class="btn small" data-act="keep-all">Keep all</button><button type="button" class="btn small" data-act="keep-none">Keep none</button></span>
    <span class="help" id="keep-said"></span>
    <span class="grow"></span>
    ${segment("view", [["unified", "Unified"], ["split", "Side by side"]], "Diff view")}
    <button type="button" class="btn small" data-act="files-open">Expand all</button>
    ${busyButton('class="btn small danger" id="drop-btn" data-act="drop"', "Drop the unchecked files", "Dropping…")}
  </div>
  <div id="overlay"></div>
  <h3 class="sec">Check the overlay</h3>
  <p class="help sec-help">The dry run again, with the overlay read in place of the sources, beside the check before the run.</p>
  <div class="actions tight">${busyButton('class="btn" id="recheck-btn" data-act="recheck"', "Check the overlay", "Checking the overlay…")}</div>
  <div id="recheck"></div>
  <h3 class="sec">Build with it</h3>
  <div id="build"></div>
  <div class="actions"><a class="btn" id="report-link" target="_blank" rel="noopener">Open the full report</a><button type="button" class="btn" data-act="again">Choose another part</button><button type="button" class="btn quiet" data-go="start">Change the options</button></div>
</section>
</main>
<div id="toasts" class="toasts"></div>
<footer class="logbar" id="logbar">
  <div class="logbar-head wrap"><button type="button" class="btn small" id="log-toggle" aria-expanded="false" aria-controls="log-drawer">Log</button><span class="last" id="log-last"></span><span class="help count" id="log-count"></span></div>
  <div class="drawer" id="log-drawer" hidden><div class="wrap logwrap"><pre id="log" class="log" tabindex="0" role="log" aria-label="Log"></pre><button type="button" class="btn small jump" id="log-jump" hidden></button></div></div>
</footer>
<dialog id="confirm" aria-labelledby="confirm-title" aria-describedby="confirm-body"><form method="dialog">
  <div class="dl-body"><h2 id="confirm-title"></h2><div id="confirm-body"></div></div>
  <div class="dl-actions"><button class="btn" value="cancel">Cancel</button><button class="btn danger-fill" value="ok" id="confirm-ok"></button></div>
</form></dialog>
<script>
"use strict";
const TOKEN = ${JSON.stringify(token)};
${inScope.toString()}
${selectionPrefixes.toString()}
${scopeTree.toString()}
${treeRows.toString()}
${checkedUnder.toString()}
${treeKey.toString()}
${lineDiff.toString()}
${diffParts.toString()}
${splitRows.toString()}
${inlineSpan.toString()}
${checkDelta.toString()}
${APP}
</script>
</body></html>
`;
}

/* The report's tokens (report-html.ts), and the few the app adds: the border of a field (3:1 against the page), the
 * text on the accent, the diff's colours, a row's hover and focus tints. */
const CSS = String.raw`
:root { color-scheme: light dark; --fg: #1d1f24; --muted: #5d6470; --line: #e3e5ea; --bg: #fff; --panel: #f6f7f9; --accent: #3b6fd8; --ok: #2f8a4c; --warn: #b7791f; --bad: #c0392b;
  --field: #8d94a0; --on-accent: #fff; --add: #e6f4ea; --del: #fde8e8; --add-x: #b5e0c2; --del-x: #f5c2c2; --hover: rgba(29, 31, 36, .035); --tint: rgba(59, 111, 216, .09);
  --shadow: 0 10px 30px rgba(20, 24, 32, .14), 0 1px 3px rgba(20, 24, 32, .08);
  --sans: system-ui, -apple-system, "Segoe UI", sans-serif; --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; --r: 6px; --row: 30px; }
@media (prefers-color-scheme: dark) { :root { --fg: #e6e8ec; --muted: #9aa1ad; --line: #2c3038; --bg: #15171b; --panel: #1c1f25; --accent: #7aa2ff; --ok: #5cc184; --warn: #e0b050; --bad: #ef6f61;
  --field: #646b7a; --on-accent: #0f1626; --add: #17331f; --del: #3a1d1d; --add-x: #24572f; --del-x: #6b2b2b; --hover: rgba(230, 232, 236, .035); --tint: rgba(122, 162, 255, .12);
  --shadow: 0 10px 30px rgba(0, 0, 0, .55), 0 1px 3px rgba(0, 0, 0, .4); } }
@media (pointer: coarse) { :root { --row: 40px; } }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
html { scroll-padding-top: 120px; }
body { margin: 0; font: 15px/1.55 var(--sans); color: var(--fg); background: var(--bg); padding-bottom: 48px; -webkit-text-size-adjust: 100%; }
code, kbd, .mono, textarea { font-family: var(--mono); font-size: 13px; }
kbd { font-size: 11px; padding: 0 5px; border: 1px solid var(--line); border-bottom-width: 2px; border-radius: 4px; background: var(--panel); color: var(--fg); white-space: nowrap; }
a { color: var(--accent); }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.vh { position: absolute !important; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.skip { position: absolute; left: 12px; top: -48px; z-index: 50; background: var(--bg); padding: 6px 12px; border: 1px solid var(--line); border-radius: var(--r); }
.skip:focus { top: 8px; }
.wrap { max-width: 1240px; margin: 0 auto; padding-left: 24px; padding-right: 24px; }

/* The header: the product, the program, the status; the steps under it. */
.top { position: sticky; top: 0; z-index: 20; background: var(--bg); border-bottom: 1px solid var(--line); }
.bar { display: flex; align-items: center; gap: 14px; height: 48px; }
.brand { font-weight: 650; white-space: nowrap; letter-spacing: -.01em; }
.brand .by { color: var(--muted); font-weight: 400; font-size: 13px; margin-left: 4px; }
.prog { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted); font: 13px var(--mono); padding-left: 14px; border-left: 1px solid var(--line); }
.prog:empty { display: none; }
.status { margin-left: auto; display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--muted); white-space: nowrap; }
.status .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--line); flex: none; }
.status.busy .dot { background: var(--accent); animation: pulse 1.2s ease-in-out infinite alternate; }
.status.ok .dot { background: var(--ok); } .status.bad .dot { background: var(--bad); }
@keyframes pulse { from { opacity: .35; } to { opacity: 1; } }
.stepper ol { list-style: none; margin: 0 auto; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
.stepper a { display: grid; grid-template-columns: auto minmax(0, 1fr); grid-template-rows: auto auto; column-gap: 10px; padding: 8px 0 10px; color: var(--muted); text-decoration: none; border-bottom: 2px solid transparent; margin-bottom: -1px; }
.stepper a:hover .t { text-decoration: underline; text-underline-offset: 3px; }
.stepper .n { grid-row: 1 / 3; align-self: center; width: 24px; height: 24px; display: grid; place-items: center; border: 1px solid var(--field); border-radius: 5px; font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--fg); position: relative; }
.stepper .t { color: var(--fg); font-weight: 600; font-size: 14px; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.stepper .short { display: none; }
.stepper .s { font-size: 12px; line-height: 1.35; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-height: 16px; }
.stepper a[aria-current=step] { border-bottom-color: var(--accent); }
.stepper a[aria-current=step] .n { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
.stepper a.done .n .num { visibility: hidden; }
.stepper a.done .n::after { content: ""; position: absolute; width: 10px; height: 5px; border-left: 2px solid var(--ok); border-bottom: 2px solid var(--ok); transform: translateY(-2px) rotate(-45deg); }
.stepper a.done .n { border-color: var(--ok); }
.stepper a.busy .n { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
.stepper a.failed .n { border-color: var(--bad); color: var(--bad); }
.stepper a.failed .s { color: var(--bad); }
.stepper a.failed[aria-current=step] .n { background: var(--bad); border-color: var(--bad); color: #fff; }
.stepper a[aria-disabled=true] { cursor: not-allowed; }
.stepper a[aria-disabled=true] .t { color: var(--muted); font-weight: 500; }
.stepper a[aria-disabled=true] .n { color: var(--muted); border-style: dashed; }
.stepper a[aria-disabled=true]:hover .t { text-decoration: none; }
.conn { max-width: 1240px; margin: 12px auto 0; padding: 10px 16px; border-left: 3px solid var(--warn); background: var(--panel); font-size: 14px; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
@media (min-width: 1289px) { .conn { border-radius: 0 6px 6px 0; } }

/* Type, steps, groups. */
main { padding-top: 28px; padding-bottom: 56px; }
.step-head { margin-bottom: 20px; }
h2 { font-size: 22px; line-height: 1.25; margin: 0 0 6px; letter-spacing: -.01em; }
h2:focus, h3:focus { outline: none; }
h3 { font-size: 15px; margin: 0; }
h3.sec { font-size: 17px; margin: 40px 0 4px; padding-top: 24px; border-top: 1px solid var(--line); }
.lede { margin: 0; color: var(--muted); max-width: 72ch; }
.help { color: var(--muted); font-size: 13px; margin: 0; line-height: 1.45; }
.sec-help { margin-bottom: 12px; max-width: 80ch; }
.label { font-weight: 600; font-size: 14px; }
.path { overflow-wrap: anywhere; }
.group { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 12px 40px; padding: 24px 0; border-top: 1px solid var(--line); }
.group .gh .help { margin-top: 4px; }
.gb { display: grid; gap: 20px; max-width: 640px; }
fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
legend { padding: 0; }
.field { display: grid; gap: 6px; }
.field > legend { margin-bottom: 6px; }
.field .sub { display: grid; gap: 6px; margin-top: 8px; }
.check { display: flex; align-items: center; gap: 8px; cursor: pointer; }
input[type=checkbox] { accent-color: var(--accent); width: 16px; height: 16px; margin: 0; flex: none; }
input[type=text], input[type=search], input[type=number], select, textarea { font: 14px var(--sans); color: var(--fg); background: var(--bg); border: 1px solid var(--field); border-radius: var(--r); height: 34px; padding: 0 10px; width: 100%; min-width: 0; }
input.mono, textarea { font-family: var(--mono); font-size: 13px; }
textarea { height: auto; min-height: 180px; padding: 8px 10px; line-height: 1.45; resize: vertical; }
select { width: auto; padding-right: 6px; }
input:focus-visible, select:focus-visible, textarea:focus-visible { outline: 2px solid var(--accent); outline-offset: -1px; border-color: var(--accent); }
[aria-invalid=true] { border-color: var(--bad) !important; }
.err { color: var(--bad); font-size: 13px; margin: 0; font-weight: 500; }
.suffix { display: flex; align-items: center; gap: 8px; } .suffix input { width: 110px; } .suffix span { color: var(--muted); font-size: 14px; }
.seg { display: inline-flex; flex-wrap: wrap; gap: 2px; padding: 2px; border: 1px solid var(--field); border-radius: var(--r); background: var(--panel); justify-self: start; }
.seg label { position: relative; display: block; }
.seg input { position: absolute; inset: 0; opacity: 0; margin: 0; cursor: pointer; }
.seg span { display: block; padding: 4px 12px; border-radius: 4px; font-size: 14px; color: var(--muted); white-space: nowrap; }
.seg label:hover span { color: var(--fg); }
.seg input:checked + span { background: var(--bg); color: var(--fg); font-weight: 600; box-shadow: 0 0 0 1px var(--line), 0 1px 2px rgba(0, 0, 0, .06); }
.seg input:focus-visible + span { outline: 2px solid var(--accent); outline-offset: 0; }
.toolbar .seg span { padding: 2px 10px; font-size: 13px; }

/* Buttons: one solid (the step's action), the rest outlined. */
.btn { font: 500 14px/1 var(--sans); height: 34px; padding: 0 14px; border-radius: var(--r); border: 1px solid var(--field); background: var(--bg); color: var(--fg); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 8px; white-space: nowrap; text-decoration: none; }
.btn:hover { background: var(--panel); }
.btn.small { height: 28px; padding: 0 10px; font-size: 13px; }
.btn.primary { background: var(--accent); border-color: var(--accent); color: var(--on-accent); font-weight: 600; }
.btn.primary:hover { background: color-mix(in srgb, var(--accent) 86%, var(--fg)); }
.btn.quiet { border-color: transparent; background: transparent; color: var(--accent); }
.btn.quiet:hover { background: var(--panel); }
.btn.danger { color: var(--bad); }
.btn.danger-fill { background: var(--bad); border-color: var(--bad); color: #fff; font-weight: 600; }
.btn:disabled, .btn[aria-disabled=true] { opacity: .5; cursor: not-allowed; }
.btn:disabled:hover { background: var(--bg); } .btn.primary:disabled:hover { background: var(--accent); }
.lbls { display: inline-grid; } .lbls > * { grid-area: 1 / 1; text-align: center; }
.lbl-busy { visibility: hidden; display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
.loading .lbl { visibility: hidden; } .loading .lbl-busy { visibility: visible; }
.spin { width: 12px; height: 12px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin .8s linear infinite; flex: none; }
@keyframes spin { to { transform: rotate(360deg); } }
.btn-group { display: inline-flex; } .btn-group .btn + .btn { margin-left: -1px; } .btn-group .btn:first-child { border-radius: var(--r) 0 0 var(--r); } .btn-group .btn:last-child { border-radius: 0 var(--r) var(--r) 0; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; margin-top: 24px; padding-top: 20px; border-top: 1px solid var(--line); }
.actions.tight { margin-top: 8px; padding-top: 0; border-top: 0; }
.actions.sticky { position: sticky; bottom: 44px; z-index: 5; background: var(--bg); padding-bottom: 14px; padding-top: 14px; margin-top: 20px; }
.toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; margin: 16px 0 10px; }
.toolbar .search { width: 240px; height: 30px; font-size: 13px; }
.toolbar select { height: 30px; font-size: 13px; }
.inline { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--muted); }
.grow { flex: 1; }

/* Notes and figures. */
.callout { border-left: 3px solid var(--line); background: var(--panel); padding: 12px 16px; border-radius: 0 6px 6px 0; margin: 16px 0; font-size: 14px; }
.callout p { margin: 0 0 6px; } .callout p:last-child { margin-bottom: 0; }
.callout .row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
.callout.warn { border-left-color: var(--warn); } .callout.bad { border-left-color: var(--bad); } .callout.ok { border-left-color: var(--ok); }
.callout pre { margin: 8px 0 0; font: 12.5px/1.5 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; }
#stale { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; } #stale p { margin: 0; flex: 1; min-width: 240px; }
.facts { display: flex; flex-wrap: wrap; gap: 8px 40px; margin: 0 0 12px; padding: 14px 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
.facts div { min-width: 0; } .facts dt { font-size: 12px; color: var(--muted); } .facts dd { margin: 0; font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1.3; }
.facts dd small { font-size: 13px; font-weight: 400; color: var(--muted); margin-left: 4px; }
.facts dd.bad { color: var(--bad); }
details.more { font-size: 14px; margin: 4px 0 8px; } details.more summary { cursor: pointer; color: var(--muted); font-size: 13px; width: max-content; max-width: 100%; }
.lines { margin: 8px 0 0; padding: 0 0 0 18px; font-size: 13px; color: var(--muted); } .lines li { margin: 2px 0; }
.empty { color: var(--muted); font-size: 14px; margin: 12px 0; }
.empty-state { padding: 24px; border: 1px dashed var(--field); border-radius: 8px; color: var(--muted); }
.empty-state b { color: var(--fg); } .empty-state p { margin: 0 0 8px; } .empty-state .row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
.delta { font-variant-numeric: tabular-nums; white-space: nowrap; font-size: 13px; }
.delta.down { color: var(--ok); } .delta.up { color: var(--bad); } .delta.same { color: var(--muted); }
.same-n { color: var(--muted); }

/* The tree: aligned columns, drawn a screen at a time. */
.tree-panel { --c-un: 84px; --c-dy: 184px; --c-rf: 76px; --c-fn: 88px; position: relative; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; background: var(--bg); }
.tcols { display: grid; grid-template-columns: minmax(0, 1fr) var(--c-un) var(--c-dy) var(--c-rf) var(--c-fn); align-items: center; }
.thead, .tfoot { overflow: hidden; scrollbar-gutter: stable; background: var(--panel); }
.thead { border-bottom: 1px solid var(--line); height: 34px; }
.th { all: unset; box-sizing: border-box; height: 100%; display: flex; align-items: center; justify-content: flex-end; gap: 4px; padding: 0 12px; font-size: 12px; font-weight: 600; color: var(--muted); cursor: pointer; white-space: nowrap; }
.th.c-name { justify-content: flex-start; padding-left: 52px; }
.th:hover { color: var(--fg); } .th:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.th[aria-pressed=true] { color: var(--fg); }
.th[aria-pressed=true]::after { content: ""; border: 4px solid transparent; border-top-color: currentColor; margin-top: 4px; }
.th.asc::after { border-top-color: transparent !important; border-bottom-color: currentColor; margin-top: -4px; }
.tv { position: relative; overflow: auto; min-height: 160px; max-height: clamp(280px, calc(100vh - 575px), 960px); scrollbar-gutter: stable; outline: none; overscroll-behavior: contain; }
.tv-space { position: relative; } .tv-rows { position: absolute; left: 0; right: 0; top: 0; }
.tr { height: var(--row); font-size: 13px; cursor: default; user-select: none; }
.tr:hover { background: var(--hover); }
.tv:focus .tr.active { background: var(--tint); }
.tv.kb:focus .tr.active { outline: 2px solid var(--accent); outline-offset: -2px; }
.tv:focus-visible:not([aria-activedescendant]) { outline: 2px solid var(--accent); outline-offset: -2px; }
.c-name { display: flex; align-items: center; gap: 6px; min-width: 0; height: 100%; padding-left: calc(8px + var(--d, 0) * 18px); padding-right: 8px; }
.tw { width: 16px; height: 16px; flex: none; display: grid; place-items: center; cursor: pointer; }
.folder .tw::before { content: ""; width: 5px; height: 5px; border-right: 1.5px solid var(--muted); border-bottom: 1.5px solid var(--muted); transform: rotate(-45deg); }
.folder[aria-expanded=true] .tw::before { transform: translateY(-2px) rotate(45deg); }
.cb { width: 16px; height: 16px; flex: none; border: 1.5px solid var(--field); border-radius: 3px; background: var(--bg); position: relative; cursor: pointer; }
.tr[aria-checked=true] .cb, .tr[aria-checked=mixed] .cb { background: var(--accent); border-color: var(--accent); }
.tr[aria-checked=true] .cb::after { content: ""; position: absolute; left: 4px; top: 1px; width: 4px; height: 8px; border-right: 2px solid var(--on-accent); border-bottom: 2px solid var(--on-accent); transform: rotate(45deg); }
.tr[aria-checked=mixed] .cb::after { content: ""; position: absolute; left: 3px; right: 3px; top: 6px; height: 2px; background: var(--on-accent); }
.nm { font-family: var(--mono); font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.folder .nm { font-weight: 600; }
.nm mark { background: color-mix(in srgb, var(--warn) 30%, transparent); color: inherit; border-radius: 2px; }
.c-un, .c-rf, .c-fn { text-align: right; padding: 0 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.c-dy { display: flex; align-items: center; gap: 10px; padding: 0 12px; font-variant-numeric: tabular-nums; min-width: 0; }
.c-dy .bar { flex: 1; height: 4px; border-radius: 2px; background: var(--panel); overflow: hidden; min-width: 16px; }
.c-dy .bar i { display: block; height: 100%; background: var(--accent); }
.c-dy .v { min-width: 6ch; text-align: right; white-space: nowrap; }
.thead .c-dy { display: flex; justify-content: flex-end; }
.zero { color: var(--muted); opacity: .55; }
.refused { color: var(--bad); font-weight: 600; }
.tfoot { border-top: 1px solid var(--line); min-height: 38px; font-size: 13px; font-weight: 600; }
.tfoot .c-name { padding-left: 12px; font-weight: 600; } .tfoot .c-name span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tfoot .bar i { background: var(--ok); }
.tv-empty { position: absolute; left: 0; right: 0; top: 35px; bottom: 39px; display: grid; place-content: center; justify-items: center; gap: 10px; color: var(--muted); font-size: 14px; text-align: center; padding: 24px; }
.filtered { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 13px; color: var(--muted); margin: -2px 0 10px; }
.filtered #filtered-said { margin-right: 4px; }
.keys { margin-top: 8px; }
.include { margin-top: 20px; display: grid; gap: 6px; }
.cmd { display: flex; align-items: flex-start; gap: 10px; padding: 8px 8px 8px 12px; background: var(--panel); border: 1px solid var(--line); border-radius: 6px; }
.cmd code { flex: 1; min-width: 0; white-space: pre-wrap; word-break: break-all; padding-top: 4px; max-height: 8.5em; overflow: auto; }
.cmd code.none { color: var(--muted); font-family: var(--sans); font-size: 14px; }

/* The run. */
.run-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; }
@media (min-width: 1100px) { .run-grid { grid-template-columns: 400px minmax(0, 1fr); align-items: start; } }
.phases { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 8px; }
.phase { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; column-gap: 12px; row-gap: 2px; padding: 12px 16px; }
.phase + .phase { border-top: 1px solid var(--line); }
.phase .mk { grid-row: 1 / 4; width: 18px; height: 18px; margin-top: 2px; border-radius: 50%; border: 1.5px solid var(--field); position: relative; }
.phase .nm { font-family: var(--sans); font-size: 14px; font-weight: 600; color: var(--muted); }
.phase .tm { font-size: 13px; color: var(--muted); font-variant-numeric: tabular-nums; }
.phase .ds { grid-column: 2 / 4; font-size: 13px; color: var(--muted); }
.phase .doing { grid-column: 2 / 4; font: 12px/1.5 var(--mono); color: var(--fg); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.phase .doing:empty { display: none; }
.phase.done .nm, .phase.now .nm, .phase.failed .nm { color: var(--fg); }
.phase.done .mk { background: var(--ok); border-color: var(--ok); }
.phase.done .mk::after { content: ""; position: absolute; left: 5px; top: 2px; width: 4px; height: 8px; border-right: 2px solid var(--bg); border-bottom: 2px solid var(--bg); transform: rotate(45deg); }
.phase.now { background: var(--tint); }
.phase.now .mk { border: 2px solid var(--accent); border-right-color: transparent; animation: spin 1s linear infinite; }
.phase.now .tm { color: var(--fg); }
.phase.failed .mk { background: var(--bad); border-color: var(--bad); }
.phase.failed .mk::before, .phase.failed .mk::after { content: ""; position: absolute; left: 7px; top: 3px; width: 1.5px; height: 9px; background: var(--bg); transform: rotate(45deg); }
.phase.failed .mk::after { transform: rotate(-45deg); }
#run-end .callout { margin-top: 16px; }
.logbox { border: 1px solid var(--line); border-radius: 8px; overflow: hidden; min-width: 0; }
.logbox-head { display: flex; align-items: center; gap: 10px; padding: 6px 8px 6px 12px; border-bottom: 1px solid var(--line); }
.logwrap { position: relative; }
.log { margin: 0; padding: 10px 12px; font: 12px/1.55 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; overflow: auto; background: var(--panel); }
.log.tall { height: clamp(260px, calc(100vh - 330px), 900px); }
.log .p { color: var(--muted); } .log .bad { color: var(--bad); }
.log:empty::before { content: "Nothing yet."; color: var(--muted); }
.jump { position: absolute; right: 18px; bottom: 12px; box-shadow: var(--shadow); }

/* The review. */
.gauges { display: grid; gap: 10px; margin: 4px 0 20px; max-width: 860px; }
.gauge { display: grid; grid-template-columns: 130px minmax(0, 1fr) 210px; align-items: center; gap: 14px; font-size: 14px; }
.gauge .gl { color: var(--muted); }
.gauge .track { height: 12px; background: var(--panel); border: 1px solid var(--line); border-radius: 3px; overflow: hidden; }
.gauge .fill { display: block; height: 100%; background: var(--field); }
.gauge.after .fill { background: var(--accent); }
.gauge .gv { font-variant-numeric: tabular-nums; white-space: nowrap; } .gauge .gv b { font-size: 17px; }
.gauge-note { margin: -8px 0 16px; }
table.data { border-collapse: collapse; width: 100%; max-width: 860px; font-size: 14px; margin: 8px 0 16px; }
table.data th, table.data td { text-align: left; padding: 7px 16px 7px 0; border-bottom: 1px solid var(--line); vertical-align: top; }
table.data th { font-size: 12px; color: var(--muted); font-weight: 600; }
table.data .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
table.data td:last-child, table.data th:last-child { padding-right: 0; }
.table-scroll { overflow-x: auto; }
.minibar { display: inline-block; width: 64px; height: 6px; border-radius: 3px; background: var(--panel); border: 1px solid var(--line); vertical-align: middle; margin-right: 8px; overflow: hidden; }
.minibar i { display: block; height: 100%; background: var(--accent); }
.file { border: 1px solid var(--line); border-radius: 8px; margin: 8px 0; background: var(--bg); }
.file-head { display: flex; align-items: center; gap: 10px; padding: 6px 12px; min-height: 44px; }
.file-head .disc { all: unset; flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; cursor: pointer; padding: 6px 0; border-radius: 4px; }
.file-head .disc:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.chev { width: 16px; height: 16px; flex: none; display: grid; place-items: center; }
.chev::before { content: ""; width: 5px; height: 5px; border-right: 1.5px solid var(--muted); border-bottom: 1.5px solid var(--muted); transform: rotate(-45deg); }
.disc[aria-expanded=true] .chev::before { transform: translateY(-2px) rotate(45deg); }
.fp { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; font-weight: 600; }
.as { color: var(--muted); font-size: 12px; white-space: nowrap; }
.fstat { font: 12px var(--mono); color: var(--muted); white-space: nowrap; display: flex; gap: 8px; align-items: center; }
.fstat .a { color: var(--ok); } .fstat .d { color: var(--bad); }
.tag { font-size: 12px; color: var(--muted); border: 1px solid var(--line); border-radius: 4px; padding: 0 6px; white-space: nowrap; }
.tag.warn { color: var(--fg); border-color: var(--warn); }
.file.out .fp { text-decoration: line-through; text-decoration-color: var(--bad); color: var(--muted); }
.file.out { border-style: dashed; }
.file-body { border-top: 1px solid var(--line); }
.edits { list-style: none; margin: 0; padding: 8px 12px; display: grid; gap: 2px; font-size: 13px; border-bottom: 1px solid var(--line); }
.edits li { display: grid; grid-template-columns: 64px minmax(0, 1fr) auto; gap: 2px 12px; align-items: baseline; }
.edits .rule { color: var(--muted); font: 12px var(--mono); white-space: nowrap; }
.edits .more-edits { display: block; padding-top: 4px; }
.linkish { all: unset; cursor: pointer; color: var(--accent); font: 12px var(--mono); white-space: nowrap; border-radius: 3px; }
.linkish:hover { text-decoration: underline; } .linkish:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.file-tools { display: flex; gap: 8px; padding: 6px 12px; border-bottom: 1px solid var(--line); font-size: 13px; color: var(--muted); align-items: center; flex-wrap: wrap; }
.diffwrap { overflow: auto; max-height: 72vh; }
table.diff { border-collapse: collapse; font: 12px/1.55 var(--mono); width: max-content; min-width: 100%; tab-size: 4; }
table.diff td { padding: 0 10px; white-space: pre; vertical-align: top; }
table.diff .ln { width: 52px; min-width: 52px; text-align: right; color: var(--muted); user-select: none; background: var(--bg); position: sticky; left: 0; padding: 0 8px; }
table.diff .ln + .ln { left: 52px; }
table.diff .sg { width: 18px; padding: 0 2px 0 6px; user-select: none; color: var(--muted); }
table.diff .cd { width: 100%; }
table.diff tr.d td { background: var(--del); } table.diff tr.a td { background: var(--add); }
table.diff tr.d .sg { color: var(--bad); } table.diff tr.a .sg { color: var(--ok); }
table.diff tr.d mark { background: var(--del-x); color: inherit; border-radius: 2px; } table.diff tr.a mark { background: var(--add-x); color: inherit; border-radius: 2px; }
table.diff tr.hh td { background: var(--panel); color: var(--muted); padding: 4px 10px; position: sticky; left: 0; }
table.diff tr.hh .hr { color: var(--accent); margin-right: 8px; }
table.diff tr.gap td { padding: 0; background: var(--panel); }
table.diff tr.gap button { all: unset; box-sizing: border-box; display: block; width: 100%; padding: 3px 10px 3px 70px; cursor: pointer; color: var(--muted); font: 12px var(--sans); position: sticky; left: 0; }
table.diff tr.gap button:hover { color: var(--accent); background: var(--tint); }
table.diff tr.gap button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
table.diff.split { width: 100%; table-layout: fixed; }
table.diff.split .cw-ln { width: 52px; }
table.diff.split .ln { position: static; width: 52px; }
table.diff.split .cd { width: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
table.diff.split td.d { background: var(--del); } table.diff.split td.a { background: var(--add); }
table.diff.split td.d mark { background: var(--del-x); color: inherit; } table.diff.split td.a mark { background: var(--add-x); color: inherit; }
table.diff.split td.e { background: var(--panel); }
table.diff.split .cd + .ln { border-left: 1px solid var(--line); }
table.diff tr.flash td { animation: flash 1.6s ease-out; }
@keyframes flash { from { box-shadow: inset 0 0 0 100vmax color-mix(in srgb, var(--warn) 35%, transparent); } to { box-shadow: none; } }
.recheck-files { max-height: 420px; overflow: auto; }

/* The log at the foot of the page, the notices, the dialog. */
.logbar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 15; background: var(--bg); border-top: 1px solid var(--line); }
.logbar-head { display: flex; align-items: center; gap: 12px; height: 44px; }
.logbar .last { flex: 1; min-width: 0; font: 12px var(--mono); color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.logbar .count { white-space: nowrap; }
.drawer { border-top: 1px solid var(--line); }
.drawer .logwrap { padding-top: 10px; padding-bottom: 10px; }
.drawer .log { height: min(40vh, 420px); border: 1px solid var(--line); border-radius: 6px; }
.toasts { position: fixed; right: 16px; bottom: 56px; z-index: 30; display: grid; gap: 8px; width: min(400px, calc(100vw - 32px)); }
.toast { display: flex; gap: 10px; align-items: flex-start; padding: 10px 10px 10px 14px; background: var(--bg); border: 1px solid var(--line); border-left: 3px solid var(--accent); border-radius: 6px; box-shadow: var(--shadow); font-size: 14px; animation: rise .18s ease-out; }
.toast p { margin: 0; flex: 1; min-width: 0; overflow-wrap: anywhere; padding-top: 3px; }
.toast.ok { border-left-color: var(--ok); } .toast.error { border-left-color: var(--bad); }
.toast .x { all: unset; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 4px; cursor: pointer; color: var(--muted); flex: none; }
.toast .x:hover { background: var(--panel); color: var(--fg); } .toast .x:focus-visible { outline: 2px solid var(--accent); }
.toast .x::before, .toast .x::after { content: ""; grid-area: 1 / 1; width: 12px; height: 1.5px; background: currentColor; transform: rotate(45deg); }
.toast .x::after { transform: rotate(-45deg); }
@keyframes rise { from { transform: translateY(6px); opacity: 0; } to { transform: none; opacity: 1; } }
dialog { border: 1px solid var(--line); border-radius: 10px; padding: 0; width: min(500px, calc(100vw - 32px)); background: var(--bg); color: var(--fg); box-shadow: var(--shadow); }
dialog::backdrop { background: rgba(12, 14, 18, .45); }
.dl-body { padding: 20px 20px 4px; } .dl-body h2 { font-size: 17px; margin: 0 0 10px; } .dl-body p { margin: 0 0 10px; font-size: 14px; }
.dl-body ul { margin: 0 0 10px; padding-left: 18px; font-size: 13px; max-height: 180px; overflow: auto; }
.dl-actions { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 20px 18px; }

/* Narrow and short screens. */
@media (max-width: 900px) {
  .group { grid-template-columns: minmax(0, 1fr); gap: 14px; }
  .gauge { grid-template-columns: 110px minmax(0, 1fr); } .gauge .gv { grid-column: 2; }
  .tree-panel { --c-fn: 0px; --c-dy: 150px; } .c-fn { display: none !important; }
}
@media (max-width: 640px) {
  .wrap { padding-left: 16px; padding-right: 16px; }
  .prog { display: none; }
  .stepper ol { gap: 6px; }
  .stepper .long { display: none; } .stepper .short { display: inline; }
  .stepper a { grid-template-columns: minmax(0, 1fr); justify-items: start; row-gap: 2px; }
  .stepper .n { grid-row: auto; width: 22px; height: 22px; }
  .stepper .s { display: none; }
  h2 { font-size: 20px; }
  .tree-panel { --c-un: 0px; --c-rf: 0px; --c-dy: 118px; } .c-un, .c-rf { display: none !important; }
  .tcols { grid-template-columns: minmax(0, 1fr) var(--c-dy); }
  .c-name { padding-left: calc(6px + var(--d, 0) * 12px); }
  .th.c-name { padding-left: 50px; }
  .c-dy .bar { display: none; }
  .toolbar .search { width: 100%; }
  .facts { gap: 8px 24px; } .facts dd { font-size: 17px; }
  .file-head { flex-wrap: wrap; } .fstat { margin-left: 26px; }
  .edits li { grid-template-columns: 56px minmax(0, 1fr); } .edits .rule { grid-column: 2; white-space: normal; }
  .gauge { grid-template-columns: minmax(0, 1fr) auto; row-gap: 4px; } .gauge .track { grid-column: 1 / -1; grid-row: 2; } .gauge .gv { grid-column: 2; grid-row: 1; }
  .fp { white-space: normal; overflow-wrap: anywhere; }
  table.diff { width: 100%; } table.diff .cd { white-space: pre-wrap; overflow-wrap: anywhere; }
  table.diff .ln { width: 34px; min-width: 34px; padding: 0 4px; position: static; } table.diff tr.gap button { padding-left: 12px; }
  table.data { font-size: 13px; } table.data th, table.data td { padding-right: 10px; } table.data .delta { white-space: normal; }
  .actions .help { flex-basis: 100%; }
  .actions.sticky .help:not(.why) { display: none; }
}
@media (max-width: 759px) { #overlay-bar .seg { display: none; } }
@media (max-height: 700px) { .top { position: static; } }
@media (pointer: coarse) { .keys { display: none; } }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; } }
@media print { .top, .logbar, .toasts, .actions, .toolbar { display: none !important; } body { padding: 0; } }
`;

/** The page's script, after the functions above it. */
const APP = String.raw`
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const n = (x) => Number(x || 0).toLocaleString("en-US");
const plural = (x, one, many) => n(x) + " " + (x === 1 ? one : many || one + "s");
const dur = (ms) => {
  if (!(ms >= 0)) return "";
  const s = ms / 1000;
  if (s < 10) return s.toFixed(1) + " s";
  if (s < 60) return Math.round(s) + " s";
  return Math.floor(s / 60) + " min " + String(Math.round(s % 60)).padStart(2, "0") + " s";
};
const sentence = (s) => { const t = String(s || "").trim(); return t ? t[0].toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? "" : ".") : ""; };
const slashes = (p) => String(p || "").split("\\").join("/");
const quoted = (p) => (/[\s"'$&|;<>()]/.test(p) ? '"' + p.replace(/"/g, '\\"') + '"' : p);
const deltaHtml = (before, after) => {
  const d = after - before;
  if (d === 0) return '<span class="delta same">no change</span>';
  const share = before > 0 ? Math.abs(d) / before * 100 : 0;
  const pct = before > 0 ? " (" + (share < 1 ? "<1" : (d < 0 ? "−" : "+") + Math.round(share)) + "%)" : "";
  return '<span class="delta ' + (d < 0 ? "down" : "up") + '">' + (d < 0 ? "−" : "+") + n(Math.abs(d)) + pct + "</span>";
};

/** The API: JSON both ways, the session's token on every request. An error carries its status and, for a setting of
 * the start step, the field. */
const api = async (path, body) => {
  let r;
  try {
    r = await fetch(path, { method: body === undefined ? "GET" : "POST", headers: { "x-scriptw-token": TOKEN, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  } catch (e) { throw Object.assign(new Error("scriptw is not answering. Is project-gen --ui still running?"), { status: 0 }); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || (r.status === 403 ? "this page's session has ended: open the address scriptw printed" : r.statusText || "the request failed")), { status: r.status, field: data.field });
  return data;
};

const STEPS = ["start", "scope", "run", "review"];
const TITLES = { start: "Start", scope: "Choose a part", run: "Run", review: "Review" };
const PHASES = [["record", "Record build"], ["explore", "Explore in Chrome"], ["edits", "Typed edits"], ["measure", "Measure"]];
const phaseName = (p) => (PHASES.find((x) => x[0] === p) || [p, p])[1];
const DOING = { record: "recording", explore: "exploring in Chrome", edits: "planning typed edits", measure: "measuring" };

/** What the page knows: the session's state as the server says it, and what the page adds (the boxes checked, a request
 * on its way). */
const app = { step: null, cwd: "", start: {}, scope: {}, busy: null, pending: null, phase: "idle", phaseAt: {}, run: null, check: null, checkedKey: "",
  baseline: null, results: null, overlayCheck: null, paths: null, pieces: null, checked: new Set(), lastRunLine: "", focusNext: false };
/** The tree: its folders, the rows shown, which are open, the sort, the search and filter, the row the keys are on. */
const T = { root: null, paths: [], folders: [], rows: [], open: new Set(), shut: new Set(), sort: "name", desc: false, q: "", show: "all", active: -1, activePath: "", on: new Map(), rowH: 30, keep: null };
/** The review: the files kept, open, their diffs and the gaps shown in them, the diff view. */
const R = { view: "unified", keep: new Set(), open: new Set(), gaps: new Map(), diffs: new Map(), allEdits: new Set(), droppedAll: false };
const running = () => app.busy === "run" || PHASES.some((p) => p[0] === app.phase);
const ranOnce = () => app.phase !== "idle" || running();
const locked = () => !!app.busy || !!app.pending || running();
const relPath = (p) => { if (!p) return ""; const c = slashes(app.cwd), x = slashes(p); return c && x.startsWith(c + "/") ? x.slice(c.length + 1) : x === c ? "." : x; };
const programKey = (s) => { const t = (x) => String(x || "").trim(); return JSON.stringify([s.mode || "entry", s.mode === "linked" ? "" : t(s.entry), s.mode === "linked" ? t(s.linkedFile) : "", s.mode === "linked" ? t(s.linkedText) : "", !!s.nativeAny, (s.compilePackages || []).join(",")]); };
const programName = () => {
  const s = app.start || {};
  if (s.mode === "linked") return "linked app" + (app.pieces && app.pieces.length ? ": " + app.pieces.map((p) => p.name).join(", ") : "");
  return s.entry || "";
};

// Notices: toasts for what happened, the dialog for what cannot be undone.
const toast = (text, o = {}) => {
  const kind = o.kind || "info", el = document.createElement("div");
  el.className = "toast " + kind;
  el.setAttribute("role", kind === "error" ? "alert" : "status");
  el.innerHTML = "<p>" + esc(text) + "</p>" + (o.action ? '<button type="button" class="btn small quiet" data-toast-act>' + esc(o.action.label) + "</button>" : "") + '<button type="button" class="x" aria-label="Dismiss"></button>';
  const close = () => el.remove();
  el.querySelector(".x").addEventListener("click", close);
  if (o.action) el.querySelector("[data-toast-act]").addEventListener("click", () => { close(); o.action.run(); });
  const box = $("toasts");
  box.appendChild(el);
  while (box.children.length > 4) box.firstElementChild.remove();
  if (kind !== "error") {
    let timer = setTimeout(close, 6000);
    el.addEventListener("mouseenter", () => clearTimeout(timer));
    el.addEventListener("focusin", () => clearTimeout(timer));
    el.addEventListener("mouseleave", () => { timer = setTimeout(close, 3000); });
  }
};
const confirmDialog = (o) => new Promise((resolve) => {
  const d = $("confirm");
  $("confirm-title").textContent = o.title; $("confirm-body").innerHTML = o.body; $("confirm-ok").textContent = o.ok;
  const done = () => { d.removeEventListener("close", done); resolve(d.returnValue === "ok"); };
  d.addEventListener("close", done);
  d.returnValue = "cancel";
  d.showModal();
});
const copyText = async (text, btn) => {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
    const ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { ok = document.execCommand("copy"); } catch (e2) { ok = false; }
    ta.remove();
  }
  if (btn) { const was = btn.textContent; btn.textContent = ok ? "Copied" : "Copy failed"; setTimeout(() => { btn.textContent = was; }, 1400); }
  if (!ok) toast("The text could not be copied: select it and copy it by hand.", { kind: "error" });
};

/** A log: lines appended in batches, the oldest dropped past a limit; it follows the end until its reader scrolls up,
 * and then offers the way back. */
const logView = (el, jump, limit) => {
  const v = { el, follow: true, queue: [], count: 0, unseen: 0, timer: 0 };
  const lineEl = (line) => {
    const div = document.createElement("div"), m = /^(project-gen|explore|check|with the overlay): /.exec(line);
    if (/failed|threw|page error|\berror\b/i.test(line) && !/refuses nothing/.test(line)) div.className = "bad";
    if (m) { const p = document.createElement("span"); p.className = "p"; p.textContent = m[0]; div.appendChild(p); div.appendChild(document.createTextNode(line.slice(m[0].length))); }
    else div.textContent = line;
    return div;
  };
  const atEnd = () => el.scrollTop + el.clientHeight >= el.scrollHeight - 6;
  v.flush = () => {
    v.timer = 0;
    if (!v.queue.length) return;
    // Whether to follow is decided here, from where the reader is now: at the end (or the log hidden), it follows.
    v.follow = el.clientHeight === 0 ? v.follow : atEnd();
    const frag = document.createDocumentFragment();
    for (const l of v.queue) frag.appendChild(lineEl(l));
    el.appendChild(frag);
    v.count += v.queue.length;
    if (!v.follow) v.unseen += v.queue.length;
    v.queue = [];
    while (v.count > limit) { el.firstChild.remove(); v.count--; }
    if (v.follow) el.scrollTop = el.scrollHeight;
    jump.hidden = v.follow || v.unseen === 0;
    jump.textContent = plural(v.unseen, "new line") + ", show them";
    if (v.onchange) v.onchange();
  };
  v.push = (line) => { v.queue.push(line); if (v.queue.length > limit) v.queue.splice(0, v.queue.length - limit); if (!v.timer) v.timer = setTimeout(v.flush, 40); };
  v.reset = (lines) => { el.textContent = ""; v.count = 0; v.unseen = 0; v.follow = true; v.queue = lines.slice(-limit); v.flush(); jump.hidden = true; if (v.onchange) v.onchange(); };
  v.text = () => [...el.children].map((d) => d.textContent).join("\n");
  v.shown = () => { if (v.follow) el.scrollTop = el.scrollHeight; };
  el.addEventListener("scroll", () => { v.follow = atEnd(); if (v.follow) { v.unseen = 0; jump.hidden = true; } });
  jump.addEventListener("click", () => { v.follow = true; v.unseen = 0; jump.hidden = true; el.scrollTop = el.scrollHeight; el.focus({ preventScroll: true }); });
  return v;
};
const mainLog = logView($("log"), $("log-jump"), 3000), runLog = logView($("run-log"), $("run-jump"), 5000);
mainLog.onchange = () => { $("log-count").textContent = mainLog.count ? plural(mainLog.count, "line") : ""; const last = $("log").lastElementChild; $("log-last").textContent = last ? last.textContent : "Nothing yet."; };
runLog.onchange = () => { $("run-lines").textContent = runLog.count ? plural(runLog.count, "line") : ""; };

// The steps: which can be opened, and why not; the address keeps the step.
const stepInfo = (s) => {
  if (s === "start") return { open: true, done: !!app.check, sub: app.check ? programName() || "Program and options" : "Program and options" };
  if (s === "scope") return app.check ? { open: true, done: ranOnce(), sub: n(app.checked.size) + " of " + plural(app.check.files.length, "file") + " checked" } : { open: false, sub: "Check the program first" };
  if (s === "run") {
    if (!ranOnce()) return { open: false, sub: app.check ? "Run a part first" : "After the part is chosen" };
    if (running()) return { open: true, busy: true, sub: phaseName(app.phase) + "…" };
    if (app.phase === "failed") return { open: true, failed: true, sub: "Failed" };
    return { open: true, done: true, sub: app.run ? "Done in " + dur(app.run.ms) : "Done" };
  }
  if (app.results) { const k = keptEdits(); return { open: true, sub: k ? plural(k, "edit") + " kept" : "No edit kept" }; }
  return { open: false, sub: running() ? "When the run ends" : app.phase === "failed" ? "The run failed" : "After a run" };
};
const allowed = (s) => stepInfo(s).open;
const best = () => (running() ? "run" : app.results ? "review" : app.check ? "scope" : "start");
const go = (s, focus) => {
  if (location.hash === "#" + s) { show(s, focus); return; }
  app.focusNext = !!focus;
  location.hash = s;
};
const route = (initial) => {
  const want = location.hash.slice(1), s = STEPS.includes(want) && allowed(want) ? want : best();
  if (want !== s) {
    history.replaceState(null, "", "#" + s);
    if (!initial && STEPS.includes(want)) toast(TITLES[want] + ": " + stepInfo(want).sub.toLowerCase() + ".");
  }
  show(s, app.focusNext && !initial);
  app.focusNext = false;
};
window.addEventListener("hashchange", () => route(false));
const show = (s, focus) => {
  const changed = app.step !== s;
  app.step = s;
  for (const x of STEPS) $("step-" + x).hidden = x !== s;
  $("logbar").hidden = s === "run";
  document.title = TITLES[s] + " · project-gen";
  if (s === "scope") { T.rowH = rowHeight(); renderTree(); }
  if (s === "run") { renderRun(); runLog.shown(); }
  if (s === "review" && R.dirty) renderReview();
  refresh();
  if (changed) window.scrollTo(0, 0);
  if (focus) $("h-" + s).focus({ preventScroll: true });
};

/** Everything that follows from the state at once: the steps, the status, which buttons work. */
const setButton = (btn, disabled, loading) => {
  if (!btn) return;
  btn.disabled = !!disabled;
  btn.classList.toggle("loading", !!loading);
  if (loading) btn.setAttribute("aria-busy", "true"); else btn.removeAttribute("aria-busy");
};
const refresh = () => {
  for (const a of document.querySelectorAll("#steps a")) {
    const s = a.dataset.step, i = stepInfo(s);
    a.classList.toggle("done", !!i.done && s !== app.step);
    a.classList.toggle("busy", !!i.busy);
    a.classList.toggle("failed", !!i.failed);
    if (s === app.step) a.setAttribute("aria-current", "step"); else a.removeAttribute("aria-current");
    if (i.open) a.removeAttribute("aria-disabled"); else a.setAttribute("aria-disabled", "true");
    const sub = a.querySelector(".s");
    if (sub.textContent !== i.sub) sub.textContent = i.sub;
    a.title = i.open ? "" : i.sub;
  }
  const st = app.conn && app.conn !== "ok" ? "Not connected" : app.pending === "recheck" ? "Checking the overlay…" : app.busy === "check" || app.pending === "check" ? "Checking the program…" : running() ? "Running: " + (DOING[app.phase] || app.phase)
    : app.pending === "drop" ? "Dropping files…" : app.pending === "run" ? "Starting the run…" : app.phase === "failed" ? "The run failed" : app.phase === "done" ? "Run done" : "Ready";
  if ($("status").textContent !== st) $("status").textContent = st;
  const box = $("status-box");
  box.classList.toggle("busy", !!app.busy || !!app.pending);
  box.classList.toggle("ok", !app.busy && !app.pending && app.phase === "done");
  box.classList.toggle("bad", (!app.busy && !app.pending && app.phase === "failed") || (!!app.conn && app.conn !== "ok"));
  $("prog").textContent = programName();
  const busyText = running() ? "project-gen is running a part; this waits for it." : app.busy === "check" ? "project-gen is checking; this waits for it." : "";
  setButton($("check-btn"), locked(), app.pending === "check");
  for (const b of document.querySelectorAll("[data-act=check-again]")) setButton(b, locked(), app.pending === "check");
  $("check-help").classList.toggle("why", !!busyText);
  $("check-help").textContent = busyText || (app.check && programKey(startOf()) !== app.checkedKey ? "The program changed since the last check." : "Lowers it once, with no browser: its files, untyped functions, dynamic sites and refusals.");
  const none = app.checked.size === 0;
  for (const b of document.querySelectorAll(".js-run")) setButton(b, locked() || !app.check || none, app.pending === "run");
  $("run-help").classList.toggle("why", !!busyText || none);
  $("run-help").textContent = busyText || (none ? "Check at least one file or folder." : "Builds it to observe, explores it in Chrome, plans typed edits and measures them, then writes the overlay and the report.");
  const unkept = app.results ? app.results.overlay.filter((f) => !R.keep.has(f.path)).length : 0;
  setButton($("drop-btn"), locked() || unkept === 0, app.pending === "drop");
  $("drop-btn").querySelector(".lbl").textContent = unkept ? "Drop " + plural(unkept, "file") + "…" : "Drop the unchecked files";
  setButton($("recheck-btn"), locked() || !app.results, app.pending === "recheck");
};
setInterval(() => { if (running()) { renderRunTimes(); } }, 1000);

// Start.
const form = $("start-form");
const radio = (name) => { const r = document.querySelector("input[name=" + name + "]:checked"); return r ? r.value : ""; };
const setRadio = (name, v) => { for (const r of document.querySelectorAll("input[name=" + name + "]")) r.checked = r.value === v; };
const MODE_HELP = { entry: "One program, built from its entry module.", linked: "Several WasmGC pieces linked over one shared memory. Each piece is checked and measured as it builds." };
const LEVEL_HELP = { exact: "Only edits that keep the program's meaning exactly as written.", assume: "Also types parameters from the values the run saw. Each such edit states the assumption it makes." };
const TYPES_HELP = { npm: "Reads the types each compiled-in package publishes; a missing @types package is looked up on npm and kept in the build cache.", installed: "Reads only the types already installed, with no network.", off: "Skips the packages' published types." };
const startOf = () => {
  const mode = radio("mode") || "entry", src = radio("src") || "file", budget = Number($("budget").value);
  return { mode, entry: $("entry").value.trim(), linkedFile: mode === "linked" && src === "file" ? $("linked-file").value.trim() : "", linkedText: mode === "linked" && src === "text" ? $("linked-text").value.trim() : "",
    nativeAny: $("native-any").checked, compilePackages: $("packages").value.split(",").map((s) => s.trim()).filter(Boolean), out: $("out").value.trim(),
    level: radio("level") || "exact", budgetMs: budget >= 5 ? Math.round(budget * 1000) : 0, types: radio("types") || "npm" };
};
const fillStart = (s) => {
  setRadio("mode", s.mode || (s.linkedFile || s.linkedText ? "linked" : "entry"));
  setRadio("src", s.linkedText && !s.linkedFile ? "text" : "file");
  $("entry").value = s.entry || ""; $("linked-file").value = s.linkedFile || ""; $("linked-text").value = s.linkedText || "";
  $("native-any").checked = !!s.nativeAny; $("packages").value = (s.compilePackages || []).join(", "); $("out").value = s.out || "";
  setRadio("level", s.level || "exact"); $("budget").value = s.budgetMs ? Math.round(s.budgetMs / 1000) : 30; setRadio("types", s.types || "npm");
  syncStart();
};
const syncStart = () => {
  const mode = radio("mode") || "entry", src = radio("src") || "file";
  for (const el of form.querySelectorAll("[data-mode]")) el.hidden = el.dataset.mode !== mode;
  for (const el of form.querySelectorAll("[data-src]")) el.hidden = el.dataset.src !== src;
  $("mode-help").textContent = MODE_HELP[mode];
  $("level-help").textContent = LEVEL_HELP[radio("level") || "exact"];
  $("types-help").textContent = TYPES_HELP[radio("types") || "npm"];
  $("stale").hidden = !(app.check && app.checkedKey && programKey(startOf()) !== app.checkedKey);
  refresh();
};
const FIELD_IDS = { entry: "entry", linkedFile: "linked-file", linkedText: "linked-text", budget: "budget" };
const fieldError = (field, message) => {
  const id = FIELD_IDS[field], input = id && $(id), err = id && $(id + "-err");
  // A field the start step does not show now (the other kind of program) cannot carry the message.
  if (!input || !err || (message && input.closest("[hidden]"))) return false;
  err.textContent = message ? sentence(message) : ""; err.hidden = !message;
  if (message) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
  return true;
};
/** The start step, shown now (an error is about to be shown on it). */
const toStart = () => { if (app.step !== "start") { go("start"); show("start"); } };
const startError = (message) => { $("start-error").textContent = sentence(message); $("start-error").hidden = false; $("start-error").scrollIntoView({ block: "nearest" }); };
const clearErrors = () => { for (const f of Object.keys(FIELD_IDS)) fieldError(f, ""); $("start-error").hidden = true; };
const validate = (s) => {
  const errs = {};
  if (s.mode === "entry" && !s.entry) errs.entry = "name the program's entry file, for example src/main.ts";
  if (s.mode === "linked" && radio("src") !== "text" && !s.linkedFile) errs.linkedFile = "name the file that holds the linked section";
  if (s.mode === "linked" && radio("src") === "text") {
    if (!s.linkedText) errs.linkedText = "paste the linked section";
    else try { JSON.parse(s.linkedText); } catch (e) { errs.linkedText = "this is not JSON: " + e.message; }
  }
  const b = $("budget").value.trim();
  if (b && !(Number(b) >= 5)) errs.budget = "at least 5 seconds";
  return errs;
};
const showErrors = (errs) => {
  let first = null;
  for (const [f, m] of Object.entries(errs)) if (fieldError(f, m) && !first) first = $(FIELD_IDS[f]);
  if (first) first.focus();
  return !!first;
};
form.addEventListener("input", (e) => {
  const id = e.target.id, field = Object.keys(FIELD_IDS).find((k) => FIELD_IDS[k] === id);
  if (field) fieldError(field, "");
  if (e.target.name === "mode" || e.target.name === "src" || e.target.name === "level" || e.target.name === "types") syncStart();
  else { $("stale").hidden = !(app.check && app.checkedKey && programKey(startOf()) !== app.checkedKey); refresh(); }
});
form.addEventListener("change", (e) => { if (e.target.type === "radio" || e.target.type === "checkbox") syncStart(); });
form.addEventListener("submit", (e) => { e.preventDefault(); doCheck(); });
$("linked-text").addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); doCheck(); } });
const doCheck = async () => {
  if (locked()) return;
  const s = startOf(), errs = validate(s);
  clearErrors();
  if (Object.keys(errs).length) { toStart(); showErrors(errs); return; }
  app.pending = "check"; refresh();
  try {
    const c = await api("/api/check", { start: s });
    const st = await api("/api/state");
    app.start = st.start || s; app.scope = st.scope || {}; app.paths = st.paths; app.pieces = st.pieces;
    setCheck(c, true);
    app.checkedKey = programKey(s);
    $("stale").hidden = true;
    go("scope", true);
  } catch (e) {
    if (e.status === 409) toast(sentence(e.message), { kind: "error" });
    else { toStart(); if (!(e.field && showErrors({ [e.field]: e.message }))) startError(e.message); }
  } finally { app.pending = null; refresh(); }
};

// The scope: the check's figures, the tree, the prefixes.
const allFolders = (root) => { const out = []; const walk = (f) => { for (const s of f.folders) { out.push(s.path); walk(s); } }; walk(root); return out; };
const defaultOpen = (root) => {
  const open = new Set();
  let level = root.folders, shown = root.folders.length + root.files.length;
  for (let d = 0; d < 4 && level.length; d++) {
    const add = level.reduce((a, f) => a + f.folders.length + f.files.length, 0);
    if (d > 0 && shown + add > 60) break;
    for (const f of level) open.add(f.path);
    shown += add;
    level = level.flatMap((f) => f.folders);
  }
  return open;
};
const setCheck = (c, keepPicks) => {
  const before = keepPicks && app.check ? app.checked : null;
  app.check = c;
  T.paths = c.files.map((f) => f.file);
  const kept = before ? T.paths.filter((p) => before.has(p)) : [];
  app.checked = new Set(kept.length ? kept : T.paths.filter((p) => inScope(p, app.scope || {})));
  T.root = scopeTree(c.files); T.folders = allFolders(T.root); T.open = defaultOpen(T.root); T.shut = new Set(); T.active = -1; T.activePath = "";
  renderCheck(); rebuildRows(); selectionChanged();
};
const renderCheck = () => {
  const c = app.check, f = c.files, sum = (k) => f.reduce((a, x) => a + (x[k] || 0), 0);
  const facts = [];
  if (c.pieces && c.pieces.length > 1) facts.push(["Pieces", n(c.pieces.length) + "<small>" + esc(c.pieces.map((p) => p.name).join(", ")) + "</small>"]);
  facts.push(["Files", n(f.length)], ["Functions", n(sum("functions"))], ["Untyped functions", n(sum("untyped"))], ["Dynamic sites", n(sum("dynamic"))]);
  const refused = sum("refused");
  facts.push(["Refusals", n(refused), refused ? "bad" : ""]);
  $("check-facts").innerHTML = facts.map((x) => "<div><dt>" + x[0] + "</dt><dd" + (x[2] ? ' class="' + x[2] + '"' : "") + ">" + x[1] + "</dd></div>").join("");
  const failed = (c.pieces || []).filter((p) => !p.ok);
  $("check-notes").innerHTML = failed.length ? '<div class="callout warn"><p>' + esc(failed.map((p) => p.name || "The program").join(", ")) + " did not build in full: " + (failed.length === 1 ? "its" : "their") + " counts cover what lowered. The run fences what the compiler refuses and explores the rest.</p></div>" : "";
  $("check-lines").innerHTML = c.lines.map((l) => "<li>" + esc(l) + "</li>").join("");
  $("check-more").querySelector("summary").textContent = "What the check said (" + plural(c.lines.length, "line") + ")";
};
const rowHeight = () => parseFloat(getComputedStyle($("tv")).getPropertyValue("--row")) || 30;
const keepFn = () => {
  const q = T.q.toLowerCase(), k = T.show;
  if (!q && k === "all") return null;
  return (f) => (k === "all" || f[k] > 0) && (!q || f.file.toLowerCase().includes(q));
};
const rebuildRows = () => {
  if (!T.root) return;
  T.keep = keepFn();
  T.rows = treeRows(T.root, { open: T.keep ? T.shut : T.open, invert: !!T.keep, sort: T.sort, desc: T.desc, keep: T.keep });
  let i = T.activePath ? T.rows.findIndex((r) => r.path === T.activePath) : -1;
  if (i < 0 && T.active >= 0) i = Math.min(T.active, T.rows.length - 1);
  T.active = i; T.activePath = i >= 0 ? T.rows[i].path : "";
  const filtered = $("filtered");
  if (T.keep) {
    const shown = app.check.files.filter(T.keep).length;
    filtered.hidden = false;
    $("filtered-said").textContent = shown ? plural(shown, "file") + " shown of " + n(app.check.files.length) + "." : "";
    for (const b of filtered.querySelectorAll("[data-act=add-shown], [data-act=drop-shown]")) b.hidden = shown === 0;
  } else filtered.hidden = true;
  renderTree();
};
const nameHtml = (r) => {
  const name = r.name + (r.folder ? "/" : ""), q = T.q.toLowerCase(), at = q ? name.toLowerCase().indexOf(q) : -1;
  return at < 0 ? esc(name) : esc(name.slice(0, at)) + "<mark>" + esc(name.slice(at, at + q.length)) + "</mark>" + esc(name.slice(at + q.length));
};
const cell = (v, cls, bad) => '<span class="' + cls + (v ? bad ? " refused" : "" : " zero") + '">' + n(v) + "</span>";
const rowHtml = (r, i) => {
  const x = r.folder ? r.node.totals : r.node, all = r.folder ? r.node.under.length : 1;
  const on = r.folder ? T.on.get(r.path) || 0 : app.checked.has(r.path) ? 1 : 0;
  const state = on === 0 ? "false" : on === all ? "true" : "mixed";
  const label = (r.folder ? r.path + ", folder of " + plural(all, "file") : r.path) + ": " + n(x.untyped) + " untyped, " + plural(x.dynamic || 0, "dynamic site") + ", " + n(x.refused) + " refused, " + plural(x.functions || 0, "function");
  return '<div class="tr tcols' + (i === T.active ? " active" : "") + (r.folder ? " folder" : "") + '" role="treeitem" id="tr-' + i + '" data-i="' + i + '" aria-level="' + (r.depth + 1) + '" aria-setsize="' + r.size + '" aria-posinset="' + r.pos +
    '" aria-checked="' + state + '"' + (r.folder ? ' aria-expanded="' + r.open + '"' : "") + ' aria-label="' + esc(label) + '" style="--d:' + r.depth + '">' +
    '<span class="c-name"><span class="tw" data-tw></span><span class="cb" data-cb></span><span class="nm" title="' + esc(r.path) + '">' + nameHtml(r) + "</span></span>" +
    cell(x.untyped, "c-un") + '<span class="c-dy"><span class="bar" title="' + Math.round(r.share * 100) + '% of its folder\'s"><i style="width:' + (r.share * 100).toFixed(1) + '%"></i></span><span class="v' + (x.dynamic ? "" : " zero") + '">' + n(x.dynamic) + "</span></span>" +
    cell(x.refused, "c-rf", true) + cell(x.functions, "c-fn") + "</div>";
};
const renderTree = () => {
  const tv = $("tv");
  if (!T.root || $("step-scope").hidden) return;
  const rows = T.rows, h = T.rowH;
  $("tv-space").style.height = rows.length * h + "px";
  const top = tv.scrollTop, view = tv.clientHeight || 480;
  const from = Math.max(0, Math.floor(top / h) - 8), to = Math.min(rows.length, Math.ceil((top + view) / h) + 8);
  let html = "";
  for (let i = from; i < to; i++) html += rowHtml(rows[i], i);
  // Rows are drawn again only when they changed: a row replaced under the pointer loses its click.
  const box = $("tv-rows"), shift = "translateY(" + from * h + "px)";
  if (box.style.transform !== shift) box.style.transform = shift;
  if (html !== T.drawn) { box.innerHTML = html; T.drawn = html; }
  const empty = $("tv-empty");
  empty.hidden = rows.length > 0;
  if (!rows.length) empty.innerHTML = T.keep ? "<p>No file " + (T.q ? "matches “" + esc(T.q) + "”" + (T.show !== "all" ? " with this filter" : "") : "has what this filter shows") + '.</p><button type="button" class="btn small" data-act="clear-filter">Clear the filter</button>' : "<p>The check found no file of the program's own.</p>";
  if (T.active >= from && T.active < to) tv.setAttribute("aria-activedescendant", "tr-" + T.active); else tv.removeAttribute("aria-activedescendant");
};
let treeFrame = 0;
$("tv").addEventListener("scroll", () => { if (!treeFrame) treeFrame = requestAnimationFrame(() => { treeFrame = 0; renderTree(); }); });
window.addEventListener("resize", () => { T.rowH = rowHeight(); renderTree(); });
const setActive = (i, scroll) => {
  T.active = i; T.activePath = T.rows[i] ? T.rows[i].path : "";
  if (scroll) {
    const tv = $("tv"), top = i * T.rowH;
    if (top < tv.scrollTop) tv.scrollTop = top;
    else if (top + T.rowH > tv.scrollTop + tv.clientHeight) tv.scrollTop = top + T.rowH - tv.clientHeight;
  }
  renderTree();
};
const setOpen = (path, open) => {
  const set = T.keep ? T.shut : T.open;
  if (open === !!T.keep) set.delete(path); else set.add(path);
  rebuildRows();
};
const toggleCheck = (i) => {
  const r = T.rows[i];
  if (!r) return;
  if (r.folder) { const under = r.node.under, all = (T.on.get(r.path) || 0) === under.length; for (const p of under) { if (all) app.checked.delete(p); else app.checked.add(p); } }
  else if (app.checked.has(r.path)) app.checked.delete(r.path); else app.checked.add(r.path);
  selectionChanged();
};
let prefixTimer = 0;
const selectionChanged = () => {
  T.on = checkedUnder(T.root, app.checked);
  renderTree(); renderTotals(); refresh();
  clearTimeout(prefixTimer);
  prefixTimer = setTimeout(renderPrefixes, 30);
};
const renderTotals = () => {
  const files = app.check.files, picked = files.filter((f) => app.checked.has(f.file)), sum = (xs, k) => xs.reduce((a, f) => a + (f[k] || 0), 0);
  const dyn = sum(picked, "dynamic"), all = sum(files, "dynamic"), share = all ? dyn / all : 0;
  $("tfoot").innerHTML = '<span class="c-name"><span>' + n(picked.length) + " of " + plural(files.length, "file") + " checked</span></span>" + cell(sum(picked, "untyped"), "c-un") +
    '<span class="c-dy"><span class="bar" title="' + Math.round(share * 100) + '% of the program\'s dynamic sites"><i style="width:' + (share * 100).toFixed(1) + '%"></i></span><span class="v">' + n(dyn) + "</span></span>" +
    cell(sum(picked, "refused"), "c-rf", true) + cell(sum(picked, "functions"), "c-fn");
};
const renderPrefixes = () => {
  if (!app.check) return;
  const code = $("include"), prefixes = selectionPrefixes(T.paths, [...app.checked]);
  code.classList.toggle("none", app.checked.size === 0 || prefixes.length === 0);
  code.textContent = app.checked.size === 0 ? "Nothing is checked." : prefixes.length ? "--include " + prefixes.join(",") : "The whole program: no --include.";
  document.querySelector("[data-copy=include]").hidden = app.checked.size === 0 || prefixes.length === 0;
};
// A click focuses the tree and picks its row itself; focus from the keyboard starts on the first row.
$("tv").addEventListener("pointerdown", () => { $("tv").classList.remove("kb"); T.pointer = true; });
for (const type of ["pointerup", "pointercancel"]) $("tv").addEventListener(type, () => setTimeout(() => { T.pointer = false; }));
$("tv").addEventListener("click", (e) => {
  const tr = e.target.closest(".tr");
  if (!tr) return;
  const i = Number(tr.dataset.i), r = T.rows[i];
  T.active = i; T.activePath = r.path;
  if (e.target.closest("[data-cb]") || !r.folder) toggleCheck(i);
  else setOpen(r.path, !r.open);
});
$("tv").addEventListener("focus", () => { if (T.active < 0 && T.rows.length && !T.pointer) setActive(0, true); });
$("tv").addEventListener("keydown", (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const page = Math.max(1, Math.floor($("tv").clientHeight / T.rowH) - 1), act = treeKey(e.key, T.rows, T.active, page);
  if (!act) return;
  e.preventDefault();
  $("tv").classList.add("kb");
  if (act.kind === "move") setActive(act.at, true);
  else if (act.kind === "toggle") { setActive(act.at, true); toggleCheck(act.at); }
  else { T.active = act.at; T.activePath = T.rows[act.at].path; setOpen(T.activePath, act.kind === "expand"); }
});
const syncSort = () => {
  for (const b of $("thead").querySelectorAll("[data-sort]")) {
    const on = b.dataset.sort === T.sort, name = b.textContent.trim();
    b.setAttribute("aria-pressed", String(on));
    b.classList.toggle("asc", on && !T.desc);
    b.setAttribute("aria-label", "Sort by " + name.toLowerCase() + (on ? (T.desc ? ", largest first" : b.dataset.sort === "name" ? ", A to Z" : ", smallest first") + " (now)" : ""));
  }
};
$("thead").addEventListener("click", (e) => {
  const b = e.target.closest("[data-sort]");
  if (!b) return;
  const k = b.dataset.sort;
  if (T.sort === k) T.desc = !T.desc; else { T.sort = k; T.desc = k !== "name"; }
  syncSort(); rebuildRows();
});
let searchTimer = 0;
$("q").addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { T.q = $("q").value.trim(); T.shut = new Set(); $("tv").scrollTop = 0; rebuildRows(); }, 60); });
$("q").addEventListener("keydown", (e) => { if (e.key === "Escape" && $("q").value) { e.preventDefault(); clearFilter(); } if (e.key === "ArrowDown") { e.preventDefault(); $("tv").focus(); } });
$("show").addEventListener("change", () => { T.show = $("show").value; T.shut = new Set(); $("tv").scrollTop = 0; rebuildRows(); });
const clearFilter = () => { $("q").value = ""; T.q = ""; $("show").value = "all"; T.show = "all"; T.shut = new Set(); rebuildRows(); };
document.addEventListener("keydown", (e) => {
  const t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && app.step === "scope") { e.preventDefault(); $("q").focus(); $("q").select(); }
});

// The run.
const partText = () => {
  const inc = (app.scope && app.scope.include) || [];
  if (!inc.length) return "the whole program";
  const files = app.check ? app.check.files.filter((f) => inScope(f.file, app.scope)).length : 0;
  return inc.slice(0, 4).join(", ") + (inc.length > 4 ? " and " + n(inc.length - 4) + " more" : "") + (files ? " (" + n(files) + " of " + plural(app.check.files.length, "file") + ")" : "");
};
const lastReached = () => { let k = -1; PHASES.forEach((p, i) => { if (app.phaseAt[p[0]]) k = i; }); return k; };
const phaseState = (i) => {
  const at = PHASES.findIndex((p) => p[0] === app.phase);
  if (running()) return i < at ? "done" : i === at ? "now" : "wait";
  if (app.phase === "done") return "done";
  if (app.phase === "failed") { const k = lastReached(); return i < k ? "done" : i === k ? "failed" : "wait"; }
  return "wait";
};
const renderRunTimes = () => {
  const now = Date.now(), at = app.phaseAt || {};
  [...$("phases").children].forEach((li, i) => {
    const state = phaseState(i), start = at[PHASES[i][0]], next = PHASES[i + 1] ? at[PHASES[i + 1][0]] : 0;
    const end = next || (state === "now" ? now : at.done || now);
    li.querySelector(".tm").textContent = start && state !== "wait" ? dur(Math.max(0, end - start)) : "";
  });
  const t0 = at.record;
  if (running() && t0) $("run-lede").textContent = "Working on " + partText() + ". " + dur(now - t0) + " so far.";
};
const renderRun = () => {
  [...$("phases").children].forEach((li, i) => {
    const state = phaseState(i);
    li.className = "phase " + state;
    li.querySelector(".st").textContent = ", " + { done: "done", now: "running", failed: "failed", wait: "not started" }[state];
    li.querySelector(".doing").textContent = state === "now" ? app.lastRunLine : "";
  });
  const end = $("run-end"), r = app.run;
  if (running()) { end.innerHTML = ""; }
  else if (app.phase === "failed") {
    $("run-lede").textContent = "The run on " + partText() + " stopped with an error" + (r ? " after " + dur(r.ms) : "") + ".";
    const k = lastReached();
    end.innerHTML = '<div class="callout bad"><p><b>The run failed' + (k >= 0 ? " while " + esc(DOING[PHASES[k][0]]) : "") + ".</b> The log has everything it said. The error:</p><pre>" + esc((r && r.error) || "no message") + '</pre><div class="row">' +
      '<button type="button" class="btn" data-act="again">Back to the part</button><button type="button" class="btn" data-go="start">Change the options</button>' +
      '<button type="button" class="btn primary js-run" data-act="run"><span class="lbls"><span class="lbl">Run it again</span><span class="lbl-busy"><span class="spin" aria-hidden="true"></span>Starting…</span></span></button></div></div>';
  } else if (app.phase === "done") {
    $("run-lede").textContent = "The run on " + partText() + " finished" + (r ? " in " + dur(r.ms) : "") + ".";
    end.innerHTML = '<div class="callout ok"><p><b>Done.</b> ' + (app.results ? plural(keptEdits(), "typed edit") + " kept." : "Reading the results…") + '</p><div class="row"><button type="button" class="btn primary" data-go="review"' + (app.results ? "" : " disabled") + ">Review the result</button></div></div>";
  } else { end.innerHTML = ""; $("run-lede").textContent = "No run yet."; }
  renderRunTimes(); refresh();
};
const startRun = async () => {
  if (locked() || !app.check || app.checked.size === 0) return;
  const include = selectionPrefixes(T.paths, [...app.checked]);
  app.pending = "run"; refresh();
  const sent = Date.now();
  try {
    await api("/api/run", { start: startOf(), include });
    app.scope = { include, exclude: [] }; app.start = startOf();
    // The event stream may already have said the run started; else it says so in a moment.
    if (!(app.phaseAt.record >= sent - 1000)) newRun(sent);
    go("run", true);
  } catch (e) {
    if (e.status === 409) toast(sentence(e.message), { kind: "error" });
    else if (e.field) { toStart(); if (!showErrors({ [e.field]: e.message })) startError(e.message); }
    else toast(sentence(e.message), { kind: "error" });
  } finally { app.pending = null; refresh(); if (app.step === "run") renderRun(); }
};
/** A run started (here or in another tab): what the last one left goes. */
const newRun = (at) => {
  if (app.phaseAt.record === at) return;
  app.phase = app.phase === "idle" || app.phase === "done" || app.phase === "failed" ? "record" : app.phase;
  app.phaseAt = { record: at }; app.run = null; app.lastRunLine = ""; app.overlayCheck = null; app.baseline = app.check;
  runLog.reset([]);
  if (app.results) { setResults(null); if (app.step === "review") go("run"); }
};

// The review.
const keptEdits = () => {
  const a = app.results && app.results.assistant;
  if (!a) return 0;
  return a.edits.kept.length + (a.copies || []).filter((c) => !c.withheld).reduce((x, c) => x + c.kept.length, 0);
};
const editsOf = (path) => {
  const a = app.results && app.results.assistant;
  if (!a) return [];
  return [...a.edits.kept.filter((e) => e.file === path), ...(a.copies || []).filter((c) => !c.withheld && c.file === path).flatMap((c) => c.kept)].sort((x, y) => x.line - y.line);
};
const setResults = (r) => {
  app.results = r;
  R.diffs = new Map(); R.gaps = new Map(); R.allEdits = new Set(); R.droppedAll = false; R.changed = false;
  R.keep = new Set(r ? r.overlay.map((f) => f.path) : []);
  R.open = new Set(r ? (r.overlay.length <= 3 ? r.overlay : r.overlay.slice(0, 1)).map((f) => f.path) : []);
  R.dirty = true;
  if (app.step === "review" && r) renderReview();
  refresh();
};
const loadResults = async () => {
  const st = await api("/api/state");
  app.scope = st.scope || app.scope; app.paths = st.paths; app.pieces = st.pieces; app.baseline = st.baseline; app.overlayCheck = st.overlayCheck; app.run = st.run || app.run;
  setResults(st.results);
};
const gauge = (label, v, base, cls, extra) => '<div class="gauge ' + cls + '"><span class="gl">' + label + '</span><span class="track" aria-hidden="true"><span class="fill" style="width:' + (base > 0 ? Math.min(100, v / base * 100) : 0).toFixed(1) + '%"></span></span><span class="gv"><b>' + n(v) + "</b> " + (extra || "") + "</span></div>";
const renderReview = () => {
  R.dirty = false;
  const r = app.results;
  if (!r) return;
  const a = r.assistant, m = a && a.measure, kept = keptEdits();
  let lede;
  if (!a) lede = "The run left no record of its edits: the log says why.";
  else if (a.withheld) lede = "No edit was applied: with them, the program's dynamic sites did not go down.";
  else if (!kept) lede = "No typed edit was kept: none type-checked and lowered the program's dynamic sites.";
  else {
    const made = Math.max(r.overlay.length, (a.applied && a.applied.overlay && a.applied.overlay.length) || 0), dropped = made - r.overlay.length;
    lede = "Kept " + plural(kept, "typed edit") + " in " + plural(made, "file") + (dropped ? " (" + n(dropped) + " since dropped from the overlay)" : "") + (m ? ". With them the program's own dynamic sites went from " + n(m.before.dynamicSites) + " to " + n(m.after.dynamicSites) + "." : ".");
  }
  $("review-lede").textContent = lede;
  let html = "";
  if (m) {
    const b = m.before.dynamicSites, f = m.after.dynamicSites;
    html += '<div class="gauges" role="group" aria-label="Dynamic sites, the program\'s own">' + gauge("As written", b, b, "before", "dynamic sites") + gauge("With the edits", f, b, "after", deltaHtml(b, f)) + "</div>";
    if (m.before.generatedSites !== undefined && m.after.generatedSites !== undefined) html += '<p class="help gauge-note">In code the compiler generates (dispatchers, helpers), counted apart: ' + n(m.before.generatedSites) + " → " + n(m.after.generatedSites) + " " + deltaHtml(m.before.generatedSites, m.after.generatedSites) + ".</p>";
  } else html += '<p class="empty">The run measured nothing: the log says why.</p>';
  if (a && a.withheld) html += '<div class="callout warn"><p><b>No edit applied.</b> ' + esc(sentence(a.withheld.reason)) + "</p><p class=\"help\">It planned " + plural(a.withheld.edits, "edit") + (a.withheld.copies ? " and " + plural(a.withheld.copies, "typed copy", "typed copies") : "") + "; with them the program measured " + plural(a.withheld.measured.dynamicSites, "dynamic site") + " and " + plural(a.withheld.measured.refusals, "refusal") + ".</p></div>";
  const facts = [];
  if (a) facts.push(["Typed edits kept", n(kept) + (a.edits.dropped.length ? "<small>" + n(a.edits.dropped.length) + " dropped</small>" : "")]);
  facts.push(["Files in the overlay", n(r.overlay.length)]);
  if (r.exploration) facts.push(["Functions reached", n(r.exploration.reached) + "<small>of " + n(r.exploration.functions) + "</small>"]);
  if (m) facts.push(["Refusals", m.before.refusals === m.after.refusals ? n(m.after.refusals) : n(m.before.refusals) + " → " + n(m.after.refusals)]);
  if (app.run && app.run.ok) facts.push(["Run time", dur(app.run.ms)]);
  html += '<dl class="facts">' + facts.map((x) => "<div><dt>" + x[0] + "</dt><dd>" + x[1] + "</dd></div>").join("") + "</dl>";
  if (a && a.scope) {
    const s = a.scope, part = s.include.length ? s.include.map(esc).join(", ") : "everything";
    html += '<div class="table-scroll"><table class="data"><thead><tr><th>Dynamic sites</th><th class="num">As written</th><th class="num">With the edits</th><th class="num">Change</th></tr></thead><tbody>' +
      "<tr><td>In the chosen part <span class=\"help\">(" + part + ")</span></td><td class=\"num\">" + n(s.before) + '</td><td class="num">' + n(s.after) + '</td><td class="num">' + deltaHtml(s.before, s.after) + "</td></tr>" +
      '<tr><td>Outside it</td><td class="num">' + n(s.outsideBefore) + '</td><td class="num">' + n(s.outsideAfter) + '</td><td class="num">' + deltaHtml(s.outsideBefore, s.outsideAfter) + "</td></tr></tbody></table></div>";
  }
  if (m && m.pieces) {
    html += '<div class="table-scroll"><table class="data"><thead><tr><th>Piece</th><th class="num">As written</th><th class="num">With the edits</th><th class="num">Change</th><th class="num">Refusals</th></tr></thead><tbody>' +
      m.pieces.map((p) => { const b = p.before.dynamicSites, f = p.after.dynamicSites; return "<tr><td><code>" + esc(p.name) + '</code></td><td class="num">' + n(b) + '</td><td class="num"><span class="minibar" aria-hidden="true"><i style="width:' + (b > 0 ? Math.min(100, f / b * 100) : 0).toFixed(1) + '%"></i></span>' + n(f) + '</td><td class="num">' + deltaHtml(b, f) + '</td><td class="num">' + (p.before.refusals === p.after.refusals ? n(p.after.refusals) : n(p.before.refusals) + " → " + n(p.after.refusals)) + "</td></tr>"; }).join("") + "</tbody></table></div>";
  }
  const stubbed = r.linked && r.linked.stubbed ? Object.entries(r.linked.stubbed) : [];
  if (stubbed.length) html += '<p class="help">Imports nothing supplied, each answered 0 while exploring (times called): ' + stubbed.map(([k, v]) => "<code>" + esc(k) + "</code> " + n(v)).join(", ") + ".</p>";
  if (a && a.edits.dropped.length) html += '<details class="more"><summary>Edits proposed and dropped (' + n(a.edits.dropped.length) + ')</summary><div class="table-scroll"><table class="data"><thead><tr><th>Where</th><th>Rule</th><th>Why it was dropped</th></tr></thead><tbody>' + a.edits.dropped.slice(0, 300).map((e) => "<tr><td><code>" + esc(e.file) + ":" + e.line + "</code></td><td>" + esc(e.rule) + "</td><td>" + esc(e.reason) + "</td></tr>").join("") + "</tbody></table></div></details>";
  if (r.errors && r.errors.length) html += '<details class="more"><summary>' + plural(r.errors.length, "page error") + ' while exploring</summary><ul class="lines">' + r.errors.slice(0, 50).map((e) => "<li><code>" + esc(e) + "</code></li>").join("") + "</ul></details>";
  $("review-summary").innerHTML = html;
  renderOverlay(); renderRecheck(); renderBuild();
  $("report-link").hidden = !r.report;
  $("report-link").href = "/out/report.html?t=" + TOKEN;
  refresh();
};
const diffOf = (f) => {
  if (!R.diffs.has(f.path)) R.diffs.set(f.path, f.source === null || f.copy === null ? null : lineDiff(f.source, f.copy));
  return R.diffs.get(f.path);
};
const fileIndex = (path) => app.results.overlay.findIndex((f) => f.path === path);
const renderOverlay = () => {
  const files = app.results.overlay;
  $("overlay-bar").hidden = files.length === 0;
  if (!files.length) {
    const a = app.results.assistant;
    $("overlay").innerHTML = '<div class="empty-state"><p><b>' + (R.droppedAll ? "Every file was dropped: the overlay is empty." : "The overlay is empty.") + "</b> A build with <code>--profile</code> reads the sources as they are.</p>" +
      (R.droppedAll ? "" : "<p>" + (a && a.withheld ? "The edits were planned but withheld (above). " : "") + "A longer exploration, the assume level, or another part may find edits that hold.</p>") +
      '<div class="row"><button type="button" class="btn" data-act="again">Choose another part</button><button type="button" class="btn" data-go="start">Change the options</button></div></div>';
    return;
  }
  $("overlay").innerHTML = files.map((f, i) => {
    const d = diffOf(f), add = d ? d.filter((l) => l.k === "a").length : 0, del = d ? d.filter((l) => l.k === "d").length : 0, open = R.open.has(f.path), keep = R.keep.has(f.path);
    return '<article class="file' + (keep ? "" : " out") + '" id="file-' + i + '"><div class="file-head">' +
      '<input type="checkbox" data-keep="' + esc(f.path) + '"' + (keep ? " checked" : "") + ' aria-label="Keep ' + esc(f.path) + ' in the overlay">' +
      '<button type="button" class="disc" data-disc="' + i + '" aria-expanded="' + open + '" aria-controls="fb-' + i + '"><span class="chev" aria-hidden="true"></span><code class="fp">' + esc(f.path) + "</code>" + (f.as ? '<span class="as">as <code>' + esc(f.as.slice(f.as.lastIndexOf("/") + 1)) + "</code></span>" : "") + "</button>" +
      (f.stale ? '<span class="tag warn" title="The source changed since the run: a build reads the source as it is now">source changed</span>' : "") + (keep ? "" : '<span class="tag">to drop</span>') +
      '<span class="fstat"><span>' + plural(f.edits, "edit") + (f.fences ? ", " + n(f.fences) + " fenced" : "") + "</span>" + (d ? '<span><span class="a">+' + n(add) + '</span> <span class="d">−' + n(del) + "</span></span>" : "") + "</span>" +
      '</div><div class="file-body" id="fb-' + i + '"' + (open ? "" : " hidden") + "></div></article>";
  }).join("");
  for (const f of files) if (R.open.has(f.path)) renderFileBody(f);
  syncFilesOpen();
  syncKeep();
};
const syncFilesOpen = () => { document.querySelector("[data-act=files-open]").textContent = app.results && app.results.overlay.every((f) => R.open.has(f.path)) ? "Collapse all" : "Expand all"; };
const renderFileBody = (f) => {
  const i = fileIndex(f.path), body = $("fb-" + i);
  if (!body) return;
  const edits = editsOf(f.path);
  const parts = diffOf(f) ? diffParts(diffOf(f), 3, R.gaps.get(f.path) || new Set()) : [];
  const gaps = parts.filter((p) => p.kind === "gap" && parts.length > 1).length;
  const many = edits.length > 8 && !R.allEdits.has(f.path), shown = many ? edits.slice(0, 6) : edits;
  body.innerHTML = (edits.length ? '<ul class="edits" aria-label="Edits in ' + esc(f.path) + '">' + shown.map((e) => '<li><button type="button" class="linkish" data-jump="' + e.line + '" data-file="' + i + '" aria-label="Show line ' + e.line + ' in the diff">line ' + e.line + '</button><span class="et">' + esc(e.text) + '</span><span class="rule">' + esc(e.rule) + "</span></li>").join("") +
      (many ? '<li class="more-edits"><button type="button" class="linkish" data-all-edits="' + i + '">Show all ' + n(edits.length) + " edits</button></li>" : "") + "</ul>" : "") +
    (f.stale ? '<div class="file-tools"><span>The source changed since the run, so a build reads the source as it is now, not this copy. A new run makes a fresh copy.</span></div>' : "") +
    (gaps ? '<div class="file-tools"><button type="button" class="linkish" data-all-lines="' + i + '">Show every line</button></div>' : "") +
    '<div class="diffwrap" tabindex="0" role="region" aria-label="' + esc(f.path) + ', the source beside its typed copy">' + diffHtml(f) + "</div>";
};
const marked = (text, span) => {
  if (!span || span[0] + span[1] === 0) return esc(text);
  const mid = text.slice(span[0], text.length - span[1]);
  return mid ? esc(text.slice(0, span[0])) + "<mark>" + esc(mid) + "</mark>" + esc(text.slice(text.length - span[1])) : esc(text);
};
const SIGN = { c: "", d: '<span aria-hidden="true">−</span><span class="vh">removed</span>', a: '<span aria-hidden="true">+</span><span class="vh">added</span>' };
const unifiedRows = (lines) => {
  let html = "";
  const row = (l, code) => '<tr class="' + l.k + '" data-a="' + (l.a || "") + '" data-b="' + (l.b || "") + '"><td class="ln">' + (l.a || "") + '</td><td class="ln">' + (l.b || "") + '</td><td class="sg">' + SIGN[l.k] + '</td><td class="cd">' + code + "</td></tr>";
  for (let i = 0; i < lines.length;) {
    if (lines[i].k === "c") { html += row(lines[i], esc(lines[i].text)); i++; continue; }
    const d = [], a = [];
    for (; i < lines.length && lines[i].k !== "c"; i++) (lines[i].k === "d" ? d : a).push(lines[i]);
    const spans = d.map((x, t) => (a[t] ? inlineSpan(x.text, a[t].text) : null));
    for (let t = 0; t < d.length; t++) html += row(d[t], marked(d[t].text, spans[t]));
    for (let t = 0; t < a.length; t++) html += row(a[t], marked(a[t].text, spans[t]));
  }
  return html;
};
const splitRowsHtml = (lines) => splitRows(lines).map((x) => {
  const span = x.l && x.r && x.l.k === "d" ? inlineSpan(x.l.text, x.r.text) : null;
  const side = (l, k) => (!l ? '<td class="ln e"></td><td class="cd e"></td>' : '<td class="ln' + (l.k === "c" ? "" : " " + k) + '">' + (k === "d" ? l.a : l.b) + '</td><td class="cd' + (l.k === "c" ? "" : " " + k) + '">' + (l.k === "c" ? esc(l.text) : '<span class="vh">' + (l.k === "d" ? "removed: " : "added: ") + "</span>" + marked(l.text, span)) + "</td>");
  return '<tr data-a="' + (x.l ? x.l.a || "" : "") + '" data-b="' + (x.r ? x.r.b || "" : "") + '">' + side(x.l, "d") + side(x.r, "a") + "</tr>";
}).join("");
const splitView = () => R.view === "split" && window.innerWidth >= 760;
const diffHtml = (f) => {
  const d = diffOf(f);
  if (!d) return '<p class="empty" style="padding: 0 12px">The source or its copy cannot be read.</p>';
  const parts = diffParts(d, 3, R.gaps.get(f.path) || new Set());
  if (parts.length === 1 && parts[0].kind === "gap") return '<p class="empty" style="padding: 0 12px">The copy reads the same as its source.</p>';
  const split = splitView(), i = fileIndex(f.path);
  let html = '<table class="diff' + (split ? " split" : "") + '">' + (split ? '<colgroup><col class="cw-ln"><col><col class="cw-ln"><col></colgroup>' : "") + "<tbody>";
  for (const p of parts) {
    if (p.kind === "gap") { html += '<tr class="gap"><td colspan="4"><button type="button" data-gap="' + p.id + '" data-file="' + i + '">Show ' + plural(p.count, "unchanged line") + "</button></td></tr>"; continue; }
    html += '<tr class="hh"><td colspan="4"><span class="hr">@@ -' + p.a + "," + p.al + " +" + p.b + "," + p.bl + " @@</span>" + esc(p.title) + "</td></tr>";
    html += split ? splitRowsHtml(p.lines) : unifiedRows(p.lines);
  }
  return html + "</tbody></table>";
};
const syncKeep = () => {
  const files = app.results ? app.results.overlay : [], kept = files.filter((f) => R.keep.has(f.path)).length;
  $("keep-said").textContent = files.length ? n(kept) + " of " + plural(files.length, "file") + " kept" : "";
  refresh();
};
const jumpTo = (fi, line) => {
  const f = app.results.overlay[fi];
  if (!f) return;
  const find = () => $("fb-" + fi).querySelector('tr[data-a="' + line + '"]') || $("fb-" + fi).querySelector('tr[data-b="' + line + '"]');
  let tr = find();
  if (!tr) {
    const d = diffOf(f), at = d ? d.findIndex((l) => l.a === line || l.b === line) : -1, gaps = R.gaps.get(f.path) || new Set();
    if (at >= 0) for (const p of diffParts(d, 3, gaps)) if (p.kind === "gap" && at >= p.id && at < p.id + p.count) gaps.add(p.id);
    R.gaps.set(f.path, gaps); renderFileBody(f); tr = find();
  }
  if (!tr) return;
  tr.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  tr.classList.remove("flash"); void tr.offsetWidth; tr.classList.add("flash");
};
$("overlay").addEventListener("change", (e) => {
  const box = e.target.closest("[data-keep]");
  if (!box) return;
  if (box.checked) R.keep.add(box.dataset.keep); else R.keep.delete(box.dataset.keep);
  const art = box.closest(".file");
  art.classList.toggle("out", !box.checked);
  const tag = art.querySelector(".tag:not(.warn)");
  if (!box.checked && !tag) art.querySelector(".fstat").insertAdjacentHTML("beforebegin", '<span class="tag">to drop</span>');
  if (box.checked && tag) tag.remove();
  syncKeep();
});
for (const r of document.querySelectorAll("input[name=view]")) r.addEventListener("change", () => { R.view = radio("view"); if (app.results) for (const f of app.results.overlay) if (R.open.has(f.path)) renderFileBody(f); });
const doDrop = async () => {
  const files = app.results.overlay.map((f) => f.path).filter((p) => !R.keep.has(p));
  if (!files.length || locked()) return;
  const out = relPath(app.results.out);
  const ok = await confirmDialog({ title: "Drop " + plural(files.length, "file") + " from the overlay?",
    body: "<p>" + (files.length === 1 ? "Its typed copy is" : "Their typed copies are") + " deleted from <code>" + esc(out) + "/src</code>:</p><ul>" + files.slice(0, 40).map((p) => "<li><code>" + esc(p) + "</code></li>").join("") + (files.length > 40 ? "<li>and " + n(files.length - 40) + " more</li>" : "") +
      "</ul><p>The sources are not touched. Only a new run makes " + (files.length === 1 ? "this copy" : "these copies") + " again.</p>", ok: "Drop " + plural(files.length, "file") });
  if (!ok) return;
  app.pending = "drop"; refresh();
  try {
    const r = await api("/api/overlay/drop", { files });
    const keepOpen = R.open, diffs = R.diffs;
    app.results = r; app.overlayCheck = null; R.keep = new Set(r.overlay.map((f) => f.path)); R.open = keepOpen; R.diffs = diffs; R.droppedAll = r.overlay.length === 0;
    R.changed = true;
    renderReview();
    $("h-overlay").focus({ preventScroll: true });
    toast("Dropped " + plural(files.length, "file") + " from the overlay.", { kind: "ok" });
  } catch (e) { toast(sentence(e.message), { kind: "error" }); }
  finally { app.pending = null; refresh(); }
};
const doRecheck = async () => {
  if (locked()) return;
  app.pending = "recheck"; refresh();
  $("recheck").setAttribute("aria-busy", "true");
  try { app.overlayCheck = await api("/api/check-overlay", {}); renderRecheck(); toast("Checked the program with the overlay.", { kind: "ok" }); }
  catch (e) { toast(sentence(e.message), { kind: "error" }); }
  finally { app.pending = null; $("recheck").removeAttribute("aria-busy"); refresh(); }
};
const fromTo = (b, a) => (b === a ? '<span class="same-n">' + n(a) + "</span>" : n(b) + " → " + n(a) + " " + deltaHtml(b, a));
const renderRecheck = () => {
  const c = app.overlayCheck, base = app.baseline || app.check, el = $("recheck");
  if (!c) { el.innerHTML = '<p class="empty">' + (R.changed ? "Not checked since files were dropped" : "Not checked since the run") + (app.results && !app.results.overlay.length ? ": with the overlay empty, the program reads as it did before the run" : "") + ".</p>"; return; }
  let html = "";
  if (base) {
    const inc = (app.scope && app.scope.include) || [];
    const d = checkDelta(base.files, c.files, inc.length ? (f) => inScope(f, app.scope) : null);
    const row = (label, x) => "<tr><td>" + label + '</td><td class="num">' + fromTo(x.before.untyped, x.after.untyped) + '</td><td class="num">' + fromTo(x.before.dynamic, x.after.dynamic) + '</td><td class="num">' + fromTo(x.before.refused, x.after.refused) + "</td></tr>";
    html += '<div class="table-scroll"><table class="data"><thead><tr><th>Before the run → with the overlay</th><th class="num">Untyped functions</th><th class="num">Dynamic sites</th><th class="num">Refusals</th></tr></thead><tbody>' + row("The whole program", d.program) + (d.part ? row("The chosen part", d.part) : "") + "</tbody></table></div>";
    if (d.files.length) {
      const cellOf = (f, k) => fromTo(f.before ? f.before[k] : 0, f.after ? f.after[k] : 0);
      html += '<details class="more"' + (d.files.length <= 12 ? " open" : "") + "><summary>" + plural(d.files.length, "file") + ' changed</summary><div class="table-scroll recheck-files"><table class="data"><thead><tr><th>File</th><th class="num">Untyped</th><th class="num">Dynamic sites</th><th class="num">Refusals</th></tr></thead><tbody>' +
        d.files.slice(0, 300).map((f) => "<tr><td><code>" + esc(f.file) + '</code></td><td class="num">' + cellOf(f, "untyped") + '</td><td class="num">' + cellOf(f, "dynamic") + '</td><td class="num">' + cellOf(f, "refused") + "</td></tr>").join("") +
        (d.files.length > 300 ? '<tr><td colspan="4" class="help">and ' + n(d.files.length - 300) + " more</td></tr>" : "") + "</tbody></table></div></details>";
    } else html += '<p class="help">No file reads differently with the overlay.</p>';
  }
  html += '<details class="more"><summary>What the check said (' + plural(c.lines.length, "line") + ')</summary><ul class="lines">' + c.lines.map((l) => "<li>" + esc(l) + "</li>").join("") + "</ul></details>";
  el.innerHTML = html;
};
const renderBuild = () => {
  const r = app.results, out = quoted(relPath(r.out)), el = $("build");
  if (!r.overlay.length) { el.innerHTML = '<p class="help">With the overlay empty there is nothing to add: the sources build as they are.</p>'; return; }
  const s = app.start || {}, flags = [];
  if (s.nativeAny) flags.push("--native-any");
  if (s.compilePackages && s.compilePackages.length) flags.push("--compile-packages " + s.compilePackages.join(","));
  const same = flags.length ? '<p class="help" style="margin-top: 6px">This run compiled with <code>' + esc(flags.join(" ")) + "</code>: build with the same.</p>" : "";
  if (app.pieces && app.pieces.length) {
    el.innerHTML = "<p>Build each piece as you do now, with <code>--profile</code> added. Each reads the copies of its own files:</p><ul class=\"lines\">" + app.pieces.map((p) => "<li><code>" + esc(p.name) + "</code>: <code>" + esc(p.entry) + "</code></li>").join("") + "</ul>" +
      '<div class="cmd"><code id="build-cmd">--profile ' + esc(out) + '</code><button type="button" class="btn small" data-copy="build-cmd">Copy</button></div>' + same;
    return;
  }
  // The entry as it was named on the start step (from the working directory), else from the server's path.
  const named = s.mode !== "linked" && s.entry ? s.entry : app.paths ? relPath(app.paths.entry) : "";
  const entry = named ? quoted(named) : "<entry>";
  el.innerHTML = '<div class="cmd"><code id="build-cmd">scriptw build ' + esc(entry) + " --profile " + esc(out) + '</code><button type="button" class="btn small" data-copy="build-cmd">Copy</button></div>' +
    (same || '<p class="help" style="margin-top: 6px">With the options the program builds with.</p>') + '<p class="help">A copy is read only while its source is unchanged; a source edited since is built as written.</p>';
};

// Actions, by what they say they do.
document.addEventListener("click", (e) => {
  const step = e.target.closest("#steps a");
  if (step) {
    e.preventDefault();
    const s = step.dataset.step, i = stepInfo(s);
    if (!i.open) { toast(TITLES[s] + ": " + i.sub.toLowerCase() + "."); return; }
    go(s, true);
    return;
  }
  const t = e.target.closest("[data-act], [data-go], [data-copy], [data-gap], [data-jump], [data-disc], [data-all-lines], [data-all-edits]");
  if (!t || t.disabled) return;
  if (t.dataset.go) { go(t.dataset.go, true); return; }
  if (t.dataset.copy) { const src = t.dataset.copy === "run-log" ? runLog.text() : $(t.dataset.copy).textContent; copyText(src, t); return; }
  if (t.dataset.gap !== undefined && t.dataset.file !== undefined) {
    const f = app.results.overlay[Number(t.dataset.file)], gaps = R.gaps.get(f.path) || new Set();
    gaps.add(Number(t.dataset.gap)); R.gaps.set(f.path, gaps);
    const wrap = $("fb-" + t.dataset.file).querySelector(".diffwrap"), top = wrap ? wrap.scrollTop : 0;
    renderFileBody(f);
    const again = $("fb-" + t.dataset.file).querySelector(".diffwrap");
    if (again) { again.scrollTop = top; again.focus({ preventScroll: true }); }
    return;
  }
  if (t.dataset.allLines !== undefined) {
    const f = app.results.overlay[Number(t.dataset.allLines)], d = diffOf(f), gaps = new Set();
    for (const p of diffParts(d, 3, new Set())) if (p.kind === "gap") gaps.add(p.id);
    R.gaps.set(f.path, gaps); renderFileBody(f);
    return;
  }
  if (t.dataset.allEdits !== undefined) { const f = app.results.overlay[Number(t.dataset.allEdits)]; R.allEdits.add(f.path); renderFileBody(f); return; }
  if (t.dataset.jump !== undefined) { jumpTo(Number(t.dataset.file), Number(t.dataset.jump)); return; }
  if (t.dataset.disc !== undefined) {
    const f = app.results.overlay[Number(t.dataset.disc)], open = !R.open.has(f.path);
    if (open) R.open.add(f.path); else R.open.delete(f.path);
    t.setAttribute("aria-expanded", String(open));
    $("fb-" + t.dataset.disc).hidden = !open;
    if (open) renderFileBody(f);
    syncFilesOpen();
    return;
  }
  const act = t.dataset.act;
  if (act === "check-again") doCheck();
  else if (act === "all") { app.checked = new Set(T.paths); selectionChanged(); }
  else if (act === "none") { app.checked = new Set(); selectionChanged(); }
  else if (act === "open") { if (T.keep) T.shut = new Set(); else T.open = new Set(T.folders); rebuildRows(); }
  else if (act === "shut") { if (T.keep) T.shut = new Set(T.folders); else T.open = new Set(); T.active = -1; T.activePath = ""; $("tv").scrollTop = 0; rebuildRows(); }
  else if (act === "add-shown" || act === "drop-shown") { for (const f of app.check.files) if (T.keep && T.keep(f)) { if (act === "add-shown") app.checked.add(f.file); else app.checked.delete(f.file); } selectionChanged(); }
  else if (act === "clear-filter") { clearFilter(); $("q").focus(); }
  else if (act === "run") startRun();
  else if (act === "again") go("scope", true);
  else if (act === "keep-all" || act === "keep-none") { R.keep = new Set(act === "keep-all" ? app.results.overlay.map((f) => f.path) : []); renderOverlay(); }
  else if (act === "files-open") { const all = app.results.overlay.every((f) => R.open.has(f.path)); R.open = new Set(all ? [] : app.results.overlay.map((f) => f.path)); renderOverlay(); }
  else if (act === "drop") doDrop();
  else if (act === "recheck") doRecheck();
  else if (act === "reload") location.reload();
});
$("log-toggle").addEventListener("click", () => {
  const open = $("log-drawer").hidden;
  $("log-drawer").hidden = !open;
  $("log-toggle").setAttribute("aria-expanded", String(open));
  $("log-toggle").textContent = open ? "Hide the log" : "Log";
  if (open) { mainLog.follow = true; mainLog.shown(); }
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("log-drawer").hidden && $("logbar").contains(document.activeElement)) { $("log-toggle").click(); $("log-toggle").focus(); } });

// The server's events: the log, the phases, a run's end; and the connection to it.
const setConn = (s) => {
  app.conn = s; refresh();
  const el = $("conn");
  if (s === "ok") { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = s === "closed" ? '<span><b>This page lost its session.</b> scriptw stopped or restarted: open the address it printed.</span><button type="button" class="btn small" data-act="reload">Reload</button>'
    : "<span><b>Reconnecting to scriptw…</b> If <code>project-gen --ui</code> stopped, start it again and open the address it prints.</span>";
};
const strip = (line) => String(line).replace(/^project-gen: /, "");
const onEvent = (ev) => {
  if (ev.type === "hello") {
    setConn("ok");
    const was = app.busy;
    app.busy = ev.busy; app.phase = ev.phase; app.phaseAt = ev.phaseAt || {}; app.run = ev.run || app.run;
    mainLog.reset(ev.log || []); runLog.reset(ev.runLog || []);
    app.lastRunLine = ev.runLog && ev.runLog.length ? strip(ev.runLog[ev.runLog.length - 1]) : "";
    if (was === "run" && !ev.busy && ev.phase === "done" && !app.results) loadResults().catch(() => {});
    refresh(); if (app.step === "run") renderRun();
    return;
  }
  if (ev.type === "log") {
    mainLog.push(ev.line);
    if (ev.run) { runLog.push(ev.line); app.lastRunLine = strip(ev.line); const li = $("phases").querySelector(".phase.now .doing"); if (li) li.textContent = app.lastRunLine; }
    return;
  }
  if (ev.type === "busy") { app.busy = ev.busy; refresh(); if (app.step === "run") renderRun(); return; }
  if (ev.type === "phase") {
    if (ev.phase === "record") newRun(ev.at || Date.now());
    app.phase = ev.phase;
    if (ev.at) app.phaseAt[ev.phase] = ev.at;
    if (app.step === "run") renderRun(); else refresh();
    return;
  }
  if (ev.type === "done") {
    app.run = { ok: ev.ok, error: ev.error, ms: ev.ms }; app.phase = ev.ok ? "done" : "failed"; app.phaseAt.done = Date.now();
    if (app.step === "run") renderRun(); else refresh();
    if (ev.ok) loadResults().then(() => {
      if (app.step === "run") { go("review", true); toast("The run finished in " + dur(ev.ms) + ".", { kind: "ok" }); }
      else toast("The run finished in " + dur(ev.ms) + ".", { kind: "ok", action: { label: "Review", run: () => go("review", true) } });
    }, (e) => toast("The run finished, but its results could not be read: " + e.message, { kind: "error" }));
    else if (app.step !== "run") toast("The run failed: " + (ev.error || "no message"), { kind: "error", action: { label: "See the run", run: () => go("run", true) } });
  }
};
const connect = () => {
  const events = new EventSource("/api/events?t=" + TOKEN);
  events.onmessage = (m) => { try { onEvent(JSON.parse(m.data)); } catch (e) { console.warn("project-gen: an event the page did not read", e); } };
  events.onerror = () => setConn(events.readyState === EventSource.CLOSED ? "closed" : "retry");
};

// The state this session already has.
(async () => {
  syncSort();
  setRadio("view", "unified");
  try {
    const st = await api("/api/state");
    app.cwd = st.cwd; app.start = st.start || {}; app.scope = st.scope || {}; app.busy = st.busy; app.phase = st.phase; app.phaseAt = st.phaseAt || {};
    app.paths = st.paths; app.pieces = st.pieces; app.run = st.run; app.baseline = st.baseline; app.overlayCheck = st.overlayCheck;
    $("cwd").textContent = st.cwd;
    fillStart(app.start);
    if (st.check) { setCheck(st.check, false); app.checkedKey = programKey(app.start); }
    if (st.results) setResults(st.results);
  } catch (e) {
    setConn(e.status === 403 ? "closed" : "retry");
  }
  route(true);
  connect();
})();
`;
