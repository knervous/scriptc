// The compiler's own optional reads by a computed key keep their kind once a generator reaches untyped code. Those reads
// then go through helpers that also answer a generator's next, return and throw. Before, the first read met made the one
// helper every other used, so the redefined-members guard's `descriptor?.[kind]` was read plainly. A subclass's prototype
// has no own descriptor for a member it inherits, and reading B's inherited getter threw "Cannot read properties of
// undefined (reading 'get')". todometer's page hit this at start, under dnd-kit's decorators.
function* counter() { yield 1; yield 2; }
const generator = [counter()][0], method = ["next"][0];
console.log("generator", typeof generator[method], generator[method]().value);
class A { get x() { return 1; } method() { return "a"; } }
class B extends A { get y() { return 2; } }
console.log(Object.getOwnPropertyNames(B.prototype).join(","));
const descriptor = Object.getOwnPropertyDescriptor(A.prototype, "x");
Object.defineProperty(A.prototype, "x", { get: descriptor.get, set: descriptor.set, enumerable: true, configurable: true });
const b = new B();
console.log("inherited", b.x, b.y, b.method(), Object.keys(A.prototype).join(","));
Object.defineProperty(A.prototype, "x", { get() { return 10; }, configurable: true });
console.log("replaced", b.x, new A().x);
const none = [undefined][0], key = ["get"][0];
try { console.log(none[key]); } catch (e) { console.log("plain read threw", e.constructor.name); }
