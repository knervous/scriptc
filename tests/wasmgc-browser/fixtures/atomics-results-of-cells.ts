// What Atomics calls on arrays a class holds answer, through methods the compiler gives an int32 result: the edges of the signed
// and the unsigned range, and arithmetic past them. (Such an array may be a copy of a page's, so each write also goes on to the
// page's array, between the operation and its result: ir/page-array-writes-wasmgc.ts.)
class Cell { readonly cells: Int32Array; readonly at: number; constructor(cells: Int32Array, at: number) { this.cells = cells; this.at = at; } add(v: number): number { return Atomics.add(this.cells, this.at, v); } }
class Words {
  readonly cells: Uint32Array; constructor(cells: Uint32Array) { this.cells = cells; }
  swap(i: number, v: number): number { return Atomics.exchange(this.cells, i, v); }
  sub(i: number, v: number): number { return Atomics.sub(this.cells, i, v); }
}
class Counter { readonly cell: Cell; readonly total: number; constructor(cells: Int32Array, total: number) { this.cell = new Cell(cells, 1); this.total = total; } claim(): number { const job = this.cell.add(1); return job < this.total ? job : -1; } }
const cells = new Int32Array([2147483647, 0]), c = new Cell(cells, 0), w = new Words(new Uint32Array([4294967295, 7])), counter = new Counter(cells, 5);
console.log(c.add(1), c.add(1), c.add(-1), (c.add(0) | 0) + 0.5, c.add(0) * 4);
console.log(w.swap(0, 3), w.swap(0, 4294967290), w.sub(0, 1) + 1, w.sub(1, 8), w.swap(1, 0), w.swap(0, 1) / 2, w.sub(0, 2) | 0, w.swap(0, 0) | 0);
let done = ""; for (let job = counter.claim(); job >= 0; job = counter.claim()) done += `${job} `;
console.log(done.trim(), cells[1], cells.join(" "));
