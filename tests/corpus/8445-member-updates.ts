// Updates in place (`op=`, `++`) of static fields and of entries in records with an index signature.
class Counter {
  static made = 0;
  static label = "c";
  static next(): number { return (Counter.made += 2); }
  static bump(): number { return Counter.made++ + --Counter.made; }
}
Counter.made += 3; Counter.made *= 2; Counter.made -= 1; Counter.made |= 8;
Counter.label += "-" + Counter.made;
console.log(Counter.made, Counter.label, Counter.next(), Counter.bump());

const counts: Record<string, number> = { the: 1 };
const word = (s: string): string => s.toLowerCase();
for (const w of "The cat and the dog".split(" ")) {
  if (!(word(w) in counts)) counts[word(w)] = 0;
  counts[word(w)]! += 1;
}
counts["the"]!++; --counts["cat"]!;
console.log(JSON.stringify(counts), (counts["dog"]! *= 5), counts["dog"]!--, counts["dog"]);
// A key the record lacks reads undefined: NaN in arithmetic, and the entry is made.
counts["bird"]! += 1;
console.log(counts["bird"], "bird" in counts);

const text: Record<string, string> = { a: "x" };
text["a"]! += "y"; text[word("B")]! += "z";
console.log(text["a"], text["b"]);

const byId: Record<number, number> = { 7: 1 };
const id = 3 + 4;
byId[id]! += 10; byId[id]!++;
console.log(byId[7], Object.keys(byId).join());

// A declared field beside the signature.
const sized: { size: number; [name: string]: number } = { size: 1 };
sized.size += 1; sized["size"]! += 1; sized[word("SIZE")]! += 1; sized["other"] = 4; sized["other"]! /= 8;
console.log(sized.size, sized["other"]);

// The receiver and the key run once, before the right side, which may write the same entry.
let calls = "";
const at = (): Record<string, number> => { calls += "r"; return counts; };
const key = (): string => { calls += "k"; return "the"; };
const add = (): number => { calls += "v"; counts["the"] = 100; return 5; };
counts["the"] = 1;
at()[key()]! += add();
console.log(counts["the"], calls);

// Static fields without an initializer hold undefined until they are assigned, whatever their declared type says.
class Registry {
  private static one?: Registry;
  static names: string[];
  static count: number;
  static open: boolean;
  static label: string | null;
  static limit: number;
  static { this.limit = 9; }
  static get(): Registry {
    if (!Registry.one) Registry.one = new Registry();
    return Registry.one;
  }
  static add(name: string): void {
    (Registry.names ??= []).push(name);
    Registry.count = (Registry.count ?? 0) + 1;
  }
  hits = 0;
}
class Sub extends Registry {}
console.log(Registry.names, Registry.count === undefined, typeof Registry.open, Registry.open ? "open" : "shut", Registry.label, Sub.limit);
try { console.log(Registry.names.length); } catch (e) { console.log(e instanceof TypeError); }
Registry.add("a"); Registry.add("b");
Registry.get().hits += 1; Registry.get().hits++;
Registry.open = true; Registry.label = null;
console.log(Registry.names.join(), Sub.count + 1, Registry.get().hits, Registry.get() === Registry.get(), Registry.open, Registry.label);

// A top-level write to a static field that only a plain read sees.
class Level { static n = 1; static tag: string | undefined; }
Level.n = 5; Level.tag = "x"; Level.tag += "y";
console.log(Level.n, Level.tag);
