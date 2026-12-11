// `list[i]!` past the end, at a hole or at a wrong index reads undefined, as in JavaScript.
const numbers: number[] = [4, 5, 6], words: string[] = ["a", "b"], flags: boolean[] = [true], maybe: (number | undefined)[] = [1, undefined];
const sum = (list: number[], n: number): number => { let s = 0; for (let i = 0; i < n; i++) s += list[i]!; return s; };
console.log(sum(numbers, 3), sum(numbers, 4), numbers[3]! === undefined, numbers[3]! ?? 7, numbers[-1]! ?? 8, numbers[0.5]! ?? 9, numbers[NaN]! ?? 10);
console.log(numbers[1]!, numbers[7]!, typeof numbers[7]!, JSON.stringify({ v: numbers[7]!, w: numbers[2]! }), maybe[1]!, maybe[5]!, flags[0]!);
const holes: number[] = new Array(3);
holes[1] = 2;
console.log(holes[0]! ?? "hole", holes[1]!, (holes[0]! | 0) + 1, holes[2]! > 0);
let at = 0;
while (numbers[at]! > 4 || numbers[at]! === 4) at++;
console.log(at, words[1]!.length, words[at - 2]!);

interface Cell { n: number; next: Cell[] }
const leaf: Cell = { n: 1, next: [] }, root: Cell = { n: 2, next: [leaf, { n: 3, next: [leaf] }] };
const walk = (c: Cell): number => { let s = c.n; for (let i = 0; i < c.next.length; i++) s += walk(c.next[i]!); return s; };
console.log(walk(root), root.next[1]!.next[0]!.n, root.next[1]!.next[0]! === leaf);
try { console.log(root.next[5]!.n); } catch (e) { console.log(e instanceof TypeError); }
// The element outlives the list it was read from.
const take = (): Cell => [{ n: 8, next: [] as Cell[] }, { n: 9, next: [leaf] }][1]!;
const kept = take(), gone = root.next.splice(0)[1]!;
console.log(kept.n, kept.next[0]!.n, gone.n, root.next.length);
const grid = [[1, 2], [3, 4]];
const cell = (x: number, y: number): number => grid[y]![x]!;
console.log(cell(1, 1), cell(2, 1), cell(0, 1) + cell(1, 0));
