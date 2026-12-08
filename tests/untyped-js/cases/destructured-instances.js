// Destructuring an instance reads what it has at run time: an Error's cause, a field added later, a method, nothing.
class Box { constructor(n) { this.n = n; } twice() { return 2 * (this?.n ?? 21); } get half() { return this.n / 2; } }
const describe = (error) => { if (error instanceof Error) { const { name, message, cause, code = "none" } = error; return [name, message, cause ? describe(cause) : cause, code].join("|"); } return String(error); };
console.log(describe(new Error("outer", { cause: new TypeError("inner") })), describe(new RangeError("alone")), describe(Object.assign(new Error("coded"), { code: "E1" })));
const box = new Box(8); box.late = "added";
const { n, half, twice, late, missing, other = 5 } = box;
console.log(n, half, typeof twice, twice.call(box), late, missing, other);
for (const { n, cause } of [box, new Box(1)]) console.log(n, cause);
