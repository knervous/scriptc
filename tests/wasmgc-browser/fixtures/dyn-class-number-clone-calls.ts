// @options: {"npmStatic": ["cornerlib"]}
// @native-only: engine dyn cannot marshal the class value its key dispatcher reads
// A package's JavaScript method that stores its untyped parameters into fields, called with numbers and with strings,
// undefined, null, booleans, a BigInt, objects and an object with valueOf among them: every field reads back what
// JavaScript stores, and choosing how to call the method converts nothing (valueOf runs only where arithmetic runs).
import { main } from "./dyn-class-number-clone-calls-lib/entry.ts";
main();
