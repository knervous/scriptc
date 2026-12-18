// @options: {"interfaceClassArms": true}
// One generic factory, many instances: each instance's `T` is the record that
// instance binds. A type that a record of another layout flows into has arms
// (interfaceClassArms), and the arms of a type parameter belong to the instance
// that maps them: `Profile`'s arms, met first through `T`, must not answer for
// `T` in the `Refusal` and `Tally` instances that follow (their `snapshot`
// field would take Profile's record and the returned literal would no longer
// be the instance's `Reading<V, T>`).
interface Reading<V, T> {
  readonly id: number;
  readonly name: string;
  view(bytes: number[], index?: number): V | null;
  snapshot(view: V): T;
}
type Make<V> = (bytes: number[], at: number) => V;

abstract class Cursor {
  readonly bytes: number[];
  readonly at: number;
  readonly stride: number;
  readonly limit: number;
  readonly epoch: number;
  constructor(bytes: number[], at = 0, stride = 1, limit = 0, epoch = 7) {
    this.bytes = bytes;
    this.at = at;
    this.stride = stride;
    this.limit = limit;
    this.epoch = epoch;
  }
}
class ProfileCursor extends Cursor {
  get level(): number { return this.bytes[this.at]!; }
}
class RefusalCursor extends Cursor {
  get code(): number { return this.bytes[this.at]! * 2; }
}
class TallyCursor extends Cursor {
  get count(): number { return this.bytes[this.at]! + 100; }
}

interface Stats { power: number }
interface Profile { label: string; level?: number; stats?: Stats }
interface Refusal { reason: string }
interface Tally { count: number; total: number }

function readProfile(c: ProfileCursor): Profile { return { label: "p" + c.level, level: c.level }; }
function readRefusal(c: RefusalCursor): Refusal { return { reason: "r" + c.code }; }
function readTally(c: TallyCursor): Tally { return { count: c.count, total: c.count * 2 }; }

function reading<V, T>(name: string, id: number, make: Make<V>, snapshot: (view: V) => T): Reading<V, T> {
  return {
    id,
    name,
    snapshot,
    view(bytes: number[], index = 0): V | null {
      try {
        if (index < 0 || index >= bytes.length) throw new RangeError("index");
        return make(bytes, index);
      } catch {
        return null;
      }
    },
  };
}

// A record whose `stats` carries a field more flows into Profile: it cannot
// stand in for one, so it is copied in, and Profile has arms of its own.
const loose = { label: "loose", level: 3, stats: { power: 2, bonus: 1 } };
function describe(p: Profile): string { return `${p.label}:${p.level ?? "-"}:${p.stats?.power ?? "-"}`; }

const PROFILE: Reading<ProfileCursor, Profile> = reading("profile", 1, (b, at) => new ProfileCursor(b, at), readProfile);
const REFUSAL: Reading<RefusalCursor, Refusal> = reading("refusal", 2, (b, at) => new RefusalCursor(b, at), readRefusal);
const TALLY: Reading<TallyCursor, Tally> = reading("tally", 3, (b, at) => new TallyCursor(b, at), readTally);

const bytes = [4, 5, 6];
const p = PROFILE.view(bytes, 1);
const r = REFUSAL.view(bytes, 2);
const t = TALLY.view(bytes);
console.log(describe(loose), p ? describe(PROFILE.snapshot(p)) : "none", PROFILE.view(bytes, 9) === null);
console.log(REFUSAL.name, REFUSAL.id, r ? REFUSAL.snapshot(r).reason : "none");
console.log(TALLY.name, TALLY.id, t ? TALLY.snapshot(t).count : -1, t ? TALLY.snapshot(t).total : -1, t ? t.epoch : -1);
// @expect: loose:3:2 p5:5:- true
// @expect: refusal 2 r12
// @expect: tally 3 104 208 7
