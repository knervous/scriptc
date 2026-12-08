// An element a callback gets, as an arm of the conditional or logical expression a member is read from.
const clip = (n: number[]): string => n.map((x) => (x < 5 ? 0 : x).toFixed(2)).join(" ");
console.log(clip([1, 7, -3, 12.345]));
const either = (n: string[]): string => n.map((x) => (x.length > 2 && x.startsWith("a") ? x : x + "!").toUpperCase()).join(" ");
console.log(either(["abc", "b", "acd"]));
const holes: number[] = [1, 2, 3];
holes.length = 4;
try { console.log(holes.concat(5).length, [...holes].map((x) => (x > 100 ? 0 : x).toFixed(1)).join(" ")); } catch (error) { console.log(error instanceof TypeError, (error as Error).message); }
