// three.js's math classes as typed value classes for the generated bindings:
// `node scripts/bindings/three-math.mjs <three package> <out.ts>` reads the package's own src/math (the sources are typed
// in JSDoc) and writes Vector2, Vector3, Vector4, Quaternion, Euler, Color, Matrix3, Matrix4 and MathUtils in TypeScript,
// for the config's `support`. The output is a derivative of three.js (MIT) and starts with its licence.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const VALUES = {
  Vector2: { components: ["x", "y"] },
  Vector3: { components: ["x", "y", "z"] },
  Vector4: { components: ["x", "y", "z", "w"], first: { w: 1 } },
  Quaternion: { components: ["x", "y", "z", "w"], first: { w: 1 } },
  Euler: { components: ["x", "y", "z"], order: true },
  Color: { components: ["r", "g", "b"], first: { r: 1, g: 1, b: 1 } },
  Matrix3: { size: 9 },
  Matrix4: { size: 16 },
};
/** Members the engine-side types or an untyped array would need. */
const SKIP = new Set(["constructor", "toJSON", "_onChange", "_onChangeCallback", "setFromSpherical", "setFromCylindrical",
  "Euler.fromArray", "Euler.toArray", "Euler.x", "Euler.y", "Euler.z", "Euler.order", "Quaternion.x", "Quaternion.y", "Quaternion.z", "Quaternion.w"]);
const SKIP_FUNCTIONS = new Set(["setQuaternionFromProperEuler", "denormalize", "normalize", "getNormalizationScale"]);
/** Members whose JavaScript tells its arguments apart by their properties. */
const WRITTEN = {
  "Vector4.copy": `copy(v: Vector3 | Vector4): this {
    this.x = v.x;
    this.y = v.y;
    this.z = v.z;
    this.w = v instanceof Vector4 ? v.w : 1;
    return this;
  }`,
  "Color.set": `set(r?: number | string | Color, g?: number, b?: number): this {
    if (g !== undefined || b !== undefined) return typeof r === "number" ? this.setRGB(r, g ?? NaN, b ?? NaN) : this;
    if (typeof r === "number") return this.setHex(r);
    if (typeof r === "string") return this.setStyle(r);
    return r === undefined ? this : this.copy(r);
  }`,
  "Color.setStyle": `setStyle(style: string, colorSpace: string = "srgb"): this {
    const model = /^(\\w+)\\(([^\\)]*)\\)/.exec(style);
    if (model !== null) {
      const name = model[1]!, parts = model[2]!;
      if (name === "rgb" || name === "rgba") {
        const bytes = /^\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)\\s*(?:,\\s*(\\d*\\.?\\d+)\\s*)?$/.exec(parts);
        if (bytes !== null) return this.setRGB(Math.min(255, parseInt(bytes[1]!, 10)) / 255, Math.min(255, parseInt(bytes[2]!, 10)) / 255, Math.min(255, parseInt(bytes[3]!, 10)) / 255, colorSpace);
        const percent = /^\\s*(\\d+)\\%\\s*,\\s*(\\d+)\\%\\s*,\\s*(\\d+)\\%\\s*(?:,\\s*(\\d*\\.?\\d+)\\s*)?$/.exec(parts);
        if (percent !== null) return this.setRGB(Math.min(100, parseInt(percent[1]!, 10)) / 100, Math.min(100, parseInt(percent[2]!, 10)) / 100, Math.min(100, parseInt(percent[3]!, 10)) / 100, colorSpace);
      } else if (name === "hsl" || name === "hsla") {
        const hsl = /^\\s*(\\d*\\.?\\d+)\\s*,\\s*(\\d*\\.?\\d+)\\%\\s*,\\s*(\\d*\\.?\\d+)\\%\\s*(?:,\\s*(\\d*\\.?\\d+)\\s*)?$/.exec(parts);
        if (hsl !== null) return this.setHSL(parseFloat(hsl[1]!) / 360, parseFloat(hsl[2]!) / 100, parseFloat(hsl[3]!) / 100, colorSpace);
      } else console.warn("THREE.Color: Unknown color model " + style);
      return this;
    }
    const digits = /^\\#([A-Fa-f\\d]+)$/.exec(style);
    if (digits !== null) {
      const hex = digits[1]!;
      if (hex.length === 3) return this.setRGB(parseInt(hex.charAt(0), 16) / 15, parseInt(hex.charAt(1), 16) / 15, parseInt(hex.charAt(2), 16) / 15, colorSpace);
      if (hex.length === 6) return this.setHex(parseInt(hex, 16), colorSpace);
      console.warn("THREE.Color: Invalid hex color " + style);
      return this;
    }
    return style.length > 0 ? this.setColorName(style, colorSpace) : this;
  }`,
};
/** What a method does first: the kernels of scriptw/math3d, which are SIMD in a compiled program and compute three.js's
 * numbers bit for bit. three.js's own code follows for a matrix whose elements go by name. */
const KERNELS = {
  "Matrix4.multiplyMatrices": `if (this.numbers.direct && a.numbers.direct && b.numbers.direct) {
        mat4MulF64(this.numbers.values, 0, a.numbers.values, 0, b.numbers.values, 0);
        this.numbers.changed();
        return this;
      }`,
};
/** What these classes read of a buffer attribute and of a camera, which EngineObject answers. */
const ITEMS = ["getX", "getY", "getZ", "getW"], VIEWS = ["matrixWorldInverse", "projectionMatrix", "projectionMatrixInverse", "matrixWorld"];
const COLOR_SPACES = `
/** Between the two colour spaces three.js defines itself, whose primaries are the same. */
function SRGBToLinear(c: number): number { return c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4); }
function LinearToSRGB(c: number): number { return c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 0.41666) - 0.055; }
function colorSpaceToWorking(color: Color, colorSpace: string): Color { return colorSpace === "srgb" ? color.convertSRGBToLinear() : color; }
function workingToColorSpace(color: Color, colorSpace: string): Color { return colorSpace === "srgb" ? color.convertLinearToSRGB() : color; }
`;

export function threeMath(ts, root) {
  const source = (name) => readFileSync(join(root, `src/math/${name}.js`), "utf8");
  const typeOf = (text) => text.replace(/^\(|\)$/g, "").replace(/Array<number[^>]*>/g, "number[] | Float32Array | Float64Array").replace(/WebGLCoordinateSystem\|WebGPUCoordinateSystem/, "number").replace(/^\(?'.*'\)?$/, "string")
    .replace(/\{h:number,s:number,l:number\}/, "{ h: number; s: number; l: number }").replace(/^(BufferAttribute|Camera)$/, "EngineObject").replace(/\s*\|\s*/g, " | ");
  /** A function's parameters and answer, typed by its JSDoc. */
  function signature(node, text, edit) {
    const docs = ts.getJSDocCommentsAndTags(node).filter(ts.isJSDoc).at(-1), tags = docs?.tags ?? [];
    const params = node.parameters.map((p) => {
      const name = p.name.getText(), tag = tags.find((t) => ts.isJSDocParameterTag(t) && t.name.getText() === name);
      const type = tag?.typeExpression ? typeOf(tag.typeExpression.getText().slice(1, -1)) : "number", first = p.initializer ? edit(p.initializer) : null;
      const unset = first === null && tag?.isBracketed && !/^n\d\d$/.test(name);
      return `${name}${unset || (first === null && /\bif \( \w+ === undefined \)/.test(node.body.getText()) && node.body.getText().includes(`if ( ${name} === undefined )`)) ? "?" : ""}: ${type}${first === null ? "" : ` = ${first === "[]" ? "[]" : first}`}`;
    });
    const back = tags.find((t) => ts.isJSDocReturnTag(t)), said = typeof back?.comment === "string" ? back.comment : ts.getTextOfJSDocComment(back?.comment) ?? "";
    return { params: params.join(", "), returns: !back ? (docs ? "void" : "number") : /^A reference to this/.test(said) ? "this" : typeOf(back.typeExpression.getText().slice(1, -1)) };
  }
  /** The text of `node` with three.js's private names and helpers replaced. `cls` prefixes a file's own temporaries. */
  const editor = (file, cls, own) => (node) => {
    const cuts = [], text = file.text, cut = (n, by) => cuts.push([n.getStart(), n.getEnd(), by]);
    const visit = (n) => {
      // A quaternion's and an Euler's own code writes _x and so on, then tells of the change once.
      if (ts.isCallExpression(n) && n.getText() === "this._onChangeCallback()") return cut(n, "this.changed()");
      if (ts.isPropertyAccessExpression(n) && n.getText() === "this.constructor") return cut(n, cls);
      if (ts.isPropertyAccessExpression(n) && n.expression.getText() === "ColorManagement") return cut(n, n.name.text === "workingColorSpace" ? '"srgb-linear"' : n.name.text);
      if (ts.isPropertyAccessExpression(n) && /^isVector[23]$/.test(n.name.text)) return cut(n, `typeof ${n.expression.getText()} !== "number"`);
      if (ts.isIdentifier(n) && own.has(n.text) && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n)) return cut(n, `_${cls}${n.text}`);
      if (ts.isCallExpression(n) && ITEMS.some((m) => n.expression.getText() === `attribute.${m}`)) return cut(n, `attribute.itemNumber(${n.arguments[0].getText()}, ${ITEMS.indexOf(n.expression.name.text)})`);
      if (ts.isPropertyAccessExpression(n) && n.expression.getText() === "camera") return cut(n, `Matrix4.over(camera.viewMatrix(${VIEWS.indexOf(n.name.text)}))`);
      if (ts.isIdentifier(n) && n.text === "SRGBColorSpace") return cut(n, '"srgb"');
      if (ts.isIdentifier(n) && n.text === "WebGLCoordinateSystem") return cut(n, "2000");
      if (ts.isIdentifier(n) && n.text === "WebGPUCoordinateSystem") return cut(n, "2001");
      if (ts.isCallExpression(n) && /^warn(Once)?$/.test(n.expression.getText())) { cut(n.expression, "console.warn"); n.arguments.forEach(visit); cuts.push([n.arguments[0].getStart(), n.arguments[0].getStart(), '"THREE." + ']); return; }
      if (ts.isVariableDeclaration(n) && !n.initializer && ts.isVariableDeclarationList(n.parent) && !ts.isForInStatement(n.parent.parent) && !ts.isForOfStatement(n.parent.parent)) return cut(n, `${n.name.getText()} = 0`);
      // A matrix in the engine is changed in a copy of its elements, which goes back at the end.
      if (ts.isReturnStatement(n) && VALUES[cls]?.size && n.expression?.getText() === "this") return cut(n, "return this.stored();");
      ts.forEachChild(n, (child) => { visit(child); });
      // For a program that checks indexed reads.
      if (ts.isElementAccessExpression(n) && n.expression.getText() !== "_colorKeywords" && !(ts.isBinaryExpression(n.parent) && n.parent.left === n && n.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken)) cuts.push([n.getEnd(), n.getEnd(), "!"]);
    };
    visit(node);
    let out = "", at = node.getStart();
    for (const [from, to, by] of cuts.sort((a, b) => a[0] - b[0] || a[1] - b[1])) { out += text.slice(at, from) + by; at = to; }
    return (out + text.slice(at, node.getEnd())).replace(/\n\s*\n/g, "\n").replace(/^\t+/gm, (t) => "  ".repeat(t.length));
  };
  const temporaries = (file) => file.statements.filter((s) => ts.isVariableStatement(s)).flatMap((s) => [...s.declarationList.declarations]);

  const out = [], late = [], functions = ts.createSourceFile("MathUtils.js", source("MathUtils"), ts.ScriptTarget.ESNext, true), helpers = editor(functions, "MathUtils", new Set()), statics = [];
  for (const s of functions.statements) {
    if (ts.isVariableStatement(s) && s.declarationList.declarations[0].name.getText() !== "MathUtils") {
      out.push(helpers(s));
      for (const d of s.declarationList.declarations) if (/^[A-Z0-9]+$/.test(d.name.getText())) statics.push(`static readonly ${d.name.getText()}: number = ${d.name.getText()};`);
    }
    if (!ts.isFunctionDeclaration(s) || SKIP_FUNCTIONS.has(s.name.text)) continue;
    const { params, returns } = signature(s, functions.text, helpers), name = s.name.text;
    out.push(`function ${name}(${params}): ${returns} ${helpers(s.body)}`);
    statics.push(`static ${name}(${params}): ${returns} { return ${name}(${s.parameters.map((p) => p.name.getText()).join(", ")}); }`);
  }
  out.push(`export class MathUtils {\n  ${statics.join("\n  ")}\n}`, COLOR_SPACES);

  for (const [cls, { components = [], first = {}, size = components.length, order }] of Object.entries(VALUES)) {
    const file = ts.createSourceFile(`${cls}.js`, source(cls), ts.ScriptTarget.ESNext, true), own = new Set(temporaries(file).map((d) => d.name.getText())), edit = editor(file, cls, own), body = [];
    for (const d of temporaries(file)) late.push(`const _${cls}${d.name.getText()}${d.name.getText() === "_colorKeywords" ? ": Record<string, number | undefined>" : ""} = ${edit(d.initializer)};`);
    for (const s of file.statements) if (ts.isFunctionDeclaration(s)) { const { params, returns } = signature(s, file.text, edit); out.push(`function ${s.name.text}(${params}): ${returns} ${edit(s.body)}`); }
    // The numbers go through the constructor: a field written only there costs no reference counting to read.
    const over = (none) => `static over(numbers: Numbers): ${cls} { return new ${cls}(${none}, numbers); }`;
    const given = components.map((c) => `${c}: number = ${first[c] ?? 0}`), small = (none) => `static over(numbers: Numbers): ${cls} {\n  const own = numbers.own();\n  if (own === null) return new ${cls}(${none}, numbers);\n  const made = new ${cls}();\n  ${components.map((c, i) => `made.n${i} = own[${i}]!;`).join(" ")}\n  return made;\n}`;
    if (cls === "Color") body.push(`constructor(r?: number | string | Color, g?: number, b?: number, numbers?: Numbers) {\n  super(numbers ?? null);\n  if (numbers !== undefined) return;\n  this.n0 = this.n1 = this.n2 = 1;\n  if (r !== undefined) this.set(r, g, b);\n}`, small("undefined, undefined, undefined"));
    else if (components.length > 0) body.push(`constructor(${[...given, ...(order ? ['order: string = "XYZ"'] : []), "numbers?: Numbers"].join(", ")}) {`, "  super(numbers ?? null);", "  if (numbers !== undefined) return;", ...components.map((c, i) => `  this.n${i} = ${c};`), ...(order ? ["  this.ownOrder = order;"] : []), "}", small([...given, ...(order ? [order] : [])].map(() => "undefined").join(", ")));
    else {
      const names = file.statements.find(ts.isClassDeclaration).members.find(ts.isConstructorDeclaration).parameters.map((p) => p.name.getText());
      body.push(`constructor(${names.map((n, i) => `${n}${i === 0 ? "?" : ""}: number${i === 0 ? "" : " = 0"}`).join(", ")}, numbers?: Numbers) {`, `  super(numbers ?? ownNumbers(${size}));`, "  if (numbers !== undefined) return;", `  if (${names[0]} === undefined) this.identity(); else this.set(${names.join(", ")});`, "}", over(names.map(() => "undefined").join(", ")),
        "private copied: Float64Array | null = null;", "/** The numbers themselves, or a copy of an engine object's. */",
        "get elements(): Float64Array {", "  const own = this.numbers.own();", "  if (own !== null) return own;", `  const copy = this.copied ?? (this.copied = new Float64Array(${size}));`, "  this.numbers.load(copy);", "  return copy;", "}",
        "private stored(): this {", "  if (this.copied !== null) this.numbers.store(this.copied);", "  return this;", "}");
    }
    body.push(`get is${cls}(): true { return true; }`);
    const told = cls === "Quaternion" || cls === "Euler", tell = told || cls === "Color";
    const get = (i) => `{ const place = this.place; return place === null ? this.n${i} : place.get(${i}); }`, set = (i, tells) => `{ const place = this.place; if (place === null) this.n${i} = value; else ${tells ? `{ place.set(${i}, value); place.changed(); }` : `place.set(${i}, value);`} }`;
    components.forEach((c, i) => body.push(`get ${c}(): number ${get(i)}`, `set ${c}(value: number) ${set(i, tell)}`, ...(told ? [`get _${c}(): number ${get(i)}`, `set _${c}(value: number) ${set(i, false)}`] : [])));
    if (order) body.push('static DEFAULT_ORDER: string = "XYZ";', 'private ownOrder: string = "XYZ";', "get _order(): string { const place = this.place; return place === null ? this.ownOrder : place.text(3) ?? this.ownOrder; }", "set _order(value: string) { const place = this.place; if (place === null || !place.setText(3, value)) this.ownOrder = value; }", "get order(): string { return this._order; }", "set order(value: string) { this._order = value; this.changed(); }", "override text(): string { return this.order; }");
    for (const m of file.statements.find(ts.isClassDeclaration).members) {
      const name = m.name?.getText();
      if (!name || SKIP.has(name) || SKIP.has(`${cls}.${name}`) || ts.isComputedPropertyName(m.name)) continue;
      const fixed = WRITTEN[`${cls}.${name}`];
      if (fixed) { body.push(fixed); continue; }
      if (ts.isGetAccessor(m)) body.push(`get ${name}(): number ${edit(m.body)}`);
      else if (ts.isSetAccessor(m)) body.push(`set ${name}(${m.parameters[0].name.getText()}: number) ${edit(m.body)}`);
      else if (ts.isMethodDeclaration(m)) { const { params, returns } = signature(m, file.text, edit); body.push(`${ts.getCombinedModifierFlags(m) & ts.ModifierFlags.Static ? "static " : ""}${name}(${params}): ${returns} ${KERNELS[`${cls}.${name}`] ? edit(m.body).replace("{", () => `{\n      ${KERNELS[`${cls}.${name}`]}`) : edit(m.body)}`); }
    }
    out.push(`export class ${cls} extends ${components.length > 0 ? "SmallValue" : "Value"} {\n${body.join("\n").replace(/^/gm, "  ")}\n}`);
  }
  const licence = readFileSync(join(root, "LICENSE"), "utf8").trim().replace(/^/gm, "// ").replace(/ +$/gm, "");
  return `${licence}\n//\n// Generated from three.js ${JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version} by scripts/bindings/three-math.mjs. Do not edit.\nimport { EngineObject, Numbers, SmallValue, Value, ownNumbers } from "./runtime.js";\nimport { mat4MulF64 } from "scriptw/math3d";\n\n${out.join("\n")}\n\n${late.join("\n")}\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [root, to] = process.argv.slice(2);
  writeFileSync(to, threeMath(createRequire(import.meta.url)("typescript"), root));
}
