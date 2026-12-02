// Reads and writes of a record through a key typed as a union of its field names (a UI renderer's timeline and runtime:
// `start.transform[key]!` and `result[key] = ...` over `{ x: number; perspective?: number; ... }`, `frame.transform[key]
// ??= tiltIdentity[key]`, `this.resources[counter]++` with `counter` one of two counter names). Same output as Node.
interface Transform { x?: number; y?: number; rotation?: number; opacity?: number; tiltX?: number; perspective?: number }
const tiltKeys = ["tiltX", "perspective"] as const;
const tiltIdentity = { tiltX: 0, perspective: 1000 };
const start: Transform = { x: 0, y: 10, rotation: 0, opacity: 1 }, finish: Transform = { x: 100, y: 20, rotation: 90, opacity: 0.5, tiltX: 30 };
for (const frame of [start, finish]) for (const key of tiltKeys) frame[key] ??= tiltIdentity[key];
const result: Transform = {};
for (const key of ["x", "y", "rotation", "opacity", ...tiltKeys] as const) {
  result[key] = start[key]! * (1 - 0.25) + finish[key]! * 0.25;
}
console.log(JSON.stringify(result));
class Runtime {
  private readonly resources = { decorativeEffects: 0, transitionEffects: 0, materials: 0 };
  effect(transition: boolean): this {
    const counter = transition ? "transitionEffects" : "decorativeEffects";
    this.resources[counter]++;
    if (transition) { this.resources[counter]--; this.resources[counter]++; this.resources[counter]++; }
    return this;
  }
  counts(): string { return `${this.resources.decorativeEffects}/${this.resources.transitionEffects}`; }
}
console.log(new Runtime().effect(false).effect(true).effect(false).counts());
