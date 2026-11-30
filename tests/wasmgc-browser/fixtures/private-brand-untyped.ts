// @known-defect(engine): the engine lane does not compile this program (engine dyn holds no compiled class value: dyn.classIs, class values to JavaScript), and it writes a private member reached through an untyped receiver as a page property (upstream-dyn-private-write-brand); the native lanes check the brand
// @known-defect-expect: compile: wasmgc backend does not support
import "./private-brand-untyped-helper.js";
