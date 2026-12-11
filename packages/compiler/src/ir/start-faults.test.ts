import { afterEach, expect, it, vi } from "vitest";
import type { IrFunction, IrModule, IrStmt } from "./ir.js";
import { reportStartFaults } from "./start-faults.js";

afterEach(() => vi.unstubAllEnvs());

const loc = { file: "/a/b/c/d/mod.ts", start: 0, end: 0 };
const call: IrStmt = { kind: "exprStmt", expr: { kind: "call", callee: "f", args: [], type: { kind: "void" }, loc }, loc };
const leave: IrStmt = { kind: "if", cond: { kind: "boolLit", value: true, type: { kind: "bool" }, loc }, then: [{ kind: "return", value: null, loc }], else_: null, loc };
const fn = (name: string): IrFunction => ({ name, params: [], returnType: { kind: "void" }, locals: [], body: [leave, call, call], loc });
const mod = { functions: [fn("%init.0"), fn("f")] } as unknown as IrModule;

it("changes nothing without the switch", () => {
  expect(reportStartFaults(mod)).toBe(mod);
});

it("goes on after each top-level statement of a module, and leaves returns and other functions alone", () => {
  vi.stubEnv("SCRIPTC_START_FAULTS", "1");
  const [init, other] = reportStartFaults(mod).functions;
  expect(init!.body.map((stmt) => stmt.kind)).toEqual(["if", "tryCatch", "tryCatch"]);
  expect(init!.locals).toHaveLength(2);
  expect(other).toBe(mod.functions[1]);
});
