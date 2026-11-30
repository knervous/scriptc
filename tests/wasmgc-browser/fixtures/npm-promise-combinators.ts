// @options: {"npmStatic": ["pcomb"]}
// @native-only: engine dyn reads a compiled Error's message as undefined once it crosses to page-side untyped code (a separate engine gap)
// Promise.all, allSettled and any in untyped code over arguments the typed lowering does not take (array variables of
// mixed entries, Sets, thenables, empty input) are JavaScript's own calls: results in input order, AggregateError from
// any, the first rejection from all.
import { run } from "./npm-promise-combinators-lib/entry.ts";
run();
