// Array iteration while the page's protocol changes: for-of and array destructuring over compiled arrays iterate
// natively only while Array.prototype[Symbol.iterator] and %ArrayIteratorPrototype%.next are the engine's own, and
// the answer is remembered between checks, so each change below must be seen by the next loop or step that asks.
const pair = (i) => [i, i * 10];
function sum(a) { let s = 0; for (const x of a) s += x; return s; }
function firstTwo(a) { const [p, q] = a; return p + ":" + q; }

export function warmThenPatch() {
  const out = [];
  const a = [1, 2, 3, 4];
  let warm = 0;
  for (let i = 0; i < 50; i++) { warm += sum(a); const [x, y] = pair(i); warm += x + y; }
  out.push(warm);
  const values = Array.prototype[Symbol.iterator];
  let calls = 0;
  // Replaced mid-loop: the running loop keeps its iterator, every later loop and destructuring takes the new one.
  const seen = [];
  for (const x of a) {
    seen.push(x);
    if (x === 2) Array.prototype[Symbol.iterator] = function () { calls++; return values.call([7, 8, 9]); };
  }
  out.push(seen.join(","), sum(a), firstTwo(a), sum([5]), calls);
  Array.prototype[Symbol.iterator] = values;
  out.push(sum(a), firstTwo(pair(3)), calls);
  return out.join(" ; ");
}

export function patchNext() {
  const out = [];
  const iterProto = Object.getPrototypeOf([][Symbol.iterator]());
  const next = iterProto.next;
  let steps = 0;
  for (let i = 0; i < 20; i++) sum([i, i]);
  // A next replaced during a loop: the loop's next step calls it (the loop's iterator is the engine's).
  const seen = [];
  for (const x of [1, 2, 3, 4]) {
    seen.push(x);
    if (x === 1) iterProto.next = function () { steps++; return next.call(this); };
  }
  out.push(seen.join(","), steps > 0, sum([1, 2, 3]), firstTwo([4, 5, 6]));
  const before = steps;
  iterProto.next = next;
  out.push(sum([1, 2, 3]), firstTwo([4, 5]), steps === before);
  return out.join(" ; ");
}

export function patchInCallback() {
  const out = [];
  const values = Array.prototype[Symbol.iterator];
  for (let i = 0; i < 20; i++) sum([i]);
  let calls = 0;
  // Replaced inside a callback the iteration of another loop runs, then restored by a throw's cleanup.
  [1].map(function (v) { Array.prototype[Symbol.iterator] = function () { calls++; return values.call([100]); }; return v; });
  out.push(sum([1, 2]), calls);
  try {
    [1].map(function (v) { Array.prototype[Symbol.iterator] = values; if (v) throw new Error("restored " + v); return v; });
  } catch (e) { out.push(e.message); }
  out.push(sum([1, 2]), calls);
  return out.join(" ; ");
}
