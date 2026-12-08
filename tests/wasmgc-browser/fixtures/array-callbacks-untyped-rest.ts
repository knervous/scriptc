// Array callbacks with untyped rest parameters see the value, the index and the array, as Array.prototype passes them.
// @native-any-only: the other lanes have no array of any
const list: number[] = [3, 4];
console.log(list.some((...a: any[]): any => a[0] === 4), list.every((...a: any[]): any => a.length === 3));
console.log(list.filter((...a: any[]): any => a[1] === 0).length, list.find((...a: any[]): any => a[0] > 3), list.findIndex((...a: any[]): any => a[2].length === a[0] - 2));
list.forEach((...a: any[]): void => { console.log(a.length, a[0], a[1]); });
console.log(list.map((...a: any[]): number => a[0] * 2).join());
const strings = (...a: unknown[]): boolean => typeof a[0] === "string";
console.log(["a", "b"].every(strings), list.some(strings));
try { console.log(list.some((...a: any[]): any => { throw new Error(`stopped at ${a[0]}`); })); } catch (e) { console.log((e as Error).message); }
