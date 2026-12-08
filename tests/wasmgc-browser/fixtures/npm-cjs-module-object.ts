// @native-only: engine dyn holds no module objects
// @options: {"npmStatic": ["cjsobj"]}
import { run } from "./npm-cjs-module-object-lib/entry.ts";
run();
