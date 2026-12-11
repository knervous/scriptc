/* The compiler's own error messages, built from their parts when the error is made.
 *
 * The refusals the compiler writes into a program name a member, a class or a type inside a long fixed sentence ("assigning
 * 'x', a method of a compiled C instance, through an untyped reference is not supported yet (…)"), and a program with a
 * thousand classes held one immortal string literal per message: a 24-byte header and the whole sentence each. Here such
 * a message is the concatenation of the sentence's fixed pieces, which every message shares, and its names, which are
 * mostly literals of the program already. The text is the same byte for byte; it is put together when the error is
 * constructed, on the path that throws it.
 *
 * Only `error.new` messages: a Node-coded throw (error.nodeThrow) whose arguments are all literals is a shape that the
 * borrowing and map-entry proofs look for, so its messages stay whole. */
import { getterAlone, methodAssignment } from "../../frontend/lowering/class-key-tables.js";
import type { IrExpr, IrFunction, IrModule, SrcLoc } from "../../ir/ir.js";
import { everyStmtList, transformStmtList, withStructureSharing } from "../../ir/traverse.js";

/** A message family: its fixed pieces, with one name between each two of them. */
type Family = readonly string[];

const NAME = "\u0000", CLASS = "\u0001";
const pieces = (text: string): Family => text.split(/[\u0000\u0001]/);

const FAMILIES: readonly Family[] = [
  // The whole refusal of a method assigned through an untyped reference, then its tail (the key tables put the key in
  // front of it at run time).
  pieces(methodAssignment(NAME, CLASS).join("")),
  pieces(methodAssignment("", CLASS)[1]),
  // An accessor with no setter, assigned through an untyped reference; then the tail the key tables append to the key.
  pieces(getterAlone(NAME, CLASS)),
  pieces(getterAlone(NAME, CLASS).slice(getterAlone(NAME, CLASS).indexOf(NAME) + 1)),
  // A union slot that met a value none of its arms holds (the value's description first, a source site after).
  ["", " is not representable in the target union (a value narrowed or asserted past it still held it)", ""],
];

/** The parts of `text` in `family` (each fixed piece and each name, empty ones left out), or null when it is not one of
 * the family's messages. */
function partsOf(text: string, family: Family): string[] | null {
  const [first, ...rest] = family;
  if (!text.startsWith(first!)) return null;
  const parts: string[] = [first!];
  let at = first!.length;
  for (let i = 0; i < rest.length; i++) {
    const piece = rest[i]!, last = i === rest.length - 1;
    const found = last ? (piece === "" ? text.length : text.endsWith(piece) ? text.length - piece.length : -1) : text.indexOf(piece, at);
    if (found < at || (piece === "" && !last)) return null;
    parts.push(text.slice(at, found), piece);
    at = found + piece.length;
  }
  return at === text.length ? parts.filter((part) => part !== "") : null;
}

/** `text` as the concatenation of its parts, or null when it is none of the families' messages. */
function composed(text: string, loc: SrcLoc): IrExpr | null {
  for (const family of FAMILIES) {
    const parts = partsOf(text, family);
    if (parts === null || parts.length < 2) continue;
    const literal = (value: string): IrExpr => ({ kind: "strLit", value, type: { kind: "string" }, loc });
    return parts.slice(1).reduce<IrExpr>((left, part) => ({ kind: "strConcat", left, right: literal(part), type: { kind: "string" }, loc }), literal(parts[0]!));
  }
  return null;
}

/** A message expression with each of its literals that is a family's message built from parts. */
function composedMessage(message: IrExpr): IrExpr {
  if (message.kind === "strLit") return composed(message.value, message.loc) ?? message;
  if (message.kind !== "strConcat") return message;
  const left = composedMessage(message.left), right = composedMessage(message.right);
  return left === message.left && right === message.right ? message : { ...message, left, right };
}

/** The message an `error.new` would build from parts instead, or null when it has none of the families' messages. */
function recomposed(expression: IrExpr): IrExpr | null {
  if (expression.kind !== "libCall" || expression.fn !== "error.new" && expression.fn !== "error.newOptions" || !expression.args[0]) return null;
  const message = composedMessage(expression.args[0]);
  return message === expression.args[0] ? null : message;
}

/** The module with the compiler's own error messages built from parts. A function without such a message is kept as it
 * is (a read-only walk finds them), and a rewritten one shares the subtrees it does not change. */
export function composeErrorMessages(mod: IrModule): IrModule {
  let changed = false;
  const functions = mod.functions.map((fn): IrFunction => {
    if (everyStmtList(fn.body, { stmt: () => true, expr: (expression) => recomposed(expression) === null })) return fn;
    changed = true;
    return { ...fn, body: withStructureSharing(() => transformStmtList(fn.body, {
      stmt: (statement) => statement,
      expr: (expression) => {
        const message = recomposed(expression);
        return message === null ? expression : { ...expression, args: [message, ...(expression as Extract<IrExpr, { kind: "libCall" }>).args.slice(1)] } as IrExpr;
      },
    })) };
  });
  return changed ? { ...mod, functions } : mod;
}
