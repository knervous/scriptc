// A constructor that returns what a documented method answers: the instance itself.
export class Tint {
  constructor(r, g, b) {
    this.r = 1;
    this.g = 1;
    this.b = 1;
    return this.set(r, g, b);
  }
  /**
   * @param {number|Tint} r
   * @param {number} [g]
   * @param {number} [b]
   * @returns {Tint} this tint
   */
  set(r, g, b) {
    if (g === undefined && b === undefined) {
      if (typeof r === "number") this.r = this.g = this.b = r;
      else if (r !== undefined) { this.r = r.r; this.g = r.g; this.b = r.b; }
    } else {
      this.r = r; this.g = g; this.b = b;
    }
    return this;
  }
}
export class Warm extends Tint {
  constructor(r) {
    super(r, r / 2, 0);
    this.warm = true;
  }
}
export function tints() {
  const grey = new Tint(0.5);
  const rgb = new Tint(0.1, 0.2, 0.3);
  const copy = new Tint(rgb);
  const white = new Tint();
  return `${grey.r} ${grey.b} ${rgb.g} ${copy.b} ${white.g} ${grey === copy} ${Object.keys(grey).join(",")}`;
}
export function warm() {
  const w = new Warm(0.8);
  return `${w.r} ${w.g} ${w.b} ${w.warm} ${Object.keys(w).join(",")}`;
}
