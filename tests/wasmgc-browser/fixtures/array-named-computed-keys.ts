// Named properties of an untyped array under a key made at run time answer as they do by name: read, write, `in`,
// hasOwnProperty, delete, own keys, for-in, through a variable, a parameter and an untyped key; beside them indexes in their
// one spelling, `length`, inherited members and names nothing has. A regular expression's match keeps its own members.
// @native-only: the engine model has no delete on an untyped array
const list: any = [10, 20, 30]; list.named = "x";
const key = "na" + "med", untyped: any = "na" + "med", none: any = "no" + "ne", one: any = 1, oneText: any = "1";
console.log(list.named, list["na" + "med"], list[key], list[untyped], list["named"]);
console.log(key in list, untyped in list, none in list, list.hasOwnProperty(key), Object.hasOwn(list, untyped), Object.hasOwn(list, none));
console.log(list[one], list[oneText], list["1"], list["0" + "1"], list["1" + ".0"], list["-" + "1"], list[none], list["len" + "gth"]);
console.log(typeof list["pu" + "sh"], list["jo" + "in"]("-"), typeof list["to" + "String"]);
list["wr" + "itten"] = 1; const later: any = "wr" + "itten2"; list[later] = 2;
console.log(list.written, list["wr" + "itten"], list.written2, list[later], list.length);
list[key] = "y"; console.log(list.named, list[key]); list[key] = list[key] + "z"; console.log(list.named);
console.log(Object.keys(list).join(), JSON.stringify(Object.entries(list)), JSON.stringify(list));
let walked = ""; for (const k in list) walked += k + "=" + list[k] + " "; console.log(walked);
delete list[key]; console.log(key in list, list.named, list[key], Object.keys(list).join());
list[key] = undefined; console.log(key in list, list[key], Object.keys(list).length);
const mark = Symbol("mark"); list[mark] = "sym"; console.log(list[mark], list["ma" + "rk"]);
const holder: any = { list, plain: { written: "o" } }; const read = (o: any, k: any): any => o[k], readText = (o: any, k: string): any => o[k];
console.log(holder["li" + "st"]["wr" + "itten"], read(list, "wr" + "itten"), readText(list, "wr" + "itten"), read(list, 1), readText(list, "2"), read(holder.plain, "wr" + "itten"));
// (a key asserted to be untyped where it is written)
console.log(list["1" as any], list["wr" + "itten" as any], list[1 as any], holder["plain" as any].written);
const grown: any = []; for (let i = 0; i < 300; i++) grown["name" + i] = i;
let sum = 0; for (let i = 0; i < 300; i++) sum += grown["name" + i]; console.log(sum, grown.length, Object.keys(grown).length, grown["name" + 300]);
const match: any = /(b)(c)/.exec("abcd"); console.log(match["in" + "dex"], match["in" + "put"], match["1"], match["0"], match["len" + "gth"]);
const nested: any = [[1, 2], [3]]; nested[0].tag = "first"; console.log(nested[0]["ta" + "g"], nested[1]["ta" + "g"], nested["0"]["1"]);
