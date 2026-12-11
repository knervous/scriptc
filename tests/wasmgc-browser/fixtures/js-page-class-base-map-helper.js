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

export function run(out) {
  const d = new OrderedDict([["a", 1], ["b", 2]]);
  out([log.join(",")].map(String).join(" "));
  console.log(d);
  out([OrderedDict.name, Upper.name, OrderedDict.prototype.constructor === OrderedDict].map(String).join(" "));
  out([d instanceof OrderedDict, d instanceof Map, Object.getPrototypeOf(d) === OrderedDict.prototype, d.constructor === OrderedDict].map(String).join(" "));
  out([d.size, d.get("a"), d.has("b"), d.keyAt(1), d.indexOf("b")].map(String).join(" "));
  d.set("c", 3);
  out([[...d.keys()].join(","), d.keyAt(-1), d.size].map(String).join(" "));
  for (const [k, v] of d) out(`${k} ${v}`);
  out([JSON.stringify([...d]), JSON.stringify([...d.values()])].map(String).join(" "));
  d.forEach((v, k, m) => out(`each ${k} ${v} ${m === d}`));
  out([Map.prototype.get.call(d, "c"), Map.prototype.has.call(d, "z"), "insert" in d, "zz" in d, Object.keys(d).length].map(String).join(" "));
  const e = d.with(1, "x", 9);
  out([e instanceof OrderedDict, [...e.keys()].join(","), e.at(1), e.keyAt(3), d.size, e.size].map(String).join(" "));
  const f = d.filter(([k]) => k !== "b");
  out([f.constructor === OrderedDict, [...f.entries()].map(String).join(";"), f.keyAt(1)].map(String).join(" "));
  const r = d.toReversed();
  out([[...r.keys()].join(","), r.entryAt(0).join("=")].map(String).join(" "));
  out([d.delete("a"), d.delete("zz"), d.keyAt(0), d.size].map(String).join(" "));
  // Map's own set, called on the instance: not the class's override, so the private key list does not hear of it.
  log.length = 0;
  Map.prototype.set.call(d, "z", 26);
  out([log.length, d.get("z"), d.size, d.indexOf("z")].map(String).join(" "));
  d.clear();
  out([d.size, d.keyAt(0), d.at(0)].map(String).join(" "));
  log.length = 0;
  const g = new Logged([["p", 1]]);
  g.set("q", 2);
  out([log.join(","), g.keyAt(1), g instanceof Logged, g instanceof OrderedDict, g instanceof Map, Object.getPrototypeOf(g) === Logged.prototype].map(String).join(" "));
  const made = makeDict([["m", 0]]);
  out([made.keyAt(0), made instanceof OrderedDict, made.set("n", 1) === made, made.size].map(String).join(" "));
  const u = new Upper(["a", "b"]);
  u.add("c");
  out([[...u].join(","), u.has("b"), u.size, u instanceof Set, u instanceof Upper, Set.prototype.has.call(u, "b")].map(String).join(" "));
  console.log(u);
  log.length = 0;
  const empty = new OrderedDict();
  out([empty.size, log.length].map(String).join(" "));
  try {
    OrderedDict.prototype.keyAt.call(new Map([["q", 1]]), 0);
  } catch (err) {
    out([err instanceof TypeError, err.message].map(String).join(" "));
  }
  try {
    OrderedDict.prototype.clear.call({});
  } catch (err) {
    out([err instanceof TypeError, err.message].map(String).join(" "));
  }
}
