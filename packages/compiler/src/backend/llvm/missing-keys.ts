/* A keyed read (`table[key]`, `params.id`) whose result type has no undefined answers JavaScript's undefined where it
 * can (a number's reserved NaN, a page value) and throws a TypeError a program can catch where it cannot, as on
 * WasmGC. Before this pass the read ended the process.
 *
 * The read moves into a function of its own (one per shape and result type), whose `miss` throws: nothing that
 * reasons about the caller's reads has to learn that one may throw, and the caller keeps one call. */
import { STRING, typeKey, type IrExpr, type IrFunction, type IrModule, type IrType, type SrcLoc } from "../../ir/ir.js";
import { transformStmtList } from "../../ir/traverse.js";

type KeyRead = IrExpr & { kind: "recordKeyGet" };

/** The program's own functions: the compiler's helpers read keys they have just listed. */
const isProgramFunction = (name: string): boolean => !name.startsWith("%") || /^%(fn|m\d|init)/.test(name);

export function guardMissingKeys(mod: IrModule): IrModule {
  const unions = new Map(mod.unions?.map((u) => [u.id, u]) ?? []);
  const throws = (e: KeyRead): boolean => {
    if (e.miss !== undefined || e.missNaN === true) return false;
    if (e.type.kind === "union") return !unions.get(e.type.unionId)?.arms.some((arm) => arm.kind === "undefinedT");
    return e.type.kind !== "dyn" && e.type.kind !== "f64" && e.type.kind !== "jsval";
  };
  const helpers = new Map<string, IrFunction>();
  const helperOf = (e: KeyRead): string => {
    const key = `${e.shapeId}|${e.overflowOnly === true ? 1 : 0}|${typeKey(e.type)}`;
    const known = helpers.get(key);
    if (known) return known.name;
    const name = `%rec.keyRead.${helpers.size}`;
    helpers.set(key, readFunction(name, e));
    return name;
  };
  const guarded = (e: IrExpr): IrExpr =>
    e.kind === "recordKeyGet" && throws(e)
      ? { kind: "call", callee: helperOf(e), args: [e.obj, e.key], type: e.type, loc: e.loc }
      : e;
  let changed = false;
  const functions = mod.functions.map((fn) => {
    if (!isProgramFunction(fn.name)) return fn;
    const body = transformStmtList(fn.body, { expr: guarded, stmt: (s) => s });
    if (body === fn.body) return fn;
    changed = true;
    return { ...fn, body };
  });
  return changed ? { ...mod, functions: [...functions, ...helpers.values()] } : mod;
}

function readFunction(name: string, e: KeyRead): IrFunction {
  const loc: SrcLoc = e.loc;
  const record: IrType = { kind: "record", shapeId: e.shapeId };
  const params = [{ localId: "r.0", name: "r", type: record }, { localId: "k.0", name: "k", type: STRING }];
  const key: IrExpr = { kind: "varRef", localId: "k.0", type: STRING, loc };
  const text = (value: string): IrExpr => ({ kind: "strLit", value, type: STRING, loc });
  const join = (left: IrExpr, right: IrExpr): IrExpr => ({ kind: "strConcat", left, right, type: STRING, loc });
  const miss: IrExpr = {
    kind: "libCall", fn: "error.nodeThrow", type: e.type, loc,
    args: [{ kind: "numLit", value: 1, type: { kind: "f64" }, loc }, text(""),
      join(join(text("the record has no key '"), key), text("' (its value type cannot hold undefined)"))],
  };
  const value: IrExpr = { ...e, obj: { kind: "varRef", localId: "r.0", type: record, loc }, key, miss };
  return {
    name, params, returnType: e.type,
    locals: params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })),
    body: [{ kind: "return", value, loc }], loc,
  };
}
