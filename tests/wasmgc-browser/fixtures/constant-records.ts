// The fields of a constant object the program only reads are their literals; one that anything can reach another way is read.
const Op = { NONE: 0, MOVE: 41, SCALE: 1 << 4, NAME: "move", ON: true, HALF: 0.5, MINUS: -0 } as const;
const words = new Uint32Array(4);
const put = (op: number): number => { words[0] = op & 0xffff; return words[0]; };
console.log(put(Op.MOVE), put(Op.SCALE), put(Op.NONE), Op.NAME.length, Op.ON ? "on" : "off", Op.HALF, Object.is(Op.MINUS, -0));
const name = (op: number): string => { switch (op) { case Op.NONE: return "none"; case Op.MOVE: return "move"; case Op.SCALE: return "scale"; default: return "?"; } };
console.log([0, 41, 16, 2].map(name).join());

// Read by key too: the object is still there.
const Kind = { a: 1, b: 2, c: 3 } as const;
const pick = (key: keyof typeof Kind): number => Kind[key];
console.log(Kind.a + Kind.b, pick("c"), (["a", "b"] as const).map(pick).join());

// Written, handed on, listed, or computed: read as it stands.
const state = { count: 1, label: "one" };
const bump = (): void => { state.count += 1; state.label = "more"; };
console.log(state.count, state.label); bump(); console.log(state.count, state.label);
const shared = { size: 1, on: false };
const change = (o: { size: number; on: boolean }): void => { o.size = 9; o.on = true; };
console.log(shared.size, shared.on); change(shared); console.log(shared.size, shared.on);
const listed = { x: 1, y: 2 }; console.log(Object.keys(listed).join(), listed.x, JSON.stringify(listed), { ...listed, z: 3 }.y);
const made = { at: Date.now() > 5 ? 3 : 4, twice: Op.MOVE * 2, nested: { n: 5 } }; console.log(made.at, made.twice, made.nested.n); made.nested.n = 6; console.log(made.nested.n);
const open = { n: 1 }, anyOpen: any = open; anyOpen.n = 2; console.log(open.n);
let replaced = { v: 1 }; const read = (): number => replaced.v; console.log(read()); replaced = { v: 2 }; console.log(read());

// Read before its declaration has run, in a function called too early.
function early(): number { return later.v; }
try { console.log(early()); } catch (e) { console.log((e as Error).name); }
const later = { v: 7 }; console.log(early());

// Under a local's name, as a switch's labels, and listed: still constant. A name that is assigned again, a closure's name, and one handed
// to a function that writes or returns it are read as they stand.
const Code = { STOP: 0, WALK: 10, RUN: 11, JUMP: 12, TURN: 13, WAVE: 20, SIT: 21, STAND: 22, LAST: 63 } as const;
function act(code: number): string {
  const C = Code;
  switch (code) {
    case C.STOP: return "stop"; case C.WALK: return "walk"; case C.RUN: return "run"; case C.JUMP: return "jump"; case C.TURN: return "turn";
    case C.WAVE: return "wave"; case C.SIT: return "sit"; case C.STAND: return "stand"; case C.LAST: return "last";
    default: return `none ${code}`;
  }
}
console.log([0, 10, 11, 12, 13, 14, 20, 21, 22, 63, 64, -0, -1, 10.5, NaN].map(act).join());
for (const [key, value] of Object.entries(Code)) if (value > 20) console.log(key, value);
console.log(Object.values(Code).length, Object.keys(Code)[2], Code.LAST);
const near = { a: 1, b: 2 }, far = { a: 10, b: 20 };
function either(flag: boolean): number { let o = near; if (flag) o = far; return o.a + o.b; }
console.log(either(false), either(true), near.a, far.b);
const kept = { n: 1 };
function later2(): () => number { const o = kept; const f = () => o.n; o.n = 5; return f; }
console.log(kept.n, later2()(), kept.n);
const written = { n: 1 };
function set(o: { n: number }, to: number): void { o.n = to; }
function through(o: { n: number }): number { const p = o; set(p, o.n + 1); return p.n; }
console.log(written.n, through(written), written.n);
const handed = { n: 1 };
function same(o: { n: number }): { n: number } { return o; }
same(handed).n = 8; console.log(handed.n);
const total = (o: { n: number }, depth: number): number => depth > 0 ? total(o, depth - 1) + o.n : o.n;
const only = { n: 3 }; console.log(total(only, 3), only.n);
const Names = { IDLE: "idle", WALK: "walk" }, N = Names; console.log(N.IDLE + Names.WALK);
const base = { n: 1 }, other = base; const grow = (): void => { other.n += 1; }; grow(); console.log(base.n, other.n);
