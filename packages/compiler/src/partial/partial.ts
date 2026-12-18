/* Partial builds (docs/profile-pipeline.md, "Migration assistant", step 7): a refusal fences the smallest piece of
 * code that holds it, never its module and never the build.
 *
 * compile() with `partial` set runs the build; when it refuses, each refusal's location is mapped to the innermost
 * function-like declaration around it (a function, method, accessor, constructor, or arrow function), whose body is
 * rewritten to throw an SC-coded error; inside that body, the innermost block around the refusal (an `if` branch, a
 * loop body, a `try` block) is rewritten instead, so the function's other paths keep running. A refusal left in a
 * fenced function's signature fences the function whole. A refusal outside any function fences its top-level statement instead (a
 * variable keeps its name, its initializer becomes undefined; a class keeps its name, constructing it throws; any other
 * statement is dropped). The build runs again, through the checker's file shadow (frontend/program.ts
 * setSourceRewrite), until it passes, nothing new can be fenced, or the round limit (maxRounds) is reached. The sources
 * are untouched. A fence can change what the checker infers elsewhere; a TypeScript error the first round did not
 * report is the fences' doing and is fenced the same way, while the program's own stay errors.
 *
 * A fence keeps the text's length and line count (its replacement is padded with spaces and the span's line breaks, or
 * a shorter replacement is used when the full one does not fit), so every offset and line in a fenced file still
 * matches the file on disk: the profile's sites, the IR's locations, and the next round's refusals. Only a fence that
 * fits neither way shifts what follows it. The result carries every fence: what was fenced, where, and the refusal that
 * caused it, and each fenced file's text as compiled. */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { sourceTextPath } from "../frontend/browser-target.js";
import { parseSourceFile } from "../frontend/ts7/source-parser-node.js";
import { walkPreorder } from "../frontend/ts7/ast.js";
import { SyntaxKind } from "../frontend/ts7/enums.js";
import type { ScrDiagnostic } from "../diagnostics/diagnostic.js";

/** The rounds a partial build runs at most: 8, or SCRIPTC_PARTIAL_MAX_ROUNDS (a large program whose refusals cascade, a
 * fenced declaration's readers refused in the next round, can need more). */
const maxRounds = (): number => {
  const n = Number(process.env["SCRIPTC_PARTIAL_MAX_ROUNDS"]);
  return Number.isInteger(n) && n > 0 ? n : 8;
};

export interface PartialFence {
  file: string;
  line: number;
  /** In a bundle: the module the fenced code came from (esbuild's `// <path>` comment before it). */
  module?: string;
  /** What was fenced: the function's or class's name, a block's function and the first line of its statement, or the
   * statement's first line. */
  name: string;
  kind: "function" | "block" | "class" | "variable" | "statement";
  code: string;
  message: string;
}

interface AnyNode { readonly kind: number; readonly pos: number; readonly end: number; getStart(): number; getText(): string; readonly parent: AnyNode | undefined; readonly [field: string]: any }

const FUNCTION_KINDS = new Set<number>([
  SyntaxKind.FunctionDeclaration, SyntaxKind.FunctionExpression, SyntaxKind.ArrowFunction, SyntaxKind.MethodDeclaration,
  SyntaxKind.Constructor, SyntaxKind.GetAccessor, SyntaxKind.SetAccessor,
]);
/** The declarations that name the function expression or arrow they hold. */
const NAMING_PARENTS = new Set<number>([SyntaxKind.VariableDeclaration, SyntaxKind.PropertyAssignment, SyntaxKind.PropertyDeclaration]);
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
  `throw new Error(${JSON.stringify(`${code}: fenced by a partial build (${sourceTextPath(file).replace(/.*node_modules\//, "")}:${line}); the compiler refused this code`)})`;

/** A fence: the span it replaces, its replacement, and a shorter one that says less for a span the full one does not
 * fit (fit below). */
interface Fence { start: number; end: number; with: string; short: string; fence: PartialFence }

/** One fence for the refusal at `offset` in `text`: the replaced span and its replacement, or null (no place to fence,
 * or the place is already fenced). */
function fenceAt(file: string, text: string, sf: AnyNode, offset: number, code: string, message: string): Fence | null {
  const fns: AnyNode[] = [];
  // Blocks around the refusal that are not a function's body (an `if` branch, a loop body, a `try` block), outermost
  // first.
  const blocks: AnyNode[] = [];
  let top: AnyNode | null = null;
  walkPreorder(sf as never, (node) => {
    const n = node as unknown as AnyNode;
    if (n.kind === SyntaxKind.SourceFile) return;
    if (offset < n.getStart() || offset >= n.end) return "skip";
    if (n.parent?.kind === SyntaxKind.SourceFile) top = n;
    if (FUNCTION_KINDS.has(n.kind) && n.body) fns.push(n);
    if (n.kind === SyntaxKind.Block && n.parent !== undefined && !FUNCTION_KINDS.has(n.parent.kind) &&
        n.parent.kind !== SyntaxKind.ClassStaticBlockDeclaration) blocks.push(n);
  });
  // The innermost function whose body is not fenced yet: a refusal of an already fenced function itself (its value
  // passed where its signature cannot go) fences the function around it.
  // (A body is fenced when it is the fence itself, not when a function inside it is.)
  const fenced = (n: AnyNode): boolean => /^(?:\{\s*|\(\(\)\s*=>\s*\{\s*)throw new Error\("SC\d{4}(?:: fenced by a partial build| fenced")/.test((n.body as AnyNode).getText());
  while (fns.length > 0 && fenced(fns[fns.length - 1]!)) {
    const inner = fns.pop()!;
    // A refusal inside the fenced body (not of the function's own value) has nothing smaller to fence.
    const body = inner.body as AnyNode;
    if (offset >= body.getStart() && offset < body.end) return null;
    // A refusal in the signature of a function whose body is fenced (a parameter or result type that cannot be
    // compiled): the function is fenced with its signature, before the class or function around it.
    if (offset < body.getStart()) {
      const whole = signatureFence(file, text, inner, offset, code, message);
      if (whole) return whole;
    }
  }
  const fn: AnyNode | null = fns.length > 0 ? fns[fns.length - 1]! : null;
  const line = lineOf(text, offset);
  const module = moduleAt(text, offset);
  // A function expression or arrow takes the name it is bound to (`const f = () => ...`, `{ f: () => ... }`).
  const bound = (n: AnyNode): string | undefined => (n.parent !== undefined && NAMING_PARENTS.has(n.parent.kind) ? n.parent.name?.getText?.() : undefined);
  const nameOf = (n: AnyNode): string => (n.name?.getText?.() ?? bound(n) ?? (n.kind === SyntaxKind.Constructor ? "constructor" : "(anonymous)"));
  const f = fn as AnyNode | null;
  if (f) {
    const body = f.body as AnyNode;
    // A refusal in a block inside the function's body fences that block: it throws when it runs, as the function
    // would have, and the rest of the function (another branch, the code before it) keeps running.
    const inner = blocks.filter((b) => b.getStart() > body.getStart() && b.end <= body.end).pop();
    if (inner !== undefined) {
      if (/^\{\s*throw new Error\("SC\d{4}(?:: fenced by a partial build| fenced")/.test(inner.getText())) return null;
      const owner = inner.parent as AnyNode;
      const where = (owner.kind === SyntaxKind.Block ? inner : owner).getText().split("\n")[0]!.slice(0, 80);
      return { start: inner.getStart(), end: inner.end, with: `{ ${throwOf(code, file, line)}; }`, short: `{throw new Error("${code} fenced")}`,
        fence: { file, line, ...module, name: `${nameOf(f)}: ${where}`, kind: "block", code, message } };
    }
    const thrown = throwOf(code, file, line);
    const block = body.kind === SyntaxKind.Block;
    const replacement = block ? `{ ${thrown}; }` : `(() => { ${thrown}; })()`;
    const short = block ? `{throw new Error("${code} fenced")}` : `(()=>{throw new Error("${code} fenced")})()`;
    return { start: body.getStart(), end: body.end, with: replacement, short, fence: { file, line, ...module, name: nameOf(f), kind: "function", code, message } };
  }
  const t = top as AnyNode | null;
  // A type runs nothing: without it, every use of its name is an error.
  if (!t || t.kind === SyntaxKind.InterfaceDeclaration || t.kind === SyntaxKind.TypeAliasDeclaration) return null;
  const first = t.getText().split("\n")[0]!.slice(0, 80);
  if (t.kind === SyntaxKind.ClassDeclaration && t.name) {
    // Its type parameters stay: without them every `Name<T>` elsewhere is a TypeScript error.
    const typeParameters = Array.from((t.typeParameters?.nodes ?? []) as Iterable<AnyNode>);
    const name = t.name.getText() + (typeParameters.length > 0 ? `<${typeParameters.map((p) => p.getText().replace(/\s+/g, " ")).join(", ")}>` : "");
    const exp = /^export\s/.test(t.getText()) ? "export " : "";
    const ts = !/\.[cm]?jsx?$/.test(file);
    const body = (thrown: string): string => `${exp}class ${name} { constructor(${ts ? "...fenced: any[]" : ""}) { ${thrown}; }${ts ? fencedMembers(t) : ""} }`;
    return { start: t.getStart(), end: t.end, with: body(throwOf(code, file, line)), short: body(`throw new Error("${code} fenced")`),
      fence: { file, line, ...module, name: t.name.getText(), kind: "class", code, message } };
  }
  if (t.kind === SyntaxKind.VariableStatement) {
    // Each declarator keeps its name (other code still refers to it); the initializers go.
    const list = t.declarationList as AnyNode;
    const keyword = /^(\s*export\s+)?(const|let|var)\b/.exec(t.getText());
    const names = (list.declarations.nodes as AnyNode[]).map((d) => d.name.getText());
    const kw = keyword?.[2] === "const" ? "let" : keyword?.[2] ?? "var";
    // In TypeScript each is declared `any`: without a type, a strict project refuses the name itself (an implicit any).
    const declare = (type: string): string => `${keyword?.[1] ?? ""}${kw} ${names.map((nm) => (/^[\w$]+$/.test(nm) ? `${nm}${type}` : `${nm}${type} = {}`)).join(", ")};`;
    const decl = declare(/\.[cm]?jsx?$/.test(file) ? "" : ": any");
    return { start: t.getStart(), end: t.end, with: `${decl} /* fenced by a partial build: ${code} */`, short: decl.length <= t.end - t.getStart() ? decl : declare(""),
      fence: { file, line, ...module, name: names.join(", "), kind: "variable", code, message } };
  }
  return { start: t.getStart(), end: t.end, with: `/* fenced by a partial build: ${code} */;`, short: ";", fence: { file, line, ...module, name: first, kind: "statement", code, message } };
}

/** The members of a fenced TypeScript class, typed `any`, so that its subclasses and the code that reads them still
 * type-check. Private members, computed names and later overloads are left out. */
function fencedMembers(cls: AnyNode): string {
  const seen = new Set<string>();
  let out = "";
  const add = (key: string, text: string): void => { if (!seen.has(key)) { seen.add(key); out += ` ${text}`; } };
  for (const m of Array.from(cls.members.nodes as Iterable<AnyNode>)) {
    const mods = Array.from((m.modifiers?.nodes ?? []) as Iterable<AnyNode>).map((x) => x.getText());
    if (m.kind === SyntaxKind.Constructor) {
      for (const p of Array.from(m.parameters.nodes as Iterable<AnyNode>)) {
        const own = Array.from((p.modifiers?.nodes ?? []) as Iterable<AnyNode>).map((x) => x.getText());
        if (own.some((x) => /^(public|protected|readonly|override)$/.test(x)) && !own.includes("private")) add(p.name.getText(), `declare ${own.includes("protected") ? "protected " : ""}${p.name.getText()}: any;`);
      }
      continue;
    }
    const name: string | undefined = m.name?.getText?.();
    if (name === undefined || !/^[\w$]+$/.test(name) || mods.includes("private")) continue;
    const on = mods.includes("static") ? "static " : "", access = mods.includes("protected") ? "protected " : "";
    if (m.kind === SyntaxKind.MethodDeclaration) add(on + name, `${access}${on}${name}(...fenced: any[]): any { throw fenced; }`);
    else if (m.kind === SyntaxKind.GetAccessor) add(`${on}${name}`, `${access}${on}get ${name}(): any { throw 0; }`);
    else if (m.kind === SyntaxKind.PropertyDeclaration) add(on + name, `${access}${on}declare ${name}: any;`);
  }
  return out;
}

/** A fence of function `fn` whole: its parameters become one untyped rest parameter, its result type and type
 * parameters go, and its body throws. Its name and its place (a class's member, a declaration, a value) stay, with its
 * modifiers but async (the fence throws when called). Answers null when `fn`'s signature is already fenced. */
function signatureFence(file: string, text: string, fn: AnyNode, offset: number, code: string, message: string): Fence | null {
  const params = Array.from((fn.parameters?.nodes ?? []) as Iterable<AnyNode>);
  if (params.length === 1 && /^\.\.\.fenced\b/.test(params[0]!.getText())) return null;
  const js = /\.[cm]?jsx?$/.test(file);
  const rest = js ? "...fenced" : "...fenced: any[]";
  const result = js ? "" : ": any";
  const line = lineOf(text, offset);
  const module = moduleAt(text, offset);
  const mods = Array.from((fn.modifiers?.nodes ?? []) as Iterable<AnyNode>)
    .filter((m) => m.kind !== SyntaxKind.AsyncKeyword && m.kind !== SyntaxKind.Decorator)
    .map((m) => `${m.getText()} `).join("");
  const name: string | undefined = fn.name?.getText?.();
  const shape = (body: string): string | null => {
    switch (fn.kind) {
      case SyntaxKind.MethodDeclaration: return name === undefined ? null : `${mods}${name}(${rest})${result} ${body}`;
      case SyntaxKind.FunctionDeclaration: return `${mods}function ${name ?? ""}(${rest})${result} ${body}`;
      case SyntaxKind.Constructor: return `${mods}constructor(${rest}) ${body}`;
      case SyntaxKind.GetAccessor: return name === undefined ? null : `${mods}get ${name}()${result} ${body}`;
      case SyntaxKind.SetAccessor: return name === undefined ? null : `${mods}set ${name}(${js ? "fenced" : "fenced: any"}) ${body}`;
      case SyntaxKind.ArrowFunction: return `((${rest})${result} => ${body})`;
      case SyntaxKind.FunctionExpression: return `(function ${name ?? ""}(${rest})${result} ${body})`;
      default: return null;
    }
  };
  const replacement = shape(`{ ${throwOf(code, file, line)}; }`);
  const short = shape(`{throw new Error("${code} fenced")}`);
  if (replacement === null || short === null) return null;
  const bound = fn.parent !== undefined && NAMING_PARENTS.has(fn.parent.kind) ? fn.parent.name?.getText?.() : undefined;
  return { start: fn.getStart(), end: fn.end, with: replacement, short,
    fence: { file, line, ...module, name: name ?? bound ?? (fn.kind === SyntaxKind.Constructor ? "constructor" : "(anonymous)"), kind: "function", code, message } };
}

/** A TypeScript error by its file and message (not its offset: a fence that does not fit shifts what follows it). */
const errorKey = (d: ScrDiagnostic): string => `${d.loc?.file ? resolve(d.loc.file) : ""}\n${d.message}`;

/** The fences of an earlier build, kept in the file SCRIPTC_PARTIAL_KEEP names: each fenced file's text as compiled,
 * while the file on disk is the one it was made from. A large program's rebuild then takes one round instead of one per
 * layer of refusals. A fence the compiler, or an edit in another file, has since made unnecessary stays until the file it
 * is in changes or the kept file is deleted. */
interface KeptFences { errors: string[]; files: { file: string; sha256: string; text: string; fences: PartialFence[] }[] }
const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

function keptFences(path: string | undefined, readText: (path: string) => string): KeptFences {
  const none: KeptFences = { errors: [], files: [] };
  if (!path) return none;
  try {
    const kept = JSON.parse(readFileSync(path, "utf8")) as KeptFences;
    return { errors: kept.errors, files: kept.files.filter((f) => { try { return sha256(readText(f.file)) === f.sha256; } catch { return false; } }) };
  } catch { return none; }
}

/** Runs `build` until it passes with the refused code fenced. `build` compiles with the given rewrite installed (the
 * caller composes it with any rewrite of its own). */
export async function buildPartial<R extends { ok: boolean; diagnostics?: ScrDiagnostic[] }>(
  build: (rewrite: ((path: string, text: string) => string | undefined) | null, texts: ReadonlyMap<string, string>) => Promise<R>,
  readText: (path: string) => string,
): Promise<{ result: R; fences: PartialFence[]; rounds: number; texts: Map<string, string>; refusals: readonly ScrDiagnostic[] }> {
  const texts = new Map<string, string>();
  const fences: PartialFence[] = [];
  const rewrite = (path: string): string | undefined => texts.get(resolve(path));
  const keep = process.env["SCRIPTC_PARTIAL_KEEP"];
  const kept = keptFences(keep, readText);
  for (const f of kept.files) { texts.set(f.file, f.text); fences.push(...f.fences); }
  let result = await build(kept.files.length > 0 ? rewrite : null, texts);
  // The program's own TypeScript errors, as the first round reports them: they stay errors. One a later round reports
  // that the first did not is the fences' doing (a fenced body no longer assigns a variable a closure reads, so the
  // checker narrows it to its initializer; a fenced class has no members), and fences its place as a refusal does.
  const programErrors = new Set(kept.files.length > 0 ? kept.errors : (result.diagnostics ?? []).filter((d) => d.code === "SC0001").map(errorKey));
  // What the program as written is refused for: the first round's diagnostics, then the refusals each later round
  // uncovers behind a fence (a function's compile stops at its first refusal, so they arrive in waves). The fences' own
  // consequences are left out: a use of a fenced declaration (SC2004) and the TypeScript errors a fence causes.
  const refusals: ScrDiagnostic[] = result.ok ? [] : [...(result.diagnostics ?? [])];
  const refusalKey = (d: ScrDiagnostic): string => `${d.code}|${d.loc?.file ?? ""}|${d.loc?.start ?? -1}|${d.message}`;
  const seenRefusals = new Set(refusals.map(refusalKey));
  let rounds = 1;
  const limit = maxRounds();
  while (!result.ok && rounds < limit) {
    const byFile = new Map<string, Fence[]>();
    // One parse per file per round (a bundle is megabytes and may hold many refusals).
    const parsed = new Map<string, AnyNode>();
    for (const d of result.diagnostics ?? []) {
      // Only refusals of the source are fenced (SC1xxx: TypeScript not yet supported; SC2xxx: types the compiler cannot
      // compile), and TypeScript errors the fences caused. The program's own TypeScript errors, toolchain and target
      // failures, and internal errors stay errors: fencing them would hide a broken program, a broken install, or a
      // compiler bug.
      const fenceable = /^SC[12]\d{3}$/.test(d.code) || (d.code === "SC0001" && !programErrors.has(errorKey(d)));
      if (!fenceable || !d.loc?.file || typeof d.loc.start !== "number") continue;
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
    result = await build(rewrite, texts);
    rounds++;
    for (const d of result.diagnostics ?? []) {
      if (!/^SC[12]\d{3}$/.test(d.code) || d.code === "SC2004" || seenRefusals.has(refusalKey(d))) continue;
      seenRefusals.add(refusalKey(d));
      refusals.push(d);
    }
  }
  if (keep) {
    const files = [...texts].map(([file, text]) => ({ file, sha256: sha256(readText(file)), text, fences: fences.filter((f) => resolve(f.file) === file) }));
    writeFileSync(keep, JSON.stringify({ errors: [...programErrors], files } satisfies KeptFences));
  }
  return { result, fences, rounds, texts, refusals };
}
