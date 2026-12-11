// functions told apart by their number of parameters
type Filter = (r: string) => boolean; type FilterWithLevel = (r: string, level: number) => boolean;
function inside(filter?: Filter | FilterWithLevel): number { return filter ? filter.length : -1; }
console.log(inside(), inside((r: string) => r === "b"), inside((r: string, n: number) => n > 0 && r !== "c"));
export {};
