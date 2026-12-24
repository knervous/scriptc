// A class's number field that every write gives an int32 is read as an integer; one that a single write gives anything else is not:
// a fraction from a derived class, a constructor argument through a class value, a step past 2^31, untyped code, -0.
class View {
  buffer: Uint32Array; at: number;
  constructor(buffer: Uint32Array, at: number) { this.buffer = buffer; this.at = at; }
  get word(): number { return this.buffer[(this.at + 4) >> 2]!; }
  set word(value: number) { this.buffer[(this.at + 4) >> 2] = value; }
}
class Wide extends View { extra = 1; constructor(buffer: Uint32Array) { super(buffer, 8); } }
function align(n: number): number { return (n + 3) & ~3; }
class Writer {
  length = 0;
  readonly words = new Uint32Array(16);
  record(size: number): number { const at = align(this.length); if (at >= this.words.byteLength) return 0; this.length = at + size; return at; }
  make<T extends View>(Kind: new (buffer: Uint32Array, at: number) => T, size: number): T { return new Kind(this.words, this.record(size)); }
}
const writer = new Writer(), first = writer.make(View, 6), second = writer.make(View, 8), wide = new Wide(writer.words);
first.word = 1; second.word = 2.9; second.at = writer.record(4); second.word = -1; wide.word = 2 ** 33 + 3;
console.log(first.at, second.at, wide.at, wide.extra, writer.length, writer.words.slice(0, 8).join());

// A class value may build a derived class: its argument goes to that class's own constructor.
class Shape { size: number; constructor(size: number) { this.size = size; } area(): number { return (this.size | 0) * 2 + this.size; } }
class Half extends Shape { constructor(size: number) { super(size / 2); } }
const kinds: (typeof Shape)[] = [Shape, Half];
console.log(kinds.map((Kind) => new Kind(5).area()).join());
class Exact { size: number; constructor(size: number) { this.size = size; } twice(): number { return this.size + this.size; } }
console.log(new Exact(2 ** 31 - 1).twice(), new Exact(-(2 ** 31)).twice(), Object.is(new Exact(0).size, 0));

// Counters may pass 2^31, and a product, a quotient or a parsed number is no int32.
class Counter { n = 2 ** 31 - 2; m = 2 ** 31 - 2; step(): string { this.n++; this.m += 1; return this.n + ":" + this.m; } }
const counter = new Counter();
console.log(counter.step(), counter.step(), counter.step());
class Sizes { a = 1; b = 1; c = 1; d = 1; set(n: number, text: string): void { this.a = n * 65536 * 65536; this.b = n / 2; this.c = Number(text); this.d = -n; } show(): string { return [this.a, this.b, this.c, Object.is(this.d, -0) ? "-0" : this.d].join(); } }
const sizes = new Sizes(); console.log(sizes.show()); sizes.set(3, "4.5"); console.log(sizes.show()); sizes.set(0, "x"); console.log(sizes.show());

// Untyped code that holds an instance writes what it likes.
class Open { count = 3; double(): number { return (this.count | 0) + this.count; } }
const open = new Open(), anyOpen: any = open;
anyOpen.count = 1.5; console.log(open.count, open.double()); anyOpen["count"] = 2 ** 40; console.log(open.count, open.double());

// Written in an async function, from another field, a length, a conditional.
class Mark { index = -1; last = 0; async move(xs: number[]): Promise<void> { this.last = this.index; await null; this.index = xs.length > 2 ? xs.length : -7; } }
const mark = new Mark(), at = [10, 11, 12, 13, 14];
void mark.move([1, 2, 3]).then(async () => { console.log(mark.index, mark.last, at[mark.index], at[mark.last] ?? "none"); await mark.move([]); console.log(mark.index, mark.last, at[mark.index] ?? "none"); });
