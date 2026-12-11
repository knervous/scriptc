/* project-gen's TypeScript copies (docs/profile-pipeline.md, "Apply"): a JavaScript module of the program, copied as
 * TypeScript beside it (x.mts for x.mjs, x.ts for x.js) with what the run saw written in as types. The overlay holds the
 * copy (profile/overlay.ts); a build reads it in place of the module while the module is unchanged.
 *
 * The types are assume edits (a run shows what the program did, not every call it can make), each type-checked by the
 * migration engine with the copy in the program, and kept only where the program still type-checks:
 *   - parameters, results and local variables the run saw hold one kind: number, string, boolean;
 *   - a list of numbers (`number[]`) or a list of such lists (`number[][]`);
 *   - a local that starts as an empty list and is filled after (the run saw it empty) takes the list type of the
 *     parameter it is handed to; so does a list literal in code the run did not reach.
 *
 * Two limits, for now:
 *   - A module with top-level `let` or `var` gets no copy (mutable state of the module).
 *   - A list type stays inside the module. A typed list that untyped code holds throws when that code stores anything
 *     but a number in it, and a list an untyped caller hands to a typed parameter becomes typed for that caller too. So
 *     a list type goes only where the list is made in the module and never leaves it: not returned to, stored for or
 *     passed to code outside it (the typed arrays' and Math's readers excepted). The exported functions' parameters
 *     and results, and lists read out of their arguments, get list types only when every importer of the module in the
 *     program is TypeScript (`listsAcross`). */
import { existsSync } from "node:fs";
import { basename, dirname, relative, resolve, sep } from "node:path";
import type { ScrDiagnostic } from "../diagnostics/diagnostic.js";
import { setVirtualSources, virtualSourcesNow } from "../frontend/input-tracker.js";
import { walkPreorder } from "../frontend/ts7/ast.js";
import { SyntaxKind } from "../frontend/ts7/enums.js";
import { parseSourceFile } from "../frontend/ts7/source-parser-node.js";
import type { MigrationEdit } from "../migrate/rules.js";
import { packageOfPath } from "./packages.js";

/** The loose view of a syntax node this file reads. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
interface AnyNode { readonly kind: number; readonly pos: number; readonly end: number; getStart(): number; getText(): string; readonly parent: AnyNode | undefined; readonly [field: string]: any }

/** A decided site of the module (profile/project-gen.ts DecidedSite), its file absolute. */
export interface CopySite { file: string; kind: string; start: number; end: number; index?: number; param?: string; fn: string; type?: string }
/** A parameter a declaration file beside the module types (migrate/published-rules.ts), its file absolute. */
export interface DeclaredParam { file: string; start: number; end: number; index?: number; param?: string; type?: string; declaredIn?: string }

const SCALAR: Record<string, string> = { int32: "number", number: "number", string: "string", boolean: "boolean" };
const LIST: Record<string, string> = { numbers: "number[]", numberLists: "number[][]" };
const FUNCTIONS = new Set<number>([SyntaxKind.FunctionDeclaration, SyntaxKind.FunctionExpression, SyntaxKind.ArrowFunction]);
/** Calls that read a list and keep nothing of it. */
const READERS = /^(?:(?:Float32|Float64|Int8|Int16|Int32|Uint8|Uint8Clamped|Uint16|Uint32|BigInt64|BigUint64)Array\.(?:from|of)|Array\.from|Math\.\w+|JSON\.stringify)$/;
const TYPED_ARRAYS = /^(?:Float32|Float64|Int8|Int16|Int32|Uint8|Uint8Clamped|Uint16|Uint32)Array$/;
/** List methods that answer the list itself. */
const SELF = new Set(["sort", "reverse", "fill", "copyWithin"]);
const lineOf = (text: string, at: number): number => text.slice(0, at).split("\n").length;

/** The TypeScript copy's path for a JavaScript module, or null. */
export function typeScriptCopyPath(file: string): string | null {
  const m = /\.(m?)js$/.exec(file);
  return m ? `${file.slice(0, -m[0].length)}.${m[1] ? "mts" : "ts"}` : null;
}

/** The files of `files` that import `module` by a relative path. */
export function importersOf(module: string, files: Iterable<readonly [string, string]>): string[] {
  const out: string[] = [];
  for (const [file, text] of files) {
    if (file === module) continue;
    for (const m of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)(['"])(\.{1,2}\/[^'"]+)\1/g))
      if (resolve(dirname(file), m[2]!) === module) { out.push(file); break; }
  }
  return out;
}

/** Why `file` gets no copy, or null. */
export function copyRefusal(file: string, text: string): string | null {
  const copy = typeScriptCopyPath(file);
  if (!copy) return "not a JavaScript file";
  if (existsSync(copy)) return `${basename(copy)} exists beside it`;
  const sf = parseSourceFile(file, text, "js") as unknown as AnyNode;
  let esm = false;
  for (const s of sf["statements"] as AnyNode[]) {
    if (s.kind === SyntaxKind.ImportDeclaration || s.kind === SyntaxKind.ExportDeclaration || s.kind === SyntaxKind.ExportAssignment || exported(s)) esm = true;
    if (s.kind === SyntaxKind.VariableStatement && /^(?:export\s+)?(?:let|var)\b/.test(s.getText()))
      return `it has mutable top-level state ('${s.getText().split("\n")[0]!.slice(0, 60)}', line ${lineOf(text, s.getStart())})`;
  }
  return esm ? null : "it is not an ES module";
}

function exported(n: AnyNode): boolean {
  return (n["modifiers"] as AnyNode[] | undefined)?.some((m) => m.kind === SyntaxKind.ExportKeyword) === true;
}

interface Fn { node: AnyNode; name: string | null; exported: boolean; internal: boolean }
type Entity = { kind: "param"; fn: Fn; p: AnyNode; index: number; name: string; type: string; from: string }
  | { kind: "local"; fn: Fn; d: AnyNode; name: string; type: string; from: string }
  | { kind: "result"; fn: Fn; type: string; from: string };

/** The copy's edits: the run's types (and the declaration file's) at the module's parameters, results and locals. Their
 * offsets are the module's text, which the copy starts as; `file` is the copy's path. `left` names the list types the
 * limits left out, and why. */
export function copyEdits(file: string, text: string, sites: readonly CopySite[], declared: readonly DeclaredParam[], listsAcross: boolean): { edits: MigrationEdit[]; left: string[] } {
  const copy = typeScriptCopyPath(file)!;
  const sf = parseSourceFile(copy, text, "ts") as unknown as AnyNode;
  const fns: Fn[] = [], bySpan = new Map<string, Fn>(), refs = new Map<string, AnyNode[]>(), declarations: { name: string; id: AnyNode }[] = [];
  const exportedNames = new Set<string>();
  walkPreorder(sf as never, (node) => {
    const n = node as unknown as AnyNode;
    if (n.kind === SyntaxKind.Identifier) {
      const kind = identifierRole(n);
      if (kind === "use") { const l = refs.get(n["text"]) ?? []; l.push(n); refs.set(n["text"], l); }
      else if (kind === "declaration") declarations.push({ name: n["text"], id: n });
    }
    if (n.kind === SyntaxKind.ExportSpecifier) exportedNames.add(((n["propertyName"] ?? n["name"]) as AnyNode).getText());
    if (!FUNCTIONS.has(n.kind)) return;
    const own = n["name"] as AnyNode | undefined, holder = n.parent?.kind === SyntaxKind.VariableDeclaration && n.parent["initializer"] === n ? n.parent : null;
    const name = own?.kind === SyntaxKind.Identifier ? own.getText() : holder?.["name"]?.kind === SyntaxKind.Identifier ? (holder["name"] as AnyNode).getText() : null;
    const statement = holder?.parent?.parent;
    const f: Fn = { node: n, name, exported: exported(n) || (statement ? exported(statement) : false), internal: false };
    fns.push(f); bySpan.set(`${n.getStart()}:${n.end}`, f);
  });
  const within = (x: AnyNode, span: AnyNode) => span.getStart() <= x.getStart() && x.end <= span.end;
  const innermost = (start: number, end: number): Fn | undefined => {
    let best: Fn | undefined;
    for (const f of fns) if (f.node.getStart() <= start && end <= f.node.end && (!best || best.node.getStart() <= f.node.getStart())) best = f;
    return best;
  };
  // The scope a function's name is declared in: the function around it, or the module.
  const scopeOf = (f: Fn): AnyNode => {
    let best: Fn | undefined;
    for (const g of fns) if (g !== f && g.node.getStart() <= f.node.getStart() && f.node.end <= g.node.end && (!best || best.node.getStart() <= g.node.getStart())) best = g;
    return best?.node ?? sf;
  };
  const declaredIn = (name: string, span: AnyNode) => declarations.filter((d) => d.name === name && within(d.id, span)).length;
  const usesIn = (name: string, span: AnyNode) => (refs.get(name) ?? []).filter((r) => within(r, span));
  for (const f of fns) {
    if (f.name && exportedNames.has(f.name)) f.exported = true;
    // Called by name in its scope, and only so: its arguments are the module's own.
    const scope = scopeOf(f);
    f.internal = f.name !== null && !f.exported && declaredIn(f.name, scope) === 1
      && usesIn(f.name, scope).every((r) => r.parent?.kind === SyntaxKind.CallExpression && r.parent["expression"] === r);
  }
  /** The module's function a call by `name` at `at` reaches. */
  const callee = (name: string, at: AnyNode): Fn | undefined => {
    let best: Fn | undefined, bestScope: AnyNode | undefined;
    for (const f of fns) {
      if (f.name !== name) continue;
      const scope = scopeOf(f);
      if (within(at, scope) && declaredIn(name, scope) === 1 && (!bestScope || bestScope.getStart() <= scope.getStart())) { best = f; bestScope = scope; }
    }
    return best;
  };
  const fnName = (f: Fn) => f.name ?? "(anonymous)";

  // Candidates.
  const entities: Entity[] = [];
  const paramAt = (f: Fn | undefined, index: number | undefined, name: string | undefined): AnyNode | null => {
    if (f?.node.kind === SyntaxKind.ArrowFunction && text[f.node.getStart()] !== "(") return null;
    const p = (f?.node["parameters"] as AnyNode[] | undefined)?.[index ?? -1];
    return p && !p["type"] && !p["dotDotDotToken"] && p["name"]?.kind === SyntaxKind.Identifier && p["name"].getText() === name ? p : null;
  };
  for (const s of sites) {
    if (s.kind !== "param" || !s.type) continue;
    const f = bySpan.get(`${s.start}:${s.end}`), p = paramAt(f, s.index, s.param);
    const type = SCALAR[s.type] ?? LIST[s.type];
    if (f && p && type) entities.push({ kind: "param", fn: f, p, index: s.index!, name: s.param!, type, from: "the run saw nothing else" });
  }
  for (const s of declared) {
    const f = bySpan.get(`${s.start}:${s.end}`), p = paramAt(f, s.index, s.param);
    if (f && p && s.type && SCALAR[s.type] && !entities.some((e) => e.kind === "param" && e.p === p))
      entities.push({ kind: "param", fn: f, p, index: s.index!, name: s.param!, type: SCALAR[s.type]!, from: `${s.declaredIn ?? "its declaration file"} says so` });
  }
  const results = new Map<Fn, (string | undefined)[]>();
  for (const s of sites) {
    if (s.kind !== "return") continue;
    const f = innermost(s.start, s.end);
    if (f) results.set(f, [...(results.get(f) ?? []), s.type]);
  }
  for (const [f, types] of results) {
    const t = types[0], type = t && (SCALAR[t] ?? LIST[t]);
    const plain = !f.node["type"] && !f.node["asteriskToken"] && !(f.node["modifiers"] as AnyNode[] | undefined)?.some((m) => m.kind === SyntaxKind.AsyncKeyword);
    if (type && plain && types.every((x) => x === t) && (f.node.kind !== SyntaxKind.ArrowFunction || text[f.node.getStart()] === "("))
      entities.push({ kind: "result", fn: f, type, from: "the run saw nothing else" });
  }
  const declOf = new Map<AnyNode, AnyNode>();
  walkPreorder(sf as never, (node) => {
    const n = node as unknown as AnyNode;
    if (n.kind === SyntaxKind.VariableDeclaration && n["name"]?.kind === SyntaxKind.Identifier) declOf.set(n["name"], n);
  });
  const nameAt = new Map([...declOf.keys()].map((k) => [k.getStart(), k]));
  const inLoopHead = (d: AnyNode) => { const k = d.parent?.parent?.kind; return k === SyntaxKind.ForOfStatement || k === SyntaxKind.ForInStatement; };
  const typedLocals = new Set<AnyNode>();
  for (const s of sites) {
    if (s.kind !== "local" || !s.type) continue;
    const id = nameAt.get(s.start), d = id && declOf.get(id);
    if (!d || d["type"] || inLoopHead(d) || id.getText() !== s.param) continue;
    const f = innermost(d.getStart(), d.end);
    const type = SCALAR[s.type] ?? LIST[s.type];
    if (f && type) { entities.push({ kind: "local", fn: f, d, name: s.param!, type, from: "the run saw nothing else" }); typedLocals.add(d); }
  }
  // A list literal the run saw only empty, or did not reach: the list type of the parameter it is handed to.
  const listParams = (): Map<string, string> => new Map(entities.flatMap((e) => (e.kind === "param" && LIST_TYPES.has(e.type) && e.fn.name ? [[`${e.fn.name}#${e.index}`, e.type]] : [])));
  const handedTo = listParams();
  for (const [id, d] of declOf) {
    if (typedLocals.has(d) || d["type"] || inLoopHead(d) || d["initializer"]?.kind !== SyntaxKind.ArrayLiteralExpression) continue;
    const f = innermost(d.getStart(), d.end);
    if (!f) continue;
    const seen = sites.find((s) => s.kind === "local" && s.start === id.getStart());
    if (seen && seen.type !== "emptyList") continue;
    const into = new Set<string>(), to: string[] = [];
    for (const r of usesIn(id.getText(), f.node)) {
      const call = r.parent;
      if (!within(r, f.node) || call?.kind !== SyntaxKind.CallExpression || call["expression"]?.kind !== SyntaxKind.Identifier) continue;
      const at = (call["arguments"] as AnyNode[]).indexOf(r), t = handedTo.get(`${call["expression"].getText()}#${at}`);
      if (at >= 0 && t) { into.add(t); to.push(`'${call["expression"].getText()}'`); }
    }
    if (into.size === 1) entities.push({ kind: "local", fn: f, d, name: id.getText(), type: [...into][0]!, from: `it is handed to ${[...new Set(to)].join(" and ")} as ${[...into][0]}` });
  }

  // The list types that stay inside the module: removed until none fails.
  const left: string[] = [];
  let lists = entities.filter((e) => LIST_TYPES.has(e.type));
  const scalars = entities.filter((e) => !LIST_TYPES.has(e.type));
  const describe = (e: Entity) => e.kind === "result" ? `the result of '${fnName(e.fn)}'` : `'${e.name}' in '${fnName(e.fn)}'`;
  for (let round = 0; round < 32; round++) {
    const listOf = (kind: Entity["kind"], f: Fn | undefined, name?: string, index?: number) => lists.find((e) => e.kind === kind && e.fn === f && (kind === "result" || (e.kind !== "result" && e.name === name && (kind !== "param" || (e as { index: number }).index === index))));
    const localOrParam = (f: Fn, name: string, type: string) => lists.some((e) => e.kind !== "result" && e.fn === f && e.name === name && e.type === type);
    // A value the module made: a list literal, or a typed list of the module's own.
    const made = (v: AnyNode | undefined, f: Fn | undefined, type: string): boolean => {
      while (v && (v.kind === SyntaxKind.ParenthesizedExpression || v.kind === SyntaxKind.NonNullExpression)) v = v["expression"];
      if (!v || !f) return false;
      if (v.kind === SyntaxKind.ArrayLiteralExpression) return true;
      if (v.kind === SyntaxKind.ConditionalExpression) return made(v["whenTrue"], f, type) && made(v["whenFalse"], f, type);
      if (v.kind === SyntaxKind.BinaryExpression && /^(?:\?\?|\|\|)$/.test(v["operatorToken"].getText())) return made(v["left"], f, type) && made(v["right"], f, type);
      if (v.kind === SyntaxKind.Identifier) return localOrParam(innermost(v.getStart(), v.end) ?? f, v.getText(), type) || lists.some((e) => e.kind !== "result" && e.name === v!.getText() && e.type === type && e.fn.node.getStart() <= v!.getStart() && v!.end <= e.fn.node.end);
      if (v.kind === SyntaxKind.CallExpression && v["expression"]?.kind === SyntaxKind.Identifier) { const g = callee(v["expression"].getText(), v); return !!g && listOf("result", g)?.type === type; }
      return false;
    };
    // Where a list goes from `r`: null if it stays in the module, else where it leaves.
    const leaves = (r: AnyNode, type: string, depth = 0): string | null => {
      let e = r;
      while (e.parent && (e.parent.kind === SyntaxKind.ParenthesizedExpression || e.parent.kind === SyntaxKind.NonNullExpression)) e = e.parent;
      const p = e.parent;
      if (!p) return "nowhere known";
      if (p.kind === SyntaxKind.PropertyAccessExpression && p["expression"] === e) {
        const call = p.parent;
        return call?.kind === SyntaxKind.CallExpression && call["expression"] === p && SELF.has(p["name"].getText()) && call.parent?.kind !== SyntaxKind.ExpressionStatement ? `${p["name"].getText()}() answers it` : null;
      }
      if (p.kind === SyntaxKind.ElementAccessExpression && p["expression"] === e) return null;
      if (p.kind === SyntaxKind.ForOfStatement && p["expression"] === e) return null;
      if (p.kind === SyntaxKind.SpreadElement) {
        const q = p.parent;
        if (q?.kind === SyntaxKind.ArrayLiteralExpression) return null;
        if ((q?.kind === SyntaxKind.CallExpression || q?.kind === SyntaxKind.NewExpression) && READERS.test(q["expression"].getText())) return null;
        return "spread into a call";
      }
      if ((p.kind === SyntaxKind.CallExpression || p.kind === SyntaxKind.NewExpression) && (p["arguments"] as AnyNode[] | undefined)?.includes(e)) {
        const target = p["expression"] as AnyNode, at = (p["arguments"] as AnyNode[]).indexOf(e);
        if (p.kind === SyntaxKind.NewExpression ? TYPED_ARRAYS.test(target.getText()) : READERS.test(target.getText())) return null;
        const g = target.kind === SyntaxKind.Identifier ? callee(target.getText(), p) : undefined;
        if (g && listOf("param", g, (g.node["parameters"] as AnyNode[])[at]?.["name"]?.getText(), at)?.type === type) return null;
        return `passed to '${target.getText().slice(0, 40)}'`;
      }
      if ((p.kind === SyntaxKind.ReturnStatement && p["expression"] === e) || (p.kind === SyntaxKind.ArrowFunction && p["body"] === e)) {
        const f = p.kind === SyntaxKind.ArrowFunction ? bySpan.get(`${p.getStart()}:${p.end}`) : innermost(p.getStart(), p.end);
        return f && listOf("result", f)?.type === type ? null : `returned from '${f ? fnName(f) : "?"}'`;
      }
      if (p.kind === SyntaxKind.VariableDeclaration && p["initializer"] === e && p["name"]?.kind === SyntaxKind.Identifier) {
        const f = innermost(p.getStart(), p.end), held = p["name"].getText() as string;
        if (f && localOrParam(f, held, type)) return null;
        // A variable without a type of its own takes the list's: it stays in the module if each of its uses does.
        if (!f || p["type"] || depth > 4 || declaredIn(held, f.node) !== 1) return `held by '${held}'`;
        for (const u of usesIn(held, f.node)) { const w = leaves(u, type, depth + 1); if (w) return `held by '${held}', which is ${w}`; }
        return null;
      }
      if (p.kind === SyntaxKind.BinaryExpression && p["right"] === e && p["operatorToken"].getText() === "=" && p["left"].kind === SyntaxKind.Identifier) {
        const f = innermost(p.getStart(), p.end);
        return f && localOrParam(f, p["left"].getText(), type) ? null : `stored in '${p["left"].getText()}'`;
      }
      if (p.kind === SyntaxKind.BinaryExpression && /^[!=]==?$/.test(p["operatorToken"].getText())) return null;
      return p.kind === SyntaxKind.PropertyAssignment || p.kind === SyntaxKind.ShorthandPropertyAssignment ? "stored in an object" : `used as ${SyntaxKind[p.kind] ?? "?"}`;
    };
    const why = (e: Entity): string | null => {
      const across = e.fn.exported || !e.fn.internal;
      if (e.kind === "result") {
        if (across && !listsAcross) return "its function is called from outside the module";
        const returns: AnyNode[] = [];
        if (e.fn.node["body"]?.kind !== SyntaxKind.Block) returns.push(e.fn.node["body"]);
        else walkPreorder(e.fn.node["body"] as never, (node) => { const n = node as unknown as AnyNode; if (n.kind === SyntaxKind.ReturnStatement && innermost(n.getStart(), n.end) === e.fn && n["expression"]) returns.push(n["expression"]); });
        if (!listsAcross && returns.some((v) => !made(v, e.fn, e.type))) return "it returns a list the module did not make";
        for (const r of usesIn(e.fn.name ?? "", scopeOf(e.fn))) if (r.parent?.kind === SyntaxKind.CallExpression && r.parent["expression"] === r) { const w = leaves(r.parent, e.type); if (w) return `a call's result is ${w}`; }
        return null;
      }
      if (declaredIn(e.name, e.fn.node) !== 1) return "another variable in its function has its name";
      if (e.kind === "param") {
        if (across && !listsAcross) return "its function is called from outside the module";
        if (e.fn.internal) for (const r of usesIn(e.fn.name!, scopeOf(e.fn))) {
          const call = r.parent;
          if (call?.kind !== SyntaxKind.CallExpression || call["expression"] !== r) continue;
          const arg = (call["arguments"] as AnyNode[])[e.index];
          if (!listsAcross && arg && !made(arg, innermost(call.getStart(), call.end), e.type)) return `a call passes '${arg.getText().slice(0, 40)}', a list the module did not make`;
        }
      } else if (!listsAcross && !made(e.d["initializer"], e.fn, e.type)) return "it holds a list the module did not make";
      for (const r of usesIn(e.name, e.fn.node)) {
        const w = leaves(r, e.type);
        if (w) return `it is ${w}`;
      }
      return null;
    };
    const out = lists.filter((e) => why(e) !== null);
    if (out.length === 0) break;
    for (const e of out) left.push(`${describe(e)} (${e.type}): ${why(e)}`);
    lists = lists.filter((e) => !out.includes(e));
  }

  const edits: MigrationEdit[] = [];
  for (const e of [...scalars, ...lists]) {
    const fn = fnName(e.fn);
    if (e.kind === "result") {
      const ps = e.fn.node["parameters"] as AnyNode[];
      const open = ps.length ? ps[ps.length - 1]!.end : text.indexOf("(", e.fn.node["name"]?.end ?? e.fn.node.getStart()) + 1;
      const at = text.indexOf(")", open) + 1;
      if (at <= 0) continue;
      edits.push({ rule: "result-type-from-run", level: "assume", file: copy, start: at, end: at, text: `: ${e.type}`, line: lineOf(text, at),
        summary: `'${fn}' returns ${e.type}, from the run`, assumption: `'${fn}' answers only ${e.type} (${e.from})` });
    } else if (e.kind === "param") {
      const at = e.p["name"].end;
      edits.push({ rule: /says so$/.test(e.from) ? "param-type-published" : "param-type-from-run", level: "assume", file: copy, start: at, end: at, text: `: ${e.type}`, line: lineOf(text, at),
        summary: `'${e.name}' in '${fn}' is typed ${e.type}, ${/says so$/.test(e.from) ? e.from.replace(/ says so$/, "") : "from the run"}`, assumption: `every call of '${fn}' passes ${article(e.type)} to '${e.name}' (${e.from})` });
    } else {
      const at = e.d["name"].end;
      edits.push({ rule: "local-type-from-run", level: "assume", file: copy, start: at, end: at, text: `: ${e.type}`, line: lineOf(text, at),
        summary: `'${e.name}' in '${fn}' is typed ${e.type}, ${e.from === "the run saw nothing else" ? "from the run" : `as ${e.from}`}`, assumption: `'${e.name}' in '${fn}' holds only ${e.type === "number[]" || e.type === "number[][]" ? e.type : `${e.type}s`} (${e.from})` });
    }
  }
  return { edits: edits.sort((a, b) => a.start - b.start), left };
}

const LIST_TYPES = new Set(Object.values(LIST));

/** An identifier's part: a use of a variable, the name it declares, or neither (a property's or a label's name). */
function identifierRole(r: AnyNode): "use" | "declaration" | "name" {
  const p = r.parent;
  if (!p) return "name";
  if ((p.kind === SyntaxKind.VariableDeclaration || p.kind === SyntaxKind.Parameter || p.kind === SyntaxKind.FunctionDeclaration || p.kind === SyntaxKind.FunctionExpression || p.kind === SyntaxKind.ClassDeclaration) && p["name"] === r) return "declaration";
  if (p.kind === SyntaxKind.BindingElement) return p["propertyName"] === r ? "name" : p["name"] === r ? "declaration" : "use";
  if (p.kind === SyntaxKind.PropertyAccessExpression && p["name"] === r) return "name";
  if ((p.kind === SyntaxKind.PropertyAssignment || p.kind === SyntaxKind.MethodDeclaration || p.kind === SyntaxKind.PropertyDeclaration || p.kind === SyntaxKind.PropertySignature
    || p.kind === SyntaxKind.MethodSignature || p.kind === SyntaxKind.GetAccessor || p.kind === SyntaxKind.SetAccessor) && p["name"] === r) return "name";
  if (p.kind === SyntaxKind.ImportSpecifier || p.kind === SyntaxKind.ImportClause || p.kind === SyntaxKind.NamespaceImport) return "declaration";
  if (p.kind === SyntaxKind.ExportSpecifier || p.kind === SyntaxKind.LabeledStatement || p.kind === SyntaxKind.BreakStatement || p.kind === SyntaxKind.ContinueStatement) return "name";
  return "use";
}
const article = (type: string): string => (LIST_TYPES.has(type) ? type : `a ${type}`);

export interface PlannedCopy {
  /** The copy's path, beside the module. */
  as: string;
  /** The module's text; the copy as it is (the module's, its empty Sets and Maps of `any`); and the copy with the kept
   * edits. */
  base: string;
  start: string;
  text: string;
  kept: MigrationEdit[];
  dropped: { edit: MigrationEdit; reason: string }[];
  /** The list types the limits left out, and why. */
  left: string[];
  /** The functions the kept edits type. */
  functions: string[];
}

/** The TypeScript copies of the program's JavaScript modules that the run typed: each module's copy type-checks as it
 * is, and its edits are planned with the copies in the program (migrate/engine.ts). The modules left out say why. */
export async function planCopies(o: {
  entry: string; root: string; files: ReadonlyMap<string, string>; sites: readonly CopySite[]; declared: readonly DeclaredParam[];
  level: "exact" | "assume"; npmStatic?: string[]; log: (line: string) => void;
}): Promise<{ copies: Map<string, PlannedCopy>; leftOut: { file: string; why: string }[] }> {
  const { planMigration, programDiagnostics, applyEdits } = await import("../migrate/engine.js");
  const rel = (f: string) => relative(o.root, f).split(sep).join("/");
  const leftOut: { file: string; why: string }[] = [], ready = new Map<string, { as: string; base: string; start: string; edits: MigrationEdit[]; left: string[] }>();
  const byFile = new Map<string, CopySite[]>();
  for (const s of o.sites) if (s.type && (SCALAR[s.type] || LIST[s.type] || s.type === "emptyList")) byFile.set(s.file, [...(byFile.get(s.file) ?? []), s]);
  const entry = resolve(o.entry);
  for (const [file, sites] of [...byFile].sort(([a], [b]) => a.localeCompare(b))) {
    const text = o.files.get(file);
    if (text === undefined || file === entry || packageOfPath(file.split(sep).join("/")) !== null || /\bfrom\s*['"]node:test['"]/.test(text)) continue;
    const refused = copyRefusal(file, text);
    if (refused) { leftOut.push({ file: rel(file), why: refused }); continue; }
    const importers = importersOf(file, o.files);
    const across = importers.length > 0 && importers.every((f) => /\.[cm]?tsx?$/.test(f));
    const { edits, left } = copyEdits(file, text, sites, o.declared.filter((d) => d.file === file), across);
    if (edits.length === 0) { leftOut.push({ file: rel(file), why: "the run typed nothing in it a copy could write down" }); continue; }
    ready.set(file, { as: typeScriptCopyPath(file)!, base: text, start: text, edits, left });
  }
  const copies = new Map<string, PlannedCopy>();
  if (ready.size === 0) return { copies, leftOut };
  // Each copy, as it is, must type-check: what the program reports with it and not without it leaves the module out.
  const key = (d: ScrDiagnostic) => `${d.code}|${d.loc?.file ?? ""}|${d.message}`;
  const outer = virtualSourcesNow();
  const without = new Set(programDiagnostics(entry, o.npmStatic).map(key));
  try {
    for (const [file, c] of [...ready]) {
      // What JavaScript leaves untyped stays so: the check is as lenient there (frontend/tsc-codes.ts,
      // JS_UNTYPED_TSC_CODES), an empty Set or Map holds `any`, and an object literal that gains properties later is `any`.
      const anys = emptyCollections(c.as, c.base);
      let fresh: ScrDiagnostic[] = [];
      for (let round = 0; round < 3; round++) {
        c.start = applyEdits(c.base, anys);
        setVirtualSources(new Map([...outer, [c.as, c.start]]));
        fresh = programDiagnostics(entry, o.npmStatic).filter((d) => !without.has(key(d)) && !(d.loc?.file && resolve(d.loc.file) === file));
        const more = growingObjects(c.as, c.base, fresh, anys);
        if (more.length === 0) break;
        anys.push(...more);
      }
      if (fresh.length) { ready.delete(file); leftOut.push({ file: rel(file), why: `its TypeScript copy does not type-check as it is: ${fresh[0]!.code} ${fresh[0]!.message.slice(0, 160)}` }); continue; }
      c.edits = rebased(c.edits, anys);
    }
    if (ready.size === 0) return { copies, leftOut };
    setVirtualSources(new Map([...outer, ...[...ready.values()].map((c): [string, string] => [c.as, c.start])]));
    // The copies' own edits alone: the migration rules (typed ones would take types from the callers the run had, such
    // as a test's literals, and give them to what other modules call) leave the copies alone, here and after.
    const plan = planMigration(entry, { level: o.level, rules: [], extraEdits: [...ready.values()].flatMap((c) => c.edits), ...(o.npmStatic ? { npmStatic: o.npmStatic } : {}) });
    for (const [file, c] of ready) {
      const kept = plan.kept.filter((e) => resolve(e.file) === c.as), dropped = plan.dropped.filter((d) => resolve(d.edit.file) === c.as);
      const functions = [...new Set(kept.flatMap((e) => { const m = /in '([^']+)'|^'([^']+)' returns/.exec(e.summary ?? ""); return m ? [m[1] ?? m[2]!] : []; }))];
      copies.set(file, { as: c.as, base: c.base, start: c.start, text: applyEdits(c.start, kept), kept, dropped, left: c.left, functions });
      o.log(`project-gen: ${rel(c.as)}: ${kept.length} types kept of ${c.edits.length}${dropped.length ? ` (${dropped.length} dropped)` : ""}, in ${functions.length} functions; ${c.left.length} list types left out by the limits`);
    }
  } finally { setVirtualSources(outer.size ? outer : null); }
  return { copies, leftOut };
}

/** `new Set()`, `new Map()` and their weak kinds, made empty: their elements are `any` in JavaScript and `unknown` in
 * TypeScript, so the copy writes the `any`. */
function emptyCollections(copy: string, base: string): MigrationEdit[] {
  const out: MigrationEdit[] = [];
  walkPreorder(parseSourceFile(copy, base, "ts") as never, (node) => {
    const n = node as unknown as AnyNode, callee = n["expression"] as AnyNode | undefined;
    if (n.kind !== SyntaxKind.NewExpression || callee?.kind !== SyntaxKind.Identifier || n["typeArguments"] || (n["arguments"] as AnyNode[] | undefined)?.length) return;
    const two = callee.getText() === "Map" || callee.getText() === "WeakMap";
    if (two || callee.getText() === "Set" || callee.getText() === "WeakSet") out.push(exactAny(copy, base, callee.end, callee.end, two ? "<any, any>" : "<any>"));
  });
  return out;
}

/** An object literal in a variable that the code gives more properties after (`const o = { a }; o.b = 1`): JavaScript
 * lets it grow, TypeScript reports the properties. The copy writes `any` on the variable, as JavaScript treats it. */
function growingObjects(copy: string, base: string, diagnostics: readonly ScrDiagnostic[], done: readonly MigrationEdit[]): MigrationEdit[] {
  const sf = parseSourceFile(copy, base, "ts") as unknown as AnyNode;
  const accesses = new Map<number, AnyNode>(), decls = new Map<string, AnyNode[]>();
  walkPreorder(sf as never, (node) => {
    const n = node as unknown as AnyNode;
    if (n.kind === SyntaxKind.PropertyAccessExpression) accesses.set((n["name"] as AnyNode).getStart(), n);
    if (n.kind === SyntaxKind.VariableDeclaration && n["name"]?.kind === SyntaxKind.Identifier) decls.set(n["name"].getText(), [...(decls.get(n["name"].getText()) ?? []), n]);
  });
  // An offset into the copy as checked, as one into the module: the edits before it taken out (they only insert).
  const sorted = [...done].sort((a, b) => a.start - b.start);
  const back = (at: number): number => { let shift = 0; for (const e of sorted) { if (e.start + shift >= at) break; shift += e.text.length; } return at - shift; };
  const out: MigrationEdit[] = [], taken = new Set(done.map((e) => e.start));
  for (const d of diagnostics) {
    if (!d.loc?.file || resolve(d.loc.file) !== copy || !/^Property '[^']+' does not exist on type '\{/.test(d.message)) continue;
    const access = accesses.get(back(d.loc.start)), target = access?.["expression"] as AnyNode | undefined, assign = access?.parent;
    if (!access || target?.kind !== SyntaxKind.Identifier || assign?.kind !== SyntaxKind.BinaryExpression || assign["left"] !== access || assign["operatorToken"].getText() !== "=") continue;
    // The declaration in scope: the nearest one before the assignment.
    const decl = (decls.get(target.getText()) ?? []).filter((v) => v.getStart() < access.getStart()).pop();
    if (!decl || decl["type"] || decl["initializer"]?.kind !== SyntaxKind.ObjectLiteralExpression) continue;
    const point = decl["name"].end;
    if (!taken.has(point)) { taken.add(point); out.push(exactAny(copy, base, point, point, ": any")); }
  }
  return out;
}

function exactAny(file: string, text: string, start: number, end: number, written: string): MigrationEdit {
  return { rule: "any-as-in-javascript", level: "exact", file, start, end, text: written, line: lineOf(text, start), summary: "untyped, as in the JavaScript" };
}

/** Edits at the module's offsets, moved into the copy that has the `any`s. */
function rebased(edits: readonly MigrationEdit[], anys: readonly MigrationEdit[]): MigrationEdit[] {
  const sorted = [...anys].sort((a, b) => a.start - b.start);
  return edits.map((e) => {
    let shift = 0;
    for (const a of sorted) if (a.start < e.start || (a.start === e.start && a.end > a.start)) shift += a.text.length - (a.end - a.start);
    const same = sorted.find((a) => a.start === e.start && a.end === a.start);
    return same ? { ...e, start: e.start + shift, end: e.start + shift + same.text.length } : { ...e, start: e.start + shift, end: e.end + shift };
  });
}
