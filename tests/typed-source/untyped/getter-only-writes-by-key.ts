// Writes through an untyped reference to accessors that have no setter, by a computed key: the TypeError's message, as
// JavaScript words it. The compiler builds that message from shared parts when it throws (backend/llvm/composed-messages.ts),
// in a build for size as the tail after the key, otherwise whole: the text must stay the same byte for byte.
class Gauge {
  level = 3;
  get label(): string { return "g" + this.level; }
  get double(): number { return this.level * 2; }
}
class Dial extends Gauge {
  get turned(): boolean { return this.level > 2; }
}
// Each instance with the accessors its own class declares (an inherited one names its declaring class in JavaScript).
const cases: [any, string[]][] = [[new Gauge(), ["label", "double", "level"]], [new Dial(), ["turned", "level"]]];
for (const [o, keys] of cases) {
  for (const key of keys) {
    try {
      o[key] = 9;
      console.log(key, "written", o[key]);
    } catch (e) {
      console.log(key, (e as Error).name, (e as Error).message);
    }
  }
}
