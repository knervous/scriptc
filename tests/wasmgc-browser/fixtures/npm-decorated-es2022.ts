// @native-only: the decorators' metadata is defined on the class value, which engine dyn cannot hold
// @options: {"npmStatic": ["decofields"]}
// TypeScript's ES2022 emit of field decorators (`return class C { static { __esDecorate(...) } ... }`, statics as
// static fields): the class is a declared class, a subclass in another module extends it, and the initializers and
// metadata run as in JavaScript.
import { run } from "./npm-decorated-es2022-lib/entry.ts";
run();
