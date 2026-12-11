// @ts-nocheck
// A subclass with an accessor pair for x on its prototype: Vec's constructor writes through it, so its instances have no
// own x; and a field deleted from an instance. (Unchecked: the checker calls both errors.)
import { Vec } from "./checked-jsdoc-class-params-helper.js";

export class Mirror extends Vec {
  get x() {
    return -this._x;
  }

  set x(v) {
    this._x = v;
  }
}

/** A Mirror instance. */
export function makeMirror(x, y) {
  return new Mirror(x, y);
}

/** Deletes the instance's own x. */
export function deleteX(v) {
  delete v.x;
}
