// @ts-nocheck
// Classes over Map and Set. The one over Map has a private field, the shape of @radix-ui/react-collection's OrderedDict:
// instances are real collections that take the class's prototype, so the constructor's adder calls the overridden `set`
// or `add`, `super.keys()` reads the Map's own keys, Map's own methods called on an instance are Map's (not the
// overrides), console.log names the class, and the class's methods make new instances of their own class. A private
// field read or written on any other object is JavaScript's brand-check TypeError.
var created = new WeakMap();
var log = [];
var OrderedDict = class _OrderedDict extends Map {
  #keys;
  constructor(entries) {
    super(entries);
    this.#keys = [...super.keys()];
    created.set(this, true);
  }
  set(key, value) {
    log.push("set " + String(key));
    if (created.get(this)) {
      if (this.has(key)) {
        this.#keys[this.#keys.indexOf(key)] = key;
      } else {
        this.#keys.push(key);
      }
    }
    super.set(key, value);
    return this;
  }
  insert(index, key, value) {
    const has = this.has(key);
    const length = this.#keys.length;
    let actual = index >= 0 ? index : length + index;
    const safe = actual < 0 || actual >= length ? -1 : actual;
    if (safe === this.size || (has && safe === this.size - 1) || safe === -1) {
      this.set(key, value);
      return this;
    }
    const size = this.size + (has ? 0 : 1);
    if (index < 0) actual++;
    const keys = [...this.#keys];
    let nextValue;
    let skip = false;
    for (let i = actual; i < size; i++) {
      if (actual === i) {
        let nextKey = keys[i];
        if (keys[i] === key) nextKey = keys[i + 1];
        if (has) this.delete(key);
        nextValue = this.get(nextKey);
        this.set(key, value);
      } else {
        if (!skip && keys[i - 1] === key) skip = true;
        const currentKey = keys[skip ? i : i - 1];
        const currentValue = nextValue;
        nextValue = this.get(currentKey);
        this.delete(currentKey);
        this.set(currentKey, currentValue);
      }
    }
    return this;
  }
  with(index, key, value) {
    const copy = new _OrderedDict(this);
    copy.insert(index, key, value);
    return copy;
  }
  delete(key) {
    const deleted = super.delete(key);
    if (deleted) this.#keys.splice(this.#keys.indexOf(key), 1);
    return deleted;
  }
  clear() {
    this.#keys = [];
    return super.clear();
  }
  keyAt(index) {
    return this.#keys.at(index);
  }
  at(index) {
    const key = this.keyAt(index);
    return key === undefined ? undefined : this.get(key);
  }
  entryAt(index) {
    const key = this.keyAt(index);
    return key === undefined ? undefined : [key, this.get(key)];
  }
  indexOf(key) {
    return this.#keys.indexOf(key);
  }
  filter(predicate, thisArg) {
    const entries = [];
    let index = 0;
    for (const entry of this) {
      if (Reflect.apply(predicate, thisArg, [entry, index, this])) entries.push(entry);
      index++;
    }
    return new _OrderedDict(entries);
  }
  toReversed() {
    const reversed = new _OrderedDict();
    for (let index = this.size - 1; index >= 0; index--) {
      const key = this.keyAt(index);
      reversed.set(key, this.get(key));
    }
    return reversed;
  }
};

// A class over Set: the adder is its own `add`, and `super` reaches the Set's.
var Upper = class extends Set {
  add(value) {
    return super.add(String(value).toUpperCase());
  }
  has(value) {
    return super.has(String(value).toUpperCase());
  }
};

// A class over that class: its own `set` is the adder from the start (new.target's prototype), and it reaches the
// base class's through super.
var Logged = class extends OrderedDict {
  set(key, value) {
    log.push("logged " + String(key));
    return super.set(key, value);
  }
};

// An instance through a function's result: the class's instances are untyped values everywhere.
function makeDict(entries) {
  return new OrderedDict(entries);
}

const d = new OrderedDict([["a", 1], ["b", 2]]);
console.log(log.join(","));
console.log(d);
console.log(OrderedDict.name, Upper.name, OrderedDict.prototype.constructor === OrderedDict);
console.log(d instanceof OrderedDict, d instanceof Map, Object.getPrototypeOf(d) === OrderedDict.prototype, d.constructor === OrderedDict);
console.log(d.size, d.get("a"), d.has("b"), d.keyAt(1), d.indexOf("b"));
d.set("c", 3);
console.log([...d.keys()].join(","), d.keyAt(-1), d.size);
for (const [k, v] of d) console.log(k, v);
console.log(JSON.stringify([...d]), JSON.stringify([...d.values()]));
d.forEach((v, k, m) => console.log("each", k, v, m === d));
console.log(Map.prototype.get.call(d, "c"), Map.prototype.has.call(d, "z"), "insert" in d, "zz" in d, Object.keys(d).length);
const e = d.with(1, "x", 9);
console.log(e instanceof OrderedDict, [...e.keys()].join(","), e.at(1), e.keyAt(3), d.size, e.size);
const f = d.filter(([k]) => k !== "b");
console.log(f.constructor === OrderedDict, [...f.entries()].map(String).join(";"), f.keyAt(1));
const r = d.toReversed();
console.log([...r.keys()].join(","), r.entryAt(0).join("="));
console.log(d.delete("a"), d.delete("zz"), d.keyAt(0), d.size);
// Map's own set, called on the instance: not the class's override, so the private key list does not hear of it.
log.length = 0;
Map.prototype.set.call(d, "z", 26);
console.log(log.length, d.get("z"), d.size, d.indexOf("z"));
d.clear();
console.log(d.size, d.keyAt(0), d.at(0));
log.length = 0;
const g = new Logged([["p", 1]]);
g.set("q", 2);
console.log(log.join(","), g.keyAt(1), g instanceof Logged, g instanceof OrderedDict, g instanceof Map, Object.getPrototypeOf(g) === Logged.prototype);
const made = makeDict([["m", 0]]);
console.log(made.keyAt(0), made instanceof OrderedDict, made.set("n", 1) === made, made.size);
const u = new Upper(["a", "b"]);
u.add("c");
console.log([...u].join(","), u.has("b"), u.size, u instanceof Set, u instanceof Upper, Set.prototype.has.call(u, "b"));
console.log(u);
log.length = 0;
const empty = new OrderedDict();
console.log(empty.size, log.length);
try {
  OrderedDict.prototype.keyAt.call(new Map([["q", 1]]), 0);
} catch (err) {
  console.log(err instanceof TypeError, err.message);
}
try {
  OrderedDict.prototype.clear.call({});
} catch (err) {
  console.log(err instanceof TypeError, err.message);
}
