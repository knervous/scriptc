// With a project-gen run that saw only Node chains (pgo/js-pgo-ctor-chain-handoff.train.mjs): constructor-struct
// receiver caches in a walk over linked nodes (`x = x.next`): a chain of one constructor, a chain holding a plain
// object and another constructor's object, and nodes converted mid-walk by a getter, by valueOf and by the walk's own
// stores. Every step must read what JavaScript reads.
// @options: {"profile": "pgo/js-pgo-ctor-chain-handoff"}
// @native-any-only: constructor structs are a native-dyn representation, and the walks are untyped JavaScript
// @hits(native-any): ^\$hit\.ctor\.cached$
import { cases } from "./js-ctor-chain-handoff-helper.js";
for (const line of cases() as string[]) console.log(line);
