/* Down-levelled standard decorators for --npm-static. TypeScript (5.0 and later, `experimentalDecorators` off) and
 * tslib emit a class with decorated members as an immediately invoked function that builds the class and returns it:
 *
 *   let Node = (() => {
 *       var _a;
 *       let _classSuper = Base;
 *       let _name_decorators;
 *       let _name_initializers = [];
 *       return _a = class Node extends _classSuper { ... },
 *           (() => { ...; __esDecorate(null, null, _name_decorators, {...}, _name_initializers, ...); })(),
 *           _a.STATIC = 1,
 *           _a;
 *   })();
 *
 * A class produced by a call is not a class the program declares, so classes that extend it (in this module or any
 * other) are refused. When the binding is never reassigned, the function's own statements are exactly the module's:
 * its locals are evaluated once, in order, and the comma list after the class runs once after the class is defined. So
 * the text is respelled as those statements at the module's top level:
 *
 *   var _a;
 *   let _classSuper = Base;
 *   let _name_decorators;
 *   let _name_initializers = [];
 *   class Node extends Base { ... };
 *       (() => { ...; __esDecorate(null, null, _name_decorators, {...}, _name_initializers, ...); })();
 *       Node.STATIC = 1;
 *
 * `_a` (the class) is spelled as the class's name, which inside the class body is its own immutable binding and
 * outside it the module's binding, both the class itself from the class's definition on (the function assigned `_a`
 * at the same point, and nothing reads it earlier). `extends _classSuper` names the base the local was initialized
 * from (it is never reassigned). The binding is initialized when the class is defined rather than when the function
 * returns; nothing between those two points can name it (it is the function's own result). Every line keeps its
 * line number; only the edited lines' columns move.
 *
 * The decorators themselves stay ordinary JavaScript, run by the package's own `__esDecorate` and
 * `__runInitializers` at the same points as before. A decorated method, getter, setter or `accessor` is the one shape
 * that needs more: `__esDecorate(_a, null, ...)` reads the member's descriptor from the class (or its prototype),
 * hands the functions to the decorators and defines the result back, which a compiled class's members cannot take.
 * There, the member's own function moves into a descriptor object (`{ value }` or `{ get, set }`) that the class's
 * static block fills when the class is defined, the call passes that descriptor instead (`__esDecorate(null,
 * descriptor, ...)`: tslib then decorates it in place and defines nothing), and the class keeps a member of the same
 * name and kind that calls the descriptor's current function. Calls, reads and writes of the member then run what the
 * decorators answered, as they do in JavaScript.
 *
 * Anything else declines and leaves the text as it was: an exported or reassigned binding, a local whose name the
 * rest of the module also spells, a shadowed `_a` or class name, a decorated member whose body uses `super` or
 * `arguments` cannot move, and so on. */

import * as ts from "./ts7/syntax.js";

interface Edit { start: number; end: number; text: string }

/** The text of [start, end) with every character but line breaks as a space. */
function blankOf(source: string, start: number, end: number): string {
  return source.slice(start, end).replace(/[^\n\r]/g, " ");
}

function commaList(e: ts.Expression): { elements: ts.Expression[]; commas: number[] } {
  if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.CommaToken) {
    const left = commaList(e.left);
    return { elements: [...left.elements, e.right], commas: [...left.commas, e.operatorToken.getStart()] };
  }
  return { elements: [e], commas: [] };
}

/** An identifier in a name position (a property name, a member name), not a reference. */
function nameOnly(id: ts.Identifier): boolean {
  const p = id.parent;
  if (p === undefined) return false;
  if (ts.isPropertyAccessExpression(p) && p.name === id) return true;
  if ((ts.isPropertyAssignment(p) || ts.isMethodDeclaration(p) || ts.isPropertyDeclaration(p) ||
      ts.isGetAccessorDeclaration(p) || ts.isSetAccessorDeclaration(p)) && p.name === id) return true;
  return false;
}

function declaredNames(name: ts.BindingName, into: string[]): void {
  if (ts.isIdentifier(name)) into.push(name.text);
  else for (const element of name.elements.nodes) if (ts.isBindingElement(element) && element.name !== undefined) declaredNames(element.name, into);
}

interface Member { kind: string; name: string; isStatic: boolean; call: ts.CallExpression }

/** `__esDecorate(_a, null, decorators, { kind: "...", name: "...", static: ... }, ...)` of a method, getter, setter or
 * accessor: the member it decorates. */
function memberDecoration(call: ts.CallExpression, classRef: string): Member | null {
  const callee = call.expression;
  if (!ts.isIdentifier(callee) || callee.text !== "__esDecorate" || call.arguments.nodes.length !== 6) return null;
  const [ctor, descriptorIn, , context] = call.arguments.nodes;
  if (!ctor || !ts.isIdentifier(ctor) || ctor.text !== classRef || descriptorIn?.kind !== ts.SyntaxKind.NullKeyword) return null;
  if (!context || !ts.isObjectLiteralExpression(context)) return null;
  let kind: string | undefined, name: string | undefined, isStatic: boolean | undefined, isPrivate: boolean | undefined;
  for (const p of context.properties.nodes) {
    if (!ts.isPropertyAssignment(p) || !ts.isIdentifier(p.name)) continue;
    const v = p.initializer;
    if (p.name.text === "kind" && ts.isStringLiteral(v)) kind = v.text;
    else if (p.name.text === "name" && ts.isStringLiteral(v)) name = v.text;
    else if (p.name.text === "static") isStatic = v.kind === ts.SyntaxKind.TrueKeyword ? true : v.kind === ts.SyntaxKind.FalseKeyword ? false : undefined;
    else if (p.name.text === "private") isPrivate = v.kind === ts.SyntaxKind.TrueKeyword ? true : v.kind === ts.SyntaxKind.FalseKeyword ? false : undefined;
  }
  if (kind === undefined || name === undefined || isStatic === undefined || isPrivate !== false) return null;
  if (kind !== "method" && kind !== "getter" && kind !== "setter" && kind !== "accessor") return null;
  return { kind, name, isStatic, call };
}

function isStaticMember(m: ts.ClassElement): boolean {
  return (ts.canHaveModifiers(m) ? ts.getModifiers(m) ?? [] : []).some((mod) => mod.kind === ts.SyntaxKind.StaticKeyword);
}

function memberNameOf(m: ts.ClassElement): string | null {
  const n = m.name;
  return n !== undefined && (ts.isIdentifier(n) || ts.isStringLiteral(n)) ? n.text : null;
}

/** Whether a function body can move out of its class: it names neither `super` nor `arguments` (other than inside a
 * nested non-arrow function, whose own they are). */
function movable(body: ts.Node): boolean {
  let ok = true;
  const visit = (n: ts.Node, ownArguments: boolean): void => {
    if (!ok) return;
    if (n.kind === ts.SyntaxKind.SuperKeyword || ts.isPrivateIdentifier(n)) { ok = false; return; }
    if (ownArguments && ts.isIdentifier(n) && n.text === "arguments") { ok = false; return; }
    const fresh = ts.isFunctionExpression(n) || ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n) ||
      ts.isGetAccessorDeclaration(n) || ts.isSetAccessorDeclaration(n) || ts.isConstructorDeclaration(n);
    ts.forEachChild(n, (c) => visit(c, ownArguments && !fresh));
  };
  visit(body, true);
  return ok;
}

export function applyNpmStaticDecoratedClasses(sourceFile: ts.SourceFile, source: string): string | null {
  if (!source.includes("__esDecorate") && !source.includes("__runInitializers")) return null;
  const edits: Edit[] = [];
  for (const statement of sourceFile.statements.nodes) {
    const planned = planStatement(sourceFile, source, statement);
    if (planned) edits.push(...planned);
  }
  if (edits.length === 0) return null;
  let text = source;
  for (const edit of edits.sort((a, b) => b.start - a.start)) text = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
  return text;
}

function planStatement(sourceFile: ts.SourceFile, source: string, statement: ts.Statement): Edit[] | null {
  if (!ts.isVariableStatement(statement)) return null;
  if ((ts.getModifiers(statement) ?? []).length > 0) return null;
  const decls = statement.declarationList.declarations;
  if (decls.nodes.length !== 1) return null;
  const decl = decls.nodes[0]!;
  if (!ts.isIdentifier(decl.name) || decl.initializer === undefined) return null;
  const className = decl.name.text;
  const call = decl.initializer;
  if (!ts.isCallExpression(call) || call.arguments.nodes.length !== 0 || !ts.isParenthesizedExpression(call.expression)) return null;
  const fn = call.expression.expression;
  if (!(ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) || fn.parameters.nodes.length !== 0 || !ts.isBlock(fn.body)) return null;
  if (ts.isFunctionExpression(fn) && (fn.name !== undefined || fn.asteriskToken !== undefined)) return null;
  if ((ts.getModifiers(fn) ?? []).length > 0) return null;
  const body = fn.body.statements;
  const ret = body.nodes[body.nodes.length - 1];
  if (ret === undefined || !ts.isReturnStatement(ret) || ret.expression === undefined) return null;

  // The function's locals, all declared by its leading variable statements.
  const locals: string[] = [];
  const localInits = new Map<string, ts.Expression | undefined>();
  for (const s of body.nodes.slice(0, -1)) {
    if (!ts.isVariableStatement(s)) return null;
    for (const d of s.declarationList.declarations.nodes) {
      if (!ts.isIdentifier(d.name)) return null;
      locals.push(d.name.text);
      localInits.set(d.name.text, d.initializer);
    }
  }
  const { elements, commas } = commaList(ret.expression);
  const first = elements[0]!, last = elements[elements.length - 1]!;
  // ES2022 and later targets: `return class C { static { __esDecorate(this, ...) } ... };`, decorated where it is
  // defined. Field decorators only: a method, getter, setter or accessor decorated in that leading static block would
  // be decorated before any descriptor could hold its function, so that shape declines.
  if (elements.length === 1 && ts.isClassExpression(first)) {
    if (first.name?.text !== className || locals.includes(className)) return null;
    let memberDecorated = false;
    const find = (n: ts.Node): void => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "__esDecorate" &&
          n.arguments.nodes[0]?.kind !== ts.SyntaxKind.NullKeyword) memberDecorated = true;
      ts.forEachChild(n, find);
    };
    find(first);
    if (memberDecorated) return null;
    return planBareClass(sourceFile, source, statement, fn, ret, first, className, locals, localInits);
  }
  if (elements.length < 2 || !ts.isBinaryExpression(first) || first.operatorToken.kind !== ts.SyntaxKind.EqualsToken) return null;
  if (!ts.isIdentifier(first.left) || !ts.isClassExpression(first.right)) return null;
  const classRef = first.left.text;
  const cls = first.right;
  if (cls.name?.text !== className || !locals.includes(classRef) || localInits.get(classRef) !== undefined) return null;
  if (!ts.isIdentifier(last) || last.text !== classRef) return null;
  if (locals.includes(className)) return null;

  // The rest of the module spells none of the locals and never assigns the binding; inside the function, nothing
  // else declares `_a` or the class's name, `_a` is assigned only by the return, and the locals hoisted to module
  // scope collide with nothing.
  const fnStart = fn.getStart(sourceFile), fnEnd = fn.getEnd();
  // `_a` itself is not hoisted: every use is respelled as the class's name.
  const localSet = new Set(locals.filter((n) => n !== classRef));
  let declines = false;
  const classRefUses: ts.Identifier[] = [];
  const superLocal = cls.heritageClauses?.nodes.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword)?.types.nodes[0]?.expression;
  const visit = (n: ts.Node): void => {
    if (declines) return;
    const inside = n.getStart(sourceFile) >= fnStart && n.getEnd() <= fnEnd;
    if (ts.isIdentifier(n) && !nameOnly(n)) {
      if (!inside) {
        if (localSet.has(n.text)) declines = true;
      } else if (n.text === classRef && n !== first.left && n !== last && !(ts.isVariableDeclaration(n.parent!) && n.parent.name === n)) {
        classRefUses.push(n);
      }
      if (ts.isShorthandPropertyAssignment(n.parent!) && (n.text === classRef)) declines = true;
    }
    if (inside && n !== fn) {
      const names: string[] = [];
      if ((ts.isVariableDeclaration(n) || ts.isParameter(n) || ts.isBindingElement(n)) && n.name !== undefined) declaredNames(n.name, names);
      if ((ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n) || ts.isFunctionExpression(n)) && n.name) names.push(n.name.text);
      if (ts.isClassExpression(n) && n !== cls && n.name) names.push(n.name.text);
      const own = ts.isVariableDeclaration(n) && n.parent?.parent !== undefined && body.nodes.includes(n.parent.parent as ts.Statement);
      if (!own && (names.includes(classRef) || names.includes(className))) declines = true;
    }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
        n.operatorToken.kind <= ts.SyntaxKind.LastAssignment && ts.isIdentifier(n.left)) {
      if (!inside && n.left.text === className) declines = true;
      if (inside && n !== first && n.left.text === classRef) declines = true;
      if (inside && superLocal !== undefined && ts.isIdentifier(superLocal) && n.left.text === superLocal.text) declines = true;
    }
    if ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) && ts.isIdentifier(n.operand) &&
        (n.operand.text === className || n.operand.text === classRef)) declines = true;
    ts.forEachChild(n, visit);
  };
  visit(sourceFile);
  // Module-scope names the hoisted locals would collide with.
  for (const s of sourceFile.statements.nodes) {
    if (s === statement) continue;
    const names: string[] = [];
    if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations.nodes) declaredNames(d.name, names);
    if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) && s.name) names.push(s.name.text);
    if (ts.isImportDeclaration(s) && s.importClause) {
      const c = s.importClause;
      if (c.name) names.push(c.name.text);
      if (c.namedBindings && ts.isNamedImports(c.namedBindings)) for (const b of c.namedBindings.elements.nodes) names.push(b.name.text);
      if (c.namedBindings && ts.isNamespaceImport(c.namedBindings)) names.push(c.namedBindings.name.text);
    }
    if (names.some((n) => localSet.has(n))) return null;
  }
  if (declines) return null;

  const edits: Edit[] = [];
  const blank = (start: number, end: number): void => { edits.push({ start, end, text: blankOf(source, start, end) }); };
  // `let Node = (() => {` and `return _a = `.
  const open = fn.body.getStart(sourceFile) + 1;
  blank(statement.getStart(sourceFile), open);
  blank(ret.getStart(sourceFile), cls.getStart(sourceFile));
  // The comma list's separators end statements; its last element (`_a`) and the function's end go.
  for (const comma of commas) edits.push({ start: comma, end: comma + 1, text: ";" });
  blank(last.getStart(sourceFile), last.getEnd());
  blank(fn.body.getEnd() - 1, statement.getEnd());
  edits.push({ start: statement.getEnd(), end: statement.getEnd(), text: ";" });
  // `extends _classSuper`: the base the local holds.
  if (superLocal !== undefined && ts.isIdentifier(superLocal) && localSet.has(superLocal.text)) {
    const init = localInits.get(superLocal.text);
    if (init === undefined || !(ts.isIdentifier(init) || ts.isPropertyAccessExpression(init)) || source.slice(init.getStart(sourceFile), init.getEnd()).includes("\n")) return null;
    const ok = !(ts.isIdentifier(init) && localSet.has(init.text));
    if (!ok) return null;
    edits.push({ start: superLocal.getStart(sourceFile), end: superLocal.getEnd(), text: source.slice(init.getStart(sourceFile), init.getEnd()) });
  }
  // `var _a, ...` loses `_a` (the whole statement when it declares nothing else).
  for (const s of body.nodes.slice(0, -1)) {
    if (!ts.isVariableStatement(s)) continue;
    const list = s.declarationList.declarations;
    const i = list.nodes.findIndex((d) => ts.isIdentifier(d.name) && d.name.text === classRef);
    if (i < 0) continue;
    if (list.nodes.length === 1) blank(s.getStart(sourceFile), s.getEnd());
    else if (i < list.nodes.length - 1) blank(list.nodes[i]!.getStart(sourceFile), list.nodes[i + 1]!.getStart(sourceFile));
    else blank(list.nodes[i - 1]!.getEnd(), list.nodes[i]!.getEnd());
  }
  for (const use of classRefUses) edits.push({ start: use.getStart(sourceFile), end: use.getEnd(), text: className });

  const memberEdits = planDecoratedMembers(sourceFile, source, cls, elements.slice(1, -1), classRef, className, localSet);
  if (memberEdits === null) return null;
  // Overlapping edits (a `_a` inside a moved member is edited by both) are resolved by the member plan: it respells
  // its members whole, so drop the class-reference edits inside them.
  const covered = memberEdits.filter((e) => e.end > e.start);
  const kept = edits.filter((e) => !covered.some((c) => e.start >= c.start && e.end <= c.end && !(e.start === c.start && e.end === c.end)));
  return [...kept, ...memberEdits];
}

/** `return class C {...};` (the ES2022 emit): the locals and the class as module statements, under the same checks as
 * the comma form (no reassigned binding, no local the rest of the module spells or declares). */
function planBareClass(
  sourceFile: ts.SourceFile, source: string, statement: ts.VariableStatement, fn: ts.ArrowFunction | ts.FunctionExpression,
  ret: ts.ReturnStatement, cls: ts.ClassExpression, className: string, locals: string[], localInits: Map<string, ts.Expression | undefined>,
): Edit[] | null {
  const fnStart = fn.getStart(sourceFile), fnEnd = fn.getEnd();
  const localSet = new Set(locals);
  let declines = false;
  const superLocal = cls.heritageClauses?.nodes.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword)?.types.nodes[0]?.expression;
  const visit = (n: ts.Node): void => {
    if (declines) return;
    const inside = n.getStart(sourceFile) >= fnStart && n.getEnd() <= fnEnd;
    if (ts.isIdentifier(n) && !nameOnly(n) && !inside && localSet.has(n.text)) declines = true;
    if (inside && n !== fn) {
      const names: string[] = [];
      if ((ts.isVariableDeclaration(n) || ts.isParameter(n) || ts.isBindingElement(n)) && n.name !== undefined) declaredNames(n.name, names);
      if ((ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n) || ts.isFunctionExpression(n) || (ts.isClassExpression(n) && n !== cls)) && n.name) names.push(n.name.text);
      if (names.includes(className)) declines = true;
    }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
        n.operatorToken.kind <= ts.SyntaxKind.LastAssignment && ts.isIdentifier(n.left)) {
      if (!inside && n.left.text === className) declines = true;
      if (inside && superLocal !== undefined && ts.isIdentifier(superLocal) && n.left.text === superLocal.text) declines = true;
    }
    if ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) && ts.isIdentifier(n.operand) && n.operand.text === className) declines = true;
    ts.forEachChild(n, visit);
  };
  visit(sourceFile);
  if (declines) return null;
  for (const s of sourceFile.statements.nodes) {
    if (s === statement) continue;
    const names: string[] = [];
    if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations.nodes) declaredNames(d.name, names);
    if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) && s.name) names.push(s.name.text);
    if (ts.isImportDeclaration(s) && s.importClause) {
      const c = s.importClause;
      if (c.name) names.push(c.name.text);
      if (c.namedBindings && ts.isNamedImports(c.namedBindings)) for (const b of c.namedBindings.elements.nodes) names.push(b.name.text);
      if (c.namedBindings && ts.isNamespaceImport(c.namedBindings)) names.push(c.namedBindings.name.text);
    }
    if (names.some((n) => localSet.has(n))) return null;
  }
  const edits: Edit[] = [];
  const blank = (start: number, end: number): void => { edits.push({ start, end, text: blankOf(source, start, end) }); };
  blank(statement.getStart(sourceFile), (fn.body as ts.Block).getStart(sourceFile) + 1);
  blank(ret.getStart(sourceFile), cls.getStart(sourceFile));
  blank((fn.body as ts.Block).getEnd() - 1, statement.getEnd());
  edits.push({ start: statement.getEnd(), end: statement.getEnd(), text: ";" });
  if (superLocal !== undefined && ts.isIdentifier(superLocal) && localSet.has(superLocal.text)) {
    const init = localInits.get(superLocal.text);
    if (init === undefined || !(ts.isIdentifier(init) || ts.isPropertyAccessExpression(init)) || source.slice(init.getStart(sourceFile), init.getEnd()).includes("\n")) return null;
    if (ts.isIdentifier(init) && localSet.has(init.text)) return null;
    edits.push({ start: superLocal.getStart(sourceFile), end: superLocal.getEnd(), text: source.slice(init.getStart(sourceFile), init.getEnd()) });
  }
  return edits;
}

/** The decorated methods, getters, setters and accessors (see the file comment). Answers the edits (empty when
 * there are none), or null when one cannot move. */
function planDecoratedMembers(
  sourceFile: ts.SourceFile, source: string, cls: ts.ClassExpression, after: ts.Expression[],
  classRef: string, className: string, locals: ReadonlySet<string>,
): Edit[] | null {
  const decorations: Member[] = [];
  const find = (n: ts.Node): void => {
    if (ts.isCallExpression(n)) {
      const m = memberDecoration(n, classRef);
      if (m) decorations.push(m);
    }
    ts.forEachChild(n, find);
  };
  for (const e of after) find(e);
  if (decorations.length === 0) return [];

  const edits: Edit[] = [];
  const descriptorNames: string[] = [];
  const forwarders: string[] = [];
  const respell = (node: ts.Node, from: number, to: number): string => {
    // The member's text with `_a` as the class's name (the class body's own binding).
    let text = source.slice(from, to);
    const uses: ts.Identifier[] = [];
    const walk = (n: ts.Node): void => {
      if (ts.isIdentifier(n) && n.text === classRef && !nameOnly(n)) uses.push(n);
      ts.forEachChild(n, walk);
    };
    walk(node);
    for (const u of uses.sort((a, b) => b.getStart(sourceFile) - a.getStart(sourceFile))) {
      const s = u.getStart(sourceFile) - from;
      text = text.slice(0, s) + className + text.slice(s + u.text.length);
    }
    return text;
  };
  const used = new Set<string>();
  // A static field or block runs while the class is defined, and could call a member whose descriptor a later static
  // block fills: decline when one precedes a moved member.
  const firstStatic = cls.members.nodes.findIndex((m) => (ts.isPropertyDeclaration(m) && isStaticMember(m)) || ts.isClassStaticBlockDeclaration(m));
  for (const d of decorations) {
    const sameName = cls.members.nodes.filter((m) => memberNameOf(m) === d.name && isStaticMember(m) === d.isStatic);
    const getter = sameName.find(ts.isGetAccessorDeclaration);
    const setter = sameName.find(ts.isSetAccessorDeclaration);
    const method = sameName.find(ts.isMethodDeclaration);
    const parts: { key: "value" | "get" | "set"; member: ts.MethodDeclaration | ts.GetAccessorDeclaration | ts.SetAccessorDeclaration }[] = [];
    if (d.kind === "method") { if (!method || getter || setter) return null; parts.push({ key: "value", member: method }); }
    else if (d.kind === "getter") { if (!getter || method) return null; parts.push({ key: "get", member: getter }); }
    else if (d.kind === "setter") { if (!setter || method) return null; parts.push({ key: "set", member: setter }); }
    else { if (!getter || !setter || method) return null; parts.push({ key: "get", member: getter }, { key: "set", member: setter }); }
    if (sameName.length !== (d.kind === "method" ? 1 : (getter ? 1 : 0) + (setter ? 1 : 0))) return null;
    const slot = `_${d.isStatic ? "static_" : ""}${d.kind === "getter" ? "get_" : d.kind === "setter" ? "set_" : ""}${d.name}_descriptor`;
    if (locals.has(slot) || used.has(slot) || source.includes(slot)) return null;
    used.add(slot);
    descriptorNames.push(slot);
    for (const { key, member } of parts) {
      if (firstStatic >= 0 && firstStatic < cls.members.nodes.indexOf(member)) return null;
      if (member.body === undefined || !movable(member.body)) return null;
      const isAsync = (ts.getModifiers(member) ?? []).some((m) => m.kind === ts.SyntaxKind.AsyncKeyword);
      const fnKeyword = `${isAsync ? "async " : ""}function${ts.isMethodDeclaration(member) && member.asteriskToken !== undefined ? "*" : ""}`;
      if (!member.name || !(ts.isIdentifier(member.name))) return null;
      const params = member.parameters;
      const simple = params.nodes.every((p) => ts.isIdentifier(p.name) && p.dotDotDotToken === undefined);
      const paramText = params.nodes.length === 0 ? "" : source.slice(params.nodes[0]!.getStart(sourceFile), params.nodes[params.nodes.length - 1]!.getEnd());
      // `get x() { BODY }` -> `static { _x_descriptor.get = function () { BODY }; }`, every line in place.
      const start = member.getStart(sourceFile, false);
      const bodyStart = member.body.getStart(sourceFile);
      const end = member.getEnd();
      edits.push({
        start, end,
        text: `static { ${slot}.${key} = ${fnKeyword} (${paramText}) ${respell(member.body, bodyStart, end)}; }`,
      });
      // The class's own member of that name calls the descriptor's current function.
      const names = simple ? params.nodes.map((p) => (p.name as ts.Identifier).text) : [];
      const forwardParams = simple ? names.join(", ") : "...args";
      const forwardArgs = simple ? ["this", ...names].join(", ") : "this, ...args";
      const prefix = d.isStatic ? "static " : "";
      const name = member.name.text;
      if (key === "value") forwarders.push(`${prefix}${name}(${forwardParams}) { return ${slot}.value.call(${forwardArgs}); }`);
      else if (key === "get") forwarders.push(`${prefix}get ${name}() { return ${slot}.get.call(this); }`);
      else forwarders.push(`${prefix}set ${name}(${forwardParams}) { ${slot}.set.call(${forwardArgs}); }`);
    }
    // `__esDecorate(_a, null, ...)` -> `__esDecorate(null, _x_descriptor, ...)`: decorated in place, nothing defined.
    const [ctor, descriptorIn] = d.call.arguments.nodes;
    edits.push({ start: ctor!.getStart(sourceFile), end: descriptorIn!.getEnd(), text: `null, ${slot}` });
  }
  // The descriptors, declared with the class (`class Node { ... }` -> `const _x_descriptor = {}; class Node { ... }`,
  // on the class's own line), and the forwarding members before the class's closing brace.
  edits.push({ start: cls.getStart(sourceFile), end: cls.getStart(sourceFile), text: `const ${descriptorNames.map((n) => `${n} = {}`).join(", ")}; ` });
  const close = cls.getEnd() - 1;
  if (source[close] !== "}") return null;
  edits.push({ start: close, end: close, text: ` ${forwarders.join(" ")} ` });
  return edits;
}
