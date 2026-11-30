// @world: dom-only
// @known-defect(engine,native,native-any): the typed clone result keeps the class's type, but the structured clone of an instance is a plain object: engine dyn's page clone does not come back as the compiled Tracked, and the native lanes' dyn clone fails the check back into it
// @known-defect-expect(engine): run: exit:1 value from JavaScript is not the expected compiled object
// @known-defect-expect(native,native-any): run: exit:1 expected Tracked
// structuredClone of a class instance in a browser project: a plain object of the instance's own data properties, with
// no prototype link (no methods, no accessors), as the structured clone algorithm makes it.
class Tracked { x = 1; y = 2; label = "t"; get length(): number { return Math.hypot(this.x, this.y); } scale(k: number): void { this.x *= k; } }
const t = new Tracked();
t.x = 3;
const c = structuredClone(t);
console.log(c instanceof Tracked, Object.getPrototypeOf(c) === Object.prototype, JSON.stringify(c), Object.keys(c).join());
t.scale(2);
console.log(t.x, t.length, JSON.stringify(c));
