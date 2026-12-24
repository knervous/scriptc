// @native-only: the engine model keeps these values in its engine
// @known-defect(native,native-any,production): Object.prototype.toString of a typed Map in untyped code is "[object Object]", a typed Map or Set in a list is null in JSON, and the page sees one without its methods
// Typed Maps and Sets in untyped code and on the page: their tag, their JSON and their methods.
const map = new Map<number, number>([[1, 2]]), set = new Set<number>([4]), list: any = [map];
const page: any = globalThis, any: any = map;
console.log(Object.prototype.toString.call(any), typeof any.forEach, typeof (set as any).forEach);
console.log(JSON.stringify(list));
page.__held = [any, set as any];
console.log(page.eval("typeof __held[0].get + typeof __held[1].has"));
export {};
