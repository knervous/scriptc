// @profile: a page is built for a bundler, which loads a JSON import without an import attribute (Vite and esbuild); Node's loader refuses one without `with { type: "json" }` (ERR_IMPORT_ATTRIBUTE_MISSING)
// @expect: meter 3.1.4 abc
// @expect: 3
// A JSON module imported without an attribute (its default export). Upstream's front end applied Node's loader rule
// to every program, so a page or app written for a bundler threw at start (todometer's main process, a game's
// generated names file); scriptw keeps the bundler's answer for the browser target.
import { describe } from "./page-json-import-helper.js";
import data from "./page-json-import-data.json";

console.log(describe());
console.log(data.tags.length);
