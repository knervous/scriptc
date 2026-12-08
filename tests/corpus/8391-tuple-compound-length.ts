// A tuple's element takes compound assignments, and its length is its declared length.
type Vec = [number, number, number];
interface Stamp { rotation: Vec; tag: [string, number] }
const stamps: Stamp[] = [{ rotation: [0, 10, 20], tag: ["a", 1] }, { rotation: [1, 2, 3], tag: ["b", 2] }];
let asked = 0;
const pick = (i: number): Stamp => { asked++; return stamps[i]!; };
for (const stamp of stamps) { stamp.rotation[0] += 90; stamp.rotation[2] -= 1; stamp.tag[0] += "!"; stamp.tag[1] *= 3; }
console.log(pick(0).rotation[1] /= 4, pick(1).rotation[0] % 7, asked);
stamps[1]!.rotation[1] **= 3;
stamps[1]!.rotation[1]++;
const grow = (): number => { stamps[0]!.rotation[0] = 1000; return 1; };
stamps[0]!.rotation[0] += grow();
console.log(JSON.stringify(stamps));
const fixed: readonly [number, number, number] = [4, 5, 6];
const either = (v: number | Vec): number => (typeof v === "number" ? 1 : v.length);
const check = (v: readonly [number, number, number]): string => (v.length !== 3 || v.some((n) => !Number.isFinite(n)) ? "bad" : `ok ${v.length}`);
console.log(fixed.length, either([1, 2, 3]), either(7), check(fixed));
