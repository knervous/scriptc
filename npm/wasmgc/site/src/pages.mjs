// The site's two page kinds, as HTML strings: the homepage and an example page. build.mjs writes them into dist/.

export const NPM_URL = "https://www.npmjs.com/package/scriptw";
import fs from "node:fs";

/** The public repository, as the package's identity file names it. */
const identity = JSON.parse(fs.readFileSync(new URL("../../identity.json", import.meta.url), "utf8"));
export const GITHUB_URL = `https://github.com/${identity.repository}`;

/** An optional header link the deployer adds (a project built with scriptw), from private/site/promo.json beside the
 * deploy config when it exists: { url, label, note, icon }, icon a file in that directory that build.mjs copies to
 * dist/promo-icon.<ext>. The public site has none. */
const promoFile = new URL("../../../../private/site/promo.json", import.meta.url);
export const PROMO = fs.existsSync(promoFile) ? { ...JSON.parse(fs.readFileSync(promoFile, "utf8")), dir: new URL(".", promoFile) } : null;
export const promoIconName = (promo) => `promo-icon${promo.icon.slice(promo.icon.lastIndexOf("."))}`;
const promoLink = () => !PROMO ? "" : `<a class="promo" href="${esc(PROMO.url)}" target="_blank" rel="noopener">${PROMO.icon ? `<img src="/${promoIconName(PROMO)}" alt="" width="26" height="26">` : ""}<span class="promo-text"><span>${esc(PROMO.label)}</span>${PROMO.note ? `<small>${esc(PROMO.note)}</small>` : ""}</span></a>`;

const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const kb = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`);
const pad = (n) => String(n).padStart(2, "0");
const GROUPS = { ui: "UI framework", "3d": "3D on WebGPU" };

/** The packages the examples showcase: a name, the project's own site, and its npm page. react-dom rides with React. */
const PACKAGES = {
  react: { name: "React", home: "https://react.dev" },
  "react-dom": null,
  preact: { name: "Preact", home: "https://preactjs.com" },
  vue: { name: "Vue", home: "https://vuejs.org" },
  "solid-js": { name: "Solid", home: "https://www.solidjs.com" },
  "@scriptw/lui": { name: "LUI", home: "https://www.npmjs.com/package/@scriptw/lui" },
  "@babylonjs/lite": { name: "Babylon Lite", home: "https://doc.babylonjs.com/lite/" },
};
const npmPage = (pkg) => `https://www.npmjs.com/package/${pkg}`;
/** Links to the packages `examples` run, each once in order of first use: the name to the project's site, the version
 * to its npm page. */
function packageLinks(examples, label) {
  const seen = new Map();
  for (const e of examples) for (const [pkg, version] of Object.entries(e.versions)) if (PACKAGES[pkg] && !seen.has(pkg)) seen.set(pkg, version);
  if (seen.size === 0) return "";
  return `<nav class="pkg-links" aria-label="${esc(label)}">${[...seen].map(([pkg, version]) =>
    `<span class="pkg"><a href="${PACKAGES[pkg].home}" target="_blank" rel="noopener">${esc(PACKAGES[pkg].name)}</a><a class="ver mono" href="${npmPage(pkg)}" target="_blank" rel="noopener" title="${esc(pkg)} on npm">${esc(version)}</a></span>`).join("")}</nav>`;
}

const head = (title, description) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/site.css">
</head>`;

const header = (site) => `<header class="top">
  <a class="brand" href="/"><svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="3" width="26" height="26" rx="7"/><path d="M10 12.5 13.5 16 10 19.5M16 20h6"/></svg><span>scriptw</span></a>
  <span class="pill mono">v${esc(site.scriptwVersion)}</span>
  <nav>
    <a href="/#examples">Examples</a>
    <a href="${NPM_URL}" target="_blank" rel="noopener">npm ↗</a>
    <a href="${GITHUB_URL}" target="_blank" rel="noopener">GitHub ↗</a>
    ${promoLink()}
  </nav>
</header>`;

const footer = () => `<footer class="foot">
  <p>scriptw is an independent fork of <a href="https://github.com/vercel-labs/scriptc" target="_blank" rel="noopener">scriptc</a> and is not affiliated with Vercel. Apache-2.0.</p>
  <p><a href="${NPM_URL}" target="_blank" rel="noopener">npm</a> · <a href="${GITHUB_URL}" target="_blank" rel="noopener">GitHub</a></p>
</footer>`;

/** The card's picture: a few table rows for the UI examples, a dot field on a wave for the 3D one, seeded by the id so
 * each card differs. Its label is the package the example runs, not the title the card repeats below. */
function cardArt(example) {
  let seed = [...example.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  let shapes = "";
  if (example.group === "3d") {
    for (let z = 0; z < 9; z++) for (let x = 0; x < 22; x++) {
      const px = 40 + x * 14 + z * 6, py = 34 + z * 9 - 10 * Math.sin(x * 0.45 + z * 0.6);
      shapes += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${(1.2 + z * 0.12).toFixed(2)}" opacity="${(0.35 + z * 0.07).toFixed(2)}"/>`;
    }
  } else {
    for (let row = 0; row < 6; row++) {
      const y = 14 + row * 16, w = 90 + rand() * 150, on = row === 2;
      shapes += `<rect x="24" y="${y}" width="22" height="7" rx="2" opacity="0.5"/><rect x="58" y="${y}" width="${w.toFixed(0)}" height="7" rx="2" opacity="${on ? 0.95 : 0.3}"/>`
        + `<rect x="300" y="${y}" width="10" height="7" rx="2" opacity="0.3"/>`;
    }
  }
  const pkg = Object.entries(example.versions)[0];
  const label = pkg ? `${pkg[0]} ${pkg[1]}` : "no framework";
  return `<div class="card-art art-${example.id}" aria-hidden="true"><svg viewBox="0 0 340 110" preserveAspectRatio="xMidYMid slice">${shapes}</svg><span class="mono">${esc(label)}</span></div>`;
}

const card = (example, index) => `<a class="card" href="/examples/${example.id}/">
  ${cardArt(example)}
  <div class="card-meta mono"><span>${esc(GROUPS[example.group])}</span><span class="num">${pad(index + 1)}</span></div>
  <h3>${esc(example.title)}</h3>
  <p>${esc(example.blurb)}</p>
  <div class="card-sizes mono"><span class="js">JS ${kb(example.sizes.jsGz)} gz</span><span class="wasm">WASM ${kb(example.sizes.wasmGz)} gz</span></div>
</a>`;

export function renderHome(site) {
  const ui = site.examples.filter((e) => e.group === "ui");
  const threeD = site.examples.filter((e) => e.group === "3d");
  const all = site.examples;
  return `${head("scriptw: TypeScript and JavaScript to WebAssembly", "A compiler that turns TypeScript and JavaScript into WebAssembly. Live examples in six UI frameworks and Babylon Lite.")}
<body class="home">
<div class="backdrop" aria-hidden="true"></div>
${header(site)}
<main class="wrap">
  <section class="hero">
    <p class="eyebrow mono"><span class="accent">TS · JS</span> → WEBASSEMBLY <span class="rule"></span></p>
    <h1>scriptw</h1>
    <p class="lede">A compiler that turns ordinary TypeScript and JavaScript into WebAssembly. Your app and the libraries it uses
      become one module the browser runs directly: no rewrite, and nothing native to install.</p>
    <div class="install">
      <code class="mono"><span class="prompt">$</span> npm install --save-dev scriptw</code>
      <code class="mono"><span class="prompt">$</span> npx scriptw build app.ts --browser --release</code>
    </div>
    <p class="links"><a class="button primary" href="${NPM_URL}" target="_blank" rel="noopener">scriptw on npm ↗</a>
      <a class="button" href="${GITHUB_URL}" target="_blank" rel="noopener">Source on GitHub ↗</a>
      <a class="button ghost" href="#examples">See it run ↓</a></p>
  </section>

  <section class="why">
    <div class="section-head"><h2>Why compile to WebAssembly</h2><p>Three reasons, and what each one is worth.</p></div>
    <div class="reasons">
      <article><p class="mono kicker">01 · Protection</p><h3>Harder to reconstruct</h3>
        <p>Shipping a compiled WebAssembly module instead of JavaScript adds a layer of protection against people, or AI
          agents, trying to rebuild your source code. Nothing makes code impossible to reverse-engineer; this raises the cost.</p></article>
      <article><p class="mono kicker">02 · Speed</p><h3>Sometimes faster</h3>
        <p>In some workloads, such as steady number work, compiled code runs faster than the JavaScript it came from. In
          others it does not: the examples below time both builds side by side, so you can see which is which.</p></article>
      <article><p class="mono kicker">03 · Reach</p><h3>Native languages and libraries</h3>
        <p>WebAssembly is a shared target, so the same toolchain can bring in code written in Rust, C or C++, and native
          libraries can serve as logic in your web application alongside the TypeScript.</p></article>
    </div>
  </section>

  <section id="examples" class="examples">
    <p class="eyebrow mono"><span class="accent">${pad(all.length)}</span> LIVE EXAMPLES <span class="rule"></span></p>
    <div class="section-head"><h2>UI frameworks</h2><p>The same table in every framework: create, update, swap and remove rows,
      timed from the click to the painted frame, as JavaScript and as WebAssembly.</p></div>
    ${packageLinks(ui, "UI framework packages")}
    <div class="grid">${ui.map((e) => card(e, all.indexOf(e))).join("\n")}</div>
    ${threeD.length ? `<div class="section-head"><h2>3D on WebGPU</h2><p>A renderer compiled with the app, and per-frame math that shows where compiled code earns its keep.</p></div>
    ${packageLinks(threeD, "3D packages")}
    <div class="grid">${threeD.map((e) => card(e, all.indexOf(e))).join("\n")}</div>` : ""}
  </section>
</main>
${footer()}
</body>
</html>
`;
}

export function renderExample(site, example, sources = []) {
  const all = site.examples;
  const index = all.indexOf(example);
  const prev = all[(index - 1 + all.length) % all.length];
  const next = all[(index + 1) % all.length];
  const versions = Object.entries(example.versions).map(([name, version]) => `${name} ${version}`);
  const config = {
    id: example.id, title: example.title, group: example.group, sizes: example.sizes, build: example.build, typed: example.typed, versions,
    scriptwVersion: site.scriptwVersion,
  };
  return `${head(`${example.title} · scriptw examples`, example.blurb)}
<body class="example group-${example.group}">
<div class="backdrop" aria-hidden="true"></div>
${header(site)}
<main class="wrap">
  <div class="toolbar">
    <a class="button" href="/#examples">← All examples</a>
    <select id="picker" aria-label="Example">${all.map((e, i) => `<option value="${e.id}"${e === example ? " selected" : ""}>${pad(i + 1)} · ${esc(e.title)}</option>`).join("")}</select>
    <a class="button icon" id="prev" href="/examples/${prev.id}/" aria-label="Previous example">‹</a>
    <a class="button icon" id="next" href="/examples/${next.id}/" aria-label="Next example">›</a>
    <nav class="modes" aria-label="Build">
      <a data-mode="js" href="?mode=js"><b>JS</b><small>${kb(example.sizes.jsGz)} gz</small></a>
      <a data-mode="wasm" href="?mode=wasm"><b>WASM</b><small>${kb(example.sizes.wasmGz)} gz</small></a>
    </nav>
  </div>
  <p class="eyebrow mono"><span class="accent">${pad(index + 1)}</span> ${esc(GROUPS[example.group].toUpperCase())} <span class="rule"></span></p>
  <h1>${esc(example.title)}</h1>
  <p class="lede">${esc(example.blurb)}</p>
  ${packageLinks([example], "Packages this example runs")}
  <div class="workbench">
    <section class="stage">
      <div class="stage-bar mono"><i></i><i></i><i></i><span id="stage-label"></span></div>
      <div id="app"></div>
    </section>
    <aside class="stats" id="stats" aria-label="Rendering stats"></aside>
  </div>
  <p class="compiled" id="compiled"></p>
${sources.length ? `  <section class="source" aria-label="Source">
    <div class="source-bar">
      <span class="mono source-title">Source</span>
      <div class="source-tabs" role="tablist">${sources.map((src, i) => `<button role="tab" class="mono" data-file="${i}" aria-selected="${i === 0}">${esc(src.name)}</button>`).join("")}</div>
      <button class="button source-copy" id="source-copy">Copy</button>
    </div>
${sources.map((src, i) => `    <pre class="code" data-file="${i}"${i === 0 ? "" : " hidden"}><code>${src.html}</code></pre>`).join("\n")}
  </section>` : ""}
</main>
${footer()}
<script>window.__scriptw = ${JSON.stringify(config)};</script>
<script type="module" src="/shell.js"></script>
</body>
</html>
`;
}
