/* Focused LLVM expression emission extracted from emitter.ts. */
import { InternalCompilerError } from "../../errors.js";
import { undefinedArmTag } from "../../ir/analysis.js";
import {
  canConvertToDyn,
  canMarshalFuncIntoIsland,
  funcHiddenParamCount,
  dynHoldable,
  type IrExpr,
  type IrType,
  islandCallbackRet,
  islandPromisePayloadTag,
  isRefCounted,
  isUnitType,
  STRING,
  textCodecRecordClass,
  typeKey,
} from "../../ir/ir.js";
import { FN_ATTRS, releaseSym } from "./shapes.js";
import type { LlvmEmitterContext, LlValue } from "./expr-context.js";
import { f64Lit, llvmCommentText } from "./common.js";
import { nativeDyn } from "../../frontend/browser-target.js";

export function emitJsMarshal(
  host: LlvmEmitterContext,
  e: IrExpr & { kind: "jsMarshal" },
): LlValue {
  const B = host.B;
  const v = host.emitExpr(e.value);
  const simple = (sym: string, argTy: string, fallible: boolean): LlValue => {
    host.declare(`declare ptr @${sym}(${argTy === "i1" ? "i1 zeroext" : argTy})`);
    const t = B.tmp();
    B.line(`${t} = call ptr @${sym}(${argTy} ${v.name})`);
    const out = host.own({ name: t, type: e.type });
    if (fallible) host.emitPendingCheck();
    return out;
  };
  const byReference = (): LlValue => {
    const d = B.tmp();
    B.line(`${d} = call ptr @${host.dyn.toDynHelper(e.value.type)}(ptr ${v.name})`);
    host.declare(`declare ptr @scr_jsval_from_program(ptr)`);
    host.declare(`declare void @scr_dyn_release(ptr)`);
    const t = B.tmp();
    B.line(`${t} = call ptr @scr_jsval_from_program(ptr ${d})`);
    B.line(`call void @scr_dyn_release(ptr ${d})`);
    return host.own({ name: t, type: e.type });
  };
  switch (e.value.type.kind) {
    case "f64":
      return simple("scr_jsval_from_f64", "double", false);
    case "bool":
      return simple("scr_jsval_from_bool", "i1", false);
    case "string":
      return simple("scr_jsval_from_str", "ptr", false);
    case "bigint":
      // A bigint crossing IN (the host island carries BigInts: a WebAssembly i64, a BigInt the page keeps).
      return simple("scr_jsval_from_bigint", "ptr", false);
    case "dyn":
      // A CHECKED-DYNAMIC (dyn) value entering the island: deep copy,
      // data kinds only — boxed functions/handles/promises throw the
      // catchable TypeError in the runtime, and a wrapped island value
      // unwraps to the SAME engine value (the identity round trip).
      // Transfer ownership to the island runtime.
      return simple(e.opaque ? "scr_jsval_from_posted" : "scr_jsval_from_dyn", "ptr", true);
    case "bytes":
      // A typed array crossing IN: a COPY (the boundary's copy stance).
      return simple("scr_jsval_from_bytes", "ptr", true);
    case "url":
      // A URL crossing IN: an engine URL instance built from href.
      return simple("scr_jsval_from_url", "ptr", true);
    case "promise": {
      // A STATIC promise crossing IN: a real engine thenable settled
      // when the scriptc promise settles (the async-callback return
      // bridge). from_promise takes ownership of a +1 — retain past
      // the borrowed frame temp. Transfer ownership to the island runtime.
      // A checked-dynamic payload (an any-typed async function's promise crossing to a page method: `f(x).catch(...)`)
      // settles the host's promise with its value as a host value: the host island's HI_PAYLOAD_DYN
      // (scr_host_island.c), which the engine island does not have.
      const tag = islandPromisePayloadTag(e.value.type.inner) ?? (e.value.type.inner.kind === "dyn" && host.hostIsland ? "dyn" : null);
      if (!tag)
        throw new InternalCompilerError(
          "llvm emitter bug: jsMarshal of a promise outside the bridge payload domain",
        );
      const tagN = { void: 0, f64: 1, bool: 2, string: 3, jsval: 4, jsvalArr: 5, dyn: 100 }[tag];
      host.declare(`declare ptr @scr_promise_retain(ptr)`);
      host.declare(`declare ptr @scr_jsval_from_promise(ptr, i32)`);
      const pr = B.tmp();
      B.line(`${pr} = call ptr @scr_promise_retain(ptr ${v.name})`);
      const t = B.tmp();
      B.line(`${t} = call ptr @scr_jsval_from_promise(ptr ${pr}, i32 ${tagN})`);
      const out = host.own({ name: t, type: e.type });
      host.emitPendingCheck();
      return out;
    }
    case "classval": {
      // A class itself crossing IN (an `any` argument of a fenced signature): it has no checked-dynamic view to cross
      // by reference, so it crosses as JSON.stringify gives a function, undefined.
      host.declare(`declare ptr @scr_jsval_undefined()`);
      const t = B.tmp();
      B.line(`${t} = call ptr @scr_jsval_undefined()`);
      return host.own({ name: t, type: e.type });
    }
    case "func": {
      // A closure entering the island as a host function: from_closure
      // retains it; the engine's finalizer releases it at teardown. The
      // per-signature adapter gives the runtime one uniform call shape.
      const fn = e.value.type;
      const hidden = host.hostIsland && funcHiddenParamCount(fn) > 0;
      const adapter = canMarshalFuncIntoIsland(fn) && !hidden
        ? host.islandAdapter(
            fn.params.length,
            fn.ret.kind as "void" | "jsval" | "f64" | "bool" | "string",
          )
        : host.islandTypedAdapter(fn);
      host.declare(`declare ptr @scr_jsval_from_closure(ptr, i32, ptr)`);
      // ISLAND-REST closures encode a NEGATIVE arity (the runtime ABI’s
      // rule): the wrapper hands the trailing slot the engine array of
      // the surplus arguments. A typed rest (`...xs: any[]`) takes the same
      // array and converts it like any array parameter.
      // A hidden last parameter (an untyped rest parameter, `arguments`) is a native list the host's runtime makes:
      // HI_ARITY_SURPLUS or HI_ARITY_ALL, taken off the arity of the declared parameters (scr_host_island.c).
      const declared = fn.rest === true && (!hidden || fn.restAbi !== undefined) ? -fn.params.length : fn.params.length;
      const arity = declared - (!hidden ? 0 : fn.argumentsAll === true ? 8192 : 4096);
      const t = B.tmp();
      B.line(
        `${t} = call ptr @scr_jsval_from_closure(ptr ${v.name}, i32 ${arity}, ptr @${adapter})`,
      );
      return host.own({ name: t, type: e.type });
    }
    case "object":
      // A class instance crossing IN: by reference, as WasmGC hands the page the object itself (`window.x =
      // service`). The island holds its checked-dynamic capsule opaquely and gives the same value back; a JSON copy
      // cannot hold a class graph (its fields may have no checked-dynamic view).
      return byReference();
    default: {
      // A text codec is a record whose methods are the runtime's: on the host island it crosses by reference, as a
      // class instance does (its JSON copy is an empty object).
      if (host.hostIsland && textCodecRecordClass(e.value.type, (id) => host.recordsById.get(id)) !== null) return byReference();
      // A record or array that holds a function the per-field lift could not convert (one answering a record with
      // methods): by reference on the host island. JSON leaves functions out, and the page would find no such member.
      if (host.hostIsland && (e.value.type.kind === "record" || e.value.type.kind === "array") && holdsFunction(e.value.type, host) &&
        canConvertToDyn(e.value.type, (id) => host.recordsById.get(id), (id) => host.unionsById.get(id))) return byReference();
      // A record with page values beside compiled ones (an object that stands in for a class instance, `{ world, canvas }
      // as never`) has no text at all: the checked-dynamic copy, whatever its other fields hold.
      const holdsPageValue = host.hostIsland && e.value.type.kind === "record" && nativeDyn() &&
        host.recordsById.get(e.value.type.shapeId)?.fields.some((f) => f.type.kind === "jsval") === true &&
        dynHoldable(e.value.type, (id) => host.recordsById.get(id), (id) => host.unionsById.get(id));
      // On the host island a record, array or union crosses as its checked-dynamic copy: JSON text would turn NaN and the
      // infinities into null, and the record of a page object must cross as that object (scr_page_record_value). A type
      // whose own records and arrays can hold a cycle keeps the text, whose writer throws on one (the checked-dynamic
      // copy traps). Class instances are held by reference, so a cycle through one ends there.
      if (host.hostIsland && (e.value.type.kind === "record" || e.value.type.kind === "array" || e.value.type.kind === "union") &&
        (!copyCanCycle(e.value.type, host) &&
          canConvertToDyn(e.value.type, (id) => host.recordsById.get(id), (id) => host.unionsById.get(id)) || holdsPageValue)) {
        const d = B.tmp(), t = B.tmp();
        B.line(`${d} = call ptr @${host.dyn.toDynHelper(e.value.type)}(ptr ${v.name})`);
        host.declare(`declare ptr @scr_jsval_from_dyn(ptr)`);
        host.declare(`declare void @scr_dyn_release(ptr)`);
        B.line(`${t} = call ptr @scr_jsval_from_dyn(ptr ${d})`);
        B.line(`call void @scr_dyn_release(ptr ${d})`);
        const out = host.own({ name: t, type: e.type });
        host.emitPendingCheck();
        return out;
      }
      const page = host.hostIsland && e.value.type.kind === "record" ? pageRecordOr(host, v.name) : null;
      // JSON-safe composite: deep copy through the emitted serializer
      // and the engine's JSON parser (documented aliasing divergence).
      const helper = host.walkers.jsonWriteHelper(e.value.type);
      host.declare(`declare void @scr_jb_init(ptr)`);
      host.declare(`declare ptr @scr_jb_finish(ptr)`);
      host.declare(`declare ptr @scr_jsval_from_json(ptr)`);
      const buf = B.slot();
      B.entryAllocas.push(`${buf} = alloca %ScrJsonBuf`);
      B.line(`call void @scr_jb_init(ptr ${buf})`);
      B.line(`call void @${helper}(ptr ${buf}, ${host.llType(e.value.type)} ${v.name})`);
      const js = B.tmp();
      B.line(`${js} = call ptr @scr_jb_finish(ptr ${buf})`);
      const t = B.tmp();
      B.line(`${t} = call ptr @scr_jsval_from_json(ptr ${js})`);
      host.declare(`declare void @scr_str_release(ptr)`);
      B.line(`call void @scr_str_release(ptr ${js})`);
      const out = host.own({ name: page === null ? t : page(t), type: e.type });
      host.emitPendingCheck();
      return out;
    }
  }
}

/** A record's page object (scr_jsval_page_record), or what the caller makes of the record: the block that follows runs
 * only for a record without one, and the answer joins its value with the page object. */
function pageRecordOr(host: LlvmEmitterContext, record: string): (made: string) => string {
  const B = host.B;
  host.declare(`declare ptr @scr_jsval_page_record(ptr)`);
  const slot = B.slot(), page = B.tmp(), found = B.tmp();
  const other = B.newLabel("marshal.other"), done = B.newLabel("marshal.done");
  B.entryAllocas.push(`${slot} = alloca ptr`);
  B.line(`${page} = call ptr @scr_jsval_page_record(ptr ${record})`);
  B.line(`store ptr ${page}, ptr ${slot}`);
  B.line(`${found} = icmp ne ptr ${page}, null`);
  B.condBr(found, done, other);
  B.startBlock(other);
  return (made) => {
    B.line(`store ptr ${made}, ptr ${slot}`);
    B.br(done);
    B.startBlock(done);
    const out = B.tmp();
    B.line(`${out} = load ptr, ptr ${slot}`);
    return out;
  };
}

/** Whether a copy of a value of type `t` (its records, lists and unions, to the class instances they hold) can come back
 * to a record or list it is in the middle of copying. */
function copyCanCycle(t: IrType, host: LlvmEmitterContext, open = new Set<string>(), done = new Set<string>()): boolean {
  if (t.kind !== "record" && t.kind !== "array" && t.kind !== "union" && t.kind !== "map" && t.kind !== "set" && t.kind !== "promise") return false;
  const key = typeKey(t);
  if (open.has(key)) return true;
  if (done.has(key)) return false;
  open.add(key);
  const shape = t.kind === "record" ? host.recordsById.get(t.shapeId) : undefined;
  const parts = t.kind === "record" ? [...(shape?.fields.map((f) => f.type) ?? []), ...(shape?.indexValue ? [shape.indexValue] : [])]
    : t.kind === "union" ? host.unionsById.get(t.unionId)?.arms ?? []
    : t.kind === "map" ? [t.key, t.value] : t.kind === "promise" ? [t.inner] : [t.elem];
  const cycles = parts.some((part) => copyCanCycle(part, host, open, done));
  open.delete(key);
  done.add(key);
  return cycles;
}

/** Whether a record or array type has a function somewhere in its fields or elements. */
function holdsFunction(t: IrType, host: LlvmEmitterContext, seen = new Set<string>()): boolean {
  if (t.kind === "func") return true;
  if (t.kind === "array") return holdsFunction(t.elem, host, seen);
  if (t.kind === "union") {
    if (seen.has(t.unionId)) return false;
    seen.add(t.unionId);
    return (host.unionsById.get(t.unionId)?.arms ?? []).some((arm) => holdsFunction(arm, host, seen));
  }
  if (t.kind !== "record" || seen.has(t.shapeId)) return false;
  seen.add(t.shapeId);
  const shape = host.recordsById.get(t.shapeId);
  return !!shape && [...shape.fields.map((f) => f.type), ...(shape.indexValue ? [shape.indexValue] : [])].some((f) => holdsFunction(f, host, seen));
}

/** How the source spells what a page call or construct names (`Worker`, `ui.Panel`), for its TypeError; null when the
 * callee is no plain name. */
function calleeSpelling(e: IrExpr & { kind: "jsOp" }): string | null {
  if (e.calleeName !== undefined) return e.calleeName;
  const spell = (callee: IrExpr | undefined): string | null => {
    if (callee?.kind !== "jsOp" || callee.name === undefined) return null;
    if (callee.op === "globalGet") return callee.name;
    const of = callee.op === "getProp" ? spell(callee.args[0]) : null;
    return of === null ? null : `${of}.${callee.name}`;
  };
  return spell(e.args[0]);
}

export function emitJsOp(host: LlvmEmitterContext, e: IrExpr & { kind: "jsOp" }): LlValue {
  const B = host.B;
  // A page operation can arm the host's timers or listeners (setTimeout, addEventListener): the program's event loop
  // runs after the top level, as it does for static timers, so the host's work is served (scr_host_island.c).
  host.usesTimers = true;
  const args = e.args.map((a) => host.emitExpr(a));
  const a = (i: number): string => args[i]!.name;
  const nameSym = (): string => host.internLiteral(e.name!);
  const fallible = (call: () => string): LlValue => {
    const t = call();
    const out = host.own({ name: t, type: e.type });
    host.emitPendingCheck();
    return out;
  };
  const argPack = (list: string[]): string => {
    if (list.length === 0) return "null";
    const arr = B.slot();
    B.entryAllocas.push(`${arr} = alloca [${list.length} x ptr]`);
    list.forEach((x, i) => {
      const p = B.tmp();
      B.line(`${p} = getelementptr inbounds [${list.length} x ptr], ptr ${arr}, i64 0, i64 ${i}`);
      B.line(`store ptr ${x}, ptr ${p}`);
    });
    return arr;
  };
  const JSOP: Record<string, number> = {
    add: 0,
    sub: 1,
    mul: 2,
    div: 3,
    mod: 4,
    pow: 5,
    lt: 6,
    le: 7,
    gt: 8,
    ge: 9,
    eq: 10,
    neq: 11,
  };
  switch (e.op) {
    case "add":
    case "sub":
    case "mul":
    case "div":
    case "mod":
    case "pow":
      host.declare(`declare ptr @scr_jsval_binop(i32, ptr, ptr)`);
      return fallible(() => {
        const t = B.tmp();
        B.line(`${t} = call ptr @scr_jsval_binop(i32 ${JSOP[e.op]}, ptr ${a(0)}, ptr ${a(1)})`);
        return t;
      });
    case "lt":
    case "le":
    case "gt":
    case "ge":
    case "eq":
    case "neq": {
      host.declare(`declare i32 @scr_jsval_cmp(i32, ptr, ptr)`);
      const r = B.tmp();
      B.line(`${r} = call i32 @scr_jsval_cmp(i32 ${JSOP[e.op]}, ptr ${a(0)}, ptr ${a(1)})`);
      const t = B.tmp();
      B.line(`${t} = icmp eq i32 ${r}, 1`);
      const out = { name: t, type: e.type };
      host.emitPendingCheck();
      return out;
    }
    case "neg":
    case "plus": {
      const sym = e.op === "neg" ? "scr_jsval_neg" : "scr_jsval_plus";
      host.declare(`declare ptr @${sym}(ptr)`);
      return fallible(() => {
        const t = B.tmp();
        B.line(`${t} = call ptr @${sym}(ptr ${a(0)})`);
        return t;
      });
    }
    case "truthy":
    case "not": {
      host.declare(`declare i32 @scr_jsval_truthy(ptr)`);
      const r = B.tmp();
      B.line(`${r} = call i32 @scr_jsval_truthy(ptr ${a(0)})`);
      const t = B.tmp();
      B.line(`${t} = icmp ${e.op === "truthy" ? "ne" : "eq"} i32 ${r}, 0`);
      return { name: t, type: e.type };
    }
    case "typeof": {
      host.declare(`declare ptr @scr_jsval_typeof(ptr)`);
      const t = B.tmp();
      B.line(`${t} = call ptr @scr_jsval_typeof(ptr ${a(0)})`);
      return host.own({ name: t, type: e.type });
    }
    case "toStr":
      host.declare(`declare ptr @scr_jsval_to_str(ptr)`);
      return fallible(() => {
        const t = B.tmp();
        B.line(`${t} = call ptr @scr_jsval_to_str(ptr ${a(0)})`);
        return t;
      });
    case "getProp":
      host.declare(`declare ptr @scr_jsval_get_prop(ptr, ptr)`);
      return fallible(() => {
        const t = B.tmp();
        B.line(`${t} = call ptr @scr_jsval_get_prop(ptr ${a(0)}, ptr ${nameSym()})`);
        return t;
      });
    case "globalGet":
      host.declare(`declare ptr @scr_jsval_global_get(ptr)`);
      return fallible(() => {
        const t = B.tmp();
        B.line(`${t} = call ptr @scr_jsval_global_get(ptr ${nameSym()})`);
        return t;
      });
    case "setProp": {
      host.declare(`declare i32 @scr_jsval_set_prop(ptr, ptr, ptr)`);
      B.line(
        `${B.tmp()} = call i32 @scr_jsval_set_prop(ptr ${a(0)}, ptr ${nameSym()}, ptr ${a(1)})`,
      );
      host.emitPendingCheck();
      return { name: "", type: e.type };
    }
    case "getIdx":
      host.declare(`declare ptr @scr_jsval_get_idx(ptr, ptr)`);
      return fallible(() => {
        const t = B.tmp();
        B.line(`${t} = call ptr @scr_jsval_get_idx(ptr ${a(0)}, ptr ${a(1)})`);
        return t;
      });
    case "iterNew":
      host.declare(`declare ptr @scr_jsval_iter_new(ptr)`);
      return fallible(() => {
        const t = B.tmp();
        B.line(`${t} = call ptr @scr_jsval_iter_new(ptr ${a(0)})`);
        return t;
      });
    case "setIdx": {
      host.declare(`declare i32 @scr_jsval_set_idx(ptr, ptr, ptr)`);
      B.line(`${B.tmp()} = call i32 @scr_jsval_set_idx(ptr ${a(0)}, ptr ${a(1)}, ptr ${a(2)})`);
      host.emitPendingCheck();
      return { name: "", type: e.type };
    }
    case "callMethod": {
      const pack = argPack(args.slice(1).map((x) => x.name));
      host.declare(`declare ptr @scr_jsval_call_method(ptr, ptr, i32, ptr)`);
      return fallible(() => {
        const t = B.tmp();
        B.line(
          `${t} = call ptr @scr_jsval_call_method(ptr ${a(0)}, ptr ${nameSym()}, i32 ${args.length - 1}, ptr ${pack})`,
        );
        return t;
      });
    }
    case "optCallMethod": {
      const pack = argPack(args.slice(1).map((x) => x.name));
      host.declare(`declare ptr @scr_jsval_opt_call_method(ptr, ptr, i32, ptr)`);
      return fallible(() => {
        const t = B.tmp();
        B.line(
          `${t} = call ptr @scr_jsval_opt_call_method(ptr ${a(0)}, ptr ${nameSym()}, i32 ${args.length - 1}, ptr ${pack})`,
        );
        return t;
      });
    }
    case "callFn": {
      const pack = argPack(args.slice(1).map((x) => x.name));
      const what = calleeSpelling(e);
      host.declare(what === null ? `declare ptr @scr_jsval_call(ptr, i32, ptr)` : `declare ptr @scr_jsval_call_named(ptr, i32, ptr, ptr)`);
      return fallible(() => {
        const t = B.tmp();
        B.line(what === null ? `${t} = call ptr @scr_jsval_call(ptr ${a(0)}, i32 ${args.length - 1}, ptr ${pack})`
          : `${t} = call ptr @scr_jsval_call_named(ptr ${a(0)}, i32 ${args.length - 1}, ptr ${pack}, ptr ${host.internLiteral(what)})`);
        return t;
      });
    }
    case "callFnThis": {
      const pack = argPack(args.slice(2).map((x) => x.name));
      host.declare(`declare ptr @scr_jsval_call_this(ptr, ptr, i32, ptr)`);
      return fallible(() => {
        const t = B.tmp();
        B.line(
          `${t} = call ptr @scr_jsval_call_this(ptr ${a(0)}, ptr ${a(1)}, i32 ${args.length - 2}, ptr ${pack})`,
        );
        return t;
      });
    }
    case "callSpread": {
      // Spread application (`f(...pre, ...s)`): the prelude helper's
      // real spread syntax — iterator protocols are the engine's own,
      // the guards front-run V8's spread-call TypeError texts (the name
      // literal is the spread expression's spelling).
      host.declare(`declare ptr @scr_jsval_call_spread(ptr, ptr, ptr, ptr)`);
      return fallible(() => {
        const t = B.tmp();
        B.line(
          `${t} = call ptr @scr_jsval_call_spread(ptr ${a(0)}, ptr ${a(1)}, ptr ${a(2)}, ptr ${nameSym()})`,
        );
        return t;
      });
    }
    case "construct": {
      const pack = argPack(args.slice(1).map((x) => x.name));
      const what = calleeSpelling(e);
      host.declare(what === null ? `declare ptr @scr_jsval_construct(ptr, i32, ptr)` : `declare ptr @scr_jsval_construct_named(ptr, i32, ptr, ptr)`);
      return fallible(() => {
        const t = B.tmp();
        B.line(what === null ? `${t} = call ptr @scr_jsval_construct(ptr ${a(0)}, i32 ${args.length - 1}, ptr ${pack})`
          : `${t} = call ptr @scr_jsval_construct_named(ptr ${a(0)}, i32 ${args.length - 1}, ptr ${pack}, ptr ${host.internLiteral(what)})`);
        return t;
      });
    }
    case "objLit": {
      const pack = argPack(args.map((x) => x.name));
      host.declare(`declare ptr @scr_jsval_obj_lit(i32, ptr)`);
      const t = B.tmp();
      B.line(`${t} = call ptr @scr_jsval_obj_lit(i32 ${args.length / 2}, ptr ${pack})`);
      return host.own({ name: t, type: e.type });
    }
    case "tplStrings": {
      const pack = argPack(args.map((x) => x.name));
      host.declare(`declare ptr @scr_jsval_tpl_strings(i32, ptr)`);
      const t = B.tmp();
      B.line(`${t} = call ptr @scr_jsval_tpl_strings(i32 ${args.length / 2}, ptr ${pack})`);
      return host.own({ name: t, type: e.type });
    }
    case "objSpread": {
      host.declare(`declare ptr @scr_jsval_obj_spread(ptr, ptr)`);
      return fallible(() => {
        const t = B.tmp();
        B.line(`${t} = call ptr @scr_jsval_obj_spread(ptr ${a(0)}, ptr ${a(1)})`);
        return t;
      });
    }
    case "defineGetter": {
      // Getter completion for an island literal (the runtime ABI’s
      // scr_jsval_define_getter shape): defines key a(1) on obj a(0)
      // as an engine getter invoking a(2); answers the object (+1).
      host.declare(`declare ptr @scr_jsval_define_getter(ptr, ptr, ptr)`);
      const t = B.tmp();
      B.line(`${t} = call ptr @scr_jsval_define_getter(ptr ${a(0)}, ptr ${a(1)}, ptr ${a(2)})`);
      return host.own({ name: t, type: e.type });
    }
    case "arrLit": {
      const pack = argPack(args.map((x) => x.name));
      host.declare(`declare ptr @scr_jsval_arr_lit(i32, ptr)`);
      const t = B.tmp();
      B.line(`${t} = call ptr @scr_jsval_arr_lit(i32 ${args.length}, ptr ${pack})`);
      return host.own({ name: t, type: e.type });
    }
    case "instanceOf": {
      // JS_IsInstanceOf through the engine: 1 true, 0 false, -1 threw
      // (Symbol.hasInstance can raise) — the fallible pattern, result
      // narrowed to bool by comparing against 1.
      host.declare(`declare i32 @scr_jsval_instance_of(ptr, ptr)`);
      return fallible(() => {
        const r = B.tmp();
        B.line(`${r} = call i32 @scr_jsval_instance_of(ptr ${a(0)}, ptr ${a(1)})`);
        const t = B.tmp();
        B.line(`${t} = icmp eq i32 ${r}, 1`);
        return t;
      });
    }
    case "undefLit": {
      host.declare(`declare ptr @scr_jsval_undefined()`);
      const t = B.tmp();
      B.line(`${t} = call ptr @scr_jsval_undefined()`);
      return host.own({ name: t, type: e.type });
    }
    case "nullLit": {
      host.declare(`declare ptr @scr_jsval_null()`);
      const t = B.tmp();
      B.line(`${t} = call ptr @scr_jsval_null()`);
      return host.own({ name: t, type: e.type });
    }
    case "callMethodSpread": {
      // `o.m(...pre, ...s)` on an island or host receiver: callSpread's guards and iteration with `o` as the
      // method's receiver; the last operand spells the spread expression for the nullish TypeError.
      host.declare(`declare ptr @scr_jsval_call_method_spread(ptr, ptr, ptr, ptr, ptr)`);
      const spreadSym = host.internLiteral(e.spreadName ?? "");
      return fallible(() => {
        const t = B.tmp();
        B.line(
          `${t} = call ptr @scr_jsval_call_method_spread(ptr ${a(0)}, ptr ${nameSym()}, ptr ${a(1)}, ptr ${a(2)}, ptr ${spreadSym})`,
        );
        return t;
      });
    }
    default:
      throw new InternalCompilerError(`llvm emitter bug: jsOp ${e.op satisfies never}`);
  }
}

export function emitJsExit(host: LlvmEmitterContext, e: IrExpr & { kind: "jsExit" }): LlValue {
  const B = host.B;
  const v = host.emitExpr(e.value);
  switch (e.type.kind) {
    case "f64":
    case "bool": {
      const isF64 = e.type.kind === "f64";
      const sym = isF64 ? "scr_jsval_exit_f64" : "scr_jsval_exit_bool";
      host.declare(`declare i32 @${sym}(ptr, ptr)`);
      const slot = B.slot();
      B.entryAllocas.push(`${slot} = alloca ${isF64 ? "double" : "i8"}`);
      B.line(`store ${isF64 ? `double ${f64Lit(0)}` : "i8 0"}, ptr ${slot}`);
      B.line(`${B.tmp()} = call i32 @${sym}(ptr ${v.name}, ptr ${slot})`);
      host.emitPendingCheck();
      const t = B.tmp();
      if (isF64) {
        B.line(`${t} = load double, ptr ${slot}`);
        return { name: t, type: e.type };
      }
      B.line(`${t} = load i8, ptr ${slot}`);
      const b = B.tmp();
      B.line(`${b} = trunc i8 ${t} to i1`);
      return { name: b, type: e.type };
    }
    case "string": {
      host.declare(`declare ptr @scr_jsval_exit_str(ptr)`);
      const t = B.tmp();
      B.line(`${t} = call ptr @scr_jsval_exit_str(ptr ${v.name})`);
      const out = host.own({ name: t, type: e.type });
      host.emitPendingCheck();
      return out;
    }
    case "bigint": {
      // A BigInt exit (a WebAssembly i64 result): kind-checked, +1.
      host.declare(`declare ptr @scr_jsval_exit_bigint(ptr)`);
      const t = B.tmp();
      B.line(`${t} = call ptr @scr_jsval_exit_bigint(ptr ${v.name})`);
      const out = host.own({ name: t, type: e.type });
      host.emitPendingCheck();
      return out;
    }
    case "bytes": {
      // Uint8Array exit: kind-checked, copied out (+1).
      host.declare(`declare ptr @scr_jsval_exit_bytes(ptr)`);
      const t = B.tmp();
      B.line(`${t} = call ptr @scr_jsval_exit_bytes(ptr ${v.name})`);
      const out = host.own({ name: t, type: e.type });
      host.emitPendingCheck();
      return out;
    }
    default: {
      // `any[]`-declared slot: Array.isArray-gated, elements BY
      // REFERENCE (identity crosses; the spine is a snapshot copy).
      // JSON-safe element types keep the round trip below.
      if (e.type.kind === "array" && e.type.elem.kind === "jsval") {
        host.declare(`declare ptr @scr_jsval_exit_jsval_arr(ptr)`);
        const t = B.tmp();
        B.line(`${t} = call ptr @scr_jsval_exit_jsval_arr(ptr ${v.name})`);
        const out = host.own({ name: t, type: e.type });
        host.emitPendingCheck();
        return out;
      }
      // An undefined-armed union target: the engine's undefined takes
      // the undefined arm FIRST (JSON cannot spell it); then null and
      // data ride the round trip into the union's dynCheck like any
      // composite.
      // A record, array or union target reads the host value itself (its declared fields by property get, an
      // array through its own iteration): a DOM element's or DOMRect's size members are accessors, which JSON
      // drops. The checked copy keeps the boundary's aliasing stance. A promise target reads it too: a host promise
      // is a dyn promise there (its payload checked when it settles), where JSON would make it `{}`. Other targets
      // keep the JSON round trip.
      // A function target (`cond ? Date.now : performance.now.bind(performance)`) calls the host function.
      // A class instance the page holds comes back as itself.
      const readsIsland = e.type.kind === "object" || e.type.kind === "array" || e.type.kind === "union" || e.type.kind === "promise" || e.type.kind === "func" ||
        (e.type.kind === "record" && !host.recordsById.get(e.type.shapeId)?.tuple && !host.recordsById.get(e.type.shapeId)?.indexValue);
      const roundTrip = (): string => {
        if (readsIsland) {
          host.declare(`declare ptr @scr_dyn_from_jsval(ptr)`);
          const dom = B.tmp();
          B.line(`${dom} = call ptr @scr_dyn_from_jsval(ptr ${v.name})`);
          host.own({ name: dom, type: { kind: "dyn" } });
          const helper = host.dyn.dynCheckHelper(e.type);
          const t = B.tmp();
          B.line(`${t} = call ${host.llType(e.type)} @${helper}(ptr ${dom}, ptr null)`);
          return t;
        }
        host.declare(`declare ptr @scr_jsval_to_json(ptr)`);
        host.declare(`declare ptr @scr_json_parse(ptr)`);
        const js = B.tmp();
        B.line(`${js} = call ptr @scr_jsval_to_json(ptr ${v.name})`);
        host.own({ name: js, type: STRING });
        host.emitPendingCheck();
        const dom = B.tmp();
        B.line(`${dom} = call ptr @scr_json_parse(ptr ${js})`);
        host.own({ name: dom, type: { kind: "dyn" } });
        host.emitPendingCheck();
        const helper = host.dyn.dynCheckHelper(e.type);
        const t = B.tmp();
        B.line(`${t} = call ${host.llType(e.type)} @${helper}(ptr ${dom}, ptr null)`);
        return t;
      };
      const undefTag = e.type.kind === "union" ? undefinedArmTag(e.type, host.unionsById) : -1;
      if (e.type.kind === "union" && undefTag >= 0) {
        host.declare(`declare zeroext i1 @scr_jsval_is_undefined(ptr)`);
        const isU = B.tmp();
        B.line(`${isU} = call zeroext i1 @scr_jsval_is_undefined(ptr ${v.name})`);
        const slot = B.slot();
        B.entryAllocas.push(`${slot} = alloca ptr`);
        const lu = B.newLabel("jx.u");
        const ld = B.newLabel("jx.d");
        const lj = B.newLabel("jx.j");
        B.condBr(isU, lu, ld);
        B.startBlock(lu);
        B.line(`store ptr ${host.unitInstanceRef(e.type.unionId, undefTag)}, ptr ${slot}`);
        B.br(lj);
        B.startBlock(ld);
        host.frames.push([]);
        const unionDef = host.unionsById.get(e.type.unionId);
        const dataArms = unionDef
          ? unionDef.arms.flatMap((a, i) => (isUnitType(a) ? [] : [{ a, i }]))
          : [];
        const jsvalArr =
          dataArms.length === 1 &&
          dataArms[0]!.a.kind === "array" &&
          dataArms[0]!.a.elem.kind === "jsval"
            ? dataArms[0]!
            : null;
        let t: string;
        if (jsvalArr) {
          // The `any[] | undefined` defaulted-parameter spelling: the
          // engine array exits BY REFERENCE into the data arm.
          host.declare(`declare ptr @scr_jsval_exit_jsval_arr(ptr)`);
          const arr = B.tmp();
          B.line(`${arr} = call ptr @scr_jsval_exit_jsval_arr(ptr ${v.name})`);
          host.emitPendingCheck();
          t = host.unionNewOwned(e.type.unionId, jsvalArr.i, { name: arr, type: jsvalArr.a });
          B.line(`store ptr ${t}, ptr ${slot}`);
        } else {
          t = roundTrip();
          host.own({ name: t, type: e.type });
          host.emitPendingCheck();
          host.toFrame({ name: t, type: e.type });
          B.line(`store ptr ${t}, ptr ${slot}`);
        }
        host.releaseTemps(host.frames.pop()!);
        B.br(lj);
        B.startBlock(lj);
        const out = B.tmp();
        B.line(`${out} = load ptr, ptr ${slot}`);
        return host.own({ name: out, type: e.type });
      }
      const t = roundTrip();
      const out = host.own({ name: t, type: e.type });
      host.emitPendingCheck();
      return out;
    }
  }
}

export function islandAdapter(
  host: LlvmEmitterContext,
  arity: number,
  retKind: "void" | "jsval" | "f64" | "bool" | "string",
): string {
  const tag = { void: "v", jsval: "j", f64: "f", bool: "b", string: "s" }[retKind];
  const key = `ia:${arity}:${tag}`;
  let sym = host.resolveThunks.get(key);
  if (sym) return sym;
  sym = `sc_ia_${arity}${tag}`;
  host.resolveThunks.set(key, sym);
  host.declare(`declare ptr @scr_jsval_retain_v(ptr)`);
  const d: string[] = [
    `define internal ptr @${sym}(ptr %c, ptr %argv) ${FN_ATTRS} { ; island host-call adapter (${llvmCommentText(arity)} arg${llvmCommentText(arity === 1 ? "" : "s")}, ${llvmCommentText(retKind)})`,
    `entry:`,
  ];
  const passed: string[] = ["ptr %c"];
  for (let i = 0; i < arity; i++) {
    d.push(
      `  %ap${i} = getelementptr inbounds ptr, ptr %argv, i64 ${i}`,
      `  %av${i} = load ptr, ptr %ap${i}`,
      `  %ar${i} = call ptr @scr_jsval_retain_v(ptr %av${i})`,
    );
    passed.push(`ptr %ar${i}`);
  }
  d.push(
    `  %fnp = getelementptr inbounds %ScrClosure, ptr %c, i64 0, i32 1`,
    `  %fn = load ptr, ptr %fnp`,
  );
  switch (retKind) {
    case "void":
      d.push(`  call void %fn(${passed.join(", ")})`, `  ret ptr null`);
      break;
    case "jsval":
      d.push(`  %r = call ptr %fn(${passed.join(", ")})`, `  ret ptr %r`);
      break;
    case "f64":
      host.declare(`declare ptr @scr_jsval_from_f64(double)`);
      d.push(
        `  %r = call double %fn(${passed.join(", ")})`,
        `  %j = call ptr @scr_jsval_from_f64(double %r)`,
        `  ret ptr %j`,
      );
      break;
    case "bool":
      host.declare(`declare ptr @scr_jsval_from_bool(i1 zeroext)`);
      d.push(
        `  %r = call i1 %fn(${passed.join(", ")})`,
        `  %j = call ptr @scr_jsval_from_bool(i1 %r)`,
        `  ret ptr %j`,
      );
      break;
    case "string":
      // The closure's +1 string marshals in, then releases. NULL is the
      // throw-path dummy — the wrapper reverse-bridges the pending
      // exception.
      host.declare(`declare ptr @scr_jsval_from_str(ptr)`);
      host.declare(`declare void @scr_str_release(ptr)`);
      d.push(
        `  %r = call ptr %fn(${passed.join(", ")})`,
        `  %isnull = icmp eq ptr %r, null`,
        `  br i1 %isnull, label %bad, label %ok`,
        `bad:`,
        `  ret ptr null`,
        `ok:`,
        `  %j = call ptr @scr_jsval_from_str(ptr %r)`,
        `  call void @scr_str_release(ptr %r)`,
        `  ret ptr %j`,
      );
      break;
  }
  d.push(`}`, ``);
  host.resolveThunkDefs.push(...d);
  return sym;
}

export function islandTypedAdapter(
  host: LlvmEmitterContext,
  fn: IrType & { kind: "func" },
): string {
  // A return the island ABI has no tag for (a record holding functions, a union with a promise arm, a promise of a
  // record or of a checked-dynamic value) crosses through the checked-dynamic tree: the static→dyn converter, then
  // scr_jsval_from_dyn (functions as callable entries, promises as island promises).
  const ret: { async: boolean; tag: "void" | "jsval" | "f64" | "bool" | "string" | "json" | "dyn" | "viaDyn" } =
    islandCallbackRet(fn.ret, (id) => host.recordsById.get(id), (id) => host.unionsById.get(id))
    ?? { async: fn.ret.kind === "promise", tag: "viaDyn" };
  // The return's type is part of the key: json and viaDyn emit a per-type conversion.
  const hidden = host.hostIsland && funcHiddenParamCount(fn) > 0;
  const key = `ita:${fn.params.map((p) => typeKey(p)).join(",")}${hidden ? ",+list" : ""}=>${ret.async ? "P:" : ""}${ret.tag}:${typeKey(fn.ret)}`;
  let sym = host.resolveThunks.get(key);
  if (sym) return sym;
  sym = `sc_ita_${host.resolveThunks.size}`;
  host.resolveThunks.set(key, sym);
  const d: string[] = [
    `define internal ptr @${sym}(ptr %c, ptr %argv) ${FN_ATTRS} { ; typed island host-call adapter: ${llvmCommentText(key)}`,
    `entry:`,
  ];
  // One slot per param: scalars hold the converted value; refs start
  // NULL so the convfail path can release NULL-tolerantly. Unit-arm
  // instances are immortal — their release is a no-op.
  const slotTy: string[] = [];
  fn.params.forEach((p, i) => {
    const ty = host.llType(p);
    const st = ty === "double" ? "double" : ty === "i1" ? "i8" : "ptr";
    slotTy.push(st);
    d.push(`  %sl${i} = alloca ${st}`);
    d.push(
      `  store ${st} ${st === "double" ? f64Lit(0) : st === "i8" ? "0" : "null"}, ptr %sl${i}`,
    );
  });
  let canFail = false;
  const cleanup: string[] = [];
  fn.params.forEach((p, i) => {
    if (isRefCounted(p)) {
      cleanup.push(
        `  %cf${i} = load ptr, ptr %sl${i}`,
        `  call void ${releaseSym(host.shapeHost, p)}(ptr %cf${i})`,
      );
    }
  });
  // The hidden parameter's list, made by the caller and moved into the callee like the converted slots.
  if (hidden) {
    host.declare(`declare void @scr_dyn_release(ptr)`);
    d.push(`  %listp = getelementptr inbounds ptr, ptr %argv, i64 ${fn.params.length}`, `  %list = load ptr, ptr %listp`);
    cleanup.push(`  call void @scr_dyn_release(ptr %list)`);
  }
  let blk = 0;
  const failCheckPtr = (val: string): void => {
    // NULL result → convfail.
    canFail = true;
    const b = blk++;
    d.push(
      `  %cn${b} = icmp eq ptr ${val}, null`,
      `  br i1 %cn${b}, label %convfail, label %cont${b}`,
      `cont${b}:`,
    );
  };
  fn.params.forEach((p, i) => {
    d.push(
      `  %ap${i} = getelementptr inbounds ptr, ptr %argv, i64 ${i}`,
      `  %av${i} = load ptr, ptr %ap${i}`,
    );
    switch (p.kind) {
      case "dyn":
        host.declare(`declare ptr @scr_dyn_from_jsval(ptr)`);
        d.push(
          `  %dr${i} = call ptr @scr_dyn_from_jsval(ptr %av${i})`,
          `  store ptr %dr${i}, ptr %sl${i}`,
        );
        break;
      case "jsval":
        host.declare(`declare ptr @scr_jsval_retain_v(ptr)`);
        d.push(
          `  %jr${i} = call ptr @scr_jsval_retain_v(ptr %av${i})`,
          `  store ptr %jr${i}, ptr %sl${i}`,
        );
        break;
      case "f64": {
        canFail = true;
        host.declare(`declare i32 @scr_jsval_exit_f64(ptr, ptr)`);
        const b = blk++;
        d.push(
          `  %fx${i} = call i32 @scr_jsval_exit_f64(ptr %av${i}, ptr %sl${i})`,
          `  %fk${i} = icmp eq i32 %fx${i}, 0`,
          `  br i1 %fk${i}, label %convfail, label %cont${b}`,
          `cont${b}:`,
        );
        break;
      }
      case "bool": {
        canFail = true;
        host.declare(`declare i32 @scr_jsval_exit_bool(ptr, ptr)`);
        const b = blk++;
        d.push(
          `  %bx${i} = call i32 @scr_jsval_exit_bool(ptr %av${i}, ptr %sl${i})`,
          `  %bk${i} = icmp eq i32 %bx${i}, 0`,
          `  br i1 %bk${i}, label %convfail, label %cont${b}`,
          `cont${b}:`,
        );
        break;
      }
      case "string": {
        host.declare(`declare ptr @scr_jsval_exit_str(ptr)`);
        d.push(`  %sx${i} = call ptr @scr_jsval_exit_str(ptr %av${i})`);
        failCheckPtr(`%sx${i}`);
        d.push(`  store ptr %sx${i}, ptr %sl${i}`);
        break;
      }
      case "bigint": {
        host.declare(`declare ptr @scr_jsval_exit_bigint(ptr)`);
        d.push(`  %gx${i} = call ptr @scr_jsval_exit_bigint(ptr %av${i})`);
        failCheckPtr(`%gx${i}`);
        d.push(`  store ptr %gx${i}, ptr %sl${i}`);
        break;
      }
      default: {
        if (p.kind === "array" && p.elem.kind === "jsval") {
          // An `any[]` parameter (a typed rest's surplus included): elements by reference, the spine a snapshot.
          host.declare(`declare ptr @scr_jsval_exit_jsval_arr(ptr)`);
          d.push(`  %ja${i} = call ptr @scr_jsval_exit_jsval_arr(ptr %av${i})`);
          failCheckPtr(`%ja${i}`);
          d.push(`  store ptr %ja${i}, ptr %sl${i}`);
          break;
        }
        // Composite (record/array/union): the jsExit pipeline — engine
        // JSON.stringify, json.parse, the interned dynCheck builder.
        canFail = true;
        host.declare(`declare ptr @scr_jsval_to_json(ptr)`);
        host.declare(`declare ptr @scr_json_parse(ptr)`);
        host.declare(`declare void @scr_str_release(ptr)`);
        host.declare(`declare void @scr_dyn_release(ptr)`);
        const utag = p.kind === "union" ? undefinedArmTag(p, host.unionsById) : -1;
        const b = blk++;
        if (p.kind === "union" && utag >= 0) {
          host.declare(`declare zeroext i1 @scr_jsval_is_undefined(ptr)`);
          d.push(
            `  %iu${i} = call zeroext i1 @scr_jsval_is_undefined(ptr %av${i})`,
            `  br i1 %iu${i}, label %undef${b}, label %conv${b}`,
            `undef${b}:`,
            `  store ptr ${host.unitInstanceRef(p.unionId, utag)}, ptr %sl${i} ; absent/undefined argument -> the undefined arm`,
            `  br label %cont${b}`,
            `conv${b}:`,
          );
        }
        d.push(`  %tj${i} = call ptr @scr_jsval_to_json(ptr %av${i})`);
        const b2 = blk++;
        d.push(
          `  %tjn${i} = icmp eq ptr %tj${i}, null`,
          `  br i1 %tjn${i}, label %convfail, label %cont${b2}`,
          `cont${b2}:`,
          `  %dp${i} = call ptr @scr_json_parse(ptr %tj${i})`,
          `  call void @scr_str_release(ptr %tj${i})`,
        );
        const b3 = blk++;
        d.push(
          `  %dpn${i} = icmp eq ptr %dp${i}, null`,
          `  br i1 %dpn${i}, label %convfail, label %cont${b3}`,
          `cont${b3}:`,
          `  %cv${i} = call ${host.llType(p)} @${host.dyn.dynCheckHelper(p)}(ptr %dp${i}, ptr null)`,
          `  call void @scr_dyn_release(ptr %dp${i})`,
          ...host.pendingTestLines(`%pe${i}`),
        );
        const b4 = blk++;
        d.push(
          `  br i1 %pe${i}, label %convfail, label %cont${b4}`,
          `cont${b4}:`,
          `  store ${host.llType(p)} %cv${i}, ptr %sl${i}`,
        );
        if (p.kind === "union" && utag >= 0) d.push(`  br label %cont${b}`, `cont${b}:`);
      }
    }
  });
  // The call over the converted slots (each moves into the callee).
  const passed = ["ptr %c"];
  fn.params.forEach((p, i) => {
    const ty = host.llType(p);
    if (ty === "i1") {
      d.push(`  %ld${i} = load i8, ptr %sl${i}`, `  %lb${i} = trunc i8 %ld${i} to i1`);
      passed.push(`i1 %lb${i}`);
    } else {
      d.push(`  %ld${i} = load ${ty}, ptr %sl${i}`);
      passed.push(`${ty} %ld${i}`);
    }
  });
  if (hidden) passed.push(`ptr %list`);
  d.push(
    `  %fnp = getelementptr inbounds %ScrClosure, ptr %c, i64 0, i32 1`,
    `  %fn = load ptr, ptr %fnp`,
  );
  if (ret.async && ret.tag === "viaDyn") {
    // The closure returns a +1 ScrPromise of a type without a payload tag: from_promise_conv takes it, and the
    // emitted converter turns the settled payload (+1) into the island value.
    const inner = fn.ret.kind === "promise" ? fn.ret.inner : fn.ret;
    host.declare(`declare ptr @scr_jsval_from_promise_conv(ptr, ptr)`);
    d.push(
      `  %pr = call ptr %fn(${passed.join(", ")})`,
      `  %prn = icmp eq ptr %pr, null`,
      `  br i1 %prn, label %pnull, label %pok`,
      `pnull:`,
      `  ret ptr null`,
      `pok:`,
      `  %pj = call ptr @scr_jsval_from_promise_conv(ptr %pr, ptr @${islandPayloadConverter(host, inner)})`,
      `  ret ptr %pj`,
    );
  } else if (ret.async) {
    // The closure returns a +1 ScrPromise; from_promise takes ownership.
    const tagN = { void: 0, f64: 1, bool: 2, string: 3, jsval: 4, json: 0, dyn: 0, viaDyn: 0 }[ret.tag];
    host.declare(`declare ptr @scr_jsval_from_promise(ptr, i32)`);
    d.push(
      `  %pr = call ptr %fn(${passed.join(", ")})`,
      `  %prn = icmp eq ptr %pr, null`,
      `  br i1 %prn, label %pnull, label %pok`,
      `pnull:`,
      `  ret ptr null`,
      `pok:`,
      `  %pj = call ptr @scr_jsval_from_promise(ptr %pr, i32 ${tagN})`,
      `  ret ptr %pj`,
    );
  } else {
    switch (ret.tag) {
      case "void":
        d.push(`  call void %fn(${passed.join(", ")})`, `  ret ptr null`);
        break;
      case "jsval":
        d.push(`  %r = call ptr %fn(${passed.join(", ")})`, `  ret ptr %r`);
        break;
      case "f64":
        host.declare(`declare ptr @scr_jsval_from_f64(double)`);
        d.push(
          `  %r = call double %fn(${passed.join(", ")})`,
          `  %j = call ptr @scr_jsval_from_f64(double %r)`,
          `  ret ptr %j`,
        );
        break;
      case "bool":
        host.declare(`declare ptr @scr_jsval_from_bool(i1 zeroext)`);
        d.push(
          `  %r = call i1 %fn(${passed.join(", ")})`,
          `  %j = call ptr @scr_jsval_from_bool(i1 %r)`,
          `  ret ptr %j`,
        );
        break;
      case "string":
        host.declare(`declare ptr @scr_jsval_from_str(ptr)`);
        host.declare(`declare void @scr_str_release(ptr)`);
        d.push(
          `  %r = call ptr %fn(${passed.join(", ")})`,
          `  %rn = icmp eq ptr %r, null`,
          `  br i1 %rn, label %snull, label %sok`,
          `snull:`,
          `  ret ptr null`,
          `sok:`,
          `  %j = call ptr @scr_jsval_from_str(ptr %r)`,
          `  call void @scr_str_release(ptr %r)`,
          `  ret ptr %j`,
        );
        break;
      case "dyn":
        // A checked-dynamic (+1 dyn) result: deep copy into the engine
        // (the jsMarshal dyn rule); NULL is the throw-path dummy.
        host.declare(`declare ptr @scr_jsval_from_dyn(ptr)`);
        host.declare(`declare void @scr_dyn_release(ptr)`);
        d.push(
          `  %r = call ptr %fn(${passed.join(", ")})`,
          `  %rn = icmp eq ptr %r, null`,
          `  br i1 %rn, label %dnull, label %dok`,
          `dnull:`,
          `  ret ptr null`,
          `dok:`,
          `  %j = call ptr @scr_jsval_from_dyn(ptr %r)`,
          `  call void @scr_dyn_release(ptr %r)`,
          `  ret ptr %j`,
        );
        break;
      case "viaDyn": {
        // A record holding functions, a union with a promise arm: through the checked-dynamic tree.
        const rty = host.llType(fn.ret);
        host.declare(`declare ptr @scr_jsval_from_dyn(ptr)`);
        host.declare(`declare void @scr_dyn_release(ptr)`);
        d.push(
          `  %rv = call ${rty} %fn(${passed.join(", ")})`,
          `  %rpend = call zeroext i1 @scr_exc_pending()`,
          `  br i1 %rpend, label %vfail, label %vok`,
          `vfail:`,
          ...(isRefCounted(fn.ret) ? [`  call void ${releaseSym(host.shapeHost, fn.ret)}(${rty} %rv)`] : []),
          `  ret ptr null`,
          `vok:`,
          `  %rd = call ptr @${host.dyn.toDynHelper(fn.ret)}(${rty} %rv)`,
          ...(isRefCounted(fn.ret) ? [`  call void ${releaseSym(host.shapeHost, fn.ret)}(${rty} %rv)`] : []),
          `  %j = call ptr @scr_jsval_from_dyn(ptr %rd)`,
          `  call void @scr_dyn_release(ptr %rd)`,
          `  ret ptr %j`,
        );
        break;
      }
      case "json": {
        // A JSON-safe composite return: the jsMarshal path — the type-
        // directed serializer, then the engine's JSON parser (deep
        // copy). NULL result is the throw-path dummy.
        const helper = host.walkers.jsonWriteHelper(fn.ret);
        host.declare(`declare void @scr_jb_init(ptr)`);
        host.declare(`declare ptr @scr_jb_finish(ptr)`);
        host.declare(`declare ptr @scr_jsval_from_json(ptr)`);
        host.declare(`declare void @scr_str_release(ptr)`);
        d.push(
          `  %jbuf = alloca %ScrJsonBuf`,
          `  %rv = call ${host.llType(fn.ret)} %fn(${passed.join(", ")})`,
          ...host.pendingTestLines("%rpend"),
          `  br i1 %rpend, label %jfail, label %jok`,
          `jfail:`,
          ...(isRefCounted(fn.ret)
            ? [`  call void ${releaseSym(host.shapeHost, fn.ret)}(${host.llType(fn.ret)} %rv)`]
            : []),
          `  ret ptr null`,
          `jok:`,
          `  call void @scr_jb_init(ptr %jbuf)`,
          `  call void @${helper}(ptr %jbuf, ${host.llType(fn.ret)} %rv)`,
          ...(isRefCounted(fn.ret)
            ? [`  call void ${releaseSym(host.shapeHost, fn.ret)}(${host.llType(fn.ret)} %rv)`]
            : []),
          `  %rj = call ptr @scr_jb_finish(ptr %jbuf)`,
          `  %j = call ptr @scr_jsval_from_json(ptr %rj)`,
          `  call void @scr_str_release(ptr %rj)`,
          `  ret ptr %j`,
        );
        break;
      }
    }
  }
  if (canFail) {
    d.push(
      `convfail:`,
      // Params already converted release here (NULL-tolerant; unit-arm
      // instances are immortal — their release is a no-op). The pending
      // TypeError reverse-bridges in the wrapper.
      ...cleanup,
      `  ret ptr null`,
    );
  }
  d.push(`}`, ``);
  host.resolveThunkDefs.push(...d);
  return sym;
}

/** `ptr @sc_ipc_N(ptr payload)`: a settled promise payload (+1, consumed) of type `t` as an island value (+1; NULL with
 * the exception pending) — scr_jsval_from_promise_conv's converter for payloads without a tag, through the
 * checked-dynamic tree (a dyn payload is that tree already). */
export function islandPayloadConverter(host: LlvmEmitterContext, t: IrType): string {
  const key = `ipc:${typeKey(t)}`;
  let sym = host.resolveThunks.get(key);
  if (sym) return sym;
  sym = `sc_ipc_${host.resolveThunks.size}`;
  host.resolveThunks.set(key, sym);
  host.declare(`declare ptr @scr_jsval_from_dyn(ptr)`);
  host.declare(`declare void @scr_dyn_release(ptr)`);
  const ty = host.llType(t);
  const d: string[] = [`define internal ptr @${sym}(ptr %p) ${FN_ATTRS} { ; island promise payload converter: ${llvmCommentText(key)}`, `entry:`];
  if (t.kind === "dyn") {
    d.push(`  %j = call ptr @scr_jsval_from_dyn(ptr %p)`, `  call void @scr_dyn_release(ptr %p)`, `  ret ptr %j`);
  } else {
    if (ty !== "ptr") throw new InternalCompilerError(`llvm emitter bug: an island promise payload of scalar type ${t.kind} without a tag`);
    d.push(
      `  %d = call ptr @${host.dyn.toDynHelper(t)}(ptr %p)`,
      ...(isRefCounted(t) ? [`  call void ${releaseSym(host.shapeHost, t)}(ptr %p)`] : []),
      `  %j = call ptr @scr_jsval_from_dyn(ptr %d)`,
      `  call void @scr_dyn_release(ptr %d)`,
      `  ret ptr %j`,
    );
  }
  d.push(`}`, ``);
  host.resolveThunkDefs.push(...d);
  return sym;
}
