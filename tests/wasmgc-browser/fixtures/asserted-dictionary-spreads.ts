// @native-only: the untyped literal and its checked assertion.
// `{ ...part, ...facts() } as Report` where `facts()` is a `Record<string, unknown>`: the dictionary's members count, over
// the ones spread before it and under the ones written after it, and the assertion checks the result.
interface Part { id: string; radius: number; size?: number[]; hash?: string }
interface Report extends Part {
  size: [number, number, number];
  pieces: { name: string; parent: string | null }[];
  hit: { meshes: number };
}

function facts(id: string, width: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { id, size: [width, 2, 3], pieces: [{ name: "wall", parent: null }, { name: "door", parent: "wall" }], hit: { meshes: 2, explicit: true }, ...extra };
}

function report(part: Part, hash: string, found: Record<string, unknown>): Report {
  return { ...part, hash, ...found } as Report;
}

const whole = report({ id: "gate", radius: 5, size: [1] }, "abc", facts("gate-1", 7));
console.log(whole.id, whole.radius, whole.hash, whole.size.join("x"), whole.pieces.length, whole.pieces[1]!.parent, whole.hit.meshes);

const renamed = report({ id: "gate", radius: 5 }, "abc", facts("gate-2", 8, { hash: "def", radius: 6 }));
console.log(renamed.id, renamed.radius, renamed.hash, renamed.size[0] + renamed.size[2]);

// A member written after the dictionary wins.
const last = { ...facts("gate-3", 1, { radius: 1 }), radius: 9 } as Report;
console.log(last.id, last.radius, last.hash === undefined, last.size.length);
