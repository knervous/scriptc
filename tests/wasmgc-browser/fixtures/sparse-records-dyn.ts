// @native-only: a record checked back from an untyped value (dynCheck's copy, a page round trip) is a native-dyn check
// sparse-records-exact.ts's shape (SCRIPTC_WASMGC_SPARSE_RECORDS=1 lays it out sparse) through untyped code and the
// page: the same record back, its keys and fields read from the page, a write from the page, JSON.parse checked into
// the type. The same answers with the layout and without it, and Node's.
import { cloned, define, roundTrip, pageKeys, pageWrite } from "./sparse-records-exact-helper.js";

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
for (let i = 0; i < 4; i++) all.push(make(i));

// Untyped code and the page: a round trip, keys seen from the page, a write from the page.
const back = roundTrip(all[1]!) as Props;
console.log("round-trip", back === all[1], show(back));
console.log("page-keys", pageKeys(all[2]!));
pageWrite(all[0]!);
console.log("page-write", all[0]!.color, all[0]!.title, all[0]!.a1, all[0]!.weight, all[0]!.a6);

// JSON.parse checked into the type.
const parsed: Props = JSON.parse('{"id":5,"name":"p","kind":"k","rank":3,"live":true,"tag":"t","hint":"from-json","a2":"z"}');
console.log("parsed", show(parsed));

// structuredClone of a record handed to the page, and a property the page defines on a field the literal left unset.
console.log("structured-clone", cloned(all[2]!));
const dp = all[1]!;
define(dp);
console.log("define", dp.a2, dp.a1, dp.label);
