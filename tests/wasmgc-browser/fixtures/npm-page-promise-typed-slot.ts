// @options: {"npmStatic": ["ppslot"]}
// @known-defect(engine): under engine dyn the importer's promise-typed slot refuses the page promise, "TypeError: value from JavaScript is not the expected compiled object" (native lanes: the page promise is adopted)
// @known-defect-expect(engine): run: exit:1 value from JavaScript is not the expected compiled object
// Page promises a compiled-in package answers through untyped bindings, held by typed code in promise-typed slots.
import { run } from "./npm-page-promise-typed-slot-lib/entry.ts";
void run();
