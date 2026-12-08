// @native-only: the engine lane's typed Map and Set are not instances of the page's constructors.
// Map, Set and the weak collections read off the global object, in programs with and without compiled collections.
const typed = new Set<number>([1]), table = new Map<string, number>([["a", 1]]);
function run(context: any): void {
  const S = context.Set, M = context.Map, x: any = typed, y: any = table;
  console.log(x instanceof S, y instanceof M, x instanceof M, new S([4]) instanceof S, new S([4]).size, typed.size + table.size);
}
run(globalThis);
