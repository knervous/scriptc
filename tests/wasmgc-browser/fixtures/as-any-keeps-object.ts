// @native-only: the engine lane cannot check an untyped value as a function type
// `value as any` is the same object: a write through it reaches the typed value, and its methods run on it.
const row = { count: 1, name: "a" };
(row as any).count = 2;
const bound = row as any;
bound.name = "b";
console.log(row.count, row.name);
function poke(target: any): void { target.count += 1; }
poke(row as any);
console.log(row.count, bound.count);
const list = [1, 2];
(list as any).push(3);
console.log(list.length, list[2]);
const rec = { go(): number { return 7; }, deep: { k: 1 } };
(rec as any).deep.k = 2;
console.log((rec as any).go(), rec.deep.k);
const back = (rec as any) as { deep: { k: number } };
back.deep.k = 3;
console.log(rec.deep.k);
export {};
