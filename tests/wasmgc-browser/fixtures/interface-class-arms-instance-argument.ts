// @native-any-only: interfaceClassArms with experimentalTsNativeAny
// @options: {"interfaceClassArms": true}
// A class instance passed to a function member called through an interface that a class of the program implements: the
// callee gets the instance with its run-time class and methods, whether the member is the class's field or a literal's.
class Item { n = 1; bump(): number { return ++this.n; } }
class Special extends Item { bump(): number { return super.bump() + 100; } }
interface Hooks { removed?: (e: Item) => void; name?: string }
class Log implements Hooks {
  seen = 0;
  name = "log";
  removed?: (e: Item) => void = (e) => { this.seen += e.bump(); console.log(this.name, this.seen, e.n, e instanceof Special); };
}
interface View { readonly hooks: Hooks; item: Item | null }
function tell(v: View): void {
  const e = v.item;
  if (v.hooks.removed !== undefined && e !== null) v.hooks.removed(e);
}
const log = new Log();
tell({ hooks: log, item: new Item() });
tell({ hooks: log, item: new Special() });
tell({ hooks: {}, item: new Item() });
tell({ hooks: { name: "literal", removed: (e) => { console.log("literal", e.bump(), e instanceof Special); } }, item: new Special() });
