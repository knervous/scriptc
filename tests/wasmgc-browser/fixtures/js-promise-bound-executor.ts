// @native-only: an untyped executor on engine dyn is the engine's own Promise path, refused there as before
// A Promise executor that JavaScript holds untyped (a bound function) is called with resolve and reject, its `this`
// the bound value, and settles the promise as in JavaScript.
import { image, whenLoaded, whenSettled } from "./js-promise-bound-executor-helper.js";
const a = image("a"), b = image("b"), c = image("c");
void whenSettled(a).then((event) => console.log("settled", JSON.stringify(event)));
void whenLoaded(b).then((text) => console.log(text));
void whenLoaded(c).then(() => console.log("unexpected"), (e: unknown) => console.log((e as Error).message));
a.fire("load");
b.fire("load");
c.fire("error");
