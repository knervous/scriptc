// Imported only as a type by type-only-class-import.ts: never evaluated.
console.log("box module evaluated");
const BIAS = Math.round(2.4);
export class Box {
  constructor(public v: number) {}
  twice(): number { return Box.scaled(this.v); }
  // A static that reads its module's own binding: nothing can call it here.
  static scaled(v: number): number { return v * BIAS; }
  static async later(v: number, by = BIAS): Promise<number> { return v * by; }
}
