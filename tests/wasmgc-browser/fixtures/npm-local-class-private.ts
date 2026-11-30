// @options: {"npmStatic": ["lcpriv"]}
// @known-defect(engine,native,native-any): a class with private members declared inside a function (a bundler's lazy module wrapper, a class factory) is refused, SC1090 "function-local classes with private brands" (Node: each evaluation's class keeps its own private state)
// @known-defect-expect: run: exit:1 function-local classes with private brands are not supported yet
// Private fields, methods and accessors of classes declared inside functions, in a compiled-in package.
import { run } from "./npm-local-class-private-lib/entry.ts";
run();
