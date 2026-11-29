#!/usr/bin/env node
// The upload-kernel analysis (packages/compiler/src/frontend/upload-kernels.ts) over installed packages, without a
// build: every `queue.writeBuffer` site, whether its producing loop could run on the kernel lane, and why not.
//
//   node benchmarks/3d/upload-sites.mjs [package ...] [--json out.json] [--all] [--explain field:version]
//
// Packages resolve from benchmarks/3d (default: @babylonjs/lite, three, @babylonjs/core). The table lists the sites
// that qualify and the refusals grouped by reason; --all lists every site, and --explain every use of a field's arrays
// with, for each write, whether a change of the version covers it (what a site's version proof rests on).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const args = process.argv.slice(2);
const jsonAt = args.indexOf("--json");
const jsonOut = jsonAt >= 0 ? args[jsonAt + 1] : null;
const all = args.includes("--all");
const explainAt = args.indexOf("--explain");
const explain = explainAt >= 0 ? args[explainAt + 1] : null;
const names = args.filter((a, k) => !a.startsWith("--") && (jsonAt < 0 || k !== jsonAt + 1) && (explainAt < 0 || k !== explainAt + 1));
const packages = names.length ? names : ["@babylonjs/lite", "three", "@babylonjs/core"];
const { scanUploadSites, packageModules, explainField } = await import(pathToFileURL(path.join(repo, "packages/compiler/dist/frontend/upload-kernels.js")).href);

const out = {};
for (const name of packages) {
  const dir = path.join(here, "node_modules", name);
  if (!fs.existsSync(path.join(dir, "package.json"))) { console.error(`${name}: not installed under benchmarks/3d`); continue; }
  const version = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).version;
  const files = packageModules(dir).map((file) => ({ file, text: fs.readFileSync(file, "utf8"), scope: name, sites: true }));
  const t0 = performance.now();
  const { report } = scanUploadSites(files);
  const ms = performance.now() - t0;
  out[name] = { version, files: files.length, ms: Math.round(ms), sites: report.sites };
  const ok = report.sites.filter((s) => s.verdict !== "refused");
  console.log(`\n### ${name} ${version}: ${report.sites.length} writeBuffer sites in ${files.length} modules (${(ms / 1000).toFixed(1)} s), ${ok.length} qualify\n`);
  if (ok.length) {
    console.log("| Site | Function | Precision | Bytes per record | Inputs | Version |");
    console.log("|---|---|---|---|---|---|");
    for (const s of ok) console.log(`| ${s.file}:${s.line} | ${s.function ?? ""} | ${s.precision} | ${s.recordBytes} | ${s.inputs.map((x) => `${x.field} (${x.kind})`).join(", ")} | ${s.version} |`);
  }
  const by = new Map();
  for (const s of report.sites.filter((x) => x.verdict === "refused")) {
    const key = s.reason.replace(/'[^']*'/g, "'…'").replace(/ at \S+:\d+$/, "").replace(/\d+/g, "N");
    by.set(key, [...by.get(key) ?? [], s]);
  }
  console.log("\n| Refusal | Sites | Example |");
  console.log("|---|---|---|");
  for (const [k, v] of [...by.entries()].sort((a, b) => b[1].length - a[1].length)) console.log(`| ${k} | ${v.length} | ${v[0].file}:${v[0].line}: ${v[0].reason.replace(/\|/g, "\\|")} |`);
  if (explain) {
    const [field, version] = explain.split(":");
    console.log(`\n${field} (version ${version}):`);
    for (const u of explainField(files, field, version)) console.log(`  ${u.at} ${u.kind}${u.detail ? ` ${u.detail}` : ""} on ${u.owner}${u.covered === undefined ? "" : u.covered ? ": covered" : ": NOT covered"}`);
  }
  if (all) for (const s of report.sites) console.log(`${s.file}:${s.line} ${s.function ?? "?"}: ${s.verdict}${s.reason ? ` (${s.reason})` : ""}`);
}
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(out, null, 1) + "\n");
