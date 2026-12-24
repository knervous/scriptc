// @native-only: engine dyn has no typed call of a page function that answers an interface
// A loop that writes a page's typed array and reads a missing object on the way: the elements written before the error
// are in the page's array when it is caught, and the ones after it as they were.
import type { Source } from "./page-array-writes-lib/entry.ts";
interface Point { x: number; y: number }
declare function auditArraySource(): Source;
const s = auditArraySource(), points: Point[] = [{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }];
let none: Point | undefined; if (s.length > 100) none = points[0];
const see = (label: string, f: () => void): void => { let how = "done"; try { f(); } catch (e) { how = `${(e as Error).name}: ${(e as Error).message}`; } console.log(label, how, s.seen()); s.reset(); };
const b = s.bytes, floats = s.data(0);
const at = (i: number): number => points[i]!.x;

see("an element past the end", () => { for (let i = 0; i < 6; i++) b[i] = points[i]!.y; });
see("every second one", () => { for (let i = 0; i < 6; i += 2) b[i] = points[i]!.y; });
see("a function's read", () => { for (let i = 0; i < 6; i++) b[5 - i] = at(i); });
see("a missing object, before any write", () => { for (let i = 0; i < 4; i++) floats[i] = none!.x + i; });
see("a missing object, on the way", () => { for (let i = 0; i < 4; i++) floats[i] = i < 2 ? i : none!.x; });
see("two elements a step", () => { for (let i = 0; i < 3; i++) { b[i * 2] = i + 1; b[i * 2 + 1] = i === 2 ? none!.y : i + 10; } });
see("nested loops", () => { for (let y = 0; y < 2; y++) for (let x = 0; x < 3; x++) b[y * 3 + x] = points[y * 2 + x]!.x; });
see("two arrays", () => { for (let i = 0; i < 4; i++) { floats[i] = i; b[i] = points[i]!.x; } });
see("a run", () => { b[1] = 1; b[2] = 2; b[3] = none!.x; });
see("caught in the loop", () => { for (let i = 0; i < 6; i++) { try { b[i] = points[i]!.y; } catch { b[i] = 99; } } });
