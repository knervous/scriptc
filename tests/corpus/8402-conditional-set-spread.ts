// An array literal spreads a conditional whose arms are Sets, Maps or arrays.
const names = ["a1", "b2", "a3", "a1"];
const of = (piece: string | null) => new Set(names.flatMap((name) => piece === null || name[0] === piece ? [Number(name[1])] : []));
const tiers = (piece: string): string => { const some = of(piece); return [...(some.size ? some : of(null))].sort((a, b) => b - a).join(); };
console.log(tiers("a"), tiers("b"), tiers("c"));
const list = (flag: boolean): number[] => [...(flag ? new Set([3, 1]) : [2, 2])];
console.log(list(true).join(), list(false).join());
const counts = new Map([["a", 1], ["b", 2]]);
const rows = (flag: boolean): string => [...(flag ? counts : [["none", 0] as [string, number]])].map(([k, n]) => `${k}${n}`).join();
console.log(rows(true), rows(false));
const mixed = (flag: boolean): (string | number)[] => [0, ...(flag ? new Set(["x"]) : [1, 2]), "end"];
console.log(mixed(true).join(), mixed(false).join());
