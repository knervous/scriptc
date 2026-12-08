// @native-any-only: package JavaScript that makes and changes objects of its own shape
// @options: {"npmStatic": ["errbase"]}
// A class whose base is chosen when it runs, with Error as the choice, makes real errors; and a function's own
// Symbol.hasInstance answers `instanceof`, in the package and in typed code. The package also reads a
// module namespace by a computed key.
import { run } from "./npm-chosen-error-base-lib/entry.ts";
run();
