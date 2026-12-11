// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { keyedHelperName } from "./stable-names.js";
import { BOOL, DYN, STRING, VOID, dynHoldable, funcOf, typeEquals, typeKey, type IrExpr, type IrFunction, type IrStmt, type IrType, type SrcLoc } from "../../ir/ir.js";
import { varRef } from "../../ir/build.js";
import { everyStmtList, transformStmtList } from "../../ir/traverse.js";
import { genResultRecord } from "../type-mapper.js";
import { llvmLaneTarget, nativeDyn } from "../browser-target.js";
import { dynUndefinedExpr, ENTRY_NAME, type Lowerer } from "./lowerer.js";

/** A number-typed key behind its ToPropertyKey conversion: `dynFrom(n)` or `toString(n)` (both pure, so dropping the
 * conversion changes no effects). Under native dyn such a read is an index read, which ClassDynamicDispatch's
 * indexDispatch serves (and the LLVM backend's row-of-numbers path reads); a generator has no member a number names. */
export const numberKey = (key: IrExpr): IrExpr | null =>
  key.kind === "dynFrom" && key.value.type.kind === "f64" ? key.value
    : key.kind === "toString" && key.operand.type.kind === "f64" ? key.operand
    : null;

type GeneratorType = Extract<IrType, { kind: "generator" }>;
type Invoke = Extract<IrExpr, { kind: "dynInvoke" }>;

/** An untyped consumer resumes the original native fiber. The capsule's
 * exact type key selects the channel conversions and result layout. */
export class GeneratorDynamicDispatch {
  private readonly generators = new Map<string, GeneratorType>();
  private readonly dispatches = new Map<string, { fn: IrFunction; source: Invoke; types: Set<string> }>();
  private readonly generated = new Set<IrFunction>();
  private readonly properties = new Map<string, { fn: IrFunction; types: Set<string> }>();
  /** `%dyn.generator.getKeyed`: a member read by a computed key (esbuild's `__asyncGenerator` calls `generator[k](v)`); one
   * per kind of read, a plain one and an optional one (`o?.[k]`), each keeping its own. Before, the first read met made
   * the one helper every other went through: an optional read on undefined then threw (the redefined-members guard's
   * `descriptor?.[kind]`, todometer's page), or a plain one answered undefined. */
  private readonly keyed = new Map<boolean, { fn: IrFunction; types: Set<string> }>();
  private registered = false;

  /** The runtime's own loops over an iterable (`new Set(x)`, `const [a] = x`) step a compiled generator through these two
   * readers of its `next` and `return`, handed over as the program starts. */
  private register(lowerer: Lowerer, functions: readonly IrFunction[]): boolean {
    if (this.registered || this.generators.size === 0 || lowerer.objectUnit || !llvmLaneTarget() || !nativeDyn()) return false;
    this.registered = true;
    const loc: SrcLoc = { file: "", start: 0, end: 0 };
    const reader = (member: string): IrExpr => {
      const name = `%dyn.generator.read.${member}`;
      lowerer.liftedFns.push({ name, params: [{ localId: "value", name: "value", type: DYN }], returnType: DYN, locals: [{ id: "value", name: "value", type: DYN, mutable: false }],
        body: [{ kind: "return", value: { kind: "dynKeyGet", value: varRef("value", DYN, loc), key: { kind: "strLit", value: member, type: STRING, loc }, type: DYN, loc }, loc }], loc });
      lowerer.shareHelper(name);
      return { kind: "dynFrom", value: { kind: "closure", fnName: name, captures: [], type: funcOf([DYN], DYN), loc }, type: DYN, loc };
    };
    // The entry exists already, or is built once the worklist is done.
    (functions.find((fn) => fn.name === ENTRY_NAME)?.body ?? lowerer.entryPrelude)
      .unshift({ kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.setGeneratorMembers", args: [reader("next"), reader("return")], type: VOID, loc }, loc });
    return true;
  }

  /** `%dyn.generator.method.<method>`: the member as a value, a function that resumes its `this` (once per method). */
  private readonly methodValues = new Set<string>();
  private methodValue(lowerer: Lowerer, method: string, loc: SrcLoc): boolean {
    if (this.methodValues.has(method)) return false;
    this.methodValues.add(method);
    lowerer.shareHelper(`%dyn.generator.method.${method}`);
    lowerer.liftedFns.push({ name: `%dyn.generator.method.${method}`,
      params: [{ localId: "arg", name: "arg", type: DYN }], returnType: DYN,
      locals: [{ id: "arg", name: "arg", type: DYN, mutable: false }],
      body: [{ kind: "return", value: { kind: "dynInvoke", method, calleeName: `Generator.${method}`,
        recv: { kind: "libCall", fn: "dyn.this", args: [], type: DYN, loc },
        args: [varRef("arg", DYN, loc)], type: DYN, loc }, loc }], loc });
    return true;
  }

  process(lowerer: Lowerer, functions: readonly IrFunction[], classHelpers: ReadonlySet<IrFunction>): boolean {
    const seen = new Set<string>();
    const rewrite = new Set<IrFunction>();
    const discover = (type: IrType): void => {
      const key = typeKey(type);
      if (seen.has(key)) return;
      seen.add(key);
      if (type.kind === "generator") this.generators.set(key, type);
      else if (type.kind === "func") discover(type.ret);
      else if (type.kind === "promise") discover(type.inner);
      else if (type.kind === "array") discover(type.elem);
      else if (type.kind === "record") lowerer.shapes.get(type.shapeId)?.fields.forEach((field) => discover(field.type));
      else if (type.kind === "union") lowerer.unions.get(type.unionId)?.arms.forEach(discover);
    };
    // An index read (a number key under native dyn) stays for the class dispatch's index helper: routing it here took
    // every `list[i]` of a program that hands a generator to untyped code off that path (and off the row-of-numbers one).
    const indexRead = (key: IrExpr): boolean => nativeDyn() && numberKey(key) !== null;
    const computed = new Set<IrFunction>();
    for (const fn of functions) everyStmtList(fn.body, { stmt: () => true, expr: (expr) => {
      if (expr.kind === "dynFrom") discover(expr.value.type);
      if (expr.kind === "dynInvoke" && ["next", "return", "throw"].includes(expr.method)) rewrite.add(fn);
      if (expr.kind === "dynKeyGet" && expr.key.kind === "strLit" && ["next", "return", "throw"].includes(expr.key.value)) rewrite.add(fn);
      if (expr.kind === "dynKeyGet" && expr.key.kind !== "strLit" && !indexRead(expr.key)) computed.add(fn);
      return true;
    } });
    // A read by a computed key may meet a generator once one reaches untyped code.
    if (this.generators.size > 0) for (const fn of computed) rewrite.add(fn);
    let changed = this.register(lowerer, functions);
    for (const fn of functions) {
      // The generator helper's fallback may itself dispatch native classes.
      // Its class helper must retain the runtime fallback, not route back
      // to the generator helper and form an indirect recursion cycle.
      if (this.generated.has(fn) || classHelpers.has(fn) || !rewrite.has(fn)) continue;
      fn.body = transformStmtList(fn.body, { stmt: (stmt) => stmt, expr: (expr) => {
        if (expr.kind === "dynKeyGet" && expr.key.kind !== "strLit" && !indexRead(expr.key) && this.generators.size > 0) {
          const optional = expr.optional === true;
          let keyed = this.keyed.get(optional);
          if (!keyed) {
            const loc = expr.loc;
            for (const method of ["next", "return", "throw"]) changed = this.methodValue(lowerer, method, loc) || changed;
            const read: IrExpr = { kind: "dynKeyGet", value: varRef("value", DYN, loc), key: varRef("key", DYN, loc), ...(optional ? { optional: true as const } : {}), type: DYN, loc };
            const keyedFn: IrFunction = { name: optional ? "%dyn.generator.getKeyedOptional" : "%dyn.generator.getKeyed",
              params: [{ localId: "value", name: "value", type: DYN }, { localId: "key", name: "key", type: DYN }], returnType: DYN,
              locals: [{ id: "value", name: "value", type: DYN, mutable: false }, { id: "key", name: "key", type: DYN, mutable: false }],
              body: [{ kind: "return", value: read, loc }], loc };
            keyed = { fn: keyedFn, types: new Set() };
            this.keyed.set(optional, keyed);
            this.generated.add(keyedFn);
            lowerer.liftedFns.push(keyedFn);
            lowerer.shareHelper(keyedFn);
            changed = true;
          }
          return { kind: "call", callee: keyed.fn.name, args: [expr.value, lowerer.coerceToExpected(expr.key, DYN)], type: DYN, loc: expr.loc };
        }
        if (expr.kind === "dynKeyGet" && expr.key.kind === "strLit" && ["next", "return", "throw"].includes(expr.key.value)) {
          const method = expr.key.value, optional = expr.optional === true;
          let property = this.properties.get(`${method}${optional ? "?" : ""}`);
          if (!property) {
            const loc = expr.loc;
            const fn: IrFunction = { name: `%dyn.generator.get${optional ? "Optional" : ""}.${method}`,
              params: [{ localId: "value", name: "value", type: DYN }], returnType: DYN,
              locals: [{ id: "value", name: "value", type: DYN, mutable: false }],
              body: [{ kind: "return", value: { ...expr, value: varRef("value", DYN, loc) }, loc }], loc };
            property = { fn, types: new Set() };
            this.properties.set(`${method}${optional ? "?" : ""}`, property);
            this.generated.add(fn);
            lowerer.liftedFns.push(fn);
            lowerer.shareHelper(fn);
            this.methodValue(lowerer, method, loc);
            changed = true;
          }
          return { kind: "call", callee: property.fn.name, args: [expr.value], type: DYN, loc: expr.loc };
        }
        if (expr.kind !== "dynInvoke" || !["next", "return", "throw"].includes(expr.method)) return expr;
        const key = JSON.stringify([expr.method, expr.args.length, expr.calleeName]);
        let dispatch = this.dispatches.get(key);
        if (!dispatch) {
          const loc = expr.loc;
          const params = [expr.recv, ...expr.args].map((_, i) => ({ localId: `p.${i}`, name: `p${i}`, type: DYN }));
          const helper: IrFunction = {
            name: keyedHelperName(lowerer, "%dyn.generator.call", key), params, returnType: DYN,
            locals: params.map((p) => ({ id: p.localId, name: p.name, type: DYN, mutable: false })),
            body: [{ kind: "return", value: { ...expr, recv: varRef("p.0", DYN, loc), args: expr.args.map((_, i) => varRef(`p.${i + 1}`, DYN, loc)) }, loc }], loc,
          };
          dispatch = { fn: helper, source: expr, types: new Set() };
          this.dispatches.set(key, dispatch);
          this.generated.add(helper);
          lowerer.liftedFns.push(helper);
          lowerer.shareHelper(helper);
          changed = true;
        }
        return { kind: "call", callee: dispatch.fn.name, args: [expr.recv, ...expr.args], type: DYN, loc: expr.loc };
      } });
    }
    // A generator read by a computed key answers its own `next`, `return` and `throw`; another text key reads as a plain
    // object's would (Object.prototype's members, else undefined), and a symbol (Symbol.iterator, Symbol.asyncIterator)
    // as it did, through the runtime.
    for (const keyed of this.keyed.values()) for (const [key] of this.generators) {
      if (keyed.types.has(key)) continue;
      keyed.types.add(key);
      const loc = keyed.fn.loc;
      const answers: IrStmt[] = ["next", "return", "throw"].map((method) => ({ kind: "if" as const,
        cond: { kind: "libCall" as const, fn: "dyn.sameValue" as const, args: [varRef("key", DYN, loc),
          { kind: "dynFrom" as const, value: { kind: "strLit" as const, value: method, type: STRING, loc }, type: DYN, loc }], type: BOOL, loc },
        then: [{ kind: "return" as const, value: { kind: "dynFrom" as const, value: { kind: "closure" as const, fnName: `%dyn.generator.method.${method}`,
          captures: [], type: funcOf([DYN], DYN), loc }, type: DYN, loc }, loc }], else_: null, loc }));
      answers.push({ kind: "if", cond: { kind: "strEq", negated: false, left: { kind: "libCall", fn: "dyn.typeof", args: [varRef("key", DYN, loc)], type: STRING, loc },
        right: { kind: "strLit", value: "string", type: STRING, loc }, type: BOOL, loc },
        then: [{ kind: "return", value: { kind: "dynKeyGet", value: { kind: "dynObjLit", fields: [], type: DYN, loc }, key: varRef("key", DYN, loc), type: DYN, loc }, loc }], else_: null, loc });
      keyed.fn.body.unshift({ kind: "if", cond: { kind: "libCall", fn: "dyn.typedRefIs",
        args: [varRef("value", DYN, loc), { kind: "strLit", value: key, type: STRING, loc }], type: BOOL, loc },
        then: answers, else_: null, loc });
      changed = true;
    }
    for (const [entry, property] of this.properties) for (const [key] of this.generators) {
      const method = entry.replace(/\?$/, "");
      if (property.types.has(key)) continue;
      property.types.add(key);
      const loc = property.fn.loc;
      property.fn.body.unshift({ kind: "if", cond: { kind: "libCall", fn: "dyn.typedRefIs",
        args: [varRef("value", DYN, loc), { kind: "strLit", value: key, type: STRING, loc }], type: BOOL, loc },
        then: [{ kind: "return", value: { kind: "dynFrom", value: { kind: "closure", fnName: `%dyn.generator.method.${method}`,
          captures: [], type: funcOf([DYN], DYN), loc }, type: DYN, loc }, loc }], else_: null, loc });
      changed = true;
    }
    for (const dispatch of this.dispatches.values()) for (const [key, type] of this.generators) {
      if (dispatch.types.has(key)) continue;
      dispatch.types.add(key);
      const loc = dispatch.fn.loc;
      const receiver = varRef("p.0", DYN, loc);
      const mode = dispatch.source.method as "next" | "return" | "throw";
      // return(v) on a generator whose return channel is empty (void, undefined): the value has no typed slot, so this resume's result is the
      // dyn-valued record ({ value: v, done: true }; the yielded value when a finally block yields).
      const carried = mode === "return" && (type.retT.kind === "void" || type.retT.kind === "undefinedT") && !type.async && dispatch.source.args.length > 0;
      const result = (carried ? genResultRecord(DYN, DYN, lowerer.shapes, lowerer.unions) : genResultRecord(type.yieldT, type.retT, lowerer.shapes, lowerer.unions))!;
      const resultType: IrType = type.async ? { kind: "promise", inner: result } : result;
      const supplied = dispatch.source.args.length > 0;
      const incoming = supplied ? varRef("p.1", DYN, loc) : dynUndefinedExpr(loc);
      const channel = mode === "next" ? type.nextT : type.retT;
      const arg = mode === "throw" ? incoming : carried ? incoming : !supplied || channel.kind === "undefinedT" || channel.kind === "void" ? null : lowerer.coerceToExpected(incoming, channel);
      const convertible = dynHoldable(resultType, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id));
      const body: IrStmt[] = [];
      // The step's result record boxes as a live capsule (dynFromValue), so its `value` is the object the generator yielded, as
      // in JavaScript, not a copy: a copy loses the identity, and a yielded value in a cycle (a tree node and its parent)
      // would have none.
      const resume = (argument: IrExpr | null): IrStmt => ({ kind: "return", value: lowerer.dynFromValue({
        kind: "genResume", mode, gen: { kind: "dynCheck", value: receiver, type, loc }, arg: argument, type: resultType, loc,
      }, loc), loc });
      // next(undefined) / return(undefined) is the argument-less resume (an absent argument has no channel value to coerce).
      if (supplied && mode !== "throw" && arg !== null && convertible && typeEquals(arg.type, channel)) body.push({
        kind: "if", cond: { kind: "dynTest", test: "undefined", value: incoming, type: BOOL, loc }, then: [resume(null)], else_: null, loc });
      body.push(convertible && (arg === null || mode === "throw" || (carried && mode === "return") || typeEquals(arg.type, channel))
        ? resume(arg)
        : { kind: "runtimeFence", code: "SC1071", message: "resuming this native generator through an untyped value is not supported yet", loc });
      dispatch.fn.body.unshift({ kind: "if", cond: {
        kind: "libCall", fn: "dyn.typedRefIs", args: [receiver, { kind: "strLit", value: key, type: STRING, loc }], type: BOOL, loc,
      }, then: body, else_: null, loc });
      changed = true;
    }
    return changed;
  }
}
