// A function that reads `arguments` is called with anything: a parameter it never names is not checked.
const seen: string[] = [];
const mark: any = function (target: Function, key: string, index: number): any {
  if (arguments.length !== 3) throw new Error("not a parameter decorator");
  seen.push(`${typeof target} ${index}`);
};
mark(class {}, undefined, 0); mark(class {}, "k", 1); mark(class {}, 5, 2);
console.log(seen.join("; "));
