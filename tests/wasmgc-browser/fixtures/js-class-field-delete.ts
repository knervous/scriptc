// @known-defect(engine): engine dyn refuses `delete` on an `any` receiver in TypeScript (SC1090: it has no delete of a compiled instance's field); seen before this change
// A compiled class instance's fields deleted from untyped code (number, string and object fields, by name and by
// computed key) and through `any` in TypeScript: reads answer undefined, `in` and hasOwnProperty false, Object.keys and
// JSON leave them out, and a later write adds the field back last. An instance nothing deleted from keeps every field,
// in declaration order (frontend/lowering/class-dynamic-dispatch.ts: such a class tracks its fields' presence, which
// its bag gets when it is made).
import { strip, look, restore, fill, trim, Plain } from "./js-class-field-delete-helper.js";
class Box {
  count: number; title: string; shape: { w: number }; kept: boolean; note?: string;
  constructor() { this.count = 3; this.title = "three"; this.shape = { w: 3 }; this.kept = true; this.note = "n"; }
}
const box = new Box(), untouched = new Box();
console.log(look(box));
strip(box);
console.log(look(box));
console.log("count" in box, "title" in box, Object.prototype.hasOwnProperty.call(box, "shape"), Object.keys(box).join(","));
console.log(box.count, box.title, typeof box.count, typeof box.title, box.count === undefined, box.title === undefined,
  String(box.count + 1), `${box.title}`);
console.log(look(untouched), "count" in untouched, untouched.count);
restore(box);
box.count = 30;
console.log(look(box), box.title, box.count);
const loose: any = box;
delete loose.note;
console.log(box.note, "note" in box, Object.keys(box).join(","));
class Crate extends Box { lid = 1; }
class Tag { label = "t"; }
const crate = new Crate();
strip(crate);
const either: Crate | Tag = Math.random() < 2 ? crate : new Tag();
console.log(look(crate), "count" in either, "lid" in crate, Object.keys(crate).join(","));
// Fields declared without a value and first written from untyped code: present from construction, in declaration order.
class Slab { width!: number; depth!: number; tag = "slab"; }
const slab = new Slab();
fill(slab);
console.log(Object.keys(slab).join(","), JSON.stringify(slab), "width" in slab);
trim(slab);
console.log(Object.keys(slab).join(","), JSON.stringify(slab), "width" in slab, "depth" in slab);
const plain = new Plain();
strip(plain);
console.log(look(plain));
restore(plain);
console.log(look(plain));
