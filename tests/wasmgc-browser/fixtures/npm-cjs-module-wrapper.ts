// @native-only: engine dyn holds no module objects
// @options: {"npmStatic": ["cjswrap"]}
import { run } from "./npm-cjs-module-wrapper-lib/entry.ts";
run();
