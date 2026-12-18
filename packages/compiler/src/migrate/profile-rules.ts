/* Typed edits from a run (docs/profile-pipeline.md, "Migration assistant", step 6): a parameter that project-gen saw
 * hold one primitive kind on every call it observed gets that type, as an annotation in TypeScript and as a JSDoc
 * `@param` in JavaScript (which the compiler reads as the parameter's type).
 *
 * These are assume edits: a run shows what the program did, not every call it can make, so each names its assumption
 * (every call passes that kind) and has no exact form. planMigration type-checks them like the rules' edits; at the
 * exact level they are listed as needing the assume level. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSourceFile } from "../frontend/ts7/source-parser-node.js";
import { walkPreorder } from "../frontend/ts7/ast.js";
import { SyntaxKind } from "../frontend/ts7/enums.js";
import type { MigrationEdit } from "./rules.js";

/** A decided param site (profile/project-gen.ts DecidedSite): the function's span, the parameter's index and name, and
 * the kind it always saw. `declaredIn`: the declaration file beside the JavaScript that gives the type instead. */
export interface ObservedParam { file: string; start: number; end: number; index?: number; param?: string; kind: string; type?: string; declaredIn?: string }

interface AnyNode { readonly kind: number; readonly pos: number; readonly end: number; getStart(): number; getText(): string; readonly parent: AnyNode | undefined; readonly [field: string]: any }

const TYPE_OF: Record<string, string> = { int32: "number", number: "number", string: "string", boolean: "boolean" };
const FUNCTION_KINDS = new Set<number>([SyntaxKind.FunctionDeclaration, SyntaxKind.FunctionExpression, SyntaxKind.ArrowFunction, SyntaxKind.MethodDeclaration]);
const lineOf = (text: string, at: number): number => text.slice(0, at).split("\n").length;
const kindOf = (file: string): "ts" | "tsx" | "js" | "jsx" => (/\.tsx$/.test(file) ? "tsx" : /\.jsx$/.test(file) ? "jsx" : /\.(ts|mts|cts)$/.test(file) ? "ts" : "js");

/** The edits for `sites` (paths relative to `root`). `published`: the sites are a package's parameters, typed by what it
 * publishes (published-rules.ts), in its installed files; those edits go to an overlay, never into the package. Or they are
 * a local module's, typed by the declaration file beside it. A generated bundle (esbuild's module comments) gets none:
 * its types belong in the sources it is built from. */
export function profileParamEdits(root: string, sites: readonly ObservedParam[], readText: (file: string) => string = (f) => readFileSync(f, "utf8"), published = false): MigrationEdit[] {
  const rule = published ? "param-type-published" : "param-type-from-run";
  const byFile = new Map<string, ObservedParam[]>(), declaredIn = new Map<string, string>();
  for (const s of sites) {
    if (s.kind !== "param" || s.index === undefined || !s.param || !s.type || !TYPE_OF[s.type]) continue;
    const file = resolve(root, s.file);
    if ((!published && /[\\/]node_modules[\\/]/.test(file)) || /\.d\.[cm]?ts$/.test(file)) continue;
    const l = byFile.get(file) ?? []; l.push(s); byFile.set(file, l);
    if (s.declaredIn) declaredIn.set(file, s.declaredIn);
  }
  const edits: MigrationEdit[] = [];
  for (const [file, list] of byFile) {
    let text: string;
    try { text = readText(file); } catch { continue; }
    if (/^\/\/ (?:\S*[\\/])?node_modules[\\/]/m.test(text)) continue;
    const ts = kindOf(file) === "ts" || kindOf(file) === "tsx";
    const sf = parseSourceFile(file, text, kindOf(file)) as unknown as AnyNode;
    const fns = new Map<string, AnyNode>();
    walkPreorder(sf as never, (node) => {
      const n = node as unknown as AnyNode;
      if (FUNCTION_KINDS.has(n.kind)) fns.set(`${n.getStart()}:${n.end}`, n);
    });
    const byFn = new Map<AnyNode, { p: AnyNode; type: string }[]>();
    for (const s of list) {
      const fn = fns.get(`${s.start}:${s.end}`);
      const p = (fn?.parameters?.nodes as AnyNode[] | undefined)?.[s.index!];
      // A plain named parameter without a type of its own (a rest or destructured one, or `this`, is left as it is).
      if (!fn || !p || p.type || p.dotDotDotToken || p.name?.kind !== SyntaxKind.Identifier || p.name.getText() !== s.param) continue;
      const l = byFn.get(fn) ?? []; l.push({ p, type: TYPE_OF[s.type!]! }); byFn.set(fn, l);
    }
    const declared = declaredIn.get(file), source = declared ? `from ${declared}` : published ? "from the package's published types" : "from the run";
    const grounds = declared ? `${declared} says so` : published ? "its published types say so" : "the run saw nothing else";
    for (const [fn, ps] of byFn) {
      const name = fn.name?.getText?.() ?? "(anonymous)";
      const assumption = `every call of '${name}' passes ${ps.map(({ p, type }) => `a ${type} to '${p.name.getText()}'`).join(" and ")} (${grounds})`;
      if (ts) {
        for (const { p, type } of ps) {
          const at = p.questionToken ? p.questionToken.end : p.name.end;
          edits.push({ rule, level: "assume", file, start: at, end: at, text: `: ${type}`, line: lineOf(text, at),
            summary: `'${p.name.getText()}' in '${name}' is typed ${type}, ${source}`, assumption });
        }
        continue;
      }
      // JavaScript: one JSDoc block before a function declaration or method that has none (an expression's JSDoc
      // belongs to the statement around it, which is not this rule's to place).
      if (fn.kind !== SyntaxKind.FunctionDeclaration && fn.kind !== SyntaxKind.MethodDeclaration) continue;
      const at = fn.getStart();
      const lineStart = text.lastIndexOf("\n", at - 1) + 1;
      const before = text.slice(0, at).trimEnd();
      if (before.endsWith("*/")) {
        // One that has a comment keeps it: each type goes at its parameter, unless the comment types the function itself
        // or that parameter.
        const doc = before.slice(before.lastIndexOf("/*"));
        if (/@(?:type|overload|template|callback|typedef)\b/.test(doc)) continue;
        for (const { p, type } of ps) {
          const start = p.name.getStart(), param = p.name.getText();
          if (new RegExp(`@param\\s*\\{[^\\n]*\\}\\s*\\[?${param.replace(/\$/g, "\\$")}(?![\\w$])`).test(doc) || text.slice(0, start).trimEnd().endsWith("*/")) continue;
          edits.push({ rule, level: "assume", file, start, end: start, text: `/** @type {${type}} */ `, line: lineOf(text, start), summary: `'${param}' ${type} in '${name}', ${source} (JSDoc)`, assumption });
        }
        continue;
      }
      const indent = /^[ \t]*/.exec(text.slice(lineStart, at))![0];
      const doc = ps.length === 1 ? `/** @param {${ps[0]!.type}} ${ps[0]!.p.name.getText()} */` : `/**\n${ps.map(({ p, type }) => `${indent} * @param {${type}} ${p.name.getText()}`).join("\n")}\n${indent} */`;
      edits.push({ rule, level: "assume", file, start: at, end: at, text: `${doc}\n${indent}`, line: lineOf(text, at),
        summary: `${ps.map(({ p, type }) => `'${p.name.getText()}' ${type}`).join(", ")} in '${name}', ${source} (JSDoc)`, assumption });
    }
  }
  return edits;
}
