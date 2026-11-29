// @native-only: the engine lane cannot pass a compiled class value to untyped code (marshalling classval)
// A read of a name no compiled object has ever had as a key answers undefined without a lookup; once the name is a key
// anywhere (another object, a prototype, the instance) reads look it up and answer as JavaScript does.
import { Node2, Leaf, Twig, Other, probe, plain, mark, define, structs, assign, errors } from "./js-class-absent-names-helper.js";
const all = (): unknown[] => [new Node2(), new Leaf(), new Twig(), new Other()];
console.log(errors());
const objs = all();
console.log(objs.map(probe).join(" "));
console.log((plain() as { isFresh: string }).isFresh, objs.map(probe).join(" "));
mark(Twig); console.log(objs.map(probe).join(" "));
define(objs[0]); console.log(objs.map(probe).join(" "));
console.log(structs(), objs.map(probe).join(" "));
assign(objs[3]); console.log(objs.map(probe).join(" "), all().map(probe).join(" "));
