// Lists of class instances asserted to lists of a structural view whose members are objects with methods
// (`(dials as readonly (Gauge | undefined)[] | undefined) ?? []`): the assertion keeps the instances, so the view's
// elements are the dials themselves and calls through the view reach their meters. A subclass instance rides in the
// list, and a list of lists is asserted whole. The checked re-tag threw on such a list ("not representable in the
// target union"): a class instance has no record form of a view whose members are methods.
// (assertion-class-list-method-records-literal.ts: the same where the program builds a view of its own as a literal.)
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

function drive(dials: readonly (Dial | undefined)[] | undefined, n: number): number {
  const gauges = (dials as readonly (Gauge | undefined)[] | undefined) ?? [];
  let driven = 0;
  for (const gauge of gauges) {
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

const rows: (Dial | undefined)[][] = [[a], [undefined, b], []];
const grid = rows as (Gauge | undefined)[][];
grid[1]![1]!.level.push(7);
grid[0]![0]?.limit.push(4);
console.log(grid.length, grid[2]!.length, a.limit.total, a.limit.count, b.level.total, b.level.count);
