// A member read by a cycle binding's name (`props[STYLE]`), and an index held in a counter of the cycle (`slots[next]`).
// Both bindings can be read before their declarations ran: the read throws Node's ReferenceError then, and afterwards it
// reads the member. (These were refused as SC1016: the key comes from the binding's type.)
import { peek, styleOf, take } from "./cycle-key-binding-lib/keys.ts";
import { early, reader } from "./cycle-key-binding-lib/reader.ts";
console.log("early", early.join(" | "));
console.log("later", styleOf({ style: "red", title: "t" }), styleOf({ title: "t" }), take(["a", "b", "c"]), take(["a", "b", "c"]), take(["a"]), peek(["a", "b", "c"]), reader);
