// A JavaScript class whose accessor writes its instance fields (field-present-bookkeeping.ts, class-field-delete-redefine.ts).
export class Observed {
  constructor(x) {
    this._x = x;
    this.version = 0;
  }
  get x() {
    return this._x;
  }
  set x(value) {
    if (value === this._x) return;
    this._x = value;
    this.version++;
    this.changed = true;
  }
}
export function observed(x) {
  return new Observed(x);
}
