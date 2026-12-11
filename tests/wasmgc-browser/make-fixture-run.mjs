// A project-gen output directory for a gate fixture, from a training program run in Node instead of Chrome: the record
// build of <train>, its run, and project-gen's own decisions (decideRecordedSite), written as project-gen writes them
// (project-gen.json with the root and each input's sha256, profile.json). A fixture builds with it through
// `// @options: {"profile": "pgo/<name>"}` (paths from this directory, where the gate runs). Rerun after editing the
// training program or the files it imports (the manifest pins their sha256):
//   node make-fixture-run.mjs pgo/<name>.train.mjs pgo/<name>
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";

const [train, out] = process.argv.slice(2).map((p) => path.resolve(p));
if (!train || !out) { console.error("usage: node make-fixture-run.mjs <train.mjs> <out-dir>"); process.exit(2); }
const dist = new URL("../../packages/compiler/dist/", import.meta.url);
const { compile } = await import(new URL("index.js", dist));
const { decideRecordedSite, PROFILE_SCHEMA } = await import(new URL("profile/project-gen.js", dist));
const { instantiateWasmGc } = await import(new URL("backend/wasmgc/host.js", dist));
const here = path.dirname(new URL(import.meta.url).pathname), root = here;
const work = fs.mkdtempSync(path.join(os.tmpdir(), "fixture-run-"));
try {
  const r = await compile(train, { outputKind: "wasmgc", browser: true, dynModel: "native", conditions: ["wasmgc"], experimentalTsNativeAny: true, profileRecord: true,
    release: false, optimization: "dev", outPath: path.join(work, "app.wasm"), outDir: path.join(work, "gen") });
  if (!r.ok) throw new Error(`record build failed: ${(r.diagnostics ?? []).map((d) => d.message).join("; ")}`);
  const mod = await instantiateWasmGc(new Uint8Array(fs.readFileSync(path.join(work, "app.wasm"))), { error: (...a) => console.error(...a) });
  await mod.main();
  const ex = mod.instance.exports, n = ex.__prof_n();
  const table = JSON.parse(fs.readFileSync(path.join(work, "app.wasm.profile-sites.json"), "utf8"));
  const dump = { data: Array.from({ length: n * table.slots }, (_, i) => ex.__prof_get(i)), cls: Array.from({ length: n * 2 }, (_, i) => ex.__prof_cls(i)),
    keys: Array.from({ length: ex.__prof_cls_n() }, (_, c) => String(ex.__prof_cls_key(c + 1))) };
  const rel = (f) => path.relative(root, f).split(path.sep).join("/");
  const sites = table.sites.flatMap((s, k) => s.kind === "entry" ? [] : [decideRecordedSite(s, k, dump, 0.99, rel)].filter(Boolean));
  sites.sort((a, b) => a.file < b.file ? -1 : a.file > b.file ? 1 : a.start - b.start || a.kind.localeCompare(b.kind) || (a.op ?? "").localeCompare(b.op ?? "") || (a.param ?? "").localeCompare(b.param ?? ""));
  const inputs = Object.fromEntries([...new Set(table.sites.map((s) => s.file))].sort().map((f) => [rel(f), createHash("sha256").update(fs.readFileSync(f, "utf8")).digest("hex")]));
  fs.mkdirSync(out, { recursive: true });
  const stable = (v) => JSON.stringify(v, null, 1) + "\n";
  fs.writeFileSync(path.join(out, "profile.json"), stable({ schema: PROFILE_SCHEMA, root: ".", scope: "program", sites, unreached: [] }));
  const compiled = Object.fromEntries(Object.entries(table.texts ?? {}).map(([f, h]) => [rel(f), h]).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(path.join(out, "project-gen.json"), stable({ schema: "scriptw-project-gen/1", config: `fixture: make-fixture-run.mjs ${rel(train)}`, root: path.relative(out, root).split(path.sep).join("/") || ".", inputs, compiled, outputs: {} }));
  console.log(`${sites.length} sites (${sites.filter((s) => s.kind === "member").length} member) from ${rel(train)} into ${rel(out)}`);
} finally { fs.rmSync(work, { recursive: true, force: true }); }
