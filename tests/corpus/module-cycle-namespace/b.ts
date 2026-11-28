import * as a from "./a.ts";
export function peek(): string {
  try { return String(a.total) + a.Item.made; } catch (e) { return (e as Error).message; }
}
console.log("b body", peek());
try { console.log(a.Item.made); } catch (e) { console.log((e as Error).message); }
