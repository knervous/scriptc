// @options: {"npmStatic": ["voiddefault"]}
// A parameter default that calls a function which only throws (its inferred type is void) compiles, and throws at the
// call exactly as JavaScript does; an argument given in its place is kept.
import { run } from "./npm-void-default-lib/entry.ts";
run();
