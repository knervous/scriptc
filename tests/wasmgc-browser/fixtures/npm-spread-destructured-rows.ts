// @options: {"npmStatic": ["sprows"]}
// @known-defect(engine): the engine lane fails before the spread: the WasmGC backend has no dynIterN (native lanes: rows destructured from an array of arrays read as `number[] | undefined` and spread as JavaScript does)
// @known-defect-expect(engine): run: exit:1 does not support expression dynIterN
// Rows destructured from an array of arrays a compiled-in package builds, spread into an array literal that fills a
// typed array, and a row destructured past the end spread inside a try.
import { run } from "./npm-spread-destructured-rows-lib/entry.ts";
run();
