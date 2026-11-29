// A class-site profile recorded from one program (experimentalClassSites "record:…"), for a fixture that builds with
// it (`// @options: {"experimentalClassSites": "<profile>"}`): the program is compiled as a recording module, run the
// way the gate runs a fixture, and each executed site's receiver classes are written with their counts. Site keys
// name their files relative to the profile's directory.
//
//   node tests/wasmgc-browser/record-class-sites.mjs <program.ts> <profile.json>
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { compile } from "../../packages/compiler/dist/index.js";
import { wasmNodeArgs } from "./node-flags.mjs";

const here = path.dirname(new URL(import.meta.url).pathname);
const [program, out] = process.argv.slice(2).map((p) => path.resolve(p));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "class-sites-"));
const table = path.join(tmp, "table.json"), wasm = path.join(tmp, "program.wasm"), dump = path.join(tmp, "data.json");
const r = await compile(program, { outDir: tmp, outPath: wasm, outputKind: "wasmgc", browser: true, dynModel: "native", release: true, experimentalClassSites: `record:${table}` });
if (!r.ok) { console.error(JSON.stringify(r.diagnostics?.slice(0, 3))); process.exit(1); }
const run = spawnSync(process.execPath, [...wasmNodeArgs, "--import", path.join(here, "prelude.mjs"), path.join(here, "run-wasm.mjs"), wasm],
  { cwd: path.dirname(program), encoding: "utf8", env: { ...process.env, SCRIPTC_CLASS_SITES_DUMP: dump } });
if (run.status !== 0) { console.error(run.stderr); process.exit(1); }
const { classes, keys } = JSON.parse(fs.readFileSync(table, "utf8")), { data } = JSON.parse(fs.readFileSync(dump, "utf8"));
const dir = path.dirname(out), sites = {};
keys.forEach((key, k) => {
  const [n, c0, n0, c1, n1] = data.slice(5 * k, 5 * k + 5);
  if (!n) return;
  const m = /^([^|]*)\|(.*):(-?\d+)-(-?\d+)$/.exec(key);
  const rel = m ? `${m[1]}|${path.relative(dir, m[2])}:${m[3]}-${m[4]}` : key;
  sites[rel] = { total: n, top: [[c0, n0], [c1, n1]].filter(([c]) => c !== 0).map(([c, count]) => [classes[c - 1] ?? null, count]) };
});
fs.writeFileSync(out, JSON.stringify({ schema: "scriptw-class-sites/1", recordedFrom: path.relative(dir, program), min: 1, classes, sites }, null, 1) + "\n");
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`${Object.keys(sites).length} executed sites of ${keys.length} -> ${path.relative(process.cwd(), out)}`);
