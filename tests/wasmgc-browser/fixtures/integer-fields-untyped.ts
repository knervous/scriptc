// @native-any-only: a class handed to untyped code, which constructs it
// A constructor untyped code may call gets what it likes, so its fields are no integer fields (integer-fields.ts).
class Made { count: number; constructor(count: number) { this.count = count; } bits(): number { return this.count | 0; } }
class Kept { count: number; constructor(count: number) { this.count = count; } bits(): number { return this.count | 0; } }
const AnyMade: any = Made, half = new AnyMade(0.5) as Made, wide = new AnyMade(2 ** 40 + 3) as Made;
console.log(half.count, half.bits(), wide.count, wide.bits(), new Made(7).count, new Kept(8).bits());
const registry: Record<string, any> = { Made }; console.log((new registry["Made"](1.25) as Made).count);
