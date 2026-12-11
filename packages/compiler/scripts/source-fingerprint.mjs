// The compiler's sources as its dist was built from them. dist/source-fingerprint.json holds the digest of each source
// tsc compiles to dist (src/**/*.ts but declarations and tests), so a check of dist against its sources
// (tests/provenance.mjs, staleDist) compares content. Dates alone call a dist stale whenever its sources are rewritten
// with the same content (a git switch, a fresh checkout beside a dist copied from elsewhere).
//
//   node scripts/source-fingerprint.mjs --start    before tsc: drops dist's fingerprint, so an interrupted or failed
//                                                  build leaves none, and keeps the sources' digests as they are now
//   node scripts/source-fingerprint.mjs --finish   after the build: writes those digests as dist's fingerprint, unless a
//                                                  source changed while it ran (then none: checks fall back to dates)
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const FINGERPRINT = "source-fingerprint.json";
const START = ".source-fingerprint-start.json";

/** The sources tsc compiles into dist, relative to `src`, in a stable order. */
export function compilerSources(src) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (p.endsWith(".ts") && !p.endsWith(".d.ts") && !p.endsWith(".test.ts")) out.push(path.relative(src, p).split(path.sep).join("/"));
    }
  };
  walk(src);
  return out.sort();
}

/** Each source's sha256, by its path relative to `src`. */
export function sourceDigests(src) {
  const digests = {};
  for (const rel of compilerSources(src)) digests[rel] = createHash("sha256").update(fs.readFileSync(path.join(src, rel))).digest("hex");
  return digests;
}

/** The digests `dist` was built from, or null when it has no fingerprint (built before there were any, or by hand). */
export function readFingerprint(dist) {
  try {
    const recorded = JSON.parse(fs.readFileSync(path.join(dist, FINGERPRINT), "utf8"));
    return recorded?.version === 1 && recorded.sources && typeof recorded.sources === "object" ? recorded.sources : null;
  } catch {
    return null;
  }
}

/** Before tsc: no fingerprint while the build runs; the sources' digests kept for --finish. */
export function startBuild(packageDir) {
  const dist = path.join(packageDir, "dist");
  fs.mkdirSync(dist, { recursive: true });
  fs.rmSync(path.join(dist, FINGERPRINT), { force: true });
  fs.writeFileSync(path.join(dist, START), JSON.stringify(sourceDigests(path.join(packageDir, "src"))));
}

/** After the build: the digests --start kept become dist's fingerprint when the sources still have them. Answers
 * whether it was written. */
export function finishBuild(packageDir) {
  const dist = path.join(packageDir, "dist"), start = path.join(dist, START);
  let before;
  try { before = JSON.parse(fs.readFileSync(start, "utf8")); } catch { return false; }
  fs.rmSync(start, { force: true });
  const now = sourceDigests(path.join(packageDir, "src"));
  const same = Object.keys(now).length === Object.keys(before).length && Object.entries(now).every(([rel, digest]) => before[rel] === digest);
  if (!same) return false;
  fs.writeFileSync(path.join(dist, FINGERPRINT), JSON.stringify({ version: 1, sources: now }) + "\n");
  return true;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  if (process.argv.includes("--start")) startBuild(packageDir);
  else if (process.argv.includes("--finish")) {
    if (!finishBuild(packageDir)) console.warn("source-fingerprint: a source changed while the build ran; dist has no fingerprint, so checks compare dates");
  } else {
    console.error("usage: node scripts/source-fingerprint.mjs --start | --finish");
    process.exit(2);
  }
}
