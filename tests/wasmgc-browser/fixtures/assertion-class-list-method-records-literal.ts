// @native-only: the engine lane refuses a method view that holds both a class and a record when another view reads it ("wasmgc backend does not support dynCheck to func"), with or without an assertion
// assertion-class-list-method-records.ts where the program also builds a view of its own as a literal: the view is then
// the class or that record. The asserted list's elements are still the dials themselves (the list is a new one that
// holds them), so calls through the view reach their meters, and the literal's own calls run its closures.
interface Pushable {
  push(n: number): void;
}

interface Gauge {
  readonly level: Pushable;
  readonly limit: Pushable;
}

class Meter {
  total = 0;
  count = 0;
  push(n: number): void {
    this.total += n;
    this.count++;
  }
}

class Dial {
  readonly level = new Meter();
  readonly limit = new Meter();
  readonly id: string;
  constructor(id: string) {
    this.id = id;
  }
}

class FineDial extends Dial {
  readonly step: number;
  constructor(id: string, step: number) {
    super(id);
    this.step = step;
  }
}

const notes: string[] = [];
const loose: Gauge = {
  level: { push: (n: number) => { notes.push(`level ${n}`); } },
  limit: { push: (n: number) => { notes.push(`limit ${n}`); } },
};

function drive(dials: readonly (Dial | undefined)[] | undefined, n: number): number {
  const gauges = (dials as readonly (Gauge | undefined)[] | undefined) ?? [];
  let driven = 0;
  for (const gauge of [...gauges, loose]) {
    if (!gauge) continue;
    gauge.level.push(n);
    gauge.limit.push(n * 10);
    driven++;
  }
  return driven;
}

const a = new Dial("a");
const b = new FineDial("b", 0.5);
console.log(drive(undefined, 1), drive([a, undefined, b], 2), drive([b], 3));
console.log(a.id, a.level.total, a.level.count, a.limit.total, b.id, b.step, b.level.total, b.level.count, b.limit.total);
console.log(notes.join("; "));

const rows: (Dial | undefined)[][] = [[a], [undefined, b], []];
const grid = rows as (Gauge | undefined)[][];
grid[1]![1]!.level.push(7);
grid[0]![0]?.limit.push(4);
console.log(grid.length, grid[2]!.length, a.limit.total, a.limit.count, b.level.total, b.level.count);
