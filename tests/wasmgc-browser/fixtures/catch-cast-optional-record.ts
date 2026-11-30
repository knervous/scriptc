// @known-defect(native,native-any): a caught Error cast to an object type with an optional member (`(e as { name?: string }).name`) throws "expected object" under native dyn; JavaScript reads the error's property (the cast checks nothing)
// @known-defect-expect(native,native-any): run: exit:1 TypeError: expected object
// A caught error read through a cast to a structural object type.
const nameOf = (e: unknown): string => (e as { name?: string }).name ?? "?";
try { JSON.parse("{"); } catch (e) { console.log(nameOf(e)); }
export {};
