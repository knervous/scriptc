/* Every fault a program's modules have when they start, in one run.
 *
 * A module whose top-level code throws ends the start of every module that imports it, so a large program shows one fault
 * per build. SCRIPTC_START_FAULTS=1 on a native build goes on instead: each top-level statement that throws prints
 * `start fault <file>:<line>: <error>` to stderr, and the next one runs. What such a statement would have made is missing
 * afterwards, so later faults can follow from earlier ones, and a program can end early. For finding faults only. */
import { readFileSync } from "node:fs";
import type { IrFunction, IrModule, IrStmt, SrcLoc } from "./ir.js";

/** A `return` ends the initializer, and a local declared here is read by the statements after it. */
const staysWhole = (stmt: unknown): boolean => {
  if (!stmt || typeof stmt !== "object") return false;
  if (Array.isArray(stmt)) return stmt.some(staysWhole);
  const node = stmt as Record<string, unknown>;
  return node["kind"] === "return" || Object.entries(node).some(([key, value]) => key !== "loc" && key !== "type" && staysWhole(value));
};

export function reportStartFaults(mod: IrModule): IrModule {
  if (process.env["SCRIPTC_START_FAULTS"] !== "1") return mod;
  const texts = new Map<string, string>();
  const place = ({ file, start }: SrcLoc): string => {
    if (!texts.has(file)) { try { texts.set(file, readFileSync(file, "utf8")); } catch { texts.set(file, ""); } }
    return `${file.split("/").slice(-4).join("/")}:${texts.get(file)!.slice(0, start).split("\n").length}`;
  };
  const isolated = (fn: IrFunction): IrFunction => {
    const locals = [...fn.locals];
    const body = fn.body.map((stmt, i): IrStmt => {
      if (stmt.kind === "varDecl" || staysWhole(stmt)) return stmt;
      const { loc } = stmt, id = `%fault.${i}`, string = { kind: "string" } as const;
      locals.push({ id, name: "fault", type: { kind: "caught" }, mutable: false });
      return { kind: "tryCatch", tryBody: [stmt], catchLocalId: id, finallyBody: null, loc, catchBody: [{ kind: "exprStmt", loc, expr: {
        kind: "intrinsic", name: "console.error", type: { kind: "void" }, loc,
        args: [{ kind: "strConcat", left: { kind: "strLit", value: `start fault ${place(loc)}: `, type: string, loc },
          right: { kind: "toString", operand: { kind: "varRef", localId: id, type: { kind: "caught" }, loc }, type: string, loc }, type: string, loc }],
      } }] };
    });
    return { ...fn, locals, body };
  };
  return { ...mod, functions: mod.functions.map((fn) => /^%init\.\d+$/.test(fn.name) ? isolated(fn) : fn) };
}
