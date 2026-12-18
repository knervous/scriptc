/* project-gen's TypeScript copies (profile/ts-copy.ts): a JavaScript module's ES5 classes written as ES classes.
 *
 * An ES5 class is a constructor function with its methods assigned to its prototype right after it:
 *
 *     function Seedling(sku, opts) {                    class Seedling extends Plant {
 *       Plant.call(this, sku, opts);                      declare weeks: any;
 *       this.weeks = opts.weeks;
 *     }                                                   constructor(sku, opts) {
 *     Seedling.prototype = Object.create(Plant.prototype);  super(sku, opts);
 *     Seedling.prototype.constructor = Seedling;            this.weeks = opts.weeks;
 *     Seedling.prototype.label = function () {   ->       }
 *       return this.name;                                 label() {
 *     };                                                    return this.name;
 *                                                         }
 *                                                       }
 *
 * In a JavaScript file TypeScript reads such a function as a class; in a TypeScript file it does not (its instances are
 * `any`, and the compiler refuses its prototype assignments), so the copy writes the class, laid out as one would write
 * it: each declared field on its own line, the members indented one step, the prototype's set-up lines gone and the
 * class's `}` on its own line. Every edit is an insertion or replacement at the module's offsets, so a diagnostic in
 * the copy maps back to the module by offset (ts-copy.ts backOffset), not by line. The fields the class's code assigns
 * or reads through `this` are declared, `any` until a type is known: as fields
 * (`sku!: any`) where the constructor assigns every one of them first thing, in that order, before anything can see the
 * instance (constructedFirst: an instance has them from the start then, as the function's had them from its first
 * lines); else with `declare` (nothing is added to an instance at run time: a field exists once assigned, which the
 * compiler tracks per store). A base's method called on `this` through its prototype (`Plant.prototype.label.call(this)`)
 * is `super.label()`: the same function, as the class's prototype chain is its base's. A class is written only where it
 * means the same:
 *   - the run of prototype assignments follows the function with nothing between, and nothing else in the program
 *     touches the function's prototype or assigns a property of the function (a static);
 *   - nothing calls the function without `new` (a class throws), here or in a module importing it, but a subclass's
 *     constructor calling its base first (`Base.call(this, ...)`, which becomes `super(...)`);
 *   - no code runs before the declaration that could reach the class (a class is not hoisted, a function is);
 *   - the constructor returns no object of its own.
 * Two assumptions remain, which each class names: nothing lists the prototype's methods (a class's methods are not
 * enumerable, assigned ones are), and nothing reads the subclass's static side through its base. */
import { walkPreorder } from "../frontend/ts7/ast.js";
import { SyntaxKind } from "../frontend/ts7/enums.js";
import type { MigrationEdit } from "../migrate/rules.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
interface AnyNode { readonly kind: number; readonly pos: number; readonly end: number; getStart(): number; getText(): string; readonly parent: AnyNode | undefined; readonly [field: string]: any }

/** A class the copy writes. */
export interface PrototypeClass { name: string; line: number; base?: string; methods: string[]; fields: string[] }
export interface PrototypeClasses { edits: MigrationEdit[]; classes: PrototypeClass[]; assumptions: string[]; refused: string | null }

const lineOf = (text: string, at: number): number => text.slice(0, at).split("\n").length;
const OWN_THIS = new Set<number>([SyntaxKind.FunctionDeclaration, SyntaxKind.FunctionExpression, SyntaxKind.ClassDeclaration, SyntaxKind.ClassExpression,
  SyntaxKind.MethodDeclaration, SyntaxKind.Constructor, SyntaxKind.GetAccessor, SyntaxKind.SetAccessor]);
const hasModifier = (n: AnyNode, kind: number): boolean => (n["modifiers"]?.["nodes"] as AnyNode[] | undefined)?.some((m) => m.kind === kind) === true;

/** `F.prototype`: whether `n` is it, for the name `name` (any name when not given). */
function isPrototypeOf(n: AnyNode | undefined, name?: string): boolean {
  return n?.kind === SyntaxKind.PropertyAccessExpression && (n["name"] as AnyNode).getText() === "prototype" &&
    n["expression"]?.kind === SyntaxKind.Identifier && (name === undefined || (n["expression"] as AnyNode).getText() === name);
}

/** Whether `n` is written where it stands: an assignment's left side, or the operand of ++ or --. */
function written(n: AnyNode): boolean {
  const p = n.parent;
  if (!p) return false;
  if (p.kind === SyntaxKind.BinaryExpression) {
    const op = (p["operatorToken"] as AnyNode).kind;
    return p["left"] === n && op >= SyntaxKind.FirstAssignment && op <= SyntaxKind.LastAssignment;
  }
  if (p.kind === SyntaxKind.PrefixUnaryExpression || p.kind === SyntaxKind.PostfixUnaryExpression) {
    return p["operator"] === SyntaxKind.PlusPlusToken || p["operator"] === SyntaxKind.MinusMinusToken;
  }
  return false;
}

/** The `this.<name>` accesses of a function's body that are its own (arrows inside share its `this`). */
function thisAccesses(body: AnyNode): { name: string; written: boolean }[] {
  const out: { name: string; written: boolean }[] = [];
  walkPreorder(body as never, (node) => {
    const n = node as unknown as AnyNode;
    if (OWN_THIS.has(n.kind)) return "skip";
    if (n.kind === SyntaxKind.PropertyAccessExpression && n["expression"]?.kind === SyntaxKind.ThisKeyword) out.push({ name: (n["name"] as AnyNode).getText(), written: written(n) });
    return undefined;
  });
  return out;
}

interface Run { at: number; next: number; fn: AnyNode; name: string; base: AnyNode | null; methods: { statement: AnyNode; name: string; fn: AnyNode }[]; dropped: AnyNode[] }

/** The `this` uses of `n` outside functions with their own `this` (arrows inside share it). */
function thisUses(n: AnyNode): AnyNode[] {
  const out: AnyNode[] = [];
  walkPreorder(n as never, (node) => {
    const x = node as unknown as AnyNode;
    if (x !== n && OWN_THIS.has(x.kind)) return "skip";
    if (x.kind === SyntaxKind.ThisKeyword) out.push(x);
    return undefined;
  });
  return out;
}

/** The order a constructor assigns its class's `fields` in, when it assigns every one first thing: its top-level
 * statements (after the base's call) up to the last of them are `this.f = value`, whose value reads no `this` but a field
 * assigned before it, or statements that do not use `this` at all. Then no code can see the instance before it has
 * them all, and a class whose instances have them from the start (its fields declared) means the same. Null otherwise. */
function constructedFirst(r: Run, fields: readonly string[]): string[] | null {
  const statements = (r.fn["body"] as AnyNode)["statements"]["nodes"] as AnyNode[], order: string[] = [];
  for (let k = r.base ? 1 : 0; k < statements.length && order.length < fields.length; k++) {
    const t = statements[k]!, e = t.kind === SyntaxKind.ExpressionStatement ? t["expression"] as AnyNode : null;
    const left = e?.kind === SyntaxKind.BinaryExpression && (e["operatorToken"] as AnyNode).kind === SyntaxKind.EqualsToken ? e["left"] as AnyNode : null;
    if (left?.kind === SyntaxKind.PropertyAccessExpression && (left["expression"] as AnyNode).kind === SyntaxKind.ThisKeyword) {
      const reads = thisUses(e!["right"] as AnyNode);
      // `this.g` read, g assigned already (not called: a field holds no method here).
      if (!reads.every((x) => x.parent?.kind === SyntaxKind.PropertyAccessExpression && x.parent["expression"] === x && order.includes((x.parent["name"] as AnyNode).getText()) &&
          !(x.parent.parent?.kind === SyntaxKind.CallExpression && x.parent.parent["expression"] === x.parent))) return null;
      const f = (left["name"] as AnyNode).getText();
      if (!order.includes(f) && fields.includes(f)) order.push(f);
      continue;
    }
    if (thisUses(t).length) return null;
  }
  return order.length === fields.length ? order : null;
}

/** Whether a constructor lets no one see its instance: every `this` in it is a field read or an assignment target. A
 * subclass's fields are declared only under such bases (a base's constructor calling a method the subclass overrides
 * could store into a field the class's definition would then reset). */
function keepsThis(r: Run): boolean {
  return thisUses(r.fn["body"] as AnyNode).every((x) => x.parent?.kind === SyntaxKind.PropertyAccessExpression && x.parent["expression"] === x &&
    !(x.parent.parent?.kind === SyntaxKind.CallExpression && x.parent.parent["expression"] === x.parent) ||
    (r.base !== null && x.parent?.kind === SyntaxKind.CallExpression && (x.parent["arguments"]["nodes"] as AnyNode[])[0] === x && (x.parent["expression"] as AnyNode).getText() === `${r.base.getText()}.call`));
}

/** The module's ES5 classes as ES classes: the copy's edits (at the module's offsets), the classes, the assumptions
 * they make, or why the module's classes cannot be written (then no edits). `calledElsewhere(names)`: where a module
 * importing this one calls one of its exports by these names without `new`, or null. */
export function prototypeClasses(copy: string, text: string, sf: AnyNode, calledElsewhere: (exported: readonly string[]) => string | null): PrototypeClasses {
  const statements = sf["statements"]["nodes"] as AnyNode[];
  const none: PrototypeClasses = { edits: [], classes: [], assumptions: [], refused: null };
  const refuse = (why: string): PrototypeClasses => ({ ...none, refused: why });
  const where = (n: AnyNode) => `line ${lineOf(text, n.getStart())}`;

  // The runs: a function declaration, then its prototype's assignments.
  const runs: Run[] = [];
  for (let i = 0; i < statements.length; i++) {
    const s = statements[i]!;
    if (s.kind !== SyntaxKind.FunctionDeclaration || !s["name"] || !s["body"] || s["asteriskToken"] || hasModifier(s, SyntaxKind.AsyncKeyword)) continue;
    const name = (s["name"] as AnyNode).getText();
    const run: Run = { at: i, next: i + 1, fn: s, name, base: null, methods: [], dropped: [] };
    for (; run.next < statements.length; run.next++) {
      const t = statements[run.next]!, e = t.kind === SyntaxKind.ExpressionStatement ? t["expression"] as AnyNode : null;
      if (!e || e.kind !== SyntaxKind.BinaryExpression || (e["operatorToken"] as AnyNode).kind !== SyntaxKind.EqualsToken) break;
      const left = e["left"] as AnyNode, right = e["right"] as AnyNode;
      if (left.kind === SyntaxKind.PropertyAccessExpression && isPrototypeOf(left["expression"], name)) {
        const member = (left["name"] as AnyNode).getText();
        if (member === "constructor" && right.kind === SyntaxKind.Identifier && right.getText() === name) { run.dropped.push(t); continue; }
        if (member !== "constructor" && right.kind === SyntaxKind.FunctionExpression && !right["asteriskToken"] && !hasModifier(right, SyntaxKind.AsyncKeyword)) { run.methods.push({ statement: t, name: member, fn: right }); continue; }
        break;
      }
      if (isPrototypeOf(left, name) && run.methods.length === 0 && run.base === null && right.kind === SyntaxKind.CallExpression &&
          (right["expression"] as AnyNode).getText() === "Object.create" && (right["arguments"]["nodes"] as AnyNode[]).length === 1) {
        const of = (right["arguments"]["nodes"] as AnyNode[])[0]!;
        if (of.kind !== SyntaxKind.PropertyAccessExpression || (of["name"] as AnyNode).getText() !== "prototype") break;
        run.base = of["expression"] as AnyNode;
        run.dropped.push(t);
        continue;
      }
      break;
    }
    if (run.methods.length || run.base) runs.push(run);
  }
  if (runs.length === 0) return none;

  // The names each local is exported by.
  const exportedAs = new Map<string, string[]>();
  const exportAs = (local: string, as: string) => exportedAs.set(local, [...(exportedAs.get(local) ?? []), as]);
  for (const s of statements) {
    if (s.kind === SyntaxKind.ExportDeclaration && !s["moduleSpecifier"] && s["exportClause"]?.kind === SyntaxKind.NamedExports)
      for (const e of s["exportClause"]["elements"]["nodes"] as AnyNode[]) exportAs(((e["propertyName"] ?? e["name"]) as AnyNode).getText(), (e["name"] as AnyNode).getText());
    if (s.kind === SyntaxKind.ExportAssignment && !s["isExportEquals"] && s["expression"]?.kind === SyntaxKind.Identifier) exportAs((s["expression"] as AnyNode).getText(), "default");
    if (hasModifier(s, SyntaxKind.ExportKeyword) && s["name"]) exportAs((s["name"] as AnyNode).getText(), hasModifier(s, SyntaxKind.DefaultKeyword) ? "default" : (s["name"] as AnyNode).getText());
  }
  const topFunctions = new Set(statements.filter((s) => s.kind === SyntaxKind.FunctionDeclaration && s["name"]).map((s) => (s["name"] as AnyNode).getText()));
  const classNames = new Set(runs.map((r) => r.name));
  // The assignments of the runs (their left sides are the only writes of a prototype allowed), and the super calls.
  // Nodes are told by their span: the syntax tree may hand out a new object for the same node.
  const span = (n: AnyNode) => `${n.getStart()}:${n.end}`;
  const runLefts = new Set<string>(runs.flatMap((r) => [...r.methods.map((m) => m.statement), ...r.dropped].map((t) => span((t["expression"] as AnyNode)["left"] as AnyNode))));
  const superCalls = new Map<string, { callee: AnyNode; run: Run }>();
  for (const r of runs) {
    if (!r.base) continue;
    const first = ((r.fn["body"] as AnyNode)["statements"]["nodes"] as AnyNode[])[0], call = first?.kind === SyntaxKind.ExpressionStatement ? first["expression"] as AnyNode : null;
    const callee = call?.kind === SyntaxKind.CallExpression ? call["expression"] as AnyNode : null;
    if (!call || !callee || callee.getText() !== `${r.base.getText()}.call` || (call["arguments"]["nodes"] as AnyNode[])[0]?.kind !== SyntaxKind.ThisKeyword)
      return refuse(`the constructor of '${r.name}' does not start by calling ${r.base.getText()} on its \`this\` (${where(r.fn)})`);
    superCalls.set(span(callee), { callee, run: r });
  }

  // A base's method called on the instance through the base's prototype, in a method or the constructor of a class
  // that extends it here (`Plant.prototype.label.call(this, ...)`): `super.label(...)`.
  const methodsOf = (name: string): Set<string> => {
    const out = new Set<string>();
    for (let r = byNameOf(name); r; r = r.base ? byNameOf(r.base.getText()) : undefined) for (const m of r.methods) out.add(m.name);
    return out;
  };
  function byNameOf(name: string): Run | undefined { return runs.find((r) => r.name === name); }
  const superMethodCalls: { from: number; to: number; text: string; run: Run; method: string }[] = [];
  for (const r of runs) {
    if (!r.base || !byNameOf(r.base.getText())) continue;
    const base = r.base.getText(), known = methodsOf(base);
    for (const fn of [r.fn, ...r.methods.map((m) => m.fn)]) walkPreorder(fn["body"] as never, (node) => {
      const n = node as unknown as AnyNode;
      if (OWN_THIS.has(n.kind)) return "skip";
      // call(this, ...) on <base>.prototype.<method>
      if (n.kind !== SyntaxKind.CallExpression) return undefined;
      const callee = n["expression"] as AnyNode, args = n["arguments"]["nodes"] as AnyNode[];
      if (callee.kind !== SyntaxKind.PropertyAccessExpression || (callee["name"] as AnyNode).getText() !== "call" || args[0]?.kind !== SyntaxKind.ThisKeyword) return undefined;
      const member = callee["expression"] as AnyNode;
      if (member.kind !== SyntaxKind.PropertyAccessExpression || !isPrototypeOf(member["expression"], base) || !known.has((member["name"] as AnyNode).getText())) return undefined;
      if (args.some((x) => x.kind === SyntaxKind.SpreadElement)) return undefined;
      const method = (member["name"] as AnyNode).getText();
      superMethodCalls.push({ from: member.getStart(), to: args.length > 1 ? args[1]!.getStart() : args[0]!.end, text: `super.${method}(`, run: r, method });
      return undefined;
    });
  }

  // What the program does with each class's function.
  let refused: string | null = null;
  walkPreorder(sf as never, (node) => {
    const n = node as unknown as AnyNode;
    if (refused) return "stop";
    if (n.kind === SyntaxKind.Identifier && n["text"] === "eval") { refused = `the module calls eval (${where(n)})`; return "stop"; }
    if (n.kind !== SyntaxKind.Identifier || !classNames.has(n.getText())) return undefined;
    const name = n.getText(), p = n.parent;
    if (!p) return undefined;
    if (p.kind === SyntaxKind.CallExpression && p["expression"] === n) { refused = `'${name}' is called without new (${where(n)})`; return "stop"; }
    if (p.kind === SyntaxKind.PropertyAccessExpression && p["expression"] === n) {
      const member = (p["name"] as AnyNode).getText(), use = p.parent;
      if (member === "prototype") {
        if (runLefts.has(span(p)) || (use?.kind === SyntaxKind.PropertyAccessExpression && runLefts.has(span(use)))) return undefined;
        if (use && written(use)) { refused = `'${name}.prototype' is changed away from its class (${where(n)})`; return "stop"; }
        if (use?.kind === SyntaxKind.PropertyAccessExpression && use.parent && written(use.parent)) { refused = `'${name}.prototype' is changed away from its class (${where(n)})`; return "stop"; }
        if (written(p)) { refused = `'${name}.prototype' is replaced away from its class (${where(n)})`; return "stop"; }
        return undefined;
      }
      if ((member === "call" || member === "apply") && use?.kind === SyntaxKind.CallExpression && use["expression"] === p && !superCalls.has(span(p))) { refused = `'${name}' is called without new (${where(n)})`; return "stop"; }
      if (written(p)) { refused = `'${name}' has a static member assigned (${where(n)})`; return "stop"; }
    }
    return undefined;
  });
  if (refused) return refuse(refused);
  for (const r of runs) {
    const elsewhere = calledElsewhere(exportedAs.get(r.name) ?? []);
    if (elsewhere) return refuse(`'${r.name}' is called without new in ${elsewhere}`);
    // A class is not hoisted: no code that runs before it may reach it.
    for (let k = 0; k < r.at; k++) {
      const t = statements[k]!;
      if (t.kind === SyntaxKind.FunctionDeclaration || t.kind === SyntaxKind.ImportDeclaration || (t.kind === SyntaxKind.ExportDeclaration && !t["moduleSpecifier"])) continue;
      if (runs.some((o) => o.at <= k && k < o.next)) continue;
      let reaches = false;
      walkPreorder(t as never, (node) => {
        const n = node as unknown as AnyNode;
        if (n.kind === SyntaxKind.FunctionExpression || n.kind === SyntaxKind.ArrowFunction || n.kind === SyntaxKind.ClassExpression) return "skip";
        if (n.kind === SyntaxKind.Identifier && (n.getText() === r.name || ((n.parent?.kind === SyntaxKind.CallExpression || n.parent?.kind === SyntaxKind.NewExpression) && n.parent["expression"] === n && topFunctions.has(n.getText())))) { reaches = true; return "stop"; }
        return undefined;
      });
      if (reaches) return refuse(`'${r.name}' is used before its declaration runs, or code that may use it is (${where(t)})`);
    }
    let returns: AnyNode | null = null;
    walkPreorder(r.fn["body"] as never, (node) => {
      const n = node as unknown as AnyNode;
      if (n.kind === SyntaxKind.FunctionExpression || n.kind === SyntaxKind.FunctionDeclaration || n.kind === SyntaxKind.ArrowFunction || n.kind === SyntaxKind.ClassDeclaration || n.kind === SyntaxKind.ClassExpression) return "skip";
      if (n.kind === SyntaxKind.ReturnStatement && n["expression"]) { returns = n; return "stop"; }
      return undefined;
    });
    if (returns) return refuse(`the constructor of '${r.name}' returns a value (${where(returns)})`);
    for (const m of r.methods) {
      const own = m.fn["name"] as AnyNode | undefined;
      if (own && new RegExp(`(^|[^\\w$])${own.getText().replace(/\$/g, "\\$")}([^\\w$]|$)`).test((m.fn["body"] as AnyNode).getText()))
        return refuse(`the method '${r.name}.${m.name}' calls itself by its own name (${where(m.fn)})`);
    }
  }

  // The edits.
  const out: PrototypeClasses = { edits: [], classes: [], assumptions: [], refused: null };
  const byName = new Map(runs.map((r) => [r.name, r]));
  const membersOf = (r: Run | undefined, seen = new Set<Run>()): Set<string> => {
    if (!r || seen.has(r)) return new Set();
    seen.add(r);
    const own = new Set([...r.methods.map((m) => m.name), ...fieldsOf(r)]);
    for (const m of membersOf(r.base ? byName.get(r.base.getText()) : undefined, seen)) own.add(m);
    return own;
  };
  function fieldsOf(r: Run): string[] {
    const accesses = [r.fn["body"] as AnyNode, ...r.methods.map((m) => m.fn["body"] as AnyNode)].flatMap(thisAccesses);
    const methods = new Set(r.methods.map((m) => m.name));
    // A base class written here: its members are known, so a field it has is not declared again, and a name only read
    // is the base's. A base from elsewhere: only what this class assigns is declared.
    const baseKnown = r.base === null || byName.has(r.base.getText());
    const inherited = r.base ? membersOf(byName.get(r.base.getText())) : new Set<string>();
    return [...new Set(accesses.filter((a) => !methods.has(a.name) && !inherited.has(a.name) && (a.written || baseKnown)).map((a) => a.name))];
  }
  const edit = (start: number, end: number, written: string, summary: string): void => {
    out.edits.push({ rule: "prototype-class", level: "assume", file: copy, start, end, text: written, line: lineOf(text, start), summary });
  };
  // The classes whose fields are declared (constructedFirst), each under bases that are too and keep their `this`.
  const constructed = new Map<Run, string[] | null>();
  const constructedOf = (r: Run | undefined): string[] | null => {
    if (!r) return null;
    if (!constructed.has(r)) {
      constructed.set(r, null);
      const base = r.base ? byName.get(r.base.getText()) : undefined;
      const ok = !r.base || (base !== undefined && constructedOf(base) !== null && keepsThis(base));
      constructed.set(r, ok ? constructedFirst(r, fieldsOf(r)) : null);
    }
    return constructed.get(r)!;
  };
  const lineStart = (at: number): number => text.lastIndexOf("\n", at - 1) + 1;
  const lineEnd = (at: number): number => { const n = text.indexOf("\n", at); return n < 0 ? text.length : n; };
  for (const r of runs) {
    const fields = fieldsOf(r), order = constructedOf(r);
    const keyword = text.indexOf("function", r.fn.getStart());
    const before = out.edits.length;
    // The class at the function's indentation, its members one step in (two spaces, as the module's bodies are written).
    const outer = /^[ \t]*/.exec(text.slice(lineStart(r.fn.getStart())))![0], inner = `${outer}  `;
    const declared = order ? order.map((f) => `${inner}${f}!: any;`) : fields.map((f) => `${inner}declare ${f}: any;`);
    const head = `class ${r.name}${r.base ? ` extends ${r.base.getText()}` : ""} {\n${declared.length ? `${declared.join("\n")}\n\n` : ""}${inner}constructor`;
    edit(keyword, (r.fn["name"] as AnyNode).end, head, `'${r.name}' is written as a class`);
    for (const c of superMethodCalls) if (c.run === r) edit(c.from, c.to, c.text, `'${r.name}' calls its base's '${c.method}' as super.${c.method}()`);
    for (const { callee, run: sub } of superCalls.values()) {
      if (sub !== r) continue;
      const call = callee.parent!, args = call["arguments"]["nodes"] as AnyNode[];
      edit(callee.getStart(), args.length > 1 ? args[1]!.getStart() : args[0]!.end, "super(", `'${r.name}' calls its base as super()`);
    }
    // A set-up statement alone on its line goes with its line.
    for (const t of r.dropped) {
      const from = lineStart(t.getStart()), to = lineEnd(t.end);
      const alone = /^[ \t]*$/.test(text.slice(from, t.getStart())) && /^[ \t]*$/.test(text.slice(t.end, to)) && to < text.length;
      edit(alone ? from : t.getStart(), alone ? to + 1 : t.end, "", `'${r.name}''s prototype is set by its class`);
    }
    for (const m of r.methods) {
      const open = text.indexOf("(", m.fn["name"] ? (m.fn["name"] as AnyNode).end : m.fn.getStart() + "function".length);
      edit(m.statement.getStart(), open, m.name, `'${r.name}.${m.name}' is a method of the class`);
      // The assignment's `;` after the method's body.
      if (text[m.statement.end - 1] === ";" && m.statement.end - 1 >= (m.fn["body"] as AnyNode).end) edit(m.statement.end - 1, m.statement.end, "", `'${r.name}.${m.name}' is a method of the class`);
    }
    const last = statements[r.next - 1]!;
    edit(last.end, last.end, `\n${outer}}`, `the class '${r.name}' ends`);
    // Its members one step in: every line after the class's first, up to its last, but a blank one, a line a set-up
    // statement took with it, and one that starts inside a string or template (its text would change).
    const literals: [number, number][] = [];
    walkPreorder(sf as never, (node) => {
      const n = node as unknown as AnyNode;
      if (n.end <= r.fn.getStart() || n.getStart() >= last.end) return "skip";
      if (n.kind === SyntaxKind.NoSubstitutionTemplateLiteral || n.kind === SyntaxKind.TemplateExpression || n.kind === SyntaxKind.StringLiteral || n.kind === SyntaxKind.JsxText) {
        literals.push([n.getStart(), n.end]);
        return "skip";
      }
      return undefined;
    });
    const mine = out.edits.slice(before);
    for (let at = lineEnd(r.fn.getStart()) + 1; at < last.end; at = lineEnd(at) + 1) {
      if (/^[ \t]*$/.test(text.slice(at, lineEnd(at)))) continue;
      if (literals.some(([a, b]) => a < at && at < b)) continue;
      const here = mine.find((e) => e.start === at);
      if (here && here.end > here.start && here.text === "") continue;
      if (here) here.text = `  ${here.text}`;
      else edit(at, at, "  ", `the members of '${r.name}' are indented`);
    }
    out.classes.push({ name: r.name, line: lineOf(text, r.fn.getStart()), ...(r.base ? { base: r.base.getText() } : {}), methods: r.methods.map((m) => m.name), fields });
    out.assumptions.push(`nothing lists the methods of '${r.name}.prototype' (a class's methods are not enumerable)`);
    if (r.base) out.assumptions.push(`nothing reads a static of '${r.base.getText()}' through '${r.name}'`);
  }
  out.edits.sort((a, b) => a.start - b.start);
  return out;
}
