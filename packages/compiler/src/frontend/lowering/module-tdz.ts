/* Module-scope `let`, `const` and `class` bindings that code can read before their declaration has run (the temporal dead zone).
 *
 * Reachability is syntactic. Walking the module's top-level statements in order, each statement runs its own code (the direct code of an
 * expression, initializers, static initializers, immediately-invoked and call-argument function expressions); a function, method or class
 * the executed code names becomes reached, and its whole body runs from then on (nested functions included: conservative); a class
 * named only as the object of a member access is not constructed. Code inside a
 * later top-level statement other than a function declaration is not reached: it does not exist until that statement runs. A reference
 * from code that runs while a binding is still uninitialized marks the binding early:
 * - an early `let`/`const` gets an initialization flag: its reads and writes check the flag and throw Node's ReferenceError;
 * - an early class has no checked form (its uses lower through the class registry, not through a binding): it is refused loudly.
 *
 * IMPORT CYCLES. Modules of a cycle (an ES-module strongly connected component of size 2+) run each other's code during initialization.
 * Evaluation order is the depth-first postorder `sourceFiles` carries: when a module's body runs, every module before it in that order has
 * finished, and every module after it that it can name is a DFS ancestor stuck at its import statements — none of its body has run. So
 * for the code a member's body runs (the same reachability walk, now following imported functions, methods and classes across the cycle),
 * a binding of the same module is early when its declaration is at or after the running statement, and a binding of a LATER module is
 * always early; bindings of earlier modules are initialized.
 *
 * TWO MECHANISMS, ONE PER BINDING. Upstream's cycle-initialization.ts owns the cycles its exact initialization rule
 * admits (exactCycleMembers, flagged by cycleEarlyBindings) and the single-module early bindings its own walk finds
 * (moduleEarlyBindings). This analysis covers what those leave: the ES-module cycles the exact rule refuses and this
 * fork still admits (makeCycleAdmission), with their per-root evaluation orders and their early `var` reads, and the
 * early bindings outside them that upstream's walk does not report. Every binding gets exactly one flag: both
 * mechanisms name a flag after its binding (`<global>%initialized`, `%g.class.<C>%initialized`). */
import * as ts from "../ts7/adapter.js";
import type { Lowerer } from "./lowerer.js";
import { exactCycleMembers, moduleEarlyBindings, orderedImportsOf } from "../program.js";
import { wasmGcEmitterTarget } from "../browser-target.js";

export interface EarlyTdz {
  /** Lexical (`let`/`const`) bindings with an initializer, read or written early. */
  lexical: Set<ts.Symbol>;
  /** Classes used before their declaration ran, with the first early reference. */
  classes: Map<ts.Symbol, { name: ts.Identifier; reference: ts.Identifier }>;
  /** `var` bindings with an initializer read before it ran: they hold undefined there (an undefined-armed slot). */
  vars: Set<ts.Symbol>;
}

interface Candidate {
  name: ts.Identifier;
  index: number;
  symbol: ts.Symbol;
  kind: "lexical" | "class" | "var";
  node: ts.Node;
}

export function earlyTdzBindings(lowerer: Lowerer, sourceFiles: readonly ts.SourceFile[]): EarlyTdz {
  const out: EarlyTdz = { lexical: new Set(), classes: new Map(), vars: new Set() };
  // The exactly-initialized cycles are cycle-initialization.ts's (see the header).
  const exact = exactCycleMembers(lowerer.program);
  for (const sf of sourceFiles) {
    if (sf.isDeclarationFile || exact.has(sf)) continue;
    analyze(lowerer, sf, out);
  }
  const roots = [lowerer.entry, ...lowerer.forkTargets, ...lowerer.workerTargets];
  for (const cluster of importCycles(lowerer, sourceFiles)) {
    // An exactly-initialized cycle is cycle-initialization.ts's, except its early `var` reads on the WasmGC emitter:
    // a module global exists from instantiation there, so the fork's undefined-armed slot reads Node's undefined
    // (markCycleEarlyBindings leaves those vars to this analysis).
    const exactCycle = cluster.some((member) => exact.has(member));
    if (exactCycle && !wasmGcEmitterTarget()) continue;
    const into: EarlyTdz = exactCycle ? { lexical: new Set(), classes: new Map(), vars: out.vars } : out;
    // Each root (the entry, a fork or worker entry) evaluates its own module graph, entering a cycle where its depth-first walk
    // first reaches it, so the cycle's order can differ between roots: the analysis runs once per order, and a binding early in
    // any of them is checked.
    const orders = new Map<string, ts.SourceFile[]>();
    for (const root of roots) {
      const order = evaluationOrder(lowerer, root, sourceFiles, cluster);
      if (order !== null) orders.set(order.map((f) => f.fileName).join("\0"), order);
    }
    if (orders.size === 0) orders.set("", cluster);
    for (const order of orders.values()) analyzeCluster(lowerer, order, into);
  }
  // A binding upstream's single-module walk reports gets its flag there (markCycleEarlyBindings).
  for (const binding of moduleEarlyBindings(lowerer.program, lowerer.moduleOrder)) {
    out.lexical.delete(binding.symbol);
    out.classes.delete(binding.symbol);
  }
  return out;
}

/** The order in which `root`'s depth-first postorder evaluates the modules of `cluster`, or null when it does not reach them. */
function evaluationOrder(
  lowerer: Lowerer, root: ts.SourceFile, sourceFiles: readonly ts.SourceFile[], cluster: readonly ts.SourceFile[],
): ts.SourceFile[] | null {
  const members = new Set(sourceFiles);
  const position = new Map<ts.SourceFile, number>();
  const seen = new Set<ts.SourceFile>();
  const visit = (sf: ts.SourceFile): void => {
    seen.add(sf);
    for (const { dep } of orderedImportsOf(lowerer.program, sf)) if (dep !== null && dep !== sf && members.has(dep) && !seen.has(dep)) visit(dep);
    position.set(sf, position.size);
  };
  if (members.has(root)) visit(root);
  if (!cluster.every((f) => position.has(f))) return null;
  return [...cluster].sort((a, b) => position.get(a)! - position.get(b)!);
}

/** The ES-module import cycles (strongly connected components of two or more modules) among `sourceFiles`, each in evaluation order. */
function importCycles(lowerer: Lowerer, sourceFiles: readonly ts.SourceFile[]): ts.SourceFile[][] {
  const members = new Set(sourceFiles);
  const edges = new Map<ts.SourceFile, ts.SourceFile[]>();
  for (const sf of sourceFiles) {
    if (sf.isDeclarationFile) continue;
    const deps: ts.SourceFile[] = [];
    for (const { dep } of orderedImportsOf(lowerer.program, sf)) if (dep !== null && dep !== sf && members.has(dep) && !deps.includes(dep)) deps.push(dep);
    edges.set(sf, deps);
  }
  const index = new Map<ts.SourceFile, number>();
  const low = new Map<ts.SourceFile, number>();
  const onStack = new Set<ts.SourceFile>();
  const stack: ts.SourceFile[] = [];
  const found: ts.SourceFile[][] = [];
  let next = 0;
  const strong = (v: ts.SourceFile): void => {
    index.set(v, next); low.set(v, next); next++;
    stack.push(v); onStack.add(v);
    for (const w of edges.get(v) ?? []) {
      if (!index.has(w)) { strong(w); low.set(v, Math.min(low.get(v)!, low.get(w)!)); }
      else if (onStack.has(w)) low.set(v, Math.min(low.get(v)!, index.get(w)!));
    }
    if (low.get(v) === index.get(v)) {
      const comp: ts.SourceFile[] = [];
      for (;;) { const w = stack.pop()!; onStack.delete(w); comp.push(w); if (w === v) break; }
      if (comp.length > 1) found.push(sourceFiles.filter((f) => comp.includes(f)));
    }
  };
  for (const sf of sourceFiles) if (edges.has(sf) && !index.has(sf)) strong(sf);
  return found;
}

/** What a cycle's modules share: their top-level lexical bindings and classes, the function-like units a name can run, member units by name. */
interface ClusterCtx {
  rank: Map<ts.SourceFile, number>;
  candidates: Map<ts.Symbol, Candidate & { file: ts.SourceFile }>;
  units: Map<ts.Symbol, ts.Node>;
  methods: Map<string, ts.Node[]>;
}

function collectUnits(lowerer: Lowerer, sf: ts.SourceFile, ctx: ClusterCtx): void {
  const candidates = new Map<ts.Symbol, Candidate>();
  collectDecls(lowerer.checker, sf, candidates, new Set(), ctx.units);
  for (const [symbol, candidate] of candidates) ctx.candidates.set(symbol, { ...candidate, file: sf });
  collectMethods(sf, ctx.methods);
}

function analyzeCluster(lowerer: Lowerer, cluster: readonly ts.SourceFile[], out: EarlyTdz): void {
  const checker = lowerer.checker;
  const ctx: ClusterCtx = { rank: new Map(cluster.map((f, i) => [f, i])), candidates: new Map(), units: new Map(), methods: new Map() };
  for (const sf of cluster) collectUnits(lowerer, sf, ctx);
  if (ctx.candidates.size === 0) return;
  void checker;
  for (const sf of cluster) analyze(lowerer, sf, out, ctx);
}

const peel = (node: ts.Expression): ts.Expression => {
  let e = node;
  while (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isNonNullExpression(e) || ts.isSatisfiesExpression(e)) e = e.expression;
  return e;
};

function isDeclare(statement: ts.Statement): boolean {
  return ts.canHaveModifiers(statement) && (ts.getModifiers(statement)?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword) ?? false);
}

function isInside(node: ts.Node, container: ts.Node): boolean {
  return node.pos >= container.pos && node.end <= container.end && node.getSourceFile() === container.getSourceFile();
}

function collectDecls(
  checker: Lowerer["checker"], sf: ts.SourceFile,
  candidates: Map<ts.Symbol, Candidate>, unitNames: Set<string>, unitsBySymbol: Map<ts.Symbol, ts.Node>,
): void {
  const statements = sf.statements;
  statements.nodes.forEach((s, index) => {
    if (isDeclare(s)) return;
    if (ts.isVariableStatement(s)) {
      const flags = s.declarationList.flags;
      const lexical = (flags & (ts.NodeFlags.Let | ts.NodeFlags.Const)) !== 0 && (flags & ts.NodeFlags.Using) === 0;
      for (const d of s.declarationList.declarations.nodes) {
        if (!ts.isIdentifier(d.name)) continue;
        const symbol = checker.getSymbolAtLocation(d.name);
        if (symbol === undefined) continue;
        if (d.initializer !== undefined && (lexical || (flags & ts.NodeFlags.BlockScoped) === 0)) {
          candidates.set(symbol, { name: d.name, index, symbol, kind: lexical ? "lexical" : "var", node: d });
          unitNames.add(d.name.text);
        }
        const init = d.initializer === undefined ? undefined : peel(d.initializer);
        if (init !== undefined && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
          unitsBySymbol.set(symbol, init);
          unitNames.add(d.name.text);
        }
      }
    } else if (ts.isFunctionDeclaration(s) && s.name !== undefined && s.body !== undefined) {
      const symbol = checker.getSymbolAtLocation(s.name);
      if (symbol !== undefined) { unitsBySymbol.set(symbol, s); unitNames.add(s.name.text); }
    } else if (ts.isClassDeclaration(s) && s.name !== undefined) {
      const symbol = checker.getSymbolAtLocation(s.name);
      if (symbol !== undefined) {
        candidates.set(symbol, { name: s.name, index, symbol, kind: "class", node: s });
        unitsBySymbol.set(symbol, s);
        unitNames.add(s.name.text);
      }
    }
  });
}

/** Function-like members by name: a property access or call naming one may run it. */
function collectMethods(sf: ts.SourceFile, methodsByName: Map<string, ts.Node[]>): void {
  const addMethod = (name: string, node: ts.Node): void => {
    const list = methodsByName.get(name) ?? [];
    list.push(node);
    methodsByName.set(name, list);
  };
  ts.walkPreorder(sf, (node) => {
    if ((ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node)) && node.body !== undefined &&
        (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))) addMethod(node.name.text, node);
    else if ((ts.isPropertyAssignment(node) || ts.isPropertyDeclaration(node)) && node.initializer !== undefined && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))) {
      const init = peel(node.initializer);
      if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) addMethod(node.name.text, init);
    }
    return undefined;
  });
}

function analyze(lowerer: Lowerer, sf: ts.SourceFile, out: EarlyTdz, cluster?: ClusterCtx): void {
  const checker = lowerer.checker;
  const statements = sf.statements;
  const candidates: Map<ts.Symbol, Candidate> = cluster?.candidates ?? new Map<ts.Symbol, Candidate>();
  const unitNames = new Set<string>();
  const unitsBySymbol: Map<ts.Symbol, ts.Node> = cluster?.units ?? new Map<ts.Symbol, ts.Node>();
  const symbolOf = (id: ts.Identifier): ts.Symbol | undefined => {
    const parent = id.parent;
    if (parent !== undefined && ts.isShorthandPropertyAssignment(parent) && parent.name === id) return checker.getShorthandAssignmentValueSymbol(parent) ?? checker.getSymbolAtLocation(id);
    return checker.getSymbolAtLocation(id);
  };
  if (cluster === undefined) collectDecls(checker, sf, candidates, unitNames, unitsBySymbol);
  if (![...candidates.values()].length) return;
  const methodsByName = cluster?.methods ?? new Map<string, ts.Node[]>();
  if (cluster === undefined) collectMethods(sf, methodsByName);
  const reached = new Set<ts.Node>();
  const queue: ts.Node[] = [];
  /** Code inside a top-level statement other than a function declaration (a class's methods and constructor, an object literal's
   * functions, a closure an initializer creates) comes into existence when that statement runs, so none of it can run earlier: a unit
   * whose statement is later than the running one (or whose module is later in a cycle) is not reached yet, and is reached when code
   * running at or after its statement names it. */
  const notYetCreated = (node: ts.Node): boolean => {
    let top: ts.Node = node;
    while (top.parent !== undefined && !ts.isSourceFile(top.parent)) top = top.parent;
    const file = top.parent;
    if (file === undefined || ts.isFunctionDeclaration(top)) return false;
    if (file !== sf) return cluster !== undefined && (cluster.rank.get(file) ?? -1) > cluster.rank.get(sf)!;
    return statementIndex(top) > current;
  };
  let indexOfStatement: Map<ts.Node, number> | undefined;
  const statementIndex = (top: ts.Node): number => {
    indexOfStatement ??= new Map(statements.nodes.map((s, i) => [s as ts.Node, i]));
    return indexOfStatement.get(top) ?? -1;
  };
  const reach = (node: ts.Node): void => {
    if (reached.has(node)) return;
    if (notYetCreated(node)) return;
    reached.add(node);
    queue.push(node);
  };
  let current = 0;
  /** In a variable statement, the declaration whose initializer is running: the declarations before it have been initialized. */
  let running: ts.VariableDeclaration | undefined;
  const laterInFile = (candidate: Candidate): boolean =>
    candidate.index > current || (candidate.index === current && (running === undefined || candidate.node.pos >= running.pos));
  const flagged = new Set<ts.Symbol>();
  const note = (id: ts.Identifier): void => {
    if (cluster === undefined && !unitNames.has(id.text)) return;
    let symbol = symbolOf(id);
    if (symbol === undefined) return;
    // An imported name stands for the exporting module's binding.
    if (cluster !== undefined && (symbol.flags & ts.SymbolFlags.Alias) !== 0) symbol = checker.getAliasedSymbol(symbol);
    const candidate = candidates.get(symbol);
    const early = candidate !== undefined && (cluster === undefined || (candidate as Candidate & { file?: ts.SourceFile }).file === sf
      ? laterInFile(candidate)
      : cluster.rank.get((candidate as Candidate & { file: ts.SourceFile }).file)! > cluster.rank.get(sf)!);
    if (candidate !== undefined && early && id !== candidate.name && !flagged.has(symbol) &&
        !(candidate.kind === "class" && isInside(id, candidate.node))) {
      flagged.add(symbol);
      if (candidate.kind === "lexical") out.lexical.add(symbol);
      else if (candidate.kind === "var") out.vars.add(symbol);
      else out.classes.set(symbol, { name: candidate.name, reference: id });
    }
    const unit = unitsBySymbol.get(symbol);
    // A class named as the object of a member access (`C.x = v`, `C.m()`, `C[k]`) is not constructed: only the member
    // runs, which reachMember finds by its name.
    const parent = id.parent;
    const memberObject = parent !== undefined && (ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)) && parent.expression === id;
    if (unit !== undefined && !(memberObject && (ts.isClassDeclaration(unit) || ts.isClassExpression(unit)))) reach(unit);
  };
  /** The method, accessor or function-valued member a property name resolves to (by symbol: other classes' same-named members do not run). */
  const reachMember = (name: ts.MemberName): void => {
    if (!ts.isIdentifier(name)) return;
    const members = methodsByName.get(name.text);
    if (members === undefined) return;
    const symbol = checker.getSymbolAtLocation(name);
    if (symbol === undefined) { for (const m of members) reach(m); return; } // unresolved: any member of that name
    for (const declaration of checker.declarationsOf(symbol)) {
      if (members.includes(declaration)) reach(declaration);
      else if (ts.isPropertyDeclaration(declaration) || ts.isPropertyAssignment(declaration)) {
        const init = declaration.initializer === undefined ? undefined : peel(declaration.initializer);
        if (init !== undefined && members.includes(init)) reach(init);
      }
    }
  };
  const immediatelyRun = (node: ts.Node): boolean => {
    let child: ts.Node = node;
    let parent = node.parent;
    while (parent !== undefined && ts.isParenthesizedExpression(parent)) { child = parent; parent = parent.parent; }
    if (parent === undefined) return false;
    if (ts.isCallExpression(parent)) return parent.expression === child || parent.arguments.nodes.some((a) => a === child);
    if (ts.isNewExpression(parent)) return parent.arguments?.nodes.some((a) => a === child) ?? false;
    return false;
  };
  const visitClass = (node: ts.ClassLikeDeclaration, deep: boolean): void => {
    for (const h of node.heritageClauses?.nodes ?? []) for (const t of h.types.nodes) if (ts.isExpressionWithTypeArguments(t)) visit(t.expression, deep);
    for (const member of node.members.nodes) {
      if (member.name !== undefined && ts.isComputedPropertyName(member.name)) visit(member.name.expression, deep);
      const isStatic = (ts.getModifiers(member)?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword) ?? false);
      if (ts.isClassStaticBlockDeclaration(member)) { visit(member.body, true); continue; }
      if (ts.isPropertyDeclaration(member)) {
        if (member.initializer !== undefined && (isStatic || deep)) visit(member.initializer, deep || isStatic);
        continue;
      }
      if (deep) visit(member, true);
    }
  };
  const visit = (node: ts.Node, deep: boolean): void => {
    if (ts.isTypeNode(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) return;
    if (ts.isIdentifier(node)) { note(node); return; }
    if (ts.isFunctionLike(node)) {
      // A computed member name evaluates where its object literal or class does, not when the member runs.
      const name = (node as { name?: ts.Node }).name;
      if (name !== undefined && ts.isComputedPropertyName(name) && !(ts.isClassDeclaration(node.parent) || ts.isClassExpression(node.parent))) visit(name.expression, deep);
      if (deep || ((ts.isArrowFunction(node) || ts.isFunctionExpression(node)) && immediatelyRun(node))) {
        for (const p of node.parameters?.nodes ?? []) if (p.initializer !== undefined) visit(p.initializer, true);
        const body = (node as ts.FunctionLikeDeclaration).body;
        if (body !== undefined) visit(body, true);
      } else if (!ts.isConstructorDeclaration(node) && !(ts.isClassDeclaration(node.parent) || ts.isClassExpression(node.parent))) {
        // A closure the running code creates (an arrow, a function expression, an object literal's method) can be stored and
        // called later under any name: its body is reached.
        reach(node);
      }
      return;
    }
    if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) { visitClass(node, deep); return; }
    if (ts.isPropertyAccessExpression(node)) {
      reachMember(node.name);
      // A namespace import's member (`ns.x`) is the exporting module's binding.
      if (cluster !== undefined && ts.isIdentifier(node.name) && ts.isIdentifier(node.expression)) {
        const ns = checker.getSymbolAtLocation(node.expression);
        if (ns !== undefined && (ns.flags & ts.SymbolFlags.Alias) !== 0 && checker.declarationsOf(ns).some((d) => ts.isNamespaceImport(d))) note(node.name);
      }
      visit(node.expression, deep);
      return;
    }
    if (ts.isVariableDeclaration(node)) { if (node.initializer !== undefined) visit(node.initializer, deep); return; }
    ts.forEachChild(node, (child) => { visit(child, deep); });
  };
  /** Naming a class runs nothing but an instantiation's code: constructors and instance field initializers (and the base class's);
   * methods, accessors and static members run only when named themselves (reachMember). */
  const visitInstantiation = (node: ts.ClassLikeDeclaration): void => {
    for (const h of node.heritageClauses?.nodes ?? []) for (const t of h.types.nodes) if (ts.isExpressionWithTypeArguments(t)) visit(t.expression, true);
    for (const member of node.members.nodes) {
      const isStatic = (ts.getModifiers(member)?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword) ?? false);
      if (isStatic) continue;
      if (ts.isConstructorDeclaration(member)) visit(member, true);
      else if (ts.isPropertyDeclaration(member) && member.initializer !== undefined) visit(member.initializer, true);
    }
  };
  const drain = (): void => {
    while (queue.length > 0) {
      const unit = queue.pop()!;
      if (ts.isClassDeclaration(unit) || ts.isClassExpression(unit)) visitInstantiation(unit);
      else {
        for (const p of unit.parameters?.nodes ?? []) if (p.initializer !== undefined) visit(p.initializer, true);
        const body = (unit as ts.FunctionLikeDeclaration).body;
        if (body !== undefined) visit(body, true);
      }
    }
  };
  statements.nodes.forEach((s, index) => {
    current = index;
    if (isDeclare(s) || ts.isFunctionDeclaration(s) || ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s) || ts.isImportDeclaration(s) || ts.isExportDeclaration(s) ||
        ts.isModuleDeclaration(s) || ts.isEnumDeclaration(s)) { drain(); return; }
    if (ts.isClassDeclaration(s)) visitClass(s, false);
    else if (ts.isVariableStatement(s)) {
      // Each declaration initializes in order (`var a = {}, b = f(a)` reads `a` after its store).
      for (const d of s.declarationList.declarations.nodes) { running = d; visit(d, false); drain(); }
      running = undefined;
    } else visit(s, false);
    drain();
  });
}

/** The references to a class outside its own declaration, by file, each with the name it spells (an import can rename the class,
 * and Node's ReferenceError names that binding). Only references can reach a class before its statement ran; the class's own
 * body sees its inner binding. */
export function earlyClassReferences(
  lowerer: Lowerer, symbol: ts.Symbol, files: readonly ts.SourceFile[],
): Map<string, { start: number; end: number; name: string }[]> {
  const checker = lowerer.checker;
  const declaration = checker.declarationsOf(symbol).find((d) => ts.isClassDeclaration(d));
  const out = new Map<string, { start: number; end: number; name: string }[]>();
  if (declaration === undefined || !ts.isClassDeclaration(declaration) || declaration.name === undefined) return out;
  const declared = declaration.name.text;
  for (const sf of files) {
    if (sf.isDeclarationFile) continue;
    // The names the class can go by in this file: its own, and those of renaming imports.
    const names = new Set<string>([declared]);
    for (const s of sf.statements.nodes) {
      const bindings = ts.isImportDeclaration(s) ? s.importClause?.namedBindings : undefined;
      if (bindings !== undefined && ts.isNamedImports(bindings)) {
        for (const e of bindings.elements.nodes) if ((e.propertyName ?? e.name).text === declared || e.propertyName?.text === "default") names.add(e.name.text);
      }
      if (ts.isImportDeclaration(s) && s.importClause?.name !== undefined) names.add(s.importClause.name.text);
    }
    if (![...names].some((n) => sf.text.includes(n))) continue;
    const list: { start: number; end: number; name: string }[] = [];
    ts.walkPreorder(sf, (node) => {
      if (node === declaration || ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isTypeNode(node)) return "skip";
      if (!ts.isIdentifier(node) || !names.has(node.text)) return undefined;
      let s = checker.getSymbolAtLocation(node);
      if (s !== undefined && (s.flags & ts.SymbolFlags.Alias) !== 0) s = checker.getAliasedSymbol(s);
      if (s === symbol) list.push({ start: node.getStart(sf), end: node.end, name: node.text });
      return undefined;
    });
    if (list.length > 0) out.set(sf.fileName, list);
  }
  return out;
}
