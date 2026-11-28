// Classes that mark their instances through `this.prototype` in a static block.
export class Vec {
  static {
    this.prototype.isVec = true;
    this.created = 0;
  }
  constructor(x) { this.x = x; Vec.created++; }
  add(other) { return new Vec(this.x + other.x); }
}
export class Vec3 extends Vec {
  static { this.prototype.isVec3 = true; }
  constructor(x, z) { super(x); this.z = z; }
}
export function created() { return Vec.created; }
/** @param {any} value */
export function kind(value) { return value.isVec3 === true ? "vec3" : value.isVec === true ? "vec" : "other"; }
/** @param {Vec} value */
export function flags(value) { return `${value.isVec} ${value.isVec3} ${Object.hasOwn(value, "isVec")} ${Object.keys(value).join(",")}`; }
export function prototypeFlag() { return `${Vec.prototype.isVec} ${Vec3.prototype.isVec3} ${Vec.prototype.isVec3}`; }
