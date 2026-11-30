// Stages @scriptw/lui for publishing and packs it, as npm/wasmgc/scripts/assemble.mjs does for scriptw:
// - checks that src/stream is current (sync-stream.mjs);
// - builds dist/ (plain JavaScript for the default condition; the `wasmgc` condition keeps the TypeScript sources) and
//   dist/types (declarations, which the published manifest's `types` conditions name, so a project type-checks against
//   them rather than against LUI's sources under its own compiler options);
// - writes the published manifest: package.json without `private`, with author, repository, homepage and bugs from
//   npm/wasmgc/identity.json (the publisher's identity, kept in that one file);
// - copies src, dist, docs, README.md, CHANGELOG.md, LICENSE and NOTICE, and runs npm pack in the stage.
//
//   node packages/lui/scripts/assemble.mjs [--stage <dir>] [--no-pack]
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { stale } from "./sync-stream.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = path.resolve(here, "..");
const repo = path.resolve(pkg, "../..");
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i < 0 ? dflt : args[i + 1]; };
const stage = path.resolve(opt("stage", path.join(pkg, ".stage")));

const behind = stale();
if (behind.length) { console.error(`assemble: src/stream is out of date (${behind.join(", ")}): run scripts/sync-stream.mjs`); process.exit(1); }

const require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve("tsx/package.json", { paths: [repo] }))("esbuild");
fs.rmSync(path.join(pkg, "dist"), { recursive: true, force: true });
await esbuild.build({
  entryPoints: ["index", "jsx-runtime", "jsx-dev-runtime", "dom", "dom-stream"].map((f) => path.join(pkg, "src", `${f}.ts`)),
  outdir: path.join(pkg, "dist"), bundle: true, splitting: true, format: "esm", target: "es2022", platform: "neutral",
  // The DOM module stays an import, resolved by the package's own `imports` at run time; host modules belong to WasmGC hosts.
  external: ["#dom", "host:*"], logLevel: "warning",
});

// Declarations for every source module the package exposes, beside the JavaScript.
execFileSync(process.execPath, [path.join(repo, "node_modules/typescript/bin/tsc"), "-p", path.join(pkg, "tsconfig.json"),
  "--noEmit", "false", "--declaration", "--emitDeclarationOnly", "--outDir", path.join(pkg, "dist/types"), "--rootDir", path.join(pkg, "src")], { stdio: "inherit" });

const manifest = JSON.parse(fs.readFileSync(path.join(pkg, "package.json"), "utf8"));
delete manifest.private;
// The published `types` conditions name the declarations; `wasmgc` keeps the sources (the compiler reads TypeScript).
// `wasmgc` goes first: resolution takes the first condition it holds, and the compiler holds both `wasmgc` and `types`
// (with `types` first it would get the declarations and treat the package as npm JavaScript to supply at run time).
// TypeScript and bundlers do not hold `wasmgc`, so they still reach `types` and `default`.
const declared = (source) => source.replace(/^\.\/src\/(.*)\.ts$/, "./dist/types/$1.d.ts");
const retype = (entry) => {
  if (entry === null || typeof entry !== "object") return entry;
  const out = {};
  // Only `wasmgc` moves, to just before `types`: a more specific condition before both (`dom-stream`) keeps its place.
  const keys = Object.keys(entry).filter((k) => k !== "wasmgc");
  if ("wasmgc" in entry) keys.splice(keys.includes("types") ? keys.indexOf("types") : keys.length, 0, "wasmgc");
  for (const condition of keys) {
    const target = entry[condition];
    out[condition] = condition === "types" && typeof target === "string" ? declared(target) : retype(target);
  }
  return out;
};
manifest.exports = Object.fromEntries(Object.entries(manifest.exports).map(([k, v]) => [k, retype(v)]));
manifest.imports = Object.fromEntries(Object.entries(manifest.imports ?? {}).map(([k, v]) => [k, retype(v)]));
for (const [k, v] of Object.entries({ ...manifest.exports, ...manifest.imports })) {
  for (const target of JSON.stringify(v).match(/\.\/dist\/types\/[^"]+/g) ?? []) {
    if (!fs.existsSync(path.join(pkg, target))) { console.error(`assemble: ${k} names ${target}, which tsc did not emit`); process.exit(1); }
  }
}
const identityFile = path.join(repo, "npm/wasmgc/identity.json");
if (fs.existsSync(identityFile)) {
  const identity = JSON.parse(fs.readFileSync(identityFile, "utf8"));
  const url = `https://github.com/${identity.repository}`;
  Object.assign(manifest, { author: identity.author, homepage: `${url}/tree/main/packages/lui#readme`,
    repository: { type: "git", url: `git+${url}.git`, directory: "packages/lui" }, bugs: { url: `${url}/issues` } });
} else console.warn("assemble: npm/wasmgc/identity.json is missing; author, repository, homepage and bugs are left out");

fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });
fs.writeFileSync(path.join(stage, "package.json"), JSON.stringify(manifest, null, 2) + "\n");
for (const f of manifest.files) fs.cpSync(path.join(pkg, f), path.join(stage, f), { recursive: true });
console.log(`assemble: staged ${manifest.name}@${manifest.version} in ${stage}`);
if (!args.includes("--no-pack")) {
  const [info] = JSON.parse(execFileSync("npm", ["pack", "--json"], { cwd: stage, encoding: "utf8" }));
  console.log(`assemble: ${path.join(stage, info.filename)}: ${info.entryCount} files, ${(info.size / 1e3).toFixed(0)} kB packed`);
}
