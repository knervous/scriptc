// @native-only: compiled class values (the engine lane keeps classes on the page)
// Mixins over a top-level class in heritage position, as material defines are built: `class D extends M(Base)` and a mixin of a mixin.
import { run } from "./dyn-class-local-mixin-top-helper.js";
for (const line of run()) console.log(line);
