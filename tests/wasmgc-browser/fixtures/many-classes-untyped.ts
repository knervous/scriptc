// @native-only: the engine model hands instances to untyped code another way
// Instances of many classes in untyped code: their page form, their prototype and their conversion to a string or a number are found by class
// index (SCRIPTC_WASMGC_NO_CLASS_ARMS=1: class by class). A subclass answers as itself, also where its base class converts and it does not.
class K0 { v0 = 0; m0(): number { return this.v0 + 1; } toString(): string { return `k0:${this.v0}`; } }
class K1 extends K0 { v1 = 1; m1(): number { return this.v1 + 1; } }
class K2 extends K1 { v2 = 2; m2(): number { return this.v2 + 1; } }
class K3 { v3 = 3; m3(): number { return this.v3 + 1; } valueOf(): number { return 3; } }
class K4 { v4 = 4; m4(): number { return this.v4 + 1; } }
class K5 extends K4 { v5 = 5; m5(): number { return this.v5 + 1; } }
class K6 extends K5 { v6 = 6; m6(): number { return this.v6 + 1; } }
class K7 { v7 = 7; m7(): number { return this.v7 + 1; } }
class K8 { v8 = 8; m8(): number { return this.v8 + 1; } toString(): string { return `k8:${this.v8}`; } }
class K9 extends K8 { v9 = 9; m9(): number { return this.v9 + 1; } }
class K10 extends K9 { v10 = 10; m10(): number { return this.v10 + 1; } }
class K11 { v11 = 11; m11(): number { return this.v11 + 1; } valueOf(): number { return 11; } }
class K12 { v12 = 12; m12(): number { return this.v12 + 1; } }
class K13 extends K12 { v13 = 13; m13(): number { return this.v13 + 1; } }
class K14 extends K13 { v14 = 14; m14(): number { return this.v14 + 1; } }
class K15 { v15 = 15; m15(): number { return this.v15 + 1; } }
class K16 { v16 = 16; m16(): number { return this.v16 + 1; } toString(): string { return `k16:${this.v16}`; } }
class K17 extends K16 { v17 = 17; m17(): number { return this.v17 + 1; } }
class K18 extends K17 { v18 = 18; m18(): number { return this.v18 + 1; } }
class K19 { v19 = 19; m19(): number { return this.v19 + 1; } valueOf(): number { return 19; } }
class K20 { v20 = 20; m20(): number { return this.v20 + 1; } }
class K21 extends K20 { v21 = 21; m21(): number { return this.v21 + 1; } }
class K22 extends K21 { v22 = 22; m22(): number { return this.v22 + 1; } }
class K23 { v23 = 23; m23(): number { return this.v23 + 1; } }
class Failure extends Error { code = 7; constructor(m: string) { super(m); this.name = "Failure"; } }
class Bare extends Error {}
abstract class Shape { abstract area(): number; describe(): string { return `area ${this.area()}`; } }
class Square extends Shape { side = 3; area(): number { return this.side * this.side; } }
const attempt = (run: () => unknown): string => { try { return String(run()); } catch (e) { return (e as Error).name; } };
const all: any[] = [new K0(), new K1(), new K2(), new K3(), new K4(), new K5(), new K6(), new K7(), new K8(), new K9(), new K10(), new K11(), new K12(), new K13(), new K14(), new K15(), new K16(), new K17(), new K18(), new K19(), new K20(), new K21(), new K22(), new K23()];
const plain = all.filter((_, i) => i % 8 !== 0 && i % 8 !== 3 && !(i % 8 < 3));
console.log(plain.map((x) => String(x)).join(), plain.map((x) => `${x}`.length).join());
console.log(all.map((x, i) => x[`m${i}`]()).join(), all.map((x, i) => Object.keys(x).length + (`v${i}` in x ? 0 : 100)).join());
console.log(all.every((x, i) => Object.getPrototypeOf(x) !== null && Object.getPrototypeOf(x) !== Object.getPrototypeOf(all[(i + 1) % all.length])));
console.log(Object.getPrototypeOf(all[1]) === K1.prototype, Object.getPrototypeOf(all[2]) === K2.prototype, Object.getPrototypeOf(all[1]) === K0.prototype, all[2] instanceof K0, all[4] instanceof K0);

/* Errors, an abstract class, and values that are no instances, beside them. */
const others: any[] = [new Failure("bad"), new Bare("plain"), new Square(), (n: number) => n + 1, { a: 1 }, [1, 2], new Date(86400000), "text", 5, null, undefined, Promise.resolve(1)];
console.log(others.slice(0, 2).map((x) => String(x)).join(), others[2].describe(), String(others[4]), String(others[5]), `${others[7]}${others[8]}${others[9]}${others[10]}`, others[8] + 1);

/* On the page: every class by its own name, fields and methods, and one object for one instance. */
const page: any = globalThis;
page.__all = all; page.__others = others;
console.log(page.eval("__all.map((x, i) => x['m' + i]() + '/' + Object.keys(x).length + '/' + (x === __all[i])).join(' ')"));
console.log(page.eval("[__all[2].v0, __all[2].m1(), __all[23].v23, __others[0].message, __others[0].code, __others[0] instanceof Error, __others[1].message, __others[2].describe(), __others[3](4), __others[4].a, __others[5].length, __others[6].getTime(), typeof __others[11].then].join()"));
page.eval("__all[5].v5 = 50; __all[2].v0 = 9");
console.log(all[5].m5(), all[2].v0, attempt(() => page.eval("__all[7].missing")), all[2] === page.eval("__all[2]"));
export {};
