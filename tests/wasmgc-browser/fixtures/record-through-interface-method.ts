// The same for a method that takes one record, of a class and of a literal.
interface Input { id: string; slot?: number }
type Wide = { id: string; slot?: number; extra?: string };
interface Port { put(input: Input): void }
class Impl implements Port { last: Wide | null = null; put(input: Wide): void { input.slot = 7; this.last = input; } }
const literal = (): Port => { let n = 0; const put = (input: Wide): void => { input.slot = ++n; }; return { put }; };
const a: Input = { id: "a" }, b: Input = { id: "b" };
const port: Port = new Impl(); port.put(a);
const other = literal(); other.put(b);
const made: Wide = { id: "w", extra: "e" };
console.log(a.slot, b.slot, made.extra);
export {};
