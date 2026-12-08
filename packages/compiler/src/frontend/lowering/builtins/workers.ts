// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
/* node:worker_threads on the native lane: a Worker entry is one more root
 * of the compiled program (worker-target.ts, buildMain's worker.root()
 * dispatch), and every thread runs the same executable with its own module
 * state. The handles (Worker, MessagePort, BroadcastChannel) are runtime
 * objects (scr_worker*.c) reached as checked-dynamic values; this file
 * lowers the constructors, the module's metadata reads and its functions.
 * WasmGC lanes refuse the API: a browser program's Worker is the page's. */
import { resolve } from "node:path";
import * as ts from "../../ts7/adapter.js";
import { locOf } from "../../program.js";
import { nodeHost, wasmGcLaneTarget } from "../../browser-target.js";
import { tsgoPath } from "../../dts-paths.js";
import { isWorkerConstructor, workerModulePath, workerSourcePath } from "../../worker-target.js";
import { isWorkerHandleSymbol } from "../../type-mapper.js";
import {
  BOOL,
  DYN,
  F64,
  STRING,
  SYMBOL_T,
  UNDEFINED_T,
  VOID,
  isFfiCallbackParam,
  type IrExpr,
  type SrcLoc,
} from "../../../ir/ir.js";
import type { Lowerer } from "../lowerer.js";

/** The native targets that cannot host a worker thread refuse by name. */
function refuseTarget(lowerer: Lowerer, surface: string, node: ts.Node): void {
  if (wasmGcLaneTarget()) {
    lowerer.noLowering(
      `${surface} in a WasmGC program`,
      node,
      "node:worker_threads runs in native executables; a browser program constructs the page's own Worker",
    );
  }
  if (lowerer.targetPlatform === "wasi") {
    lowerer.noLowering(`${surface} in this target`, node, "use a native static executable");
  }
}

function undefinedDyn(loc: SrcLoc): IrExpr {
  return { kind: "dynFrom", value: { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc }, type: DYN, loc };
}

/** `event.broadcastInstall` before `result`: a port's EventTarget surface
 * (onmessage, addEventListener) dispatches through the event target unit's
 * table, which must be installed before the program can register a
 * listener. */
function afterEventInstall(result: IrExpr, loc: SrcLoc): IrExpr {
  return {
    kind: "seqExpr",
    stmts: [{ kind: "exprStmt", expr: { kind: "libCall", fn: "event.broadcastInstall", args: [], type: VOID, loc }, loc }],
    result,
    type: result.type,
    loc,
  };
}

/** worker_threads' value members. A program with no worker root runs only
 * on the main thread: its reads keep the main-thread lowering they had
 * (BUILTIN_MODULE_CONSTS), so the IR of a program without workers does not
 * change. A program with worker roots asks the running context. Null when
 * the member has no lowering here. */
export function lowerWorkerMetadata(lowerer: Lowerer, member: string, loc: SrcLoc): IrExpr | null {
  if (wasmGcLaneTarget()) return null;
  if (member === "SHARE_ENV") {
    // The env option's "share the parent's environment" marker. The worker
    // unit owns its identity (scr_worker_share_env), so reading it links
    // that unit like any other worker API.
    lowerer.usesWorkers = true;
    return { kind: "libCall", fn: "worker.shareEnv", args: [], type: SYMBOL_T, loc };
  }
  // No compiled program runs as one of Node's internal threads.
  if (member === "isInternalThread") return { kind: "boolLit", value: false, type: BOOL, loc };
  if (lowerer.workerTargets.length === 0) return null;
  switch (member) {
    case "isMainThread":
      return { kind: "libCall", fn: "worker.isMainThread", args: [], type: BOOL, loc };
    case "threadId":
      return { kind: "libCall", fn: "worker.threadId", args: [], type: F64, loc };
    case "workerData":
      return { kind: "libCall", fn: "worker.data", args: [], type: DYN, loc };
    case "parentPort":
      return afterEventInstall({ kind: "libCall", fn: "worker.parentPort", args: [], type: DYN, loc }, loc);
    case "resourceLimits":
      return { kind: "libCall", fn: "worker.resourceLimits", args: [], type: DYN, loc };
    case "threadName":
      return { kind: "libCall", fn: "worker.threadName", args: [], type: DYN, loc };
    default:
      return null;
  }
}

/** `new Worker(filename, options?)` for worker_threads' constructor: the
 * root the build compiled for the entry, as `worker.new(root, filename,
 * options)`. Null for every other constructor. */
export function lowerWorkerNew(lowerer: Lowerer, expression: ts.NewExpression): IrExpr | null {
  // The Node host realm's worker_threads is the host's module: its Worker is a host class like any other.
  if (nodeHost()) return null;
  if (!isWorkerConstructor(lowerer.program, expression.expression)) return null;
  const args = expression.arguments ?? [];
  if (args.length < 1 || args.length > 2 || args.some(ts.isSpreadElement)) {
    lowerer.noLowering("Worker constructor arguments", expression, "use new Worker(filename, options?)");
  }
  refuseTarget(lowerer, "Worker execution", expression);
  const path = workerModulePath(lowerer.program, args[0]!);
  const root = path === null
    ? undefined
    : lowerer.workerTargetIdByPath.get(tsgoPath(resolve(workerSourcePath(path))));
  if (path === null || root === undefined) {
    lowerer.noLowering(
      "this Worker entry point",
      args[0]!,
      "the worker entry must resolve at build time to a compiled source file: __filename, an absolute path, " +
        "new URL(import.meta.url) or new URL(\"./worker.ts\", import.meta.url)",
    );
  }
  if (
    lowerer.ffiImports.some((entry) =>
      entry.params.some((parameter) => isFfiCallbackParam(parameter) && parameter.callback.invoke === "foreign"),
    )
  ) {
    lowerer.noLowering(
      "workers with foreign-thread native callbacks",
      expression,
      "native callbacks in worker executables must run on their owning script thread",
    );
  }
  refuseHeapLimits(lowerer, args[1]);
  lowerer.usesWorkers = true;
  const loc = locOf(expression);
  const options = args[1] ? lowerer.coerceInto(args[1], lowerer.lowerExprExpecting(args[1], DYN), DYN) : undefinedDyn(loc);
  const create: IrExpr = {
    kind: "libCall",
    fn: "worker.new",
    args: [
      { kind: "numLit", value: root, type: F64, loc },
      { kind: "strLit", value: path, type: STRING, loc },
      options,
    ],
    type: DYN,
    loc,
  };
  if (!capturesStdio(args[1])) return create;
  return workerStdioSequence(create, loc);
}

/** `create` after the worker-stdio capture: the streams unit is entered
 * before the worker starts. */
export function workerStdioSequence(create: IrExpr, loc: SrcLoc): IrExpr {
  return {
    kind: "seqExpr",
    stmts: [{ kind: "exprStmt", expr: { kind: "libCall", fn: "stream.workerStdio", args: [], type: VOID, loc }, loc }],
    result: create,
    type: DYN,
    loc,
  };
}

function propertyNameText(name: ts.PropertyName): string | undefined {
  return ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : undefined;
}

/** True when the options are not a literal, or a literal whose stdout,
 * stderr or stdin member is not the literal false: worker.stdout,
 * worker.stderr and worker.stdin then need the stream unit. */
function capturesStdio(options: ts.Expression | undefined): boolean {
  if (!options) return false;
  if (!ts.isObjectLiteralExpression(options)) return true;
  return options.properties.some((option) => {
    if (ts.isSpreadAssignment(option)) return true;
    if (!option.name) return false;
    const name = propertyNameText(option.name);
    if (name !== "stdout" && name !== "stderr" && name !== "stdin") return name === undefined;
    return !(ts.isPropertyAssignment(option) && option.initializer.kind === ts.SyntaxKind.FalseKeyword);
  });
}

const HEAP_LIMITS = new Set(["maxOldGenerationSizeMb", "maxYoungGenerationSizeMb", "codeRangeSizeMb"]);

/** resourceLimits' V8 heap fields, when an options literal spells them with
 * numbers. A compiled program has one heap for every thread, so a heap limit
 * cannot be enforced: requesting one is refused here, and the runtime
 * refuses the same request when the options object is not a literal. */
function refuseHeapLimits(lowerer: Lowerer, options: ts.Expression | undefined): void {
  if (!options || !ts.isObjectLiteralExpression(options)) return;
  for (const option of options.properties) {
    if (!ts.isPropertyAssignment(option) || propertyNameText(option.name) !== "resourceLimits") continue;
    if (!ts.isObjectLiteralExpression(option.initializer)) continue;
    for (const limit of option.initializer.properties) {
      if (!ts.isPropertyAssignment(limit)) continue;
      const name = propertyNameText(limit.name);
      if (name === undefined || !HEAP_LIMITS.has(name)) continue;
      const type = lowerer.checker.getTypeAtLocation(limit.initializer);
      if (!(type.flags & ts.TypeFlags.NumberLike)) continue;
      lowerer.noLowering(
        `Worker resourceLimits.${name}`,
        limit,
        "worker threads share the process heap, so a heap limit cannot be enforced; resourceLimits supports stackSizeMb",
      );
    }
  }
}

/** True when `node`'s type is worker_threads' `name` class (also reached
 * through its global). */
export function isWorkerThreadsClass(lowerer: Lowerer, node: ts.Expression, name: string): boolean {
  const symbol = lowerer.checker.getTypeAtLocation(node).getSymbol();
  return symbol !== undefined && symbol.name === name && isWorkerHandleSymbol(symbol, lowerer.typeCtx);
}

/** new MessageChannel(), new MessagePort() (Node's constructor throws
 * ERR_CONSTRUCT_CALL_INVALID after its arguments evaluate) and
 * new BroadcastChannel(name). Null for every other constructor. */
export function lowerWorkerChannelNew(lowerer: Lowerer, expression: ts.NewExpression): IrExpr | null {
  const callee = expression.expression;
  const spelled = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : "";
  if (!/Channel|Port/.test(spelled)) return null;
  const kind = (["MessageChannel", "MessagePort", "BroadcastChannel"] as const).find((name) =>
    isWorkerThreadsClass(lowerer, expression, name),
  );
  if (kind === undefined) return null;
  const args = expression.arguments ?? [];
  const loc = locOf(expression);
  refuseTarget(lowerer, kind, expression);
  if (args.some(ts.isSpreadElement)) lowerer.noLowering(`${kind} constructor with a spread argument`, expression);
  lowerer.usesWorkers = true;
  switch (kind) {
    case "MessageChannel":
      if (args.length > 0) lowerer.noLowering("MessageChannel constructor arguments", expression, "use new MessageChannel()");
      return afterEventInstall({ kind: "libCall", fn: "worker.channel", args: [], type: DYN, loc }, loc);
    case "MessagePort":
      return {
        kind: "libCall",
        fn: "worker.portConstruct",
        args: [{ kind: "dynArrLit", elems: args.map((arg) => lowerer.coerceInto(arg, lowerer.lowerExpr(arg), DYN)), type: DYN, loc }],
        type: DYN,
        loc,
      };
    case "BroadcastChannel":
      if (args.length > 1) {
        lowerer.noLowering(`BroadcastChannel constructor with ${args.length} arguments`, expression, "use new BroadcastChannel(name)");
      }
      return afterEventInstall({
        kind: "libCall",
        fn: "worker.broadcastChannel",
        args: [{ kind: "dynArrLit", elems: args.map((arg) => lowerer.coerceInto(arg, lowerer.lowerExpr(arg), DYN)), type: DYN, loc }],
        type: DYN,
        loc,
      }, loc);
  }
}

/** The module functions with a worker lowering: receiveMessageOnPort,
 * set/getEnvironmentData, markAsUntransferable, isMarkedAsUntransferable and
 * markAsUncloneable. Null for any other member. */
export function lowerWorkerThreadsCall(lowerer: Lowerer, call: ts.CallExpression, member: string): IrExpr | null {
  const arity: Record<string, number> = {
    receiveMessageOnPort: 1,
    setEnvironmentData: 2,
    getEnvironmentData: 1,
    markAsUntransferable: 1,
    isMarkedAsUntransferable: 1,
    markAsUncloneable: 1,
  };
  const count = arity[member];
  if (count === undefined) return null;
  const args = call.arguments;
  if (args.length > count || args.some(ts.isSpreadElement)) {
    lowerer.noLowering(`${member} with ${args.length} arguments`, call);
  }
  const loc = locOf(call);
  const lowered: IrExpr[] = [];
  for (let i = 0; i < count; i++) {
    const arg = args[i];
    lowered.push(arg ? lowerer.coerceInto(arg, lowerer.lowerExpr(arg), DYN) : undefinedDyn(loc));
  }
  // markAsUncloneable needs no worker runtime: structuredClone and
  // postMessage throw DataCloneError for the value (scr_json.c).
  if (member === "markAsUncloneable") return { kind: "libCall", fn: "dyn.markUncloneable", args: lowered, type: VOID, loc };
  refuseTarget(lowerer, member, call);
  lowerer.usesWorkers = true;
  switch (member) {
    case "receiveMessageOnPort":
      return { kind: "libCall", fn: "worker.receiveMessageOnPort", args: lowered, type: DYN, loc };
    case "setEnvironmentData":
      return { kind: "libCall", fn: "worker.setEnvironmentData", args: lowered, type: VOID, loc };
    case "getEnvironmentData":
      return { kind: "libCall", fn: "worker.getEnvironmentData", args: lowered, type: DYN, loc };
    case "markAsUntransferable":
      return { kind: "libCall", fn: "worker.markUntransferable", args: lowered, type: VOID, loc };
    default:
      return { kind: "libCall", fn: "worker.isMarkedUntransferable", args: lowered, type: BOOL, loc };
  }
}
