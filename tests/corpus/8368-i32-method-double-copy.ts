// A class method over typed-array storage has two compiled bodies in the WasmGC backend: one for calls whose numbers
// are proven integers, one for doubles. What the second passes on or returns stays a double.
const store = new Float64Array(8);
function put(i: number, value: number): void { store[i] = value; }
function at(i: number): number { return i === 0.5 ? -1 : store[i] ?? -2; }

class Cells {
  private readonly own = new Float64Array(4);
  private readonly shared: boolean;
  constructor(shared: boolean) { this.shared = shared; }
  set(i: number, value: number): void { if (this.shared) put(i, value); else this.own[i] = value; }
  get(i: number): number { return this.shared ? at(i) : this.own[i] ?? -2; }
  keep(i: number, value: number): number { this.own[i] = 1; return value; }
}

const cells = new Cells(Number("1") === 1), own = new Cells(Number("1") === 2);
const show = (value: number): string => Object.is(value, -0) ? "-0" : String(value);
const line = (c: Cells, value: number): string => {
  c.set(Number("0"), value);
  put(1, c.keep(Number("2"), value));
  return `${show(c.get(0))} ${show(store[1]!)}`;
};
for (const text of ["2.5", "1e12", "NaN", "-0", "-7"]) console.log(text, line(cells, Number(text)), line(own, Number(text)));

// Proven integers still take the integer body.
for (let i = 0; i < 4; i++) { cells.set(i, i * 3); put(i + 4, cells.keep(i, i)); }
console.log([...store].join(" "));
console.log(cells.get(Number("0.5")), own.get(Number("0.5")), cells.get(3));
