// The compiler's own error messages built from their shared parts (composed-messages.ts): the same text byte for byte,
// in parts every message of the family shares, and a Node-coded throw left whole.
import { describe, expect, it } from "vitest";
import { getterAlone, methodAssignment } from "../../frontend/lowering/class-key-tables.js";
import type { IrExpr, IrFunction, IrModule, IrStmt } from "../../ir/ir.js";
import { composeErrorMessages } from "./composed-messages.js";

const loc = { file: "main.ts", start: 0, end: 0 };
const str = (value: string): IrExpr => ({ kind: "strLit", value, type: { kind: "string" }, loc });
const thrown = (fn: "error.new" | "error.nodeThrow", message: IrExpr): IrStmt => ({ kind: "throw", value: (fn === "error.nodeThrow"
  ? { kind: "libCall", fn, args: [{ kind: "numLit", value: 1, type: { kind: "f64" }, loc }, str(""), message], type: { kind: "void" }, loc }
  : { kind: "libCall", fn, args: [message], type: { kind: "object", className: "%TypeError" }, loc }) as IrExpr, loc });
const module = (...body: IrStmt[]): IrModule => ({ functions: [{ name: "f", params: [], locals: [], returnType: { kind: "void" }, body, loc } as IrFunction] }) as unknown as IrModule;

/** The message of the first statement's error, as its literal parts. */
function parts(mod: IrModule, at = 0): string[] {
  const statement = mod.functions[0]!.body[at] as Extract<IrStmt, { kind: "throw" }>;
  const call = statement.value as Extract<IrExpr, { kind: "libCall" }>;
  const message = call.fn === "error.nodeThrow" ? call.args[2]! : call.args[0]!;
  const leaves = (e: IrExpr): string[] => e.kind === "strConcat" ? [...leaves(e.left), ...leaves(e.right)] : e.kind === "strLit" ? [e.value] : ["?"];
  return leaves(message);
}

describe("composeErrorMessages", () => {
  it("builds a method's refusal from the sentence's pieces and the names", () => {
    const text = methodAssignment("glow", "Lamp").join("");
    const out = parts(composeErrorMessages(module(thrown("error.new", str(text)))));
    expect(out.join("")).toBe(text);
    expect(out).toEqual(["assigning '", "glow", "', a method of a compiled ", "Lamp", methodAssignment("", "")[1].slice("', a method of a compiled ".length)]);
  });

  it("splits the tail the key tables append to the key, inside the concatenation", () => {
    const [before, after] = methodAssignment("", "Lamp");
    const key: IrExpr = { kind: "varRef", localId: "key", type: { kind: "string" }, loc };
    const message: IrExpr = { kind: "strConcat", left: { kind: "strConcat", left: str(before), right: key, type: { kind: "string" }, loc }, right: str(after), type: { kind: "string" }, loc };
    const out = parts(composeErrorMessages(module(thrown("error.new", message))));
    expect(out).toEqual(["assigning '", "?", "', a method of a compiled ", "Lamp", after.slice("', a method of a compiled Lamp".length)]);
  });

  it("builds a getter's refusal, whole or as the tail after the key", () => {
    const whole = getterAlone("width", "Box"), tail = whole.slice(whole.indexOf(" of #<"));
    expect(parts(composeErrorMessages(module(thrown("error.new", str(whole)))))).toEqual(["Cannot set property ", "width", " of #<", "Box", "> which has only a getter"]);
    expect(parts(composeErrorMessages(module(thrown("error.new", str(tail)))))).toEqual([" of #<", "Box", "> which has only a getter"]);
  });

  it("builds a union's refusal from the value's description and the sentence", () => {
    const text = "a 'Point' value is not representable in the target union (a value narrowed or asserted past it still held it)";
    expect(parts(composeErrorMessages(module(thrown("error.new", str(text)))))).toEqual(["a 'Point' value", text.slice("a 'Point' value".length)]);
  });

  it("leaves other messages, and every Node-coded throw, whole", () => {
    const mod = module(thrown("error.new", str("something else")), thrown("error.nodeThrow", str(methodAssignment("glow", "Lamp").join(""))));
    expect(composeErrorMessages(mod)).toBe(mod);
  });
});
