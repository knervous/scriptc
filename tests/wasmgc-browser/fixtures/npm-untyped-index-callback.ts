// @options: {"npmStatic": ["uidx"]}
// @known-defect(engine,native): in a compiled-in package, `i.every(callback)` on an untyped parameter instantiated with arrays is refused as "array methods as values (call every directly)" (SC1090) although it is a direct call; the native-any lane compiles it
// @known-defect-expect: run: exit:1 array methods as values (call 'every' directly)
import { run } from "./npm-untyped-index-callback-lib/entry.ts";
run();
