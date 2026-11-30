// A record shape with many optional fields (26 fields, 20 optional), as SCRIPTC_WASMGC_SPARSE_RECORDS=1 lays it out
// sparse: the fields its literals name often inline, the rest in a bag. Every observable answer must be the same
// with the layout and without it, and the same as Node's: reads, later writes (core and bag), presence of set
// fields, key order, spread, Object.assign, entries and values, JSON, freeze, delete, a function field called through
// the record, two static types over one object, Map and Set identity (untyped code and the page: sparse-records-dyn).

interface Props {
  id: number;
  name: string;
  kind: string;
  rank: number;
  live: boolean;
  tag: string;
  label?: string;
  title?: string;
  hint?: string;
  color?: string;
  size?: number;
  weight?: number;
  hidden?: boolean;
  checked?: boolean;
  note?: string;
  group?: string;
  extra?: string[];
  child?: Props;
  onPick?: (n: number) => string;
  onDrop?: (s: string) => number;
  a1?: string;
  a2?: string;
  a3?: number;
  a4?: boolean;
  a5?: string;
  a6?: string;
}

/** The narrower type a part of the program sees the same objects through. */
interface Named {
  name: string;
  label?: string;
  note?: string;
}

const show = (p: Props): string =>
  `${p.id}/${p.name}/${p.kind}/${p.rank}/${p.live}/${p.tag} label=${p.label} title=${p.title} hint=${p.hint} color=${p.color} size=${p.size} ` +
  `weight=${p.weight} hidden=${p.hidden} checked=${p.checked} note=${p.note} group=${p.group} extra=${p.extra?.join("+")} child=${p.child?.name} ` +
  `a=${p.a1},${p.a2},${p.a3},${p.a4},${p.a5},${p.a6} pick=${p.onPick === undefined ? "-" : p.onPick(2)}`;

function make(i: number): Props {
  // The literals name the required fields and `label` often; the rest are rare (bag fields under the layout).
  if (i % 4 === 0) return { id: i, name: "n" + i, kind: "k", rank: i * 2, live: true, tag: "t", label: "L" + i };
  if (i % 4 === 1) return { id: i, name: "n" + i, kind: "k", rank: i * 2, live: false, tag: "t", label: "L" + i, color: "red", size: i + 0.5 };
  if (i % 4 === 2) return { id: i, name: "n" + i, kind: "k", rank: 1, live: true, tag: "u", hint: "h", hidden: true, extra: ["x", "y"], a3: 7 };
  return { id: i, name: "n" + i, kind: "q", rank: 0, live: false, tag: "v", label: undefined, note: "N", onPick: (n: number) => "picked" + n };
}

const all: Props[] = [];
for (let i = 0; i < 8; i++) all.push(make(i));
for (const p of all) console.log(show(p));

// Later writes: a core field, a bag field never set, a bag field set, a bag field cleared.
const w = make(0);
w.rank = 99;
w.title = "T";
w.color = "blue";
w.color = "green";
w.size = 3;
w.size = undefined;
w.child = make(1);
console.log("writes", show(w));

// Presence and key order of set fields (fields left undefined read and enumerate as unset).
const keys = (p: Props): string => Object.keys(p).join(",");
console.log("keys", keys(all[1]!), "|", keys(all[2]!));
console.log("in", "color" in all[1]!, "color" in all[0]!, Object.hasOwn(all[2]!, "hint"), Object.hasOwn(all[0]!, "hint"));
console.log("json", JSON.stringify(all[1]), JSON.stringify(all[2]));
const fmt = (v: unknown): string => Array.isArray(v) ? v.join("+") : typeof v === "object" ? "obj" : String(v);
console.log("entries", Object.entries(all[2]!).map(([k, v]) => k + ":" + fmt(v)).join(" "));
console.log("values", Object.values(all[1]!).map(fmt).join(" "));
for (const k in all[2]!) console.log("for-in", k);

// Spread and Object.assign, into and from the record.
const spread: Props = { ...all[1]!, color: "spread", size: 9 };
console.log("spread", show(spread), keys(spread));
const assigned: Props = Object.assign(make(0), { color: "teal", note: "assigned" });
console.log("assign-into", show(assigned));
const out: any = Object.assign({} as any, all[2]!);
console.log("assign-from", Object.keys(out).join(","), out["hint"], out["a3"]);

// A bag field holding a function, called through the record.
const m: Props = { id: 1, name: "self", kind: "k", rank: 1, live: true, tag: "t", onDrop: (x: string) => x.length * 2 };
console.log("call", m.onDrop!("abc"), m.onPick === undefined, all[3]!.onPick!(5));

// Two static types over one object: writes through one, reads through the other.
const named: Named = all[3]!;
named.label = "via-named";
named.note = "note-named";
console.log("two-types", all[3]!.label, all[3]!.note, named.name);
all[3]!.label = "via-props";
console.log("two-types-back", named.label);

// Freeze and delete.
const frozen = Object.freeze({ id: 1, name: "f", kind: "k", rank: 1, live: true, tag: "t", color: "red" } as Props);
console.log("frozen", frozen.color, frozen.title, frozen.name);
const d = make(2);
delete d.hint;
console.log("delete", d.hint, keys(d));

// Identity in a Map and a Set.
const map = new Map<Props, number>();
const set = new Set<Props>();
for (const p of all) { map.set(p, p.id); set.add(p); }
console.log("identity", map.get(all[2]!), set.has(all[3]!), set.has(make(3)), map.size);
