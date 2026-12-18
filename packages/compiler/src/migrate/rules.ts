/* Migration rules: source shapes the compiler refuses or compiles slowly, each rewritten into the shape it compiles
 * well. A rule reads one file's syntax tree and proposes text edits; it never reads types. Each edit says how free it
 * is with the program's meaning:
 *   exact   the rewritten code means the same, observably (the reasons are in each rule's comment);
 *   assume  it means the same under an assumption the edit names (a function's `length` is never read, a variable's
 *           declared `any` was only there to allow the fields added after it), and it may change static types.
 * The engine (engine.ts) type-checks every edit it keeps, exact or not, and drops one that brings a new error. Edits
 * keep every line at its number: a rewrite never adds or removes a line break, so diagnostics and stack traces still
 * point at the author's lines. */
import type * as ts from "../frontend/ts7/adapter.js";
import { walkPreorder } from "../frontend/ts7/ast.js";
import { SyntaxKind, NodeFlags } from "../frontend/ts7/enums.js";

/** One proposed text edit: replace [start, end) of `file`'s text with `text`. */
export interface MigrationEdit {
  rule: string;
  level: "exact" | "assume";
  file: string;
  start: number;
  end: number;
  text: string;
  /** 1-based line of `start`, for reports. */
  line: number;
  /** What the edit does, in a few words. */
  summary: string;
  /** The lines (1-based, inclusive) where the program as written has to have a type error about `unknown`: the edit is for
   * that error, and without it there is nothing to edit. */
  forUnknown?: { from: number; to: number };
  /** For an assume edit: what has to hold for it to mean the same. */
  assumption?: string;
  /** For an assume edit: the exact edit to use instead if this one does not type-check. */
  fallback?: MigrationEdit;
}

export interface MigrationRule {
  id: string;
  /** What the rule fixes, for `scriptw migrate --rules`. */
  description: string;
  /** Only for a project whose tsconfig types a catch variable `any`. */
  catchIsAny?: true;
  find(file: ts.SourceFile, text: string, fileName: string): MigrationEdit[];
}

/** The loose view of a syntax node the rules read. */
interface AnyNode { readonly kind: number; readonly pos: number; readonly end: number; readonly flags: number; getStart(): number; getText(): string; readonly parent: AnyNode | undefined; readonly [field: string]: any }
const nodes = (root: ts.Node): AnyNode[] => { const out: AnyNode[] = []; walkPreorder(root, (n) => { out.push(n as unknown as AnyNode); }); return out; };
const lineOf = (text: string, at: number): number => { let line = 1; for (let i = 0; i < at; i++) if (text.charCodeAt(i) === 10) line++; return line; };
const isTs = (fileName: string): boolean => /\.(ts|tsx|mts|cts)$/.test(fileName) && !/\.d\.(ts|mts|cts)$/.test(fileName);

/** A name not used anywhere in `scope` (the first of `wanted`, then numbered). */
function freshName(scope: string, wanted: string): string {
  for (let k = 0; ; k++) {
    const name = k === 0 ? wanted : `${wanted}${k}`;
    if (!new RegExp(`(^|[^\\w$])${name.replace(/\$/g, "\\$")}([^\\w$]|$)`).test(scope)) return name;
  }
}

/* ── arguments → a rest parameter ─────────────────────────────────────────────────────────────────────────────────
 * The compiler refuses `arguments` in TypeScript (SC1090, "a binding form with no lowering"). A function that reads
 * its arguments only through `arguments.length`, `arguments[i]`, `...arguments`, `Array.from(arguments)`,
 * `f.apply(t, arguments)` or `Array.prototype.slice.call(arguments, ...)` (or join, indexOf, lastIndexOf, includes)
 * reads the same values from a rest array:
 * those uses see an array and an arguments object alike. The rename covers arrow functions inside (theirs is the
 * function's own `arguments`) and stops at nested functions and classes (theirs is their own).
 * - No declared parameters: exact. The function's `length` stays 0, and in strict code (every module, every TypeScript
 *   file) an arguments object does not alias parameters anyway.
 * - Plain declared parameters (`a`, `b: number`; no default, rest, optional mark, destructuring or modifier): assume.
 *   They become `let` bindings read from the rest array at the top of the body, which is what the function saw; the
 *   one difference is `f.length`, now 0, so the edit assumes nothing reads it. */
const argumentsRule: MigrationRule = {
  id: "arguments-rest",
  description: "`arguments` (refused, SC1090) becomes a rest parameter",
  find(file, text, fileName) {
    return argumentsRestPieces(file, text, fileName).map((f) => ({
      ...mergeEdits(text, f.pieces), rule: "arguments-rest", file: fileName, line: f.line, level: f.level, summary: f.summary,
      ...(f.assumption ? { assumption: f.assumption } : {}),
    }));
  },
};

/** The arguments-rest rule's edits, one entry per function, each in its pieces (the parameter list, the bindings at the
 * top of the body, each `arguments` read): the rule merges a function's pieces into one edit; project-gen's TypeScript
 * copies (profile/ts-copy.ts) apply them as they are, beside the types it writes into the same function. */
export function argumentsRestPieces(file: ts.SourceFile, text: string, fileName: string): { start: number; end: number; line: number; params: number; level: "exact" | "assume"; summary: string; assumption?: string; pieces: MigrationEdit[] }[] {
  const out: ReturnType<typeof argumentsRestPieces> = [];
  const ts = isTs(fileName);
  const FUNCTIONS = new Set([SyntaxKind.FunctionDeclaration, SyntaxKind.FunctionExpression, SyntaxKind.MethodDeclaration, SyntaxKind.Constructor]);
  const OWN_SCOPE = new Set([...FUNCTIONS, SyntaxKind.GetAccessor, SyntaxKind.SetAccessor, SyntaxKind.ClassDeclaration, SyntaxKind.ClassExpression]);
  for (const fn of nodes(file as unknown as ts.Node)) {
    if (!FUNCTIONS.has(fn.kind) || !fn.body) continue;
    // The `arguments` references that are this function's own.
    const refs: AnyNode[] = [];
    walkPreorder(fn.body as ts.Node, (n) => {
      const node = n as unknown as AnyNode;
      if (OWN_SCOPE.has(node.kind)) return "skip";
      if (node.kind === SyntaxKind.Identifier && node.text === "arguments") refs.push(node);
      return undefined;
    });
    if (refs.length === 0 || !refs.every(allowedUse)) continue;
    const params: readonly AnyNode[] = fn.parameters?.nodes ?? [];
    const plain = params.every((p) => p.name?.kind === SyntaxKind.Identifier && !p.initializer && !p.dotDotDotToken && !p.questionToken && !(p.modifiers?.nodes.length));
    if (!plain) continue;
    const open = text.indexOf("(", (fn.typeParameters?.nodes.length ? fn.typeParameters.nodes[fn.typeParameters.nodes.length - 1].end : fn.name ? fn.name.end : fn.getStart()));
    const close = params.length ? text.indexOf(")", params[params.length - 1]!.end) : text.indexOf(")", open);
    if (open < 0 || close < 0 || close > fn.body.getStart()) continue;
    const name = freshName(fn.getText(), "args");
    const pieces: MigrationEdit[] = [];
    const at = (start: number, end: number, replacement: string): void => { pieces.push({ rule: "arguments-rest", level: "exact", file: fileName, start, end, text: replacement, line: lineOf(text, start), summary: "" }); };
    at(open + 1, close, `...${name}${ts ? ": any[]" : ""}`);
    if (params.length) {
      const binds = params.map((p, k) => `${p.name.text}${ts && p.type ? `: ${p.type.getText()}` : ""} = ${name}[${k}]`).join(", ");
      const brace = fn.body.getStart();
      at(brace + 1, brace + 1, ` let ${binds};`);
    }
    // `Array.prototype.slice.call(arguments, 1)` reads the rest array as `args.slice(1)`: the same call on a real array
    // (no own `slice` to shadow it), and a direct one, where the borrowed form went through a dynamic `.call`.
    const borrowedSpan = (r: AnyNode): AnyNode | null => {
      const call = r.parent;
      if (call?.kind !== SyntaxKind.CallExpression || (call.arguments.nodes as AnyNode[])[0] !== r) return null;
      const callee = call.expression?.getText?.() ?? "";
      if (!/^(?:Array\.prototype|\[\])\.(?:slice|join|indexOf|lastIndexOf|includes)\.call$/.test(callee)) return null;
      return refs.some((o) => o !== r && o.getStart() >= call.getStart() && o.end <= call.end) ? null : call;
    };
    for (const r of refs) {
      const call = borrowedSpan(r);
      if (!call) { at(r.getStart(), r.end, name); continue; }
      const method = /\.(\w+)\.call$/.exec(call.expression.getText())![1], rest = (call.arguments.nodes as AnyNode[]).slice(1).map((x) => x.getText()).join(", ");
      at(call.getStart(), call.end, `${name}.${method}(${rest})`);
    }
    const label = fn.name?.text ? `'${fn.name.text}'` : "a function";
    out.push({
      start: Math.min(...pieces.map((p) => p.start)), end: Math.max(...pieces.map((p) => p.end)), line: lineOf(text, fn.getStart()), params: params.length,
      level: params.length ? "assume" : "exact", summary: `\`arguments\` in ${label} becomes the rest parameter '${name}'`,
      ...(params.length ? { assumption: `nothing reads ${fn.name?.text ? `'${fn.name.text}'` : "the function"}'s length (${params.length} before, 0 after)` } : {}),
      pieces,
    });
  }
  return out;
}

/** Whether an `arguments` reference is one of the uses an array serves alike. */
function allowedUse(ref: AnyNode): boolean {
  const p = ref.parent;
  if (!p) return false;
  if (p.kind === SyntaxKind.PropertyAccessExpression && p.expression === ref) return p.name?.text === "length";
  if (p.kind === SyntaxKind.ElementAccessExpression && p.expression === ref) return true;
  if (p.kind === SyntaxKind.SpreadElement) return true;
  if (p.kind === SyntaxKind.CallExpression && p.expression !== ref) {
    const callee = p.expression?.getText?.() ?? "";
    const args: readonly AnyNode[] = p.arguments?.nodes ?? [];
    if (callee === "Array.from" && args[0] === ref) return true;
    if (/\.apply$/.test(callee) && args[1] === ref) return true;
    // Array methods that read their receiver and keep nothing of it read an array as they read an arguments object.
    if (/^(?:Array\.prototype|\[\])\.(?:slice|join|indexOf|lastIndexOf|includes)\.call$/.test(callee) && args[0] === ref) return true;
  }
  return false;
}

/* ── an object built field by field → a literal ──────────────────────────────────────────────────────────────────
 *   const o: any = {};  o.a = x;  o.b = f(x);     ->   const o = { a: x, b: f(x) };
 * The compiler types an object by its literal: one built by assignments after `{}` is a dynamic bag (and with `any`
 * every read of it is dynamic, about 240 times slower compiled than a typed record). The literal creates the same
 * object (own data properties, in the order first assigned, each with its last value; a `__proto__` key sets the
 * prototype either way) and evaluates the values in the same order. Only a `const`/`let` declaration of an empty
 * literal followed directly by `o.k = value` / `o["k"] = value` statements qualifies, where no value mentions `o`
 * and no comment sits in between: nothing can observe the object before it is complete, since a value that throws
 * leaves the block, and the binding with it.
 * - Keeping the declared type: exact.
 * - Dropping a declared `any`, `{}`, `object` or `Record<string, any|unknown>` so the type is the literal's: assume
 *   (the annotation was only there to allow the assignments). The engine keeps it only if the program still
 *   type-checks, else falls back to the exact edit. */
const LOOSE_TYPES = /^(any|\{\s*\}|object|Record<string,\s*(any|unknown)>|\{\s*\[\s*\w+\s*:\s*string\s*\]\s*:\s*(any|unknown)\s*;?\s*\})$/;
const objectLiteralRule: MigrationRule = {
  id: "object-literal-fields",
  description: "an object built by assigning fields after `{}` becomes one literal (a typed record instead of a dynamic bag)",
  find(file, text, fileName) {
    const edits: MigrationEdit[] = [];
    const LISTS = new Set([SyntaxKind.SourceFile, SyntaxKind.Block, SyntaxKind.CaseClause, SyntaxKind.DefaultClause, SyntaxKind.ModuleBlock]);
    for (const list of nodes(file as unknown as ts.Node)) {
      if (!LISTS.has(list.kind)) continue;
      const stmts: readonly AnyNode[] = list.statements?.nodes ?? [];
      for (let i = 0; i < stmts.length; i++) {
        const decl = stmts[i]!;
        if (decl.kind !== SyntaxKind.VariableStatement) continue;
        const dl = decl.declarationList;
        if (!dl || !(dl.flags & (NodeFlags.Let | NodeFlags.Const)) || dl.declarations?.nodes.length !== 1) continue;
        const v = dl.declarations.nodes[0];
        if (v.name?.kind !== SyntaxKind.Identifier || v.initializer?.kind !== SyntaxKind.ObjectLiteralExpression || v.initializer.properties?.nodes.length) continue;
        if (decl.modifiers?.nodes.length) continue; // export const o = {} stays: its importers may read it before the assignments
        const name: string = v.name.text;
        const fields: { key: string; value: string; stmt: AnyNode }[] = [];
        for (let j = i + 1; j < stmts.length; j++) {
          const field = fieldAssignment(stmts[j]!, name, text);
          if (!field) break;
          fields.push({ ...field, stmt: stmts[j]! });
        }
        if (fields.length === 0) continue;
        const last = fields[fields.length - 1]!.stmt;
        // Comments between the statements would be lost: leave such a run as it is.
        const between = [decl, ...fields.map((f) => f.stmt)].slice(1).map((s, k) => text.slice([decl, ...fields.map((f) => f.stmt)][k]!.end, s.getStart()));
        if (between.some((gap) => /\/[/*]/.test(gap))) continue;
        const keyword = dl.flags & NodeFlags.Const ? "const" : "let";
        const typed = v.type ? `: ${v.type.getText()}` : "";
        // Each property on its statement's line, the statements' own spacing between them.
        const body = fields.map((f, k) => `${between[k]}${f.key === f.value && /^[A-Za-z_$][\w$]*$/.test(f.key) ? f.key : `${f.key}: ${f.value}`}`).join(",");
        const literal = (annotation: string) => `${keyword} ${name}${annotation} = {${body} };`;
        const base = { rule: this.id, file: fileName, start: decl.getStart(), end: last.end, line: lineOf(text, decl.getStart()) };
        const exact: MigrationEdit = { ...base, level: "exact", text: literal(typed), summary: `'${name}' is built as one literal (${fields.length} field${fields.length > 1 ? "s" : ""})` };
        if (v.type && isTs(fileName) && LOOSE_TYPES.test(v.type.getText().trim())) {
          edits.push({ ...base, level: "assume", text: literal(""), summary: `'${name}' is built as one literal, typed by it instead of '${v.type.getText()}'`,
            assumption: `'${name}' was declared '${v.type.getText()}' only to allow the fields assigned after it`, fallback: exact });
        } else edits.push(exact);
        i += fields.length;
      }
    }
    return edits;
  },
};

/** `name.key = value;` or `name["key"] = value;` with a value that does not mention `name`: the key and value text. */
function fieldAssignment(stmt: AnyNode, name: string, text: string): { key: string; value: string } | null {
  if (stmt.kind !== SyntaxKind.ExpressionStatement) return null;
  const e = stmt.expression;
  if (e?.kind !== SyntaxKind.BinaryExpression || e.operatorToken?.kind !== SyntaxKind.EqualsToken) return null;
  const left = e.left;
  let key: string;
  if (left?.kind === SyntaxKind.PropertyAccessExpression && left.expression?.kind === SyntaxKind.Identifier && left.expression.text === name && left.name?.kind === SyntaxKind.Identifier) key = left.name.text;
  else if (left?.kind === SyntaxKind.ElementAccessExpression && left.expression?.kind === SyntaxKind.Identifier && left.expression.text === name &&
    (left.argumentExpression?.kind === SyntaxKind.StringLiteral || left.argumentExpression?.kind === SyntaxKind.NumericLiteral || left.argumentExpression?.kind === SyntaxKind.NoSubstitutionTemplateLiteral)) {
    key = left.argumentExpression.kind === SyntaxKind.NoSubstitutionTemplateLiteral ? JSON.stringify(left.argumentExpression.text) : left.argumentExpression.getText();
  } else return null;
  let mentions = false;
  walkPreorder(e.right as ts.Node, (n) => { const node = n as unknown as AnyNode; if (node.kind === SyntaxKind.Identifier && node.text === name) mentions = true; return mentions ? "stop" : undefined; });
  if (mentions) return null;
  return { key, value: text.slice(e.right.getStart(), e.right.end) };
}

/** Several edits of one file applied as one (non-overlapping pieces, any order). */
function mergeEdits(text: string, pieces: MigrationEdit[]): { start: number; end: number; text: string } {
  const sorted = [...pieces].sort((a, b) => a.start - b.start);
  const start = sorted[0]!.start, end = Math.max(...sorted.map((p) => p.end));
  let out = "", at = start;
  for (const p of sorted) { out += text.slice(at, p.start) + p.text; at = p.end; }
  return { start, end, text: out + text.slice(at, end) };
}

/* ── a loose annotation on an initialized declaration ─────────────────────────────────────────────────────────────
 *   const scale: any = width / 40;   ->   const scale = width / 40;
 * A declaration whose initializer has a type of its own, annotated `any` (or `{}`, `object`, `Record<string, any>`),
 * takes its initializer's type. An assume edit: the annotation may have been there so that later code could store
 * something else, and then the program no longer type-checks, which the engine sees and the edit is not applied.
 * An empty `{}` initializer is object-literal-fields' case. */
const dropLooseRule: MigrationRule = {
  id: "drop-loose-annotation",
  description: "`: any` (or `object`, `Record<string, any>`) on an initialized declaration gives way to the initializer's type",
  find(file, text, fileName) {
    if (!isTs(fileName)) return [];
    const edits: MigrationEdit[] = [];
    for (const v of nodes(file as unknown as ts.Node)) {
      if (v.kind !== SyntaxKind.VariableDeclaration || !v.type || !v.initializer || v.name?.kind !== SyntaxKind.Identifier) continue;
      if (!LOOSE_TYPES.test(v.type.getText().trim())) continue;
      if (v.initializer.kind === SyntaxKind.ObjectLiteralExpression && !(v.initializer.properties?.nodes.length)) continue;
      edits.push({ rule: this.id, level: "assume", file: fileName, start: v.name.end, end: v.type.end, text: "", line: lineOf(text, v.getStart()),
        summary: `'${v.name.text}' takes its initializer's type instead of '${v.type.getText()}'`,
        assumption: `'${v.name.text}' was declared '${v.type.getText()}' only for convenience, not to hold other kinds of values later` });
    }
    return edits;
  },
};

/* ── a string-keyed record built from literal keys ────────────────────────────────────────────────────────────────
 *   const weights: Record<string, number> = { hp: 1, mp: 0.5 };   ->   const weights = { hp: 1, mp: 0.5 };
 * A record type (`Record<string, T>`, `{ [k: string]: T }`) on a declaration initialized by an object literal whose
 * keys are all written out: the declaration takes the literal's type, whose fields the compiler lays out as a typed
 * record (a field read is a load, where a string-keyed read is a lookup). An assume edit: the record type may be there
 * so that later code can read or add keys it computes, and then the program no longer type-checks (a computed key on
 * the literal's type is an implicit `any`, an added key is not a field), which the engine sees and keeps the type. */
const RECORD_TYPES = /^(Record<string,\s*[^>]+>|\{\s*\[\s*\w+\s*:\s*string\s*\]\s*:\s*[^;{}]+;?\s*\})$/;
const recordLiteralRule: MigrationRule = {
  id: "record-literal-keys",
  description: "a `Record<string, T>` initialized by a literal with written-out keys takes the literal's type (fields instead of lookups)",
  find(file, text, fileName) {
    if (!isTs(fileName)) return [];
    const edits: MigrationEdit[] = [];
    for (const v of nodes(file as unknown as ts.Node)) {
      if (v.kind !== SyntaxKind.VariableDeclaration || !v.type || v.name?.kind !== SyntaxKind.Identifier) continue;
      const type = v.type.getText().trim();
      if (!RECORD_TYPES.test(type) || LOOSE_TYPES.test(type)) continue; // `any`/`unknown` values are drop-loose-annotation's
      const init = v.initializer;
      if (init?.kind !== SyntaxKind.ObjectLiteralExpression || !init.properties?.nodes.length) continue;
      const named = (init.properties.nodes as readonly AnyNode[]).every((p) =>
        (p.kind === SyntaxKind.PropertyAssignment || p.kind === SyntaxKind.ShorthandPropertyAssignment) &&
        (p.name.kind === SyntaxKind.Identifier || p.name.kind === SyntaxKind.StringLiteral || p.name.kind === SyntaxKind.NumericLiteral));
      if (!named) continue;
      edits.push({ rule: this.id, level: "assume", file: fileName, start: v.name.end, end: v.type.end, text: "", line: lineOf(text, v.getStart()),
        summary: `'${v.name.text}' takes its literal's fields instead of '${type}'`,
        assumption: `'${v.name.text}' is read and written only by the keys its literal names` });
    }
    return edits;
  },
};

/* ── a catch variable the project types `any` ───────────────────────────────────────────────────────
 *   catch (e) { log(e.message); }   ->   catch (e: any) { log(e.message); }
 * The compiler requires `useUnknownInCatchVariables` (SC0002), under which a read such as `e.message` is an error. A
 * project that turns the setting off types every catch variable `any`; the annotation says the same at each clause, so
 * it is exact, and the setting can then be turned on. A variable nothing reads needs no annotation, and neither does one
 * whose reads take an `unknown` (`log(e)`): it stays checked. */
const catchAnyRule: MigrationRule = {
  id: "catch-any",
  description: "a catch variable the project's settings type `any` says so (`catch (e: any)`), and `useUnknownInCatchVariables` can be turned on",
  catchIsAny: true,
  find(file, text, fileName) {
    if (!isTs(fileName)) return [];
    const edits: MigrationEdit[] = [];
    const NAMED = new Set<number>([SyntaxKind.PropertyAccessExpression, SyntaxKind.PropertyAssignment, SyntaxKind.MethodDeclaration, SyntaxKind.PropertyDeclaration]);
    for (const clause of nodes(file as unknown as ts.Node)) {
      if (clause.kind !== SyntaxKind.CatchClause) continue;
      const v = clause.variableDeclaration as AnyNode | undefined;
      if (!v || v.type) continue;
      const plain = v.name.kind === SyntaxKind.Identifier;
      const read = !plain || nodes(clause.block as ts.Node).some((n) => n.kind === SyntaxKind.Identifier && n.text === v.name.text &&
        !(n.parent && NAMED.has(n.parent.kind) && n.parent.name === n));
      if (!read) continue;
      edits.push({ rule: this.id, level: "exact", file: fileName, start: v.name.end, end: v.name.end, text: ": any", line: lineOf(text, v.getStart()),
        forUnknown: { from: lineOf(text, v.getStart()), to: lineOf(text, clause.end) },
        summary: `${plain ? `'${v.name.text}'` : "the caught value"} is 'any' by annotation, as the project's settings type it` });
    }
    return edits;
  },
};

export const RULES: readonly MigrationRule[] = [argumentsRule, objectLiteralRule, dropLooseRule, recordLiteralRule, catchAnyRule];
