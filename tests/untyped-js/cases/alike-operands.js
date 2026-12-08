// Functions, calls and object literals with the same code that differ only in which strings and variables they load. A
// linker that takes two of them for equal answers one's result for the other.
let a = "a1", b = "b2", c = "c3", d = "d4", e = "e5", f = "f6";
const join = (x, y) => x + "-" + y;
function ab() { return join(a, b); } function ac() { return join(a, c); } function ad() { return join(a, d); } function af() { return join(a, f); }
function ba() { return join(b, a); } function bc() { return join(b, c); } function bd() { return join(b, d); } function be() { return join(b, e); }
function ca() { return join(c, a); } function cb() { return join(c, b); } function cd() { return join(c, d); } function cf() { return join(c, f); }
function da() { return join(d, a); } function db() { return join(d, b); } function dc() { return join(d, c); } function de() { return join(d, e); }
function ea() { return join(e, a); } function eb() { return join(e, b); } function ef() { return join(e, f); } function fa() { return join(f, a); }
for (let i = 0; i < 2; i++) {
  console.log(ab(), ac(), ad(), af(), ba(), bc(), bd(), be(), ca(), cb(), cd(), cf(), da(), db(), dc(), de(), ea(), eb(), ef(), fa());
  a += i; b += i; c += i; d += i; e += i; f += i;
}

// The same names and texts in several orders: each store loads a name and a value.
const show = (o) => console.log(JSON.stringify(o), Object.keys(o).length);
const any = (x) => [x, 1][0];
for (const o of [1, 2]) {
  show(any({ one: "first", two: "second", three: "third", four: "fourth", five: "fifth", six: "sixth" }));
  show(any({ six: "first", five: "second", four: "third", three: "fourth", two: "fifth", one: "sixth" }));
  show(any({ two: "first", one: "second", four: "third", three: "fourth", six: "fifth", five: "sixth" }));
  show(any({ one: "sixth", two: "fifth", three: "fourth", four: "third", five: "second", six: "first" }));
  show(any({ four: "first", five: "second", six: "third", one: "fourth", two: "fifth", three: "sixth" }));
  const u = any({});
  u.one = "sixth"; u.two = "first"; u.three = "fifth"; u.four = "second"; u.five = "fourth"; u.six = "third";
  show(u);
  u.six = "first"; u.one = "second"; u.five = "third"; u.two = "fourth"; u.four = "fifth"; u.three = "sixth";
  show(u);
}

// Calls that pass two names to the same function.
const map = new Map();
const put = (k, v) => { map.set(k, (map.get(k) ?? "") + v); };
for (let i = 0; i < 2; i++) {
  put("one", "first"); put("two", "second"); put("three", "third"); put("four", "fourth"); put("five", "fifth"); put("six", "sixth");
  put("one", "sixth"); put("two", "fifth"); put("three", "fourth"); put("four", "third"); put("five", "second"); put("six", "first");
  put("one", "fourth"); put("two", "third"); put("three", "second"); put("four", "first"); put("five", "sixth"); put("six", "fifth");
}
console.log(JSON.stringify([...map]));
