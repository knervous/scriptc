/* Typed migration rules: rules that read the type checker (the program's own, as the engine loads it) rather than only
 * the syntax. Each proposes text edits as the syntax rules do (rules.ts), and the engine verifies them the same way.
 *
 * Why these matter to the compiler: a value typed `any` is a dynamic value in the module (every read a lookup, every
 * arithmetic a check), and an untyped parameter makes its whole function body dynamic. A precise annotation is the
 * cheapest way to make code compile to typed operations. In JavaScript an annotation changes nothing at run time; in a
 * compiled module it can: where an `any` value reaches a typed parameter, the module converts it with a check that
 * throws on a mismatch. So an annotation is exact when every value that reaches it is already precisely typed, and an
 * assume edit when some caller passes `any`. */
import type * as ts from "../frontend/ts7/adapter.js";
import { walkPreorder } from "../frontend/ts7/ast.js";
import { SyntaxKind } from "../frontend/ts7/enums.js";
import type { MigrationEdit } from "./rules.js";

export interface TypedRuleFile { sf: ts.SourceFile; text: string; fileName: string }
export interface TypedRuleContext {
  /** The checker facade of the loaded program (frontend/ts7/checker.ts). */
  checker: any;
  files: readonly TypedRuleFile[];
}
export interface TypedMigrationRule {
  id: string;
  description: string;
  findTyped(ctx: TypedRuleContext): MigrationEdit[];
}

interface AnyNode { readonly kind: number; readonly pos: number; readonly end: number; getStart(): number; getText(): string; readonly parent: AnyNode | undefined; readonly [field: string]: any }
const lineOf = (text: string, at: number): number => { let line = 1; for (let i = 0; i < at; i++) if (text.charCodeAt(i) === 10) line++; return line; };
const NO_TRUNCATION = 1;

/* ── param-from-callers ────────────────────────────────────────────────────────────────────────────────────────────
 * An untyped (or `any`) parameter of a function whose every reference is a direct call takes the type of what its
 * callers pass: the union of each call's argument type at that position, literal types widened (`2` is a number).
 * Exact when no caller passes `any` (the annotation only states what already flows in); an assume edit when some
 * caller does, annotated with the other callers' types (the `any` argument is then converted, with a check). Not
 * proposed for a function that escapes as a value (passed, stored, exported to code the program does not see call),
 * a parameter with a default, rest or destructuring, a call that omits or spreads the argument, or a type that does not
 * print as plain source (an `import(...)` type, a truncated one). Typing one function makes its own calls precise, so
 * a second run (`scriptw migrate` again) can type the functions it calls. */
const paramFromCallers: TypedMigrationRule = {
  id: "param-from-callers",
  description: "an untyped or `any` parameter takes the types its callers pass",
  findTyped({ checker, files }) {
    const edits: MigrationEdit[] = [];
    for (const { sf, text, fileName } of files) {
      const typed = /\.(ts|tsx|mts|cts)$/.test(fileName);
      if (!typed) continue; // JavaScript takes no annotations
      walkPreorder(sf as unknown as ts.Node, (n) => {
        const node = n as unknown as AnyNode;
        let decl: AnyNode | null = null, fn: AnyNode | null = null;
        if (node.kind === SyntaxKind.FunctionDeclaration && node.name && node.body) { decl = node; fn = node; }
        else if (node.kind === SyntaxKind.VariableDeclaration && node.name?.kind === SyntaxKind.Identifier &&
          (node.initializer?.kind === SyntaxKind.ArrowFunction || node.initializer?.kind === SyntaxKind.FunctionExpression)) { decl = node; fn = node.initializer; }
        if (!decl || !fn) return undefined;
        const params: readonly AnyNode[] = fn.parameters?.nodes ?? [];
        const open = params.map((p, k) => ({ p, k })).filter(({ p }) => p.name?.kind === SyntaxKind.Identifier && !p.initializer && !p.dotDotDotToken && !p.questionToken &&
          (!p.type || p.type.getText().trim() === "any"));
        if (open.length === 0) return undefined;
        // The checker answers node handles; each resolves to its AST node in the program.
        let uses: { name: AnyNode; call?: AnyNode }[];
        try {
          uses = (checker.raw.getSignatureUsage(decl) as { name: { resolve(): AnyNode | undefined }; call?: { resolve(): AnyNode | undefined } }[])
            .map((u) => ({ name: u.name.resolve()!, ...(u.call ? { call: u.call.resolve()! } : {}) }));
        } catch { return undefined; }
        // Every reference is the callee of a call (node wrappers are not identity-stable: compare spans).
        const sameNode = (a: AnyNode | undefined, b: AnyNode | undefined) => !!a && !!b && a.pos === b.pos && a.end === b.end && a.kind === b.kind;
        if (!uses.length || !uses.every((u) => u.call && sameNode(u.call.expression, u.name))) return undefined;
        const name = decl.name.text as string;
        for (const { p, k } of open) {
          const texts = new Set<string>();
          let ok = true;
          for (const u of uses) {
            const arg: AnyNode | undefined = u.call!.arguments?.nodes[k];
            if (!arg || arg.kind === SyntaxKind.SpreadElement) { ok = false; break; }
            const t = checker.getTypeAtLocation(arg);
            if (!t) { ok = false; break; }
            const base = checker.raw.getBaseTypeOfLiteralType(t) ?? t;
            const printed = String(checker.typeToString(base, fn, NO_TRUNCATION));
            if (!printed || printed.includes("import(") || printed.includes("...") || printed === "never" || printed === "unknown") { ok = false; break; }
            texts.add(printed);
          }
          if (!ok) continue;
          const precise = [...texts].filter((t) => t !== "any");
          if (precise.length === 0) continue;
          const annotation = precise.map((t) => (t.includes("=>") ? `(${t})` : t)).join(" | ");
          const level = texts.has("any") ? "assume" : "exact";
          const start = p.type ? p.name.end : p.name.end;
          const end = p.type ? p.type.end : p.name.end;
          edits.push({
            rule: this.id, level, file: fileName, start, end, text: `: ${annotation}`, line: lineOf(text, p.getStart()),
            summary: `parameter '${p.name.text}' of '${name}' is typed '${annotation}' from its ${uses.length} call${uses.length > 1 ? "s" : ""}`,
            ...(level === "assume" ? { assumption: `the 'any' argument${[...texts].length > 1 ? "s" : ""} passed to '${p.name.text}' of '${name}' hold${[...texts].length > 1 ? "" : "s"} a '${annotation}' (converted with a check)` } : {}),
          });
        }
        return undefined;
      });
    }
    return edits;
  },
};

/* ── evolving-declaration ─────────────────────────────────────────────────────────────────────────────────────────
 *   let total;  total = 0;              ->   let total: number;
 *   const xs = [];  xs.push(1.5);       ->   const xs: number[] = [];
 * A declaration with no type and no value (`let x;`), or an empty array literal, has an evolving type in TypeScript:
 * each read sees what the code before it stored. The module cannot lay out a type that changes, so it treats the
 * variable as dynamic. This rule writes the evolving type down: for a variable, the union of the types its reads see
 * (literals widened; `undefined` where a read can come before a write); for an array, the union of what is pushed
 * (`push`, `unshift`) or stored at an index with `=`. Exact when none of those is `any`; an assume edit otherwise,
 * annotated with the precise ones (an `any` value stored is then converted with a check). The type check catches a
 * write the rule did not see (a destructuring, a `for (x of ...)` head) that the annotation does not admit. Skipped
 * where an array is spread into, written by an operator other than `=`, or reassigned, and where nothing is read or
 * stored. */
const evolvingDeclaration: TypedMigrationRule = {
  id: "evolving-declaration",
  description: "`let x;` and `const a = []` take the types the code stores into them",
  findTyped({ checker, files }) {
    const edits: MigrationEdit[] = [];
    const same = (a: AnyNode | undefined, b: AnyNode | undefined) => !!a && !!b && a.pos === b.pos && a.end === b.end && a.kind === b.kind;
    const printed = (t: unknown, at: AnyNode): string | null => {
      if (!t) return null;
      const s = String(checker.typeToString(checker.raw.getBaseTypeOfLiteralType(t) ?? t, at, NO_TRUNCATION));
      return !s || s.includes("import(") || s.includes("...") || s === "never" || s === "unknown" ? null : s;
    };
    const isAssign = (p: AnyNode | undefined, target: AnyNode) => p?.kind === SyntaxKind.BinaryExpression && same(p.left, target);
    for (const { sf, text, fileName } of files) {
      if (!/\.(ts|tsx|mts|cts)$/.test(fileName)) continue;
      const decls: AnyNode[] = [];
      const refs = new Map<unknown, AnyNode[]>();
      walkPreorder(sf as unknown as ts.Node, (n) => {
        const node = n as unknown as AnyNode;
        if (node.kind === SyntaxKind.VariableDeclaration && node.name?.kind === SyntaxKind.Identifier && !node.type &&
          node.parent?.parent?.kind === SyntaxKind.VariableStatement &&
          (!node.initializer || (node.initializer.kind === SyntaxKind.ArrayLiteralExpression && !node.initializer.elements?.nodes.length))) decls.push(node);
        else if (node.kind === SyntaxKind.Identifier) {
          const sym = checker.getSymbolAtLocation(node);
          if (sym) refs.set(sym.id, [...(refs.get(sym.id) ?? []), node]);
        }
        return undefined;
      });
      for (const decl of decls) {
        const sym = checker.getSymbolAtLocation(decl.name);
        if (!sym || (sym.declarations?.length ?? 0) !== 1) continue;
        const uses = (refs.get(sym.id) ?? []).filter((r) => !same(r, decl.name));
        const isArray = !!decl.initializer;
        const texts = new Set<string>();
        let ok = true;
        const add = (t: string | null) => { if (t === null) ok = false; else texts.add(t); };
        for (const r of uses) {
          const p = r.parent;
          if (!isArray) {
            if (isAssign(p, r) && p!.operatorToken?.kind === SyntaxKind.EqualsToken) continue; // a write; reads carry the type
            add(printed(checker.getTypeAtLocation(r), decl));
          } else if (p?.kind === SyntaxKind.PropertyAccessExpression && same(p.expression, r)) {
            if ((p.name?.text === "push" || p.name?.text === "unshift") && p.parent?.kind === SyntaxKind.CallExpression && same(p.parent.expression, p))
              for (const a of p.parent.arguments?.nodes ?? []) add(a.kind === SyntaxKind.SpreadElement ? null : printed(checker.getTypeAtLocation(a), decl));
          } else if (p?.kind === SyntaxKind.ElementAccessExpression && same(p.expression, r)) {
            if (isAssign(p.parent, p)) add(p.parent!.operatorToken?.kind === SyntaxKind.EqualsToken ? printed(checker.getTypeAtLocation(p.parent!.right), decl) : null);
          } else if (isAssign(p, r)) ok = false; // reassigned
          if (!ok) break;
        }
        const precise = [...texts].filter((t) => t !== "any").map((t) => (t.includes("=>") ? `(${t})` : t));
        if (!ok || precise.length === 0) continue;
        const annotation = precise.join(" | ");
        const type = isArray ? (precise.length > 1 ? `(${annotation})[]` : `${annotation}[]`) : annotation;
        const level = texts.has("any") ? "assume" : "exact";
        const name = decl.name.text as string;
        edits.push({
          rule: this.id, level, file: fileName, start: decl.name.end, end: decl.name.end, text: `: ${type}`, line: lineOf(text, decl.getStart()),
          summary: `'${name}' is declared '${type}', the type${isArray ? "s stored into it" : " its reads see"}`,
          ...(level === "assume" ? { assumption: `the 'any' values stored into '${name}' hold a '${annotation}' (converted with a check)` } : {}),
        });
      }
    }
    return edits;
  },
};

export const TYPED_RULES: readonly TypedMigrationRule[] = [paramFromCallers, evolvingDeclaration];
