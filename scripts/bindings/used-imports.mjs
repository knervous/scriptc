// Which names a program takes from a bound package that its catalog does not have: the first half of the bindings
// generator (the wrappers are the other). A name the program uses, as a value or as a type, is an error, and is named at
// compile time. A name it only imports is not: the generated module declares it as `export type <name> = never`, so the
// import resolves and is erased.
//
//   const { used, unused } = uncataloguedImports({ ts, entry, options, specifiers: ["three"], catalogued });
import { resolve } from "node:path";

/** `options`: the program's compiler options. `specifiers`: the module names the catalog stands for. `catalogued`: a Set
 * of the names it has, or a function of (specifier, name). Files under `bindings` (the generated module) are skipped.
 * Answers `{ specifier, name, file, line }` lists in source order, a name once per specifier. A use that cannot be
 * named (a namespace passed as a value or indexed, `export *`, a dynamic import) has the name `*`. */
export function uncataloguedImports({ ts, entry, options, specifiers, catalogued, bindings = [] }) {
  const has = typeof catalogued === "function" ? catalogued : (_specifier, name) => catalogued.has(name);
  const bound = new Set(specifiers), skipped = new Set(bindings.map((file) => resolve(file)));
  const program = ts.createProgram([entry], { ...options, noEmit: true });
  const checker = program.getTypeChecker();
  const used = new Map(), unused = new Map();
  const note = (map, specifier, name, node) => {
    const key = `${specifier}#${name}`;
    if (map.has(key)) return;
    const file = node.getSourceFile();
    map.set(key, { specifier, name, file: file.fileName, line: file.getLineAndCharacterOfPosition(node.getStart()).line + 1 });
  };
  /** The symbol an identifier names in its scope, as the import it may come from (never what the import resolves to). */
  const symbolOf = (id) =>
    ts.isShorthandPropertyAssignment(id.parent) ? checker.getShorthandAssignmentValueSymbol(id.parent)
    : ts.isExportSpecifier(id.parent) ? checker.getExportSpecifierLocalTargetSymbol(id.parent)
    : checker.getSymbolAtLocation(id);

  for (const file of program.getSourceFiles()) {
    if (file.isDeclarationFile || skipped.has(resolve(file.fileName))) continue;
    /** Local symbol -> the import it is: `name` is null for a namespace. */
    const imports = new Map();
    const bind = (local, specifier, name) => {
      const symbol = checker.getSymbolAtLocation(local);
      if (symbol) imports.set(symbol, { specifier, name, node: local, uses: 0 });
    };
    for (const statement of file.statements) {
      const from = statement.moduleSpecifier;
      if (!from || !ts.isStringLiteral(from) || !bound.has(from.text)) continue;
      const specifier = from.text;
      if (ts.isExportDeclaration(statement)) {
        if (!statement.exportClause || ts.isNamespaceExport(statement.exportClause)) note(used, specifier, "*", statement);
        else for (const e of statement.exportClause.elements) {
          const name = (e.propertyName ?? e.name).text;
          if (!has(specifier, name)) note(used, specifier, name, e);
        }
        continue;
      }
      const clause = statement.importClause;
      if (clause?.name) bind(clause.name, specifier, "default");
      if (clause?.namedBindings && ts.isNamespaceImport(clause.namedBindings)) bind(clause.namedBindings.name, specifier, null);
      else for (const e of clause?.namedBindings?.elements ?? []) bind(e.name, specifier, (e.propertyName ?? e.name).text);
    }
    const visit = (node) => {
      if (ts.isImportDeclaration(node)) return;
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteral(node.arguments[0]) && bound.has(node.arguments[0].text))
        note(used, node.arguments[0].text, "*", node);
      if (ts.isIdentifier(node)) {
        const found = imports.get(symbolOf(node));
        if (found) {
          found.uses++;
          let name = found.name, at = node;
          if (name === null) {
            // `THREE.Mesh` in an expression or a type.
            at = node.parent;
            name = ts.isPropertyAccessExpression(at) && at.expression === node ? at.name.text
              : ts.isQualifiedName(at) && at.left === node ? at.right.text : "*";
          }
          if (name === "*" || !has(found.specifier, name)) note(used, found.specifier, name, at);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
    for (const { specifier, name, node, uses } of imports.values())
      if (uses === 0 && name !== null && !has(specifier, name)) note(unused, specifier, name, node);
  }
  for (const key of used.keys()) unused.delete(key);
  return { used: [...used.values()], unused: [...unused.values()], files: program.getSourceFiles().filter((f) => !f.isDeclarationFile && !skipped.has(resolve(f.fileName))) };
}

/** One line per used name: `<code> <specifier>#<name> (file:line)`. */
export const unsupportedExports = (code, used) => used.map((u) => `${code} ${u.specifier}#${u.name} (${u.file}:${u.line})`);

/** The members a program uses on the generated classes that they do not have: `object.member`, a property of an object
 * literal passed where a generated interface is expected, and `constructor` where the program
 * makes an X and `constructible(X)` says no. `module`: the generated module. Answers
 * `{ owner, name, file, line }`, a member once; an interface `XParameters` is reported as X. */
export function missingMembers({ ts, entry, options, module, bindings = [], globals = [], constructible = () => true }) {
  const skipped = new Set(bindings.map((file) => resolve(file))), home = resolve(module);
  const program = ts.createProgram([...globals, entry], { ...options, noEmit: true });
  const checker = program.getTypeChecker(), found = new Map();
  const look = (type, name, node) => {
    if (!type) return;
    type = checker.getNonNullableType(type);
    if (name !== "constructor" && checker.getPropertyOfType(checker.getApparentType(type), name)) return;
    // The program's own subclass of a generated class stands for that class.
    const generated = (t) => t.symbol?.declarations?.some((d) => resolve(d.getSourceFile().fileName) === home && d.name?.text === t.symbol.name);
    while (type && !generated(type)) type = type.isClassOrInterface() ? checker.getBaseTypes(type)[0] : undefined;
    if (!type) return;
    const owner = type.symbol.name;
    if (name === "constructor" && constructible(owner)) return;
    const file = node.getSourceFile(), cls = owner.replace(/Parameters$/, "");
    if (!found.has(`${cls}.${name}`)) found.set(`${cls}.${name}`, { owner: cls, name, file: file.fileName, line: file.getLineAndCharacterOfPosition(node.getStart()).line + 1 });
  };
  for (const file of program.getSourceFiles()) {
    if (file.isDeclarationFile || skipped.has(resolve(file.fileName))) continue;
    const visit = (node) => {
      if (ts.isPropertyAccessExpression(node)) look(checker.getTypeAtLocation(node.expression), node.name.text, node.name);
      else if (ts.isNewExpression(node)) look(checker.getTypeAtLocation(node), "constructor", node);
      else if (ts.isObjectLiteralExpression(node)) {
        const type = checker.getContextualType(node);
        for (const p of node.properties) if (p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))) look(type, p.name.text, p.name);
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
  return [...found.values()];
}
