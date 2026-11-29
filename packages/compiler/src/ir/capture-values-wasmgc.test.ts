import { expect, test } from "vitest";
import { copyStableCaptures } from "./capture-values-wasmgc.js";
import { DYN, funcOf, type IrExpr, type IrFunction, type IrLocal, type IrModule, type IrStmt } from "./ir.js";

const loc = { file: "known-target.js", start: 0, end: 0 };
const FN = funcOf([], DYN);
const ref = (localId: string): IrExpr => ({ kind: "varRef", localId, type: DYN, loc });
const closure = (fnName: string, captures: string[] = []): IrExpr => ({ kind: "dynFrom", value: { kind: "closure", fnName, captures, type: FN, loc }, type: DYN, loc });
const call = (callee: IrExpr): IrExpr => ({ kind: "dynCall", callee, calleeName: "f", args: [], type: DYN, loc });
const local = (id: string, extra: Partial<IrLocal> = {}): IrLocal => ({ id, name: id.split(".")[0]!, type: DYN, mutable: false, ...extra });
const fn = (name: string, body: IrStmt[], locals: IrLocal[], captures: IrLocal[] = []): IrFunction => ({
  name, params: [], returnType: DYN, locals: [...captures, ...locals], body, loc,
  ...(captures.length ? { captures: captures.map((l) => ({ localId: l.id, name: l.name, type: l.type })) } : {}),
});
const mod = (functions: IrFunction[]): IrModule => ({ irVersion: 1, sourceFile: "known-target.js", functions, classes: [], records: [], unions: [], globals: [], entry: "outer" } as unknown as IrModule);
const targets = (m: IrModule, name: string): (string | undefined)[] => {
  const out: (string | undefined)[] = [];
  const visit = (v: unknown): void => {
    if (!v || typeof v !== "object") return;
    if ((v as { kind?: string }).kind === "dynCall") out.push((v as { knownTarget?: string }).knownTarget);
    for (const x of Object.values(v)) visit(x);
  };
  visit(m.functions.find((f) => f.name === name)!.body);
  return out;
};

test("a call through a captured const closure binding names its function", () => {
  const sync = local("sync.0", { boxed: true });
  const outer = fn("outer", [
    { kind: "varDecl", localId: "sync.0", init: closure("%sync"), loc },
    { kind: "varDecl", localId: "use.0", init: closure("%use", ["sync.0"]), loc },
    { kind: "exprStmt", expr: call(ref("sync.0")), loc },
    { kind: "return", value: call(ref("use.0")), loc },
  ], [sync, local("use.0")]);
  const use = fn("%use", [{ kind: "return", value: call(ref("sync.0")), loc }], [], [local("sync.0", { boxed: true })]);
  const out = copyStableCaptures(mod([outer, use, fn("%sync", [{ kind: "return", value: null, loc }], [])]));
  expect(targets(out, "outer")).toEqual(["%sync", "%use"]);
  expect(targets(out, "%use")).toEqual(["%sync"]);
});

test("a binding that can hold two closures, or is written again, names none", () => {
  const outer = fn("outer", [
    { kind: "varDecl", localId: "pick.0", init: closure("%a"), loc },
    { kind: "assign", localId: "pick.0", value: closure("%b"), loc },
    { kind: "varDecl", localId: "run.0", init: closure("%run", ["pick.0"]), loc },
    { kind: "varDecl", localId: "other.0", init: closure("%run", ["first.0"]), loc },
    { kind: "return", value: call(ref("pick.0")), loc },
  ], [local("pick.0", { boxed: true, mutable: true }), local("first.0", { boxed: true }), local("run.0"), local("other.0")]);
  const run = fn("%run", [{ kind: "return", value: call(ref("pick.0")), loc }], [], [local("pick.0", { boxed: true, mutable: true })]);
  const out = copyStableCaptures(mod([outer, run, fn("%a", [], []), fn("%b", [], [])]));
  expect(targets(out, "outer")).toEqual([undefined]);
  expect(targets(out, "%run")).toEqual([undefined]);
});
