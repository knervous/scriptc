// Strings held as `unknown` (off with SCRIPTC_NO_WASMGC_UNBOXED_UNKNOWN_STRINGS=1): a string local assigned from a narrowed
// `unknown` keeps that value's own representation, so storing it back as `unknown` makes nothing new. Each case
// pins what that must preserve: typeof, === against typed strings and non-strings, Map and Set keys, round trips
// through untyped code, JSON, narrowing, and a later write to either binding.
import { echo, describe as describeUntyped, makeKey } from "./closure-envs-strings-helper.js";

function settle(value: unknown, current: unknown): unknown {
  let text: string;
  if (typeof value === "number") text = value.toString();
  else if (typeof value === "string") text = value;
  else return current;
  if (text === current) return current;
  current = text;
  return current;
}

const typed = "label";
const fromUnknown = settle(typed, null);
const viaNumber = settle(42, null);
console.log(typeof fromUnknown, typeof viaNumber, fromUnknown === typed, viaNumber === "42", fromUnknown === 42, viaNumber === 42);
console.log(settle("label", fromUnknown) === fromUnknown, settle("x", fromUnknown), settle(true, "keep"));

// Map and Set keys: the same string through unknown, typed, and from untyped code is one key.
const map = new Map<unknown, number>();
map.set(fromUnknown, 1);
map.set(typed, 2);
map.set(makeKey("lab", "el"), 3);
map.set(viaNumber, 4);
map.set(42, 5);
const set = new Set<unknown>([fromUnknown, typed, settle("label", 0), viaNumber, "42", 42]);
console.log(map.size, map.get("label"), map.get("42"), map.get(42), set.size, set.has(makeKey("la", "bel")));

// Round trips through untyped code, and JSON.
const back = echo(fromUnknown);
console.log(back === typed, typeof back, describeUntyped(fromUnknown), describeUntyped(viaNumber), describeUntyped(settle(7, null)));
console.log(JSON.stringify({ a: fromUnknown, b: viaNumber, c: [settle("q", 0)] }), JSON.parse(JSON.stringify(fromUnknown)) === typed);

// Narrowing afterwards, and writes to either binding after the store.
function narrow(v: unknown): string {
  let s = "";
  let held: unknown = null;
  if (typeof v === "string") { s = v; held = s; s += "!"; }
  const after = typeof held === "string" ? held.toUpperCase() + held.length : "none";
  v = "changed";
  return `${s}|${after}|${String(held)}|${String(v)}`;
}
console.log(narrow("abc"), narrow(5), narrow(echo("dyn")));

// A string from unknown in a loop, stored into an array of unknown and compared afterwards.
const values: unknown[] = ["a", 1, "b", "a", 2.5, ""];
const out: unknown[] = [];
let last: unknown = undefined;
for (const v of values) { const r = settle(v, last); out.push(r); last = r; }
console.log(out.map(x => typeof x + ":" + String(x)).join(","), out[0] === out[3], out.indexOf("b"), out.includes("2.5"));
