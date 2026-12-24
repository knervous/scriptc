// @ts-nocheck
// Untyped member reads (`read(v)`) of names some receivers have and others do not: a class field, a property added to one
// instance, one on a prototype object, one a constructor defines, and a name nothing ever has; on class instances, plain
// objects, class values and primitives.
class Node3 {
  constructor(name) {
    this.name = name;
    this.visible = true;
    Object.defineProperty(this, "id", { value: name.length, enumerable: true });
  }
}
class Mesh3 extends Node3 {
  constructor(name) { super(name); this.isMesh3 = true; this.material = "basic"; }
}
class Light3 extends Node3 {
  constructor(name) { super(name); this.isLight3 = true; }
}
class Late {
  constructor() { this.kind = "late"; }
  static material = "static";
}
const of = (list, read) => list.map((v) => String(read(v))).join(" ");
export function run(log) {
  const mesh = new Mesh3("mesh"), light = new Light3("light"), late = new Late();
  const all = [mesh, light, late, { name: "plain", isMesh3: false }, Object.create({ material: "inherited" }), "text", 5];
  const report = (label) => {
    log(`${label}: ${of(all, (v) => v.isMesh3)} | ${of(all, (v) => v.isLight3)} | ${of(all, (v) => v.material)}`);
    log(`${label}: ${of(all, (v) => v.id)} | ${of(all, (v) => v.name)} | ${of(all, (v) => v.isSkinned)}`);
  };
  for (let i = 0; i < 3; i++) report(`round ${i}`);
  log(`class value ${of([Late, Mesh3], (v) => v.material)} ${of([Late, Mesh3], (v) => v.name)}`);
  // The absent names appear: on one instance, on a plain object, and on a prototype object.
  light.isMesh3 = "own";
  report("own");
  const other = { isSkinned: "elsewhere" };
  report(`object ${other.isSkinned}`);
  Object.getPrototypeOf(late).isSkinned = "prototype";
  report("prototype");
  late.material = undefined;
  report("undefined");
  delete light.isMesh3;
  delete mesh.material;
  report("deleted");
}
