// `typeof f() === "object"` over a union with several object arms: the operand is evaluated once.
interface Markdown { value: string }
let calls = 0;
function next(n: number): string | Markdown | number[] | undefined {
  calls++;
  return n === 0 ? "text" : n === 1 ? { value: "m" } : n === 2 ? [n] : undefined;
}
class Row {
  reads = 0;
  readonly #n: number;
  constructor(n: number) { this.#n = n; }
  get documentation(): string | Markdown | number[] | undefined { this.reads++; return next(this.#n); }
}
const answers: string[] = [];
for (let i = 0; i < 4; i++) {
  const row = new Row(i);
  answers.push(`${typeof next(i) === "object"} ${typeof next(i) !== "object"} ${typeof row.documentation === "object"} ${"object" === typeof row.documentation ? "o" : "-"} ${row.reads}`);
}
console.log(answers.join(", "), calls);
export {};
