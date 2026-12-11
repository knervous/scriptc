// @known-defect(engine): the engine lane fences `#f in` on an 'unknown' receiver (a TypeError at run time), and it writes a private member reached through an untyped receiver as a page property (upstream-dyn-private-write-brand); the native lanes check the brand
// @known-defect-expect: run: exit:1 on 'unknown' receivers
import "./private-brand-untyped-helper.js";
