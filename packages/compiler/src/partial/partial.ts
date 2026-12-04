/* Partial builds (docs/profile-pipeline.md, "Migration assistant", step 7): a refusal fences the smallest piece of
 * code that holds it, never its module and never the build.
 *
 * compile() with `partial` set runs the build; when it refuses, each refusal's location is mapped to the innermost
 * function-like declaration around it (a function, method, accessor, constructor, or arrow function), whose body is
 * rewritten to throw an SC-coded error. A refusal outside any function fences its top-level statement instead (a
 * variable keeps its name, its initializer becomes undefined; a class keeps its name, constructing it throws; any other
 * statement is dropped). The build runs again, through the checker's file shadow (frontend/program.ts
 * setSourceRewrite), until it passes, nothing new can be fenced, or MAX_ROUNDS is reached. The sources are untouched.
 *
 * A fence keeps the text's length and line count (its replacement is padded with spaces and the span's line breaks, or
 * a shorter replacement is used when the full one does not fit), so every offset and line in a fenced file still
 * matches the file on disk: the profile's sites, the IR's locations, and the next round's refusals. Only a fence that
 * fits neither way shifts what follows it. The result carries every fence: what was fenced, where, and the refusal that
 * caused it, and each fenced file's text as compiled. */
import { resolve } from "node:path";
import { parseSourceFile } from "../frontend/ts7/source-parser-node.js";
import { walkPreorder } from "../frontend/ts7/ast.js";
import { SyntaxKind } from "../frontend/ts7/enums.js";
import type { ScrDiagnostic } from "../diagnostics/diagnostic.js";

const MAX_ROUNDS = 8;

export interface PartialFence {
  file: string;
  line: number;
  /** In a bundle: the module the fenced code came from (esbuild's `// <path>` comment before it). */
  module?: string;
  /** What was fenced: the function's or class's name, or the statement's first line. */
  name: string;
  kind: "function" | "class" | "variable" | "statement";
  code: string;
  message: string;
}

interface AnyNode { readonly kind: number; readonly pos: number; readonly end: number; getStart(): number; getText(): string; readonly parent: AnyNode | undefined; readonly [field: string]: any }

const FUNCTION_KINDS = new Set<number>([
  SyntaxKind.FunctionDeclaration, SyntaxKind.FunctionExpression, SyntaxKind.ArrowFunction, SyntaxKind.MethodDeclaration,
  SyntaxKind.Constructor, SyntaxKind.GetAccessor, SyntaxKind.SetAccessor,
]);
const lineOf = (text: string, at: number): number => text.slice(0, at).split("\n").length;
const kindOf = (file: string): "ts" | "tsx" | "js" | "jsx" => (/\.tsx$/.test(file) ? "tsx" : /\.jsx$/.test(file) ? "jsx" : /\.[cm]?js$/.test(file) ? "js" : "ts");

/** `replacement` laid over `original` so the text keeps its length and line count: the replacement, then the rest of
 * the span as spaces with as many line breaks as the span had. Every offset and line after a fence (the profile's
 * sites, the IR's locations, a later round's refusals) then still matches the file on disk. Answers null when the
 * replacement does not fit. */
function fit(original: string, replacement: string): string | null {
  const breaks = (original.match(/\n/g) ?? []).length;
  const room = original.length - replacement.length;
  if (replacement.includes("\n") || room < breaks) return null;
  return replacement + "\n".repeat(breaks) + " ".repeat(room - breaks);
}

/** The module of a bundle that holds `offset`: the path in the last esbuild `// <path>` comment line before it. */
function moduleAt(text: string, offset: number): { module?: string } {
  const re = /^\/\/ (\S+\.(?:[cm]?js|[cm]?ts|jsx|tsx))$/gm;
  let last: string | undefined;
  for (let m = re.exec(text); m && m.index < offset; m = re.exec(text)) last = m[1];
  return last === undefined ? {} : { module: last };
}

/** The throw a fenced body runs: an Error naming the refusal, the place, and that a partial build fenced it. */
const throwOf = (code: string, file: string, line: number): string =>
  `throw new Error(${JSON.stringify(`${code}: fenced by a partial build (${file.replace(/.*node_modules\//, "")}:${line}); the compiler refused this code`)})`;

/** A fence: the span it replaces, its replacement, and a shorter one that says less for a span the full one does not
 * fit (fit below). */
interface Fence { start: number; end: number; with: string; short: string; fence: PartialFence }

/** One fence for the refusal at `offset` in `text`: the replaced span and its replacement, or null (no place to fence,
 * or the place is already fenced). */
function fenceAt(file: string, text: string, sf: AnyNode, offset: number, code: string, message: string): Fence | null {
  let fn: AnyNode | null = null;
  let top: AnyNode | null = null;
  walkPreorder(sf as never, (node) => {
    const n = node as unknown as AnyNode;
    if (n.kind === SyntaxKind.SourceFile) return;
    if (offset < n.getStart() || offset >= n.end) return "skip";
    if (n.parent?.kind === SyntaxKind.SourceFile) top = n;
    if (FUNCTION_KINDS.has(n.kind) && n.body) fn = n;
  });
  const line = lineOf(text, offset);
  const module = moduleAt(text, offset);
  const nameOf = (n: AnyNode): string => (n.name?.getText?.() ?? (n.kind === SyntaxKind.Constructor ? "constructor" : "(anonymous)"));
  const f = fn as AnyNode | null;
  if (f) {
    const body = f.body as AnyNode;
    const thrown = throwOf(code, file, line);
    // Already fenced (a later round refusing the fence itself): nothing smaller to do.
    if (/fenced by a partial build|SC\d{4} fenced/.test(body.getText())) return null;
    const block = body.kind === SyntaxKind.Block;
    const replacement = block ? `{ ${thrown}; }` : `(() => { ${thrown}; })()`;
    const short = block ? `{throw new Error("${code} fenced")}` : `(()=>{throw new Error("${code} fenced")})()`;
    return { start: body.getStart(), end: body.end, with: replacement, short, fence: { file, line, ...module, name: nameOf(f), kind: "function", code, message } };
  }
  const t = top as AnyNode | null;
  if (!t) return null;
  const first = t.getText().split("\n")[0]!.slice(0, 80);
  if (t.kind === SyntaxKind.ClassDeclaration && t.name) {
    const name = t.name.getText();
    const exp = /^export\s/.test(t.getText()) ? "export " : "";
    return { start: t.getStart(), end: t.end, with: `${exp}class ${name} { constructor() { ${throwOf(code, file, line)}; } }`, short: `${exp}class ${name}{constructor(){throw new Error("${code} fenced")}}`,
      fence: { file, line, ...module, name, kind: "class", code, message } };
  }
  if (t.kind === SyntaxKind.VariableStatement) {
    // Each declarator keeps its name (other code still refers to it); the initializers go.
    const list = t.declarationList as AnyNode;
    const keyword = /^(\s*export\s+)?(const|let|var)\b/.exec(t.getText());
    const names = (list.declarations as AnyNode[]).map((d) => d.name.getText());
    const kw = keyword?.[2] === "const" ? "let" : keyword?.[2] ?? "var";
    const decl = `${keyword?.[1] ?? ""}${kw} ${names.map((nm) => (/^[\w$]+$/.test(nm) ? nm : `${nm} = {}`)).join(", ")};`;
    return { start: t.getStart(), end: t.end, with: `${decl} /* fenced by a partial build: ${code} */`, short: decl,
      fence: { file, line, ...module, name: names.join(", "), kind: "variable", code, message } };
  }
  return { start: t.getStart(), end: t.end, with: `/* fenced by a partial build: ${code} */;`, short: ";", fence: { file, line, ...module, name: first, kind: "statement", code, message } };
}

/** Runs `build` until it passes with the refused code fenced. `build` compiles with the given rewrite installed (the
 * caller composes it with any rewrite of its own). */
export async function buildPartial<R extends { ok: boolean; diagnostics?: ScrDiagnostic[] }>(
  build: (rewrite: ((path: string, text: string) => string | undefined) | null) => Promise<R>,
  readText: (path: string) => string,
): Promise<{ result: R; fences: PartialFence[]; rounds: number; texts: Map<string, string> }> {
  const texts = new Map<string, string>();
  const fences: PartialFence[] = [];
  const rewrite = (path: string): string | undefined => texts.get(resolve(path));
  let result = await build(null);
  let rounds = 1;
  while (!result.ok && rounds < MAX_ROUNDS) {
    const byFile = new Map<string, Fence[]>();
    // One parse per file per round (a bundle is megabytes and may hold many refusals).
    const parsed = new Map<string, AnyNode>();
    for (const d of result.diagnostics ?? []) {
      // Only refusals of the source are fenced (SC1xxx: TypeScript not yet supported; SC2xxx: types the compiler cannot
      // compile). TypeScript errors, toolchain and target failures, and internal errors stay errors: fencing them would
      // hide a broken program, a broken install, or a compiler bug.
      if (!/^SC[12]\d{3}$/.test(d.code) || !d.loc?.file || typeof d.loc.start !== "number") continue;
      const file = resolve(d.loc.file);
      const text = texts.get(file) ?? readText(file);
      let sf = parsed.get(file);
      if (!sf) { sf = parseSourceFile(file, text, kindOf(file)) as unknown as AnyNode; parsed.set(file, sf); }
      const f = fenceAt(file, text, sf, d.loc.start, d.code, d.message);
      if (!f) continue;
      const list = byFile.get(file) ?? [];
      // One fence per span: a second refusal inside the same body shares it.
      if (!list.some((x) => x.start <= f.start && f.end <= x.end)) {
        for (let k = list.length - 1; k >= 0; k--) if (f.start <= list[k]!.start && list[k]!.end <= f.end) list.splice(k, 1);
        list.push(f);
      }
      byFile.set(file, list);
    }
    if (byFile.size === 0) break;
    for (const [file, list] of byFile) {
      let text = texts.get(file) ?? readText(file);
      for (const f of list.sort((a, b) => b.start - a.start)) {
        const span = text.slice(f.start, f.end);
        text = text.slice(0, f.start) + (fit(span, f.with) ?? fit(span, f.short) ?? f.with) + text.slice(f.end);
        fences.push(f.fence);
      }
      texts.set(file, text);
    }
    result = await build(rewrite);
    rounds++;
  }
  return { result, fences, rounds, texts };
}
