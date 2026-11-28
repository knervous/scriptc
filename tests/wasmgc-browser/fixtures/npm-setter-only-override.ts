// @options: {"npmStatic": ["setteronly"]}
// A JavaScript subclass overriding only the setter of an inherited accessor pair whose getter is untyped: reads of
// the property answer undefined (the subclass's own accessor has no getter), writes run the subclass's setter.
import { run } from "./npm-setter-only-override-lib/entry.ts";
run();
