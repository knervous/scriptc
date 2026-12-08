// Array methods whose callback takes its arguments as one untyped list.
// @native-any-only: untyped rest parameters in TypeScript
interface Stamp { id: string; n: number }
const stamps: Stamp[] = [{ id: "a", n: 1 }, { id: "b", n: 2 }, { id: "c", n: 3 }];
const odd = (...args: any[]): any => args[0].n % 2;
console.log(stamps.filter(odd).map((s) => s.id).join());
console.log(stamps.filter((...args: any[]): any => args.length === 3 && args[1] > 0).map((s) => s.id).join());
console.log(stamps.some((...args: any[]): any => args[0].id === "b"), stamps.every((...args: any[]): any => args[0].n));
console.log(stamps.find((...args: any[]): any => args[0].n > 1)?.id, stamps.findIndex((...args: any[]): any => args[0].n > 2));
console.log(stamps.findLast((...args: any[]): any => args[0].n < 3)?.id, stamps.findLastIndex((...args: any[]): any => args[0].n < 2));
console.log(stamps.map((...args: any[]): any => args[0].id + args[1]).join(), stamps.flatMap((...args: any[]): any => [args[0].n, args[2].length]).join());
stamps.forEach((...args: any[]): any => { if (args[1] === 2) console.log("last", args[0].id); });
console.log(stamps.reduce((...args: any[]): any => args[0] + args[1].n, 10));
const refuse = (...args: any[]): any => { throw new TypeError(`not here ${args.length}`); };
try { stamps.filter(refuse); } catch (e) { console.log((e as Error).message); }
export {};
