// @native-only: the metadata lives on the class value, which engine dyn cannot hold
// @options: {"npmStatic": ["symmeta"]}
// Symbol.metadata is undefined until a polyfill defines it (Node 24 has no decorators), then that symbol, and a class's
// metadata object is reachable under it.
import { run } from "./npm-symbol-metadata-lib/entry.ts";
run();
