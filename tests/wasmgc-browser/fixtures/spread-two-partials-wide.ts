// `{ ...a, ...b }` with both sides a Partial of one wide record (60 fields of numbers, strings, booleans, two literal
// unions and a nullable number). A key b lacks keeps a's value; a key b sets overrides it, 0, "", false and null
// included; a key neither sets stays absent. The same merge over a nullable first source, over a whole record, and
// through a captured `let` the patches accumulate into. A required `T | undefined` field is always an own property, so
// its undefined overrides the earlier value. (An optional field set to undefined is absent in the compiled record
// model: record-optional-presence.ts.) On the WasmGC emitter each field of such a merge is one snapshot local and one
// presence test, the fork's form: the rebased lowering split every field into a value and a presence flag, which
// doubled the locals of a merge like this one and took bigger records past V8's Liftoff budget.
type Tone = "soft" | "loud" | "mute";
type Edge = "none" | "thin" | "bold";
interface Panel {
  n00: number;
  s01: string;
  b02: boolean;
  t03: Tone;
  e04: Edge;
  z05: number | null;
  n06: number;
  s07: string;
  b08: boolean;
  t09: Tone;
  e10: Edge;
  z11: number | null;
  n12: number;
  s13: string;
  b14: boolean;
  t15: Tone;
  e16: Edge;
  z17: number | null;
  n18: number;
  s19: string;
  b20: boolean;
  t21: Tone;
  e22: Edge;
  z23: number | null;
  n24: number;
  s25: string;
  b26: boolean;
  t27: Tone;
  e28: Edge;
  z29: number | null;
  n30: number;
  s31: string;
  b32: boolean;
  t33: Tone;
  e34: Edge;
  z35: number | null;
  n36: number;
  s37: string;
  b38: boolean;
  t39: Tone;
  e40: Edge;
  z41: number | null;
  n42: number;
  s43: string;
  b44: boolean;
  t45: Tone;
  e46: Edge;
  z47: number | null;
  n48: number;
  s49: string;
  b50: boolean;
  t51: Tone;
  e52: Edge;
  z53: number | null;
  n54: number;
  s55: string;
  b56: boolean;
  t57: Tone;
  e58: Edge;
  z59: number | null;
}
type PanelPatch = Partial<Panel>;

function merge(a: PanelPatch, b: PanelPatch): PanelPatch {
  return { ...a, ...b };
}
function mergeOver(a: PanelPatch | null, b: PanelPatch): PanelPatch {
  return { ...a, ...b };
}
function apply(whole: Panel, patch: PanelPatch): Panel {
  return { ...whole, ...patch };
}

const whole: Panel = {
  n00: 0, s01: "w1", b02: true, t03: "soft", e04: "none", z05: null,
  n06: 6, s07: "w7", b08: false, t09: "soft", e10: "none", z11: null,
  n12: 12, s13: "w13", b14: true, t15: "soft", e16: "none", z17: null,
  n18: 18, s19: "w19", b20: false, t21: "soft", e22: "none", z23: null,
  n24: 24, s25: "w25", b26: true, t27: "soft", e28: "none", z29: null,
  n30: 30, s31: "w31", b32: false, t33: "soft", e34: "none", z35: null,
  n36: 36, s37: "w37", b38: true, t39: "soft", e40: "none", z41: null,
  n42: 42, s43: "w43", b44: false, t45: "soft", e46: "none", z47: null,
  n48: 48, s49: "w49", b50: true, t51: "soft", e52: "none", z53: null,
  n54: 54, s55: "w55", b56: false, t57: "soft", e58: "none", z59: null,
};

const first: PanelPatch = { n00: 5, s01: "x", b02: true, t03: "loud", e04: "thin", z05: 7 };
const second: PanelPatch = { n00: 0, s01: "", b02: false, z05: null, s07: "late", e10: "bold", n12: 12, n54: 54 };
const m = merge(first, second);
console.log(JSON.stringify(m));
console.log(Object.keys(m).join(","));
console.log(m.t03, m.e04, m.n12, "n06" in m, m.n06 === undefined, Object.keys(merge({}, {})).length);
console.log(JSON.stringify(merge({}, second)) === JSON.stringify(second), JSON.stringify(merge(first, { t03: "soft", n06: 6 })));
console.log(JSON.stringify(mergeOver(null, second)), JSON.stringify(mergeOver(first, {})));
const applied = apply(whole, second);
console.log(applied.n00, JSON.stringify(applied.s01), applied.b02, applied.z05, applied.s07, applied.e10, applied.n54, applied.t03, Object.keys(applied).length);

class Desk {
  private sent: PanelPatch | null = null;
  patch(p: PanelPatch): void {
    this.sent = { ...this.sent, ...p };
  }
  view(base: Panel): Panel {
    return this.sent !== null ? { ...base, ...this.sent } : base;
  }
}
const desk = new Desk();
console.log(desk.view(whole) === whole);
desk.patch({ n00: 1, t03: "mute" });
desk.patch({ n00: 2, b08: true });
desk.patch({});
const seen = desk.view(whole);
console.log(seen.n00, seen.t03, seen.b08, seen.s01, Object.keys(seen).length);

let pending: PanelPatch | null = null;
const queue = (p: PanelPatch): void => {
  pending = { ...pending, ...p };
};
queue({ e16: "thin" });
queue({ z17: 0, e16: "bold" });
console.log(JSON.stringify(pending));

interface Reset { n00: number | undefined; s01: string | undefined }
const reset: Reset = { n00: undefined, s01: "kept" };
const cleared = { ...first, ...reset };
console.log(String(cleared.n00), cleared.s01, cleared.b02, JSON.stringify(cleared));
