// @world: dom-only
// structuredClone of a value holding a function in a browser project: a DataCloneError, thrown at the call; nothing
// else is cloned.
interface Handler { name: string; run: () => number }
const h: Handler = { name: "h", run: () => 1 };
const nameOf = (e: unknown): string => (e as Error).name;
try { structuredClone(h); console.log("cloned"); } catch (e) { console.log(nameOf(e)); }
class Box { f = (): number => 2; }
try { structuredClone(new Box()); console.log("cloned"); } catch (e) { console.log(nameOf(e)); }
console.log(h.run());
