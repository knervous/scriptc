// Whether a split module (experimentalColdSplit, backend/wasmgc/split.ts) behaves as the whole one, whatever its recording
// says: each fixture is compiled once, split four ways and run five times, each run in its own process.
//
//   node tests/wasmgc-browser/split-check.mjs [--every N] [--offset K] [--jobs J] [--release] [fixture ...]
//
//   none    nothing recorded: every function is in the second module, the start function too, so each call from outside
//           lands on a stub, and the first one loads the module in the middle of the program's start
//   half    a random half recorded (seeded by the name), the second module loaded on demand
//   parts   the same half recorded, the rest in three parts, each loaded when it is called into
//   rest    the other half, in three parts, loaded in the background as a page loads them
//
// A build passes when its output and outcome are the whole build's. Fixtures the production lane skips or that expect a
// refusal are left out. SCRIPTC_COMPILER_DIST names another build of the compiler, as in benchmarks/3d/build-wasm.mjs.
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), self = fileURLToPath(import.meta.url);
const dist = path.resolve(process.env.SCRIPTC_COMPILER_DIST ?? path.join(here, "../../packages/compiler/dist"));
const args = process.argv.slice(2);

if (args[0] === "--run") {
  // `second`: the parts' files, comma-separated.
  const [, first, second, how] = args, files = second.split(",");
  const { instantiateWasmGc } = await import(pathToFileURL(path.join(dist, "backend/wasmgc/host.js")).href);
  let m, early = false;
  const fail = (e) => {
    const ex = m?.instance.exports;
    let text;
    try { text = String(e?.message ?? e); } catch { text = ex?.exnText ? String(ex.exnText(e)) : "<compiled value>"; }
    if (e instanceof WebAssembly.Exception && ex?.exn && e.is(ex.exn)) text = ex.exnText(e.getArg(ex.exn, 0));
    process.stderr.write(`Uncaught ${text.split("\n")[0]}\n`);
    process.exit(1);
  };
  try {
    const bytes = new Uint8Array(fs.readFileSync(first)), modules = { ...globalThis.__fixtureHostModules };
    const cold = second === "-" ? {} : { cold: { now: (k) => { early = true; return new Uint8Array(fs.readFileSync(files[k])); }, ...(how === "later" ? { later: async (k) => new Uint8Array(await fs.promises.readFile(files[k])) } : {}) } };
    m = await instantiateWasmGc(bytes, { onUncaught: fail, modules, ...cold });
    await m.main();
    for (let i = 0; i < 2000 && (i < 2 || m.pendingTimers() > 0); i++) await new Promise((r) => setTimeout(r, 1));
    if (how === "later") await m.cold;
    process.stderr.write(`cold:${early ? "called" : "not called"}\n`);
  } catch (e) { fail(e); }
} else {
  const { laneSettings, skipReason, PRODUCTION_OPTIONS, preludeImport } = await import("./gate-check.mjs");
  const { wasmNodeArgs } = await import("./node-flags.mjs");
  const { compile } = await import(pathToFileURL(path.join(dist, "index.js")).href);
  const { splitModule, SplitUnsupportedError, RAN_SCHEMA } = await import(pathToFileURL(path.join(dist, "backend/wasmgc/split.js")).href);
  const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i < 0 ? dflt : Number(args[i + 1]); };
  const every = opt("every", 1), offset = opt("offset", 0), jobs = opt("jobs", 2), release = args.includes("--release");
  const named = args.filter((a, i) => !a.startsWith("--") && !["--every", "--offset", "--jobs"].includes(args[i - 1]));
  const fixtures = path.join(here, "fixtures");
  const L = laneSettings({ production: true });
  const names = named.length ? named : fs.readdirSync(fixtures).filter((f) => f.endsWith(".ts") && !f.endsWith(".d.ts")).map((f) => f.slice(0, -3)).sort().filter((_, i) => i % every === offset);
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "split-check-"));
  const run = (file, second, how, env) => new Promise((done) => {
    const p = spawn(process.execPath, [...wasmNodeArgs, "--import", preludeImport, self, "--run", file, second, how], { cwd: fixtures, env: { ...process.env, ...env } });
    let stdout = "", stderr = "";
    const timer = setTimeout(() => p.kill("SIGKILL"), 20000);
    p.stdout.on("data", (d) => { stdout += d; }); p.stderr.on("data", (d) => { stderr += d; });
    p.on("close", (status, signal) => { clearTimeout(timer); done({ stdout, outcome: signal ?? status, error: /^Uncaught .*$/m.exec(stderr)?.[0] ?? "", called: stderr.includes("cold:called") }); });
  });
  // Function names of a dev build, which keeps them.
  const namesOf = (bytes) => {
    const b = new Uint8Array(WebAssembly.Module.customSections(new WebAssembly.Module(bytes), "name")[0]);
    let p = 0; const u = () => { let r = 0, s = 0, x; do { x = b[p++]; r += (x & 127) * 2 ** s; s += 7; } while (x & 128); return r; };
    while (p < b.length) { const kind = b[p++], n = u(), end = p + n; if (kind === 1) { const list = []; for (let c = u(); c > 0; c--) { u(); const l = u(); list.push(Buffer.from(b.subarray(p, p + l)).toString()); p += l; } return list; } p = end; }
    return [];
  };
  const seen = { checked: 0, skipped: 0, whole: 0, called: 0 }, failures = [];
  const one = async (name) => {
    const file = path.join(fixtures, `${name}.ts`), src = fs.readFileSync(file, "utf8");
    if (skipReason(L, src) || /^\/\/ @(refuse|native-refuses|release-refuses|world):?/m.test(src)) { seen.skipped++; return; }
    const extra = JSON.parse(/^\/\/ @options: (.+)$/m.exec(src)?.[1] ?? "{}"), wasm = path.join(out, `${name}.wasm`);
    const r = await compile(file, { ...PRODUCTION_OPTIONS, outDir: out, outPath: wasm, outputKind: "wasmgc", ...(release ? { release: true } : { optimization: "dev" }), ...extra }).catch((e) => ({ ok: false, crash: e }));
    if (!r.ok) { seen.skipped++; return; }
    const bytes = new Uint8Array(fs.readFileSync(wasm)), all = namesOf(bytes);
    const bit = (n) => crypto.createHash("sha1").update(`${name}/${n}`).digest()[0] & 1;
    const ways = [["none", [], "call", 1], ["half", all.filter((n) => bit(n)), "call", 1], ["parts", all.filter((n) => bit(n)), "call", 3], ["rest", all.filter((n) => !bit(n)), "later", 3]];
    const whole = await run(wasm, "-", "", {});
    for (const [way, functions, how, minParts] of ways) {
      const a = path.join(out, `${name}.${way}.wasm`);
      let split;
      try { split = splitModule(bytes, { schema: RAN_SCHEMA, functions }, { file: (k) => `${name}.${way}.cold${k}.wasm`, keepNames: true, minParts }); }
      catch (e) { if (!(e instanceof SplitUnsupportedError)) throw e; seen.whole++; if (args.includes("--verbose")) console.log(`whole ${name}: ${e.message}`); return; }
      const files = split.parts.map((p) => path.join(out, p.file));
      fs.writeFileSync(a, split.first); split.parts.forEach((p, k) => fs.writeFileSync(files[k], p.bytes));
      const got = await run(a, files.join(","), how, {});
      if (got.called) seen.called++;
      if (got.stdout !== whole.stdout || got.outcome !== whole.outcome || got.error !== whole.error)
        failures.push(`${name} (${way}): ${got.outcome} ${got.error} instead of ${whole.outcome} ${whole.error}${got.stdout === whole.stdout ? "" : "; output differs"}`);
      for (const f of [a, ...files]) fs.rmSync(f, { force: true });
    }
    fs.rmSync(wasm, { force: true });
    seen.checked++;
  };
  const queue = [...names];
  await Promise.all(Array.from({ length: jobs }, async () => { for (let n; (n = queue.shift()) !== undefined;) await one(n).catch((e) => failures.push(`${n}: ${e.stack}`)); }));
  fs.rmSync(out, { recursive: true, force: true });
  for (const f of failures) console.log(`FAIL ${f}`);
  console.log(`split-check: ${seen.checked} fixtures, 4 splits each, ${failures.length} differ; ${seen.called} runs called into the second module before it was loaded; ${seen.whole} kept whole; ${seen.skipped} left out`);
  process.exit(failures.length ? 1 : 0);
}
