// @native-any-only: a plain JavaScript program builds with --native-any (its untyped values compiled)
// Sloppy-mode `arguments` beside named parameters compiles where the aliasing cannot show (frontend/arguments-usage.ts,
// argumentsAliasUnobservable): no parameter is assigned and `arguments` is only read.
import { sloppyArguments } from "./js-sloppy-arguments-unaliased-helper.cjs";
console.log(sloppyArguments());
