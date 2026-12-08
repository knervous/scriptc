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
import { registerContentReplay } from "./emit-journal.js";
import type { LlvmEmitterContext } from "./expr-context.js";
import { bindLiveArrayOps } from "./expr-stream-bridges.js";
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
    B.line(`${same} = icmp eq i32 ${number}, ${meta.pre + 1} ; ${meta.def.name}`);
    return same;
  }
  let result: string | null = null;
  for (const { pre, post } of classMembershipIntervals(host.classMeta, meta.def.name)) {
    const at = B.tmp(), inside = B.tmp();
    B.line(`${at} = sub i32 ${number}, ${pre + 1}`);
    B.line(`${inside} = icmp ule i32 ${at}, ${post - pre} ; ${meta.def.name} or a subclass`);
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
const boxersOf = (host: LlvmEmitterContext): Map<number, string> => {
  let known = boxers.get(host);
  if (!known) boxers.set(host, (known = new Map()));
  return known;
};

/** `@fn(ptr instance) -> ptr`, which boxes an instance held as `t` under its own class (+1; the instance is borrowed), or null
 * for a type whose capsule names its static type. */
export function classCapsuleBoxer(host: LlvmEmitterContext, t: IrType): string | null {
  const meta = numberedClass(host, t);
  if (!meta) return null;
  const exact = exactBoxer(host, meta);
  if (!meta.hierarchy || meta.children.length === 0) return exact;
  const key = `cbd:${meta.def.name}`;
  const known = host.resolveThunks.get(key);
  if (known !== undefined) return `@${known}`;
  const plain: IrType = { kind: "object", className: meta.def.name };
  const sym = host.contentSymbol("sc_cbd_", typeKey(plain));
  host.resolveThunks.set(key, sym);
  host.journal?.allocated(sym, "classCapsuleBoxer", [plain]);
  const below = (current: LlClassMeta): void => current.children.forEach((child) => { exactBoxer(host, child); below(child); });
  below(meta);
  const B = new BlockBuilder();
  for (const line of classPreLines(meta, classStructSym(meta.def.name), "%v", "%pre", host.sizeType)) B.line(line.trimStart());
  B.line(`%slot = getelementptr inbounds ptr, ptr @sc_class_boxers, ${host.sizeType} %pre`);
  B.line(`%box = load ptr, ptr %slot, !invariant.load !{}`);
  B.line(`%d = tail call ptr %box(ptr %v)`);
  B.terminate(`ret ptr %d`);
  host.resolveThunkDefs.push(`define internal ptr @${sym}(ptr %v) ${FN_ATTRS} { ; box a ${meta.def.name} under its own class`, B.render(), `}`, ``);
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
    `define internal ptr @${sym}(ptr %v) noinline ${FN_ATTRS} { ; ${boxer.slice(1)}, then release`,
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
  const known = boxersOf(host).get(meta.pre);
  if (known !== undefined) return known;
  const t: IrType = { kind: "object", className: meta.def.name };
  const key = typeKey(t);
  const sym = host.contentSymbol("sc_cbx_", key);
  boxersOf(host).set(meta.pre, `@${sym}`);
  host.journal?.allocated(sym, "classCapsuleExactBoxer", [t]);
  const adapter = host.liveDynRefAdapter(t);
  const rc = vAdapters(host.shapeHost, t);
  const ctor = typedRefConstructor(host.shapeHost, t);
  const mode = ctor.endsWith("_traced") ? 2 : ctor.endsWith("_observed") ? 1 : 0;
  host.declare(`declare ptr @scr_dyn_new_class_ref(ptr, ptr, ptr, ptr, ${host.sizeType}, ptr, ptr, i32)`);
  host.resolveThunkDefs.push(
    // Every box of an instance calls this: seven arguments and a second call at each site would be 70 bytes more.
    `define internal ptr @${sym}(ptr %v) noinline ${FN_ATTRS} { ; box exactly ${meta.def.name}`,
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

/** The module's class numbers: the tests' two readers and the table of boxing functions by preorder number. */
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
  const table = boxersOf(host);
  const size = Math.max(0, ...[...host.classMeta.values()].map((meta) => meta.pre + 1));
  const slots = Array.from({ length: size }, (_, pre) => `ptr ${table.get(pre) ?? "null"}`);
  return [...read("sc_class_ref_exact", 8), ...read("sc_class_ref_brand", 4),
    `@sc_class_boxers = internal constant [${size} x ptr] [${slots.join(", ")}]`, ``];
}

/** A class key's constant: the two numbers, then the key's bytes. */
export const numberedKeyConstant = (sym: string, meta: LlClassMeta, len: number, bytes: string): string =>
  `@${sym} = internal constant { i32, i32, [${len + 1} x i8] } { i32 ${meta.pre + 1}, i32 ${meta.pre + 1}, [${len + 1} x i8] c"${bytes}" }, align 8`;

export function registerClassCapsuleReplays(): void {
  registerContentReplay("classCapsuleBoxer", (host, args) => classCapsuleBoxer(host, args[0] as IrType)!);
  registerContentReplay("classCapsuleOwningBoxer", (host, args) => owningBoxer(host, args[0] as IrType, classCapsuleBoxer(host, args[0] as IrType)!));
  registerContentReplay("classCapsuleExactBoxer", (host, args) => exactBoxer(host, numberedClass(host, args[0] as IrType)!));
}
