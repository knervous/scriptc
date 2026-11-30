// Sparse records (SCRIPTC_WASMGC_SPARSE_RECORDS=1, off by default): a record shape with many optional fields keeps the
// fields the program sets often inline (its core) and the rest in one array of [field id, value] pairs (its bag), so
// a literal that sets three of 69 fields stores three, not 69 (private/docs-draft/DESIGN-sparse-records-1130.md).
//
// This file decides the partition, from the whole module before anything is emitted: every record literal site, the
// fields each names with a value that is not statically undefined, and every field written outside a literal. A
// shape qualifies with at least MIN_FIELDS fields, at least MIN_OPTIONAL of them optional, no index signature and no
// tuple surface. Its core is the required fields, the fields a quarter of its literal sites name, and every field
// written outside a literal; the rest is the bag. The partition is a function of the module alone (names break ties).
import type { IrExpr, IrModule, IrRecordShape, IrType } from "../../ir/ir.js";
import { everyModuleNode } from "../../ir/traverse.js";

const envNumber = (name: string, dflt: number): number => {
  const v = typeof process !== "undefined" ? process.env?.[name] : undefined;
  return v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : dflt;
};
/** The thresholds (SCRIPTC_WASMGC_SPARSE_MIN_FIELDS and _MIN_OPTIONAL override them, for measurement). */
export const MIN_FIELDS = envNumber("SCRIPTC_WASMGC_SPARSE_MIN_FIELDS", 24);
export const MIN_OPTIONAL = envNumber("SCRIPTC_WASMGC_SPARSE_MIN_OPTIONAL", 16);
/** A field named by at least this share of a shape's literal sites stays inline. */
export const CORE_SHARE = 0.25;

export function sparseRecordsOn(): boolean {
  return typeof process !== "undefined" && process.env?.["SCRIPTC_WASMGC_SPARSE_RECORDS"] === "1";
}

/** One qualifying shape's partition: its bag fields (in shape order) with their ids, and the counts behind it. */
export interface SparsePartition {
  readonly shapeId: string;
  /** The bag's fields, by name, each with its id in the bag: its ordinal among the bag fields (in shape order), which is
   * also its bit in the record's presence mask (modulo 64). */
  readonly rest: ReadonlyMap<string, number>;
  readonly core: readonly string[];
  readonly sites: number;
  readonly fields: number;
  readonly optional: number;
}

function hasUndefinedArm(t: IrType, unions: Map<string, IrType[]>): boolean {
  if (t.kind === "undefinedT") return true;
  if (t.kind !== "union") return false;
  return (unions.get(t.unionId) ?? []).some((a) => a.kind === "undefinedT");
}

/** Whether a literal's field value is undefined as written (an omitted optional field, or `undefined` itself). */
export function staticallyUndefined(e: IrExpr, armKind?: (unionId: string, tag: number) => string | undefined): boolean {
  if (e.kind === "unionWrap") {
    const payload = (e as { value?: IrExpr | null }).value;
    if (payload !== undefined && payload !== null) return payload.kind === "unitLit" && payload.unit === "undefined";
    // A unit arm with no payload: undefined only when the arm is (known to be) the undefined arm.
    return armKind !== undefined && armKind(e.unionId, e.tag) === "undefinedT";
  }
  if (e.kind === "unitLit") return e.unit === "undefined";
  return false;
}

/** The module's qualifying shapes and their partitions (empty unless SCRIPTC_WASMGC_SPARSE_RECORDS=1). */
export function sparsePartitions(mod: IrModule, force = false): Map<string, SparsePartition> {
  const out = new Map<string, SparsePartition>();
  if (!force && !sparseRecordsOn()) return out;
  const unions = new Map((mod.unions ?? []).map((u) => [u.id, u.arms as IrType[]]));
  const candidates = new Map<string, IrRecordShape>();
  for (const r of mod.records ?? []) {
    if (r.tuple || r.indexValue) continue;
    if (r.fields.length < MIN_FIELDS) continue;
    const optional = r.fields.filter((f) => hasUndefinedArm(f.type, unions)).length;
    if (optional < MIN_OPTIONAL) continue;
    candidates.set(r.id, r);
  }
  if (candidates.size === 0) return out;
  const sites = new Map<string, number>();
  const named = new Map<string, Map<string, number>>();
  const written = new Map<string, Set<string>>();
  /** Shapes written by a computed key (r[k] = v, delete r[k]): kept as they are. */
  const keyed = new Set<string>();
  const name = (shapeId: string, field: string): void => {
    let m = named.get(shapeId);
    if (!m) named.set(shapeId, (m = new Map()));
    m.set(field, (m.get(field) ?? 0) + 1);
  };
  const write = (shapeId: string, field: string): void => {
    let s = written.get(shapeId);
    if (!s) written.set(shapeId, (s = new Set()));
    s.add(field);
  };
  everyModuleNode(mod, {
    expr: (e) => {
      if (e.kind === "recordLit" && e.type.kind === "record" && candidates.has(e.type.shapeId)) {
        const id = e.type.shapeId;
        sites.set(id, (sites.get(id) ?? 0) + 1);
        for (const f of e.fields) if (!f.drop && !f.overflow && !staticallyUndefined(f.value)) name(id, f.name);
      } else if (e.kind === "recordClone" && e.type.kind === "record" && candidates.has(e.type.shapeId)) {
        // A copy with overrides: the overrides are written into a fresh record.
        for (const o of e.overrides) write(e.type.shapeId, o.name);
      }
      return true;
    },
    stmt: (s) => {
      if (s.kind === "recordSet" && candidates.has(s.shapeId)) write(s.shapeId, s.field);
      else if ((s.kind === "recordKeySet" || s.kind === "recordKeyDelete") && candidates.has(s.shapeId)) keyed.add(s.shapeId);
      return true;
    },
    type: () => true,
  });
  for (const [id, r] of candidates) {
    if (keyed.has(id)) continue;
    const n = sites.get(id) ?? 0;
    const counts = named.get(id) ?? new Map<string, number>();
    const writes = written.get(id) ?? new Set<string>();
    const rest = new Map<string, number>();
    const core: string[] = [];
    for (const f of r.fields) {
      const required = !hasUndefinedArm(f.type, unions);
      const often = n > 0 && (counts.get(f.name) ?? 0) >= CORE_SHARE * n;
      if (required || often || writes.has(f.name)) core.push(f.name);
      else rest.set(f.name, rest.size);
    }
    // A bag of one or two fields saves less than it costs: such a shape keeps its layout.
    if (rest.size < MIN_OPTIONAL / 2) continue;
    out.set(id, { shapeId: id, rest, core, sites: n, fields: r.fields.length, optional: r.fields.filter((f) => hasUndefinedArm(f.type, unions)).length });
  }
  if (typeof process !== "undefined" && process.env?.["SCRIPTC_WASMGC_SPARSE_STATS"] === "1") {
    for (const p of out.values()) {
      process.stderr.write(`sparse record ${p.shapeId}: ${p.fields} fields (${p.optional} optional), ${p.sites} literal sites; core ${p.core.length} [${p.core.join(", ")}], bag ${p.rest.size}\n`);
    }
  }
  return out;
}
