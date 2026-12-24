// @native-only: the engine model gives untyped code a copy of a typed array
// Untyped code over lists of many element types (72 record types, scalars, classes, nested lists, tuples): the typed arrays share a supertype,
// and an operation on the elements finds the type through groups (SCRIPTC_WASMGC_NO_LIST_BASE=1: type by type). Every list
// answers as an array, whatever group its type is in, and nothing else does.
const own = <T>(list: T[]): any => list;
const attempt = (run: () => unknown): string => { try { return String(run()); } catch (e) { return (e as Error).name; } };
class Dog { name = "d"; } class Cat { name = "c"; lives = 9; } class Puppy extends Dog { age = 1; }
const lists: any[] = [
  own([{ a0: 0 }, { a0: 1 }]), own([{ a1: 1 }, { a1: 2 }]), own([{ a2: 2 }, { a2: 3 }]), own([{ a3: 3 }, { a3: 4 }]),
  own([{ a4: 4 }, { a4: 5 }]), own([{ a5: 5 }, { a5: 6 }]), own([{ a6: 6 }, { a6: 7 }]), own([{ a7: 7 }, { a7: 8 }]),
  own([{ a8: 8 }, { a8: 9 }]), own([{ a9: 9 }, { a9: 10 }]), own([{ a10: 10 }, { a10: 11 }]), own([{ a11: 11 }, { a11: 12 }]),
  own([{ a12: 12 }, { a12: 13 }]), own([{ a13: 13 }, { a13: 14 }]), own([{ a14: 14 }, { a14: 15 }]), own([{ a15: 15 }, { a15: 16 }]),
  own([{ a16: 16 }, { a16: 17 }]), own([{ a17: 17 }, { a17: 18 }]), own([{ a18: 18 }, { a18: 19 }]), own([{ a19: 19 }, { a19: 20 }]),
  own([{ a20: 20 }, { a20: 21 }]), own([{ a21: 21 }, { a21: 22 }]), own([{ a22: 22 }, { a22: 23 }]), own([{ a23: 23 }, { a23: 24 }]),
  own([{ a24: 24 }, { a24: 25 }]), own([{ a25: 25 }, { a25: 26 }]), own([{ a26: 26 }, { a26: 27 }]), own([{ a27: 27 }, { a27: 28 }]),
  own([{ a28: 28 }, { a28: 29 }]), own([{ a29: 29 }, { a29: 30 }]), own([{ a30: 30 }, { a30: 31 }]), own([{ a31: 31 }, { a31: 32 }]),
  own([{ a32: 32 }, { a32: 33 }]), own([{ a33: 33 }, { a33: 34 }]), own([{ a34: 34 }, { a34: 35 }]), own([{ a35: 35 }, { a35: 36 }]),
  own([{ a36: 36 }, { a36: 37 }]), own([{ a37: 37 }, { a37: 38 }]), own([{ a38: 38 }, { a38: 39 }]), own([{ a39: 39 }, { a39: 40 }]),
  own([{ a40: 40 }, { a40: 41 }]), own([{ a41: 41 }, { a41: 42 }]), own([{ a42: 42 }, { a42: 43 }]), own([{ a43: 43 }, { a43: 44 }]),
  own([{ a44: 44 }, { a44: 45 }]), own([{ a45: 45 }, { a45: 46 }]), own([{ a46: 46 }, { a46: 47 }]), own([{ a47: 47 }, { a47: 48 }]),
  own([{ a48: 48 }, { a48: 49 }]), own([{ a49: 49 }, { a49: 50 }]), own([{ a50: 50 }, { a50: 51 }]), own([{ a51: 51 }, { a51: 52 }]),
  own([{ a52: 52 }, { a52: 53 }]), own([{ a53: 53 }, { a53: 54 }]), own([{ a54: 54 }, { a54: 55 }]), own([{ a55: 55 }, { a55: 56 }]),
  own([{ a56: 56 }, { a56: 57 }]), own([{ a57: 57 }, { a57: 58 }]), own([{ a58: 58 }, { a58: 59 }]), own([{ a59: 59 }, { a59: 60 }]),
  own([{ a60: 60 }, { a60: 61 }]), own([{ a61: 61 }, { a61: 62 }]), own([{ a62: 62 }, { a62: 63 }]), own([{ a63: 63 }, { a63: 64 }]),
  own([{ a64: 64 }, { a64: 65 }]), own([{ a65: 65 }, { a65: 66 }]), own([{ a66: 66 }, { a66: 67 }]), own([{ a67: 67 }, { a67: 68 }]),
  own([{ a68: 68 }, { a68: 69 }]), own([{ a69: 69 }, { a69: 70 }]), own([{ a70: 70 }, { a70: 71 }]), own([{ a71: 71 }, { a71: 72 }]),
];
let sum = 0, length = 0, arrays = 0, keys = "";
lists.forEach((list, i) => { sum += list[0][`a${i}`] + list[1][`a${i}`]; length += list.length; if (Array.isArray(list)) arrays++; keys += Object.keys(list[1])[0]![0]; });
console.log(lists.length, sum, length, arrays, keys.length);
for (const i of [0, 7, 8, 63, 64, 71]) {
  const list = lists[i], key = `a${i}`;
  list.push(list[0]);
  list[1][key] = list[1][key] + 100;
  console.log(i, list.length, list[2] === list[0], list.at(-1)[key], list.indexOf(list[1]), list.map((x: any) => x[key]).join(), 1 in list, 9 in list, list[9], JSON.stringify(list.slice(1)), Object.keys(list).join());
  list.length = 4;
  console.log(list.length, 3 in list, list[3], list.pop(), list.reverse()[0] === list[2], Object.isFrozen(list), Object.isFrozen(Object.freeze(list)), attempt(() => { "use strict"; list.push(list[0]); return list.length; }));
}

/* Element types tested by themselves, classes, nested lists and tuples. */
const pair: [number, string] = [1, "p"], triple: [string, number, boolean] = ["t", 2, true];
const others: any[] = [own([1, 2.5]), own(["a", "b"]), own([true, false]), own([1, "x"] as any[]), own([new Dog(), new Dog()]), own([new Cat()]), own([new Puppy()]), own([[1], [2, 3]]), own([["a"]]), own([[{ deep: 1 }]]), own([1, undefined]), own(["s", null]), own([1, "u"] as (number | string)[]), own([pair, pair]), pair, triple, own([] as Date[])];
console.log(others.map((o) => `${Array.isArray(o)}/${o.length}/${typeof o[0]}/${0 in o}`).join(" "));
console.log(others[4][0].name, others[5][0].lives, others[6][0].age, others[7][1][1], others[9][0][0].deep, others[13][1][1], others[14][1], others[15][2], others[10].includes(undefined), others[11].indexOf(null), others[12].indexOf("u"));

/* Values that are no lists, asked beside them. */
const rest: any[] = [new Dog(), { length: 2, 0: "zero" }, "text", 5, null, undefined, (x: number) => x, new Map([[1, 2]]), new Set([1]), { a0: 1 }, new Uint8Array(3), Symbol.iterator];
console.log(rest.map((o) => `${Array.isArray(o)}`).join(), rest[1].length, rest[1][0], rest[2].length, rest[2][1], rest[7].size, rest[10].length, rest[0].name, rest[9].a0);
let walked = "";
for (const list of [lists[3], lists[70], others[0], others[13], pair as any]) { for (const x of list) walked += typeof x === "object" ? Object.values(x).join("+") : String(x); walked += ";"; }
console.log(walked);

/* The page reads the same lists. */
const page: any = globalThis;
page.__lists = lists; page.__others = others;
console.log(page.eval("[__lists.filter(Array.isArray).length, __lists[40][1].a40, __lists[65].length, __others[4][1].name, __others[7][1].join('/'), __others[14].join(), JSON.stringify(__others[9]), __lists[20].map((x) => x.a20).join()].join(' ')"));
export {};
