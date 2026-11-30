// @known-defect(engine, native, native-any): a function value adapted to a wider slot is wrapped anew at each crossing (%fn.adapt), so the same value passed twice is two functions in the slot list (and, in the engine lane, not === itself after the call)
// @known-defect-expect: stdout: slots false
// Function literals with fewer parameters than the slot they are passed to (the arrow-arity lever, SCRIPTC_WASMGC_ARROW_WIDE_SIGS,
// pending): today each crosses through a %fn.adapt wrapper. Whatever lowers them must keep, as JavaScript does: fn.length the
// declared count; one identity per evaluated literal (a value passed twice is ===); the caller's extra arguments evaluated, in
// order, and dropped; default parameters exact. Refused today, so not pinned here: a rest-parameter arrow into the slot
// (`(...xs: unknown[]) => ...`: unknown[] has no array representation) and one function value stored into a wider declared
// function type (`const wide: (x: number, y: number, z: number) => void = shared`, "not supported yet"), and `fn.length` on a
// typed function ("no scriptc lowering yet"): the lever must keep the declared count once length lowers.
type Handler = (event: string, detail: number) => void;
const log: string[] = [];
const slots: Handler[] = [];
function on(h: Handler): Handler { slots.push(h); return h; }
function arg(name: string, v: number): number { log.push(`arg ${name}`); return v; }
function fire(): void { for (const h of slots) h(`e${arg("event", 1)}`, arg("detail", 2)); }

on(() => { log.push("zero ran"); });
on((e) => { log.push(`one ${e}`); });
on((e: string, d: number = 41) => { log.push(`default ${e} ${d}`); });
fire();
console.log(log.join("; "));
// Identity: the same value passed twice.
const shared = () => { log.push("shared"); };
const a = on(shared), b = on(shared);
console.log("passed twice", a === b, a === shared);
console.log("slots", slots[slots.length - 1] === slots[slots.length - 2]);
log.length = 0;
fire();
console.log(log.join("; "));
// A literal evaluated twice is two functions.
const made: Handler[] = [];
for (let i = 0; i < 2; i++) made.push(on(() => {}));
console.log(made[0] === made[1]);
