import { afterEach, beforeEach, expect, test } from "vitest";
import type { IrModule } from "../../ir/ir.js";
import { numberShadowsEnabled, planNumberShadows } from "./number-shadows.js";

const DYN = { kind: "dyn" } as const, F64 = { kind: "f64" } as const;
const loc = { file: "a.js", start: 0, end: 0 };
const obj = (className: string) => ({ kind: "varRef", localId: "this.0", type: { kind: "object", className }, loc });
const setField = (className: string, field: string, value: unknown) => ({ kind: "fieldSet", obj: obj(className), className, field, value, loc });
const f64Write = (className: string, field: string) => setField(className, field, { kind: "dynFrom", value: { kind: "numLit", value: 1, type: F64, loc }, type: DYN, loc });
const dynWrite = (className: string, field: string) => setField(className, field, { kind: "varRef", localId: "v.0", type: DYN, loc });

const module = (body: unknown[]): IrModule => ({
  classes: [
    { name: "%m0.Base", fields: [{ name: "x", type: DYN }, { name: "y", type: DYN }, { name: "n", type: F64 }, { name: "%dynProperties", type: DYN }], loc },
    { name: "%m0.Sub", base: "%m0.Base", fields: [{ name: "x", type: DYN }, { name: "y", type: DYN }, { name: "n", type: F64 }, { name: "%dynProperties", type: DYN }, { name: "z", type: DYN }], loc },
    { name: "%TypeError", runtime: true, fields: [{ name: "message", type: DYN }], loc },
  ],
  functions: [{ name: "f", params: [], returnType: { kind: "void" }, locals: [], body, loc }],
} as unknown as IrModule);

let saved: string | undefined;
beforeEach(() => { saved = process.env["SCRIPTC_NO_JS_NUMBER_PATHS"]; });
afterEach(() => { if (saved === undefined) delete process.env["SCRIPTC_NO_JS_NUMBER_PATHS"]; else process.env["SCRIPTC_NO_JS_NUMBER_PATHS"] = saved; });

test("the shadows are on by default and the variable turns them off", () => {
  delete process.env["SCRIPTC_NO_JS_NUMBER_PATHS"];
  expect(numberShadowsEnabled()).toBe(true);
  process.env["SCRIPTC_NO_JS_NUMBER_PATHS"] = "1";
  expect(numberShadowsEnabled()).toBe(false);
});

test("a dyn field some write gives an f64 gets its companions after it, in the declaring class and its subclasses", () => {
  const { mod, shadows } = planNumberShadows(module([f64Write("%m0.Sub", "x"), dynWrite("%m0.Base", "y")]));
  expect([...shadows.keys()].sort()).toEqual(["%m0.Base.x", "%m0.Sub.x"]);
  const names = (c: string) => mod.classes!.find(k => k.name === c)!.fields.map(f => f.name);
  expect(names("%m0.Base")).toEqual(["x", "%num:x", "%st:x", "y", "n", "%dynProperties"]);
  // The subclass keeps the base's layout as its prefix.
  expect(names("%m0.Sub")).toEqual(["x", "%num:x", "%st:x", "y", "n", "%dynProperties", "z"]);
});

test("no f64 write, a typed field, an internal field and a runtime class get no shadow", () => {
  const plain = module([dynWrite("%m0.Base", "x"), f64Write("%m0.Base", "%dynProperties"), f64Write("%TypeError", "message")]);
  const { mod, shadows } = planNumberShadows(plain);
  expect(shadows.size).toBe(0);
  expect(mod).toBe(plain);
});
