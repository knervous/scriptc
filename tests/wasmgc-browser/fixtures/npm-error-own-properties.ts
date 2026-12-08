// @native-any-only: package JavaScript that makes and changes objects of its own shape
// @options: {"npmStatic": ["errprops"]}
// A compiled Error in untyped code takes properties like any object: assigned, defined (hidden, read-only, a getter), its
// name and message included.
import { run } from "./npm-error-own-properties-lib/entry.ts";
run();
