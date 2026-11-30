// A/B of one compiler environment variable on a framework lane: builds the lane twice (variable unset, then set to 1), runs both
// with the framework's JavaScript lane, interleaved, in rounds, and prints each operation's ratio per round.
//
//   node benchmarks/frameworks/ab-env.mjs <VARIABLE> <framework> <variant> [--ops create1k,swap] [--pages 3] [--rounds 2]
//
// For example the arrow-arity lever: node benchmarks/frameworks/ab-env.mjs SCRIPTC_WASMGC_ARROW_WIDE_SIGS solid stream.
// Receipts: receipts/ab-<variable>-<framework>.<variant>-<round>.json. Bridge lanes (stream) load the DOM stream's page host.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const [variable, framework, variant, ...rest] = process.argv.slice(2);
if (!variable || !framework || !variant) { console.error("usage: ab-env.mjs <VARIABLE> <framework> <variant> [--ops ..] [--pages N] [--rounds N]"); process.exit(2); }
const opt = (n, d) => { const i = rest.indexOf(`--${n}`); return i < 0 ? d : rest[i + 1]; };
const rounds = Number(opt("rounds", 2)), pages = opt("pages", "3"), ops = opt("ops", null);
const out = (tag) => path.join(here, "out", `${framework}.${variant}.ab-${tag}.wasm`);
for (const [tag, value] of [["off", undefined], ["on", "1"]]) {
  const env = { ...process.env };
  if (value === undefined) delete env[variable]; else env[variable] = value;
  execFileSync(process.execPath, [path.join(here, "build-wasm.mjs"), framework, variant, out(tag)], { cwd: root, env, stdio: "inherit" });
}
const flag = variant === "stream" ? "--bridge" : "--wasm";
const rel = (p) => path.relative(root, p);
for (let r = 1; r <= rounds; r++) {
  const receipt = `ab-${variable.toLowerCase()}-${framework}.${variant}-${r}`;
  execFileSync(process.execPath, [path.join(here, "run.mjs"), "--js", `${framework}=${rel(path.join(here, "out", `${framework}.js`))}`,
    flag, `${framework}.off=${rel(out("off"))}`, flag, `${framework}.on=${rel(out("on"))}`, "--pages", pages, ...(ops ? ["--ops", ops] : []),
    "--receipt", receipt], { cwd: root, stdio: "ignore" });
  const rec = JSON.parse(fs.readFileSync(path.join(here, "receipts", `${receipt}.json`), "utf8"));
  for (const [op, lanes] of Object.entries(rec.ops))
    console.log(`round ${r} ${op.padEnd(11)} off ${lanes[`${framework}.off`].ratio.toFixed(2)}  on ${lanes[`${framework}.on`].ratio.toFixed(2)}`);
}
