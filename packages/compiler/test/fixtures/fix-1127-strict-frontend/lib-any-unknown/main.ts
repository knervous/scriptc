// A library member or return declared `any`, read straight into a slot the program typed `unknown` (a binding, an
// assignment, a return, a conditional's arm, an awaited value): the slot already says what the value is, so the trap
// passes it. The same read into an untyped binding stays a site, and so does the program's own implicit `any`, even
// into an `unknown` slot: its fix is its declaration.
const shelf: object = { label: "north", count: 3 };
const label: unknown = Reflect.get(shelf, "label");
let held: unknown = undefined;
held = Reflect.get(shelf, "count");
function lookup(o: object, key: string): unknown {
  return Reflect.get(o, key);
}
const picked: unknown = label !== undefined ? Reflect.get(shelf, "label") : null;

async function settle(): Promise<string> {
  const results = await Promise.allSettled([Promise.reject(new Error("late"))]);
  let why: unknown = null;
  for (const r of results) {
    if (r.status === "rejected") why = r.reason;
  }
  const body: unknown = await new Response("[1]").json();
  return `${why instanceof Error ? why.message : "none"} ${Array.isArray(body)}`;
}

function echo(value): unknown {
  const kept: unknown = value;
  return kept;
}

const loose = Reflect.get(shelf, "count");
console.log(typeof label, typeof held, typeof lookup(shelf, "label"), typeof picked, loose, typeof echo(1));
settle().then((s) => console.log(s));
