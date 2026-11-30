// @options: {"npmStatic": ["errpage"]}
// A compiled Error that crosses into page code (a rejection reason through the page's Promise combinators, a page
// function's argument) keeps its message, name, stack, classes and identity, a subclass included.
import { run } from "./npm-compiled-error-page-lib/entry.ts";
run();
