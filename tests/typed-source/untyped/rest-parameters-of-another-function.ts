// a rest parameter typed as another function's parameters, and the function called through call()
interface Coord { top: number; left: number }
interface Widget { name: string; afterRender?(position: number | null, coordinate: Coord | null): void }
function safeInvoke<T extends (...args: any[]) => any>(fn: T, thisArg: ThisParameterType<T>, ...args: Parameters<T>): ReturnType<T> | null {
  try { return fn.call(thisArg, ...args); } catch (e) { console.log("caught", (e as Error).message); return null; }
}
class W implements Widget { name = "w"; seen: string[] = []; afterRender(p: number | null, c: Coord | null): void { this.seen.push(`${p} ${c ? c.top : "none"}`); } }
const w = new W(), all: Widget[] = [w, { name: "plain" }];
for (const x of all) if (typeof x.afterRender === "function") { safeInvoke(x.afterRender, x, null, null); safeInvoke(x.afterRender, x, 2, { top: 4, left: 5 }); }
console.log(w.seen.join());
console.log(safeInvoke((a: number, b: string) => a + b, undefined, 1, "x"), safeInvoke(() => { throw new Error("no"); }, undefined));
export {};
