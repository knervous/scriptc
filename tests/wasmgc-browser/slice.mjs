// The slice gate: the fixtures a change touches plus a fixed smoke set, through the domain gate (domain-gate.mjs), in
// dev builds. `pnpm gate --domain <domains>` runs whole domains; this adds the smoke set over every large name family.
//
//   node slice.mjs [--domain a,b] [--grep REGEX] [--smoke N] [--lanes a,b] [--jobs N] [fixture ...]
//
//   fixture ...    fixtures by name (without .ts)
//   --domain a,b   every fixture of these domains (domain-gate.mjs --list-domains)
//   --grep REGEX   every fixture whose source or name matches REGEX
//                  (the construct the change touches: "static get|WeakMap")
//   --native-sim   only the native-host simulation lane; no smoke set
//   --fuse-casts   every lane with fuseTestCasts
//   --smoke N      the first N fixtures of every large name family (7+
//                  fixtures; default 1): a cheap pass over each area of the corpus
//   --lanes a,b    default engine,native,native-any
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fixtureIndex } from "./fixture-dirs.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const option = (f, dflt) => { const i = argv.indexOf(f); if (i < 0) return dflt; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const flag = (f) => { const i = argv.indexOf(f); if (i < 0) return false; argv.splice(i, 1); return true; };
const smoke = Number(option("--smoke", "1")), simOnly = flag("--native-sim");
const lanes = option("--lanes", simOnly ? "native-sim" : "engine,native,native-any");
const picked = new Set();
const families = new Map();
for (const name of fixtureIndex().keys()) families.set(name.split("-")[0], [...(families.get(name.split("-")[0]) ?? []), name]);
if (!simOnly) for (const list of families.values()) if (list.length >= 7) for (const name of list.slice(0, smoke)) picked.add(name);
// What is left of argv (names, --domain, --grep, --jobs, --fuse-casts) is the domain gate's own.
for (const a of argv) if (!a.startsWith("--")) picked.delete(a);
const r = spawnSync(process.execPath, [path.join(here, "domain-gate.mjs"), "--dev", "--lanes", lanes, ...argv, ...picked], { stdio: "inherit" });
process.exitCode = r.status ?? 1;
