// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import * as ts from "../../ts7/adapter.js";
import { type Lowerer } from "../lowerer.js";
import { locOf } from "../../program.js";
import { BOOL, DYN, F64, type IrExpr, type IrType, STRING, type SrcLoc } from "../../../ir/ir.js";
import { dynArgumentPack } from "../call-arguments.js";
import { dynUndefinedExpr } from "../../../ir/build.js";
import { lowerOptionalArgument } from "../optional-arguments.js";
import { browserTarget, llvmLaneTarget, wasmGcLaneTarget } from "../../browser-target.js";
import type { IrLibFn } from "../../../ir/ir.js";

/** LLVM lane `Atomics.waitAsync(int32Array, idx, value[, timeoutMs])`: the
 * spec's `{ async: false, value }` when the element differs or the timeout is
 * 0, else `{ async: true, value: promise }` settling "ok" on a notify or
 * "timed-out" on the timeout, on this thread's loop. Three runtime calls build
 * it without temporaries: the start (0 not-equal, 1 timed-out, 2 waiting; a
 * waiting start stashes its promise), then either the stashed promise or the
 * synchronous answer, each wrapped in its arm of the call's union type. */
function lowerAtomicsWaitAsync(lowerer: Lowerer, call: ts.CallExpression, loc: SrcLoc): IrExpr {
  const argNodes = call.arguments.nodes;
  const count = argNodes.length - 2;
  if (argNodes.some(ts.isSpreadElement) || count < 1 || count > 2) {
    lowerer.noLowering(
      `Atomics.waitAsync with ${argNodes.length} arguments`,
      call,
      "pass the Int32Array, the index, the expected value and optionally the timeout",
    );
  }
  const arrNode = argNodes[0]!;
  const arrIr = lowerer.mapTypeOf(lowerer.typeOf(arrNode));
  if (!(arrIr?.kind === "bytes" && arrIr.elem === "i32")) {
    lowerer.noLowering(
      `Atomics.waitAsync over '${lowerer.checker.typeToString(lowerer.typeOf(arrNode))}' values`,
      arrNode,
      "waitAsync needs an Int32Array",
    );
  }
  const resultT = lowerer.mapTypeOf(lowerer.typeOf(call));
  const def = resultT?.kind === "union" ? lowerer.unions.get(resultT.unionId) : undefined;
  let asyncArm: IrType | null = null;
  let syncArm: IrType | null = null;
  for (const arm of def?.arms ?? []) {
    if (arm.kind !== "record") continue;
    const value = lowerer.shapes.get(arm.shapeId)?.fields.find((f) => f.name === "value")?.type;
    if (value?.kind === "promise" && value.inner.kind === "string") asyncArm = arm;
    else if (value?.kind === "string") syncArm = arm;
  }
  if (resultT?.kind !== "union" || asyncArm === null || syncArm === null) {
    lowerer.noLowering(
      "Atomics.waitAsync at this type",
      call,
      "use the result as { async, value } (the lib's own type)",
    );
  }
  const args = [
    lowerer.lowerExpr(arrNode),
    ...argNodes.slice(1).map((a) => lowerer.lowerExprExpecting(a, F64)),
  ];
  if (count === 1) args.push({ kind: "numLit", value: Infinity, type: F64, loc });
  const arm = (armT: IrType, isAsync: boolean): IrExpr => {
    if (armT.kind !== "record" || resultT?.kind !== "union") throw new Error("unreachable");
    const fields = lowerer.shapes.get(armT.shapeId)!.fields.map((f) => ({
      name: f.name,
      value:
        f.name === "async"
          ? ({ kind: "boolLit", value: isAsync, type: f.type, loc } as IrExpr)
          : ({
              kind: "libCall",
              fn: isAsync ? "atomics.waitAsyncPromise" : "atomics.waitAsyncResult",
              args: [],
              type: f.type,
              loc,
            } as IrExpr),
    }));
    return {
      kind: "unionWrap",
      unionId: resultT.unionId,
      tag: lowerer.armTag(resultT.unionId, armT),
      value: { kind: "recordLit", fields, type: armT, loc },
      type: resultT,
      loc,
    };
  };
  const start: IrExpr = { kind: "libCall", fn: "atomics.waitAsyncStart", args, type: F64, loc };
  return {
    kind: "ternary",
    cond: {
      kind: "bin",
      op: "===",
      left: start,
      right: { kind: "numLit", value: 2, type: F64, loc },
      type: BOOL,
      loc,
    },
    then: arm(asyncArm!, true),
    else_: arm(syncArm!, false),
    type: resultT!,
    loc,
  };
}

const OPERATIONS = [
  "load",
  "store",
  "exchange",
  "compareExchange",
  "add",
  "sub",
  "and",
  "or",
  "xor",
];

/** Familiar integer Atomics over fixed typed storage. Wait queues are keyed
 * by backing allocation and byte offset, so distinct views address one queue. */
export function lowerAtomicsCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
  access: ts.PropertyAccessExpression,
): IrExpr | null {
  const member = lowerer.stdlibGlobalMember(access, "Atomics");
  if (member === null) return null;
  const loc = locOf(call);
  // LLVM lane (native OS threads, docs/plans/native-threads-2026-10-27.md):
  // the surface below over real atomics and waits, plus waitAsync on this
  // thread's loop.
  if (llvmLaneTarget() && member === "waitAsync") return lowerAtomicsWaitAsync(lowerer, call, loc);
  // WasmGC (shared memory under COI on the page): the integer-typed-array
  // Atomics surface lowers to wasm atomic instructions on the array's
  // storage. wait is refused on the page: the UI thread must never block.
  // Every other WasmGC compile (one thread, nothing to race) takes the same
  // lowering for the read-modify-writes, and keeps wait's synchronous-sleep
  // form below.
  if (!llvmLaneTarget() && (browserTarget() || (wasmGcLaneTarget() && member !== "wait"))) {
    const ops: Record<string, number> = { load: 0, store: 1, add: 1, sub: 1, and: 1, or: 1, xor: 1, exchange: 1, compareExchange: 2, notify: -1 };
    if (!(member in ops)) {
      lowerer.noLowering(`Atomics.${member}`, call,
        member === "wait" ? "the UI thread never blocks: publish with Atomics.store/notify and wait asynchronously on the page (Atomics.waitAsync)"
          : "load, store, add, sub, and, or, xor, exchange, compareExchange and notify are the supported Atomics surface");
    }
    const want = ops[member]!;
    const args = call.arguments.nodes;
    const count = args.length;
    if (args.some(ts.isSpreadElement) || (want >= 0 ? count !== 2 + want : count < 2 || count > 3)) {
      lowerer.noLowering(`Atomics.${member} with ${count} arguments`, call, "pass the typed array, the index and the operation's values");
    }
    const arrNode = args[0]!;
    const arrIr = lowerer.mapTypeOf(lowerer.typeOf(arrNode));
    const ints = member === "notify" ? ["i32"] : ["i8", "u8", "i16", "u16", "i32", "u32"];
    if (!(arrIr?.kind === "bytes" && ints.includes(arrIr.elem))) {
      lowerer.noLowering(`Atomics.${member} over '${lowerer.checker.typeToString(lowerer.typeOf(arrNode))}' values`, arrNode,
        member === "notify" ? "notify needs an Int32Array" : "an integer typed array (not Uint8ClampedArray or a float array) is required");
    }
    const lowered = [lowerer.lowerExpr(arrNode), ...args.slice(1).map(a => lowerer.lowerExprExpecting(a, F64))];
    return { kind: "libCall", fn: `atomics.${member}` as IrLibFn, args: lowered, type: F64, loc };
  }
  // WasmGC off the page: wait is the synchronous-sleep idiom (one thread, so
  // nothing can notify a waiter), with the timeout required.
  if (!llvmLaneTarget() && wasmGcLaneTarget()) {
    const args = call.arguments.nodes;
    if (args.length !== 4 || args.some(ts.isSpreadElement)) {
      lowerer.noLowering(
        `Atomics.wait with ${args.length} arguments`,
        call,
        "the timeout is required: without it the wait blocks forever — scriptc has no threads, " +
          "so no notify can ever arrive (Atomics.wait(arr, idx, expected, timeoutMs))",
      );
    }
    const arrNode = args[0]!;
    const arrIr = lowerer.mapTypeOf(lowerer.typeOf(arrNode));
    if (!(arrIr?.kind === "bytes" && arrIr.elem === "i32")) {
      lowerer.noLowering(
        `Atomics.wait over '${lowerer.checker.typeToString(lowerer.typeOf(arrNode))}' values`,
        arrNode,
        "an Int32Array is the supported waitable array",
      );
    }
    const arr = lowerer.lowerExpr(arrNode);
    const idx = lowerer.lowerExprExpecting(args[1]!, F64);
    const expected = lowerer.lowerExprExpecting(args[2]!, F64);
    const timeout = lowerer.lowerExprExpecting(args[3]!, F64);
    return { kind: "libCall", fn: "atomics.wait", args: [arr, idx, expected, timeout], type: STRING, loc };
  }
  if (member === "isLockFree") {
    /* Node applies ToNumber to the first argument — a missing argument is
     * undefined — and ignores the rest. Every argument still evaluates once,
     * in source order, and a spread contributes its elements. ToNumber is
     * the checked-dynamic conversion the function-value form uses, so a
     * numeric string, a boolean, null and a valueOf object answer as they do
     * there, and a BigInt throws Node's TypeError. */
    const { stmts, pack } = dynArgumentPack(lowerer, call.arguments.nodes, loc, {});
    const sizeArg = lowerer.declareHiddenLocal("%atomicsSizeArg", DYN);
    stmts.push({
      kind: "varDecl",
      localId: sizeArg.id,
      init: {
        kind: "ternary",
        cond: {
          kind: "bin",
          op: ">",
          left: { kind: "libCall", fn: "dyn.arrLen", args: [pack()], type: F64, loc },
          right: { kind: "numLit", value: 0, type: F64, loc },
          type: BOOL,
          loc,
        },
        then: {
          kind: "libCall",
          fn: "dyn.arrAt",
          args: [pack(), { kind: "numLit", value: 0, type: F64, loc }],
          type: DYN,
          loc,
        },
        else_: dynUndefinedExpr(loc),
        type: DYN,
        loc,
      },
      loc,
    });
    const local = lowerer.declareHiddenLocal("%atomicsSize", F64);
    stmts.push({
      kind: "varDecl",
      localId: local.id,
      init: {
        kind: "libCall",
        fn: "dyn.toNumberCoerce",
        args: [{ kind: "varRef", localId: sizeArg.id, type: DYN, loc }],
        type: F64,
        loc,
      },
      loc,
    });
    const size = (): IrExpr => ({ kind: "varRef", localId: local.id, type: F64, loc });
    const eq = (value: number): IrExpr => ({
      kind: "bin",
      op: "===",
      left: size(),
      right: { kind: "numLit", value, type: F64, loc },
      type: BOOL,
      loc,
    });
    let answer = eq(1);
    for (const value of [2, 4, 8])
      answer = { kind: "logical", op: "||", left: answer, right: eq(value), type: BOOL, loc };
    return { kind: "seqExpr", stmts, result: answer, type: BOOL, loc };
  }
  const operation = OPERATIONS.indexOf(member);
  if (operation < 0 && member !== "wait" && member !== "notify") {
    lowerer.noLowering(
      `Atomics.${member}`,
      call,
      "use integer load, store, exchange, compareExchange, add, sub, and, or, xor, wait or notify",
      lowerer.checker.getSymbolAtLocation(access.name),
    );
  }
  const minimum =
    member === "wait"
      ? 3
      : member === "notify" || member === "load"
        ? 2
        : member === "compareExchange"
          ? 4
          : 3;
  const maximum = member === "wait" ? 4 : member === "notify" ? 3 : minimum;
  if (
    call.arguments.nodes.length < minimum ||
    call.arguments.nodes.length > maximum ||
    call.arguments.nodes.some(ts.isSpreadElement)
  ) {
    lowerer.noLowering(
      `Atomics.${member} arguments`,
      call,
      `use ${minimum}${maximum > minimum ? `–${maximum}` : ""} arguments`,
    );
  }
  const source = call.arguments.nodes[0]!;
  // Generic constraints can remain unions in the checker while this body
  // has a concrete typed-array binding. Validate the actual lowered storage.
  const array = lowerer.lowerExpr(source);
  const type = array.type;
  // An untyped array (a JavaScript `workerData` or field): the runtime
  // checks its kind and throws Node's TypeError for any other value.
  const dynamic = type?.kind === "dyn";
  if (
    !dynamic &&
    (type?.kind !== "bytes" ||
      !["i8", "u8", "i16", "u16", "i32", "u32"].includes(type.elem) ||
      ((member === "wait" || member === "notify") && type.elem !== "i32"))
  ) {
    lowerer.noLowering(
      `Atomics.${member} over this array`,
      source,
      member === "wait" || member === "notify"
        ? "use an Int32Array"
        : "use an 8-, 16-, or 32-bit integer typed array",
    );
  }
  const number = (value: number): IrExpr => ({ kind: "numLit", value, type: F64, loc });
  const arg = (index: number, fallback: number): IrExpr =>
    call.arguments.nodes[index]
      ? lowerOptionalArgument(lowerer, call.arguments.nodes[index]!, F64, number(fallback))
      : number(fallback);
  const index = arg(1, 0);
  if (member === "wait")
    return {
      kind: "libCall",
      fn: dynamic ? "atomics.waitDyn" : "atomics.wait",
      args: [array, index, arg(2, 0), arg(3, Infinity)],
      type: STRING,
      loc,
    };
  if (member === "notify")
    return {
      kind: "libCall",
      fn: dynamic ? "atomics.notifyDyn" : "atomics.notify",
      args: [array, index, arg(2, Infinity)],
      type: F64,
      loc,
    };
  return {
    kind: "libCall",
    fn: dynamic ? "atomics.opDyn" : "atomics.op",
    args: [array, index, arg(2, 0), arg(3, 0), number(operation)],
    type: F64,
    loc,
  };
}


/** The Atomics members with untyped forms, as function values: each
 * argument converts with ToNumber, and a missing notify count or wait
 * timeout is Infinity, as in the call form. Null for waitAsync and pause,
 * which have no lowering. */
export function atomicsMemberValue(lowerer: Lowerer, member: string, loc: SrcLoc): IrExpr | null {
  if (member === "isLockFree") {
    const name = "%builtin.Atomics.isLockFree";
    if (lowerer.liftedFnNamed(name) === undefined) {
      /* ToNumber runs once: the argument's valueOf is observable, and the
       * comparisons below test the converted value, not a fresh conversion
       * of the argument each time. */
      const sizeLocal = { id: "size.0", name: "size", type: F64, mutable: false };
      const size = (): IrExpr => ({ kind: "varRef", localId: sizeLocal.id, type: F64, loc });
      const eq = (value: number): IrExpr => ({
        kind: "bin",
        op: "===",
        left: size(),
        right: { kind: "numLit", value, type: F64, loc },
        type: BOOL,
        loc,
      });
      let answer = eq(1);
      for (const value of [2, 4, 8])
        answer = { kind: "logical", op: "||", left: answer, right: eq(value), type: BOOL, loc };
      lowerer.liftedFns.push({
        name,
        params: [{ localId: "p.0", name: "p0", type: DYN }],
        returnType: BOOL,
        locals: [{ id: "p.0", name: "p0", type: DYN, mutable: false }, sizeLocal],
        body: [
          {
            kind: "varDecl",
            localId: sizeLocal.id,
            init: {
              kind: "libCall",
              fn: "dyn.toNumberCoerce",
              args: [{ kind: "varRef", localId: "p.0", type: DYN, loc }],
              type: F64,
              loc,
            },
            loc,
          },
          { kind: "return", value: answer, loc },
        ],
        loc,
      });
    }
    return {
      kind: "closure",
      fnName: name,
      captures: [],
      type: { kind: "func", params: [DYN], ret: BOOL },
      loc,
    };
  }
  const operation = OPERATIONS.indexOf(member);
  if (operation < 0 && member !== "wait" && member !== "notify") return null;
  // Node's length: the parameters each member declares.
  const count = member === "load" ? 2 : member === "wait" || member === "compareExchange" ? 4 : 3;
  const name = `%builtin.Atomics.${member}`;
  const params = Array.from({ length: count }, (_, index) => ({
    localId: `p.${index}`,
    name: `p${index}`,
    type: DYN,
  }));
  const ret = member === "wait" ? STRING : F64;
  if (lowerer.liftedFnNamed(name) === undefined) {
    const number = (index: number): IrExpr => ({
      kind: "libCall",
      fn: "dyn.toNumberCoerce",
      args: [{ kind: "varRef", localId: `p.${index}`, type: DYN, loc }],
      type: F64,
      loc,
    });
    const orInfinity = (index: number): IrExpr => ({
      kind: "ternary",
      cond: {
        kind: "dynTest",
        test: "undefined",
        value: { kind: "varRef", localId: `p.${index}`, type: DYN, loc },
        type: BOOL,
        loc,
      },
      then: { kind: "numLit", value: Infinity, type: F64, loc },
      else_: number(index),
      type: F64,
      loc,
    });
    const array: IrExpr = { kind: "varRef", localId: "p.0", type: DYN, loc };
    const value: IrExpr =
      member === "wait"
        ? {
            kind: "libCall",
            fn: "atomics.waitDyn",
            args: [array, number(1), number(2), orInfinity(3)],
            type: STRING,
            loc,
          }
        : member === "notify"
          ? {
              kind: "libCall",
              fn: "atomics.notifyDyn",
              args: [array, number(1), orInfinity(2)],
              type: F64,
              loc,
            }
          : {
              kind: "libCall",
              fn: "atomics.opDyn",
              args: [
                array,
                number(1),
                count > 2 ? number(2) : { kind: "numLit", value: 0, type: F64, loc },
                count > 3 ? number(3) : { kind: "numLit", value: 0, type: F64, loc },
                { kind: "numLit", value: operation, type: F64, loc },
              ],
              type: F64,
              loc,
            };
    lowerer.liftedFns.push({
      name,
      params,
      returnType: ret,
      locals: params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })),
      body: [{ kind: "return", value, loc }],
      loc,
    });
  }
  return {
    kind: "closure",
    fnName: name,
    captures: [],
    type: { kind: "func", params: params.map((p) => p.type), ret },
    loc,
  };
}
