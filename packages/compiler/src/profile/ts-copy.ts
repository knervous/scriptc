/* project-gen's TypeScript copies (docs/profile-pipeline.md, "Apply"): a JavaScript module of the program, copied as
 * TypeScript beside it (x.mts for x.mjs, x.ts for x.js) with what the run saw written in as types. The overlay holds the
 * copy (profile/overlay.ts); a build reads it in place of the module while the module is unchanged.
 *
 * The types are assume edits (a run shows what the program did, not every call it can make), each type-checked by the
 * migration engine with the copy in the program, and kept only where the program still type-checks:
 *   - parameters, results and local variables the run saw hold one kind: number, string, boolean;
 *   - a list of numbers (`number[]`) or a list of such lists (`number[][]`);
 *   - a local that starts as an empty list and is filled after (the run saw it empty) takes the list type of the
 *     parameter it is handed to; so does a list literal in code the run did not reach;
 *   - a field of a class the copy writes, from what the class's own code assigns it (fieldTypes); a map field
 *     (`this.items = {}`, written by key) from the values the run saw stored, a lookup that always found one taking a
 *     `!` (mapValues), and the code that reads such a value as there taking one where the type check asks (nonNulls);
 *     a field set to a merge over defaults (`util.extend({}, { lowStock: 3 }, options)`) from the defaults (mergedType).
 *
 * Before the types, the copy is shaped so that TypeScript reads it as the JavaScript runs (copyShape): ES5 classes (a
 * constructor function and its prototype's methods) become classes (profile/ts-copy-classes.ts), a function reading
 * `arguments` takes a rest parameter, a parameter the run saw left out is optional, an object used as a map is a
 * `Record<string, any>`, and an argument of isNaN or isFinite that is not a number is converted as they convert it.
 * Each copy must type-check as it is, alone and beside the other copies, or its module is left out with the reason;
 * the assistant also leaves out a copy the compiler would fence (profile/assistant.ts). The program's entry can have a
 * copy too: a check, a measure and a build then start from it (programRoot).
 *
 * A limit, for now:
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
import { argumentsRestPieces, type MigrationEdit } from "../migrate/rules.js";
import { packageOfPath } from "./packages.js";
import { prototypeClasses, type PrototypeClass } from "./ts-copy-classes.js";
import type { SiteClass } from "./project-gen.js";

/** The loose view of a syntax node this file reads. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
interface AnyNode { readonly kind: number; readonly pos: number; readonly end: number; getStart(): number; getText(): string; readonly parent: AnyNode | undefined; readonly [field: string]: any }

/** A decided site of the module (profile/project-gen.ts DecidedSite), its file absolute. */
export interface CopySite { file: string; kind: string; start: number; end: number; index?: number; param?: string; fn: string; type?: string; kinds?: string[]; classes?: SiteClass[] }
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
  // A top-level `let` or `var` is the module's own state: no importer can assign it, and the copy, which must
  // type-check, holds it as the module did.
  for (const s of sf["statements"]["nodes"] as AnyNode[])
    if (s.kind === SyntaxKind.ImportDeclaration || s.kind === SyntaxKind.ExportDeclaration || s.kind === SyntaxKind.ExportAssignment || exported(s)) esm = true;
  return esm ? null : "it is not an ES module";
}

function exported(n: AnyNode): boolean {
  return (n["modifiers"]?.["nodes"] as AnyNode[] | undefined)?.some((m) => m.kind === SyntaxKind.ExportKeyword) === true;
}

interface Fn { node: AnyNode; name: string | null; exported: boolean; internal: boolean }
type Entity = { kind: "param"; fn: Fn; p: AnyNode; index: number; name: string; type: string; from: string }
  | { kind: "local"; fn: Fn; d: AnyNode; name: string; type: string; from: string }
  | { kind: "result"; fn: Fn; type: string; from: string };

/** The copy's edits: the run's types (and the declaration file's) at the module's parameters, results and locals. Their
 * offsets are the module's text, which the copy starts as; `file` is the copy's path. `left` names the list types the
 * limits left out, and why. */
export function copyEdits(file: string, text: string, sites: readonly CopySite[], declared: readonly DeclaredParam[], listsAcross: boolean,
  classType?: (classes: readonly SiteClass[]) => string | null): { edits: MigrationEdit[]; left: string[]; fields: Map<string, string>; maps: Map<string, string>; lookups: MapLookup[] } {
  /** A site's type in the copy: a number, string or boolean, a list type, or the class its objects were made by (the
   * type `classType` names in this module), with `| null` or `| undefined` where the run saw them. */
  const siteType = (s: CopySite): string | null => {
    const kinds = s.type ? [s.type] : s.kinds ?? [];
    const real = kinds.filter((k) => k !== "null" && k !== "undefined");
    if (real.length === 0) return null;
    const objects = real.every((k) => k === "object" || k === "instance");
    const t = objects && s.classes?.length && classType ? classType(s.classes) : real.length === 1 ? SCALAR[real[0]!] ?? LIST[real[0]!] ?? null : null;
    if (t === null) return null;
    // A result that is sometimes null or undefined stays untyped: its callers, written without a check (`find(k).price`),
    // would not type-check against it. At a parameter or local, null and undefined stay possible (a parameter's
    // undefined is the shape's optional mark), and the code's own checks narrow them.
    if (s.kind === "return" && kinds.length > real.length) return null;
    const also = [...(kinds.includes("null") ? ["null"] : []), ...(kinds.includes("undefined") && s.kind !== "param" ? ["undefined"] : [])];
    return also.length ? `${t} | ${also.join(" | ")}` : t;
  };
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
    // A method assigned to a prototype is named as its class's (`Desk.place` for `Desk.prototype.place = function`).
    const assigned = !own && !holder && n.parent?.kind === SyntaxKind.BinaryExpression && n.parent["right"] === n ? fnLabel(n) : "(anonymous)";
    const name = own?.kind === SyntaxKind.Identifier ? own.getText() : holder?.["name"]?.kind === SyntaxKind.Identifier ? (holder["name"] as AnyNode).getText() : assigned !== "(anonymous)" ? assigned : null;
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
    const p = (f?.node["parameters"]?.["nodes"] as AnyNode[] | undefined)?.[index ?? -1];
    return p && !p["type"] && !p["dotDotDotToken"] && p["name"]?.kind === SyntaxKind.Identifier && p["name"].getText() === name ? p : null;
  };
  for (const s of sites) {
    if (s.kind !== "param") continue;
    const f = bySpan.get(`${s.start}:${s.end}`), p = paramAt(f, s.index, s.param);
    const type = siteType(s);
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
    if (f) results.set(f, [...(results.get(f) ?? []), siteType(s) ?? undefined]);
  }
  for (const [f, types] of results) {
    const type = types[0];
    const plain = !f.node["type"] && !f.node["asteriskToken"] && !(f.node["modifiers"]?.["nodes"] as AnyNode[] | undefined)?.some((m) => m.kind === SyntaxKind.AsyncKeyword);
    if (type && plain && types.every((x) => x === type) && (f.node.kind !== SyntaxKind.ArrowFunction || text[f.node.getStart()] === "("))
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
    if (s.kind !== "local") continue;
    const id = nameAt.get(s.start), d = id && declOf.get(id);
    if (!d || d["type"] || inLoopHead(d) || id.getText() !== s.param) continue;
    const f = innermost(d.getStart(), d.end);
    const type = siteType(s);
    if (f && type) { entities.push({ kind: "local", fn: f, d, name: s.param!, type, from: "the run saw nothing else" }); typedLocals.add(d); }
  }
  // A variable that holds an object literal: the object's type from what the run saw at each of its keys (property
  // sites), `{ sku: string; qty: number }`; a key the run saw nothing typed at holds `any`. Only where one key at least
  // has a type and none holds a function (a method's `this` is the object's).
  const propertyType = new Map<number, string | null>();
  for (const s of sites) if (s.kind === "property") propertyType.set(s.start, siteType(s));
  for (const [id, d] of declOf) {
    const lit = d["initializer"] as AnyNode | undefined;
    if (typedLocals.has(d) || d["type"] || lit?.kind !== SyntaxKind.ObjectLiteralExpression || inLoopHead(d)) continue;
    const props = lit["properties"]["nodes"] as AnyNode[];
    if (props.length === 0 || !props.every((p) => (p.kind === SyntaxKind.PropertyAssignment || p.kind === SyntaxKind.ShorthandPropertyAssignment) && p["name"]?.kind === SyntaxKind.Identifier)) continue;
    const fields = props.map((p) => {
      const value = (p.kind === SyntaxKind.PropertyAssignment ? p["initializer"] : p["name"]) as AnyNode;
      return { key: (p["name"] as AnyNode).getText(), type: propertyType.get(value.getStart()) ?? null, fn: value.kind === SyntaxKind.FunctionExpression || value.kind === SyntaxKind.ArrowFunction };
    });
    if (fields.some((f) => f.fn) || !fields.some((f) => f.type)) continue;
    const f = innermost(d.getStart(), d.end);
    if (!f) continue;
    const type = `{ ${fields.map((x) => `${x.key}: ${x.type ?? "any"}`).join("; ")} }`;
    entities.push({ kind: "local", fn: f, d, name: id.getText(), type, from: "the run saw nothing else at its keys" });
    typedLocals.add(d);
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
      const at = (call["arguments"]["nodes"] as AnyNode[]).indexOf(r), t = handedTo.get(`${call["expression"].getText()}#${at}`);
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
      if ((p.kind === SyntaxKind.CallExpression || p.kind === SyntaxKind.NewExpression) && (p["arguments"]?.["nodes"] as AnyNode[] | undefined)?.includes(e)) {
        const target = p["expression"] as AnyNode, at = (p["arguments"]["nodes"] as AnyNode[]).indexOf(e);
        if (p.kind === SyntaxKind.NewExpression ? TYPED_ARRAYS.test(target.getText()) : READERS.test(target.getText())) return null;
        const g = target.kind === SyntaxKind.Identifier ? callee(target.getText(), p) : undefined;
        if (g && listOf("param", g, (g.node["parameters"]["nodes"] as AnyNode[])[at]?.["name"]?.getText(), at)?.type === type) return null;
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
          const arg = (call["arguments"]["nodes"] as AnyNode[])[e.index];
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
      const ps = e.fn.node["parameters"]["nodes"] as AnyNode[];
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
        summary: `'${e.name}' in '${fn}' is typed ${e.type}, ${e.from === "the run saw nothing else" ? "from the run" : `as ${e.from}`}`, assumption: `'${e.name}' in '${fn}' holds only ${plural(e.type)} (${e.from})` });
    }
  }
  // The fields the run saw stored (`this.f = v` in a class's constructor or methods): per `Class.field`, the type every
  // store agreed on (fieldTypes writes it on the class's declaration).
  // The class a function's `this` is (an ES5 class: its constructor, or a method assigned to its prototype).
  const ownerOf = (f: Fn): string | undefined => {
    const holder = f.node.parent, left = holder?.kind === SyntaxKind.BinaryExpression && holder["right"] === f.node ? (holder["left"] as AnyNode).getText() : "";
    return f.node.kind === SyntaxKind.FunctionDeclaration ? f.name ?? undefined : /^([A-Za-z_$][\w$]*)\.prototype\.[\w$]+$/.exec(left)?.[1];
  };
  const fieldRun = new Map<string, string | null>();
  for (const s of sites) {
    if (s.kind !== "field") continue;
    const name = /^this\s*\.\s*([A-Za-z_$][\w$]*)/.exec(text.slice(s.start))?.[1], f = innermost(s.start, s.end);
    if (!name || !f) continue;
    const owner = ownerOf(f);
    if (!owner) continue;
    const key = `${owner}.${name}`, t = siteType(s);
    fieldRun.set(key, fieldRun.has(key) && fieldRun.get(key) !== t ? null : t);
  }
  const fields = new Map([...fieldRun].flatMap(([k, t]): [string, string][] => (t ? [[k, t]] : [])));
  const { maps, lookups } = mapValues(copy, text, sf, sites, siteType, (node) => { const f = innermost(node.getStart(), node.end); return f ? ownerOf(f) : undefined; },
    (node) => { const f = innermost(node.getStart(), node.end); return f ? fnName(f) : "(module)"; });
  return { edits: edits.sort((a, b) => a.start - b.start), left, fields, maps, lookups };
}

/** A `!` a lookup in a map the copy types can take: the run found a value each time it made it. */
export interface MapLookup { map: string; edit: MigrationEdit }

/** The maps of the module's classes: an object a class keeps in a field and writes by computed key (`this.items[sku] =
 * plant`). Per `Class.field`, the one type of every value the run saw stored so, when every such store in the module
 * ran and all agreed (fieldTypes writes `Record<string, T | undefined>`: a key not stored reads undefined); and the
 * lookups (`this.items[sku]`) where the run found a value every time, in a place that uses the value (not a test of
 * it): there a `!` says the value is there, as the run saw. */
function mapValues(copy: string, text: string, sf: AnyNode, sites: readonly CopySite[], siteType: (s: CopySite) => string | null,
  ownerOf: (node: AnyNode) => string | undefined, fnOf: (node: AnyNode) => string): { maps: Map<string, string>; lookups: MapLookup[] } {
  const at = new Map<string, CopySite>();
  for (const s of sites) if (s.kind === "element" || s.kind === "lookup") at.set(`${s.kind}@${s.start}:${s.end}`, s);
  const nullish = (s: CopySite) => s.type === "null" || s.type === "undefined" || !!s.kinds?.some((k) => k === "null" || k === "undefined");
  const stored = new Map<string, Set<string | null>>(), reads: { map: string; access: AnyNode; site: CopySite | undefined }[] = [];
  /** `this.f[k]` in a method of the class `this` is: the map's `Class.f`. A constant key is a property, not a lookup. */
  const mapOf = (access: AnyNode): string | undefined => {
    const target = access["expression"] as AnyNode, key = access["argumentExpression"] as AnyNode;
    if (target?.kind !== SyntaxKind.PropertyAccessExpression || (target["expression"] as AnyNode).kind !== SyntaxKind.ThisKeyword) return undefined;
    if (key.kind === SyntaxKind.StringLiteral || key.kind === SyntaxKind.NumericLiteral || key.kind === SyntaxKind.NoSubstitutionTemplateLiteral) return undefined;
    const owner = ownerOf(access);
    return owner ? `${owner}.${(target["name"] as AnyNode).getText()}` : undefined;
  };
  walkPreorder(sf as never, (node) => {
    const n = node as unknown as AnyNode;
    if (n.kind !== SyntaxKind.ElementAccessExpression) return undefined;
    const map = mapOf(n);
    if (!map) return undefined;
    const p = n.parent!;
    if (p.kind === SyntaxKind.BinaryExpression && p["left"] === n && (p["operatorToken"] as AnyNode).kind >= SyntaxKind.FirstAssignment && (p["operatorToken"] as AnyNode).kind <= SyntaxKind.LastAssignment) {
      // A store: its value's type, or unknown (a store the run did not make, or of a value no type names).
      const s = at.get(`element@${p.getStart()}:${p.end}`);
      stored.set(map, (stored.get(map) ?? new Set()).add(s && !nullish(s) ? siteType(s) : null));
    } else if (p.kind !== SyntaxKind.DeleteExpression) reads.push({ map, access: n, site: at.get(`lookup@${n.getStart()}:${n.end}`) });
    return undefined;
  });
  const maps = new Map<string, string>();
  for (const [map, types] of stored) if (types.size === 1 && [...types][0]) maps.set(map, [...types][0]!);
  const lookups: MapLookup[] = [];
  for (const { map, access, site } of reads) {
    const type = maps.get(map);
    if (!type || !site || nullish(site) || !usesValue(access)) continue;
    const at = access.end;
    lookups.push({ map, edit: { rule: "lookup-found", level: "assume", file: copy, start: at, end: at, text: "!", line: lineOf(text, at),
      summary: `the '${map}' lookup in '${fnOf(access)}' finds ${article(type)}`,
      assumption: `the '${map}' lookup at line ${lineOf(text, access.getStart())} finds a value (every one the run made there did)` } });
  }
  return { maps, lookups };
}

/** Whether an expression's value is used as it is (stored, passed, returned, read from), not tested (`if (m[k])`,
 * `m[k] || []`, `!m[k]`): a `!` there would turn the test into a throw. */
function usesValue(e: AnyNode): boolean {
  let x = e, p = e.parent;
  while (p?.kind === SyntaxKind.ParenthesizedExpression) { x = p; p = p.parent; }
  if (!p) return false;
  switch (p.kind) {
    case SyntaxKind.VariableDeclaration: return p["initializer"] === x;
    case SyntaxKind.ReturnStatement: case SyntaxKind.ArrayLiteralExpression: case SyntaxKind.SpreadElement: return true;
    case SyntaxKind.PropertyAccessExpression: case SyntaxKind.ElementAccessExpression: return p["expression"] === x;
    case SyntaxKind.CallExpression: case SyntaxKind.NewExpression: return true;
    case SyntaxKind.PropertyAssignment: return p["initializer"] === x;
    case SyntaxKind.ConditionalExpression: return p["condition"] !== x;
    case SyntaxKind.BinaryExpression: return (p["operatorToken"] as AnyNode).kind === SyntaxKind.EqualsToken && p["right"] === x;
    default: return false;
  }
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
/** A type in a sentence: "a number", "an EventHub", "a Plant or null", "number[]", "a list", "a map". */
const article = (type: string): string => {
  if (LIST_TYPES.has(type)) return type;
  if (type === "any[]") return "a list";
  if (/^Record<string, /.test(type)) return "a map";
  const words = type.split(" | ").join(" or ");
  return `${/^[aeiouAEIOU]/.test(words) ? "an" : "a"} ${words}`;
};
/** What a variable of a type holds, in a sentence: "numbers", "Plant or null values", "number[]". */
const plural = (type: string): string => LIST_TYPES.has(type) ? type : SCALAR_TYPES.has(type) ? `${type}s` : `${type.split(" | ").join(" or ")} values`;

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
  /** The copy's own rewrites, in the copy as it is: ES5 classes written as classes, `arguments` as a rest parameter,
   * parameters the run saw omitted marked optional, a number argument converted as JavaScript converts it
   * (copyShape). */
  rewrites: MigrationEdit[];
  /** The classes it writes (profile/ts-copy-classes.ts). */
  classes: PrototypeClass[];
}

/** The TypeScript copies of the program's JavaScript modules that the run typed: each module's copy type-checks as it
 * is, and its edits are planned with the copies in the program (migrate/engine.ts). The modules left out say why. */
export async function planCopies(o: {
  entry: string; root: string; files: ReadonlyMap<string, string>; sites: readonly CopySite[]; declared: readonly DeclaredParam[];
  level: "exact" | "assume"; npmStatic?: string[]; log: (line: string) => void;
}): Promise<{ copies: Map<string, PlannedCopy>; leftOut: { file: string; why: string }[] }> {
  const { planMigration, programDiagnostics, applyEdits } = await import("../migrate/engine.js");
  const rel = (f: string) => relative(o.root, f).split(sep).join("/");
  const leftOut: { file: string; why: string }[] = [];
  const ready = new Map<string, { as: string; base: string; start: string; edits: MigrationEdit[]; left: string[]; shape: MigrationEdit[]; rewrites: MigrationEdit[]; classes: PrototypeClass[]; fields: Map<string, string>; maps: Map<string, string>; lookups: MapLookup[] }>();
  const byFile = new Map<string, CopySite[]>(), allOf = new Map<string, CopySite[]>();
  for (const s of o.sites) {
    allOf.set(s.file, [...(allOf.get(s.file) ?? []), s]);
    // A site with one kind, a parameter the run saw left out, objects of the program's classes, or a field's store.
    if ((s.type && (SCALAR[s.type] || LIST[s.type] || s.type === "emptyList")) || s.classes?.length || (s.kind === "param" && s.kinds?.includes("undefined")) || s.kind === "field" || s.kind === "property" || s.kind === "element" || s.kind === "lookup")
      byFile.set(s.file, [...(byFile.get(s.file) ?? []), s]);
  }
  const entry = resolve(o.entry);
  for (const [file, sites] of [...byFile].sort(([a], [b]) => a.localeCompare(b))) {
    const text = o.files.get(file);
    if (text === undefined || packageOfPath(file.split(sep).join("/")) !== null || /\bfrom\s*['"]node:test['"]/.test(text)) continue;
    const refused = copyRefusal(file, text);
    if (refused) { leftOut.push({ file: rel(file), why: refused }); continue; }
    const importers = importersOf(file, o.files);
    const across = importers.length > 0 && importers.every((f) => /\.[cm]?tsx?$/.test(f));
    const namer = classNamer(file, text, o.root, o.files);
    const typed = copyEdits(file, text, sites, o.declared.filter((d) => d.file === file), across, namer.type);
    // The copy's shape first: what a TypeScript file needs written differently to mean what the JavaScript does.
    const shape = copyShape(file, text, allOf.get(file) ?? [], o.files, namer.imports());
    if (shape.refused) { leftOut.push({ file: rel(file), why: shape.refused }); continue; }
    // A type that would go where the shape rewrites (a parameter that became a binding of the rest array) is left out.
    const inside = (e: MigrationEdit) => shape.edits.some((x) => x.end > x.start && x.start <= e.start && e.end <= x.end);
    const edits = typed.edits.filter((e) => !inside(e));
    const left = [...typed.left, ...typed.edits.filter(inside).map((e) => `${e.summary}: its parameter list is rewritten (${e.line})`)];
    if (edits.length === 0) { leftOut.push({ file: rel(file), why: "the run typed nothing in it a copy could write down" }); continue; }
    ready.set(file, { as: typeScriptCopyPath(file)!, base: text, start: text, edits, left, shape: shape.edits, rewrites: shape.edits, classes: shape.classes, fields: typed.fields, maps: typed.maps, lookups: typed.lookups });
  }
  const copies = new Map<string, PlannedCopy>();
  if (ready.size === 0) return { copies, leftOut };
  /** The edit a `!` goes with (dropped with it). */
  const requires = new WeakMap<MigrationEdit, MigrationEdit>();
  // Each copy, as it is, must type-check: what the program reports with it and not without it leaves the module out.
  const key = (d: ScrDiagnostic) => `${d.code}|${d.loc?.file ?? ""}|${d.message}`;
  const outer = virtualSourcesNow();
  const without = new Set(programDiagnostics(entry, o.npmStatic).map(key));
  try {
    for (const [file, c] of [...ready]) {
      // What JavaScript leaves untyped stays so: the check is as lenient there (frontend/tsc-codes.ts,
      // JS_UNTYPED_TSC_CODES), an empty Set or Map holds `any`, and an object literal that gains properties later is `any`.
      const anys = [...c.shape, ...emptyCollections(c.as, c.base)];
      let fresh: ScrDiagnostic[] = [];
      for (let round = 0; round < 4; round++) {
        c.start = applyEdits(c.base, anys);
        setVirtualSources(new Map([...outer, [c.as, c.start]]));
        fresh = programDiagnostics(file === entry ? c.as : entry, o.npmStatic).filter((d) => !without.has(key(d)) && !(d.loc?.file && resolve(d.loc.file) === file));
        const more = [...growingObjects(c.as, c.base, fresh, anys), ...numberArguments(c.as, c.base, fresh, anys)];
        if (more.length === 0) break;
        anys.push(...more);
        c.rewrites.push(...more.filter((e) => e.rule === "number-argument"));
      }
      if (fresh.length) { ready.delete(file); leftOut.push({ file: rel(file), why: `its TypeScript copy does not type-check as it is: ${fresh[0]!.code} ${fresh[0]!.message.slice(0, 160)} (line ${backLine(c.start, c.base, anys, fresh[0]!)})` }); continue; }
      c.shape = anys;
    }
    // The copies together: one module's copy can call another's (a method's parameters, now counted). A copy that does
    // not type-check beside the others is left out, until the rest do.
    for (let round = 0; round < 8 && ready.size > 1; round++) {
      setVirtualSources(new Map([...outer, ...[...ready.values()].map((c): [string, string] => [c.as, c.start])]));
      const fresh = programDiagnostics(programRoot(entry, [...ready.values()].map((c) => c.as)), o.npmStatic).filter((d) => !without.has(key(d)));
      const failing = [...ready].find(([, c]) => fresh.some((d) => d.loc?.file && resolve(d.loc.file) === c.as));
      if (!failing) break;
      const [file, c] = failing, d = fresh.find((x) => x.loc?.file && resolve(x.loc.file) === c.as)!;
      ready.delete(file);
      leftOut.push({ file: rel(file), why: `beside the other copies, its TypeScript copy does not type-check: ${d.code} ${d.message.slice(0, 160)} (line ${backLine(c.start, c.base, c.shape, d)})` });
    }
    const merges = mergeFunctions(o.files);
    for (const [file, c] of ready) {
      c.edits = rebased(c.edits, c.shape);
      const fields = fieldTypes(c.as, c.start, c.edits, c.fields, c.maps, mergeResolver(file, c.base, merges));
      // A lookup's `!` goes with its map's type.
      const typedMaps = new Set(fields.filter((e) => e.text.startsWith("Record<string, ")).map((e) => /^'([^']+)'/.exec(e.summary ?? "")?.[1]));
      const found = c.lookups.filter((l) => typedMaps.has(l.map)).flatMap((l) => {
        const e = rebasedPoint(l.edit, c.shape), on = fields.find((f) => f.summary?.startsWith(`'${l.map}' `));
        if (e && on) requires.set(e, on);
        return e ? [e] : [];
      });
      c.edits = [...c.edits, ...fields, ...found].sort((a, b) => a.start - b.start);
    }
    if (ready.size === 0) return { copies, leftOut };
    // Where a value the copies now type meets code that reads it as there (`var plant: Plant = catalogue.find(sku)`, the
    // find now `Plant | null`; `shop.find(sku).stock`), TypeScript reports it: the copy says it is there (nonNulls).
    for (let round = 0; round < 4; round++) {
      const texts = new Map([...ready.values()].map((c): [string, string] => [c.as, applyEdits(c.start, c.edits)]));
      setVirtualSources(new Map([...outer, ...texts]));
      const fresh = programDiagnostics(programRoot(entry, [...ready.values()].map((c) => c.as)), o.npmStatic).filter((d) => !without.has(key(d)));
      let more = 0;
      for (const c of ready.values()) {
        const added = nonNulls(c.as, c.start, fresh, c.edits).map(({ edit, on }) => { if (on) requires.set(edit, on); return edit; });
        c.edits = [...c.edits, ...added].sort((a, b) => a.start - b.start);
        more += added.length;
      }
      if (more === 0) break;
    }
    setVirtualSources(new Map([...outer, ...[...ready.values()].map((c): [string, string] => [c.as, c.start])]));
    // The copies' own edits alone: the migration rules (typed ones would take types from the callers the run had, such
    // as a test's literals, and give them to what other modules call) leave the copies alone, here and after.
    const plan = planMigration(programRoot(entry, [...ready.values()].map((c) => c.as)), { level: o.level, rules: [], extraEdits: [...ready.values()].flatMap((c) => c.edits), ...(o.npmStatic ? { npmStatic: o.npmStatic } : {}) });
    for (const [file, c] of ready) {
      let kept = plan.kept.filter((e) => resolve(e.file) === c.as);
      const dropped = plan.dropped.filter((d) => resolve(d.edit.file) === c.as);
      // A `!` goes with the type it serves: a map's lookup with the map's type, a variable's value with the variable's.
      const orphans = kept.filter((e) => requires.has(e) && !kept.includes(requires.get(e)!));
      kept = kept.filter((e) => !orphans.includes(e));
      for (const e of orphans) dropped.push({ edit: e, reason: `it goes with ${requires.get(e)!.summary ?? "a type"}, which was dropped` });
      const functions = [...new Set(kept.flatMap((e) => { const m = /in '([^']+)'|^'([^']+)' returns/.exec(e.summary ?? ""); return m ? [m[1] ?? m[2]!] : []; }))];
      copies.set(file, { as: c.as, base: c.base, start: c.start, text: applyEdits(c.start, kept), kept, dropped, left: c.left, functions, rewrites: c.rewrites, classes: c.classes });
      o.log(`project-gen: ${rel(c.as)}: ${kept.length} types kept of ${c.edits.length}${dropped.length ? ` (${dropped.length} dropped)` : ""}, in ${functions.length} functions; ${c.left.length} list types left out by the limits`);
    }
  } finally { setVirtualSources(outer.size ? outer : null); }
  return { copies, leftOut };
}

/** The program's root for a check or a build with these copies: the entry, or its copy when it has one (nothing imports
 * the entry, so its copy is read only as the root). */
export function programRoot(entry: string, copies: Iterable<string>): string {
  const own = typeScriptCopyPath(resolve(entry));
  return own !== null && [...copies].some((c) => resolve(c) === own) ? own : entry;
}

/** The copy's shape: what a TypeScript file needs written differently to mean what the module's JavaScript does, at
 * the module's offsets, before any type goes in.
 *   - ES5 classes as classes (profile/ts-copy-classes.ts); a module whose classes cannot be written gets no copy.
 *   - A function reading `arguments` takes a rest parameter (migrate/rules.ts, arguments-rest): TypeScript counts a
 *     call's arguments, JavaScript lets a function read more than it names.
 *   - A parameter the run saw omitted (undefined), and those after it, optional (`p?`): JavaScript lets any argument
 *     be left out, TypeScript only a marked one. Not where a parameter after it has a type from the run. */
function copyShape(file: string, text: string, sites: readonly CopySite[], files: ReadonlyMap<string, string>, imports: readonly string[] = []): { edits: MigrationEdit[]; classes: PrototypeClass[]; refused: string | null } {
  const copy = typeScriptCopyPath(file)!;
  const sf = parseSourceFile(copy, text, "ts") as unknown as AnyNode;
  // The classes the copy's types name from other modules: `import type` (nothing at run time), each on its own line
  // after the module's last import, or above its first statement (and the comment that goes with it) with a blank line.
  const importEdits: MigrationEdit[] = [];
  if (imports.length) {
    const statements = sf["statements"]["nodes"] as AnyNode[];
    const last = statements.filter((st) => st.kind === SyntaxKind.ImportDeclaration).pop();
    const first = statements[0];
    let at = last ? last.end : first ? first.getStart() : text.length;
    if (!last && first) {
      // A comment on the lines just above the first statement is its own: the imports go above it.
      at = text.lastIndexOf("\n", at - 1) + 1;
      while (at > 0) {
        const above = text.lastIndexOf("\n", at - 2) + 1, line = text.slice(above, at - 1);
        if (!/^\s*(\/\/|\/\*|\*)/.test(line) || line.trim() === "") break;
        if (/^\s*\/\*/.test(line) && above === 0) break;
        at = above;
      }
    }
    const written = imports.join("\n");
    importEdits.push({ rule: "import-type", level: "exact", file: copy, start: at, end: at, text: last ? `\n${written}` : `${written}\n\n`, line: lineOf(text, at), summary: `the types of ${imports.length === 1 ? "a class" : "classes"} of other modules imported` });
  }
  const classes = prototypeClasses(copy, text, sf, (names) => callsWithoutNew(file, files, names));
  if (classes.refused) return { edits: [], classes: [], refused: `its ES5 classes cannot be written as classes: ${classes.refused}` };
  const edits: MigrationEdit[] = [...importEdits, ...classes.edits.map((e, k) => (k === 0 ? { ...e, assumption: classes.assumptions.join("; ") } : e))];
  const overlaps = (a: MigrationEdit, b: MigrationEdit) => a.start < b.end && b.start < a.end;
  const rested = new Set<string>();
  for (const f of argumentsRestPieces(sf as never, text, copy)) {
    if (f.pieces.some((p) => edits.some((e) => overlaps(e, p)))) continue;
    rested.add(`${f.start}`);
    // The bindings (` let name = args[0];`, right after the body's `{`) go on a line of their own at the body's
    // indentation when the body starts on the next line.
    const laid = f.pieces.map((p) => {
      if (!/^ let /.test(p.text) || p.start !== p.end || text[p.start - 1] !== "{") return p;
      const next = /^[ \t]*\r?\n([ \t]*)\S/.exec(text.slice(p.start));
      if (!next) return p;
      // A method's body: the class indents its lines one step more (ts-copy-classes.ts).
      const lineAt = p.start + next[0].length - next[1]!.length - 1;
      const deeper = classes.edits.some((e) => e.start === lineAt && e.text.startsWith("  ")) ? "  " : "";
      return { ...p, text: `\n${deeper}${next[1]}${p.text.slice(1)}` };
    });
    edits.push(...laid.map((p, k) => ({ ...p, level: f.level, summary: f.summary, ...(k === 0 && f.assumption ? { assumption: f.assumption } : {}) })));
  }
  edits.push(...mapLocals(copy, text, sf));
  const fns = new Map<string, AnyNode>();
  walkPreorder(sf as never, (node) => { const n = node as unknown as AnyNode; if (FUNCTIONS.has(n.kind)) fns.set(`${n.getStart()}:${n.end}`, n); });
  const omitted = new Map<AnyNode, Set<number>>(), typedAt = new Map<AnyNode, Set<number>>();
  for (const s of sites) {
    if (s.kind !== "param" || s.index === undefined) continue;
    const f = fns.get(`${s.start}:${s.end}`);
    if (!f) continue;
    if (s.type === "undefined" || s.kinds?.includes("undefined")) omitted.set(f, (omitted.get(f) ?? new Set()).add(s.index));
    else if (s.type && (SCALAR[s.type] || LIST[s.type])) typedAt.set(f, (typedAt.get(f) ?? new Set()).add(s.index));
  }
  for (const [f, at] of omitted) {
    const params = f["parameters"]["nodes"] as AnyNode[], first = Math.min(...at);
    const rest = params.slice(first);
    if (rest.some((p, k) => typedAt.get(f)?.has(first + k) || p["name"]?.kind !== SyntaxKind.Identifier || p["initializer"] || p["questionToken"] || p["dotDotDotToken"] || p["type"])) continue;
    if (edits.some((e) => e.start < (f["body"] as AnyNode | undefined ?? f).getStart() && f.getStart() < e.end && e.rule === "arguments-rest")) continue;
    const name = fnLabel(f);
    for (const p of rest) {
      const at = (p["name"] as AnyNode).end;
      edits.push({ rule: "optional-from-run", level: "exact", file: copy, start: at, end: at, text: "?", line: lineOf(text, at),
        summary: `'${(p["name"] as AnyNode).getText()}' in '${name}' is optional, as the run saw it left out` });
    }
  }
  return { edits: edits.sort((a, b) => a.start - b.start || a.end - b.end), classes: classes.classes, refused: null };
}

/** The types of the fields a copy's classes declare (`declare f: any`, ts-copy-classes.ts), from what the class's own
 * code assigns them: a number, string or boolean literal, a string concatenation, a parameter the copy types, `[]`
 * (`any[]`), or `{}` used as a map (`Record<string, any>`). Every assignment in the class must agree, and `++`, `--` and
 * compound assignments must fit. Assume edits at the copy's offsets: code outside the class may assign the field too. */
function fieldTypes(copy: string, text: string, typed: readonly MigrationEdit[], run: ReadonlyMap<string, string> = new Map(), maps: ReadonlyMap<string, string> = new Map(),
  mergeOf: (call: AnyNode) => string | null = () => null): MigrationEdit[] {
  const sf = parseSourceFile(copy, text, "ts") as unknown as AnyNode;
  /** The type the copy gives a variable of member `m` (a type edit at its name). */
  const localType = (m: AnyNode, name: string): string | null => {
    let found: string | null = null;
    walkPreorder((m["body"] ?? m) as never, (inner) => {
      const n = inner as unknown as AnyNode;
      if (n.kind === SyntaxKind.VariableDeclaration && (n["name"] as AnyNode | undefined)?.getText() === name) {
        const e = typed.find((x) => x.start === (n["name"] as AnyNode).end && x.end === x.start && x.text.startsWith(": "));
        found = e ? e.text.slice(2) : null;
        return "stop";
      }
      return undefined;
    });
    return found;
  };
  const paramType = (p: AnyNode): string | null => {
    if (p["type"]) return SCALAR_TYPES.has((p["type"] as AnyNode).getText()) ? (p["type"] as AnyNode).getText() : null;
    // A parameter the copy types (a number, string or boolean, or a class), and not an optional one.
    if (p["questionToken"]) return null;
    const e = typed.find((x) => x.start === (p["name"] as AnyNode).end && x.end === x.start && /^: [\w$.]+$/.test(x.text));
    return e ? e.text.slice(2) : null;
  };
  const out: MigrationEdit[] = [];
  walkPreorder(sf as never, (node) => {
    const cls = node as unknown as AnyNode;
    if (cls.kind !== SyntaxKind.ClassDeclaration) return undefined;
    const members = cls["members"]["nodes"] as AnyNode[];
    // The fields the class writing declared (`declare f: any`, or `f!: any` where the constructor assigns them first).
    const declared = members.filter((m) => m.kind === SyntaxKind.PropertyDeclaration && !m["initializer"] && ((m["modifiers"]?.["nodes"] as AnyNode[] | undefined)?.some((x) => x.kind === SyntaxKind.DeclareKeyword) || (m["postfixToken"] as AnyNode | undefined)?.kind === SyntaxKind.ExclamationToken) &&
      (m["type"] as AnyNode | undefined)?.getText() === "any");
    if (declared.length === 0) return "skip";
    const seen = new Map<string, Set<string>>(), merged = new Map<string, string>();
    const see = (field: string, type: string) => seen.set(field, (seen.get(field) ?? new Set()).add(type));
    for (const m of members) {
      if (m.kind !== SyntaxKind.Constructor && m.kind !== SyntaxKind.MethodDeclaration) continue;
      const params = new Map((m["parameters"]["nodes"] as AnyNode[]).filter((p) => p["name"]?.kind === SyntaxKind.Identifier).map((p) => [(p["name"] as AnyNode).getText(), p]));
      walkPreorder((m["body"] ?? m) as never, (inner) => {
        const n = inner as unknown as AnyNode;
        if (n.kind === SyntaxKind.FunctionExpression || n.kind === SyntaxKind.FunctionDeclaration || n.kind === SyntaxKind.ClassDeclaration || n.kind === SyntaxKind.ClassExpression) return "skip";
        // `this.f.push(v)`: a list of what v is (a local the copy types).
        if (n.kind === SyntaxKind.CallExpression && n["expression"]?.kind === SyntaxKind.PropertyAccessExpression && (n["expression"]["name"] as AnyNode).getText() === "push"
            && n["expression"]["expression"]?.kind === SyntaxKind.PropertyAccessExpression && n["expression"]["expression"]["expression"]?.kind === SyntaxKind.ThisKeyword) {
          const field = (n["expression"]["expression"]["name"] as AnyNode).getText(), args = n["arguments"]["nodes"] as AnyNode[];
          const t = args.length === 1 && args[0]!.kind === SyntaxKind.Identifier ? localType(m, args[0]!.getText()) : null;
          see(field, t ? `${t.includes("|") ? `(${t})` : t}[]` : "?");
          return undefined;
        }
        if (n.kind !== SyntaxKind.PropertyAccessExpression || n["expression"]?.kind !== SyntaxKind.ThisKeyword) return undefined;
        const field = (n["name"] as AnyNode).getText(), p = n.parent!;
        if ((p.kind === SyntaxKind.PrefixUnaryExpression || p.kind === SyntaxKind.PostfixUnaryExpression) && (p["operator"] === SyntaxKind.PlusPlusToken || p["operator"] === SyntaxKind.MinusMinusToken)) { see(field, "number"); return undefined; }
        if (p.kind !== SyntaxKind.BinaryExpression || p["left"] !== n) return undefined;
        const op = (p["operatorToken"] as AnyNode).kind, right = p["right"] as AnyNode;
        if (op === SyntaxKind.EqualsToken) {
          // A merge over defaults (`util.extend({}, { lowStock: 3 }, options)`): the defaults' type.
          const merge = mergedType(right, mergeOf);
          if (merge) { see(field, merge.type); merged.set(field, merge.by); }
          else see(field, valueType(right, params, paramType));
        }
        else if (op === SyntaxKind.PlusEqualsToken) see(field, valueType(right, params, paramType) === "string" ? "string" : "+=");
        else if (op > SyntaxKind.FirstAssignment && op <= SyntaxKind.LastAssignment) see(field, "number");
        return undefined;
      });
    }
    for (const d of declared) {
      const field = (d["name"] as AnyNode).getText(), className = (cls["name"] as AnyNode | undefined)?.getText() ?? "(class)";
      // What the run saw the class store in it, when every store agreed.
      const fromRun = run.get(`${className}.${field}`);
      if (fromRun) {
        const at = d["type"] as AnyNode, name = `${className}.${field}`;
        out.push({ rule: "field-type", level: "assume", file: copy, start: at.getStart(), end: at.end, text: fromRun, line: lineOf(text, at.getStart()),
          summary: `'${name}' is typed ${fromRun}, from the run`, assumption: `nothing outside the class stores anything but ${article(fromRun)} in '${name}' (the run saw nothing else)` });
        continue;
      }
      const types = seen.get(field);
      if (!types) continue;
      const set = new Set([...types].map((t) => (t === "+=" ? "number" : t)));
      // A list made empty (`[]`) and filled with one kind of element is a list of it.
      const lists = [...set].filter((t) => t.endsWith("[]") && t !== "any[]");
      if (lists.length === 1 && set.has("any[]")) set.delete("any[]");
      if (set.size !== 1 || [...types].includes("?") || ([...types].includes("+=") && !set.has("number"))) continue;
      const type = [...set][0]!, at = d["type"] as AnyNode, name = `${(cls["name"] as AnyNode | undefined)?.getText() ?? "(class)"}.${field}`;
      // A map (`{}`, written by key): of the values the run saw stored, a key not stored reading undefined.
      const values = type === "Record<string, any>" ? maps.get(name) : undefined;
      if (values) {
        const mapType = `Record<string, ${values.includes("|") ? `(${values})` : values} | undefined>`;
        out.push({ rule: "field-type", level: "assume", file: copy, start: at.getStart(), end: at.end, text: mapType, line: lineOf(text, at.getStart()),
          summary: `'${name}' is a map of ${plural(values)}, from the run`, assumption: `nothing stores anything but ${article(values)} in the map '${name}' (the run saw nothing else)` });
        continue;
      }
      const by = merged.get(field);
      out.push(by ? { rule: "field-type", level: "assume", file: copy, start: at.getStart(), end: at.end, text: type, line: lineOf(text, at.getStart()),
        summary: `'${name}' is typed ${type}, the defaults ${by} merges into it`, assumption: `what ${by} merges over the defaults of '${name}' holds only their keys, each of its default's type; nothing outside the class stores anything else in it` }
        : { rule: "field-type", level: "assume", file: copy, start: at.getStart(), end: at.end, text: type, line: lineOf(text, at.getStart()),
        summary: `'${name}' is typed ${type}, as the class assigns it`, assumption: `nothing outside the class stores anything but ${article(type)} in '${name}'` });
    }
    return "skip";
  });
  return out;
}

const SCALAR_TYPES = new Set(["number", "string", "boolean"]);

/** What a field's assigned value is, for fieldTypes: a type, or "?" when not known. */
function valueType(v: AnyNode, params: ReadonlyMap<string, AnyNode>, paramType: (p: AnyNode) => string | null): string {
  while (v.kind === SyntaxKind.ParenthesizedExpression) v = v["expression"];
  switch (v.kind) {
    case SyntaxKind.NumericLiteral: return "number";
    case SyntaxKind.StringLiteral: case SyntaxKind.NoSubstitutionTemplateLiteral: case SyntaxKind.TemplateExpression: return "string";
    case SyntaxKind.TrueKeyword: case SyntaxKind.FalseKeyword: return "boolean";
    case SyntaxKind.ArrayLiteralExpression: return (v["elements"]["nodes"] as AnyNode[]).length === 0 ? "any[]" : "?";
    case SyntaxKind.ObjectLiteralExpression: return (v["properties"]["nodes"] as AnyNode[]).length === 0 ? "Record<string, any>" : "?";
    case SyntaxKind.PrefixUnaryExpression: return v["operator"] === SyntaxKind.MinusToken && (v["operand"] as AnyNode).kind === SyntaxKind.NumericLiteral ? "number" : "?";
    case SyntaxKind.Identifier: { const p = params.get(v.getText()); return p ? paramType(p) ?? "?" : "?"; }
    case SyntaxKind.BinaryExpression: {
      if ((v["operatorToken"] as AnyNode).kind !== SyntaxKind.PlusToken) return "?";
      return valueType(v["left"], params, paramType) === "string" || valueType(v["right"], params, paramType) === "string" ? "string" : "?";
    }
    default: return "?";
  }
}

/** A merge over defaults: a merge function's call (Object.assign or one of the program's, mergeOf) on a fresh `{}`, then
 * object literals of numbers, strings and booleans (the defaults) and other values (what overrides them, assumed to hold
 * only the defaults' keys, of their types): the defaults' type, a later literal's key winning. Null for any other value. */
function mergedType(v: AnyNode, mergeOf: (call: AnyNode) => string | null): { type: string; by: string } | null {
  while (v.kind === SyntaxKind.ParenthesizedExpression) v = v["expression"];
  if (v.kind !== SyntaxKind.CallExpression) return null;
  const callee = v["expression"] as AnyNode, args = v["arguments"]["nodes"] as AnyNode[];
  const by = callee.getText() === "Object.assign" ? "Object.assign" : mergeOf(v);
  if (!by || args.length < 2 || args[0]!.kind !== SyntaxKind.ObjectLiteralExpression || (args[0]!["properties"]["nodes"] as AnyNode[]).length) return null;
  const keys = new Map<string, string>();
  let literal = false;
  for (const a of args.slice(1)) {
    if (a.kind === SyntaxKind.SpreadElement) return null;
    if (a.kind !== SyntaxKind.ObjectLiteralExpression) continue;
    literal = true;
    for (const p of a["properties"]["nodes"] as AnyNode[]) {
      const name = p["name"] as AnyNode | undefined;
      if (p.kind !== SyntaxKind.PropertyAssignment || (name?.kind !== SyntaxKind.Identifier && name?.kind !== SyntaxKind.StringLiteral)) return null;
      const t = valueType(p["initializer"] as AnyNode, new Map(), () => null);
      if (!SCALAR_TYPES.has(t)) return null;
      keys.set(name.kind === SyntaxKind.StringLiteral ? JSON.stringify(name["text"]) : name.getText(), t);
    }
  }
  if (!literal || keys.size === 0) return null;
  return { type: `{ ${[...keys].map(([k, t]) => `${k}: ${t}`).join("; ")} }`, by: `'${callee.getText()}'` };
}

/** The program's merge functions, by module and the names it exports them by: a function that copies the own
 * properties of its later arguments onto its first and returns the first (`function extend(target) { ... for (var key
 * in source) target[key] = source[key]; ... return target; }`), as Object.assign does. */
export function mergeFunctions(files: ReadonlyMap<string, string>): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const [file, text] of files) {
    if (!/\.[cm]?js$/.test(file) || !/\bfor\s*\(/.test(text)) continue;
    const sf = parseSourceFile(file, text, "js") as unknown as AnyNode, statements = sf["statements"]["nodes"] as AnyNode[];
    const merges = new Set<string>();
    for (const f of statements) {
      if (f.kind !== SyntaxKind.FunctionDeclaration || !f["name"] || !f["body"] || (f["parameters"]["nodes"] as AnyNode[])[0]?.["name"]?.kind !== SyntaxKind.Identifier) continue;
      const target = ((f["parameters"]["nodes"] as AnyNode[])[0]!["name"] as AnyNode).getText();
      let returns = 0, others = 0, copies = 0;
      walkPreorder(f["body"] as never, (node) => {
        const n = node as unknown as AnyNode;
        if (FUNCTIONS.has(n.kind) || n.kind === SyntaxKind.ClassDeclaration || n.kind === SyntaxKind.ClassExpression) return "skip";
        if (n.kind === SyntaxKind.ReturnStatement) { if ((n["expression"] as AnyNode | undefined)?.getText() === target) returns++; else others++; }
        // target[key] = source[key], key the variable of a for-in over source.
        if (n.kind === SyntaxKind.BinaryExpression && (n["operatorToken"] as AnyNode).kind === SyntaxKind.EqualsToken) {
          const l = n["left"] as AnyNode, r = n["right"] as AnyNode;
          if (l.kind !== SyntaxKind.ElementAccessExpression || r.kind !== SyntaxKind.ElementAccessExpression || (l["expression"] as AnyNode).getText() !== target) return undefined;
          const key = (l["argumentExpression"] as AnyNode).getText(), source = (r["expression"] as AnyNode).getText();
          if ((r["argumentExpression"] as AnyNode).getText() !== key) return undefined;
          for (let up = n.parent; up && up !== f; up = up.parent) {
            if (up.kind !== SyntaxKind.ForInStatement || (up["expression"] as AnyNode).getText() !== source) continue;
            const init = up["initializer"] as AnyNode;
            const declared = init.kind === SyntaxKind.VariableDeclarationList ? ((init["declarations"]["nodes"] as AnyNode[])[0]?.["name"] as AnyNode | undefined)?.getText() : init.getText();
            if (declared === key) { copies++; break; }
          }
        }
        return undefined;
      });
      if (returns > 0 && others === 0 && copies > 0) merges.add((f["name"] as AnyNode).getText());
    }
    if (merges.size === 0) continue;
    // The names the module exports them by.
    const names = new Set<string>();
    for (const t of statements) {
      if (t.kind === SyntaxKind.FunctionDeclaration && merges.has((t["name"] as AnyNode | undefined)?.getText() ?? "") && (t["modifiers"]?.["nodes"] as AnyNode[] | undefined)?.some((m) => m.kind === SyntaxKind.ExportKeyword))
        names.add((t["modifiers"]["nodes"] as AnyNode[]).some((m) => m.kind === SyntaxKind.DefaultKeyword) ? "default" : (t["name"] as AnyNode).getText());
      if (t.kind === SyntaxKind.ExportDeclaration && !t["moduleSpecifier"] && t["exportClause"]?.kind === SyntaxKind.NamedExports)
        for (const e of t["exportClause"]["elements"]["nodes"] as AnyNode[]) if (merges.has(((e["propertyName"] ?? e["name"]) as AnyNode).getText())) names.add((e["name"] as AnyNode).getText());
    }
    out.set(file, new Set([...names, ...[...merges].map((m) => `#${m}`)]));
  }
  return out;
}

/** In module `file`, whether a call reaches one of the program's merge functions: by its name in the module, by a named
 * import of it, or as a namespace import's member. The callee as written, or null. */
function mergeResolver(file: string, text: string, merges: ReadonlyMap<string, Set<string>>): (call: AnyNode) => string | null {
  const own = merges.get(file), named = new Map<string, string>(), spaces = new Map<string, string>();
  for (const m of text.matchAll(/import\s*\*\s*as\s+([\w$]+)\s+from\s*["']([^"']+)["']/g)) spaces.set(m[1]!, resolve(dirname(file), m[2]!));
  for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']/g))
    for (const part of m[1]!.split(",")) { const [from, as] = part.trim().split(/\s+as\s+/); if (from) named.set((as ?? from).trim(), `${resolve(dirname(file), m[2]!)}#${from.trim()}`); }
  return (call) => {
    const callee = call["expression"] as AnyNode;
    if (callee.kind === SyntaxKind.Identifier) {
      const name = callee.getText(), via = named.get(name);
      if (own?.has(`#${name}`)) return name;
      if (via) { const [f, n] = via.split("#"); return merges.get(f!)?.has(n!) ? name : null; }
      return null;
    }
    if (callee.kind === SyntaxKind.PropertyAccessExpression && (callee["expression"] as AnyNode).kind === SyntaxKind.Identifier) {
      const f = spaces.get((callee["expression"] as AnyNode).getText());
      return f && merges.get(f)?.has((callee["name"] as AnyNode).getText()) ? callee.getText() : null;
    }
    return null;
  };
}

/** A variable that starts as an empty object literal and is written by a computed key (`var byStatus = {};
 * byStatus[o.status] = 1`): an object used as a map, which JavaScript allows and TypeScript types `{}`. The copy writes
 * the map's type, `Record<string, any>`, as JavaScript treats it. */
function mapLocals(copy: string, text: string, sf: AnyNode): MigrationEdit[] {
  const empty = new Map<string, AnyNode[]>(), written = new Set<string>();
  walkPreorder(sf as never, (node) => {
    const n = node as unknown as AnyNode;
    if (n.kind === SyntaxKind.VariableDeclaration && n["name"]?.kind === SyntaxKind.Identifier && !n["type"] && n["initializer"]?.kind === SyntaxKind.ObjectLiteralExpression && !(n["initializer"]["properties"]["nodes"] as AnyNode[]).length)
      empty.set((n["name"] as AnyNode).getText(), [...(empty.get((n["name"] as AnyNode).getText()) ?? []), n]);
    if (n.kind === SyntaxKind.ElementAccessExpression && n["expression"]?.kind === SyntaxKind.Identifier && n["argumentExpression"]?.kind !== SyntaxKind.StringLiteral && n["argumentExpression"]?.kind !== SyntaxKind.NumericLiteral) {
      const p = n.parent;
      if (p?.kind === SyntaxKind.BinaryExpression && p["left"] === n && (p["operatorToken"] as AnyNode).kind >= SyntaxKind.FirstAssignment && (p["operatorToken"] as AnyNode).kind <= SyntaxKind.LastAssignment) written.add((n["expression"] as AnyNode).getText());
    }
  });
  const out: MigrationEdit[] = [];
  for (const [name, decls] of empty) {
    if (!written.has(name)) continue;
    for (const d of decls) {
      const at = (d["name"] as AnyNode).end;
      out.push({ rule: "map-literal", level: "exact", file: copy, start: at, end: at, text: ": Record<string, any>", line: lineOf(text, at), summary: `'${name}' is an object used as a map, as in the JavaScript` });
    }
  }
  return out;
}

/** How a module names the classes its sites' objects were made by: the class's own name where the module declares it,
 * the binding an import gives it (a namespace's member), or a name an added `import type` brings in (`imports`). Two
 * classes are their base when one extends the other in its module, else both (`A | B`). Null when a class cannot be named
 * (not exported, or its name taken in the module). */
function classNamer(file: string, text: string, root: string, files: ReadonlyMap<string, string>): { type: (classes: readonly SiteClass[]) => string | null; imports: () => string[] } {
  const added = new Map<string, string>();
  const exportsOf = new Map<string, Map<string, string[]>>();
  const exportsIn = (module: string): Map<string, string[]> => {
    let out = exportsOf.get(module);
    if (out) return out;
    exportsOf.set(module, out = new Map());
    const t = files.get(module);
    if (t === undefined) return out;
    const add = (local: string, as: string) => out!.set(local, [...(out!.get(local) ?? []), as]);
    for (const st of (parseSourceFile(module, t, "js") as unknown as AnyNode)["statements"]["nodes"] as AnyNode[]) {
      if (st.kind === SyntaxKind.ExportDeclaration && !st["moduleSpecifier"] && st["exportClause"]?.kind === SyntaxKind.NamedExports)
        for (const el of st["exportClause"]["elements"]["nodes"] as AnyNode[]) add(((el["propertyName"] ?? el["name"]) as AnyNode).getText(), (el["name"] as AnyNode).getText());
      if (st.kind === SyntaxKind.ExportAssignment && !st["isExportEquals"] && st["expression"]?.kind === SyntaxKind.Identifier) add((st["expression"] as AnyNode).getText(), "default");
      if (exported(st) && st["name"]) add((st["name"] as AnyNode).getText(), (st["modifiers"]["nodes"] as AnyNode[]).some((m) => m.kind === SyntaxKind.DefaultKeyword) ? "default" : (st["name"] as AnyNode).getText());
    }
    return out;
  };
  const imports = [...text.matchAll(/\bimport\s+([^;]*?)\s+from\s*(['"])(\.{1,2}\/[^'"]+)\2/g)].map((m) => ({ clause: m[1]!, spec: m[3]!, module: resolve(dirname(file), m[3]!) }));
  const used = (name: string) => new RegExp(`(^|[^\\w$.])${name.replace(/\$/g, "\\$")}([^\\w$]|$)`).test(text);
  const name = (c: SiteClass): string | null => {
    const module = resolve(root, c.file);
    if (module === file) return c.name;
    const as = exportsIn(module).get(c.name) ?? [];
    const named = as.find((a) => a !== "default"), byDefault = as.includes("default");
    for (const i of imports.filter((x) => x.module === module)) {
      const ns = /\*\s*as\s+([A-Za-z_$][\w$]*)/.exec(i.clause);
      if (ns && named) return `${ns[1]}.${named}`;
      const braces = /\{([^}]*)\}/.exec(i.clause);
      if (braces && named) for (const part of braces[1]!.split(",")) { const [a, b] = part.trim().split(/\s+as\s+/); if (a === named) return b ?? a; }
      const def = /^\s*([A-Za-z_$][\w$]*)\s*(?:,|$)/.exec(i.clause);
      if (def && byDefault) return def[1]!;
    }
    const local = named ?? (byDefault ? c.name : null);
    if (local === null) return null;
    const spec = (() => { let r = relative(dirname(file), module).split(sep).join("/"); if (!r.startsWith(".")) r = `./${r}`; return r; })();
    const statement = named ? `import type { ${named} } from "${spec}";` : `import type ${local} from "${spec}";`;
    if (added.get(local) === statement) return local;
    if (added.has(local) || used(local)) return null;
    added.set(local, statement);
    return local;
  };
  /** The class a class extends in its own module (`B.prototype = Object.create(A.prototype)`, `class B extends A`). */
  const baseOf = (c: SiteClass): string | null => {
    const t = files.get(resolve(root, c.file)) ?? "", n = c.name.replace(/\$/g, "\\$");
    return new RegExp(`\\b${n}\\.prototype\\s*=\\s*Object\\.create\\(\\s*([A-Za-z_$][\\w$]*)\\.prototype\\s*\\)`).exec(t)?.[1]
      ?? new RegExp(`\\bclass\\s+${n}\\s+extends\\s+([A-Za-z_$][\\w$]*)\\s*\\{`).exec(t)?.[1] ?? null;
  };
  const type = (classes: readonly SiteClass[]): string | null => {
    if (classes.length === 1) return name(classes[0]!);
    const [a, b] = classes as [SiteClass, SiteClass];
    if (a.file === b.file && baseOf(b) === a.name) return name(a);
    if (a.file === b.file && baseOf(a) === b.name) return name(b);
    const na = name(a), nb = name(b);
    return na && nb ? `${na} | ${nb}` : null;
  };
  // One `import type` per module and form, in the order the modules were first needed: the named ones together
  // (`import type { Catalogue, Plant } from "./catalogue.js";`), a default one apart (TypeScript takes no type-only
  // import of both at once).
  const importsWritten = (): string[] => {
    const bySpec = new Map<string, { named: string[]; defaults: string[] }>();
    for (const statement of added.values()) {
      const m = /^import type (?:\{ ([^}]+) \}|([A-Za-z_$][\w$]*)) from "([^"]+)";$/.exec(statement);
      if (!m) continue;
      const entry = bySpec.get(m[3]!) ?? { named: [], defaults: [] };
      bySpec.set(m[3]!, entry);
      if (m[1]) entry.named.push(m[1]); else entry.defaults.push(m[2]!);
    }
    return [...bySpec].flatMap(([spec, e]) => [
      ...(e.named.length ? [`import type { ${e.named.join(", ")} } from "${spec}";`] : []),
      ...e.defaults.map((d) => `import type ${d} from "${spec}";`),
    ]);
  };
  return { type, imports: importsWritten };
}

/** A function's name for a report: its own, its variable's, or the property it is assigned to (`Desk.place` for
 * `Desk.prototype.place = function`). */
function fnLabel(f: AnyNode): string {
  const own = f["name"] as AnyNode | undefined;
  if (own?.kind === SyntaxKind.Identifier) return own.getText();
  const p = f.parent;
  if (p?.kind === SyntaxKind.VariableDeclaration && p["name"]?.kind === SyntaxKind.Identifier) return (p["name"] as AnyNode).getText();
  if (p?.kind === SyntaxKind.BinaryExpression && p["right"] === f) return (p["left"] as AnyNode).getText().replace(".prototype.", ".");
  return "(anonymous)";
}

/** Where a module importing `module` calls one of its exports (by the names `exported`) without `new`: the file and
 * line, or null. Named imports by any local name, a default import, and a namespace's member. */
export function callsWithoutNew(module: string, files: ReadonlyMap<string, string>, exported: readonly string[]): string | null {
  if (exported.length === 0) return null;
  const esc = (x: string) => x.replace(/[$.]/g, (c) => `\\${c}`);
  for (const [file, t] of files) {
    if (file === module) continue;
    for (const m of t.matchAll(/\bimport\s+([^;]*?)\s+from\s*(['"])(\.{1,2}\/[^'"]+)\2/g)) {
      if (resolve(dirname(file), m[3]!) !== module) continue;
      const clause = m[1]!, locals: string[] = [];
      const def = /^\s*([A-Za-z_$][\w$]*)\s*(?:,|$)/.exec(clause);
      if (def && exported.includes("default")) locals.push(def[1]!);
      const ns = /\*\s*as\s+([A-Za-z_$][\w$]*)/.exec(clause);
      if (ns) for (const e of exported) if (e !== "default") locals.push(`${ns[1]}.${e}`);
      const named = /\{([^}]*)\}/.exec(clause);
      if (named) for (const part of named[1]!.split(",")) { const [a, b] = part.trim().split(/\s+as\s+/); if (a && exported.includes(a)) locals.push(b ?? a); }
      for (const local of locals) {
        const hit = new RegExp(`(?<!\\bnew\\s+)(?<![\\w$.])${esc(local)}\\s*(?:\\(|\\.\\s*(?:call|apply)\\s*\\()`).exec(t);
        if (hit) return `${basename(file)}:${lineOf(t, hit.index)}`;
      }
    }
  }
  return null;
}

/** `new Set()`, `new Map()` and their weak kinds, made empty: their elements are `any` in JavaScript and `unknown` in
 * TypeScript, so the copy writes the `any`. */
function emptyCollections(copy: string, base: string): MigrationEdit[] {
  const out: MigrationEdit[] = [];
  walkPreorder(parseSourceFile(copy, base, "ts") as never, (node) => {
    const n = node as unknown as AnyNode, callee = n["expression"] as AnyNode | undefined;
    if (n.kind !== SyntaxKind.NewExpression || callee?.kind !== SyntaxKind.Identifier || n["typeArguments"] || (n["arguments"]?.["nodes"] as AnyNode[] | undefined)?.length) return;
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
  const back = backOffset(done);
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

/** An offset into the copy as checked, as one into the module: the edits before it taken out. One inside an edit's text
 * is the edit's start. */
function backOffset(done: readonly MigrationEdit[]): (at: number) => number {
  const sorted = [...done].sort((a, b) => a.start - b.start || a.end - b.end);
  return (at) => {
    let shift = 0;
    for (const e of sorted) {
      const from = e.start + shift;
      if (from >= at) break;
      if (at < from + e.text.length) return e.start;
      shift += e.text.length - (e.end - e.start);
    }
    return at - shift;
  };
}

/** The module's line of a diagnostic in the copy as checked. */
function backLine(copyText: string, base: string, done: readonly MigrationEdit[], d: ScrDiagnostic): number {
  return d.loc?.start === undefined ? lineOf(copyText, 0) : lineOf(base, backOffset(done)(d.loc.start));
}

/** A number argument of the global isNaN or isFinite that is a string (or a boolean) in the copy: JavaScript converts
 * it (ToNumber), TypeScript reports it. The copy writes the conversion, `isNaN(Number(value))`, the same test for any
 * value but a BigInt, which the checker would name. */
function numberArguments(copy: string, base: string, diagnostics: readonly ScrDiagnostic[], done: readonly MigrationEdit[]): MigrationEdit[] {
  const back = backOffset(done), taken = new Set(done.map((e) => `${e.rule}@${e.start}`));
  const calls = new Map<number, AnyNode>();
  walkPreorder(parseSourceFile(copy, base, "ts") as never, (node) => {
    const n = node as unknown as AnyNode;
    if (n.kind === SyntaxKind.CallExpression && /^(?:isNaN|isFinite)$/.test((n["expression"] as AnyNode).getText()) && (n["arguments"]["nodes"] as AnyNode[]).length === 1) calls.set((n["arguments"]["nodes"] as AnyNode[])[0]!.getStart(), n);
  });
  const out: MigrationEdit[] = [];
  for (const d of diagnostics) {
    if (!d.loc?.file || resolve(d.loc.file) !== copy || !/^Argument of type '(?:string|boolean|true|false|"[^"]*")' is not assignable to parameter of type 'number'/.test(d.message)) continue;
    const call = calls.get(back(d.loc.start));
    if (!call) continue;
    const arg = (call["arguments"]["nodes"] as AnyNode[])[0]!;
    if (taken.has(`number-argument@${arg.getStart()}`)) continue;
    taken.add(`number-argument@${arg.getStart()}`);
    const name = (call["expression"] as AnyNode).getText();
    out.push({ rule: "number-argument", level: "exact", file: copy, start: arg.getStart(), end: arg.getStart(), text: "Number(", line: lineOf(base, arg.getStart()), summary: `${name}'s argument converted as ${name} converts it` });
    out.push({ rule: "number-argument", level: "exact", file: copy, start: arg.end, end: arg.end, text: ")", line: lineOf(base, arg.end), summary: `${name}'s argument converted as ${name} converts it` });
  }
  return out;
}

function exactAny(file: string, text: string, start: number, end: number, written: string): MigrationEdit {
  return { rule: "any-as-in-javascript", level: "exact", file, start, end, text: written, line: lineOf(text, start), summary: "untyped, as in the JavaScript" };
}

/** An insertion at the module's offset (a `!` after an expression), moved into the copy that has the `any`s: after
 * what they insert or replace before it, before what they insert at it (the `!` stays on its expression). Null inside a
 * span they replace. */
function rebasedPoint(e: MigrationEdit, anys: readonly MigrationEdit[]): MigrationEdit | null {
  let shift = 0;
  for (const a of anys) {
    if (a.start < e.start && e.start < a.end) return null;
    if (a.start < e.start && a.end <= e.start) shift += a.text.length - (a.end - a.start);
  }
  return { ...e, start: e.start + shift, end: e.end + shift };
}

/** The `!`s a type-check of the typed copies asks for (`done`: their edits; offsets in `start`, the copy as it is):
 *  - an object TypeScript says is possibly null or undefined, read from or called (`shop.find(sku).stock`): JavaScript
 *    throws a TypeError there, and so does the `!` (exact);
 *  - a variable the run typed with neither null nor undefined (`var plant: Plant`), whose value TypeScript sees may be
 *    one (`catalogue.find(sku)`, now `Plant | null`): the `!` says what the variable's type already assumes. */
function nonNulls(copy: string, start: string, diagnostics: readonly ScrDiagnostic[], done: readonly MigrationEdit[]): { edit: MigrationEdit; on?: MigrationEdit }[] {
  const sf = parseSourceFile(copy, start, "ts") as unknown as AnyNode;
  // The objects read from or called, by their span (`shop.find(sku).stock`: `shop.find(sku)`, `shop.find` and `shop`).
  const objects = new Map<string, AnyNode>(), names = new Map<number, AnyNode>();
  walkPreorder(sf as never, (node) => {
    const n = node as unknown as AnyNode;
    if ((n.kind === SyntaxKind.PropertyAccessExpression || n.kind === SyntaxKind.ElementAccessExpression || n.kind === SyntaxKind.CallExpression) && !n["questionDotToken"]) {
      const object = n["expression"] as AnyNode;
      objects.set(`${object.getStart()}:${object.end}`, object);
    }
    if (n.kind === SyntaxKind.VariableDeclaration && n["name"]?.kind === SyntaxKind.Identifier && n["initializer"]) names.set((n["name"] as AnyNode).getStart(), n);
  });
  const back = backOffset(done), taken = new Set(done.filter((e) => e.text === "!").map((e) => e.start)), out: { edit: MigrationEdit; on?: MigrationEdit }[] = [];
  const bang = (at: number, level: "exact" | "assume", summary: string, on?: MigrationEdit) => {
    if (taken.has(at)) return;
    taken.add(at);
    out.push({ edit: { rule: "non-null", level, file: copy, start: at, end: at, text: "!", line: lineOf(start, at), summary, ...(on?.assumption ? { assumption: on.assumption } : {}) }, ...(on ? { on } : {}) });
  };
  // An expression a `!` can follow as it is (a call, a read, a name), not one it would bind inside (`a || b`).
  const postfixable = (x: AnyNode) => [SyntaxKind.CallExpression, SyntaxKind.PropertyAccessExpression, SyntaxKind.ElementAccessExpression, SyntaxKind.Identifier,
    SyntaxKind.ParenthesizedExpression, SyntaxKind.NonNullExpression].includes(x.kind) && !(x.kind === SyntaxKind.CallExpression && x["questionDotToken"]);
  for (const d of diagnostics) {
    if (!d.loc?.file || resolve(d.loc.file) !== copy || d.loc.start === undefined) continue;
    const at = back(d.loc.start), first = d.message.split("\n")[0]!;
    if (/^(?:Object is possibly|'[^']+' is possibly) '(?:null|undefined)'(?: or 'undefined')?\.$/.test(first)) {
      const object = d.loc.end === undefined ? undefined : objects.get(`${at}:${back(d.loc.end)}`);
      if (object && postfixable(object)) bang(object.end, "exact", `'${object.getText().slice(0, 40)}' is read from as JavaScript reads it (a TypeError if it is not there)`);
      continue;
    }
    const assign = /^Type '(.+)' is not assignable to type '(.+)'\.$/.exec(first);
    const decl = assign && names.get(at);
    if (!assign || !decl) continue;
    // Its type the run's (a type edit at its name), without null and undefined; the value's the same with them.
    const typed = done.find((e) => e.start === (decl["name"] as AnyNode).end && e.end === e.start && e.rule === "local-type-from-run");
    const target = typed?.text.replace(/^: /, ""), arms = assign[1]!.split(" | ").filter((t) => t !== "null" && t !== "undefined");
    if (!typed || !target || /\b(?:null|undefined)\b/.test(target) || arms.join(" | ") !== target || !postfixable(decl["initializer"] as AnyNode)) continue;
    bang((decl["initializer"] as AnyNode).end, "assume", `'${(decl["name"] as AnyNode).getText()}' is given ${article(target)}, as its type says`, typed);
  }
  return out;
}

/** Edits at the module's offsets, moved into the copy that has the `any`s. */
function rebased(edits: readonly MigrationEdit[], anys: readonly MigrationEdit[]): MigrationEdit[] {
  const sorted = [...anys].sort((a, b) => a.start - b.start);
  return edits.map((e) => {
    let shift = 0;
    // An optional mark (`?`) at the same place stays before the type; another insertion there is what the edit replaces.
    const before = (a: MigrationEdit) => a.start < e.start || (a.start === e.start && (a.end > a.start || a.text === "?"));
    for (const a of sorted) if (before(a)) shift += a.text.length - (a.end - a.start);
    const same = sorted.find((a) => a.start === e.start && a.end === a.start && a.text !== "?");
    return same ? { ...e, start: e.start + shift, end: e.start + shift + same.text.length } : { ...e, start: e.start + shift, end: e.end + shift };
  });
}
