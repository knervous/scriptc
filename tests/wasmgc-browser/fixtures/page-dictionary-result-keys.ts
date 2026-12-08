// A page package's dictionary result (a page object typed Record<string, number>, or an index signature): Object.keys,
// Object.values, Object.entries and for-in list the page object's own keys, as keyed reads, writes and deletes reach it.
import { run } from "./page-dictionary-result-keys-lib/entry.ts";
run();
