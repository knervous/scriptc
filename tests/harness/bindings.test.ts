import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as THREE from "three";
import ts from "typescript";
import { afterAll, expect, test } from "vitest";
import { generate, generateModule } from "../../scripts/bindings/generate.mjs";
import { threeMath } from "../../scripts/bindings/three-math.mjs";
import { uncataloguedImports, unsupportedExports } from "../../scripts/bindings/used-imports.mjs";

const dir = mkdtempSync(join(tmpdir(), "used-imports-"));
afterAll(() => { rmSync(dir, { recursive: true, force: true }); });
writeFileSync(join(dir, "bound.ts"), "export class Mesh { x = 1; }\nexport const time = 1;\n");

function check(source: string): { used: string[]; unused: string[] } {
  const entry = join(dir, "main.ts");
  writeFileSync(entry, source);
  const options = { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, noLib: true, paths: { three: [join(dir, "bound.ts")], "three/tsl": [join(dir, "bound.ts")] } };
  const r = uncataloguedImports({ ts, entry, options, specifiers: ["three", "three/tsl"], catalogued: new Set(["Mesh", "time"]), bindings: [join(dir, "bound.ts")] });
  return { used: r.used.map((u) => `${u.specifier}#${u.name}:${u.line}`), unused: r.unused.map((u) => `${u.specifier}#${u.name}`) };
}

test("a name the program only imports is not an error", () => {
  expect(check(`import { Mesh, Fog, Line as L } from "three";\nconst m = new Mesh();\nfunction f(Fog: number) { return Fog; }\nconst o = { L: 1 }; o.L;`))
    .toEqual({ used: [], unused: ["three#Fog", "three#Line"] });
});

test("a use as a value, a type, a shorthand property or an export is", () => {
  expect(check(`import { Fog, Line as L, Ray, Sky } from "three";\nimport { wave } from "three/tsl";\nnew Fog();\nlet a: L;\nconst o = { Ray };\nexport { Sky };\nwave(wave);`).used)
    .toEqual(["three#Fog:3", "three#Line:4", "three#Ray:5", "three#Sky:6", "three/tsl#wave:7"]);
});

test("namespace members, re-exports and dynamic imports", () => {
  expect(check(`import * as THREE from "three";\nnew THREE.Mesh();\nnew THREE.Fog();\nlet a: THREE.Ray;`).used).toEqual(["three#Fog:3", "three#Ray:4"]);
  expect(check(`import * as THREE from "three";\nconst all = THREE;`).used).toEqual(["three#*:2"]);
  expect(check(`export { Mesh, Fog } from "three";\nexport * from "three/tsl";`).used).toEqual(["three#Fog:1", "three/tsl#*:2"]);
  expect(check(`import("three");`).used).toEqual(["three#*:1"]);
  expect(check(`import * as THREE from "three";`)).toEqual({ used: [], unused: [] });
});

test("the diagnostic names the specifier and the export", () => {
  expect(unsupportedExports("UNSUPPORTED_EXPORT", [{ specifier: "three", name: "Fog", file: "/a/main.ts", line: 3 }]))
    .toEqual(["UNSUPPORTED_EXPORT three#Fog (/a/main.ts:3)"]);
});

// ---- generate.mjs, on the catalog of tests/link-engine ----

const fixture = join(import.meta.dirname, "../link-engine");
function bind(source: string): { errors: string[]; module: string } {
  const entry = join(dir, "game.ts"), out = join(dir, "out");
  writeFileSync(entry, source);
  const { errors } = generate({ ts, config: join(fixture, "bindings.json"), entry, out });
  return { errors: errors.map((e: string) => e.replace(/\(.*\/game\.ts:/, "(")), module: readFileSync(join(out, "bindings.ts"), "utf8") };
}

test("a used name the catalog lacks, or marks unsupported, fails the run; one only imported does not", () => {
  expect(bind(`import { Scene, Sky, Fog } from "three";\nnew Scene().add();\nnew Sky();\nnew Fog();`).errors)
    .toEqual(["UNSUPPORTED_EXPORT three#Sky (3)", "UNSUPPORTED_EXPORT three#Fog (4): UNSUPPORTED_FOG"]);
  const { errors, module } = bind(`import { Scene, Sky, Fog } from "three";\nnew Scene().add();`);
  expect(errors).toEqual([]);
  expect(module).toContain("export type Sky = never;\nexport type Fog = never;\n");
});

test("a used member that is not bound is named, with the catalog's diagnostic or the reason", () => {
  expect(bind(`import { BoxGeometry, BufferAttribute, Mesh, MeshStandardMaterial, WebGPURenderer, Vector3 } from "three";
const material = new MeshStandardMaterial({ roughness: 1, sheen: 2 });
class Crate extends Mesh { spin = 1; }
const crate = new Crate(new BoxGeometry(), material);
crate.spin = crate.position.x;
crate.onAfterRender = () => {};
crate.applyQuaternion; crate.localToWorld(new Vector3());
new WebGPURenderer().renderAsync;
material?.clearcoat;
const other = { sheen: 1 };
other.sheen = 2;
new BufferAttribute(new Float32Array(3));`).errors).toEqual([
    "UNSUPPORTED_EXPORT three#MeshStandardMaterial.sheen (2): not in the catalog",
    "UNSUPPORTED_RENDERER_PRIVATE three#Mesh.onAfterRender (6): UNSUPPORTED_RENDERER_PRIVATE",
    "UNSUPPORTED_EXPORT three#Mesh.applyQuaternion (7): quaternion: the type Quaternion",
    "UNSUPPORTED_EXPORT three#WebGPURenderer.renderAsync (8): asynchronous",
    "UNSUPPORTED_EXPORT three#MeshStandardMaterial.clearcoat (9): not in the catalog",
    "UNSUPPORTED_EXPORT three#BufferAttribute.constructor (12): array: the type TypedArray",
  ]);
});

test("what each catalog type becomes", () => {
  const field = (name: string, type: string, mutable = true) => ({ name, type, mutable });
  const entries = [
    { name: "Texture", kind: "class", constructor: [{ name: "data", type: "Float32Array", optional: false }] },
    { name: "Side", kind: "enum", values: [{ name: "BackSide", value: "1" }] },
    { name: "Order", kind: "type", type: '"XYZ" | "ZYX"' },
    {
      name: "Thing", kind: "class", constructor: [{ name: "map", type: "Texture", optional: true }, { name: "order", type: "Order", optional: true }],
      fields: [field("side", "Side | null"), field("order", "Order"), field("kind", 'string | "Thing"'), field("flag", "boolean"), field("map", "Texture | null"), field("list", "number[] | undefined"), field("bad", "Record<string, any>"), field("mixed", "string | number")],
      methods: [
        { name: "find", overloads: [{ parameters: [{ name: "from", type: "ArrayLike<number>", optional: true }], returns: "Thing | undefined" }] },
        { name: "twice", overloads: [{ parameters: [], returns: "void" }, { parameters: [], returns: "this" }] },
      ],
    },
    { name: "Special", kind: "class", extends: "Thing", fields: [field("kind", '"Special"')] },
  ];
  const r = generateModule({ ts, config: {}, catalog: { entries } });
  const module = r.module.replace(/this\.handle, \d+/g, "this.handle, N");
  for (const line of [
    "get side(): number | null { get(this.handle, N); return resultIsNone() ? null : resultNumber(); }",
    "set side(value: number | null) { if (value === null) pushNull(); else pushNumber(value); set(this.handle, N); }",
    'get order(): "XYZ" | "ZYX" { get(this.handle, N); return resultText() as "XYZ" | "ZYX"; }',
    "get kind(): string {", "get flag(): boolean {", "get map(): Texture | null {", "get list(): number[] | undefined {",
    "find(from?: number[]): Thing | undefined {", "return adoptThing(resultObject()) ?? undefined;", "constructor(map?: Texture, order?: \"XYZ\" | \"ZYX\", made?: Handle) {",
    "super(undefined, undefined, made ?? construct(", "export type Side = number;\nexport const BackSide = 1;",
  ]) expect(module).toContain(line);
  expect(r.notBound).toEqual([
    { name: "Thing.bad", reason: "the type Record<string, any>" }, { name: "Thing.mixed", reason: "the type string | number" }, { name: "Thing.twice", reason: "overloaded" },
  ]);
});

test("unions, copies, a constructor that needs arguments, a value with a text, and three.js's own math as the value classes", async () => {
  const root = join(import.meta.dirname, "../.."), at = join(dir, "math");
  mkdirSync(at);
  const support = threeMath(ts, join(root, "node_modules/three"));
  const field = (name: string, type: string) => ({ name, type, mutable: true }), method = (name: string, returns: string, ...parameters: object[]) => ({ name, overloads: [{ parameters, returns }] });
  const entries = [
    { name: "Angle", kind: "type", type: "Euler" },
    { name: "Items", kind: "class", constructor: [{ name: "data", type: "Float32Array | Uint16Array | number[]", optional: false }], methods: [method("clone", "this")] },
    { name: "Shape", kind: "class", fields: [field("rotation", "Euler")], methods: [
      method("setIndex", "this", { name: "index", type: "Items | number[] | null", optional: false }),
      method("mix", "void", { name: "data", type: "Items | Float32Array", optional: false }),
      method("items", "Items"), method("turn", "void", { name: "by", type: "Angle", optional: false }),
    ] },
    { name: "Picked", kind: "class", extends: "Items", constructor: [{ name: "from", type: "Shape", optional: false }] },
    { name: "Model", kind: "class", constructor: [{ name: "shape", type: "Shape", optional: true }], fields: [field("shape", "Shape")] },
    { name: "Many", kind: "class", extends: "Model", constructor: [{ name: "shape", type: "Shape", optional: false }, { name: "count", type: "number", optional: false }] },
    { name: "Plain", kind: "class", extends: "Model" },
  ];
  const r = generateModule({ ts, config: { support: "support.ts", generics: { Model: ["shape"], Many: ["shape"] }, values: { Euler: { components: ["x", "y", "z"], read: null, text: "order" } } }, catalog: { entries }, supportNames: ["Euler"] });
  for (const line of [
    "constructor(data: Float32Array | Uint16Array | number[]);", "constructor(data: undefined, made: Handle);", "return new Items(undefined, handleOf(id));",
    "return this.around(handleOf(answer)) as this;", "override around(made: Handle): EngineObject { return new Picked(undefined, made); }",
    "setIndex(index: Items | number[] | null): this {", "if (index === null) pushNull(); else if (Array.isArray(index)) pushNumbers(index); else pushObject(index);", "export type Angle = Euler;",
    "export class Model<TShape extends Shape = Shape> extends EngineObject {", "get shape(): TShape {", "set shape(value: TShape) {", "constructor(shape?: TShape, made?: Handle) {",
    "export class Many<TShape extends Shape = Shape> extends Model<TShape> {", "constructor(shape: TShape, count: number);", "export class Plain extends Model<Shape> {",
  ]) expect(r.module).toContain(line);
  expect(r.notBound).toEqual([{ name: "Shape.mix", reason: "data: the type Items | Float32Array" }]);

  const files = { "bindings.ts": r.module, "support.ts": support.replace('"scriptw/math3d"', JSON.stringify(join(root, "packages/intrinsics/math3d.ts"))), "use.ts": `import { EngineObject } from "./runtime.js"; import { Many, Model, Shape } from "./bindings.js";
class Ball extends Shape { radius = 1; }
export const take = (model: Model): Shape => model.shape, given = (many: Many<Ball>): Shape => take(many), radius = (model: Model<Ball>): number => model.shape.radius;
export const found = (object: EngineObject): Shape | null => { if (object instanceof Many) { const one: Many<Shape> = object; return one.shape; } return null; };`, "runtime.ts": readFileSync(join(root, "scripts/bindings/runtime.ts"), "utf8").replace('"scriptw/weak"', JSON.stringify(join(root, "packages/intrinsics/weak.ts"))) };
  for (const [name, text] of Object.entries(files)) writeFileSync(join(at, name), text);
  const program = ts.createProgram([join(at, "use.ts")], { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, allowImportingTsExtensions: true, noEmit: true, strict: true, noUncheckedIndexedAccess: true, noImplicitOverride: true, lib: ["lib.es2022.d.ts", "lib.dom.d.ts"], types: [] });
  expect(ts.getPreEmitDiagnostics(program).map((d) => `${d.file?.fileName.split("/").at(-1)} ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`)).toEqual([]);

  const ours = await import(join(at, "support.ts"));
  const results = (M: typeof THREE) => {
    const turn = new M.Quaternion().setFromEuler(new M.Euler(0.3, -1.2, 2, "ZYX")), matrix = new M.Matrix4().compose(new M.Vector3(1, 2, 3), turn, new M.Vector3(2, 2, 0.5));
    return [turn.toArray(), matrix.clone().invert().toArray(), new M.Vector3(4, 5, 6).applyMatrix4(matrix).normalize().toArray(), new M.Color("#4080c0").lerp(new M.Color("hsl(20, 50%, 40%)"), 0.25).getHexString(),
      new M.Euler().setFromRotationMatrix(matrix, "YXZ").order, M.MathUtils.smoothstep(0.3, 0, 1)];
  };
  expect(results(ours)).toEqual(results(THREE));
});
