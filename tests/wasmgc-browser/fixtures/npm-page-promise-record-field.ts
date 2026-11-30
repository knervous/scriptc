// @options: {"npmStatic": ["ppfield"]}
// @known-defect(engine): the engine lane refuses the untyped helpers' promises, SC2009 on `Promise<any>` (native lanes: a page promise held through an untyped binding declared as a Promise is adopted where `.then` reads it)
// @known-defect-expect(engine): run: exit:1 values of type 'Promise<any>' cannot be compiled
// A page promise, declared as a Promise, through an untyped binding in a compiled-in package: then on it where it is
// read, a record field holding it, an optional chain that reads it, and a race.
import { run } from "./npm-page-promise-record-field-lib/entry.ts";
run();
