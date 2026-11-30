// @options: {"npmStatic": ["strfield"]}
// @known-defect(engine,native,native-any): a class field whose initializer is a string, assigned an absent property of an untyped value in a compiled-in package, throws "expected string" at the write; JavaScript stores undefined (the undefined-into-a-declared-string-slot family)
// @known-defect-expect: run: exit:1 expected string
import { run } from "./npm-string-field-undefined-write-lib/entry.ts";
run();
