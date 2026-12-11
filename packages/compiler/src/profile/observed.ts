/* What a project-gen run saw, for the build (docs/profile-pipeline.md, "Guarded fast paths from the run"): the decided
 * member and field sites of <out>/profile.json and <out>/deps/*.json, by source span, for a build given that directory
 * (CompileOptions.profile). The build guards its dynamic sites with them; a site it reads here is only ever a hint, and
 * a wrong one costs speed.
 *
 * A site's file is named from the project root that project-gen.json records (`root`, from the output directory; an
 * older manifest has none, and the entry's directory stands in). A file whose text, as the build reads it, no longer
 * hashes as the record build read it (`compiled`; an older manifest: as it was on disk, `inputs`) is stale: none of its
 * sites are used, and the report counts them. A package's text with its source rewrites, a .tsx file's with its JSX
 * rewritten, and a module the overlay replaces with a typed copy are compared as the compiler reads them. */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { DecidedSite, SiteClass } from "./project-gen.js";

export interface ObservedMember {
  /** The classes every object the access met was made by (one or two), absolute files; empty when it met objects of
   * no class it names (plain objects, or more than two classes). */
  classes: { kind: SiteClass["kind"]; name: string; file: string; start: number }[];
  /** The kinds of receiver it met (VALUE_KINDS names). */
  kinds: string[];
}

export interface ObservedIndex {
  dir: string;
  /** The member site at an access: its span, key and op ("get", "set" or "call"). */
  member(file: string, start: number, end: number, key: string, op: "get" | "set" | "call"): ObservedMember | undefined;
  /** The decided type of a field site (a store into `this`) at a span: "int32", "string", ...; undefined when the site
   * saw several kinds or was not reached. */
  field(file: string, start: number, end: number): string | undefined;
  /** Whether some member site met objects of the constructor function declared at `file`:`start`. */
  madeObjects(file: string, start: number): boolean;
  report: { files: { current: number; stale: string[]; missing: string[] }; sites: { member: number; field: number; stale: number } };
}

const sha = (text: string): string => createHash("sha256").update(text).digest("hex");
const spanKey = (file: string, start: number, end: number): string => `${file}\0${start}:${end}`;

/** Reads `dir`'s decisions, or null when it has none. `textOf(file)`: the text the build reads for a file (else what is on
 * disk); `entryDir`: the root when the manifest names none. */
export function readObserved(dir: string, textOf: (file: string) => string | undefined, entryDir: string): ObservedIndex | null {
  const manifestPath = join(dir, "project-gen.json");
  if (!existsSync(manifestPath)) return null;
  let manifest: { root?: string; inputs?: Record<string, string>; compiled?: Record<string, string> };
  try { manifest = JSON.parse(readFileSync(manifestPath, "utf8")); } catch { return null; }
  const root = manifest.root !== undefined ? resolve(dir, manifest.root) : entryDir;
  // A file's text as the record build read it (its source rewrites applied), else (an older manifest) as on disk.
  const inputs = { ...manifest.inputs, ...manifest.compiled };
  const profiles = [join(dir, "profile.json"), ...(existsSync(join(dir, "deps")) ? readdirSync(join(dir, "deps")).filter((f) => f.endsWith(".json")).sort().map((f) => join(dir, "deps", f)) : [])];
  const status = new Map<string, "current" | "stale" | "missing">();
  const statusOf = (rel: string): "current" | "stale" | "missing" => {
    let s = status.get(rel);
    if (s === undefined) {
      const text = textOf(resolve(root, rel)), want = inputs[rel];
      s = text === undefined || want === undefined ? "missing" : sha(text) === want ? "current" : "stale";
      status.set(rel, s);
    }
    return s;
  };
  const members = new Map<string, ObservedMember>(), fields = new Map<string, string>(), made = new Set<string>();
  const report: ObservedIndex["report"] = { files: { current: 0, stale: [], missing: [] }, sites: { member: 0, field: 0, stale: 0 } };
  for (const path of profiles) {
    if (!existsSync(path)) continue;
    let sites: DecidedSite[];
    try { sites = (JSON.parse(readFileSync(path, "utf8")) as { sites?: DecidedSite[] }).sites ?? []; } catch { continue; }
    for (const s of sites) {
      if (s.kind !== "member" && s.kind !== "field") continue;
      if (statusOf(s.file) !== "current") { report.sites.stale++; continue; }
      const file = resolve(root, s.file);
      if (s.kind === "field") {
        if (s.type !== undefined) { fields.set(spanKey(file, s.start, s.end), s.type); report.sites.field++; }
        continue;
      }
      if (s.param === undefined || (s.op !== "get" && s.op !== "set" && s.op !== "call")) continue;
      // A class whose file is stale is not the class the build compiles there.
      const classes = (s.classes ?? []).filter((c) => statusOf(c.file) === "current").map((c) => ({ kind: c.kind, name: c.name, file: resolve(root, c.file), start: c.start }));
      if (classes.length !== (s.classes ?? []).length) continue;
      for (const c of classes) if (c.kind === "function") made.add(`${c.file}\0${c.start}`);
      members.set(`${spanKey(file, s.start, s.end)}\0${s.param}\0${s.op}`, { classes, kinds: s.type !== undefined ? [s.type] : s.kinds ?? [] });
      report.sites.member++;
    }
  }
  for (const [rel, s] of [...status].sort(([a], [b]) => a.localeCompare(b))) {
    if (s === "current") report.files.current++;
    else report.files[s].push(rel);
  }
  return {
    dir, report,
    member: (file, start, end, key, op) => members.get(`${spanKey(file, start, end)}\0${key}\0${op}`),
    field: (file, start, end) => fields.get(spanKey(file, start, end)),
    madeObjects: (file, start) => made.has(`${file}\0${start}`),
  };
}
