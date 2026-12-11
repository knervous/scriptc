// Every list[i]! here has a whole index, mostly a constant: the element is read in place, and one past the end is undefined.
function area(t: number[]): number {
  return Math.abs((t[0]! - t[4]!) * (t[3]! - t[1]!) - (t[0]! - t[2]!) * (t[5]! - t[1]!)) / 2;
}
console.log(area([0, 0, 4, 0, 0, 3]), area([1, 1, 2, 2]), area([]));
const short: number[] = [7];
const past = short[2]!, before = short[-1]!;
console.log(short[0]!, past === undefined, before === undefined, short[1]! + 1, short[1]! ?? 5, typeof short[3]!);
const holes: number[] = [1, 2, 3, 4];
holes[6] = 7;
console.log(holes[5]! === undefined, holes[0]! + holes[6]!, holes.length);
holes.length = 1;
console.log(holes[2]! === undefined, holes[0]!);

const names: string[] = ["a", "b"], flags: boolean[] = [true, false];
const rows: { at: number[]; next: { id: string } | undefined }[] = [{ at: [1, 2], next: { id: "x" } }, { at: [3], next: undefined }];
let text = "";
for (let i = 0; i < names.length; i++) text += names[i]! + (flags[i]! ? "+" : "-") + rows[i]!.at[0]! + (rows[i]!.next?.id ?? "none") + " ";
console.log(text, rows[1]!.at[1]! === undefined, names[names.length - 1]!);
rows[0]!.at[0] = 9;
const kept = rows[0]!;
rows.length = 0;
console.log(kept.at[0]!, kept.next!.id);
try { console.log(rows[0]!.at.length); } catch (e) { console.log(e instanceof TypeError); }
