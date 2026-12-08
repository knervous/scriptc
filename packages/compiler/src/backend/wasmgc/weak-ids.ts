/* The weak library on WasmGC (packages/intrinsics/weak.ts): its primitives are host calls. The host keeps a WeakRef to
 * each held struct and a FinalizationRegistry that queues the ids of the collected ones; compiled code takes them from
 * the queue when it asks (weak.dead), so a collection never runs compiled code. */
import binaryen from "binaryen";
import type { IrExpr, IrIntrinsicModule, SrcLoc } from "../../ir/ir.js";
import { weakIdsMember, type WeakIdsMember } from "../../ir/intrinsic-libraries.js";

export interface WeakIdsContext {
  m: binaryen.Module;
  expr(e: IrExpr): number;
  valueType(t: IrExpr["type"]): number;
  externConvertAny(value: number): number;
  anyConvertExtern(value: number): number;
  hostCall(name: string, args: number[], params: number[], result: number): number;
  unsupported(what: string, loc?: SrcLoc): never;
}

export function weakIdsLowering(lib: IrIntrinsicModule, ctx: WeakIdsContext) {
  const { m, expr, hostCall } = ctx;
  const { f64, i32, externref: E } = binaryen;
  const lowers = (callee: string): boolean => weakIdsMember(lib, callee) !== null;
  const call = (e: IrExpr & { kind: "call" }): number => {
    const member: WeakIdsMember = weakIdsMember(lib, e.callee)!;
    const classOnly = (type: IrExpr["type"]): void => {
      if (type.kind !== "object") ctx.unsupported(`WeakIds of ${type.kind} values (only instances of a class)`, e.loc);
    };
    switch (member) {
      case "weakOpen": return hostCall("weak.open", [], [], f64);
      case "weakHold":
        classOnly(e.args[3]!.type);
        return hostCall("weak.hold", [expr(e.args[1]!), expr(e.args[2]!), ctx.externConvertAny(expr(e.args[3]!))], [f64, f64, E], binaryen.none);
      case "weakHas": return hostCall("weak.has", [expr(e.args[0]!), expr(e.args[1]!)], [f64, f64], i32);
      case "weakFind":
        classOnly(e.type);
        return m.ref.cast(ctx.anyConvertExtern(hostCall("weak.find", [expr(e.args[1]!), expr(e.args[2]!)], [f64, f64], E)), ctx.valueType(e.type));
      case "weakDead": return hostCall("weak.dead", [expr(e.args[0]!)], [f64], f64);
      case "weakSize": return hostCall("weak.size", [expr(e.args[0]!)], [f64], f64);
    }
  };
  return { lowers, call };
}
