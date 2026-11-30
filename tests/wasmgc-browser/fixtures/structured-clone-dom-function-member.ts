// @world: dom-only
// @known-defect(engine,native,native-any): a typed value holding a function: engine dyn's clone throws a DOMException named DOMException, not DataCloneError, and the native lanes throw a TypeError checking the clone back
// @known-defect-expect(engine): stdout: DOMException
// @known-defect-expect(native,native-any): run: exit:1 TypeError: expected object
// structuredClone of a value holding a function in a browser project: a DataCloneError, thrown at the call; nothing
// else is cloned.
interface Handler { name: string; run: () => number }
const h: Handler = { name: "h", run: () => 1 };
const nameOf = (e: unknown): string => (e as { name?: string }).name ?? "?";
try { structuredClone(h); console.log("cloned"); } catch (e) { console.log(nameOf(e)); }
class Box { f = (): number => 2; }
try { structuredClone(new Box()); console.log("cloned"); } catch (e) { console.log(nameOf(e)); }
console.log(h.run());
