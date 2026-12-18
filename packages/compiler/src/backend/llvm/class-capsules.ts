/* Class instances as untyped values, boxed under their own class.
 *
 * A capsule (SCR_DYN_TYPED_REF) names the class its value was statically typed as where it became an untyped value, which
 * can be any ancestor of the instance's class. A generated class table then has to accept, for each class, its own key and
 * every ancestor's key with a test of the instance's class behind it: in a program of two thousand classes under one root
 * those tests were most of the emitted code. On native page programs with native dyn (exactClassCapsules) the box is made
 * for the class the instance says it is, and the class's preorder number + 1 stands before its key in memory, twice: the
 * number of the exact test (`dyn.typedRefIs`, 0 once Object.setPrototypeOf has replaced the instance's prototype) and the
 * number of a checked conversion. One class is one comparison, and a class with its subclasses one range.
 *
 * Classes rooted in a runtime class (errors, emitters, streams) keep their static capsules: the runtime boxes those too. */
import { exactClassCapsules } from "../../frontend/browser-target.js";
import { isDynTypedRefType, typeKey, type IrType } from "../../ir/ir.js";
import { classMembershipIntervals, classPreLines, classStructSym, type LlClassMeta } from "./classes.js";
import { BlockBuilder } from "./blocks.js";
import { llvmCommentText } from "./common.js";
import { DYN_KIND } from "./dyn.js";
import { registerContentReplay } from "./emit-journal.js";
import type { LlvmEmitterContext } from "./expr-context.js";
import { bindLiveArrayOps, classFieldTable, keyedClassTable } from "./expr-stream-bridges.js";
import { tableRef } from "./field-tables.js";
import { FN_ATTRS, releaseSym, typedRefConstructor, vAdapters } from "./shapes.js";

type ClassHost = { readonly classMeta: LlvmEmitterContext["classMeta"] };

/** The class of `type` when its instances are boxed under their own class. */
export function numberedClass(host: ClassHost, type: IrType): LlClassMeta | null {
  if (type.kind !== "object" || !exactClassCapsules() || !isDynTypedRefType(type)) return null;
  const meta = host.classMeta.get(type.className);
  return meta && !meta.def.runtime && !meta.root.def.runtime ? meta : null;
}

/** The class a capsule key names, as numberedClass answers it. */
export function numberedClassOfKey(host: ClassHost, key: string): LlClassMeta | null {
  return key.startsWith("object:") ? numberedClass(host, { kind: "object", className: key.slice("object:".length) }) : null;
}

/** The class number that stands before the constant of the type key `key`, or null for a key with none: a numbered class's, and
 * every class value's (0 for a class the module does not have). */
export function keyNumber(host: ClassHost, key: string): number | null {
  if (key.startsWith("classval:") && exactClassCapsules()) return (host.classMeta.get(key.slice("classval:".length))?.pre ?? -1) + 1;
  const meta = numberedClassOfKey(host, key);
  return meta && meta.pre + 1;
}

/** The capsule's `numbered` bit, above the key length in the same word (scr_dyn.h). */
const NUMBERED_BIT = 1 << 26;

/** The class number of the value `value` (0 for anything but a numbered capsule): `exact` for the exact class test, else the
 * one a checked conversion goes by. */
export function classRefNumber(B: BlockBuilder, value: string, exact: boolean): string {
  const number = B.tmp();
  B.line(`${number} = call i32 @${exact ? "sc_class_ref_exact" : "sc_class_ref_brand"}(ptr ${value})`);
  return number;
}

/** An i1: `value` is an instance of exactly `meta`'s class (`exact`), or of it or a subclass. */
export function classRefTest(host: ClassHost, B: BlockBuilder, value: string, meta: LlClassMeta, exact: boolean): string {
  const number = classRefNumber(B, value, exact);
  if (exact) {
    const same = B.tmp();
    B.line(`${same} = icmp eq i32 ${number}, ${meta.pre + 1} ; ${llvmCommentText(meta.def.name)}`);
    return same;
  }
  let result: string | null = null;
  for (const { pre, post } of classMembershipIntervals(host.classMeta, meta.def.name)) {
    const at = B.tmp(), inside = B.tmp();
    B.line(`${at} = sub i32 ${number}, ${pre + 1}`);
    B.line(`${inside} = icmp ule i32 ${at}, ${post - pre} ; ${llvmCommentText(meta.def.name)} or a subclass`);
    if (result === null) result = inside;
    else {
      const either = B.tmp();
      B.line(`${either} = or i1 ${result}, ${inside}`);
      result = either;
    }
  }
  return result ?? "false";
}

/** Each emitter's boxing functions, by the preorder number of the class they box. */
const boxers = new WeakMap<object, Map<number, string>>();
/** Each emitter's field tables (field-tables.ts), by the preorder number of the class. */
const fieldTables = new WeakMap<object, Map<number, string>>();
const byNumber = (maps: WeakMap<object, Map<number, string>>, host: LlvmEmitterContext): Map<number, string> => {
  let known = maps.get(host);
  if (!known) maps.set(host, (known = new Map()));
  return known;
};

/** `@fn(ptr instance) -> ptr`, which boxes an instance held as `t` under its own class (+1; the instance is borrowed), or null
 * for a type whose capsule names its static type. */
export function classCapsuleBoxer(host: LlvmEmitterContext, t: IrType): string | null {
  const meta = numberedClass(host, t);
  if (!meta) return null;
  const exact = exactBoxer(host, meta);
  // (A generic class whose instantiations have bases of their own, generic-bases.ts, has them beside it rather than below.)
  const beside = classMembershipIntervals(host.classMeta, meta.def.name).some(({ pre, post }) => pre < meta.pre || post > meta.post);
  if (!meta.hierarchy || meta.children.length === 0 && !beside) return exact;
  const key = `cbd:${meta.def.name}`;
  const known = host.resolveThunks.get(key);
  if (known !== undefined) return `@${known}`;
  const plain: IrType = { kind: "object", className: meta.def.name };
  const sym = host.contentSymbol("sc_cbd_", typeKey(plain));
  host.resolveThunks.set(key, sym);
  host.journal?.allocated(sym, "classCapsuleBoxer", [plain]);
  const below = (current: LlClassMeta): void => current.children.forEach((child) => { exactBoxer(host, child); below(child); });
  below(meta);
  if (beside) {
    const ranges = classMembershipIntervals(host.classMeta, meta.def.name);
    for (const member of host.classMeta.values()) if (ranges.some(({ pre, post }) => member.pre >= pre && member.pre <= post)) exactBoxer(host, member);
  }
  const B = new BlockBuilder();
  for (const line of classPreLines(meta, classStructSym(meta.def.name), "%v", "%pre", host.sizeType)) B.line(line.trimStart());
  B.line(`%slot = getelementptr inbounds ptr, ptr @sc_class_boxers, ${host.sizeType} %pre`);
  B.line(`%box = load ptr, ptr %slot, !invariant.load !{}`);
  B.line(`%d = tail call ptr %box(ptr %v)`);
  B.terminate(`ret ptr %d`);
  host.resolveThunkDefs.push(`define internal ptr @${sym}(ptr %v) ${FN_ATTRS} { ; box a ${llvmCommentText(meta.def.name)} under its own class`, B.render(), `}`, ``);
  host.journal?.built();
  return `@${sym}`;
}

/** As `boxer`, taking over the caller's reference to the instance. */
export function owningBoxer(host: LlvmEmitterContext, t: IrType, boxer: string): string {
  const key = `cbo:${boxer}`;
  const known = host.resolveThunks.get(key);
  if (known !== undefined) return `@${known}`;
  const sym = host.contentSymbol("sc_cbo_", boxer);
  host.resolveThunks.set(key, sym);
  host.journal?.allocated(sym, "classCapsuleOwningBoxer", [t]);
  host.resolveThunkDefs.push(
    `define internal ptr @${sym}(ptr %v) noinline ${FN_ATTRS} { ; ${llvmCommentText(boxer.slice(1))}, then release`,
    `entry:`,
    `  %d = call ptr ${boxer}(ptr %v)`,
    `  call void ${releaseSym(host.shapeHost, t)}(ptr %v)`,
    `  ret ptr %d`,
    `}`,
    ``,
  );
  host.journal?.built();
  return `@${sym}`;
}

function exactBoxer(host: LlvmEmitterContext, meta: LlClassMeta): string {
  const known = byNumber(boxers, host).get(meta.pre);
  if (known !== undefined) return known;
  const t: IrType = { kind: "object", className: meta.def.name };
  const key = typeKey(t);
  const sym = host.contentSymbol("sc_cbx_", key);
  byNumber(boxers, host).set(meta.pre, `@${sym}`);
  host.journal?.allocated(sym, "classCapsuleExactBoxer", [t]);
  const adapter = host.liveDynRefAdapter(t);
  const fields = meta.def.tracksOwnFields ? adapter.bagClassOps ?? classFieldTable(host, `${sym}_fields`, meta, t) : keyedClassTable(host, `${sym}_fields`, meta);
  if (fields !== null) byNumber(fieldTables, host).set(meta.pre, fields);
  const rc = vAdapters(host.shapeHost, t);
  const ctor = typedRefConstructor(host.shapeHost, t);
  const mode = ctor.endsWith("_traced") ? 2 : ctor.endsWith("_observed") ? 1 : 0;
  host.declare(`declare ptr @scr_dyn_new_class_ref(ptr, ptr, ptr, ptr, ${host.sizeType}, ptr, ptr, i32)`);
  host.resolveThunkDefs.push(
    // Every box of an instance calls this: seven arguments and a second call at each site would be 70 bytes more.
    `define internal ptr @${sym}(ptr %v) noinline ${FN_ATTRS} { ; box exactly ${llvmCommentText(meta.def.name)}`,
    `entry:`,
    `  %d = call ptr @scr_dyn_new_class_ref(ptr %v, ptr ${rc.retain}, ptr ${rc.release}, ptr ${host.cstr(key)}, ${host.sizeType} ${Buffer.byteLength(key, "utf8")}, ptr @${adapter.snapshot}, ptr ${adapter.commit}, i32 ${mode})`,
    ...bindLiveArrayOps(host.shapeHost, adapter, "%d").map((line) => `  ${line}`),
    `  ret ptr %d`,
    `}`,
    ``,
  );
  host.journal?.built();
  return `@${sym}`;
}

/** The field table of a class boxed under its own number (its boxing function registers it), or null. */
export function classFieldTableOf(host: LlvmEmitterContext, meta: LlClassMeta): string | null {
  exactBoxer(host, meta);
  return byNumber(fieldTables, host).get(meta.pre) ?? null;
}

/** The module's class numbers: the tests' readers and the table of boxing functions by preorder number. */
export function renderClassCapsules(host: LlvmEmitterContext): string[] {
  if (!exactClassCapsules()) return [];
  const read = (name: string, back: number): string[] => [
    `define internal i32 @${name}(ptr %d) memory(read) nounwind willreturn {`,
    `entry:`,
    `  %present = icmp ne ptr %d, null`,
    `  br i1 %present, label %inspect, label %none`,
    `inspect:`,
    `  %kindp = getelementptr inbounds i8, ptr %d, i64 ${host.abiOffset(8, 4)}`,
    `  %kind = load i32, ptr %kindp`,
    `  %capsule = icmp eq i32 %kind, 12`,
    `  br i1 %capsule, label %flags, label %none`,
    `flags:`,
    `  %wordp = getelementptr inbounds i8, ptr %d, i64 ${host.abiOffset(88, 52)}`,
    `  %word = load i32, ptr %wordp`,
    `  %bit = and i32 %word, ${NUMBERED_BIT}`,
    `  %numbered = icmp ne i32 %bit, 0`,
    `  br i1 %numbered, label %number, label %none`,
    `number:`,
    `  %keyp = getelementptr inbounds i8, ptr %d, i64 ${host.abiOffset(40, 28)}`,
    `  %key = load ptr, ptr %keyp`,
    `  %at = getelementptr inbounds i8, ptr %key, i64 -${back}`,
    `  %n = load i32, ptr %at`,
    `  ret i32 %n`,
    `none:`,
    `  ret i32 0`,
    `}`,
    ``,
  ];
  // The number before the key of a class value (keyNumber), 0 for any other value.
  const classValue = [
    `define internal i32 @sc_class_value_number(ptr %d) memory(read) nounwind willreturn {`,
    `entry:`,
    `  %present = icmp ne ptr %d, null`,
    `  br i1 %present, label %inspect, label %none`,
    `inspect:`,
    `  %kindp = getelementptr inbounds i8, ptr %d, i64 ${host.abiOffset(8, 4)}`,
    `  %kind = load i32, ptr %kindp`,
    `  %function = icmp eq i32 %kind, ${DYN_KIND.FUNC}`,
    `  br i1 %function, label %of, label %none`,
    `of:`,
    `  %classp = getelementptr inbounds i8, ptr %d, i64 ${host.abiOffset(56, 36)}`,
    `  %class = load ptr, ptr %classp`,
    `  %compiled = icmp ne ptr %class, null`,
    `  br i1 %compiled, label %number, label %none`,
    `number:`,
    `  %keyp = getelementptr inbounds i8, ptr %d, i64 ${host.abiOffset(32, 24)}`,
    `  %key = load ptr, ptr %keyp`,
    `  %at = getelementptr inbounds i8, ptr %key, i64 -4`,
    `  %n = load i32, ptr %at`,
    `  ret i32 %n`,
    `none:`,
    `  ret i32 0`,
    `}`,
    ``,
  ];
  const table = byNumber(boxers, host), fields = byNumber(fieldTables, host);
  const size = Math.max(0, ...[...host.classMeta.values()].map((meta) => meta.pre + 1));
  const slots = Array.from({ length: size }, (_, pre) => `ptr ${table.get(pre) ?? "null"}`);
  return [...read("sc_class_ref_exact", 8), ...read("sc_class_ref_brand", 4), ...classValue,
    `@sc_class_boxers = internal constant [${size} x ptr] [${slots.join(", ")}]`, ``,
    // The classes' field tables, for the runtime's reads and writes of a field by its name (dyn.classFieldGet).
    `@sc_class_fields = internal constant [${size} x i32] [${slots.map((_, pre) => tableRef(host, "sc_class_fields", fields.get(pre) ?? null)).join(", ")}]`, ``];
}

/** The constant of a key with a number (keyNumber): the number twice, then the key's bytes. */
export const numberedKeyConstant = (sym: string, number: number, len: number, bytes: string): string =>
  `@${sym} = internal constant { i32, i32, [${len + 1} x i8] } { i32 ${number}, i32 ${number}, [${len + 1} x i8] c"${bytes}" }, align 8`;

export function registerClassCapsuleReplays(): void {
  registerContentReplay("classCapsuleBoxer", (host, args) => classCapsuleBoxer(host, args[0] as IrType)!);
  registerContentReplay("classCapsuleOwningBoxer", (host, args) => owningBoxer(host, args[0] as IrType, classCapsuleBoxer(host, args[0] as IrType)!));
  registerContentReplay("classCapsuleExactBoxer", (host, args) => exactBoxer(host, numberedClass(host, args[0] as IrType)!));
}
