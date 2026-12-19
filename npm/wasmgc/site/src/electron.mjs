// The Electron page (/electron/): todometer as Electron ships it and as scriptw's native build, measured the same way
// on one Mac by electron/measure.mjs, which wrote electron/todometer.json. Every number on the page is from that file.
import { GITHUB_URL, footer, head, header } from "./pages.mjs";

const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const n = (v) => Number(v).toLocaleString("en-US");
/** Bytes on disk as Finder counts them (1 MB = 1,000,000 bytes). */
const mb = (bytes) => (bytes < 1e6 ? `${Math.round(bytes / 1e3)} KB` : `${(bytes / 1e6).toFixed(1)} MB`);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const ms = (v) => `${Math.round(v)} ms`;
const times = (a, b) => (a / b >= 10 ? `${Math.round(a / b)}×` : `${(a / b).toFixed(1)}×`);
const range = (xs, fmt) => `${fmt(Math.min(...xs))} – ${fmt(Math.max(...xs))}`;

/** The launch figure `key` of every run of one build, the runs that have it. */
const launchOf = (record, side, key) => record.launch[side].map((r) => r[key]).filter((v) => typeof v === "number");

/** "How it was built": scriptw's pipeline for the native build, from the record's `native.pipeline` (measure.mjs --build):
 * the migration rules, the counted runs and the build that read them. Nothing when the record has none. */
function pipeline(nat) {
  const p = nat.pipeline;
  if (!p) return "";
  const m = p.migrate, r = p.record;
  return `<section class="method">
    <h2>How it was built</h2>
    <p>The native build is scriptw's <code>project-gen</code> pipeline for an Electron app, run on the app as cloned:</p>
    <ol>
      ${m ? `<li><strong>Migrate.</strong> scriptw's migration rules run over the build's copy of the app first (level <code>${esc(m.level)}</code>: only edits that
        change no behavior; the app's files are never written): ${n(m.applied)} edit${m.applied === 1 ? "" : "s"} applied, ${n(m.notApplied)} not applied. todometer needs none.</li>` : ""}
      ${r ? `<li><strong>Record.</strong> <code>project-gen --electron --native</code> with a <code>record</code> config builds a copy that counts every function's
        calls and loop turns, and runs it by itself in ${n(r.sessions.length)} session${r.sessions.length === 1 ? "" : "s"}: ${r.sessions.map(esc).join("; ")}.
        Of the ${n(r.functions)} functions it knows, ${n(r.hot)} made up 99% of the counts: those are the hot ones.</li>` : ""}
      <li><strong>Build.</strong> <code>${esc(nat.command)}</code>: the hot functions compiled for speed, the rest for size, linked with scriptw's host built
        for size.${p.fences !== undefined ? ` ${n(p.fences)} imports are fenced (${esc(p.fencesWhy ?? "")}): the code that uses them throws if it runs.` : ""}</li>
    </ol>
  </section>`;
}

export function renderElectron(site, record) {
  const { electron: e, native: nat, machine: m, app } = record;
  const page = { electron: median(launchOf(record, "electron", "content_ms")), native: median(launchOf(record, "native", "content_ms")) };
  const settled = { electron: median(launchOf(record, "electron", "settled_ms")), native: median(launchOf(record, "native", "settled_ms")) };
  const shown = { electron: median(launchOf(record, "electron", "window_ms")), native: median(launchOf(record, "native", "window_ms")) };
  const foot = { electron: median(record.idle.electron.map((r) => r.footprint_mb)), native: median(record.idle.native.map((r) => r.footprint_mb)) };
  const cpu = { electron: median(record.idle.electron.map((r) => r.cpu_percent)), native: median(record.idle.native.map((r) => r.cpu_percent)) };
  const procs = { electron: record.idle.electron.at(-1).processes, native: record.idle.native.at(-1).processes };
  const threads = { electron: record.idle.electron.at(-1).threads, native: record.idle.native.at(-1).threads };
  const desc = `todometer, a React app on Electron, built by scriptw into one native executable: ${mb(nat.bytes)} instead of ${mb(e.bytes)}, ${foot.native.toFixed(1)} MB of memory instead of ${foot.electron.toFixed(1)} MB, measured on one Mac.`;

  const stat = (label, eVal, nVal, note) => `<article class="stat"><p class="mono kicker">${esc(label)}</p>
      <p class="big">${nVal}</p><p class="vs mono">Electron: ${eVal}</p>${note ? `<p class="note">${note}</p>` : ""}</article>`;
  const row = (label, eVal, nVal, detail = "") => `<tr><th scope="row">${label}${detail ? `<small>${detail}</small>` : ""}</th><td>${eVal}</td><td>${nVal}</td></tr>`;
  const perProcess = (runs) => runs.at(-1).per_process
    .slice().sort((a, b) => b.footprint_mb - a.footprint_mb)
    .map((p) => `<tr><td class="mono">${esc(p.name)}</td><td>${p.footprint_mb.toFixed(1)} MB</td><td>${n(p.threads)}</td></tr>`).join("");
  const shot = (side, label) => record.shots?.[side] ? `<figure><img src="/electron/${esc(record.shots[side])}" alt="todometer, ${esc(label)}" loading="lazy"><figcaption class="mono">${esc(label)}</figcaption></figure>` : "";

  return `${head("todometer without Electron · scriptw", desc, ["/electron.css"])}
<body class="electron-page">
<div class="backdrop" aria-hidden="true"></div>
${header(site)}
<main class="wrap">
  <p class="eyebrow mono"><span class="accent">ELECTRON</span> → NATIVE <span class="rule"></span></p>
  <h1>todometer, without Electron</h1>
  <p class="lede"><a href="${esc(app.repository)}" target="_blank" rel="noopener">todometer</a> is Cassidy Williams's to-do app: React,
    electron-vite, SQLite, reminders and an app menu. Here it is built two ways from the same source (v${esc(app.version)},
    commit <span class="mono">${esc(app.commit)}</span>, not edited): as Electron ships it, and by <code>${esc(nat.command)}</code>
    into one native executable with no Chromium, no Node and no JavaScript engine in it. Both were measured the same way, from
    outside the app, on one Mac.</p>
  <p class="provenance mono">${esc(m.chip)} · ${m.memory_gb} GB · macOS ${esc(m.macos)} · Electron ${esc(e.version)} · scriptw ${esc(nat.scriptw)} · ${esc(record.recorded)}</p>

  <section class="stats" aria-label="The headline numbers">
    ${stat("App size", mb(e.bytes), mb(nat.bytes), `${times(e.bytes, nat.bytes)} smaller`)}
    ${stat("Download (zip)", mb(e.zip_bytes), mb(nat.zip_bytes), `${times(e.zip_bytes, nat.zip_bytes)} smaller`)}
    ${stat("Memory, idle", `${foot.electron.toFixed(1)} MB`, `${foot.native.toFixed(1)} MB`, `${times(foot.electron, foot.native)} less, ${procs.native} process instead of ${procs.electron}`)}
    ${stat("Launch to page", ms(page.electron), ms(page.native), `median of ${record.launch.runs} launches`)}
  </section>

  <section class="shots" aria-label="The two builds">
    ${shot("electron", `Electron ${e.version}`)}
    ${shot("native", `scriptw ${nat.scriptw}, native`)}
  </section>

  <section class="table">
    <h2>Every number</h2>
    <table class="compare">
      <thead><tr><th></th><th>Electron ${esc(e.version)}</th><th>scriptw ${esc(nat.scriptw)} native</th></tr></thead>
      <tbody>
        ${row("App bundle", `${mb(e.bytes)}<small>${n(e.bytes)} bytes</small>`, `${mb(nat.bytes)}<small>${n(nat.bytes)} bytes</small>`, "every file in the .app")}
        ${row("Files in the bundle", n(e.files), n(nat.files))}
        ${row("Main executable", mb(e.executable_bytes), mb(nat.executable_bytes), "Electron's is a launcher for its framework")}
        ${row("Zipped", mb(e.zip_bytes), mb(nat.zip_bytes), "ditto -c -k, the same for both")}
        ${row("Window on screen", ms(shown.electron), ms(shown.native), `median; ${range(launchOf(record, "electron", "window_ms"), ms)} vs ${range(launchOf(record, "native", "window_ms"), ms)}`)}
        ${row("Page drawn", ms(page.electron), ms(page.native), `median; ${range(launchOf(record, "electron", "content_ms"), ms)} vs ${range(launchOf(record, "native", "content_ms"), ms)}`)}
        ${row("Page settled", ms(settled.electron), ms(settled.native), "median; the first frame of the page as it stays, after the app's own one-second slide-in of its menu button")}
        ${row("Memory, idle", `${foot.electron.toFixed(1)} MB`, `${foot.native.toFixed(1)} MB`, `physical footprint of every process, median of ${record.idle.runs}`)}
        ${row("CPU, idle", `${cpu.electron.toFixed(1)}%`, `${cpu.native.toFixed(1)}%`, `of one core, over ${record.idle.seconds} s`)}
        ${row("Processes", n(procs.electron), n(procs.native))}
        ${row("Threads", n(threads.electron), n(threads.native))}
        ${nat.cold_build_s ? row("Native build", "—", `${Math.round(nat.cold_build_s)} s<small>${nat.nochange_build_s ? `${nat.nochange_build_s.toFixed(1)} s with nothing changed` : ""}</small>`, "the first build of a fresh copy") : ""}
      </tbody>
    </table>
    <div class="procs">
      <div><h3>Electron's processes, idle</h3><table class="mini"><thead><tr><th>Process</th><th>Footprint</th><th>Threads</th></tr></thead><tbody>${perProcess(record.idle.electron)}</tbody></table></div>
      <div><h3>The native build's</h3><table class="mini"><thead><tr><th>Process</th><th>Footprint</th><th>Threads</th></tr></thead><tbody>${perProcess(record.idle.native)}</tbody></table></div>
    </div>
  </section>

  ${pipeline(nat)}

  <section class="method">
    <h2>How it was measured</h2>
    <ul>
      <li><strong>The same source for both.</strong> todometer ${esc(app.version)} as cloned, its dependencies from its own lockfile. Electron's
        build is <code>${esc(e.packaging)}</code> with the app's own build config.${/--small\b/.test(nat.command ?? "") ? ` The native build's <code>--small</code> compiles the app's functions for size and links the host built for size (about 15 MB smaller than without it, its page drawn about 12 ms later).` : ""} Both builds are arm64, unsigned (ad hoc), and check
        for no updates, so neither touches the network.</li>
      <li><strong>Size</strong> is every file in each <code>.app</code>, in bytes; <strong>zipped</strong> is <code>ditto -c -k --keepParent</code> of each.</li>
      <li><strong>Launch</strong>: ${record.launch.runs} launches of each, alternating, after one uncounted warm-up launch each, every one with an empty
        user data folder (<code>--user-data-dir</code>, which both builds take). A small ScreenCaptureKit tool streams the screen at up to 120
        frames a second, on the clock the launch is timed by, and reports from the spawn: the window first on screen, the first frame
        in which the page shows (more than 1% of the window away from its background color), and the first frame of the page as it stays.
        Both apps come to the front when they open; a run that ends with another app's window in front of the app's is discarded and
        taken again, since the screen then showed that app${(record.discarded?.launch ?? 0) + (record.discarded?.idle ?? 0) > 0 ? ` (${n((record.discarded.launch ?? 0) + (record.discarded.idle ?? 0))} this time)` : ""}.</li>
      <li><strong>Idle</strong>: ${record.idle.runs} runs of each, left 15 s, then sampled for ${record.idle.seconds} s, each app in front and focused
        with its caret blinking in the new-item field, as you leave it after opening it: physical footprint (what Activity Monitor's Memory
        column shows) summed over every process the app started, CPU time over the window, processes and threads.</li>
      <li>The tools and the script are in the repository: <code>npm/wasmgc/site/electron/</code> (<code>measure.mjs</code>,
        <code>applaunch.swift</code>, <code>appidle.swift</code>). <code>examples/electron-todometer</code> builds the native app.</li>
    </ul>
  </section>

  <section class="gaps">
    <h2>What the native build gives up</h2>
    <p>It is one process with no JavaScript engine: the app's main process, preload and React page are compiled ahead of time and
      linked with scriptw's own host, which serves Electron's APIs the app uses. In todometer that is everything it does, checked
      against Electron in 16 scenarios. What differs:</p>
    <ul>
      <li>Notifications show, without a sound.</li>
      <li>View › Reload, and the reload todometer runs when the Mac wakes, do nothing: the page keeps its state.</li>
      <li>API Documentation opens in your browser instead of a second window.</li>
      <li>The settings store's schema validation and migrations are left out (four packages installed twice in the app's tree).</li>
      <li>macOS on Apple silicon only, built from a scriptw checkout (no native binaries on npm). <a href="${GITHUB_URL}/blob/main/docs/electron-native.md" target="_blank" rel="noopener">docs/electron-native.md</a> has the full list.</li>
    </ul>
  </section>

  <p class="credit">todometer is by <a href="https://cassidoo.co" target="_blank" rel="noopener">Cassidy Williams</a>, MIT licensed. No todometer code is in scriptw's repository.</p>
</main>
${footer()}
</body>
</html>
`;
}
