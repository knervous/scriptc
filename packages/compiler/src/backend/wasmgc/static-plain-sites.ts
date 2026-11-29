/* Plain-object property sites guarded by a predicted layout (experiment: SCRIPTC_JS_STATIC_PLAIN_SITES=1 or the compile
 * option experimentalStaticPlainSites; browser native WasmGC, without a site profile of its own).
 *
 * A site profile (site-profile.ts) records, from a run, the layouts a property site's receivers had; the emitter then
 * tests each recorded layout's shape first and reads (or writes) its slot directly, the generic path behind it. This
 * builds such a profile without a run: for each constant-key read or write of an untyped receiver, the allocation sites
 * its receiver can come from (ir/value-sources.ts). A site whose receiver comes from exactly one object literal (and
 * otherwise only from primitives, undefined or null), which gives the key as a plain field, gets that literal's field
 * list as its one layout. Anything else at run time (another layout, the literal grown or changed since, a primitive)
 * misses the shape test and takes the generic path, so a wrong prediction costs speed, never correctness. */
import { createHash } from "node:crypto";
import type { IrExpr, IrFunction, IrModule } from "../../ir/ir.js";
import { valueSources } from "../../ir/value-sources.js";
import { indexSiteProfile, SITE_PROFILE_SCHEMA, type SiteProfileIndex } from "./site-profile.js";

const NOT_OBJECTS = new Set(["undef", "null", "num", "int", "str", "bool", "sym"]);

/** The constant key a property dispatcher reads or writes (the emitter's profilePropertyCall rule), or null. */
function dispatcherAccess(callee: IrFunction | undefined, args: number): { key: string; write: boolean } | null {
  if (!callee || callee.params.length !== args) return null;
  const body = callee.body, tail = body[body.length - 1];
  if (args === 1 && tail?.kind === "return" && tail.value) {
    const v = tail.value;
    const read = v.kind === "dynKeyGet" ? v : v.kind === "ternary" && v.then.kind === "dynKeyGet" ? v.then : null;
    return read?.key.kind === "strLit" ? { key: read.key.value, write: false } : null;
  }
  if (args === 2 && tail?.kind === "return" && !tail.value) {
    const prev = body[body.length - 2];
    if (prev?.kind === "exprStmt" && prev.expr.kind === "libCall" && prev.expr.fn === "dyn.keySet" && prev.expr.args[1]?.kind === "strLit")
      return { key: (prev.expr.args[1] as IrExpr & { value: string }).value, write: true };
  }
  return null;
}

export interface StaticPlainSites { profile: SiteProfileIndex; sites: number; considered: number }

/** The static site profile of a module, or null when no site qualifies. */
export function staticPlainSiteProfile(mod: IrModule, sourceOf: (file: string) => string | undefined, entry: string): StaticPlainSites | null {
  const fns = new Map(mod.functions.map((f) => [f.name, f] as const));
  const vs = valueSources(mod);
  const sites: unknown[] = [], files = new Map<string, string>();
  let considered = 0;
  const seen = new Set<string>();
  const visit = (fn: string, x: unknown): void => {
    if (!x || typeof x !== "object") return;
    if (Array.isArray(x)) { for (const y of x) visit(fn, y); return; }
    const n = x as Record<string, any>;
    if (n["kind"] === "call" && typeof n["callee"] === "string" && n["callee"].startsWith("%dyn.class.property.") && n["loc"] && n["args"]?.[0]) {
      const e = n as unknown as IrExpr & { kind: "call" };
      const access = dispatcherAccess(fns.get(e.callee), e.args.length);
      if (access) {
        considered++;
        const objects = [...vs.of(fn, e.args[0]!)].filter((s) => !NOT_OBJECTS.has(s));
        const lit = objects.length === 1 ? vs.literal(objects[0]!) : undefined;
        const fields = lit && (lit.fields ?? []).every((f) => f.key.kind === "strLit") ? (lit.fields ?? []).map((f) => (f.key as IrExpr & { value: string }).value) : null;
        const index = fields && new Set(fields).size === fields.length ? fields.indexOf(access.key) : -1;
        const loc = e.loc!, id = `${loc.file}:${loc.start}:${loc.end}:${access.write}`;
        const text = index >= 0 ? sourceOf(loc.file) : undefined;
        if (index >= 0 && text !== undefined && !seen.has(id)) {
          seen.add(id);
          files.set(loc.file, text);
          sites.push({ kind: access.write ? "store" : "load", property: access.key, file: loc.file, span: { start: loc.start, end: loc.end },
            state: "monomorphic", receivers: [{ kind: "plain-object", fields, own: { index } }] });
        }
      }
    }
    for (const k in n) if (k !== "loc" && k !== "type") { const v = n[k]; if (v && typeof v === "object") visit(fn, v); }
  };
  for (const f of mod.functions) if (!f.name.startsWith("%dyn.")) visit(f.name, f.body);
  if (!sites.length) return null;
  const json = JSON.stringify({ schema: SITE_PROFILE_SCHEMA,
    files: Object.fromEntries([...files].map(([file, text]) => [file, { sha256: createHash("sha256").update(text).digest("hex") }])), sites });
  return { profile: indexSiteProfile(json, "<static plain-object sites>", sourceOf, entry), sites: sites.length, considered };
}
