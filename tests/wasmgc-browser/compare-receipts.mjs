// Verdicts of two gate receipts, case by case (gate.mjs or domain-gate.mjs receipts, one lane each).
//
//   node compare-receipts.mjs <old.json> <new.json>
//
// A verdict is one of: pass, fail, skip, xfail (a known defect that still fails as declared), divergence (a declared
// @profile divergence), native-refusal; two failures are the same verdict when their reasons match. Prints every case
// whose verdict differs, then a tally; exits 1 when any does.
import fs from "node:fs";

export function verdictOf(r) {
  if (!r) return "absent";
  if (!r.ok) return "fail";
  if (r.skipped) return "skip";
  if (r.knownDefect) return "xfail";
  if (r.profile) return "divergence";
  if (r.nativeRefusal) return "native-refusal";
  return "pass";
}

const [a, b] = process.argv.slice(2).map((f) => JSON.parse(fs.readFileSync(f, "utf8")));
if (!a || !b) { console.error("usage: compare-receipts.mjs <old.json> <new.json>"); process.exit(2); }
const left = new Map(a.results.map((r) => [r.name, r])), right = new Map(b.results.map((r) => [r.name, r]));
const names = [...new Set([...left.keys(), ...right.keys()])].sort();
const tally = {};
let differ = 0;
// Why a case failed, as both gates word it (gate-check.mjs), with machine-specific paths cut.
const why = (r) => (r?.builds ?? []).filter((x) => !x.ok).map((x) => `[${x.mode}] ${x.why ?? ""}`).join("; ").replace(/\/[^\s'"]*\//g, "…/").slice(0, 200);
for (const n of names) {
  const x = verdictOf(left.get(n)), y = verdictOf(right.get(n));
  // Two failures count as the same verdict only when they fail the same way.
  const sameFailure = x !== "fail" || y !== "fail" || why(left.get(n)) === why(right.get(n));
  const k = x === y ? (sameFailure ? `same ${x}` : "fail, differently") : `${x} -> ${y}`;
  tally[k] = (tally[k] ?? 0) + 1;
  if (x !== y || !sameFailure) {
    differ++;
    console.log(`${n}: ${x} -> ${y}${y === "fail" ? `  (${why(right.get(n))})` : ""}${x === "fail" ? `  (was: ${why(left.get(n))})` : ""}`);
  }
}
console.log(`${names.length} cases; ${differ} differ`);
for (const [k, v] of Object.entries(tally).sort((p, q) => q[1] - p[1])) console.log(`  ${String(v).padStart(5)} ${k}`);
process.exit(differ ? 1 : 0);
