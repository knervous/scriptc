// @native-any-only: package JavaScript that makes and changes objects of its own shape
// @options: {"npmStatic": ["optshape"]}
// Untyped code may add a property to a typed record it was given, delete one and define one; typed code holding the same
// record sees the change.
import { run } from "./npm-options-reshaped-lib/entry.ts";
run();
