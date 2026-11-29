// The class-site profile for a guarded build (SCRIPTC_WASMGC_CLASS_SITES=<profile.json>), from a recording build's site
// table (SCRIPTC_WASMGC_CLASS_SITES=record:<table.json>) and one run of it (run.mjs --class-sites-out <raw.json>):
// per site, its executions and the two first classes its receivers had with their counts. Prints how the executions
// spread: sites whose receivers are mostly one class, two classes, or neither.
//
//   node benchmarks/3d/class-sites.mjs <table.json> <raw.json> <profile.json>
import fs from "node:fs";

const [tableFile, rawFile, out] = process.argv.slice(2);
const table = JSON.parse(fs.readFileSync(tableFile, "utf8")), raw = JSON.parse(fs.readFileSync(rawFile, "utf8"));
const className = (c) => (c === 0 ? undefined : table.classes[c - 1] ?? null);
const sites = {};
let total = 0, one = 0, two = 0, plain = 0, hot = 0;
table.keys.forEach((key, k) => {
  const [n, c0, n0, c1, n1] = raw.data.slice(5 * k, 5 * k + 5);
  if (!n) return;
  const top = [[c0, n0], [c1, n1]].filter(([c]) => c !== 0).map(([c, count]) => [className(c), count]);
  sites[key] = { total: n, top };
  total += n;
  const share = (i) => (top[i] && top[i][0] !== null ? top[i][1] / n : 0);
  if (top[0]?.[0] === null && top[0][1] / n >= 0.5) plain += n;
  else if (share(0) >= 0.95) one += n;
  else if (share(0) + share(1) >= 0.95) two += n;
  if (n >= 20000) hot++;
});
fs.writeFileSync(out, JSON.stringify({ schema: "scriptw-class-sites/1", meshes: raw.meshes, classes: table.classes, sites }) + "\n");
const pct = (x) => `${((100 * x) / total).toFixed(1)}%`;
console.log(`${Object.keys(sites).length} executed sites of ${table.keys.length}; ${total} executions; ${hot} sites at 20,000 or more`);
console.log(`executions at sites whose receivers are ≥95% one class: ${pct(one)}; two classes: ${pct(two)}; mostly not class instances: ${pct(plain)}; other: ${pct(total - one - two - plain)}`);
