// The value classes, by hand: their numbers are their own, or an engine object's read in place (`over`).
import { Numbers, Value, ownNumbers } from "./runtime.js";

export class Vector3 extends Value {
  constructor(x = 0, y = 0, z = 0, numbers?: Numbers) {
    super(numbers ?? ownNumbers(3));
    if (numbers === undefined) this.set(x, y, z);
  }
  static over(numbers: Numbers): Vector3 { return new Vector3(undefined, undefined, undefined, numbers); }
  get x(): number { return this.numbers.get(0); }
  set x(value: number) { this.numbers.set(0, value); }
  get y(): number { return this.numbers.get(1); }
  set y(value: number) { this.numbers.set(1, value); }
  get z(): number { return this.numbers.get(2); }
  set z(value: number) { this.numbers.set(2, value); }
  set(x: number, y: number, z: number): this {
    this.numbers.set(0, x);
    this.numbers.set(1, y);
    this.numbers.set(2, z);
    return this;
  }
  copy(from: Vector3): this { return this.set(from.x, from.y, from.z); }
}

/** Three channels from 0 to 1. No colour space: `getHex` answers what `set` was given. */
export class Color extends Value {
  constructor(color: Color | number = 0xffffff, numbers?: Numbers) {
    super(numbers ?? ownNumbers(3));
    if (numbers === undefined) this.set(color);
  }
  static over(numbers: Numbers): Color { return new Color(undefined, numbers); }
  get r(): number { return this.numbers.get(0); }
  get g(): number { return this.numbers.get(1); }
  get b(): number { return this.numbers.get(2); }
  set(color: Color | number): this {
    const hex = typeof color === "number" ? color : color.getHex();
    for (let i = 0; i < 3; i++) this.numbers.set(i, ((hex >> (16 - 8 * i)) & 255) / 255);
    this.numbers.changed();
    return this;
  }
  getHex(): number { return (Math.round(this.r * 255) << 16) + (Math.round(this.g * 255) << 8) + Math.round(this.b * 255); }
}

export class Matrix4 extends Value {
  constructor(numbers?: Numbers) {
    super(numbers ?? ownNumbers(16));
    if (numbers === undefined) for (let i = 0; i < 16; i += 5) this.numbers.set(i, 1);
  }
  static over(numbers: Numbers): Matrix4 { return new Matrix4(numbers); }
  /** A copy. */
  get elements(): number[] {
    const out: number[] = [];
    for (let i = 0; i < 16; i++) out.push(this.numbers.get(i));
    return out;
  }
  makeTranslation(x: number, y: number, z: number): this {
    for (let i = 0; i < 16; i++) this.numbers.set(i, i % 5 === 0 ? 1 : 0);
    this.numbers.set(12, x);
    this.numbers.set(13, y);
    this.numbers.set(14, z);
    return this;
  }
}
