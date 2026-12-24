// The loaders in a headless browser: one program, whole and split (experimentalColdSplit), streamed (the default) and from
// bytes, through loadWasmGc and instantiateWasmGc(fetch(url)), must print the same lines in every configuration, streamed
// exactly when the configuration says, with each file asked for once, and with the other parts arriving the way it says.
//
// usage: node tests/capabilities/loader.mjs [--firefox=<binary>]   (after the compiler is built; SCRIPTC_COMPILER_DIST names another build)
//   Chromium through Playwright, or the given Firefox, any release: its page asks this server for the visits and answers here.
//   Exits 1 when a configuration fails. The recording is made here too: the recording build runs in the page up to the
//   end of its top level, so what its event listener calls is the part that was not reached.
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(process.env.SCRIPTC_COMPILER_DIST ?? path.join(here, "../../packages/compiler/dist"));
const firefox = process.argv.find((a) => a.startsWith("--firefox="))?.slice("--firefox=".length);
const { compile, recordedFunctions, splitModule, capabilities } = await import(pathToFileURL(path.join(dist, "index.js")).href);

const out = fs.mkdtempSync(path.join(os.tmpdir(), "loader-check-"));
const entry = path.join(out, "main.ts");
fs.writeFileSync(entry, `
class Shape {
  constructor(readonly name: string, readonly sides: number) {}
  describe(): string { return \`\${this.name} has \${this.sides} sides\`; }
}
let made = 0;
const make = (name: string, sides: number): Shape => { made++; return new Shape(name, sides); };
function later(words: string[]): string {
  const counts = new Map<string, number>();
  for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1);
  return [...counts].map(([w, n]) => \`\${w.toUpperCase()}\${n}\`).join("-");
}
function fails(n: number): number { if (n > 2) throw new RangeError(\`too many: \${n}\`); return n; }
console.log(make("square", 4).describe());
addEventListener("later", () => {
  console.log(later(["a", "b", "a"]), make("triangle", 3).describe(), made);
  try { fails(5); } catch (e) { console.log(e instanceof RangeError, (e as Error).message); }
});
`);
const EXPECTED = ["square has 4 sides", "A2-B1 triangle has 3 sides 2", "true too many: 5"];
const build = async (name, options) => {
  const r = await compile(entry, { outDir: out, outPath: path.join(out, `${name}.wasm`), outputKind: "wasmgc", browser: true, dynModel: "native", release: true, ...options });
  if (!r.ok) throw new Error(`${name}: ${JSON.stringify(r.diagnostics).slice(0, 400)}`);
};

const TYPES = { ".js": "text/javascript", ".html": "text/html", ".wasm": "application/wasm", ".json": "application/json" };
/** For --firefox: visits waiting for the page, the page's request while there is none, and what a visit's answer settles. */
const waiting = [], answers = new Map();
let asking = null;
const hand = () => { if (asking && waiting.length) { asking.end(JSON.stringify(waiting.shift())); asking = null; } };
const DRIVER = `<!doctype html><title>loader check</title><script type="module">
for (;;) {
  const { id, source, args } = await (await fetch("/next")).json(), frame = document.createElement("iframe");
  await new Promise((r) => { frame.onload = r; frame.src = "/"; document.body.append(frame); });
  let answer; try { answer = { value: await frame.contentWindow.Function("args", "return (" + source + ")(args)")(args) }; } catch (e) { answer = { error: String(e?.message ?? e) }; }
  frame.remove();
  await fetch("/done", { method: "POST", body: JSON.stringify({ id, ...answer }) });
}
</script><body></body>`;
const server = http.createServer((req, res) => {
  const p = new URL(req.url, "http://x").pathname;
  if (p === "/driver") { res.writeHead(200, { "content-type": "text/html" }); return res.end(DRIVER); }
  if (p === "/next") { asking = res; return hand(); }
  if (p === "/done") { let body = ""; req.on("data", (d) => { body += d; }); req.on("end", () => { res.end(); const { id, value, error } = JSON.parse(body), { done, fail } = answers.get(id); if (error) fail(new Error(error)); else done(value); }); return; }
  const wrongType = p.startsWith("/plain/"), missing = p.startsWith("/missing/");
  if (p === "/") { res.writeHead(200, { "content-type": "text/html" }); return res.end("<!doctype html><title>loader check</title>"); }
  const file = p.startsWith("/dist/") ? path.join(dist, p.slice(6)) : path.join(out, path.basename(p));
  if (!fs.existsSync(file) || (missing && /\.cold\./.test(p))) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": wrongType ? "application/octet-stream" : TYPES[path.extname(file)] ?? "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;

/** In the page (or its worker): load, run, fire the program's event once a background load has settled, and say what
 * happened. */
const visit = async ({ file, options, recording, by, engine }) => {
  const { loadWasmGc, instantiateWasmGc } = await import("/dist/backend/wasmgc/host.js");
  const lines = [], streamed = [], native = WebAssembly.compileStreaming, sync = [];
  // Modules that came over the network: the loader's own probe is a response it made (no url).
  WebAssembly.compileStreaming = async (r, o) => { if ((await r).url) streamed.push(1); return native.call(WebAssembly, r, engine === "streams without options" ? undefined : o); };
  // An engine with none of the features a module asks for, by every probe.
  if (engine === "lacks everything") WebAssembly.validate = () => false;
  const requests = [], ask = fetch;
  globalThis.fetch = (u, ...rest) => { if (/\.wasm$/.test(String(u))) requests.push(String(u)); return ask(u, ...rest); };
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u, a) { if (a === false) sync.push(String(u)); return open.apply(this, arguments); };
  let error = null, m, fallbacks = [];
  console.log = (...v) => { lines.push(v.join(" ")); };   // (a page program writes to the page's own console)
  try {
    const load = by === "fetch" ? (f, o) => instantiateWasmGc(fetch(f), o) : by === "response" ? async (f, o) => instantiateWasmGc(await fetch(f), o) : loadWasmGc;
    m = await load(file, { ...options, onUncaught: (e) => { error = String(e?.message ?? e); } });
    addEventListener("error", (e) => { error = String(e.message); e.preventDefault(); });
    fallbacks = m.capabilities.fallbacks;
    await m.main();
    await m.cold?.catch(() => {});
    if (!recording) dispatchEvent(new Event("later"));
  } catch (e) { error = String(e?.message ?? e); }
  const ran = [], own = recording ? m.recording() : m?.recording;
  if (recording) try { for (let i = 0; ; i++) ran.push(m.instance.exports["~ran"](i)); } catch { /* past the last function */ }
  return { own, lines, requests: requests.length, streamed: streamed.length, sync: sync.length, error, fallbacks, ran };
};
const inWorker = ([source, a]) => new Promise((done, fail) => {
  const w = new Worker(URL.createObjectURL(new Blob([`const visit = ${source}; onmessage = async (e) => postMessage(await visit(e.data));`], { type: "text/javascript" })), { type: "module" });
  w.onmessage = (e) => done(e.data); w.onerror = (e) => fail(new Error(e.message));
  w.postMessage(a);
});
/** Runs a function on a page of its own (Chromium) or in a frame of its own (Firefox) and answers what it answers. */
const start = async () => {
  if (!firefox) {
    const { chromium } = createRequire(import.meta.url)("playwright"), browser = await chromium.launch();
    return { evaluate: async (f, args) => { const page = await browser.newPage(); await page.goto(origin); return page.evaluate(f, args).finally(() => page.close()); }, close: () => browser.close() };
  }
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "loader-firefox-"));
  fs.writeFileSync(path.join(profile, "user.js"), ['"datareporting.policy.dataSubmissionEnabled", false', '"toolkit.telemetry.enabled", false', '"app.update.enabled", false', '"browser.startup.homepage_override.mstone", "ignore"',
    '"network.proxy.type", 0'].map((x) => `user_pref(${x});\n`).join(""));
  const program = spawn(firefox, ["--headless", "--no-remote", "--profile", profile, `${origin}/driver`], { stdio: "ignore", env: { ...process.env, HOME: profile } });
  let next = 0;
  const gone = new Promise((_, fail) => { program.on("error", fail); program.on("exit", (code) => fail(new Error(`Firefox ended with ${code}`))); });
  gone.catch(() => {});
  return { evaluate: (f, args) => Promise.race([gone, new Promise((done, fail) => { const id = next++; answers.set(id, { done, fail }); waiting.push({ id, source: f.toString(), args }); hand(); })]),
    close: async () => { program.removeAllListeners("exit"); const ended = new Promise((r) => { program.on("exit", r); }); program.kill(); await ended; fs.rmSync(profile, { recursive: true, force: true }); } };
};
const browser = await start();
const go = (args, worker) => worker ? browser.evaluate(inWorker, [visit.toString().replaceAll('"/dist/', `"${origin}/dist/`), { ...args, file: origin + args.file }]) : browser.evaluate(visit, args);

let failures = 0;
const check = (name, ok, detail) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: ${detail}`}`); if (!ok) failures++; };
const same = (r) => JSON.stringify(r.lines) === JSON.stringify(EXPECTED) && r.error === null;
try {
  await Promise.all([build("whole", {}), build("record", { experimentalColdSplit: "record" }), build("named", { release: false, optimization: "dev" })]);
  const recorded = await go({ file: "/record.wasm", options: {}, recording: true });
  const ran = recordedFunctions(new Uint8Array(fs.readFileSync(path.join(out, "record.wasm"))), (i) => recorded.ran[i]);
  fs.writeFileSync(path.join(out, "ran.json"), JSON.stringify(ran));
  check("the page's own recording is the one made from the module's bytes", ran.functions.length > 0 && JSON.stringify(recorded.own) === JSON.stringify(ran), JSON.stringify(recorded.own).slice(0, 200));
  fs.writeFileSync(path.join(out, "nothing.json"), JSON.stringify({ ...ran, functions: [] }));
  await Promise.all([build("split", { experimentalColdSplit: "ran.json" }), build("bare", { experimentalColdSplit: "nothing.json" })]);
  const report = JSON.parse(fs.readFileSync(path.join(out, "split.wasm.split.json"), "utf8"));
  check(`the recording reached ${ran.functions.length} functions and the split kept them`, report.split && report.stale === 0 && report.first.functions >= ran.functions.length && report.parts.length === 1 && report.parts[0].functions > 0, JSON.stringify(report));
  // The same program in one module and three parts, none of its functions recorded.
  const named = new Uint8Array(fs.readFileSync(path.join(out, "named.wasm"))), several = splitModule(named, { ...ran, functions: [] }, { file: (k) => `several.cold${k}.wasm`, minParts: 3 });
  for (const [file, content] of [["several.wasm", several.first], ...several.parts.map((p) => [p.file, p.bytes])]) fs.writeFileSync(path.join(out, file), content);
  const bytes = { stream: false };
  const cases = [
    ["whole, streamed (the default)", { file: "/whole.wasm", options: {} }, (r) => r.streamed === 1 && r.requests === 1 && r.sync === 0],
    ["whole, from bytes", { file: "/whole.wasm", options: bytes }, (r) => r.streamed === 0],
    ["whole, served as another type", { file: "/plain/whole.wasm", options: {} }, (r) => r.streamed === 0 && r.requests === 1],
    ["whole, instantiateWasmGc(fetch(url))", { file: "/whole.wasm", options: {}, by: "fetch" }, (r) => r.streamed === 1],
    ["whole, instantiateWasmGc(await fetch(url))", { file: "/whole.wasm", options: {}, by: "response" }, (r) => r.streamed === 1],
    ["whole, instantiateWasmGc(fetch(url)) served as another type", { file: "/plain/whole.wasm", options: {}, by: "fetch" }, (r) => r.streamed === 0 && r.requests === 1],
    ["whole, streaming that ignores the string options (Safari 26.2 to 26.5)", { file: "/whole.wasm", options: {}, engine: "streams without options" }, (r) => r.streamed === 0 && r.requests === 1 && r.fallbacks.length === 0],
    ["whole, string constants from the host", { file: "/whole.wasm", options: { strings: "constants" }, by: "fetch" }, (r) => r.streamed === 0 && r.fallbacks.includes("strings:constants")],
    ["split, both modules streamed", { file: "/split.wasm", options: {} }, (r) => r.sync === 0 && r.streamed === 2],
    ["split, from bytes", { file: "/split.wasm", options: bytes }, (r) => r.sync === 0 && r.streamed === 0],
    ["split, called into before it arrived", { file: "/bare.wasm", options: {} }, (r) => r.sync === 1],
    ["split, called into before it arrived, from bytes", { file: "/bare.wasm", options: bytes }, (r) => r.sync === 1],
    ["split, string constants from the host", { file: "/bare.wasm", options: { strings: "constants" } }, (r) => r.sync === 1],
    ["split into three parts, streamed", { file: "/several.wasm", options: {} }, (r) => r.sync >= 1 && r.sync + r.streamed >= 4],
    ["split into three parts, string constants from the host", { file: "/several.wasm", options: { strings: "constants" } }, (r) => r.sync >= 1],
    ["split, no engine strings", { file: "/bare.wasm", options: { strings: "polyfill" } }, (r) => r.sync === 1],
  ];
  const runs = cases.flatMap(([name, args, how]) => [false, true].map((worker) => ({ name: `${name}${worker ? ", in a worker" : ""}`, how, result: go(args, worker) })));
  for (const { name, how, result } of runs) { const r = await result; check(name, same(r) && how(r), JSON.stringify({ ...r, ran: undefined })); }
  // A module the engine refuses to compile (its code cut short) says what is missing, streamed as from bytes.
  const whole = fs.readFileSync(path.join(out, "whole.wasm")), record = capabilities.readCustomSections(new Uint8Array(whole), capabilities.CAPABILITY_SECTION)[0];
  fs.writeFileSync(path.join(out, "refused.wasm"), capabilities.appendCustomSection(new Uint8Array([...whole.subarray(0, 8), 1, 1, 9]), capabilities.CAPABILITY_SECTION, record));
  for (const [how, args] of [["streamed", { options: {} }], ["from bytes", { options: bytes }], ["instantiateWasmGc(fetch(url))", { options: {}, by: "fetch" }]]) {
    const r = await go({ file: "/refused.wasm", engine: "lacks everything", ...args });
    check(`a module this engine cannot compile is refused by name, ${how}`, /^this module requires .*WasmGC.*this engine lacks it$/.test(r.error ?? ""), JSON.stringify(r));
  }
  const gone = await go({ file: "/nowhere.wasm", options: {}, by: "fetch" });
  check("a missing module names its URL and status", /nowhere\.wasm: HTTP 404/.test(gone.error ?? ""), JSON.stringify(gone));
  const lost = await go({ file: "/missing/split.wasm", options: {} });
  check("split, second module missing: what was recorded runs, a call past it names the file", lost.lines[0] === EXPECTED[0] && lost.lines.length === 1 && /split\.cold\.[0-9a-f]+\.wasm: HTTP 404/.test(lost.error ?? ""), JSON.stringify(lost));
} finally {
  await browser.close();
  server.close();
  fs.rmSync(out, { recursive: true, force: true });
}
console.log(failures ? `loader check: ${failures} failure(s)` : "loader check: every configuration agrees");
process.exit(failures ? 1 : 0);
