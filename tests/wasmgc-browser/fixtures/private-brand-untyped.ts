// @known-defect(engine): the engine lane fences a compound assignment through a private accessor (`o.#g += 10`) on an untyped receiver, and before that its brand test of an untyped receiver fails for a compiled instance (upstream-dyn-private-write-brand); the native lanes check the brand
// @known-defect-expect: run: exit:1 compound assignment to unsupported field targets
import "./private-brand-untyped-helper.js";
