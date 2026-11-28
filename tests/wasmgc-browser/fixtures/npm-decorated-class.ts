// @native-only: tslib defines Symbol.metadata on the class value, which engine dyn cannot hold
// @options: {"npmStatic": ["decoshape"]}
// Classes a package ships with down-levelled standard decorators (TypeScript's emit: the class built and returned by an
// immediately invoked function, decorated by tslib's __esDecorate and __runInitializers) are classes the program
// declares: a subclass in another module extends one, field initializers and addInitializer callbacks run in order,
// method, getter, setter and accessor decorators replace what the class runs, and the decorator metadata chains.
import { run } from "./npm-decorated-class-lib/entry.ts";
run();
