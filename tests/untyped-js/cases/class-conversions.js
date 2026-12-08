// @ts-nocheck
// An instance in an untyped place converts through its class's own toString, valueOf and toJSON.
class Door { constructor(name) { this.name = name; } toString() { return "door " + this.name; } }
class Gate extends Door { toString() { return "gate/" + super.toString(); } }
class Key { constructor(name) { this.name = name; } toJSON() { return "key " + this.name; } }
class Plain { constructor(name) { this.name = name; } }
class Sum { constructor(n) { this.n = n; } valueOf() { return this.n; } }
class Odd { toString() { return {}; } }
class Both { toString() { return {}; } valueOf() { return 8; } }
class Failing { toString() { throw new RangeError("no text"); } }
const door = new Door("a"), doors = [door, new Gate("b")];
const row = (name, f) => { let r; try { r = f(); } catch (e) { r = "threw " + e.name + " " + e.message; } console.log(name, r); };
row("String list", () => String(doors));
row("template list", () => `${doors}`);
row("join", () => doors.join("/"));
row("plus", () => doors + "!");
row("template", () => `${door} ${new Gate("c")}`);
row("plus one", () => "" + door);
row("String one", () => String(door));
row("nested", () => String([[door], [1]]));
row("key", () => ({ ["door a"]: 5 })[door]);
row("json", () => JSON.stringify([new Key("b"), { k: new Key("c") }, door]));
row("plain", () => String([new Plain("p")]) + new Plain("q"));
row("sum list", () => String([new Sum(5)]));
row("sort", () => [new Door("b"), new Door("a")].sort().join());
row("concat", () => "x".concat(door));
row("encode", () => encodeURIComponent(door));
row("localeCompare", () => "door a".localeCompare(door));
row("error", () => new Error(door).message);
const add = (a, b) => a + b, less = (a, b) => a < b, number = (a) => Number(a), times = (a, b) => a * b, text = (a) => `${a}`;
row("add", () => add(new Sum(5), 1) + " " + add(door, 1) + " " + add(new Sum(1), new Sum(2)));
row("less", () => less(new Sum(5), new Sum(6)) + " " + less(door, "door b"));
row("number", () => number(new Sum(7)) + " " + times(new Sum(7), 2) + " " + number(door));
row("odd", () => text(new Odd()));
row("both", () => text(new Both()) + add(new Both(), 1));
row("failing", () => text(new Failing()));
row("failing list", () => [1, new Failing()].join());
class Prim { [Symbol.toPrimitive](hint) { return hint === "number" ? 4 : "prim " + hint; } toString() { return "no"; } valueOf() { return 1; } }
class Sub extends Prim {}
class BadPrim { [Symbol.toPrimitive]() { return {}; } }
class ThrowPrim { [Symbol.toPrimitive]() { throw new Error("no primitive"); } }
const same = (a, b) => a == b, differs = (a, b) => a != b, object = { [Symbol.toPrimitive](hint) { return "o " + hint; } };
row("prim", () => [text(new Prim()), add(new Sub(), "!"), number(new Sub()), times(new Prim(), 2), String([new Sub()]), less(new Prim(), 5)].join("|"));
row("prim bad", () => text(new BadPrim()));
row("prim throws", () => add(new ThrowPrim(), 1));
row("prim object", () => [text(object), add(object, "!"), number(object)].join("|"));
row("same", () => [same(new Sum(5), 5), same("5", new Sum(5)), same(door, "door a"), same(new Gate("a"), "gate/door a"), same(new Prim(), "prim default"), same(door, door), same(door, new Door("a")), differs(door, "x")].join());
row("same throws", () => same(new Failing(), "x"));
row("compare", () => [less("door 0", door), less(new Sum(2), "10"), new Sum(3) >= 3, door > "a"].join());
